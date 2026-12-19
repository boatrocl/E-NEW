// Shared logic for the local server (server.mjs) and the Vercel functions (api/*).
import Anthropic from "@anthropic-ai/sdk";
import { z } from "zod";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";

// MOCK_AI=1 returns a fixed sample result, for trying the text estimate without a key.
// (Photos are recognized in the browser, see public/vision-worker.js.)
export const isMock = () => process.env.MOCK_AI === "1";
export const aiEnabled = () =>
  isMock() || Boolean(process.env.ANTHROPIC_API_KEY || process.env.ANTHROPIC_AUTH_TOKEN);

const SAMPLE = {
  is_food: true,
  note_th: "ตัวอย่างผลลัพธ์ (โหมดทดสอบ ไม่ได้ใช้ AI จริง)",
  items: [
    { name_th: "ก๋วยเตี๋ยวเส้นเล็กน้ำใสหมู", name_en: "Rice noodle soup with pork", portion_th: "1 ชาม", grams: 450, kcal: 320, protein_g: 17, carbs_g: 42, fat_g: 9, confidence: "high" },
    { name_th: "ชาเย็น", name_en: "Thai iced tea", portion_th: "1 แก้ว", grams: 350, kcal: 290, protein_g: 4, carbs_g: 44, fat_g: 10, confidence: "medium" },
  ],
};

const FoodItem = z.object({
  name_th: z.string().describe("ชื่ออาหารภาษาไทย เช่น ก๋วยเตี๋ยวเส้นเล็กน้ำใส"),
  name_en: z.string(),
  portion_th: z.string().describe("ปริมาณโดยประมาณเป็นภาษาไทย เช่น 1 ชาม, 2 ไม้"),
  grams: z.number(),
  kcal: z.number(),
  protein_g: z.number(),
  carbs_g: z.number(),
  fat_g: z.number(),
  confidence: z.enum(["high", "medium", "low"]),
});
const Analysis = z.object({
  is_food: z.boolean(),
  items: z.array(FoodItem),
  note_th: z.string().describe("หมายเหตุสั้นๆ ภาษาไทย 1 ประโยค หรือว่างได้"),
});

let client = null;

class HttpError extends Error {
  constructor(status, code) { super(code); this.status = status; }
}

// --- best-effort rate limit per IP (per server instance) ---
const limit = () => Number(process.env.RATE_LIMIT_PER_HOUR) || 20;
const hits = new Map();
function rateLimit(ip) {
  const now = Date.now();
  const list = (hits.get(ip) || []).filter((t) => now - t < 3600_000);
  if (list.length >= limit()) throw new HttpError(429, "rate_limited");
  list.push(now);
  hits.set(ip, list);
  if (hits.size > 5000) hits.clear();
}

const TEXT_SYSTEM = `You are a nutrition estimator for a Thai calorie-tracking app.
The user typed the name of something they ate, in Thai or English, sometimes with an amount (e.g. "ก๋วยเตี๋ยวต้มยำหมูเด้ง", "ข้าวผัดกุ้ง 2 จาน", "ลาเต้เย็นหวานน้อย").
Estimate grams, kcal, protein, carbs and fat. If no amount is given, assume one standard Thai street-food or restaurant serving and say so in portion_th (e.g. "1 ชาม (ขนาดปกติ)").
Use typical Thai recipes (oil, sugar, coconut milk included). Usually return one item; split only if the text clearly lists several foods.
Name each item in natural Thai in name_th. If the text is not a food or drink, set is_food to false and return no items.
note_th: at most one short Thai sentence about what you assumed, or empty.`;

async function estimateText(text) {
  if (typeof text !== "string" || !text.trim()) throw new HttpError(400, "bad_request");
  text = text.trim().slice(0, 200);
  if (isMock()) {
    await new Promise((r) => setTimeout(r, 800));
    return { ...SAMPLE, items: [{ ...SAMPLE.items[0], name_th: text, portion_th: "1 ที่ (ขนาดปกติ)" }] };
  }
  client ??= new Anthropic();
  const response = await client.messages.parse({
    model: "claude-opus-5-5",
    max_tokens: 16000,
    output_config: { effort: "low", format: zodOutputFormat(Analysis) },
    system: TEXT_SYSTEM,
    messages: [{ role: "user", content: text }],
  });
  if (response.stop_reason === "refusal") throw new HttpError(422, "refused");
  if (!response.parsed_output) throw new HttpError(502, "parse_failed");
  return response.parsed_output;
}

// Handles POST /api/estimate ({ text }). Returns { status, body }.
export const handleEstimate = (rawBody, ip) => handle(rawBody, ip, (b) => estimateText(b.text));

async function handle(rawBody, ip, run) {
  if (!aiEnabled()) return { status: 503, body: { error: "no_key" } };
  try {
    rateLimit(ip || "unknown");
    let body;
    try {
      body = JSON.parse(rawBody);
    } catch {
      throw new HttpError(400, "bad_request");
    }
    return { status: 200, body: await run(body || {}) };
  } catch (err) {
    if (err instanceof HttpError) return { status: err.status, body: { error: err.message } };
    let code = "api_error";
    if (err instanceof Anthropic.AuthenticationError) code = "bad_key";
    else if (err instanceof Anthropic.RateLimitError) code = "rate_limited";
    else if (err instanceof Anthropic.APIConnectionError) code = "offline";
    console.error("[estimate]", code, err.message);
    return { status: code === "rate_limited" ? 429 : 502, body: { error: code } };
  }
}

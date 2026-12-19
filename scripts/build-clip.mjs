// Precompute CLIP text embeddings for every dish so the browser only needs
// the vision half of the model. Writes public/vision/labels.json.
//   node scripts/build-clip.mjs [model]
import { writeFileSync, mkdirSync } from "node:fs";
import { AutoTokenizer, CLIPTextModelWithProjection } from "@huggingface/transformers";
import { PROMPTS, NOT_FOOD } from "./clip-prompts.mjs";

export const MODEL = process.argv[2] || "Xenova/clip-vit-base-patch16";

const tokenizer = await AutoTokenizer.from_pretrained(MODEL);
const textModel = await CLIPTextModelWithProjection.from_pretrained(MODEL, { dtype: "fp32" });

async function embed(texts) {
  const inputs = tokenizer(texts, { padding: true, truncation: true });
  const { text_embeds } = await textModel(inputs);
  const [n, d] = text_embeds.dims;
  const out = [];
  for (let i = 0; i < n; i++) out.push(normalize(Array.from(text_embeds.data.slice(i * d, (i + 1) * d))));
  return out;
}
const normalize = (v) => { const s = Math.hypot(...v); return v.map((x) => x / s); };
const mean = (vs) => normalize(vs[0].map((_, j) => vs.reduce((a, v) => a + v[j], 0) / vs.length));

const ids = [];
const vecs = [];
for (const [id, list] of Object.entries(PROMPTS)) {
  const texts = list.map((t) => `a photo of ${t}, a type of food.`);
  vecs.push(mean(await embed(texts)));
  ids.push(id);
}
for (const t of NOT_FOOD) {
  vecs.push((await embed([t]))[0]);
  ids.push("_none");
}

// int8 quantize (values are in [-1, 1]); plenty for ranking by cosine.
const dim = vecs[0].length;
const q = new Int8Array(ids.length * dim);
vecs.forEach((v, i) => v.forEach((x, j) => { q[i * dim + j] = Math.max(-127, Math.min(127, Math.round(x * 127))); }));

mkdirSync("public/vision", { recursive: true });
writeFileSync("public/vision/labels.json", JSON.stringify({
  model: MODEL, dim, ids, data: Buffer.from(q.buffer).toString("base64"),
}));
console.log(`wrote ${ids.length} labels (${dim}d) for ${MODEL}`);

// Vercel function: POST /api/estimate  { text: "ก๋วยเตี๋ยวต้มยำหมูเด้ง" }
import { handleEstimate } from "../lib/core.mjs";

export async function POST(request) {
  const ip = (request.headers.get("x-forwarded-for") || "").split(",")[0].trim() || request.headers.get("x-real-ip");
  const out = await handleEstimate(await request.text(), ip);
  return Response.json(out.body, { status: out.status });
}

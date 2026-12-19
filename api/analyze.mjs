// Vercel function: POST /api/analyze
import { handleAnalyze } from "../lib/core.mjs";

export async function POST(request) {
  const ip = (request.headers.get("x-forwarded-for") || "").split(",")[0].trim() || request.headers.get("x-real-ip");
  const out = await handleAnalyze(await request.text(), ip);
  return Response.json(out.body, { status: out.status });
}

// Vercel function: POST /api/visit  { vid: "random id kept in the browser" }
import { handleVisit } from "../lib/visits.mjs";

export async function POST(request) {
  const out = await handleVisit(await request.text());
  return Response.json(out.body, { status: out.status });
}
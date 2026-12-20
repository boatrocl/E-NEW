// Vercel function: GET /api/visits?days=30  -> visits per day + totals
import { handleVisits } from "../lib/visits.mjs";

export async function GET(request) {
  const out = await handleVisits(new URL(request.url).searchParams.get("days"));
  return Response.json(out.body, { status: out.status, headers: { "cache-control": "no-store" } });
}
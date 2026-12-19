// Vercel function: GET /api/status
import { aiEnabled } from "../lib/core.mjs";

export function GET() {
  return Response.json({ ai: aiEnabled() });
}

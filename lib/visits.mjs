// Visit counter shared by the local server and the Vercel functions.
//
// Each page load sends one "visit" with a random visitor id the browser keeps
// in localStorage (no IP or personal data is stored). Per day (Thai time) we
// keep page views and unique visitors, plus all-time totals.
//
// Storage:
// - On Vercel: Upstash Redis over its REST API. Connect "Upstash for Redis"
//   from the Vercel Marketplace to the project; it adds KV_REST_API_URL and
//   KV_REST_API_TOKEN (UPSTASH_REDIS_REST_URL / _TOKEN also work).
// - Locally (not on Vercel) with no Redis: a JSON file in .data/.
// - On Vercel with no Redis: counting is off and the dashboard says so.
import fs from "node:fs";
import path from "node:path";

// Vercel may add a prefix to the names (e.g. STORAGE_KV_REST_API_URL), so
// fall back to any variable that ends with the expected name.
const envEnding = (suffix) => {
  const k = Object.keys(process.env).find((n) => n.endsWith(suffix) && process.env[n]);
  return k ? process.env[k] : undefined;
};
const REST_URL = () => process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL || envEnding("KV_REST_API_URL") || envEnding("REDIS_REST_URL");
const REST_TOKEN = () => process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN || envEnding("KV_REST_API_TOKEN") || envEnding("REDIS_REST_TOKEN");
const useRedis = () => !!(REST_URL() && REST_TOKEN());
const useFile = () => !useRedis() && !process.env.VERCEL;
export const visitsEnabled = () => useRedis() || useFile();

const PREFIX = "enew:";
const MAX_DAYS = 90;

// YYYY-MM-DD in Thailand (UTC+7), so "today" matches the users' day.
export function thaiDay(t = Date.now()) {
  return new Date(t + 7 * 3600 * 1000).toISOString().slice(0, 10);
}
function lastDays(n) {
  const out = [];
  const now = Date.now();
  for (let i = n - 1; i >= 0; i--) out.push(thaiDay(now - i * 86400000));
  return out;
}

/* ---------- Upstash REST ---------- */
async function pipeline(cmds) {
  const r = await fetch(`${REST_URL()}/pipeline`, {
    method: "POST",
    headers: { authorization: `Bearer ${REST_TOKEN()}`, "content-type": "application/json" },
    body: JSON.stringify(cmds),
  });
  if (!r.ok) throw new Error(`redis ${r.status}`);
  return (await r.json()).map((x) => x.result);
}

/* ---------- local JSON file ---------- */
const FILE = path.join(process.cwd(), ".data", "visits.json");
function readFile() {
  try { return JSON.parse(fs.readFileSync(FILE, "utf8")); } catch { return { days: {}, pv: 0, uv: [], last: null }; }
}
function writeFile(db) {
  fs.mkdirSync(path.dirname(FILE), { recursive: true });
  fs.writeFileSync(FILE, JSON.stringify(db));
}

/* ---------- record / read ---------- */
export async function recordVisit(vid) {
  if (!visitsEnabled()) return false;
  const day = thaiDay();
  const now = new Date().toISOString();
  if (useRedis()) {
    const ttl = String((MAX_DAYS + 2) * 86400);
    await pipeline([
      ["INCR", `${PREFIX}pv:${day}`], ["EXPIRE", `${PREFIX}pv:${day}`, ttl],
      ["PFADD", `${PREFIX}uv:${day}`, vid], ["EXPIRE", `${PREFIX}uv:${day}`, ttl],
      ["INCR", `${PREFIX}pv:all`], ["PFADD", `${PREFIX}uv:all`, vid],
      ["SET", `${PREFIX}last`, now],
    ]);
  } else {
    const db = readFile();
    const d = (db.days[day] ||= { pv: 0, uv: [] });
    d.pv++;
    if (!d.uv.includes(vid)) d.uv.push(vid);
    db.pv++;
    if (!db.uv.includes(vid)) db.uv.push(vid);
    db.last = now;
    writeFile(db);
  }
  return true;
}

export async function readVisits(n = 30) {
  if (!visitsEnabled()) return { enabled: false };
  const days = lastDays(Math.min(MAX_DAYS, Math.max(1, n)));
  let rows, total, last;
  if (useRedis()) {
    const res = await pipeline([
      ...days.map((d) => ["GET", `${PREFIX}pv:${d}`]),
      ...days.map((d) => ["PFCOUNT", `${PREFIX}uv:${d}`]),
      ["GET", `${PREFIX}pv:all`], ["PFCOUNT", `${PREFIX}uv:all`], ["GET", `${PREFIX}last`],
    ]);
    rows = days.map((date, i) => ({ date, pv: Number(res[i]) || 0, uv: Number(res[days.length + i]) || 0 }));
    const k = days.length * 2;
    total = { pv: Number(res[k]) || 0, uv: Number(res[k + 1]) || 0 };
    last = res[k + 2] || null;
  } else {
    const db = readFile();
    rows = days.map((date) => ({ date, pv: db.days[date]?.pv || 0, uv: db.days[date]?.uv.length || 0 }));
    total = { pv: db.pv, uv: db.uv.length };
    last = db.last;
  }
  return { enabled: true, days: rows, total, last };
}

// Same shape as handleEstimate: { status, body }.
const VID = /^[a-z0-9]{8,32}$/;
export async function handleVisit(rawBody) {
  let vid;
  try { vid = JSON.parse(rawBody || "{}").vid; } catch {}
  if (!VID.test(vid || "")) return { status: 400, body: { error: "bad_vid" } };
  try {
    return { status: 200, body: { counted: await recordVisit(vid) } };
  } catch (e) {
    console.error("visit:", e.message);
    return { status: 502, body: { error: "store_failed" } };
  }
}
export async function handleVisits(days) {
  try {
    return { status: 200, body: await readVisits(Number(days) || 30) };
  } catch (e) {
    console.error("visits:", e.message);
    return { status: 502, body: { error: "store_failed" } };
  }
}

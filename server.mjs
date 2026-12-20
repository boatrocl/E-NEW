// E-NEW - local server
// Serves /public and handles /api/* with the same code the Vercel functions use.
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.dirname(fileURLToPath(import.meta.url));
const publicDir = path.join(root, "public");

// tiny .env loader (no extra dependency)
const envFile = path.join(root, ".env");
if (fs.existsSync(envFile)) {
  for (const line of fs.readFileSync(envFile, "utf8").split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m && m[2] && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^["']|["']$/g, "");
  }
}

const { aiEnabled, handleEstimate } = await import("./lib/core.mjs");
const { handleVisit, handleVisits } = await import("./lib/visits.mjs");
const PORT = Number(process.env.PORT) || 5173;

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".woff2": "font/woff2",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".json": "application/json",
  ".webmanifest": "application/manifest+json",
};

function sendJson(res, status, obj) {
  res.writeHead(status, { "content-type": "application/json; charset=utf-8" });
  res.end(JSON.stringify(obj));
}

function readBody(req, limit = 64 * 1024) {
  return new Promise((resolve) => {
    let size = 0;
    const chunks = [];
    req.on("data", (c) => {
      size += c.length;
      if (size > limit) { resolve(null); req.destroy(); } else chunks.push(c);
    });
    req.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
    req.on("error", () => resolve(null));
  });
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, "http://localhost");

  if (url.pathname === "/api/status") return sendJson(res, 200, { ai: aiEnabled() });
  if (url.pathname === "/api/visits") {
    const out = await handleVisits(url.searchParams.get("days"));
    return sendJson(res, out.status, out.body);
  }

  const handler = { "/api/estimate": handleEstimate, "/api/visit": handleVisit }[url.pathname];
  if (handler) {
    if (req.method !== "POST") return sendJson(res, 405, { error: "method_not_allowed" });
    const body = await readBody(req);
    if (body === null) return sendJson(res, 413, { error: "too_large" });
    const out = await handler(body, req.socket.remoteAddress);
    return sendJson(res, out.status, out.body);
  }

  let p = decodeURIComponent(url.pathname);
  if (p === "/") p = "/index.html";
  const file = path.normalize(path.join(publicDir, p));
  if (!file.startsWith(publicDir)) return sendJson(res, 403, { error: "forbidden" });
  fs.readFile(file, (err, data) => {
    if (err) return sendJson(res, 404, { error: "not_found" });
    res.writeHead(200, {
      "content-type": MIME[path.extname(file)] || "application/octet-stream",
      "cache-control": "no-cache",
    });
    res.end(data);
  });
});

server.listen(PORT, "0.0.0.0", () => {
  console.log(`E-NEW running at http://localhost:${PORT}`);
  console.log(aiEnabled() ? "AI photo analysis: ON" : "AI photo analysis: OFF (set ANTHROPIC_API_KEY in .env)");
});

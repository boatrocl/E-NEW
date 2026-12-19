// Builds the web fonts used by the app:
// - Unifont (GNU, OFL-1.1) subset to Thai + basic Latin -> public/fonts/unifont-thai.woff2
// - Pixelify Sans (OFL-1.1) copied from @fontsource
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import subsetFont from "subset-font";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const out = path.join(root, "public", "fonts");
fs.mkdirSync(out, { recursive: true });

let chars = "";
for (let c = 0x20; c <= 0x7e; c++) chars += String.fromCharCode(c);
for (let c = 0x0e01; c <= 0x0e5b; c++) chars += String.fromCharCode(c);
chars += " –—…×·";

// The source font is not kept in git (5 MB); download it from the GNU mirror if missing.
const srcPath = path.join(root, "fonts-src", "unifont-18.0.02.otf");
if (!fs.existsSync(srcPath)) {
  fs.mkdirSync(path.dirname(srcPath), { recursive: true });
  const res = await fetch("https://ftp.gnu.org/gnu/unifont/unifont-18.0.02/unifont-18.0.02.otf");
  if (!res.ok) throw new Error(`download failed: ${res.status}`);
  fs.writeFileSync(srcPath, Buffer.from(await res.arrayBuffer()));
}
const src = fs.readFileSync(srcPath);
const woff2 = await subsetFont(src, chars, { targetFormat: "woff2" });
fs.writeFileSync(path.join(out, "unifont-thai.woff2"), woff2);
console.log("unifont-thai.woff2", woff2.length, "bytes");

const fsrc = path.join(root, "node_modules", "@fontsource", "pixelify-sans", "files");
for (const f of fs.readdirSync(fsrc)) {
  if (/latin-(400|700)-normal\.woff2$/.test(f) && !f.includes("ext")) {
    fs.copyFileSync(path.join(fsrc, f), path.join(out, f));
    console.log("copied", f);
  }
}

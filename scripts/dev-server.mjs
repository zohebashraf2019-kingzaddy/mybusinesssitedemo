// Local preview: serves the static site and runs /api/* handlers like Vercel.
// Usage: npm run dev  → http://localhost:3000  (emails are written to ./.outbox)
import http from "node:http";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const types = { ".html": "text/html; charset=utf-8", ".css": "text/css", ".js": "text/javascript", ".svg": "image/svg+xml", ".png": "image/png", ".jpg": "image/jpeg", ".json": "application/json" };

try {
  const env = await fs.readFile(path.join(root, ".env.local"), "utf8");
  for (const line of env.split("\n")) { const m = line.match(/^\s*([A-Z_]+)\s*=\s*(.*)\s*$/); if (m && m[2] && !process.env[m[1]]) process.env[m[1]] = m[2]; }
} catch {}

http.createServer(async (req, res) => {
  const url = new URL(req.url, "http://localhost");
  try {
    if (url.pathname.startsWith("/api/")) {
      const file = path.join(root, "api", path.basename(url.pathname) + ".js");
      const mod = await import(pathToFileURL(file).href);
      return await mod.default(req, res);
    }
    let p = url.pathname === "/" ? "/index.html" : url.pathname;
    if (!path.extname(p)) p += ".html";
    const file = path.join(root, path.normalize(p));
    if (!file.startsWith(root)) throw 0;
    const data = await fs.readFile(file);
    res.writeHead(200, { "content-type": types[path.extname(file)] || "application/octet-stream" });
    res.end(data);
  } catch (e) {
    if (e && e.code !== "ENOENT" && e !== 0) console.error(e);
    res.writeHead(404); res.end("Not found");
  }
}).listen(process.env.PORT || 3000, () => console.log(`Nexora intake → http://localhost:${process.env.PORT || 3000}`));

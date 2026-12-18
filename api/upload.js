// POST /api/upload?filename=logo.png&folder=NX-...-rosas/logo   (raw file body)
// Stores the file in Vercel Blob and returns its public URL.
// Returns 501 when Blob isn't configured so the browser falls back to email attachments.
import { put } from "@vercel/blob";
import { send, readBody } from "../lib/http.js";

const ALLOWED = /^(image\/|video\/|application\/pdf|application\/msword|application\/vnd\.openxmlformats|application\/vnd\.ms-excel|text\/plain|text\/csv|application\/postscript|application\/illustrator|application\/octet-stream)/i;
const clean = (s, n) => String(s || "").normalize("NFKD").replace(/[^\w.\-/ ]+/g, "").replace(/\s+/g, "-").replace(/\.{2,}/g, ".").replace(/^[/.]+/, "").slice(0, n);

export default async function handler(req, res) {
  if (req.method !== "POST") return send(res, 405, { error: "Method not allowed" });
  if (!process.env.BLOB_READ_WRITE_TOKEN) return send(res, 501, { error: "File storage not configured" });
  try {
    const url = new URL(req.url, "http://localhost");
    const filename = clean(url.searchParams.get("filename"), 90) || "file";
    const folder = clean(url.searchParams.get("folder"), 120).replace(/\/+/g, "/") || "misc";
    const type = String(req.headers["content-type"] || "application/octet-stream");
    if (!ALLOWED.test(type)) return send(res, 415, { error: "That file type isn't supported" });
    const body = await readBody(req);
    if (!body.length) return send(res, 400, { error: "Empty file" });
    const blob = await put(`intake/${folder}/${filename}`, body, { access: "public", contentType: type, addRandomSuffix: true });
    return send(res, 200, { url: blob.url });
  } catch (e) {
    console.error("upload failed", e);
    return send(res, e.status || 500, { error: e.status === 413 ? "File is over 4MB" : "Upload failed" });
  }
}

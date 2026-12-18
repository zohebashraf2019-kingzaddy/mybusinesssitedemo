// POST /api/submit — receives the finished intake, writes the brief + build
// prompt (Claude if configured), emails it to Nexora, and confirms to the client.
import { send, readJson } from "../lib/http.js";
import { buildBrief, socialsOf, repoSlug } from "../lib/brief.js";
import { sendMail } from "../lib/mail.js";

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const nl = (s) => esc(s).replace(/\n/g, "<br>");
const has = (v) => (Array.isArray(v) ? v.length > 0 : v != null && String(v).trim() !== "");
const safeUrl = (u) => (/^https?:\/\//i.test(u || "") ? u : null);

export default async function handler(req, res) {
  if (req.method !== "POST") return send(res, 405, { error: "Method not allowed" });
  let p;
  try { p = await readJson(req); } catch (e) { return send(res, e.status || 400, { error: e.status === 413 ? "Your files are too large to send. Remove a few and try again." : "Bad request" }); }

  // Bots: honeypot filled or impossibly fast → pretend success.
  if (p.honeypot || (p.submittedAt && p.startedAt && p.submittedAt - p.startedAt < 15000)) return send(res, 200, { ok: true });

  const a = p.answers || {};
  if (!has(a.name) || !has(a.business) || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(a.email || "")) {
    return send(res, 400, { error: "Name, business name and a valid email are required." });
  }
  p.files = (Array.isArray(p.files) ? p.files : []).slice(0, 80).map((f) => ({ name: String(f.name || "file").slice(0, 120), type: String(f.type || ""), kind: String(f.kind || ""), size: +f.size || 0, url: safeUrl(f.url) }));
  const inline = (Array.isArray(p.inline) ? p.inline : []).slice(0, 40);
  const id = String(p.id || "NX").replace(/[^\w-]/g, "").slice(0, 24);

  const brief = await buildBrief(p);
  const slug = repoSlug(a.business);
  const md = briefMarkdown(id, p, brief, slug);

  try {
    await sendMail({
      to: process.env.NOTIFY_TO || process.env.GMAIL_USER || "nexoradigital263@gmail.com",
      replyTo: `"${String(a.name).replace(/"/g, "")}" <${a.email}>`,
      subject: `${brief.lead} · New demo request: ${a.business} (${a.industry || "—"}) · ${id}`,
      html: teamEmail(id, p, brief, slug),
      text: md,
      attachments: [
        { filename: `${slug}-brief.md`, content: md },
        { filename: `${slug}-intake.json`, content: JSON.stringify({ id, ...p, inline: undefined }, null, 2) },
        ...inline.map((f) => ({ filename: `${f.kind || "file"}-${String(f.name).replace(/[^\w.\-]/g, "_")}`, content: f.data, encoding: "base64", contentType: f.type })),
      ],
    });
  } catch (e) {
    console.error("team email failed", e);
    return send(res, 500, { error: "We couldn't send your request right now." });
  }

  // Confirmation to the client — best effort, never blocks success.
  try {
    await sendMail({ to: a.email, subject: `We got it, ${String(a.name).split(" ")[0]}! Your ${a.business} demo is in the works`, html: clientEmail(id, p), replyTo: process.env.NOTIFY_TO || process.env.GMAIL_USER });
  } catch (e) {
    console.error("client email failed", e.message);
  }

  return send(res, 200, { ok: true, id, ai: brief.ai });
}

/* ---------------- Email templates ---------------- */
function row(label, value) {
  if (!has(value)) return "";
  return `<tr><td style="padding:8px 12px;color:#8a94ab;font-size:12px;font-weight:700;text-transform:uppercase;letter-spacing:.06em;vertical-align:top;white-space:nowrap">${esc(label)}</td><td style="padding:8px 12px;color:#e9edf5;font-size:14px;line-height:1.5">${value}</td></tr>`;
}
function linkOr(text, url) { const u = safeUrl(url); return u ? `<a href="${esc(u)}" style="color:#ff8a5c">${esc(text)}</a>` : esc(text); }

function teamEmail(id, p, b, slug) {
  const a = p.answers;
  const soc = socialsOf(a).map(([k, v, url]) => `${esc(k)}: ${linkOr(v, url)}`).join("<br>");
  const files = p.files.map((f) => f.url
    ? (/^image\//.test(f.type) ? `<a href="${esc(f.url)}"><img src="${esc(f.url)}" alt="${esc(f.name)}" width="96" height="96" style="width:96px;height:96px;object-fit:cover;border-radius:10px;margin:0 6px 6px 0;border:1px solid #2a3350;background:#fff"></a>` : `<div><a href="${esc(f.url)}" style="color:#ff8a5c">${esc(f.kind)}: ${esc(f.name)}</a></div>`)
    : `<div style="color:#c9d1e2">${esc(f.kind)}: ${esc(f.name)} (attached)</div>`).join("");
  const li = (arr, color = "#3ddc97", mark = "✓") => (arr || []).map((x) => `<li style="margin:0 0 6px;padding-left:18px;position:relative;list-style:none"><span style="position:absolute;left:0;color:${color};font-weight:800">${mark}</span>${esc(x)}</li>`).join("");
  const card = (title, inner) => `<div style="background:#111a2e;border:1px solid #232c47;border-radius:16px;padding:18px 20px;margin:0 0 14px"><div style="color:#f2674a;font-size:11px;font-weight:800;letter-spacing:.14em;text-transform:uppercase;margin-bottom:10px">${title}</div>${inner}</div>`;
  const phoneDigits = String(a.phone || "").replace(/[^\d+]/g, "");

  return `<!doctype html><html><body style="margin:0;background:#080d1a;font-family:-apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif;color:#e9edf5">
<div style="max-width:720px;margin:0 auto;padding:28px 18px">
  <div style="font-size:22px;font-weight:800;letter-spacing:-.02em">Nexora<span style="color:#f2674a">.</span> <span style="font-weight:500;color:#8a94ab;font-size:14px">· New demo request</span></div>
  <h1 style="font-size:30px;letter-spacing:-.03em;margin:18px 0 4px">${esc(a.business)}</h1>
  <div style="color:#9aa5bd;font-size:14px">${esc(a.industry || "")} · ${esc(a.location || "")} · ${esc(id)}</div>
  <div style="margin:14px 0 22px">
    <span style="display:inline-block;background:#f2674a;color:#fff;border-radius:999px;padding:6px 12px;font-weight:700;font-size:13px">${esc(b.lead)}</span>
    <span style="display:inline-block;background:#1b2440;border-radius:999px;padding:6px 12px;font-size:13px;margin-left:6px">Brief strength ${esc(p.strength || 0)}%</span>
    <span style="display:inline-block;background:#1b2440;border-radius:999px;padding:6px 12px;font-size:13px;margin-left:6px">${b.ai ? "✦ AI brief" : "Auto brief"}</span>
  </div>
  <div style="margin:0 0 18px">
    ${phoneDigits ? `<a href="tel:${esc(phoneDigits)}" style="display:inline-block;background:#f2674a;color:#fff;text-decoration:none;border-radius:999px;padding:10px 16px;font-weight:700;font-size:13px;margin:0 6px 6px 0">Call ${esc(a.phone)}</a><a href="sms:${esc(phoneDigits)}" style="display:inline-block;background:#1b2440;color:#fff;text-decoration:none;border-radius:999px;padding:10px 16px;font-weight:700;font-size:13px;margin:0 6px 6px 0">Text</a>` : ""}
    <a href="mailto:${esc(a.email)}" style="display:inline-block;background:#1b2440;color:#fff;text-decoration:none;border-radius:999px;padding:10px 16px;font-weight:700;font-size:13px;margin:0 6px 6px 0">Email ${esc(a.name)}</a>
  </div>
  ${card("Nexora's summary", `<p style="margin:0;font-size:15px;line-height:1.6">${nl(b.summary)}</p>${b.creative ? `<p style="margin:12px 0 0;font-size:14px;line-height:1.6;color:#d6c8ff"><b>Creative direction:</b> ${nl(b.creative)}</p>` : ""}`)}
  ${b.highlights?.length ? card("Angles to feature", `<ul style="margin:0;padding:0;font-size:14px;line-height:1.5">${li(b.highlights, "#ff4fd8", "✦")}</ul>`) : ""}
  ${card("Dig up before building", `<ul style="margin:0;padding:0;font-size:14px;line-height:1.5">${li(b.gaps, "#ffb347", "•")}</ul>`)}
  ${b.closing ? card("How to close this one", `<p style="margin:0;font-size:14px;line-height:1.6">${nl(b.closing)}</p>`) : ""}
  ${card("Client details", `<table style="width:100%;border-collapse:collapse">
    ${row("Name", esc(a.name))}${row("Email", `<a href="mailto:${esc(a.email)}" style="color:#ff8a5c">${esc(a.email)}</a>`)}${row("Phone", esc(a.phone))}${row("Prefers", esc(a.contactPref))}
    ${row("Website", a.siteUrl ? linkOr(a.siteUrl, a.siteUrl) + (/don't/.test(a.hasSite || "") ? " (wants redesign)" : "") : esc(a.hasSite))}
    ${row("Socials", soc)}${row("Hours", nl(a.hours))}${row("Address", nl(a.address))}${row("Notes", esc((a.mobile || []).join(", ")))}
    ${row("Story", nl(a.about))}${row("Offer", nl(a.services))}${row("Different", nl(a.different))}${row("Customers", nl(a.audience))}
    ${row("Goals", esc((a.goals || []).join(", ")))}${row("Features", esc((a.features || []).join(", ")))}${row("Vibe", esc((a.vibe || []).join(", ")))}
    ${row("Colors", a.useLogoColors ? "Match logo" : (a.colors || []).map((c) => `<span style="display:inline-block;width:14px;height:14px;border-radius:4px;background:${esc(c)};vertical-align:middle;margin-right:4px;border:1px solid #444"></span>${esc(c)}`).join(" &nbsp; "))}
    ${row("Inspiration", nl(a.inspo))}${row("Reviews", nl(a.reviews))}${row("Media link", a.mediaLink ? linkOr(a.mediaLink, a.mediaLink) : "")}
    ${row("Domain", esc(a.domain))}${row("Timeline", esc(a.timeline))}${row("Budget", esc(a.budget))}${row("Extra", nl(a.extra))}${row("Found us", esc(a.referral))}
  </table>`)}
  ${card(`Files (${p.files.length})`, files || '<span style="color:#8a94ab">No files uploaded.</span>')}
  ${card("Build prompt · paste into Claude", `<div style="color:#8a94ab;font-size:12px;margin-bottom:8px">Suggested repo: <b style="color:#fff">${esc(slug)}</b> · also attached as ${esc(slug)}-brief.md</div><pre style="white-space:pre-wrap;word-break:break-word;background:#05080f;border:1px solid #232c47;border-radius:12px;padding:14px;font-size:12.5px;line-height:1.55;color:#dfe6f3;font-family:SFMono-Regular,Menlo,Consolas,monospace;margin:0">${esc(b.prompt)}</pre>`)}
  <p style="color:#6b7690;font-size:12px;text-align:center;margin-top:22px">Next step: ${esc(b.nextStep)}<br>Sent by Hey I am Nexora · ${esc(new Date().toLocaleString("en-US", { timeZone: "America/Los_Angeles" }))} PT</p>
</div></body></html>`;
}

function briefMarkdown(id, p, b, slug) {
  const a = p.answers;
  return `# ${a.business} — Nexora demo brief (${id})

**Lead:** ${b.lead} · **Brief strength:** ${p.strength || 0}% · **Timeline:** ${a.timeline || "—"} · **Budget:** ${a.budget || "—"}
**Contact:** ${a.name} · ${a.phone || ""} · ${a.email} · prefers ${a.contactPref || "—"}
**Suggested repo:** \`${slug}\`

## Summary
${b.summary}
${b.creative ? `\n**Creative direction:** ${b.creative}\n` : ""}
## Angles to feature
${(b.highlights || []).map((h) => `- ${h}`).join("\n") || "- —"}

## Dig up before building
${(b.gaps || []).map((g) => `- [ ] ${g}`).join("\n")}
${b.closing ? `\n## How to close\n${b.closing}\n` : ""}
## Files
${p.files.map((f) => `- [${f.kind}] ${f.name}${f.url ? ` — ${f.url}` : " (attached)"}`).join("\n") || "- none"}

---

# BUILD PROMPT

${b.prompt}
`;
}

function clientEmail(id, p) {
  const a = p.answers;
  const firstName = String(a.name).split(" ")[0];
  return `<!doctype html><html><body style="margin:0;background:#080d1a;font-family:-apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif;color:#e9edf5">
<div style="max-width:560px;margin:0 auto;padding:32px 20px">
  <div style="font-size:22px;font-weight:800">Nexora<span style="color:#f2674a">.</span></div>
  <h1 style="font-size:28px;letter-spacing:-.03em;margin:24px 0 10px">You're all set, ${esc(firstName)}! 🎉</h1>
  <p style="font-size:15px;line-height:1.65;color:#c9d1e2">Thanks for telling us about <b style="color:#fff">${esc(a.business)}</b>. Our team now has your full brief, and we're building your <b style="color:#fff">free custom website demo</b>. Expect your private preview link within <b style="color:#fff">24–48 hours</b>.</p>
  <div style="background:#111a2e;border:1px solid #232c47;border-radius:16px;padding:18px 20px;margin:20px 0">
    <div style="font-size:13px;color:#8a94ab">Request ID</div><div style="font-size:18px;font-weight:800;letter-spacing:.05em">${esc(id)}</div>
  </div>
  <p style="font-size:15px;line-height:1.65;color:#c9d1e2">Want to add more photos or change something? Just reply to this email. It comes straight to us.</p>
  <p style="margin:26px 0"><a href="https://www.nexoradigital.live/delivered-projects" style="display:inline-block;background:#f2674a;color:#fff;text-decoration:none;font-weight:700;border-radius:999px;padding:13px 22px">See websites we've built</a></p>
  <p style="font-size:14px;line-height:1.6;color:#c9d1e2">Talk soon,<br><b style="color:#fff">Zoheb Ashraf</b><br>Co-Founder &amp; Client Strategy Lead<br>Nexora Digital · Reno, NV<br><a href="https://www.nexoradigital.live" style="color:#ff8a5c">nexoradigital.live</a></p>
</div></body></html>`;
}

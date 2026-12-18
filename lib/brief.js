// Turns an intake submission into: summary, gaps to research, and a
// ready-to-paste build prompt for Claude. Works without any API key;
// when ANTHROPIC_API_KEY is set, Claude writes a richer version.

const has = (v) => (Array.isArray(v) ? v.length > 0 : v != null && String(v).trim() !== "");
const list = (v) => (Array.isArray(v) ? v.filter(has).join(", ") : v || "");

export const repoSlug = (name) =>
  String(name || "client").toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "").slice(0, 40) || "client";

export function socialsOf(a) {
  const s = a.socials || {};
  const out = [];
  const norm = (v, base) => (/^https?:\/\//i.test(v) ? v : base ? base + String(v).replace(/^@/, "") : v);
  if (has(s.instagram)) out.push(["Instagram", s.instagram, norm(s.instagram, "https://instagram.com/")]);
  if (has(s.facebook)) out.push(["Facebook", s.facebook, /^https?:/i.test(s.facebook) ? s.facebook : null]);
  if (has(s.tiktok)) out.push(["TikTok", s.tiktok, norm(s.tiktok, "https://www.tiktok.com/@")]);
  if (has(s.google)) out.push(["Google Business", s.google, /^https?:/i.test(s.google) ? s.google : null]);
  if (has(s.yelp)) out.push(["Yelp", s.yelp, /^https?:/i.test(s.yelp) ? s.yelp : null]);
  if (has(s.other)) out.push(["Other", s.other, /^https?:/i.test(s.other) ? s.other : null]);
  return out;
}

export function gapsOf(p) {
  const a = p.answers || {};
  const f = p.files || [];
  const g = [];
  const logos = f.filter((x) => x.kind === "logo");
  const photos = f.filter((x) => x.kind === "photos");
  if (!socialsOf(a).length) g.push("No socials given: search Instagram, Facebook, TikTok and Google Maps for the business name + city.");
  if (!a.socials?.google) g.push("Find their Google Business Profile: pull rating, review count, best reviews, hours, address, photos.");
  if (!logos.length) g.push("No logo uploaded: grab it from Instagram/Facebook profile picture or current site, or offer logo design.");
  if (photos.length < 6 && !has(a.mediaLink)) g.push(photos.length ? `Only ${photos.length} photo(s) uploaded: pull 10–15 more from socials / Google / current site.` : "No photos uploaded: pull 10–15 from socials / Google / current site.");
  if (!has(a.reviews)) g.push("No testimonials given: collect 3–6 real reviews (Google / Yelp / Facebook).");
  if (!has(a.hours) && !has(a.address)) g.push("Hours and address missing: confirm from Google or ask the client.");
  if (has(a.siteUrl)) g.push(`Audit current site ${a.siteUrl}: copy real services, prices, About text, photos; note what to improve.`);
  if (!has(a.services) || String(a.services).length < 40) g.push("Services/prices are thin: check menu, price list, or socials.");
  if (!has(a.colors) && !a.useLogoColors) g.push("No brand colors: sample them from the logo / storefront / Instagram grid.");
  return g;
}

export function leadScore(p) {
  const a = p.answers || {};
  let s = p.strength || 0;
  if (/ASAP|2–4/.test(a.timeline || "")) s += 15;
  if (/1,000|2,500/.test(a.budget || "")) s += 10;
  if (/Just exploring/.test(a.timeline || "")) s -= 15;
  if (/don't like/.test(a.hasSite || "")) s += 5;
  return s >= 85 ? "🔥 Hot" : s >= 60 ? "Warm" : "Cool";
}

function pagesFor(a) {
  const f = (a.features || []).join(" ").toLowerCase();
  const g = (a.goals || []).join(" ").toLowerCase();
  const sections = ["Hero with a clear headline, the business name, location and one primary call to action"];
  sections.push("Services / products with real names and prices");
  if (/menu|price/.test(f + g)) sections.push("Menu / price list (mobile-friendly, easy to scan)");
  if (/gallery|show off/.test(f + g)) sections.push("Photo / video gallery using their real photos");
  if (/review/.test(f) || has(a.reviews)) sections.push("Reviews / testimonials with star ratings");
  if (/booking|appointment/.test(f + g)) sections.push("Online booking flow (date, time, service) or a booking-request form");
  if (/quote|estimate/.test(f + g)) sections.push("Quote / estimate request form (with an instant estimator if it fits the industry)");
  if (/order|shop|sell|catering/.test(f + g)) sections.push("Ordering / shop / catering request section");
  if (/event/.test(f)) sections.push("Events or catering inquiry form");
  if (/hire|application/.test(g)) sections.push("Careers / apply section");
  if (/team|about/.test(f) || has(a.about)) sections.push("About / our story (owner, years in business, what makes them different)");
  if (/faq/.test(f)) sections.push("FAQ");
  if (/instagram/.test(f)) sections.push("Instagram feed / social section");
  sections.push("Contact: click-to-call, text, email, hours, Google Map & directions, socials");
  return [...new Set(sections)];
}

export function fallbackPrompt(p) {
  const a = p.answers || {};
  const files = p.files || [];
  const soc = socialsOf(a);
  const slug = repoSlug(a.business);
  const bilingual = (a.features || []).some((x) => /bilingual|spanish/i.test(x));
  const lines = [];
  lines.push(`Build a custom, modern, mobile-first DEMO website for **${a.business}**, a ${a.industry || "local business"} in ${a.location || "Reno, NV"}. This is a Nexora Digital (Reno, NV) client demo: it must feel 100% custom, premium and real, never like a template, so the owner says "yes" the moment they open it.`);
  lines.push("");
  lines.push("## Client");
  lines.push(`- Business: ${a.business}`);
  lines.push(`- Industry: ${a.industry || "—"}`);
  lines.push(`- Location / service area: ${a.location || "—"}`);
  if (has(a.address)) lines.push(`- Address: ${a.address}`);
  if (has(a.hours)) lines.push(`- Hours: ${a.hours}`);
  if (has(a.mobile)) lines.push(`- Notes: ${list(a.mobile)}`);
  lines.push(`- Owner / contact: ${a.name} · ${a.phone || ""} · ${a.email || ""}`);
  if (has(a.siteUrl)) lines.push(`- Current website: ${a.siteUrl}${/don't/.test(a.hasSite || "") ? " (client dislikes it; redesign)" : ""}`);
  if (soc.length) lines.push(`- Socials: ${soc.map(([k, v]) => `${k}: ${v}`).join(" · ")}`);
  lines.push("");
  lines.push("## Their story (in their words)");
  lines.push(a.about || "—");
  lines.push("");
  lines.push("## Services / products & prices");
  lines.push(a.services || "—");
  if (has(a.different)) { lines.push(""); lines.push("## What makes them different"); lines.push(a.different); }
  if (has(a.audience)) { lines.push(""); lines.push(`## Ideal customers\n${a.audience}`); }
  lines.push("");
  lines.push("## Goals for the site");
  lines.push(`- ${list(a.goals) || "Get more customers"}`);
  if (has(a.features)) lines.push(`- Requested features: ${list(a.features)}`);
  lines.push("");
  lines.push("## Pages & sections to build");
  pagesFor(a).forEach((s) => lines.push(`- ${s}`));
  lines.push("");
  lines.push("## Look & feel");
  lines.push(`- Vibe: ${list(a.vibe) || "modern, premium"}`);
  lines.push(`- Colors: ${a.useLogoColors ? "match the logo colors" : list(a.colors) || "derive from logo / photos"}`);
  if (has(a.inspo)) lines.push(`- Inspiration they like: ${a.inspo}`);
  lines.push("- Bold typography, smooth scroll animations, real photography, generous spacing, strong CTAs on every screen.");
  if (bilingual) lines.push("- Bilingual: English + Spanish toggle across all content.");
  lines.push("");
  lines.push("## Assets the client uploaded");
  if (files.length) files.forEach((f) => lines.push(`- [${f.kind}] ${f.name}${f.url ? ` → ${f.url}` : " (attached to the email)"}`));
  else lines.push("- None uploaded.");
  if (has(a.mediaLink)) lines.push(`- Media folder link: ${a.mediaLink}`);
  if (has(a.reviews)) { lines.push(""); lines.push("## Reviews / testimonials to feature"); lines.push(a.reviews); }
  lines.push("");
  lines.push("## Research before building (fill the gaps)");
  gapsOf(p).forEach((g) => lines.push(`- ${g}`));
  lines.push("- Use only real info. Where something is unknown, use clearly marked placeholders the client can confirm.");
  lines.push("");
  lines.push("## Tech & delivery");
  lines.push(`- Suggested GitHub repo: \`${slug}\` (Nexora creates it), deploy on Vercel.`);
  lines.push("- Fast (Lighthouse 95+), fully responsive, accessible, SEO-ready with LocalBusiness schema, meta/OG tags, favicon from logo.");
  lines.push("- Click-to-call and text buttons, sticky mobile CTA, forms that work (email the owner).");
  lines.push(`- Footer credit: "Website by Nexora Digital" linking to https://www.nexoradigital.live`);
  if (has(a.domain)) lines.push(`- Domain: ${a.domain}`);
  if (has(a.extra)) { lines.push(""); lines.push("## Extra notes from the client"); lines.push(a.extra); }
  return lines.join("\n");
}

export function fallbackBrief(p) {
  const a = p.answers || {};
  const files = p.files || [];
  const summary = [
    `${a.name} runs ${a.business}, a ${a.industry || "business"} in ${a.location || "—"}.`,
    has(a.goals) ? `They want the site to: ${list(a.goals).toLowerCase()}.` : "",
    has(a.vibe) ? `Style: ${list(a.vibe).toLowerCase()}.` : "",
    `Timeline: ${a.timeline || "not given"}${has(a.budget) ? ` · Budget: ${a.budget}` : ""}.`,
    `Uploaded ${files.length} file(s); brief strength ${p.strength || 0}%.`,
  ].filter(Boolean).join(" ");
  return {
    summary,
    highlights: [a.different, a.audience && `Customers: ${a.audience}`].filter(has),
    gaps: gapsOf(p),
    prompt: fallbackPrompt(p),
    nextStep: /ASAP/.test(a.timeline || "") ? "Build the demo today and text them the preview link." : "Build the demo within 24–48h and send the preview link.",
    lead: leadScore(p),
    ai: false,
  };
}

/* ---------------- Claude (optional) ---------------- */
export async function claude(messages, { system, max_tokens = 1500, timeoutMs = 25000 } = {}) {
  const key = process.env.ANTHROPIC_API_KEY;
  if (!key) return null;
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const r = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      signal: ctrl.signal,
      headers: { "content-type": "application/json", "x-api-key": key, "anthropic-version": "2023-06-01" },
      body: JSON.stringify({ model: process.env.ANTHROPIC_MODEL || "claude-sonnet-5-5", max_tokens, system, messages }),
    });
    if (!r.ok) { console.error("Claude error", r.status, await r.text().catch(() => "")); return null; }
    const j = await r.json();
    return (j.content || []).filter((c) => c.type === "text").map((c) => c.text).join("");
  } catch (e) {
    console.error("Claude call failed", e.message);
    return null;
  } finally {
    clearTimeout(t);
  }
}

export const parseJson = (txt) => {
  if (!txt) return null;
  const m = txt.match(/\{[\s\S]*\}/);
  try { return m ? JSON.parse(m[0]) : null; } catch { return null; }
};

export async function buildBrief(p) {
  const base = fallbackBrief(p);
  if (!process.env.ANTHROPIC_API_KEY) return base;
  const system = `You are Nexora, the AI intake assistant for Nexora Digital, a web design studio in Reno, NV that builds custom (never template) websites for local businesses and deploys them on GitHub + Vercel. The owner, Zoheb, builds a free demo site for each lead within 24-48 hours to close the deal. You turn a client's intake answers into a crisp internal brief. Only use facts given; never invent prices, reviews or history. Reply with JSON only.`;
  const user = `Client intake (JSON):\n${JSON.stringify({ answers: p.answers, files: p.files, notes: p.notes, strength: p.strength }, null, 2)}\n\nA baseline build prompt is below. Improve it into the best possible prompt for Claude to build this client's demo website: keep every real fact, add a creative direction (hero concept, signature interaction or feature that would wow THIS specific business, section order, copy tone) and keep the research checklist.\n\nBASELINE PROMPT:\n${base.prompt}\n\nReturn JSON with keys:\n- "summary": 3-4 sentence plain-English summary of the business and what they want\n- "highlights": array of up to 5 selling points / angles to feature\n- "gaps": array of specific things Zoheb should still research or ask\n- "creative": 2-3 sentences of creative direction for the demo\n- "closing": 2-3 tips for pitching/closing this client (what they care about)\n- "prompt": the complete improved build prompt in Markdown`;
  const out = parseJson(await claude([{ role: "user", content: user }], { system, max_tokens: 4000, timeoutMs: 45000 }));
  if (!out || !out.prompt) return base;
  return {
    ...base,
    summary: out.summary || base.summary,
    highlights: Array.isArray(out.highlights) && out.highlights.length ? out.highlights : base.highlights,
    gaps: Array.isArray(out.gaps) && out.gaps.length ? out.gaps : base.gaps,
    creative: out.creative || "",
    closing: out.closing || "",
    prompt: out.prompt,
    ai: true,
  };
}

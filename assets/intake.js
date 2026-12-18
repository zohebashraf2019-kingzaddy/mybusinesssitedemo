/* =====================================================================
   "Hey, I am Nexora" — conversational intake for Nexora Digital
   - Guided questions (works with zero API keys)
   - Live notes panel + brief-strength score
   - Logo / photo / document uploads (Vercel Blob, with email fallback)
   - Optional AI replies via /api/note (Claude) when configured
   - Review + submit to /api/submit (emails the brief + build prompt)
   ===================================================================== */
(() => {
  "use strict";

  const $ = (s, r = document) => r.querySelector(s);
  const el = (tag, attrs = {}, ...kids) => {
    const n = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) {
      if (v == null || v === false) continue;
      if (k === "class") n.className = v;
      else if (k === "html") n.innerHTML = v;
      else if (k.startsWith("on")) n.addEventListener(k.slice(2), v);
      else n.setAttribute(k, v === true ? "" : v);
    }
    for (const k of kids.flat()) if (k != null) n.append(k.nodeType ? k : document.createTextNode(k));
    return n;
  };
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const first = (s) => String(s || "").trim().split(/\s+/)[0] || "";
  const filled = (v) => (Array.isArray(v) ? v.length > 0 : v != null && String(v).trim() !== "");
  const ARROW = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12h14M13 6l6 6-6 6"/></svg>';
  const MIC = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/></svg>';
  const UP = '<svg viewBox="0 0 48 48" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><rect x="8" y="8" width="32" height="32" rx="8"/><path d="M24 31V18M18 23l6-6 6 6"/></svg>';

  /* ---------------- State ---------------- */
  const STORE_KEY = "nexora-intake-v1";
  const newId = () => {
    const d = new Date();
    const p = (n) => String(n).padStart(2, "0");
    return `NX-${String(d.getFullYear()).slice(2)}${p(d.getMonth() + 1)}${p(d.getDate())}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
  };
  const fresh = () => ({
    id: newId(),
    startedAt: Date.now(),
    a: { socials: {}, goals: [], features: [], vibe: [], colors: [] },
    files: { logo: [], photos: [], docs: [] }, // {name,type,size,url?,kind,thumb?,status}
    aiNotes: {}, // stepId -> AI insight
    done: {}, // stepId -> true (answered or skipped)
    idx: 0,
  });
  let S;
  try { S = JSON.parse(localStorage.getItem(STORE_KEY)) || null; } catch { S = null; }
  const resumed = !!(S && S.idx > 0 && !S.submitted);
  if (!S || S.submitted) S = fresh();
  const inline = new Map(); // fileKey -> base64 (fallback when blob storage isn't configured)
  const save = () => {
    try {
      const copy = { ...S, files: Object.fromEntries(Object.entries(S.files).map(([k, arr]) => [k, arr.filter((f) => f.url).map(({ thumb, ...f }) => f)])) };
      localStorage.setItem(STORE_KEY, JSON.stringify(copy));
    } catch { /* storage full or blocked; keep going */ }
  };

  /* ---------------- Question flow ---------------- */
  const INDUSTRIES = [
    ["🍽️", "Restaurant / Food truck"], ["☕", "Coffee / Drinks / Desserts"], ["💅", "Beauty / Lashes / Nails"],
    ["✂️", "Barbershop / Salon"], ["💆", "Spa / Massage / Wellness"], ["🚗", "Auto / Detailing / Tires"],
    ["🏗️", "Construction / Contractor"], ["🌿", "Landscaping / Cleaning / Junk"], ["🚚", "Trucking / Logistics"],
    ["🎉", "Events / Rentals / DJ"], ["🛍️", "Retail / Online store"], ["📸", "Creator / Photographer / Artist"],
    ["💼", "Professional services"], ["🏠", "Real estate"], ["🩺", "Healthcare"], ["✨", "Something else"],
  ];
  const GOALS = ["Get more calls", "Online bookings / appointments", "Quote or estimate requests", "Online orders / catering",
    "Sell products online", "Show off my work / gallery", "Look more professional & trustworthy", "Show up on Google",
    "Hire staff / take applications", "Share my menu / prices"];
  const FEATURES = ["Online booking", "Quote / estimate form", "Online ordering or shop", "Photo / video gallery", "Menu or price list",
    "Customer reviews", "Bilingual English + Spanish", "Instagram feed", "Google Map & directions", "FAQ",
    "Contact form", "Click-to-call / text button", "Events or catering requests", "Gift cards", "Team / about us", "Blog / news"];
  const VIBES = ["Modern & dark", "Clean & bright", "Luxury & elegant", "Bold & colorful", "Warm & friendly", "Rustic / western",
    "Playful & fun", "Minimal", "Cinematic / video-heavy", "Feminine & soft", "Street / urban", "Professional / corporate"];

  const STEPS = [
    { id: "name", group: "Contact", label: "Your name", kind: "text", placeholder: "First and last name", required: true, auto: "name",
      ask: () => ["Hey, I am **Nexora** 👋 I'm Nexora Digital's AI assistant.", "I'll ask a few quick questions about your business, take notes, and send everything to our team so they can build your **free custom demo** within 24–48 hours.", "First things first: what's your name?"],
      save: (a, v) => (a.name = v), note: (a) => `Contact: ${a.name}`,
      react: (a) => `Nice to meet you, ${first(a.name)}! 🙌` },

    { id: "business", group: "Business", label: "Business name", kind: "text", placeholder: "e.g. Rosa's Taqueria", required: true, auto: "organization",
      ask: () => "What's the name of your business? (Exactly how you want it on the site.)",
      save: (a, v) => (a.business = v), note: (a) => `Business: ${a.business}`,
      react: (a) => `**${a.business}**. Love that name.` },

    { id: "industry", group: "Business", label: "Industry", kind: "choice", options: INDUSTRIES, other: "Tell me what you do",
      ask: (a) => `What kind of business is ${a.business}?`,
      save: (a, v) => (a.industry = v), note: (a) => `Industry: ${a.industry}` },

    { id: "location", group: "Business", label: "Location / service area", kind: "text", placeholder: "e.g. Reno & Sparks, NV (or nationwide / online)", required: true,
      ask: () => "Where are you located, and what area do you serve?",
      save: (a, v) => (a.location = v), note: (a) => `Area: ${a.location}` },

    { id: "contact", group: "Contact", label: "Contact details", kind: "form",
      fields: [
        { key: "email", label: "Email", type: "email", required: true, auto: "email", placeholder: "you@business.com" },
        { key: "phone", label: "Phone", type: "tel", required: true, auto: "tel", placeholder: "(775) 555-0123" },
      ],
      chips: { key: "contactPref", label: "Best way to reach you", options: ["Text", "Call", "Email", "Instagram DM"] },
      ask: () => "Where should we send your demo? Drop your email and phone, and tell me the best way to reach you.",
      save: (a, v) => Object.assign(a, v),
      note: (a) => `Reach: ${a.email} · ${a.phone}${a.contactPref ? ` (prefers ${a.contactPref.toLowerCase()})` : ""}`,
      react: () => "Got it. We'll only use this to send your demo. No spam, ever." },

    { id: "hasSite", group: "Online presence", label: "Current website", kind: "choice",
      options: [["🌐", "Yes, I have a website"], ["🛠️", "I have one but I don't like it"], ["🚫", "No website yet"]],
      ask: () => "Do you have a website right now?",
      save: (a, v) => (a.hasSite = v),
      note: (a) => (a.hasSite.startsWith("No") ? "No website yet: fresh build" : null) },

    { id: "siteUrl", group: "Online presence", label: "Website link", kind: "text", placeholder: "yourbusiness.com", type: "url", required: true,
      when: (a) => a.hasSite && !a.hasSite.startsWith("No"),
      ask: (a) => (a.hasSite.includes("don't like") ? "No worries, that's what we're here for. What's the link? And feel free to add what you don't like about it." : "What's the link to your current site?"),
      save: (a, v) => (a.siteUrl = v), note: (a) => `Current site: ${a.siteUrl}${a.hasSite.includes("don't") ? " (wants redesign)" : ""}` },

    { id: "socials", group: "Online presence", label: "Social media", kind: "form", optional: true,
      fields: [
        { key: "instagram", label: "Instagram", placeholder: "@yourbusiness" },
        { key: "facebook", label: "Facebook", placeholder: "Page name or link" },
        { key: "tiktok", label: "TikTok", placeholder: "@yourbusiness" },
        { key: "google", label: "Google Business / Maps", placeholder: "Link or exact name on Google" },
        { key: "yelp", label: "Yelp", placeholder: "Link (optional)" },
        { key: "other", label: "YouTube / other", placeholder: "Any other links" },
      ],
      ask: () => "Now your socials. This is where we find your best photos and reviews, so the more the better. Fill in whatever you have.",
      save: (a, v) => (a.socials = v),
      note: (a) => { const s = Object.entries(a.socials || {}).filter(([, v]) => filled(v)); return s.length ? `Socials: ${s.map(([k, v]) => `${SOC_LABEL[k] || k} ${v}`).join(" · ")}` : null; },
      react: (a) => (Object.values(a.socials || {}).some(filled) ? "Perfect, our team will pull your best content from there. 📲" : "All good. We'll search for you online too.") },

    { id: "about", group: "Story & offer", label: "About the business", kind: "textarea", required: true, ai: true,
      placeholder: "How you started, how long you've been open, who runs it, what you're proud of…",
      ask: (a) => `Tell me the story of ${a.business}. How did it start, how long have you been doing it, and who's behind it? Write it like you'd tell a customer.`,
      save: (a, v) => (a.about = v), note: (a) => `Story: ${clip(a.about, 140)}` },

    { id: "services", group: "Story & offer", label: "Services / products & prices", kind: "textarea", required: true, ai: true,
      placeholder: "e.g.\nFull detail – $180\nCeramic coating – from $650\nInterior only – $120",
      ask: () => "What do you sell or offer? List your main services or products, with prices if you're comfortable sharing. (You can upload a menu or price list later too.)",
      save: (a, v) => (a.services = v), note: (a) => `Offer: ${clip(a.services.replace(/\n+/g, " · "), 160)}` },

    { id: "different", group: "Story & offer", label: "What makes you different", kind: "textarea", optional: true, ai: true,
      placeholder: "Family-owned, 10+ years, same-day service, bilingual, licensed & insured…",
      ask: () => "What makes you different from the competition? Why do customers pick you?",
      save: (a, v) => (a.different = v), note: (a) => `Edge: ${clip(a.different, 140)}` },

    { id: "audience", group: "Story & offer", label: "Ideal customers", kind: "text", optional: true,
      placeholder: "e.g. Busy families in South Reno, car enthusiasts, brides…",
      ask: () => "Who are your ideal customers?",
      save: (a, v) => (a.audience = v), note: (a) => `Customers: ${a.audience}` },

    { id: "hours", group: "Business", label: "Hours & address", kind: "form", optional: true,
      fields: [
        { key: "hours", label: "Hours", placeholder: "Mon–Fri 9–6, Sat 10–4", full: true },
        { key: "address", label: "Address (or service area only)", placeholder: "123 Main St, Reno NV", full: true },
      ],
      chips: { key: "mobile", label: "", options: ["We're mobile / no storefront", "By appointment only"], multi: true },
      ask: () => "What are your hours, and where can customers find you?",
      save: (a, v) => Object.assign(a, v),
      note: (a) => [a.hours && `Hours: ${a.hours}`, a.address && `Address: ${a.address}`, a.mobile && a.mobile.length && a.mobile.join(", ")].filter(Boolean).join(" · ") || null },

    { id: "goals", group: "Goals & features", label: "Website goals", kind: "multi", options: GOALS, other: "Another goal",
      ask: () => "What do you want your new website to do for you? Pick everything that matters.",
      save: (a, v) => (a.goals = v), note: (a) => `Goals: ${a.goals.join(", ")}`,
      react: (a) => (a.goals.length > 3 ? "Love the ambition. Let's make it work hard for you. 💪" : "Clear goals. That makes for a sharper site.") },

    { id: "features", group: "Goals & features", label: "Features wanted", kind: "multi", options: FEATURES, other: "Something else", optional: true,
      ask: () => "Which features would you like? (Not sure? Skip it and we'll recommend what fits.)",
      save: (a, v) => (a.features = v), note: (a) => `Features: ${a.features.join(", ")}` },

    { id: "vibe", group: "Look & feel", label: "Style / vibe", kind: "multi", options: VIBES, max: 3,
      ask: () => "How should your website feel? Pick up to 3.",
      save: (a, v) => (a.vibe = v), note: (a) => `Vibe: ${a.vibe.join(", ")}` },

    { id: "colors", group: "Look & feel", label: "Brand colors", kind: "colors", optional: true,
      ask: () => "Do you have brand colors? Pick up to 3, or tell me to use the colors from your logo.",
      save: (a, v) => Object.assign(a, v),
      note: (a) => (a.useLogoColors ? "Colors: match the logo" : a.colors.length ? `Colors: ${a.colors.join(", ")}` : null) },

    { id: "inspo", group: "Look & feel", label: "Websites you like", kind: "textarea", optional: true,
      placeholder: "Links to sites you love (any industry) + what you like about them",
      ask: () => "Any websites you love the look of? Even competitors or big brands. Paste links and tell me what you like.",
      save: (a, v) => (a.inspo = v), note: (a) => `Inspiration: ${clip(a.inspo, 140)}` },

    { id: "logo", group: "Assets", label: "Logo", kind: "files", bucket: "logo", accept: "image/*,.svg,.pdf,.ai,.eps", multiple: true, optional: true,
      ask: () => "Time for the fun part. 🎨 Upload your logo. The highest quality version you have (PNG with a transparent background is perfect).",
      note: (a, s) => (s.files.logo.length ? `Logo: ${s.files.logo.length} file(s) uploaded` : null),
      react: (a, s) => (s.files.logo.length ? "Looking sharp. ✨" : "No logo yet? No problem. Nexora also designs logos and branding.") },

    { id: "photos", group: "Assets", label: "Photos & videos", kind: "files", bucket: "photos", accept: "image/*,video/*", multiple: true, optional: true,
      extra: { key: "mediaLink", placeholder: "Got more? Paste a Google Drive / Dropbox / iCloud link" },
      ask: () => "Now your photos: your work, your space, your team, your products. Real photos make the demo feel like *you*. Upload as many as you like (big videos? paste a link below).",
      save: (a, v) => Object.assign(a, v),
      note: (a, s) => { const n = s.files.photos.length; return n || a.mediaLink ? `Media: ${n} uploaded${a.mediaLink ? ` + link ${a.mediaLink}` : ""}` : null; },
      react: (a, s) => (s.files.photos.length >= 5 ? "These are great. Our designers are going to love this. 📸" : s.files.photos.length ? "Nice! We'll also pull more from your socials." : "All good. We'll grab photos from your socials and Google.") },

    { id: "docs", group: "Assets", label: "Menu / price list / documents", kind: "files", bucket: "docs", accept: "image/*,.pdf,.doc,.docx,.txt,.xls,.xlsx,.csv", multiple: true, optional: true,
      ask: () => "Do you have a menu, price list, flyer, business card, or any document we should see? Upload it here.",
      note: (a, s) => (s.files.docs.length ? `Docs: ${s.files.docs.map((f) => f.name).join(", ")}` : null) },

    { id: "reviews", group: "Story & offer", label: "Reviews / testimonials", kind: "textarea", optional: true,
      placeholder: "Paste a few favorite reviews, or tell us where to find them (Google, Yelp, Facebook…)",
      ask: () => "Any customer reviews or testimonials you'd love to show off? Paste a few, or tell us where to find them.",
      save: (a, v) => (a.reviews = v), note: (a) => `Reviews: ${clip(a.reviews, 120)}` },

    { id: "domain", group: "Logistics", label: "Domain", kind: "choice", optional: true,
      options: [["✅", "I already own a domain"], ["🆕", "I need a domain"], ["🤷", "Not sure what that is"]],
      other: "Type your domain (e.g. mybusiness.com)",
      ask: () => "Do you own a domain name (like yourbusiness.com)?",
      save: (a, v) => (a.domain = v), note: (a) => `Domain: ${a.domain}` },

    { id: "timeline", group: "Logistics", label: "Timeline", kind: "choice",
      options: [["⚡", "ASAP"], ["🗓️", "Within 2–4 weeks"], ["📆", "Within 1–2 months"], ["🧭", "Just exploring"]],
      ask: () => "When would you like your new site live?",
      save: (a, v) => (a.timeline = v), note: (a) => `Timeline: ${a.timeline}` },

    { id: "budget", group: "Logistics", label: "Budget", kind: "choice", optional: true,
      options: [["", "Under $500"], ["", "$500 – $1,000"], ["", "$1,000 – $2,500"], ["", "$2,500+"], ["", "Not sure yet"]],
      ask: () => "Last couple! Roughly what budget do you have in mind? (Helps us recommend the right package. Totally optional.)",
      save: (a, v) => (a.budget = v), note: (a) => `Budget: ${a.budget}` },

    { id: "extra", group: "Logistics", label: "Anything else", kind: "form", optional: true,
      fields: [
        { key: "extra", label: "Anything else we should know?", type: "textarea", placeholder: "Ideas, must-haves, things to avoid, deadlines…", full: true },
      ],
      chips: { key: "referral", label: "How did you hear about Nexora?", options: ["Instagram", "TikTok", "Facebook", "Google", "Friend / referral", "Saw a site you built", "Other"] },
      ask: () => "Anything else you want our team to know? And how did you find us?",
      save: (a, v) => Object.assign(a, v),
      note: (a) => [a.extra && `Extra: ${clip(a.extra, 140)}`, a.referral && `Found us via ${a.referral}`].filter(Boolean).join(" · ") || null },

    { id: "review", group: null, kind: "review",
      ask: (a) => `That's everything, ${first(a.name)}! 🎉 Here's what I'll send to the Nexora team. Tap **Edit** to change anything, then hit submit.` },
  ];
  const stepById = Object.fromEntries(STEPS.map((s) => [s.id, s]));
  const fmtPhone = (p) => { const d = p.replace(/\D/g, "").replace(/^1(?=\d{10}$)/, ""); return d.length === 10 ? `(${d.slice(0, 3)}) ${d.slice(3, 6)}-${d.slice(6)}` : p; };
  const SOC_LABEL = { instagram: "IG", facebook: "FB", tiktok: "TikTok", google: "Google", yelp: "Yelp", other: "Other" };
  const clip = (s, n) => { s = String(s || "").trim(); return s.length > n ? s.slice(0, n - 1) + "…" : s; };

  /* ---------------- Rendering: messages ---------------- */
  const stream = $("#stream");
  const composer = $("#composer");
  const md = (s) => esc(s).replace(/\*\*(.+?)\*\*/g, "<b>$1</b>").replace(/\*(.+?)\*/g, "<i>$1</i>");
  const scrollDown = () => requestAnimationFrame(() => (stream.scrollTop = stream.scrollHeight));

  function aiBubble(text) {
    const m = el("div", { class: "msg ai" }, el("span", { class: "orb sm" }, el("i")), el("div", { class: "bubble", html: md(text) }));
    stream.append(m); scrollDown(); return m;
  }
  function userBubble(text, stepId, thumbs = []) {
    const bubble = el("div", { class: "bubble" }, text);
    if (thumbs.length) bubble.append(el("div", { class: "msg-thumbs" }, thumbs.slice(0, 8).map((t) => el("img", { src: t, alt: "" }))));
    const m = el("div", { class: "msg user" }, bubble);
    if (stepId && stepById[stepId]) m.append(el("button", { class: "edit-link", type: "button", onclick: () => editStep(stepId) }, "Edit"));
    stream.append(m); scrollDown();
  }
  async function say(lines, { fast = false } = {}) {
    lines = (Array.isArray(lines) ? lines : [lines]).filter(Boolean);
    for (const line of lines) {
      const t = el("div", { class: "msg ai" }, el("span", { class: "orb sm thinking" }, el("i")), el("div", { class: "bubble typing" }, el("i"), el("i"), el("i")));
      stream.append(t); scrollDown();
      await sleep(fast ? 250 : Math.min(1300, 420 + line.length * 9));
      t.remove();
      const m = aiBubble(line);
      if (Voice.on) await Voice.speak(line, m);
    }
  }

  /* ---------------- Rendering: composer per question type ---------------- */
  let busy = false;
  const setBusy = (b) => { busy = b; composer.classList.toggle("busy", b); };

  function hintRow(step, extraText) {
    const row = el("div", { class: "hint" }, el("span", {}, extraText || (step.optional ? "Optional" : "")));
    if (step.optional) row.append(el("button", { class: "skip", type: "button", onclick: () => answer(step, null, "Skip for now") }, "Skip"));
    return row;
  }
  const sendBtn = (onclick) => el("button", { class: "send", type: "button", "aria-label": "Send", html: ARROW, onclick });

  function renderComposer(step) { renderComposerBase(step); Voice.attach(step); }
  function renderComposerBase(step) {
    composer.innerHTML = "";
    const a = S.a;
    const err = el("p", { class: "err", role: "alert" });
    const fail = (msg) => { err.textContent = msg; };

    if (step.kind === "text") {
      const inp = el("input", { class: "inp", type: step.type || "text", placeholder: step.placeholder || "", autocomplete: step.auto || "off", enterkeyhint: "send", value: currentValue(step) || "" });
      const go = () => {
        let v = inp.value.trim();
        if (!v) return step.optional ? answer(step, null, "Skip for now") : fail("Just need a quick answer here.");
        if (step.type === "url" && !/^https?:\/\//i.test(v)) v = "https://" + v.replace(/^\/+/, "");
        answer(step, v, v);
      };
      inp.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); go(); } });
      composer.append(hintRow(step), err, el("div", { class: "row" }, inp, sendBtn(go)));
      focus(inp);
    }

    else if (step.kind === "textarea") {
      const ta = el("textarea", { class: "ta", placeholder: step.placeholder || "", rows: 4 });
      ta.value = currentValue(step) || "";
      const go = () => {
        const v = ta.value.trim();
        if (!v) return step.optional ? answer(step, null, "Skip for now") : fail("Give me a little something here. A few sentences is perfect.");
        answer(step, v, v);
      };
      ta.addEventListener("keydown", (e) => { if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) { e.preventDefault(); go(); } });
      composer.append(hintRow(step, step.optional ? "Optional · Ctrl/⌘ + Enter to send" : "Ctrl/⌘ + Enter to send"), err, el("div", { class: "row" }, ta, sendBtn(go)));
      focus(ta);
    }

    else if (step.kind === "choice") {
      const set = el("div", { class: "chip-set" });
      for (const [e, label] of step.options) {
        set.append(el("button", { class: "chip", type: "button", onclick: () => answer(step, label, `${e ? e + " " : ""}${label}`) }, e ? el("span", { class: "e" }, e) : null, label));
      }
      composer.append(hintRow(step), set);
      if (step.other) {
        const inp = el("input", { class: "inp", placeholder: step.other + "…", enterkeyhint: "send" });
        const go = () => { const v = inp.value.trim(); if (v) answer(step, v, v); };
        inp.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); go(); } });
        composer.append(el("div", { class: "row" }, inp, sendBtn(go)));
      }
    }

    else if (step.kind === "multi") {
      const prev = new Set(a[step.id] || []);
      const set = el("div", { class: "chip-set" });
      const picked = () => [...set.querySelectorAll('[aria-pressed="true"]')].map((b) => b.dataset.v);
      for (const label of step.options) {
        const b = el("button", { class: "chip", type: "button", "aria-pressed": String(prev.has(label)), "data-v": label }, label);
        b.addEventListener("click", () => {
          const on = b.getAttribute("aria-pressed") !== "true";
          if (on && step.max && picked().length >= step.max) return fail(`Pick up to ${step.max}. Unselect one to swap.`);
          err.textContent = "";
          b.setAttribute("aria-pressed", String(on));
        });
        set.append(b);
      }
      const other = step.other ? el("input", { class: "inp", placeholder: step.other + " (optional)" }) : null;
      const go = () => {
        const v = picked();
        if (other && other.value.trim()) v.push(other.value.trim());
        if (!v.length) return step.optional ? answer(step, null, "Skip for now") : fail("Pick at least one.");
        answer(step, v, v.join(", "));
      };
      composer.append(hintRow(step, step.max ? `Choose up to ${step.max}` : "Choose all that apply"), err, set);
      composer.append(el("div", { class: "row" }, other || el("span", { style: "flex:1" }), sendBtn(go)));
    }

    else if (step.kind === "form") {
      const grid = el("div", { class: "form-grid" });
      const inputs = {};
      const prevObj = step.id === "socials" ? a.socials || {} : a;
      for (const f of step.fields) {
        const inp = f.type === "textarea"
          ? el("textarea", { class: "ta", placeholder: f.placeholder || "", rows: 3 })
          : el("input", { class: "inp", type: f.type || "text", placeholder: f.placeholder || "", autocomplete: f.auto || "off" });
        inp.value = prevObj[f.key] || "";
        inputs[f.key] = inp;
        grid.append(el("label", { class: f.full || f.type === "textarea" ? "full" : null }, el("span", { class: f.required ? "req" : null }, f.label), inp));
      }
      let chipVal = step.chips?.multi ? new Set(a[step.chips.key] || []) : a[step.chips?.key] || null;
      let chipBox = null;
      if (step.chips) {
        chipBox = el("div", { class: "chip-set" });
        for (const o of step.chips.options) {
          const isOn = step.chips.multi ? chipVal.has(o) : chipVal === o;
          const b = el("button", { class: "chip", type: "button", "aria-pressed": String(isOn) }, o);
          b.addEventListener("click", () => {
            if (step.chips.multi) {
              chipVal.has(o) ? chipVal.delete(o) : chipVal.add(o);
              b.setAttribute("aria-pressed", String(chipVal.has(o)));
            } else {
              chipVal = chipVal === o ? null : o;
              chipBox.querySelectorAll(".chip").forEach((c) => c.setAttribute("aria-pressed", String(c.textContent === chipVal)));
            }
          });
          chipBox.append(b);
        }
      }
      const go = () => {
        const v = {};
        for (const f of step.fields) v[f.key] = inputs[f.key].value.trim();
        for (const f of step.fields) {
          if (f.required && !v[f.key]) return fail(`${f.label} is needed so we can send your demo.`);
          if (f.type === "email" && v[f.key] && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v[f.key])) return fail("That email doesn't look quite right.");
          if (f.type === "tel" && v[f.key] && v[f.key].replace(/\D/g, "").length < 7) return fail("Double-check that phone number.");
        }
        if (step.chips) v[step.chips.key] = step.chips.multi ? [...chipVal] : chipVal;
        for (const f of step.fields) if (f.type === "tel" && v[f.key]) v[f.key] = fmtPhone(v[f.key]);
        const anything = Object.values(v).some(filled);
        if (!anything) return step.optional ? answer(step, null, "Skip for now") : fail("Fill in at least one.");
        const summary = step.fields.filter((f) => v[f.key]).map((f) => `${f.label.replace(/\?$/, "")}: ${v[f.key]}`)
          .concat(step.chips && filled(v[step.chips.key]) ? [`${(step.chips.label || "Note").replace(/\?$/, "")}: ${[].concat(v[step.chips.key]).join(", ")}`] : [])
          .join("\n");
        answer(step, v, summary);
      };
      composer.append(hintRow(step), err, grid);
      if (chipBox) composer.append(step.chips.label ? el("div", { class: "hint" }, step.chips.label) : null, chipBox);
      composer.append(el("div", { class: "actions" }, el("button", { class: "btn", type: "button", onclick: go, html: "Continue " + ARROW })));
      focus(Object.values(inputs)[0]);
    }

    else if (step.kind === "colors") {
      const defaults = a.colors?.length ? a.colors : ["#f2674a", "#0b1220", "#ffffff"];
      const wrap = el("div", { class: "colors" });
      const pickers = [];
      ["Primary", "Secondary", "Accent"].forEach((lbl, i) => {
        const on = el("input", { type: "checkbox", checked: i < (a.colors?.length || 0) });
        const p = el("input", { type: "color", value: defaults[i] || "#ffffff", "aria-label": lbl, oninput: () => (on.checked = true) });
        pickers.push({ p, on });
        wrap.append(el("label", { class: "swatch" }, p, el("span", {}, el("span", {}, lbl), " "), on));
      });
      const logoBox = el("input", { type: "checkbox", checked: !!a.useLogoColors });
      const go = () => {
        const colors = pickers.filter((x) => x.on.checked).map((x) => x.p.value);
        if (!colors.length && !logoBox.checked) return answer(step, null, "Skip for now");
        answer(step, { colors, useLogoColors: logoBox.checked }, [logoBox.checked ? "Use my logo colors" : null, colors.length ? `Colors: ${colors.join(", ")}` : null].filter(Boolean).join("\n"));
      };
      composer.append(hintRow(step, "Tap a swatch to pick · the box keeps it"), wrap,
        el("label", { class: "check" }, logoBox, el("span", {}, "Just match my logo colors")),
        el("div", { class: "actions" }, el("button", { class: "btn", type: "button", onclick: go, html: "Continue " + ARROW })));
    }

    else if (step.kind === "files") renderFiles(step, err);
    else if (step.kind === "review") renderReview();
  }

  const focus = (n) => { if (n && matchMedia("(pointer:fine)").matches) setTimeout(() => n.focus(), 60); };
  function currentValue(step) {
    const v = S.a[step.id === "business" ? "business" : step.id];
    return typeof v === "string" ? v : "";
  }

  /* ---------------- Files ---------------- */
  const MAX_UPLOAD = 4.2 * 1024 * 1024; // Vercel function body limit is ~4.5MB
  const INLINE_BUDGET = 3.2 * 1024 * 1024; // fallback: attach to email
  let blobAvailable = true;

  function renderFiles(step, err) {
    const bucket = S.files[step.bucket];
    const input = el("input", { type: "file", accept: step.accept, multiple: step.multiple, hidden: true });
    const grid = el("div", { class: "file-grid" });
    const drop = el("div", { class: "drop", role: "button", tabindex: "0", html: `${UP}<b>Tap to upload${step.bucket === "photos" ? " photos" : ""}</b><small>${step.bucket === "logo" ? "PNG, SVG, JPG or PDF" : step.bucket === "photos" ? "Photos, or short videos under 4MB" : "PDF, image, Word or Excel"}</small>` });
    drop.addEventListener("click", () => input.click());
    drop.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); input.click(); } });
    ["dragenter", "dragover"].forEach((t) => drop.addEventListener(t, (e) => { e.preventDefault(); drop.classList.add("over"); }));
    ["dragleave", "drop"].forEach((t) => drop.addEventListener(t, (e) => { e.preventDefault(); drop.classList.remove("over"); }));
    drop.addEventListener("drop", (e) => addFiles([...e.dataTransfer.files]));
    input.addEventListener("change", () => { addFiles([...input.files]); input.value = ""; });

    const draw = () => {
      grid.innerHTML = "";
      bucket.forEach((f, i) => {
        const card = el("div", { class: "fcard" + (step.bucket === "logo" ? " logo" : "") });
        if (f.thumb || (f.url && /^image\//.test(f.type))) card.append(el("img", { src: f.thumb || f.url, alt: f.name }));
        else card.append(el("span", {}, (f.name.split(".").pop() || "file").toUpperCase()));
        const st = { uploading: ["Uploading…", ""], ok: ["✓ Saved", "ok"], inline: ["✓ Attached", "ok"], error: [f.error || "Failed", "bad"] }[f.status] || ["", ""];
        if (st[0]) card.append(el("span", { class: "st " + st[1] }, st[0]));
        card.append(el("button", { class: "x", type: "button", "aria-label": "Remove " + f.name, onclick: () => { bucket.splice(i, 1); inline.delete(f.key); draw(); refreshNotes(); save(); } }, "✕"));
        grid.append(card);
      });
      cont.disabled = bucket.some((f) => f.status === "uploading");
    };

    async function addFiles(list) {
      err.textContent = "";
      for (const file of list) {
        const rec = { key: Math.random().toString(36).slice(2), name: file.name, type: file.type || "application/octet-stream", size: file.size, kind: step.bucket, status: "uploading" };
        bucket.push(rec); draw();
        try {
          const prepared = await prepare(file, step.bucket);
          rec.type = prepared.type; rec.size = prepared.blob.size; rec.name = prepared.name;
          if (/^image\//.test(rec.type)) rec.thumb = await thumbOf(prepared.blob);
          if (prepared.blob.size > MAX_UPLOAD) throw new Error(/^video/.test(rec.type) ? "Too big, paste a link" : "Over 4MB");
          await upload(rec, prepared.blob);
        } catch (e) {
          rec.status = "error"; rec.error = e.message || "Failed";
          fail(`${file.name}: ${rec.error}.${/link/.test(rec.error) ? " Use the link box below for big videos." : ""}`);
        }
        draw(); refreshNotes(); save();
      }
    }

    const cont = el("button", { class: "btn", type: "button", html: "Continue " + ARROW, onclick: () => {
      const good = bucket.filter((f) => f.status === "ok" || f.status === "inline");
      bucket.splice(0, bucket.length, ...good);
      const extraVal = extra ? extra.value.trim() : "";
      if (!good.length && !extraVal) return answer(step, step.extra ? { [step.extra.key]: "" } : null, "Skip for now");
      const txt = [good.length ? `Uploaded ${good.length} file${good.length > 1 ? "s" : ""}` : null, extraVal ? `Link: ${extraVal}` : null].filter(Boolean).join("\n");
      answer(step, step.extra ? { [step.extra.key]: extraVal } : null, txt, good.filter((f) => f.thumb || /^image\//.test(f.type)).map((f) => f.thumb || f.url));
    } });
    const extra = step.extra ? el("input", { class: "inp", placeholder: step.extra.placeholder, value: S.a[step.extra.key] || "" }) : null;

    composer.append(hintRow(step, "Optional · you can always send more later"), err, drop, input, grid);
    if (extra) composer.append(el("div", { class: "row", style: "margin-bottom:12px" }, extra));
    composer.append(el("div", { class: "actions" }, cont));
    draw();
  }

  async function prepare(file, bucket) {
    const isImg = /^image\/(jpeg|png|webp|heic|heif)$/i.test(file.type) || /\.(jpe?g|png|webp|heic)$/i.test(file.name);
    if (!isImg) return { blob: file, type: file.type || "application/octet-stream", name: file.name };
    const maxDim = bucket === "logo" ? 2000 : 2200;
    const needs = file.size > 1.8 * 1024 * 1024 || /heic|heif/i.test(file.type) || bucket !== "logo";
    if (!needs) return { blob: file, type: file.type, name: file.name };
    try {
      const bmp = await createImageBitmap(file);
      const scale = Math.min(1, maxDim / Math.max(bmp.width, bmp.height));
      const c = document.createElement("canvas");
      c.width = Math.round(bmp.width * scale); c.height = Math.round(bmp.height * scale);
      c.getContext("2d").drawImage(bmp, 0, 0, c.width, c.height);
      const keepPng = bucket === "logo" && /png/i.test(file.type);
      const type = keepPng ? "image/png" : "image/jpeg";
      const blob = await new Promise((r) => c.toBlob(r, type, 0.86));
      if (!blob) throw 0;
      const base = file.name.replace(/\.[^.]+$/, "");
      return blob.size < file.size || /heic/i.test(file.type) ? { blob, type, name: `${base}.${keepPng ? "png" : "jpg"}` } : { blob: file, type: file.type, name: file.name };
    } catch {
      return { blob: file, type: file.type || "image/jpeg", name: file.name };
    }
  }
  async function thumbOf(blob) {
    try {
      const bmp = await createImageBitmap(blob);
      const s = 160 / Math.max(bmp.width, bmp.height);
      const c = document.createElement("canvas");
      c.width = Math.max(1, Math.round(bmp.width * Math.min(1, s))); c.height = Math.max(1, Math.round(bmp.height * Math.min(1, s)));
      c.getContext("2d").drawImage(bmp, 0, 0, c.width, c.height);
      return c.toDataURL("image/jpeg", 0.7);
    } catch { return null; }
  }
  async function upload(rec, blob) {
    if (blobAvailable) {
      const slug = (S.a.business || "client").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40) || "client";
      const qs = new URLSearchParams({ filename: rec.name, folder: `${S.id}-${slug}/${rec.kind}` });
      try {
        const r = await fetch(`/api/upload?${qs}`, { method: "POST", headers: { "content-type": rec.type }, body: blob });
        if (r.ok) { const j = await r.json(); rec.url = j.url; rec.status = "ok"; return; }
        if (r.status !== 501 && r.status !== 404) throw new Error((await r.json().catch(() => ({}))).error || "Upload failed");
        blobAvailable = false; // storage not configured → fall back to email attachments
      } catch (e) {
        if (blobAvailable) throw e;
      }
    }
    const used = [...inline.values()].reduce((n, v) => n + v.length * 0.75, 0);
    if (used + blob.size > INLINE_BUDGET) throw new Error("Too many files, send the rest by email");
    const b64 = await new Promise((res, rej) => { const fr = new FileReader(); fr.onload = () => res(String(fr.result).split(",")[1]); fr.onerror = rej; fr.readAsDataURL(blob); });
    inline.set(rec.key, b64);
    rec.status = "inline";
  }

  /* ---------------- Flow control ---------------- */
  const visible = () => STEPS.filter((s) => !s.when || s.when(S.a));
  let editing = null;

  async function answer(step, value, displayText, thumbs) {
    if (busy) return;
    Voice.stopListening();
    setBusy(true);
    composer.innerHTML = "";
    userBubble(displayText, step.id, thumbs || []);
    if (step.save) {
      if (value == null) {
        // clear anything the step would have set
        if (step.kind === "form") step.fields.forEach((f) => (step.id === "socials" ? (S.a.socials = {}) : delete S.a[f.key]));
        else if (step.kind === "multi") S.a[step.id] = [];
        else if (step.kind === "colors") Object.assign(S.a, { colors: [], useLogoColors: false });
        else if (step.kind !== "files") delete S.a[step.id === "business" ? "business" : step.id];
      } else step.save(S.a, value);
    }
    S.done[step.id] = true;
    delete S.aiNotes[step.id];
    refreshNotes(); save();

    // optional AI insight for open-ended answers
    let aiReply = null;
    if (step.ai && value) aiReply = await aiNote(step, value);
    if (aiReply?.note) { S.aiNotes[step.id] = aiReply.note; refreshNotes(); save(); }

    const reaction = aiReply?.reply || (value != null && step.react ? step.react(S.a, S) : null);
    if (reaction) await say(reaction);

    if (editing) { editing = null; return goTo(STEPS.findIndex((s) => s.id === "review")); }
    goNext();
  }

  function goNext() {
    let i = S.idx + 1;
    while (i < STEPS.length && STEPS[i].when && !STEPS[i].when(S.a)) i++;
    goTo(i);
  }

  async function goTo(i, { silent = false } = {}) {
    S.idx = Math.min(i, STEPS.length - 1);
    save();
    const step = STEPS[S.idx];
    updateProgress();
    setBusy(true);
    if (!silent) await say(step.ask(S.a, S));
    setBusy(false);
    renderComposer(step);
    scrollDown();
  }

  async function editStep(id) {
    if (busy || S.submitted) return;
    const i = STEPS.findIndex((s) => s.id === id);
    if (i < 0) return;
    editing = id;
    Voice.stopListening();
    composer.innerHTML = "";
    S.idx = i;
    await say(`Sure, let's update that. ${STEPS[i].ask(S.a, S) instanceof Array ? STEPS[i].ask(S.a, S).slice(-1)[0] : STEPS[i].ask(S.a, S)}`, { fast: true });
    renderComposer(STEPS[i]);
  }

  function updateProgress() {
    const vis = visible().filter((s) => s.kind !== "review");
    const answered = vis.filter((s) => S.done[s.id]).length;
    const pct = Math.round((answered / vis.length) * 100);
    $("#progressFill").style.width = pct + "%";
    const step = STEPS[S.idx];
    $("#progressLabel").textContent = step.kind === "review" ? "Review & submit" : `${step.group} · ${pct}%`;
  }

  /* ---------------- Notes panel ---------------- */
  const WEIGHTS = { name: 4, business: 6, industry: 5, location: 5, contact: 8, siteUrl: 4, socials: 10, about: 10, services: 10, different: 5, audience: 3, hours: 4, goals: 6, features: 4, vibe: 4, colors: 3, inspo: 3, logo: 8, photos: 10, docs: 3, reviews: 3, domain: 2, timeline: 2, budget: 1, extra: 1 };
  function hasContent(id) {
    const a = S.a;
    switch (id) {
      case "contact": return filled(a.email) && filled(a.phone);
      case "socials": return Object.values(a.socials || {}).some(filled);
      case "hours": return filled(a.hours) || filled(a.address);
      case "colors": return filled(a.colors) || a.useLogoColors;
      case "logo": case "docs": return S.files[id].length > 0;
      case "photos": return S.files.photos.length > 0 || filled(a.mediaLink);
      case "extra": return filled(a.extra) || filled(a.referral);
      default: return filled(a[id]);
    }
  }
  function strength() {
    let have = 0, total = 0;
    for (const s of visible()) {
      const w = WEIGHTS[s.id]; if (!w) continue;
      total += w; if (hasContent(s.id)) have += w;
    }
    if (S.a.hasSite && S.a.hasSite.startsWith("No")) { total += 4; have += 4; } // no site isn't a gap
    return total ? Math.round((have / total) * 100) : 0;
  }
  function missing() {
    const out = [];
    const a = S.a;
    if (S.done.socials && !hasContent("socials")) out.push("Socials (we'll search online)");
    if (S.done.logo && !S.files.logo.length) out.push("Logo (may need logo design)");
    if (S.done.photos && !hasContent("photos")) out.push("Photos (pull from socials / Google)");
    if (S.done.reviews && !filled(a.reviews)) out.push("Reviews (check Google / Yelp)");
    if (S.done.hours && !hasContent("hours")) out.push("Hours & address");
    return out;
  }
  function refreshNotes() {
    const groups = {};
    let count = 0;
    for (const s of visible()) {
      if (!s.group || !S.done[s.id] || !s.note || !hasContent(s.id)) continue;
      const n = s.note(S.a, S);
      if (n) { (groups[s.group] ||= []).push({ t: n }); count++; }
      if (S.aiNotes[s.id]) { (groups[s.group] ||= []).push({ t: S.aiNotes[s.id], ai: true }); }
    }
    const list = $("#notesList");
    list.innerHTML = "";
    const order = ["Business", "Contact", "Online presence", "Story & offer", "Goals & features", "Look & feel", "Assets", "Logistics"];
    for (const g of order) {
      if (!groups[g]) continue;
      list.append(el("div", { class: "ngroup" }, el("h4", {}, g), el("ul", {}, groups[g].map((n) => el("li", { class: n.ai ? "ai" : null }, n.t)))));
    }
    const miss = missing();
    if (miss.length) list.append(el("div", { class: "ngroup" }, el("h4", {}, "Team will dig up"), el("ul", {}, miss.map((m) => el("li", { class: "todo" }, m)))));
    if (!list.children.length) list.append(el("p", { class: "notes-empty" }, "Your answers will appear here as clean notes."));

    const st = strength();
    $("#strengthVal").textContent = st + "%";
    $("#strengthFill").style.width = st + "%";
    $("#strengthHint").textContent = st >= 85 ? "Excellent brief. Our team has everything to build an amazing demo." : st >= 60 ? "Strong brief. Photos and socials push it even further." : "The more you share, the closer your demo is to the real thing.";
    $("#notesCount").textContent = count;

    // assets strip
    const all = [...S.files.logo, ...S.files.photos, ...S.files.docs];
    $("#assetsBox").hidden = !all.length;
    $("#assetGrid").innerHTML = "";
    for (const f of all) $("#assetGrid").append(f.thumb || (f.url && /^image\//.test(f.type)) ? el("img", { src: f.thumb || f.url, alt: f.name, title: f.name }) : el("span", { class: "af", title: f.name }, (f.name.split(".").pop() || "").toUpperCase()));
    const orb = $("#notesOrb"); orb.classList.add("thinking"); setTimeout(() => orb.classList.remove("thinking"), 900);
  }

  /* ---------------- AI insight (optional, server-side Claude) ---------------- */
  let aiEnabled = true;
  async function aiNote(step, value) {
    if (!aiEnabled) return null;
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 7000);
    try {
      const r = await fetch("/api/note", {
        method: "POST", headers: { "content-type": "application/json" }, signal: ctrl.signal,
        body: JSON.stringify({ question: step.label, answer: value, context: { business: S.a.business, industry: S.a.industry, location: S.a.location, name: first(S.a.name) } }),
      });
      if (r.status === 501 || r.status === 404) { aiEnabled = false; return null; }
      if (!r.ok) return null;
      return await r.json();
    } catch { return null; } finally { clearTimeout(timer); }
  }

  /* ---------------- Review & submit ---------------- */
  function displayFor(s) {
    const a = S.a;
    switch (s.id) {
      case "contact": return [a.email, a.phone, a.contactPref && `prefers ${a.contactPref}`].filter(Boolean).join(" · ");
      case "socials": return Object.entries(a.socials || {}).filter(([, v]) => filled(v)).map(([k, v]) => `${SOC_LABEL[k] || k}: ${v}`).join("\n");
      case "hours": return [a.hours, a.address, (a.mobile || []).join(", ")].filter(filled).join("\n");
      case "colors": return [a.useLogoColors && "Match logo", (a.colors || []).join(", ")].filter(filled).join(" · ");
      case "logo": case "docs": return S.files[s.id].map((f) => f.name).join(", ");
      case "photos": return [S.files.photos.length ? `${S.files.photos.length} file(s)` : "", a.mediaLink].filter(filled).join(" · ");
      case "extra": return [a.extra, a.referral && `Found us via ${a.referral}`].filter(filled).join("\n");
      default: { const v = a[s.id]; return Array.isArray(v) ? v.join(", ") : v || ""; }
    }
  }

  function renderReview() {
    composer.innerHTML = "";
    const box = el("div", { class: "review" });
    for (const s of visible()) {
      if (s.kind === "review") continue;
      const v = displayFor(s);
      box.append(el("div", { class: "rv" }, el("span", {}, s.label), el("p", { class: v ? null : "empty" }, v || "Skipped"), el("button", { type: "button", onclick: () => editStep(s.id) }, "Edit")));
    }
    const hp = el("input", { class: "hp", tabindex: "-1", autocomplete: "off", "aria-hidden": "true", name: "company_website" });
    const ok = el("input", { type: "checkbox" });
    const err = el("p", { class: "err", role: "alert" });
    const btn = el("button", { class: "btn", type: "button", html: "Submit my demo request " + ARROW });
    btn.addEventListener("click", async () => {
      if (!ok.checked) return (err.textContent = "Please check the box so we can contact you about your demo.");
      err.textContent = "";
      btn.disabled = true; btn.innerHTML = '<span class="orb xs thinking"><i></i></span> Nexora is writing your brief…';
      try {
        await submit(hp.value);
      } catch (e) {
        btn.disabled = false; btn.innerHTML = "Try again " + ARROW;
        err.innerHTML = `${esc(e.message || "Something went wrong.")} You can also email us at <a href="mailto:nexoradigital263@gmail.com?subject=${encodeURIComponent("Demo request: " + (S.a.business || ""))}" style="color:var(--coral)">nexoradigital263@gmail.com</a>.`;
      }
    });
    composer.append(box, hp,
      el("label", { class: "check" }, ok, el("span", {}, "Nexora Digital can contact me about my free demo. The demo is free and there's no obligation to buy.")),
      err, el("div", { class: "actions" }, btn));
  }

  async function submit(honeypot) {
    const files = [...S.files.logo, ...S.files.photos, ...S.files.docs].filter((f) => f.status === "ok" || f.status === "inline");
    const payload = {
      id: S.id,
      startedAt: S.startedAt,
      submittedAt: Date.now(),
      honeypot,
      answers: S.a,
      notes: [...$("#notesList").querySelectorAll("li")].map((li) => li.textContent),
      strength: strength(),
      files: files.map(({ key, thumb, ...f }) => f),
      inline: files.filter((f) => f.status === "inline" && inline.has(f.key)).map((f) => ({ name: f.name, type: f.type, kind: f.kind, data: inline.get(f.key) })),
      page: location.href,
    };
    const r = await fetch("/api/submit", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(payload) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok || !j.ok) throw new Error(j.error || "We couldn't send your request.");
    S.submitted = true; save();
    try { localStorage.removeItem(STORE_KEY); } catch {}
    showDone();
  }

  function showDone() {
    composer.remove();
    stream.innerHTML = "";
    const node = $("#tplDone").content.cloneNode(true);
    node.querySelector("[data-name]").textContent = first(S.a.name) + "!";
    node.querySelector("[data-id]").textContent = S.id;
    const pref = (S.a.contactPref || "").toLowerCase();
    node.querySelector("[data-contact]").textContent = pref.includes("text") || pref.includes("call") ? `${pref} at ${S.a.phone}` : pref.includes("instagram") ? "Instagram DM" : `email at ${S.a.email}`;
    stream.append(node);
    $("#progressFill").style.width = "100%";
    $("#progressLabel").textContent = "Submitted";
    stream.scrollTop = 0;
  }

  /* ---------------- Mobile notes drawer ---------------- */
  const panel = $("#notesPanel"), tog = $("#notesToggle");
  const setOpen = (o) => { panel.classList.toggle("open", o); tog.setAttribute("aria-expanded", String(o)); };
  tog.addEventListener("click", () => setOpen(!panel.classList.contains("open")));
  $("#notesClose").addEventListener("click", () => setOpen(false));

  if ("ResizeObserver" in window) new ResizeObserver(() => scrollDown()).observe(composer);

  /* ---------------- Voice mode: Nexora talks + listens, step by step ----------------
     Uses the browser's built-in speech (no API key):
     - speechSynthesis reads every Nexora message out loud
     - SpeechRecognition (Chrome, Edge, Safari) turns the client's voice into answers
     Works per question type: text, long answers, chips, forms, colors, uploads. */
  const Voice = (() => {
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    const synth = window.speechSynthesis;
    const supported = { tts: !!synth, stt: !!SR };
    const V = { on: false, supported, listening: false };
    let rec = null, step = null, voice = null, gen = 0, silenceT = null, buffer = "", noSpeech = 0;
    let lastSpoken = "";

    /* ---------- speaking ---------- */
    const pickVoice = () => {
      const vs = synth ? synth.getVoices() : [];
      const prefs = [/Samantha/i, /Google US English/i, /Aria.*Natural|Jenny.*Natural|Ava.*Natural/i, /Microsoft (Aria|Jenny|Ava)/i, /Ava|Allison|Zira|Karen|Serena/i];
      for (const re of prefs) { const v = vs.find((x) => re.test(x.name) && /^en/i.test(x.lang)); if (v) return v; }
      return vs.find((x) => /^en-US/i.test(x.lang)) || vs.find((x) => /^en/i.test(x.lang)) || null;
    };
    if (synth) { voice = pickVoice(); synth.onvoiceschanged = () => (voice = pickVoice()); }
    const clean = (t) => String(t)
      .replace(/\*\*?/g, "").replace(/[\p{Extended_Pictographic}\uFE0F\u200D]/gu, "")
      .replace(/(\d)\s*[–-]\s*(\d)/g, "$1 to $2").replace(/\s·\s/g, ", ").replace(/\be\.g\./gi, "for example")
      .replace(/https?:\/\/\S+/g, "the link").replace(/[()]/g, "").replace(/\s+/g, " ").trim();

    V.speak = (text, msgEl) => new Promise((resolve) => {
      if (!synth || !V.on) return resolve();
      const said = clean(text); if (!said) return resolve();
      lastSpoken = said;
      stopRec();
      const u = new SpeechSynthesisUtterance(said);
      if (voice) u.voice = voice;
      u.lang = voice?.lang || "en-US"; u.rate = 1.04; u.pitch = 1.05;
      const orb = msgEl?.querySelector(".orb");
      orb?.classList.add("speaking"); $("#notesOrb")?.classList.add("speaking");
      let done = false;
      const finish = () => { if (done) return; done = true; orb?.classList.remove("speaking"); $("#notesOrb")?.classList.remove("speaking"); resolve(); };
      u.onend = finish; u.onerror = finish;
      setTimeout(finish, 2500 + said.length * 90); // never hang if the browser drops the event
      synth.speak(u);
    });
    V.shush = () => { try { synth?.cancel(); } catch {} };

    /* ---------- on / off ---------- */
    V.enable = async (on) => {
      V.on = on;
      try { localStorage.setItem("nexora-voice", on ? "1" : "0"); } catch {}
      document.body.classList.toggle("voice-on", on);
      const tog = $("#voiceToggle");
      if (tog) { tog.setAttribute("aria-pressed", String(on)); tog.querySelector("b").textContent = on ? "On" : "Off"; }
      document.querySelector(".voice-cta")?.remove();
      if (!on) { V.shush(); stopRec(); renderBar(); return; }
      if (synth) { const warm = new SpeechSynthesisUtterance(" "); warm.volume = 0; synth.speak(warm); } // unlock audio on iOS
      renderBar();
      if (!busy && step) {
        const q = step.ask(S.a, S);
        await V.speak(`Voice mode is on. I'll read each question and listen for your answer. ${Array.isArray(q) ? q[q.length - 1] : q}`);
        listen();
      }
    };

    /* ---------- composer bar ---------- */
    function renderBar() {
      composer.querySelector(".vbar")?.remove();
      if (!V.on || !step) return;
      const bar = el("div", { class: "vbar" });
      const mic = supported.stt ? el("button", { class: "mic" + (V.listening ? " live" : ""), type: "button", "aria-label": V.listening ? "Stop listening" : "Start listening", html: MIC, onclick: () => (V.listening ? stopRec() : listen()) }) : null;
      const cap = el("span", { class: "vcap", id: "vcap" }, helpFor(step));
      const again = el("button", { class: "vlink", type: "button", onclick: async () => { stopRec(); await V.speak(lastSpoken || ""); listen(); } }, "Repeat");
      bar.append(...[mic, cap, again].filter(Boolean));
      composer.prepend(bar);
    }
    const caption = (t, cls) => { const c = $("#vcap"); if (c) { c.textContent = t; c.className = "vcap" + (cls ? " " + cls : ""); } };
    function helpFor(s) {
      if (!supported.stt) return "Your browser can't listen. Type your answer, Nexora will keep talking.";
      return ({
        text: "Tap the mic and say your answer",
        textarea: "Talk as long as you like, then pause or say “done”",
        choice: "Say one of the options, or “skip”",
        multi: "Say the options you want, then “done”",
        form: "Say each answer. I'll fill the boxes one by one. Say “done” to continue",
        colors: "Say “use my logo colors”, “continue” or “skip”",
        files: "Tap the upload box to add files, then say “continue” or “skip”",
        review: "Check the box and tap Submit when everything looks right",
      })[s.kind] || "";
    }

    /* ---------- listening ---------- */
    function stopRec() {
      clearTimeout(silenceT);
      if (rec) { const r = rec; rec = null; r.onend = null; try { r.abort(); } catch {} }
      V.listening = false;
      composer.querySelector(".mic")?.classList.remove("live");
    }
    V.stopListening = stopRec;

    function listen() {
      if (!V.on || !supported.stt || !step || busy || step.kind === "review") return;
      stopRec();
      const my = ++gen;
      const continuous = ["textarea", "multi", "form"].includes(step.kind);
      const r = new SR();
      r.lang = "en-US"; r.interimResults = true; r.continuous = continuous; r.maxAlternatives = 1;
      buffer = "";
      r.onstart = () => { V.listening = true; composer.querySelector(".mic")?.classList.add("live"); caption("Listening…", "live"); };
      r.onresult = (e) => {
        let interim = "";
        for (let i = e.resultIndex; i < e.results.length; i++) {
          const t = e.results[i][0].transcript;
          if (e.results[i].isFinal) { noSpeech = 0; handleFinal(t.trim()); } else interim += t;
        }
        if (interim) caption("“" + (buffer ? buffer + " " : "") + interim.trim() + "”", "live");
      };
      r.onerror = (e) => {
        if (e.error === "not-allowed" || e.error === "service-not-allowed") { caption("Microphone blocked. Allow mic access in your browser, or just type.", "bad"); gen++; }
        if (e.error === "no-speech") noSpeech++;
      };
      r.onend = () => {
        V.listening = false; composer.querySelector(".mic")?.classList.remove("live");
        if (step?.kind === "textarea" && buffer) return commitTextarea();
        // hands-free: keep listening on the same question
        if (my === gen && V.on && !busy && noSpeech < 3) setTimeout(() => my === gen && listen(), 250);
        else if (noSpeech >= 3) caption("Tap the mic when you're ready to answer", "");
      };
      rec = r;
      try { r.start(); } catch { /* already started */ }
    }

    /* ---------- understanding what was said ---------- */
    const STOP = new Set(["the", "and", "a", "an", "my", "i", "to", "of", "or", "on", "for", "it", "is", "we", "our", "yes", "with", "want", "like", "would", "please"]);
    const norm = (t) => String(t).toLowerCase().replace(/&/g, " and ").replace(/[’']/g, "").replace(/[^a-z0-9$+ ]+/g, " ").replace(/\s+/g, " ").trim();
    const words = (t) => norm(t).split(" ").filter((w) => w.length > 1 && !STOP.has(w));
    const isSkip = (t) => /^(skip|skip it|skip this|skip that|skip for now|no thanks|pass|nope|not now)\b/.test(norm(t));
    const isDone = (t) => /\b(done|continue|that s it|thats it|that is it|next|finished|all set|im done|send it|go ahead|move on)\s*$/.test(norm(t));
    const stripDone = (t) => t.replace(/[,.\s]*(i'?m done|done|continue|that'?s it|that is it|next|finished|all set|send it|go ahead|move on)[.!\s]*$/i, "").trim();
    const isRepeat = (t) => /^(repeat|say that again|what|come again|repeat that|can you repeat)/.test(norm(t));
    // How well a spoken phrase matches an option. A word that only appears in one
    // option ("bilingual", "gallery", "ASAP") is enough on its own.
    function score(t, label, all = []) {
      const said = norm(t), lw = words(label);
      if (!lw.length) return 0;
      if (said.includes(norm(label))) return 1;
      const hit = (w) => new RegExp("\\b" + w.replace(/[$+]/g, "\\$&") + (w.length > 4 ? "s?" : "") + "\\b").test(said) || (w.length > 5 && said.includes(w.slice(0, -1)));
      const hits = lw.filter(hit);
      let sc = hits.length / lw.length;
      const unique = hits.filter((w) => w.length > 3 && all.filter((o) => words(o).includes(w)).length === 1);
      if (unique.length) sc = Math.max(sc, 0.75);
      return sc;
    }
    const spokenEmail = (t) => t.toLowerCase().replace(/\s+at\s+/g, "@").replace(/\s+(dot|period)\s+/g, ".").replace(/\bunderscore\b/g, "_").replace(/\b(dash|hyphen)\b/g, "-").replace(/\s+/g, "").replace(/\.$/, "");
    const spokenUrl = (t) => t.toLowerCase().replace(/\s+(dot|period)\s+/g, ".").replace(/^(it'?s|its|the link is|my website is)\s+/, "").replace(/\s+/g, "").replace(/\.$/, "");
    const DIGIT = { zero: 0, oh: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9 };
    const spokenPhone = (t) => t.toLowerCase().replace(/\b(zero|oh|one|two|three|four|five|six|seven|eight|nine)\b/g, (w) => DIGIT[w]).replace(/[^\d+]/g, "");
    const handle = (t) => t.replace(/^(it'?s|its|my \w+ is|it is)\s+/i, "").replace(/\s+/g, "").replace(/^@?/, "@").replace(/\.$/, "");

    const click = (n) => n && n.click();
    async function handleFinal(text) {
      if (!text || !step || busy) return;
      if (isRepeat(text)) { stopRec(); await V.speak(lastSpoken); return listen(); }
      const kind = step.kind;
      const skipBtn = composer.querySelector(".skip");

      if (isSkip(text) && skipBtn) { caption("Skipping…"); return click(skipBtn); }

      if (kind === "text") {
        const inp = composer.querySelector(".inp");
        let v = text.replace(/[.!]$/, "");
        if (step.type === "url") v = spokenUrl(v);
        if (step.id === "name") v = v.replace(/^(my name is|i am|i'm|this is|it's)\s+/i, "").replace(/\b\w/g, (c) => c.toUpperCase());
        if (step.id === "business") v = v.replace(/^(it'?s called|my business is|the business is|it is|it's|we are|we're)\s+/i, "");
        inp.value = v;
        caption("“" + v + "”", "ok");
        return setTimeout(() => !busy && click(composer.querySelector(".send")), 700);
      }

      if (kind === "textarea") {
        const done = isDone(text);
        buffer = (buffer + " " + (done ? stripDone(text) : text)).trim();
        const ta = composer.querySelector(".ta");
        ta.value = buffer.charAt(0).toUpperCase() + buffer.slice(1);
        caption("“" + buffer + "”  · pause or say “done”", "live");
        clearTimeout(silenceT);
        if (done) return commitTextarea();
        silenceT = setTimeout(commitTextarea, 3200);
        return;
      }

      if (kind === "choice") {
        const chips = [...composer.querySelectorAll(".chip")];
        const labels = chips.map((c) => c.textContent.replace(/^\W+/, ""));
        const best = chips.map((c, i) => ({ c, s: score(text, labels[i], labels) })).sort((a, b) => b.s - a.s)[0];
        if (best && best.s >= 0.5) { caption("✓ " + best.c.textContent.trim(), "ok"); return click(best.c); }
        const other = composer.querySelector(".inp");
        if (other) { other.value = text.replace(/[.!]$/, ""); caption("“" + other.value + "”", "ok"); return setTimeout(() => !busy && click(composer.querySelector(".send")), 700); }
        caption("I didn't catch that. Try one of the options on screen.", "bad");
        return;
      }

      if (kind === "multi") {
        const chips = [...composer.querySelectorAll(".chip")];
        const picked = [];
        const labels = chips.map((c) => c.textContent);
        for (const c of chips) if (score(text, c.textContent, labels) >= 0.6 && c.getAttribute("aria-pressed") !== "true") { click(c); picked.push(c.textContent); }
        if (picked.length) caption("✓ " + picked.join(", ") + (isDone(text) ? "" : "  · say more, or “done”"), "ok");
        if (isDone(text)) {
          const any = composer.querySelector('.chip[aria-pressed="true"]');
          if (any || step.optional) return click(composer.querySelector(".send"));
          caption("Pick at least one first", "bad");
        } else if (!picked.length) caption("Say an option you see, or “done”", "bad");
        return;
      }

      if (kind === "form") {
        const fields = [...composer.querySelectorAll(".form-grid label")].map((l) => ({ label: l.querySelector("span").textContent.toLowerCase(), input: l.querySelector("input,textarea") }));
        const done = isDone(text);
        let said = done ? stripDone(text) : text;
        if (said) {
          // chips (e.g. "best way to reach me is text")
          const chip = [...composer.querySelectorAll(".chip-set .chip")].find((c) => score(said, c.textContent) >= 0.75 && said.split(" ").length <= 8);
          // named field ("my instagram is …")
          const named = fields.find((f) => { const key = f.label.split(/[ /]/)[0]; return key.length > 2 && norm(said).includes(norm(key)); });
          let target = named || fields.find((f) => !f.input.value.trim());
          if (chip && (!target || /\b(text|call|email|dm|mobile|appointment|instagram|tiktok|google|friend|facebook)\b/.test(norm(said)) && !named)) {
            if (chip.getAttribute("aria-pressed") !== "true") click(chip);
            caption("✓ " + chip.textContent, "ok");
          } else if (target) {
            let v = said.replace(/[.!]$/, "");
            if (named) v = v.replace(new RegExp(".*?" + named.label.split(/[ /]/)[0] + "\\s*(is|:)?\\s*", "i"), "") || v;
            const type = target.input.type;
            if (type === "email") v = spokenEmail(v);
            else if (type === "tel") v = spokenPhone(v);
            else if (/instagram|tiktok/.test(target.label)) v = handle(v);
            target.input.value = v;
            caption(`✓ ${target.label}: ${v}`, "ok");
            const next = fields.find((f) => !f.input.value.trim());
            if (next && !done) { stopRec(); await V.speak(`Got it. Next, ${next.label.replace(/\(.*?\)/g, "")}.`); listen(); }
          }
        }
        if (done || (fields.every((f) => f.input.value.trim()) && !composer.querySelector(".chip-set"))) {
          return setTimeout(() => !busy && click(composer.querySelector(".actions .btn")), 400);
        }
        return;
      }

      if (kind === "colors") {
        if (/logo/.test(norm(text))) { const cb = composer.querySelector(".check input"); if (cb && !cb.checked) cb.click(); caption("✓ Match my logo colors", "ok"); }
        if (isDone(text) || /logo/.test(norm(text))) return setTimeout(() => !busy && click(composer.querySelector(".actions .btn")), 500);
        caption("Say “use my logo colors”, “continue” or “skip”", "");
        return;
      }

      if (kind === "files") {
        if (isDone(text)) return click(composer.querySelector(".actions .btn"));
        if (/upload|add|photo|picture|file|logo/.test(norm(text))) { caption("Tap the upload box to pick files from your phone", ""); return; }
        const link = composer.querySelector(".row .inp");
        if (link && /\bdot\b|\.com|drive|dropbox|icloud/.test(norm(text))) { link.value = spokenUrl(text); caption("✓ Link added", "ok"); }
      }
    }
    function commitTextarea() {
      clearTimeout(silenceT);
      if (busy || step?.kind !== "textarea") return;
      const ta = composer.querySelector(".ta");
      if (ta && ta.value.trim()) { stopRec(); click(composer.querySelector(".send")); }
    }

    /* ---------- called after every question renders ---------- */
    V.attach = (s) => {
      step = s; noSpeech = 0;
      renderBar();
      if (V.on && s.kind === "files") V.speak("Tap the upload box to add your files. Say continue when you're done, or skip.").then(listen);
      else if (V.on && s.kind === "review") V.speak("Check the box, then tap submit when everything looks right.");
      else if (V.on) listen();
    };

    V.test = handleFinal; // lets the automated test feed transcripts
    // Remember the choice for returning visitors (they still need one tap for audio permission)
    try { if (localStorage.getItem("nexora-voice") === "1") document.body.classList.add("voice-pref"); } catch {}
    return V;
  })();
  window.__nexoraVoice = Voice;
  $("#voiceToggle")?.addEventListener("click", () => Voice.enable(!Voice.on));
  if (!Voice.supported.tts) $("#voiceToggle")?.remove();

  /* ---------------- Boot ---------------- */
  async function boot() {
    stream.append(el("div", { class: "hero-msg" },
      el("div", { class: "orb", style: "--s:92px" }, el("i")),
      el("h1", { html: 'Hey, I am <span class="serif coral">Nexora.</span>' }),
      el("p", {}, "About 10 minutes · Free custom demo in 24–48 hours"),
      Voice.supported.tts ? el("div", { class: "voice-cta" },
        el("button", { class: "btn talk", type: "button", onclick: () => Voice.enable(true) }, el("span", { class: "mic-ic", html: MIC }), "Talk to Nexora"),
        el("small", {}, Voice.supported.stt ? "Nexora reads each question out loud and listens to your answers. Or just type below." : "Nexora will read each question out loud. Type your answers below.")) : null));
    refreshNotes();
    if (resumed) {
      await say([`Welcome back${S.a.name ? ", " + first(S.a.name) : ""}! 👋 I kept your notes. Let's pick up where we left off.`]);
      // previously uploaded files survive only if stored in the cloud
      for (const k of Object.keys(S.files)) S.files[k] = S.files[k].filter((f) => f.url);
      refreshNotes();
      const step = STEPS[S.idx];
      await say(Array.isArray(step.ask(S.a, S)) ? step.ask(S.a, S).slice(-1) : step.ask(S.a, S));
      updateProgress();
      renderComposer(step);
      const restart = el("button", { class: "edit-link", type: "button", style: "align-self:center", onclick: () => { localStorage.removeItem(STORE_KEY); location.reload(); } }, "Start over instead");
      stream.append(restart);
    } else {
      await sleep(350);
      goTo(0);
    }
  }
  boot();
})();

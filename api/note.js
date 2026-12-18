// POST /api/note  { question, answer, context }
// Nexora reacts to an open-ended answer and writes a one-line note for the team.
// Returns 501 when no ANTHROPIC_API_KEY is set (the chat then uses its built-in replies).
import { send, readJson } from "../lib/http.js";
import { claude, parseJson } from "../lib/brief.js";

export default async function handler(req, res) {
  if (req.method !== "POST") return send(res, 405, { error: "Method not allowed" });
  if (!process.env.ANTHROPIC_API_KEY) return send(res, 501, { error: "AI not configured" });
  try {
    const { question, answer, context = {} } = await readJson(req, 40_000);
    if (!answer) return send(res, 400, { error: "Missing answer" });
    const system = `You are Nexora, the friendly AI intake assistant for Nexora Digital (custom websites, Reno NV). A business owner is answering intake questions so Nexora can build their free website demo. Respond to their latest answer.
Rules: warm, upbeat, human, short. Never ask a new question (the app asks the next one). Never promise prices or features. No markdown headers. Max one emoji.
Return JSON only: {"reply": "<=28 words reacting specifically to what they said", "note": "<=16 words: a sharp insight for the web designer (e.g. a selling point, a section idea, or a missing detail)"}`;
    const user = `Business: ${context.business || "?"} (${context.industry || "?"}, ${context.location || "?"}). Owner first name: ${context.name || "?"}.
Question: ${question}
Answer: ${String(answer).slice(0, 4000)}`;
    const out = parseJson(await claude([{ role: "user", content: user }], { system, max_tokens: 220, timeoutMs: 6500 }));
    if (!out) return send(res, 502, { error: "No AI reply" });
    return send(res, 200, { reply: String(out.reply || "").slice(0, 300), note: String(out.note || "").slice(0, 160) });
  } catch (e) {
    return send(res, e.status || 500, { error: "AI note failed" });
  }
}

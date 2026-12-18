// Email delivery through Gmail (App Password) using nodemailer.
// Env: GMAIL_USER, GMAIL_APP_PASSWORD, NOTIFY_TO (optional, defaults to GMAIL_USER)
// Local dev without credentials: set DEV_OUTBOX=1 and emails are written to ./.outbox
import nodemailer from "nodemailer";
import fs from "node:fs/promises";
import path from "node:path";

export const mailConfigured = () => !!(process.env.GMAIL_USER && process.env.GMAIL_APP_PASSWORD);

let transport;
export async function sendMail(msg) {
  if (mailConfigured()) {
    transport ||= nodemailer.createTransport({
      service: "gmail",
      auth: { user: process.env.GMAIL_USER, pass: process.env.GMAIL_APP_PASSWORD.replace(/\s+/g, "") },
    });
    return transport.sendMail({ from: `"Nexora Digital" <${process.env.GMAIL_USER}>`, ...msg });
  }
  if (process.env.DEV_OUTBOX) {
    const dir = path.resolve(".outbox");
    await fs.mkdir(dir, { recursive: true });
    const stamp = Date.now() + "-" + Math.random().toString(36).slice(2, 6);
    await fs.writeFile(path.join(dir, `${stamp}.html`), msg.html || "");
    await fs.writeFile(path.join(dir, `${stamp}.json`), JSON.stringify({ ...msg, html: undefined, attachments: (msg.attachments || []).map((a) => ({ filename: a.filename, bytes: (a.content || "").length })) }, null, 2));
    for (const a of msg.attachments || []) if (/\.md$/.test(a.filename)) await fs.writeFile(path.join(dir, `${stamp}-${a.filename}`), a.content);
    return { dev: true };
  }
  throw new Error("Email isn't set up yet (missing GMAIL_USER / GMAIL_APP_PASSWORD).");
}

# Hey, I am Nexora — AI demo intake for Nexora Digital

A cinematic landing page plus an AI chat assistant ("Hey, I am Nexora") that interviews a new client, collects their logo, photos, socials, current website and business details, and emails Nexora a full brief with a ready-to-paste **build prompt** for the client's demo site.

- `/` – launch-video style landing (problem → "We just made it easy" → meet Nexora → how it works → what you get → proof → CTA)
- `/start` – the Nexora intake chat with live notes, brief-strength score, uploads, review and submit
- **Voice mode**: tap "Talk to Nexora" (or the Voice button) and Nexora reads every question out loud, listens to the answer, fills it in and moves to the next step. Say "skip", "done", "repeat", or an option's name. It uses the browser's built-in speech, so there's no extra cost. Listening works in Chrome, Edge and Safari. In Firefox Nexora still talks, and the client types.
- Client gets a confirmation email; you get the brief (summary, angles, gaps to dig up, client details, files, build prompt) plus `.md` and `.json` attachments

## Deploy on Vercel

1. Import this repo in Vercel (no build settings needed).
2. **Settings → Environment Variables**
   | Variable | Needed? | Value |
   |---|---|---|
   | `GMAIL_USER` | Required | `nexoradigital263@gmail.com` |
   | `GMAIL_APP_PASSWORD` | Required | Google Account → Security → 2-Step Verification → **App passwords** → create one for "Mail" |
   | `NOTIFY_TO` | Optional | Where new requests go (defaults to `GMAIL_USER`) |
   | `ANTHROPIC_API_KEY` | Optional | Turns on smart replies in the chat and an AI-written brief + build prompt |
   | `ANTHROPIC_MODEL` | Optional | Defaults to `claude-sonnet-5-5` |
3. **Storage → Create → Blob**, connect it to this project. This adds `BLOB_READ_WRITE_TOKEN` so uploads are stored and linked in the email. Without it, uploads are attached to the email instead (about 3MB total).
4. Redeploy after adding variables.

Everything works without the AI key: the chat uses built-in replies and the brief/prompt is generated from the answers.

## Run locally

```bash
npm install
npm run dev     # http://localhost:3000 – emails are saved to ./.outbox instead of sent
```

Put real keys in `.env.local` (never commit it) to test real email or AI locally.

## Customize

- Questions: `STEPS` in `assets/intake.js` (ask text, options, notes, reactions)
- Build prompt / brief: `lib/brief.js`
- Emails: `api/submit.js`
- Colors & fonts: `assets/base.css`

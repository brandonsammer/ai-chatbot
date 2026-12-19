<div align="center">

<img src="docs/preview-hero.webp" alt="AI Chatbot — AI assistant for studying" width="100%">

# 🤖 AI Chatbot

**An AI chatbot and study assistant: answers questions and solves tasks from photos, PDFs and plain text.**

[![Node.js](https://img.shields.io/badge/Node.js-18%2B-339933?style=flat-square&logo=nodedotjs&logoColor=white)](https://nodejs.org/)
[![Google Gemini](https://img.shields.io/badge/AI-Google%20Gemini-4285F4?style=flat-square&logo=google&logoColor=white)](https://ai.google.dev/)
[![Vercel](https://img.shields.io/badge/deploy-Vercel-000000?style=flat-square&logo=vercel&logoColor=white)](https://vercel.com/)
[![License: MIT](https://img.shields.io/badge/license-MIT-green?style=flat-square)](LICENSE)
[![CI](https://github.com/brandonsammer/ai-chatbot/actions/workflows/ci.yml/badge.svg)](https://github.com/brandonsammer/ai-chatbot/actions/workflows/ci.yml)

[Русский](README.md) · English

</div>

**AI Chatbot** is a web chat powered by a real AI model, wrapped in a polished landing page. Type a question, attach a screenshot, photo, PDF or text file — the bot will figure it out and answer in a warm, human way (the UI and model replies are in Russian).

> This repository contains the website and the web chat. The native iOS app (App Store / TestFlight) is in development and is not part of this repo. You can run the site and the chat locally in under a minute — see [Quick start](#-quick-start).

## ✨ Features

- **AI chat with attachments** — text, photos and screenshots, PDFs, text files (`txt`, `md`, `csv`, `json`, code, etc.), drag & drop and pasting files from the clipboard.
- **Client-side attachment processing** — photos are resized to 1568 px and compressed before upload; limits are enforced on both client and server.
- **Gemini model fallback chain** — the server tries a chain of models with per-model timeouts and a retry on the last one; override the chain with `GEMINI_MODELS`.
- **Server-side key only** — `GEMINI_API_KEY` lives in environment variables and never reaches the browser.
- **Built-in rate limits** — up to 16 messages per 10 minutes per IP plus a daily request cap (250 by default) to protect a free API key.
- **Landing page with an interactive demo** — animated presentation, scroll-driven 3D phone, canned demo answers without any API, FAQ, privacy page and a custom 404.
- **No trackers, no external fonts** — zero analytics, zero ads; Unbounded and Golos Text fonts are self-hosted.
- **Zero npm dependencies** — plain Node.js for local development and one serverless function for Vercel.

## 📸 Screenshots

| Landing page | AI chat |
| --- | --- |
| ![Landing page](docs/preview-hero.webp) | ![AI chatbot chat](docs/preview-chat.webp) |
| **Interactive demo** | **Mobile** |
| ![Demo section](docs/preview-demo.webp) | <img src="docs/preview-mobile.webp" alt="Mobile version" width="300"> |

## 🧠 How it works

```text
Browser (chat.html + js/chat.js)
        │  POST /api/chat  { messages, images, files }
        ▼
api/chat.js  (Vercel Function / Node.js)
   ├─ request validation and limits (sizes, MIME types, rate limit)
   ├─ "AI Chatbot" system prompt
   └─ Gemini model chain with timeouts and fallback
        │  x-goog-api-key: process.env.GEMINI_API_KEY
        ▼
Google Gemini API  →  { "text": "..." }
```

The demo on the landing page (`js/app.js`) runs entirely in the browser with no API calls — it is a UI showcase. The real AI answers in the chat at `/chat`.

## 🛠 Tech stack

- **Frontend:** HTML5, modern CSS (custom properties, `clamp()`, media queries), vanilla JavaScript — no frameworks, no build step.
- **Backend:** Node.js 18+, a single CommonJS serverless function `api/chat.js`, no dependencies.
- **AI:** Google Gemini REST API (`generateContent`), model picked from a fallback chain.
- **Hosting:** Vercel (`vercel.json`: `iad1` region, `maxDuration: 60`, `/chat` → `/chat.html` rewrite).
- **Quality:** built-in smoke tests (`node --test`) and GitHub Actions CI on Node 20 and 22.

## 🚀 Quick start

All you need is [Node.js 18+](https://nodejs.org/) and a [Google Gemini API key](https://aistudio.google.com/apikey).

```bash
git clone https://github.com/brandonsammer/ai-chatbot.git
cd ai-chatbot
cp .env.example .env
```

Put your key into `.env`:

```env
GEMINI_API_KEY=your_key_here
```

Start the local server:

```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) — the site and the chat work as in production (the serverless handler runs locally too). `npm install` is not needed: the project has no npm dependencies.

Run the smoke tests:

```bash
npm test
```

## 🔐 Environment variables

| Variable | Required | Default | Purpose |
| --- | --- | --- | --- |
| `GEMINI_API_KEY` | yes | — | Google Gemini API key. Used only in `api/chat.js`. |
| `GEMINI_MODELS` | no | built-in chain of 7 models | Comma-separated model chain — first working model wins. |
| `CHAT_DAILY_LIMIT` | no | `250` | Daily request cap per function instance. |
| `PORT` | no | `3000` | Local dev server port (`npm run dev`). |

`.env` and `.env.local` are git-ignored; only the empty `.env.example` template is committed.

## ☁️ Deploy to Vercel

1. Import the repository at [vercel.com/new](https://vercel.com/new).
2. Add `GEMINI_API_KEY` in **Settings → Environment Variables**.
3. Hit **Deploy** — `vercel.json` already configures everything.

Or via CLI:

```bash
npx vercel
npx vercel env add GEMINI_API_KEY
npx vercel --prod
```

> Rate limits are stored in the function instance's memory, so on serverless they are approximate. For strict accounting, plug in external storage (Upstash Redis, Vercel KV, etc.).

## 🔌 API

### `POST /api/chat`

```jsonc
// Request
{
  "messages": [{ "role": "user", "content": "Solve: x² − 5x + 6 = 0" }],
  "images": ["data:image/png;base64,..."],        // up to 2, PNG/JPEG/WebP
  "files": [{ "mimeType": "application/pdf", "data": "..." }]  // up to 1 PDF
}

// Response
{ "text": "Answer: x₁ = 2, x₂ = 3..." }
```

Status codes: `200` OK, `400` invalid payload, `405` non-POST, `413` payload too large, `429` rate/daily limit, `451` safety block, `500` missing API key, `502`/`503` upstream failure or timeout.

Request limits: 16 messages of history, 60,000 characters of text, 2 images, 1 PDF, 1,400 output tokens. UI limits: 3 files total, 8 MB per file, 2.5 MB per PDF, 2,000 characters per message.

## 📁 Project structure

```text
ai-chatbot/
├── api/chat.js            # Serverless function: validation, limits, Gemini + fallback
├── assets/                # Mascot (mascot.svg/png/webp), avatar, icons, OG cover, fonts
├── css/                   # Landing styles + chat styles
├── docs/                  # README screenshots
├── js/                    # app.js (landing + demo) and chat.js (chat logic)
├── test/smoke.test.js     # Smoke tests for the local server
├── .env.example
├── .vercelignore          # Keeps dev files out of the Vercel deployment
├── chat.html              # AI chat page (/chat)
├── index.html             # Landing page (/)
├── privacy.html           # Privacy policy
├── 404.html               # Custom 404 page
├── vercel.json
├── server.js              # Zero-dependency local dev server
├── package.json
└── LICENSE                # MIT
```

## 🔒 Security & privacy

- **No keys or secrets in the repo** — only `process.env.GEMINI_API_KEY` on the server.
- The key is sent only to Google Gemini API via the `x-goog-api-key` header from `api/chat.js`; it never appears in client HTML/JS.
- Chat history lives in page memory until the tab is closed; messages are not stored on the server.
- No analytics, trackers or ads.
- Messages and attachments are sent to Google Gemini to generate replies. On the free tier Google may use requests to improve its products — do not send passwords, IDs or other people's secrets.
- Found a vulnerability? Open an [issue](https://github.com/brandonsammer/ai-chatbot/issues) without publishing an exploit, or contact the author via GitHub.

## 🤝 Contributing

Ideas, bug reports and pull requests are welcome:

1. Fork the repo and create a branch: `git checkout -b feature/my-idea`.
2. Make your change and run `npm test`.
3. Open a pull request describing what and why.

If you find the project useful, give it a ⭐ — it is the best way to support it.

## 📄 License

[MIT](LICENSE) © 2026 brandonsammer

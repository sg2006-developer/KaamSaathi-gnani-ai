# KaamSaathi: voice-first work companion

> Say a work note in Hinglish, check the job card it makes, and hear it read back to you. Built on Gnani AI speech services.

![Node 24](https://img.shields.io/badge/node-24-339933?logo=node.js&logoColor=white)
![Tests](https://img.shields.io/badge/tests-83%20passing-brightgreen)
![Coverage](https://img.shields.io/badge/coverage-98%25%20lines-brightgreen)
![SQLite](https://img.shields.io/badge/storage-SQLite-003B57?logo=sqlite&logoColor=white)
![Docker](https://img.shields.io/badge/docker-ready-2496ED?logo=docker&logoColor=white)
![No runtime deps](https://img.shields.io/badge/runtime%20deps-0-blue)

| Desktop | Mobile | Mobile: confirm step |
|---|---|---|
| ![Desktop](docs/screenshots/desktop.png) | ![Mobile](docs/screenshots/mobile.png) | ![Mobile confirm](docs/screenshots/mobile-confirm.png) |

Informal workers (electricians, AC technicians, cleaners, tutors) often keep track of jobs and payments in their heads or in WhatsApp voice notes. Talking is easier for them than filling in a form. With KaamSaathi you can say:

> *"Kal subah 10 baje Ramesh ji ke ghar AC repair ka kaam hai, advance 500 mila."*

and get back a job card: **AC repair · Ramesh ji · tomorrow 10:00 · ₹500 received**. You can edit the card before saving, and the app reads a confirmation aloud.

## Features

- **Voice capture in the browser.** The browser records up to 25 s and converts the audio to mono 16-bit WAV before upload.
- **Gnani Prisma v3.0 speech to text.** It uses `codemix` output with automatic Indic language detection, so Hindi and English in one sentence work.
- **Gnani Timbre v2.5 text to speech** for the spoken confirmation. If Timbre is unavailable, the app falls back to the browser's Web Speech API.
- **Mock voice provider.** The full app runs offline with no API key, for demos and CI. "Send a sample voice note" sends a real WAV through the STT endpoint and gets back a synthetic Hinglish note.
- **Rule-based job-card extraction** that understands Hinglish: `kal`/`parso`, Hindi weekday names, `saade 4 baje`, `shaam`/`subah`, `₹`/`rupaye`/`2k`/`5 hazaar`, and `mila`/`baaki`/`koi payment nahi`.
- **Confirm before save.** The parser fills an editable draft and highlights the fields it could not find. Nothing is saved until the worker confirms.
- **SQLite storage** through Node's built-in `node:sqlite`, so there is no native npm module to compile. The app lists, completes, reopens and deletes jobs, and shows running totals for **to collect** and **received**.
- **Mobile-first UI.** It needs no framework, no external fonts or CDNs, uses large touch targets, and respects `prefers-reduced-motion`.
- **Security fixes:** a path-traversal fix for static files, a strict CSP, request body size limits, WAV header checks, input validation, and output that is always escaped (the prototype used `innerHTML` with transcript text). The API key never reaches the browser.
- **Operations:** a `/healthz` endpoint, structured JSON logs (transcripts are never logged), graceful shutdown, and a Docker image that runs as a non-root user with a healthcheck.

## Tech stack

| Layer | Choice |
|---|---|
| Runtime | Node.js 24, ES modules, `node:http` (no web framework) |
| Speech | Gnani Prisma v3.0 (STT) and Timbre v2.5 (TTS), or the offline mock provider |
| Storage | SQLite through `node:sqlite` (`DatabaseSync`) |
| Frontend | Vanilla JS modules, HTML and CSS, MediaRecorder, Web Audio, Web Speech |
| Tests | Vitest with v8 coverage; Playwright-core (system Chrome) for screenshots |
| Lint | ESLint 9 (flat config) |
| Deploy | Docker multi-stage build (tests run during the build), Docker Compose |

## Architecture

```mermaid
flowchart LR
  subgraph Browser
    UI[index.html + app.js]
    MIC[MediaRecorder] --> WAV[audio.js<br/>to mono WAV]
  end
  subgraph Server["Node server (src/)"]
    APP[app.js router<br/>validation, limits, CSP]
    EXT[extract/jobCard.js<br/>rule-based parser]
    STORE[(SQLite<br/>store/jobStore.js)]
    VP{voice/index.js<br/>VOICE_PROVIDER}
    G[voice/gnani.js]
    M[voice/mock.js]
  end
  GN[(Gnani API<br/>Prisma STT · Timbre TTS)]

  WAV -- POST /api/stt --> APP
  UI -- /api/extract, /api/jobs, /api/tts --> APP
  APP --> EXT
  APP --> STORE
  APP --> VP
  VP -- key set --> G --> GN
  VP -- no key / mock --> M
```

### Request flow: voice note to saved job

```mermaid
sequenceDiagram
  actor W as Worker
  participant B as Browser
  participant S as Server
  participant V as Voice provider (Gnani or mock)
  participant DB as SQLite

  W->>B: Tap mic, speak (≤ 25 s)
  B->>B: Decode and re-encode as mono 16-bit WAV
  B->>S: POST /api/stt (audio/wav)
  S->>S: Check size limit and RIFF/WAVE header
  S->>V: transcribe(audio)
  V-->>S: transcript
  S->>S: extractJobCard(transcript) gives a draft and the missing fields
  S-->>B: { transcript, draft }
  B->>W: Editable card, missing fields highlighted
  W->>B: Fix fields, tap "Save job"
  B->>S: POST /api/jobs
  S->>S: validateJob()
  S->>DB: INSERT
  S-->>B: 201 { job, confirmation }
  B->>S: POST /api/tts (confirmation)
  S->>V: synthesize(text)
  V-->>B: audio/wav (live) or the browser speaks it (mock)
```

### Extraction pipeline

```mermaid
flowchart TD
  T[Transcript] --> N[Normalise whitespace]
  N --> C[Client<br/>Dr. X · X ji ke ghar · for X]
  N --> K[Task<br/>object + action, e.g. AC + repair]
  N --> D[Date<br/>aaj/kal/parso · weekday · 28 tarikh]
  N --> H[Time<br/>10:30 am · saade 4 baje · shaam 6]
  N --> A[Amount<br/>₹500 · 1,200 rupaye · 2k · ignores times]
  A --> P[Payment status<br/>mila → received · baaki → pending]
  C & K & D & H & P --> J[Draft card + list of missing fields]
```

## Getting started

### Prerequisites

- Node.js **24+** (needed for `node:sqlite` and `process.loadEnvFile`)
- Optional: a Gnani API key. Without one the app runs in offline demo mode.
- Optional: Docker

### Run locally

```bash
npm ci                 # dev tools only; the app has no runtime dependencies
npm run demo           # offline: mock voice + synthetic sample jobs → http://localhost:3000
```

With a real Gnani key:

```bash
cp .env.example .env   # set GNANI_API_KEY
npm run dev            # auto-reloads; VOICE_PROVIDER=auto picks Gnani because the key is set
```

The microphone works on `localhost` or over HTTPS, because browsers block `getUserMedia` on plain HTTP for other hosts.

### Environment variables

| Variable | Default | Description |
|---|---|---|
| `VOICE_PROVIDER` | `auto` | `auto` (Gnani if a key is set, otherwise mock), `gnani`, or `mock` |
| `GNANI_API_KEY` | (empty) | Gnani / Vachana API key. Stays on the server. |
| `GNANI_BASE_URL` | `https://api.vachana.ai` | API base URL |
| `GNANI_TTS_VOICE` | `Nalini` | Timbre voice |
| `GNANI_TIMEOUT_MS` | `20000` | Upstream timeout. A timeout returns 504. |
| `PORT` / `HOST` | `3000` / `0.0.0.0` | Listen address |
| `DB_PATH` | `./data/kaamsaathi.db` | SQLite file. The folder is created if missing. |
| `SEED_DEMO_DATA` | `false` | Add 4 synthetic jobs when the DB is empty |
| `MAX_AUDIO_BYTES` | `3145728` | Upload limit for `/api/stt` (413 above it) |
| `LOG_LEVEL` | `info` | `debug` adds per-request logs |

### Run with Docker

```bash
docker compose up --build          # offline demo by default (no key, SEED_DEMO_DATA=true)
GNANI_API_KEY=... docker compose up --build   # live Gnani mode
```

The image builds in two stages. The first stage runs `npm ci`, lint and the full test suite, so the image only builds if the tests pass. The second stage copies `src/` and `public/` onto `node:24-alpine` and runs as the `node` user, with a `HEALTHCHECK` on `/healthz` and a volume for `/app/data`.

### Tests and lint

```bash
npm test            # 83 vitest tests
npm run coverage    # ~98.7% line coverage of src/
npm run lint
```

| Suite | What it covers |
|---|---|
| `test/extract.test.js` | Full Hinglish notes plus each field rule (dates, times, money, payment words, edge cases) |
| `test/store.test.js` | SQLite CRUD, ordering, summary totals, schema CHECK constraints, persistence across reopen |
| `test/validation.test.js` | Required fields, formats, partial updates |
| `test/voice.test.js` | Provider selection, mock provider, Gnani client with mocked `fetch` (headers, form fields, 4xx, network errors, TTS) |
| `test/api.test.js` | Real HTTP server on a random port: health, STT/TTS, extract, save, list, patch and delete, 4xx paths, CSP, path traversal |

### Screenshots

```bash
npm run demo &                                   # app on :3000
CHROME_PATH=/usr/bin/google-chrome npm run screenshots   # writes docs/screenshots/*.png
```

### CI

The workflow is in `ci/github-actions-ci.yml`. It runs lint, tests with coverage, a Docker build and a container smoke test. To turn it on, run `gh auth refresh -s workflow`, then `mkdir -p .github/workflows && git mv ci/github-actions-ci.yml .github/workflows/ci.yml`.

## API reference

All JSON errors use the shape `{ "error": { "message": "...", "details"?: { field: msg } } }`.

| Method | Path | Body | Response |
|---|---|---|---|
| GET | `/healthz` | – | `{ status, provider, jobs }` |
| GET | `/api/status` | – | `{ provider, live, gnaniConfigured }` |
| POST | `/api/stt` | raw `audio/wav` (≤ `MAX_AUDIO_BYTES`) | `{ transcript, language, provider, draft }` · 400 empty · 413 too big · 415 not WAV · 502/504 upstream |
| POST | `/api/tts` | `{ text (1–500), language }` | `audio/wav` with an `X-Voice-Provider` header |
| POST | `/api/extract` | `{ text (1–2000) }` | `{ draft }` (nothing is saved) |
| GET | `/api/jobs?status=open\|done` | – | `{ jobs: [...], summary: { open, done, toCollect, received } }` |
| POST | `/api/jobs` | `{ client, task, dueDate?, dueTime?, amount?, paymentStatus?, transcript?, language? }` | 201 `{ job, confirmation }` · 422 with field details |
| GET | `/api/jobs/:id` | – | `{ job }` · 404 |
| PATCH | `/api/jobs/:id` | any subset, plus `status: open\|done` | `{ job }` · 404 · 422 |
| DELETE | `/api/jobs/:id` | – | 204 · 404 |

A draft or job card looks like this:

```json
{
  "client": "Ramesh ji", "task": "AC repair",
  "dueDate": "2026-12-24", "dueTime": "10:00",
  "amount": 500, "paymentStatus": "received",
  "transcript": "Kal subah 10 baje Ramesh ji ke ghar AC repair ka kaam hai, advance 500 mila.",
  "missing": []
}
```

## How it works

1. **Recording.** `MediaRecorder` records WebM or Opus, depending on the browser. `audio.js` decodes it with Web Audio, mixes it down to mono and writes a 16-bit PCM WAV header by hand, giving a format Prisma accepts.
2. **Speech to text.** The server forwards the WAV to Prisma v3.0 with `language_code=indic-auto`, `format=codemix`, a topic hint and key terms such as "advance" and "payment". These help the model with work vocabulary. The key is only added on the server.
3. **Extraction.** `extract/jobCard.js` runs a set of small rules. Each rule is a regex plus a fallback, and each field is extracted on its own:
   - *Client:* "Dr./Doctor X", Hinglish possessives ("X ji **ke** ghar", "X Apartments **mein**"), or English "for/with/at X". A stop-list stops "Kal" or "Subah" from being read as names.
   - *Task:* an object (AC, fan, geyser…) plus an action (repair, installation, pickup…), which gives "AC repair".
   - *Date:* `aaj`/`kal`/`parso`, English and Hindi weekdays (the next occurrence), and "28 tarikh". A day that has already passed rolls over to next month.
   - *Time:* `10:30 am`, `saade 4 baje` (4:30), `shaam`/`raat` (PM), `subah` (AM). A bare 1–7 with no AM/PM is read as afternoon, because work is rarely booked at 3 AM.
   - *Amount:* numbers next to money words. A negative lookahead skips times, so in "payment 10 baje" the 10 is not read as ₹10.
   - *Payment:* `baaki`/`pending` → pending, `mila`/`received` → received, `koi payment nahi` → none.
4. **Confirmation.** Fields that could not be found come back in `missing`. The UI highlights them and the worker fixes them, so the parser does not have to be perfect.
5. **Saving and read-back.** The server validates the input again and writes it to SQLite. It builds a confirmation sentence, which is read aloud by Timbre, or by browser speech in mock mode.

## Project structure

```text
.
├── src/
│   ├── server.js            # entry point: config, wiring, graceful shutdown
│   ├── app.js               # routes and error handling (dependencies injected for tests)
│   ├── http.js              # send/readBody/readJson, safe static serving, security headers
│   ├── config.js            # env vars → config (pure function)
│   ├── logger.js            # JSON-lines logger
│   ├── validation.js        # job input validation
│   ├── seed.js              # synthetic demo jobs
│   ├── extract/jobCard.js   # rule-based Hinglish job-card extractor
│   ├── store/jobStore.js    # SQLite store (node:sqlite)
│   └── voice/
│       ├── index.js         # provider factory
│       ├── gnani.js         # Prisma STT + Timbre TTS client (timeouts, error mapping)
│       ├── mock.js          # offline provider + sample notes
│       └── wav.js           # WAV encode/check
├── public/                  # index.html, app.js, audio.js, style.css, icon.svg
├── test/                    # vitest suites
├── scripts/screenshots.mjs  # Playwright screenshot capture
├── ci/github-actions-ci.yml # CI workflow (move to .github/workflows to enable)
├── docs/INTERVIEW_NOTES.md
├── docs/screenshots/
├── Dockerfile · docker-compose.yml · Makefile · .env.example
```

## Deployment notes

- **Render, Railway or Fly.io:** deploy from the Dockerfile and attach a persistent disk or volume at `/app/data`, because SQLite is a file. Set `GNANI_API_KEY` as a secret. The health check path is `/healthz`.
- **EC2 or a VPS:** run `docker compose up -d` behind Caddy or Nginx with TLS. Browsers only allow microphone access over HTTPS.
- SQLite fits one instance. Running more than one instance needs Postgres (see future work).

## Limitations

- Extraction is rule-based. It covers common Hinglish phrasing, but misses names in lowercase transcripts, unusual word order, and other Indian languages written in their own scripts. The confirm step is how the app copes with this.
- `kal` can mean yesterday or tomorrow. It is always read as tomorrow, because notes are about upcoming work.
- If a note says both "mila" and "baaki", the status is pending, and only one amount is kept.
- The Gnani response is read from `transcript` (or `text`). The live integration has not been re-checked against the current Gnani API in this version; the mock and the unit tests cover the client logic.
- There are no user accounts. It is a single-user demo.

## Future work

- Structured LLM extraction with a JSON schema, keeping the rules as a fast first pass and a fallback. Measure both on a labelled set of real (consented, anonymised) notes.
- Streaming STT, as in the follow-up project AwaazDesk.
- Reminders (push or SMS) before a job is due, and payment follow-ups.
- Auth and multi-user support with Postgres and migrations.
- A PWA with an offline queue, for workers with patchy data.

## Security notes

- `.env` is git-ignored. Only `.env.example`, with placeholders, is committed.
- Use synthetic notes in public demos. The seed data is fictional.

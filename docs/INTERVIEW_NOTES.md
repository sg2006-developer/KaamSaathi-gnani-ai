# KaamSaathi: interview notes

## 30-second pitch

KaamSaathi is a voice-first job tracker for informal workers such as electricians, AC technicians and cleaners. A worker says something like "Kal subah 10 baje Ramesh ji ke ghar AC repair, advance 500 mila". The browser sends the audio to Gnani's Prisma speech model, which handles Hindi and English mixed in one sentence. My parser turns the transcript into a job card with client, task, date, time, amount and payment status. The worker checks the card, fixes anything it missed, and saves it to SQLite. The app then reads a confirmation back using Gnani's Timbre voice. It runs on Node 24 with no runtime dependencies, has a mock voice provider so the whole thing works offline, and has 83 tests.

## Architecture walkthrough

1. **Browser (`public/`).** `MediaRecorder` captures audio. `audio.js` decodes it with Web Audio, mixes it to mono and writes a 16-bit PCM WAV by hand. `app.js` handles the capture → confirm → save flow and renders jobs with `textContent`, so no transcript text is ever placed in `innerHTML`.
2. **Server (`src/app.js`).** A small regex router on `node:http`. Each route handler returns `{status, body}` or raw audio, and one central `try/catch` turns `HttpError` and `VoiceProviderError` into JSON errors. `createApp({config, voice, store, logger, now})` takes its dependencies as arguments. That makes tests easy: they pass the mock voice provider, an in-memory SQLite database and a fixed clock.
3. **Voice providers (`src/voice/`).** Both providers have the same interface: `transcribe(audio)` and `synthesize(text)`. `gnani.js` adds timeouts with `AbortSignal.timeout`, maps errors (504 for network or timeout, 502 for upstream errors), and keeps the key on the server. `mock.js` returns canned Hinglish notes and a valid WAV. `VOICE_PROVIDER=auto` picks Gnani only when a key is present.
4. **Extraction (`src/extract/jobCard.js`).** Pure functions, one per field, so each can be tested on its own. The function returns the draft plus a `missing[]` list.
5. **Storage (`src/store/jobStore.js`).** Uses `node:sqlite`, which ships with Node 24, so there is no native module to compile. Prepared statements, CHECK constraints on the enum columns, and an index on `(status, due_date, due_time)` that matches the list query. The "to collect" and "received" totals are computed in SQL.

## Key design decisions and trade-offs

| Decision | Why | Trade-off |
|---|---|---|
| Rule-based extraction, not an LLM | Deterministic, unit-testable, free, offline, about 8 µs per note on a dev machine | Brittle on unusual phrasing. I handle that with the **confirm step**, so the parser only has to give a good first guess. |
| Draft, then confirm, then save | Speech recognition and parsing will make mistakes, and a wrong amount is costly | One extra tap per note |
| Mock voice provider | Offline demos, CI without secrets, and reviewers can try it without a key | The mock does not catch changes in the real Gnani API |
| `node:sqlite` instead of `better-sqlite3` | No native build, smaller image, no extra dependency | The API is newer and has fewer features. It is synchronous, which is fine at this scale. |
| No web framework | The original was plain `node:http`, the API is small, and there are 0 runtime dependencies | I wrote the routing, body limits and static serving myself, and tests cover them |
| Dependency injection in `createApp` | Tests start a real HTTP server on port 0 with fakes | A little more wiring in `server.js` |
| Server-side extraction (it used to run in the browser) | One source of truth, testable, and usable by future clients such as WhatsApp or IVR | One more round trip for typed notes |
| Tests run inside the Docker build | A broken commit cannot produce an image | Slower builds |

## Bugs fixed from the prototype

- **Path traversal.** The prototype served `join(cwd, 'public', req.url)`. Now the path is decoded, resolved, and refused unless it stays inside `public/`. There is a test for `..%2f`, `%2e%2e` and `..%5c`.
- **XSS.** Transcript and job text were placed into `innerHTML`. Now they are set with `textContent`, and a strict CSP is added on top.
- **No limits.** Request bodies had no size limit and the server forwarded any audio. Now there is a 3 MB cap (413), a RIFF/WAVE check (415), and JSON content-type and parse checks (415/400).
- **No upstream timeout.** A slow Gnani call held the request open forever. Now it times out and returns 504.
- **Wrong 404s.** Every error, including a bad JSON body on `/api/tts`, came back as 404. Now each error has a proper status code.
- **Data stayed in the browser.** Jobs lived in `localStorage` capped at 6, and the header showed hard-coded stats. Now jobs are stored in SQLite and the stats are real.

## Likely interview questions

**Why not use an LLM for extraction?**
The prototype's goal was a reliable offline demo. Rules are deterministic and cost nothing to test. I would add an LLM step with a JSON schema next, keeping the rules as a fallback, and compare the two on a labelled set of anonymised notes. The confirm step stays either way.

**How do you handle "kal", which means both yesterday and tomorrow?**
I read it as tomorrow, because these notes are about upcoming work. That is a stated assumption, and the date field is editable before saving.

**How would you know if extraction is good?**
Today I only have unit fixtures that I wrote myself, so I don't claim an accuracy number. Next I would collect real notes with consent, label them, and report exact-match accuracy per field. I would also track how often users edit each field in the confirm step, since that measures accuracy in production for free.

**Why convert to WAV in the browser?**
Browsers record in different formats (WebM/Opus in Chrome, MP4/AAC in Safari). Decoding and re-encoding to mono 16-bit PCM gives the STT API one known format, and lets the server check the header cheaply.

**How does the API key stay safe?**
It is only read on the server from the environment. The browser calls `/api/stt` and `/api/tts` on our server, which adds the `X-API-Key-ID` header. `.env` is git-ignored and `.dockerignore`d.

**How would this scale?**
The server is stateless apart from SQLite. For more than one instance I would move to Postgres, add auth (one worker = one tenant), and put STT behind a queue if notes get longer. Most of the latency is in the STT call, not in our code.

**Why is the date stored as TEXT?**
SQLite has no date type. ISO `YYYY-MM-DD` and `HH:MM` strings sort correctly as text, so the index and `ORDER BY` work, and the UI handles time zones and display.

**What does the mock provider prove, and what doesn't it?**
It proves the whole pipeline runs, from WAV upload through validation, extraction, storage and read-back. It does not prove the Gnani contract; the Gnani client tests cover that with a mocked `fetch`. Before production I would add a contract test that runs against the real API with a key from CI secrets.

## Metrics (measured)

- **83 tests**, all passing. Vitest runs in about 0.4 s.
- **98.7% line and 89.9% branch coverage** of `src/` (excluding the `server.js` entry point).
- **Extraction takes about 8 µs per note** (20,000 runs on a dev machine, Node 24).
- **Docker image: 244 MB**, almost all of which is the `node:24-alpine` base. The app has 0 runtime npm dependencies.
- Extraction accuracy on real speech is **not measured** (no labelled dataset yet).

## What I'd improve next

1. A labelled evaluation set and per-field accuracy, then an LLM extractor tested against it.
2. Streaming STT and partial transcripts (done in AwaazDesk).
3. Reminders and payment follow-ups, which is the "timely reminders" part of the original pitch.
4. Auth, multi-user Postgres and migrations.
5. A PWA with an offline queue for patchy mobile data.

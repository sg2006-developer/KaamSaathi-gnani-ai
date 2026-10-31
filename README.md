# KaamSaathi — Gnani AI voice work companion

KaamSaathi helps informal workers and small service professionals turn a spoken work note into a clear job card: who the work is for, what needs doing, when it is due, and whether a payment was received.

## Current proof of concept

- Records a voice note in the browser.
- Converts it to WAV before transcription.
- Uses Gnani **Prisma v3.0** to transcribe Indian-language and code-mixed speech.
- Creates a task card from the transcript.
- Uses Gnani **Timbre v2.5** to read back a confirmation.
- Keeps the Gnani API key on the server, never in the browser.

> This is an early prototype. The current task-card extraction uses simple rules; the next backend version will move this into a Python service with structured AI extraction, database storage, and tests.

## Run locally

Prerequisites: Node.js 24 or newer and a Gnani API key.

```bash
cp .env.example .env
# Add GNANI_API_KEY to .env
npm run dev
```

Open `http://localhost:3000` and record a note of up to 25 seconds.

## Run with Docker

```bash
cp .env.example .env
# Add GNANI_API_KEY to .env
docker compose up --build
```

The application is available at `http://localhost:3000`.

## Architecture

```text
Browser microphone → WAV conversion → local backend → Gnani Prisma → transcript
                                                                    ↓
Browser job card ← rule-based extraction ← transcript               
                                                                    ↓
Browser audio ← local backend ← Gnani Timbre ← confirmation text
```

## Security notes

- `.env` is intentionally ignored by Git.
- Do not commit or place API keys in browser code.
- Use synthetic calls and example data in public demos.

## Planned engineering roadmap

1. Replace the Node backend with Python/FastAPI.
2. Introduce PostgreSQL and database migrations.
3. Replace brittle text rules with structured extraction and user confirmation.
4. Add automated tests, linting, CI, and GitHub Actions.
5. Package production services with Docker Compose, then deploy.

import http from 'node:http';
import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { HttpError, readBody, readJson, send, serveStatic } from './http.js';
import { confirmationText, extractJobCard } from './extract/jobCard.js';
import { validateJob } from './validation.js';
import { isWav } from './voice/wav.js';

const PUBLIC_DIR = fileURLToPath(new URL('../public', import.meta.url));
const TTS_LANGUAGES = ['hi-en', 'hi-IN', 'en-IN', 'kn-IN', 'ta-IN', 'te-IN', 'mr-IN', 'bn-IN'];

/**
 * Build the HTTP server. Dependencies are injected so tests can use the mock voice
 * provider and an in-memory database.
 */
export function createApp({ config, voice, store, logger, now = () => new Date() }) {
  const routes = [
    ['GET', /^\/healthz$/, () => ({ body: { status: 'ok', provider: voice.name, jobs: store.summary().open } })],

    ['GET', /^\/api\/status$/, () => ({ body: { provider: voice.name, live: voice.live, gnaniConfigured: voice.name === 'gnani' } })],

    // Speech-to-text, then a draft job card the worker can confirm.
    ['POST', /^\/api\/stt$/, async (req) => {
      const audio = await readBody(req, config.maxAudioBytes);
      if (!audio.length) throw new HttpError(400, 'Empty audio body');
      if (!isWav(audio)) throw new HttpError(415, 'Send a WAV file (audio/wav)');
      const { transcript, language } = await voice.transcribe(audio, {
        mimeType: 'audio/wav', fileName: String(req.headers['x-file-name'] || 'note.wav').slice(0, 80),
      });
      return { body: { transcript, language, provider: voice.name, draft: extractJobCard(transcript, now()) } };
    }],

    ['POST', /^\/api\/tts$/, async (req) => {
      const { text, language = 'hi-en' } = await readJson(req);
      if (typeof text !== 'string' || !text.trim() || text.length > 500) throw new HttpError(400, 'text must be 1–500 characters');
      if (!TTS_LANGUAGES.includes(language)) throw new HttpError(400, `language must be one of ${TTS_LANGUAGES.join(', ')}`);
      const out = await voice.synthesize(text.trim(), { language });
      return { raw: out.audio, headers: { 'Content-Type': out.contentType, 'X-Voice-Provider': voice.name } };
    }],

    // Typed notes go straight to extraction.
    ['POST', /^\/api\/extract$/, async (req) => {
      const { text } = await readJson(req);
      if (typeof text !== 'string' || !text.trim() || text.length > 2000) throw new HttpError(400, 'text must be 1–2000 characters');
      return { body: { draft: extractJobCard(text, now()) } };
    }],

    ['GET', /^\/api\/jobs$/, (req, _m, url) => {
      const status = url.searchParams.get('status');
      if (status && !['open', 'done'].includes(status)) throw new HttpError(400, 'status must be open or done');
      return { body: { jobs: store.list({ status }), summary: store.summary() } };
    }],

    ['POST', /^\/api\/jobs$/, async (req) => {
      const { value, errors } = validateJob(await readJson(req));
      if (Object.keys(errors).length) throw new HttpError(422, 'Invalid job', errors);
      const job = store.create(value);
      logger.info('job.created', { id: job.id, missingTime: job.dueTime == null });
      return { status: 201, body: { job, confirmation: confirmationText(job) } };
    }],

    ['GET', /^\/api\/jobs\/([\w-]+)$/, (_req, [, id]) => {
      const job = store.get(id);
      if (!job) throw new HttpError(404, 'Job not found');
      return { body: { job } };
    }],

    ['PATCH', /^\/api\/jobs\/([\w-]+)$/, async (req, [, id]) => {
      const { value, errors } = validateJob(await readJson(req), { partial: true });
      if (Object.keys(errors).length) throw new HttpError(422, 'Invalid job', errors);
      const job = store.update(id, value);
      if (!job) throw new HttpError(404, 'Job not found');
      return { body: { job } };
    }],

    ['DELETE', /^\/api\/jobs\/([\w-]+)$/, (_req, [, id]) => {
      if (!store.delete(id)) throw new HttpError(404, 'Job not found');
      return { status: 204 };
    }],
  ];

  return http.createServer(async (req, res) => {
    const started = process.hrtime.bigint();
    const requestId = randomUUID().slice(0, 8);
    const url = new URL(req.url, 'http://localhost');
    try {
      const pathMatches = routes.filter(([, re]) => re.test(url.pathname));
      const route = pathMatches.find(([method]) => method === req.method);
      if (route) {
        const result = await route[2](req, url.pathname.match(route[1]), url);
        if (result.raw) send(res, result.status || 200, result.raw, result.headers);
        else send(res, result.status || 200, result.body ?? null, result.headers);
      } else if (pathMatches.length || url.pathname.startsWith('/api/')) {
        throw pathMatches.length ? new HttpError(405, 'Method not allowed') : new HttpError(404, 'Not found');
      } else if (req.method === 'GET' || req.method === 'HEAD') {
        await serveStatic(res, PUBLIC_DIR, url.pathname);
      } else {
        throw new HttpError(405, 'Method not allowed');
      }
    } catch (err) {
      const status = err.status || 500;
      if (status >= 500) logger.error('request.failed', { requestId, path: url.pathname, error: err.message });
      const message = status >= 500 && !err.status ? 'Internal server error' : err.message;
      if (!res.headersSent) send(res, status, { error: { message, ...(err.details && { details: err.details }) } });
    } finally {
      const ms = Number(process.hrtime.bigint() - started) / 1e6;
      logger.debug('request', { requestId, method: req.method, path: url.pathname, status: res.statusCode, ms: Math.round(ms) });
    }
  });
}

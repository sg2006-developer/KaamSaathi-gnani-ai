import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { loadConfig } from '../src/config.js';
import { createLogger } from '../src/logger.js';
import { createJobStore } from '../src/store/jobStore.js';
import { createMockVoice } from '../src/voice/mock.js';
import { encodeWav } from '../src/voice/wav.js';

let server, base, store;
const NOW = new Date(2026, 11, 23, 9, 0);

beforeAll(async () => {
  const config = { ...loadConfig({}), maxAudioBytes: 10_000 };
  store = createJobStore(':memory:');
  server = createApp({ config, voice: createMockVoice(), store, logger: createLogger('silent'), now: () => NOW });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${server.address().port}`;
});
afterAll(() => { server.close(); store.close(); });

const json = (path, method, body) => fetch(base + path, {
  method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
});

describe('health and status', () => {
  it('GET /healthz', async () => {
    const res = await fetch(`${base}/healthz`);
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ status: 'ok', provider: 'mock' });
  });
  it('GET /api/status reports the mock provider', async () => {
    expect(await (await fetch(`${base}/api/status`)).json()).toEqual({ provider: 'mock', live: false, gnaniConfigured: false });
  });
});

describe('voice endpoints', () => {
  it('POST /api/stt returns a transcript and a draft card', async () => {
    const res = await fetch(`${base}/api/stt`, { method: 'POST', headers: { 'Content-Type': 'audio/wav' }, body: encodeWav(new Array(100).fill(0)) });
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.provider).toBe('mock');
    expect(data.transcript.length).toBeGreaterThan(10);
    expect(data.draft).toHaveProperty('missing');
  });
  it('rejects non-WAV, empty and oversized audio', async () => {
    const post = (body) => fetch(`${base}/api/stt`, { method: 'POST', headers: { 'Content-Type': 'audio/wav' }, body });
    expect((await post(Buffer.from('x'.repeat(100)))).status).toBe(415);
    expect((await post(Buffer.alloc(0))).status).toBe(400);
    expect((await post(Buffer.alloc(20_000))).status).toBe(413);
  });
  it('POST /api/tts returns audio', async () => {
    const res = await json('/api/tts', 'POST', { text: 'Saved', language: 'hi-en' });
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toBe('audio/wav');
    expect(res.headers.get('x-voice-provider')).toBe('mock');
  });
  it('validates TTS input', async () => {
    expect((await json('/api/tts', 'POST', { text: '' })).status).toBe(400);
    expect((await json('/api/tts', 'POST', { text: 'hi', language: 'xx' })).status).toBe(400);
  });
});

describe('extract + jobs CRUD', () => {
  it('extract -> confirm -> save -> list -> complete -> delete', async () => {
    const ex = await json('/api/extract', 'POST', { text: 'Kal subah 10 baje Ramesh ji ke ghar AC repair, advance 500 mila' });
    const { draft } = await ex.json();
    expect(draft).toMatchObject({ client: 'Ramesh ji', task: 'AC repair', dueDate: '2026-12-24', dueTime: '10:00', amount: 500 });

    const { missing: _m, ...card } = draft;
    const created = await json('/api/jobs', 'POST', card);
    expect(created.status).toBe(201);
    const { job, confirmation } = await created.json();
    expect(confirmation).toContain('500 rupees received');

    const list = await (await fetch(`${base}/api/jobs`)).json();
    expect(list.jobs.map((j) => j.id)).toContain(job.id);
    expect(list.summary.open).toBeGreaterThanOrEqual(1);

    const patched = await json(`/api/jobs/${job.id}`, 'PATCH', { status: 'done' });
    expect((await patched.json()).job.status).toBe('done');
    expect((await (await fetch(`${base}/api/jobs?status=done`)).json()).jobs).toHaveLength(1);

    expect((await fetch(`${base}/api/jobs/${job.id}`, { method: 'DELETE' })).status).toBe(204);
    expect((await fetch(`${base}/api/jobs/${job.id}`)).status).toBe(404);
  });

  it('returns 422 with field details for invalid jobs', async () => {
    const res = await json('/api/jobs', 'POST', { client: '', task: 'x', dueTime: '99:00' });
    expect(res.status).toBe(422);
    expect((await res.json()).error.details).toMatchObject({ client: 'Required', dueTime: expect.any(String) });
  });

  it('rejects bad JSON, wrong content type and bad filters', async () => {
    const bad = await fetch(`${base}/api/jobs`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{oops' });
    expect(bad.status).toBe(400);
    const wrongType = await fetch(`${base}/api/extract`, { method: 'POST', body: 'text' });
    expect(wrongType.status).toBe(415);
    expect((await fetch(`${base}/api/jobs?status=maybe`)).status).toBe(400);
  });

  it('404 for unknown job, 405 for wrong method', async () => {
    expect((await json('/api/jobs/nope', 'PATCH', { status: 'done' })).status).toBe(404);
    expect((await fetch(`${base}/api/jobs`, { method: 'PUT' })).status).toBe(405);
    expect((await fetch(`${base}/api/unknown`)).status).toBe(404);
  });
});

describe('static files', () => {
  it('serves the app with security headers', async () => {
    const res = await fetch(`${base}/`);
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toContain('text/html');
    expect(res.headers.get('x-content-type-options')).toBe('nosniff');
    expect(res.headers.get('content-security-policy')).toContain("default-src 'self'");
  });
  it('blocks path traversal', async () => {
    for (const p of ['/..%2fpackage.json', '/%2e%2e/%2e%2e/etc/passwd', '/..%5c..%5cpackage.json']) {
      expect((await fetch(base + p)).status).toBe(404);
    }
  });
});

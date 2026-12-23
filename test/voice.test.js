import { describe, expect, it, vi } from 'vitest';
import { loadConfig } from '../src/config.js';
import { createVoiceProvider } from '../src/voice/index.js';
import { createGnaniVoice, VoiceProviderError } from '../src/voice/gnani.js';
import { createMockVoice, SAMPLE_NOTES } from '../src/voice/mock.js';
import { encodeWav, isWav } from '../src/voice/wav.js';

const wav = encodeWav(new Array(160).fill(0));

describe('config', () => {
  it('auto-selects mock without a key and gnani with one', () => {
    expect(loadConfig({}).voiceProvider).toBe('mock');
    expect(loadConfig({ GNANI_API_KEY: 'k' }).voiceProvider).toBe('gnani');
    expect(loadConfig({ GNANI_API_KEY: 'k', VOICE_PROVIDER: 'mock' }).voiceProvider).toBe('mock');
  });
  it('rejects gnani without a key and unknown providers', () => {
    expect(() => loadConfig({ VOICE_PROVIDER: 'gnani' })).toThrow(/GNANI_API_KEY/);
    expect(() => loadConfig({ VOICE_PROVIDER: 'openai' })).toThrow(/VOICE_PROVIDER/);
  });
  it('reads numbers and flags', () => {
    expect(loadConfig({ PORT: '8080', SEED_DEMO_DATA: 'true' })).toMatchObject({ port: 8080, seedDemoData: true });
  });
  it('builds the right provider', () => {
    expect(createVoiceProvider(loadConfig({})).name).toBe('mock');
    expect(createVoiceProvider(loadConfig({ GNANI_API_KEY: 'k' })).name).toBe('gnani');
  });
});

describe('wav helpers', () => {
  it('writes a valid header', () => {
    expect(isWav(wav)).toBe(true);
    expect(wav.length).toBe(44 + 320);
    expect(wav.readUInt32LE(24)).toBe(16000);
    expect(isWav(Buffer.from('not audio at all'))).toBe(false);
  });
});

describe('mock voice', () => {
  it('returns a deterministic sample transcript', async () => {
    const voice = createMockVoice();
    const a = await voice.transcribe(wav);
    expect(SAMPLE_NOTES).toContain(a.transcript);
    expect((await voice.transcribe(wav)).transcript).toBe(a.transcript);
  });
  it('synthesizes a WAV', async () => {
    const out = await createMockVoice().synthesize('hello');
    expect(isWav(out.audio)).toBe(true);
    expect(out.contentType).toBe('audio/wav');
  });
});

describe('gnani voice (fetch mocked)', () => {
  const make = (fetchImpl, timeoutMs = 1000) => createGnaniVoice({ apiKey: 'secret', baseUrl: 'https://gnani.test', timeoutMs, fetchImpl });

  it('sends audio with the key header and reads the transcript', async () => {
    const fetchImpl = vi.fn(async () => new Response(JSON.stringify({ transcript: 'kal AC repair' }), { status: 200 }));
    const out = await make(fetchImpl).transcribe(wav);
    expect(out.transcript).toBe('kal AC repair');
    const [url, init] = fetchImpl.mock.calls[0];
    expect(url).toBe('https://gnani.test/stt/v3');
    expect(init.headers['X-API-Key-ID']).toBe('secret');
    expect(init.body.get('model')).toBe('prisma-v3.0');
    expect(init.body.get('format')).toBe('codemix');
  });

  it('accepts a "text" field as transcript', async () => {
    const out = await make(async () => new Response(JSON.stringify({ text: 'hi' }))).transcribe(wav);
    expect(out.transcript).toBe('hi');
  });

  it('raises a 502 on upstream errors or missing transcript', async () => {
    await expect(make(async () => new Response('bad key', { status: 401 })).transcribe(wav))
      .rejects.toMatchObject({ name: 'VoiceProviderError', status: 502 });
    await expect(make(async () => new Response('{}')).transcribe(wav)).rejects.toThrow(/no transcript/);
  });

  it('raises a 504 on network failure', async () => {
    const err = await make(async () => { throw new TypeError('fetch failed'); }).transcribe(wav).catch((e) => e);
    expect(err).toBeInstanceOf(VoiceProviderError);
    expect(err.status).toBe(504);
  });

  it('calls Timbre for TTS and returns audio bytes', async () => {
    const fetchImpl = vi.fn(async () => new Response(wav, { headers: { 'content-type': 'audio/wav' } }));
    const out = await make(fetchImpl).synthesize('namaste', { language: 'hi-IN' });
    expect(isWav(out.audio)).toBe(true);
    const body = JSON.parse(fetchImpl.mock.calls[0][1].body);
    expect(body).toMatchObject({ text: 'namaste', model: 'timbre-v2.5', language: 'hi-IN' });
  });
});

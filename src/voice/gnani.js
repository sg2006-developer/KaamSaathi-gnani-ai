/**
 * Gnani (Vachana) speech services.
 *  - Prisma v3.0 speech-to-text, codemix output with automatic Indic language detection.
 *  - Timbre v2.5 text-to-speech.
 * The API key only lives on the server; the browser never sees it.
 */
export class VoiceProviderError extends Error {
  constructor(message, status = 502) {
    super(message);
    this.name = 'VoiceProviderError';
    this.status = status;
  }
}

export function createGnaniVoice({ apiKey, baseUrl, timeoutMs = 20000, voice = 'Nalini', fetchImpl = fetch }) {
  async function call(path, init) {
    let res;
    try {
      res = await fetchImpl(`${baseUrl}${path}`, {
        ...init,
        headers: { 'X-API-Key-ID': apiKey, ...init.headers },
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch (err) {
      const timedOut = err.name === 'TimeoutError' || err.name === 'AbortError';
      throw new VoiceProviderError(timedOut ? 'Gnani request timed out' : 'Could not reach Gnani', 504);
    }
    if (!res.ok) {
      const detail = (await res.text().catch(() => '')).slice(0, 200);
      throw new VoiceProviderError(`Gnani returned ${res.status}${detail ? `: ${detail}` : ''}`, 502);
    }
    return res;
  }

  return {
    name: 'gnani',
    live: true,
    async transcribe(audio, { mimeType = 'audio/wav', fileName = 'note.wav' } = {}) {
      const form = new FormData();
      form.append('audio_file', new Blob([audio], { type: mimeType }), fileName);
      form.append('model', 'prisma-v3.0');
      form.append('language_code', 'indic-auto');
      form.append('format', 'codemix');
      form.append('topic', 'Informal work jobs, client names, appointments, advances, payments and task reminders in India.');
      form.append('keyterms', JSON.stringify(['KaamSaathi', 'advance', 'payment', 'repair', 'service', 'client']));
      const res = await call('/stt/v3', { method: 'POST', body: form });
      const data = await res.json().catch(() => ({}));
      const transcript = data.transcript ?? data.text ?? data.result?.transcript;
      if (typeof transcript !== 'string') throw new VoiceProviderError('Gnani response had no transcript', 502);
      return { transcript, language: data.language_code ?? data.language ?? null };
    },
    async synthesize(text, { language = 'hi-en' } = {}) {
      const res = await call('/api/v1/tts/inference', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          text, model: 'timbre-v2.5', voice, language, speed: 1,
          audio_config: { encoding: 'linear_pcm', container: 'wav', num_channels: 1, sample_rate: 24000, sample_width: 2 },
        }),
      });
      return { audio: Buffer.from(await res.arrayBuffer()), contentType: res.headers.get('content-type') || 'audio/wav', text };
    },
  };
}

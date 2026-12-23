import { createGnaniVoice } from './gnani.js';
import { createMockVoice } from './mock.js';

/** Pick the voice provider from config ("gnani" or "mock"). */
export function createVoiceProvider(config, deps = {}) {
  if (config.voiceProvider === 'gnani') {
    return createGnaniVoice({
      apiKey: config.gnaniApiKey,
      baseUrl: config.gnaniBaseUrl,
      timeoutMs: config.gnaniTimeoutMs,
      voice: config.ttsVoice,
      fetchImpl: deps.fetchImpl,
    });
  }
  return createMockVoice();
}

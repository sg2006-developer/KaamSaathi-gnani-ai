import { existsSync } from 'node:fs';

/**
 * Read configuration from environment variables (and `.env` if present).
 * Kept as a pure function of `env` so tests can pass their own values.
 */
export function loadConfig(env = process.env) {
  const gnaniApiKey = (env.GNANI_API_KEY || '').trim();
  const requested = (env.VOICE_PROVIDER || 'auto').trim().toLowerCase();
  if (!['auto', 'gnani', 'mock'].includes(requested)) {
    throw new Error(`VOICE_PROVIDER must be auto, gnani or mock (got "${requested}")`);
  }
  // "auto" means: use Gnani when a key exists, otherwise the offline mock.
  const voiceProvider = requested === 'auto' ? (gnaniApiKey ? 'gnani' : 'mock') : requested;
  if (voiceProvider === 'gnani' && !gnaniApiKey) {
    throw new Error('VOICE_PROVIDER=gnani needs GNANI_API_KEY');
  }
  return {
    port: Number(env.PORT || 3000),
    host: env.HOST || '0.0.0.0',
    dbPath: env.DB_PATH || './data/kaamsaathi.db',
    voiceProvider,
    gnaniApiKey,
    gnaniBaseUrl: (env.GNANI_BASE_URL || 'https://api.vachana.ai').replace(/\/$/, ''),
    gnaniTimeoutMs: Number(env.GNANI_TIMEOUT_MS || 20000),
    ttsVoice: env.GNANI_TTS_VOICE || 'Nalini',
    maxAudioBytes: Number(env.MAX_AUDIO_BYTES || 3 * 1024 * 1024),
    logLevel: env.LOG_LEVEL || 'info',
    seedDemoData: ['1', 'true', 'yes'].includes(String(env.SEED_DEMO_DATA || '').toLowerCase()),
  };
}

/** Load `.env` into process.env without overriding real environment variables. */
export function loadDotEnv(path = '.env') {
  if (existsSync(path)) process.loadEnvFile(path);
}

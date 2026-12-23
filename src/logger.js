const LEVELS = { debug: 10, info: 20, warn: 30, error: 40, silent: 100 };

/** Tiny structured (JSON lines) logger. Never log transcripts or keys. */
export function createLogger(level = 'info', sink = console) {
  const min = LEVELS[level] ?? LEVELS.info;
  const log = (lvl) => (msg, fields = {}) => {
    if (LEVELS[lvl] < min) return;
    sink.log(JSON.stringify({ time: new Date().toISOString(), level: lvl, msg, ...fields }));
  };
  return { debug: log('debug'), info: log('info'), warn: log('warn'), error: log('error') };
}

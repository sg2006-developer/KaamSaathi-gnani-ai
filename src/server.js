import { createApp } from './app.js';
import { loadConfig, loadDotEnv } from './config.js';
import { createLogger } from './logger.js';
import { createJobStore } from './store/jobStore.js';
import { seedDemoJobs } from './seed.js';
import { createVoiceProvider } from './voice/index.js';

loadDotEnv();
const config = loadConfig();
const logger = createLogger(config.logLevel);
const store = createJobStore(config.dbPath);
const voice = createVoiceProvider(config);
if (config.seedDemoData) {
  const added = seedDemoJobs(store);
  if (added) logger.info('demo.seeded', { jobs: added });
}
const server = createApp({ config, voice, store, logger });

server.listen(config.port, config.host, () => {
  logger.info('server.started', { url: `http://localhost:${config.port}`, provider: voice.name, db: config.dbPath });
});

function shutdown(signal) {
  logger.info('server.stopping', { signal });
  server.close(() => { store.close(); process.exit(0); });
  setTimeout(() => process.exit(1), 5000).unref();
}
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);

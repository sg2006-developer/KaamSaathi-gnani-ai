import { extractJobCard } from './extract/jobCard.js';
import { SAMPLE_NOTES } from './voice/mock.js';

/** Insert synthetic demo jobs (built by the real extractor) when the store is empty. */
export function seedDemoJobs(store, now = new Date()) {
  if (store.list({ limit: 1 }).length) return 0;
  for (const note of SAMPLE_NOTES) {
    const { missing: _missing, ...card } = extractJobCard(note, now);
    store.create({ ...card, client: card.client ?? 'New client', task: card.task ?? 'Work', language: 'hi-en' });
  }
  return SAMPLE_NOTES.length;
}

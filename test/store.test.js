import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createJobStore } from '../src/store/jobStore.js';
import { seedDemoJobs } from '../src/seed.js';

describe('job store (SQLite)', () => {
  let store;
  beforeEach(() => { store = createJobStore(':memory:'); });
  afterEach(() => store.close());

  it('creates and reads a job with defaults', () => {
    const job = store.create({ client: 'Ramesh ji', task: 'AC repair', amount: 500, paymentStatus: 'received' });
    expect(job).toMatchObject({ client: 'Ramesh ji', task: 'AC repair', status: 'open', dueDate: null, amount: 500 });
    expect(job.id).toMatch(/^[0-9a-f-]{36}$/);
    expect(store.get(job.id)).toEqual(job);
  });

  it('orders open jobs by due date and time, undated last, done at the end', () => {
    const late = store.create({ client: 'B', task: 't', dueDate: '2026-12-25', dueTime: '09:00' });
    const undated = store.create({ client: 'C', task: 't' });
    const early = store.create({ client: 'A', task: 't', dueDate: '2026-12-24', dueTime: '18:00' });
    const done = store.create({ client: 'D', task: 't', dueDate: '2026-12-01' });
    store.update(done.id, { status: 'done' });
    expect(store.list().map((j) => j.id)).toEqual([early.id, late.id, undated.id, done.id]);
    expect(store.list({ status: 'done' }).map((j) => j.id)).toEqual([done.id]);
  });

  it('updates, summarises and deletes', () => {
    const a = store.create({ client: 'A', task: 't', amount: 1200, paymentStatus: 'pending' });
    store.create({ client: 'B', task: 't', amount: 500, paymentStatus: 'received' });
    expect(store.summary()).toEqual({ open: 2, done: 0, toCollect: 1200, received: 500 });
    expect(store.update(a.id, { paymentStatus: 'received', bogus: 'x' }).paymentStatus).toBe('received');
    expect(store.summary()).toMatchObject({ toCollect: 0, received: 1700 });
    expect(store.delete(a.id)).toBe(true);
    expect(store.delete(a.id)).toBe(false);
    expect(store.update('nope', { task: 'x' })).toBeNull();
  });

  it('enforces allowed payment statuses in the schema', () => {
    expect(() => store.create({ client: 'A', task: 't', paymentStatus: 'maybe' })).toThrow();
  });

  it('seeds demo jobs only once', () => {
    expect(seedDemoJobs(store)).toBe(4);
    expect(seedDemoJobs(store)).toBe(0);
    expect(store.list()).toHaveLength(4);
  });

  it('persists to a file across reopen', () => {
    const dir = mkdtempSync(join(tmpdir(), 'ks-'));
    const path = join(dir, 'nested', 'jobs.db');
    const s1 = createJobStore(path);
    s1.create({ client: 'A', task: 't' });
    s1.close();
    const s2 = createJobStore(path);
    expect(s2.list()).toHaveLength(1);
    s2.close();
    rmSync(dir, { recursive: true, force: true });
  });
});

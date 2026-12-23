import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { randomUUID } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';

const SCHEMA = `
CREATE TABLE IF NOT EXISTS jobs (
  id              TEXT PRIMARY KEY,
  client          TEXT NOT NULL,
  task            TEXT NOT NULL,
  due_date        TEXT,              -- YYYY-MM-DD
  due_time        TEXT,              -- HH:MM (24h)
  amount          INTEGER,           -- whole rupees
  payment_status  TEXT NOT NULL DEFAULT 'unknown'
                  CHECK (payment_status IN ('received','pending','none','unknown')),
  status          TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open','done')),
  transcript      TEXT,
  language        TEXT,
  created_at      TEXT NOT NULL,
  updated_at      TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_jobs_due ON jobs (status, due_date, due_time);
`;

const COLUMNS = {
  client: 'client', task: 'task', dueDate: 'due_date', dueTime: 'due_time', amount: 'amount',
  paymentStatus: 'payment_status', status: 'status', transcript: 'transcript', language: 'language',
};

function toJob(row) {
  if (!row) return null;
  return {
    id: row.id, client: row.client, task: row.task, dueDate: row.due_date, dueTime: row.due_time,
    amount: row.amount, paymentStatus: row.payment_status, status: row.status,
    transcript: row.transcript, language: row.language, createdAt: row.created_at, updatedAt: row.updated_at,
  };
}

/**
 * SQLite-backed job store using Node's built-in `node:sqlite` (no native npm dependency).
 * Pass ':memory:' for tests.
 */
export function createJobStore(path = ':memory:') {
  if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true });
  const db = new DatabaseSync(path);
  db.exec('PRAGMA journal_mode = WAL;');
  db.exec(SCHEMA);

  const insert = db.prepare(`INSERT INTO jobs (id, client, task, due_date, due_time, amount, payment_status,
    status, transcript, language, created_at, updated_at)
    VALUES (:id, :client, :task, :dueDate, :dueTime, :amount, :paymentStatus, 'open', :transcript, :language, :now, :now)`);
  const byId = db.prepare('SELECT * FROM jobs WHERE id = ?');
  // Open jobs first, then soonest due; undated jobs go last.
  const list = db.prepare(`SELECT * FROM jobs WHERE (:status IS NULL OR status = :status)
    ORDER BY status = 'done', due_date IS NULL, due_date, due_time IS NULL, due_time, created_at DESC LIMIT :limit`);
  const remove = db.prepare('DELETE FROM jobs WHERE id = ?');
  const summary = db.prepare(`SELECT
      SUM(status = 'open') AS open,
      SUM(status = 'done') AS done,
      COALESCE(SUM(CASE WHEN status = 'open' AND payment_status = 'pending' THEN amount END), 0) AS toCollect,
      COALESCE(SUM(CASE WHEN payment_status = 'received' THEN amount END), 0) AS received
    FROM jobs`);

  return {
    create(job) {
      const id = randomUUID();
      insert.run({
        id, client: job.client, task: job.task, dueDate: job.dueDate ?? null, dueTime: job.dueTime ?? null,
        amount: job.amount ?? null, paymentStatus: job.paymentStatus ?? 'unknown',
        transcript: job.transcript ?? null, language: job.language ?? null, now: new Date().toISOString(),
      });
      return toJob(byId.get(id));
    },
    get(id) {
      return toJob(byId.get(id));
    },
    list({ status = null, limit = 100 } = {}) {
      return list.all({ status, limit }).map(toJob);
    },
    update(id, changes) {
      const keys = Object.keys(changes).filter((k) => k in COLUMNS);
      if (!keys.length) return this.get(id);
      const sets = keys.map((k) => `${COLUMNS[k]} = :${k}`).join(', ');
      const params = Object.fromEntries(keys.map((k) => [k, changes[k] ?? null]));
      const result = db.prepare(`UPDATE jobs SET ${sets}, updated_at = :now WHERE id = :id`)
        .run({ ...params, id, now: new Date().toISOString() });
      return result.changes ? this.get(id) : null;
    },
    delete(id) {
      return remove.run(id).changes > 0;
    },
    summary() {
      const s = summary.get();
      return { open: s.open ?? 0, done: s.done ?? 0, toCollect: s.toCollect, received: s.received };
    },
    close() {
      db.close();
    },
  };
}

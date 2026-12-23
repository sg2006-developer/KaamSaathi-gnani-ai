/**
 * Hand-written validation for job input (keeps the app dependency-free).
 * Returns { value, errors } where errors is a { field: message } map.
 */
export const PAYMENT_STATUSES = ['received', 'pending', 'none', 'unknown'];
export const JOB_STATUSES = ['open', 'done'];
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

function text(v, max) {
  if (v == null) return null;
  if (typeof v !== 'string') return undefined;
  const t = v.replace(/\s+/g, ' ').trim();
  return t.length === 0 ? null : t.length > max ? undefined : t;
}

export function validateJob(input, { partial = false } = {}) {
  const errors = {};
  const value = {};
  if (!input || typeof input !== 'object' || Array.isArray(input)) return { value, errors: { body: 'Expected a JSON object' } };
  const has = (k) => Object.prototype.hasOwnProperty.call(input, k);

  for (const [field, max] of [['client', 120], ['task', 120]]) {
    if (!has(field)) { if (!partial) errors[field] = 'Required'; continue; }
    const t = text(input[field], max);
    if (!t) errors[field] = t === undefined ? `Must be text up to ${max} characters` : 'Required';
    else value[field] = t;
  }
  for (const [field, max] of [['transcript', 2000], ['language', 20]]) {
    if (!has(field)) continue;
    const t = text(input[field], max);
    if (t === undefined) errors[field] = `Must be text up to ${max} characters`;
    else value[field] = t;
  }
  if (has('dueDate')) {
    const d = input.dueDate;
    if (d == null || d === '') value.dueDate = null;
    else if (typeof d !== 'string' || !DATE.test(d) || Number.isNaN(Date.parse(d))) errors.dueDate = 'Use YYYY-MM-DD';
    else value.dueDate = d;
  }
  if (has('dueTime')) {
    const t = input.dueTime;
    if (t == null || t === '') value.dueTime = null;
    else if (typeof t !== 'string' || !TIME.test(t)) errors.dueTime = 'Use 24h HH:MM';
    else value.dueTime = t;
  }
  if (has('amount')) {
    const a = input.amount;
    if (a == null || a === '') value.amount = null;
    else if (!Number.isInteger(Number(a)) || Number(a) < 0 || Number(a) > 10_000_000) errors.amount = 'Whole rupees, 0 to 1 crore';
    else value.amount = Number(a);
  }
  if (has('paymentStatus')) {
    if (!PAYMENT_STATUSES.includes(input.paymentStatus)) errors.paymentStatus = `One of ${PAYMENT_STATUSES.join(', ')}`;
    else value.paymentStatus = input.paymentStatus;
  }
  if (has('status')) {
    if (!partial) errors.status = 'Set status with PATCH';
    else if (!JOB_STATUSES.includes(input.status)) errors.status = `One of ${JOB_STATUSES.join(', ')}`;
    else value.status = input.status;
  }
  return { value, errors };
}

import { describe, expect, it } from 'vitest';
import { validateJob } from '../src/validation.js';

describe('validateJob', () => {
  it('accepts a full valid job and trims text', () => {
    const { value, errors } = validateJob({
      client: '  Ramesh  ji ', task: 'AC repair', dueDate: '2026-12-24', dueTime: '10:00',
      amount: '500', paymentStatus: 'received', transcript: 'x', language: 'hi-en',
    });
    expect(errors).toEqual({});
    expect(value).toMatchObject({ client: 'Ramesh ji', amount: 500 });
  });

  it('requires client and task on create', () => {
    expect(validateJob({}).errors).toEqual({ client: 'Required', task: 'Required' });
    expect(validateJob({ client: '  ', task: 'x' }).errors).toEqual({ client: 'Required' });
  });

  it('rejects bad formats', () => {
    const { errors } = validateJob({
      client: 'a', task: 'b', dueDate: '24/12/2026', dueTime: '25:00', amount: -5, paymentStatus: 'maybe',
    });
    expect(Object.keys(errors).sort()).toEqual(['amount', 'dueDate', 'dueTime', 'paymentStatus']);
  });

  it('rejects non-objects and over-long text', () => {
    expect(validateJob(null).errors).toHaveProperty('body');
    expect(validateJob([]).errors).toHaveProperty('body');
    expect(validateJob({ client: 'x'.repeat(121), task: 't' }).errors).toHaveProperty('client');
  });

  it('allows partial updates and status only on PATCH', () => {
    expect(validateJob({ status: 'done' }, { partial: true })).toEqual({ value: { status: 'done' }, errors: {} });
    expect(validateJob({ client: 'a', task: 'b', status: 'done' }).errors).toHaveProperty('status');
    expect(validateJob({ status: 'later' }, { partial: true }).errors).toHaveProperty('status');
  });

  it('turns empty optional values into null', () => {
    expect(validateJob({ dueDate: '', dueTime: null, amount: '' }, { partial: true }).value)
      .toEqual({ dueDate: null, dueTime: null, amount: null });
  });
});

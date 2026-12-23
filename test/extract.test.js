import { describe, expect, it } from 'vitest';
import {
  confirmationText, extractAmount, extractClient, extractDate, extractJobCard,
  extractPaymentStatus, extractTask, extractTime,
} from '../src/extract/jobCard.js';

// Wednesday 23 Dec 2026, 09:00 local time.
const NOW = new Date(2026, 11, 23, 9, 0);

describe('extractJobCard (full notes)', () => {
  it.each([
    ['Kal subah 10 baje Ramesh ji ke ghar AC repair ka kaam hai, advance 500 mila.',
      { client: 'Ramesh ji', task: 'AC repair', dueDate: '2026-12-24', dueTime: '10:00', amount: 500, paymentStatus: 'received' }],
    ['Meera Apartments mein aaj dopahar 2:30 baje fan installation, 1200 rupaye baaki hai.',
      { client: 'Meera Apartments', task: 'Fan installation', dueDate: '2026-12-23', dueTime: '14:30', amount: 1200, paymentStatus: 'pending' }],
    ['Sanjay Electronics se shaam saade 5 baje spare parts pickup karna hai, koi payment nahi.',
      { client: 'Sanjay Electronics', task: 'Spare parts pickup', dueDate: null, dueTime: '17:30', amount: null, paymentStatus: 'none' }],
    ['Friday 11 am geyser service for Dr. Mehta, payment 800 pending.',
      { client: 'Dr. Mehta', task: 'Geyser service', dueDate: '2026-12-25', dueTime: '11:00', amount: 800, paymentStatus: 'pending' }],
    ['Tomorrow at 3 pm present the slides to Doctor Rao',
      { client: 'Dr. Rao', task: 'Presentation', dueDate: '2026-12-24', dueTime: '15:00' }],
  ])('%s', (note, expected) => {
    expect(extractJobCard(note, NOW)).toMatchObject(expected);
  });

  it('lists fields it could not find so the UI can ask for them', () => {
    const card = extractJobCard('kuch kaam hai', NOW);
    expect(card.missing).toEqual(['client', 'task', 'dueDate', 'dueTime', 'paymentStatus']);
  });

  it('normalises whitespace in the transcript', () => {
    expect(extractJobCard('  AC   repair\n kal ', NOW).transcript).toBe('AC repair kal');
  });

  it('handles empty input without throwing', () => {
    expect(extractJobCard('', NOW)).toMatchObject({ client: null, task: null, transcript: '' });
    expect(extractJobCard(undefined, NOW).transcript).toBe('');
  });
});

describe('extractClient', () => {
  it('ignores time words that look like names', () => {
    expect(extractClient('Kal Subah ke baad call karna')).toBeNull();
  });
  it('reads English "for <Name>"', () => {
    expect(extractClient('Cleaning for Priya Nair on Monday')).toBe('Priya Nair');
  });
});

describe('extractTask', () => {
  it('combines object and action', () => expect(extractTask('washing machine theek karna')).toBe('Washing machine repair'));
  it('falls back to the action', () => expect(extractTask('delivery hai')).toBe('Delivery'));
  it('falls back to the object', () => expect(extractTask('tap ka kaam')).toBe('Tap work'));
  it('returns null when nothing matches', () => expect(extractTask('hello')).toBeNull());
});

describe('extractDate', () => {
  it('reads parso as day after tomorrow', () => expect(extractDate('parso aana', NOW)).toBe('2026-12-25'));
  it('reads Hindi weekday names (next occurrence)', () => expect(extractDate('somvar ko', NOW)).toBe('2026-12-28'));
  it('same weekday means next week, not today', () => expect(extractDate('wednesday', NOW)).toBe('2026-12-30'));
  it('reads "28 tarikh"', () => expect(extractDate('28 tarikh ko', NOW)).toBe('2026-12-28'));
  it('rolls a past day of month into next month', () => expect(extractDate('5 tarikh', NOW)).toBe('2027-01-05'));
});

describe('extractTime', () => {
  it.each([
    ['10:30 am', '10:30'], ['2.15 p.m.', '14:15'], ['12 am', '00:00'], ['12 pm', '12:00'],
    ['ten am', '10:00'], ['raat 9 baje', '21:00'], ['subah 6 baje', '06:00'], ['4 baje', '16:00'],
    ['saade 4 baje', '16:30'], ['shaam char baje', '16:00'], ['9 baje', '09:00'],
  ])('%s -> %s', (input, expected) => expect(extractTime(input)).toBe(expected));
  it('returns null with no time', () => expect(extractTime('kal aana')).toBeNull());
  it('rejects impossible times', () => expect(extractTime('45 baje')).toBeNull());
});

describe('extractAmount', () => {
  it.each([
    ['₹500 mila', 500], ['Rs. 1,200 baaki', 1200], ['300 rupees', 300], ['advance 2k', 2000],
    ['5 hazaar ka payment', 5000], ['payment of 750', 750], ['1,50,000 rupaye', 150000],
  ])('%s -> %d', (input, expected) => expect(extractAmount(input)).toBe(expected));
  it('does not treat a time as money', () => expect(extractAmount('payment 10 baje milega')).toBeNull());
  it('returns null with no amount', () => expect(extractAmount('kal aana')).toBeNull());
});

describe('extractPaymentStatus', () => {
  it.each([
    ['advance mila', 'received'], ['paisa baaki hai', 'pending'], ['koi payment nahi', 'none'], ['AC repair', 'unknown'],
  ])('%s -> %s', (input, expected) => expect(extractPaymentStatus(input)).toBe(expected));
});

describe('confirmationText', () => {
  it('mentions money received', () => {
    expect(confirmationText({ task: 'AC repair', client: 'Ramesh ji', dueDate: '2026-12-24', dueTime: '10:00', amount: 500, paymentStatus: 'received' }))
      .toBe('Saved: AC repair for Ramesh ji on 2026-12-24 at 10:00. 500 rupees received.');
  });
  it('mentions money to collect', () => {
    expect(confirmationText({ task: 'Fan installation', client: 'Meera', amount: 1200, paymentStatus: 'pending' }))
      .toBe('Saved: Fan installation for Meera. 1200 rupees to collect.');
  });
});

/**
 * Rule-based job-card extraction for Hinglish / English work notes.
 *
 * Input:  a transcript such as "Kal subah 10 baje Ramesh ji ke ghar AC repair, advance 500 mila"
 * Output: a *draft* job card. Any field the rules could not find is null and listed in
 *         `missing`, so the UI can ask the worker to confirm or fill it before saving.
 *
 * This is deliberately simple and deterministic (no LLM): it is cheap, works offline, and is
 * easy to unit-test. Its limits are documented in the README.
 */

const WORD_NUMBERS = {
  one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
  eleven: 11, twelve: 12, ek: 1, do: 2, teen: 3, char: 4, chaar: 4, paanch: 5, panch: 5,
  chhe: 6, che: 6, saat: 7, aath: 8, nau: 9, das: 10, gyarah: 11, barah: 12, baarah: 12,
};

const WEEKDAYS = [
  ['sunday', 'ravivar', 'itvaar', 'itwar'],
  ['monday', 'somvar', 'somwar'],
  ['tuesday', 'mangalvar', 'mangalwar'],
  ['wednesday', 'budhvar', 'budhwar'],
  ['thursday', 'guruvar', 'guruwar', 'veervar'],
  ['friday', 'shukravar', 'shukrawar'],
  ['saturday', 'shanivar', 'shaniwar'],
];

// Object of the work (what is being fixed / delivered).
const OBJECTS = [
  [/\b(ac|a\.c\.|air ?conditioner)\b/i, 'AC'],
  [/\bfan\b|\bpankha\b/i, 'Fan'],
  [/\bgeyser\b/i, 'Geyser'],
  [/\b(fridge|refrigerator)\b/i, 'Fridge'],
  [/\bwashing machine\b/i, 'Washing machine'],
  [/\b(tv|television)\b/i, 'TV'],
  [/\b(tap|nal)\b/i, 'Tap'],
  [/\b(pipe|pipeline)\b/i, 'Pipe'],
  [/\b(light|bulb|tubelight)\b/i, 'Light'],
  [/\b(wiring|switch ?board)\b/i, 'Wiring'],
  [/\b(spare parts?|parts?)\b/i, 'Spare parts'],
];

// Kind of work. The first match wins, so more specific actions come first.
const ACTIONS = [
  [/\b(install|installation|fitting|lagana|lagaana)\b/i, 'installation'],
  [/\b(repair|theek|thik|mend|fix)\b/i, 'repair'],
  [/\b(service|servicing)\b/i, 'service'],
  [/\b(clean|cleaning|safai)\b/i, 'cleaning'],
  [/\b(deliver|delivery)\b/i, 'delivery'],
  [/\b(pickup|pick up|collect karna|lena jaana)\b/i, 'pickup'],
  [/\b(paint|painting)\b/i, 'painting'],
  [/\b(plumbing|leak|leakage)\b/i, 'plumbing'],
  [/\b(electrician|electrical)\b/i, 'electrical work'],
  [/\b(present|presentation)\b/i, 'presentation'],
  [/\b(tuition|class|lesson)\b/i, 'tuition'],
  [/\b(cook|cooking|khana)\b/i, 'cooking'],
];

const RECEIVED = /\b(mila|mil gaya|mil gaye|mile|received|got|paid|de diya|de diye|diya|diye|jama)\b/i;
const PENDING = /\b(baaki|baki|pending|due|dena hai|dene hai|lena hai|lene hai|collect|udhaar|udhar|later|baad mein)\b/i;
const NO_PAYMENT = /\b(no payment|free|koi payment nahi|paisa nahi)\b/i;

// Words that look like names (capitalised at the start of a sentence) but are not.
const NOT_NAMES = new Set([
  'kal', 'aaj', 'parso', 'subah', 'shaam', 'sham', 'raat', 'dopahar', 'today', 'tomorrow',
  'advance', 'payment', 'mujhe', 'main', 'mera', 'meri', 'unka', 'unki', 'the', 'please', 'ac',
  'fan', 'office', 'ghar', 'job', 'work', 'kaam', 'repair', 'service', 'saade', 'baje',
]);

const pad = (n) => String(n).padStart(2, '0');
const isoDate = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const addDays = (d, n) => { const c = new Date(d); c.setDate(c.getDate() + n); return c; };

export function normalise(text) {
  return String(text ?? '').replace(/\s+/g, ' ').trim();
}

/** Who the work is for. Returns null when no confident match. */
export function extractClient(text) {
  const nameWord = "[A-Z][a-zA-Z'.]+";
  const candidates = [
    // "Dr. Sharma", "Doctor Mehta"
    new RegExp(`\\b((?:Dr\\.?|Doctor)\\s+${nameWord}(?:\\s+${nameWord})?)`),
    // Hinglish possessive: "Ramesh ji ke ghar", "Meera Apartments mein", "Sanjay Electronics se"
    new RegExp(`\\b(${nameWord}(?:\\s+(?:ji|${nameWord}))?)\\s+(?:ke|ki|ko|ka|se|mein|me|wale|waale)\\b`),
    // English: "for Ramesh Kumar", "at Meera Apartments", "with Priya"
    new RegExp(`\\b(?:for|to|with|at|from)\\s+(${nameWord}(?:\\s+${nameWord})?)`),
  ];
  for (const re of candidates) {
    for (const m of text.matchAll(new RegExp(re.source, 'g'))) {
      const words = m[1].split(/\s+/);
      if (words.some((w) => NOT_NAMES.has(w.toLowerCase()))) continue;
      return words.join(' ').replace(/^Doctor\s+/i, 'Dr. ').replace(/^Dr\s+/, 'Dr. ');
    }
  }
  return null;
}

/** What needs doing, e.g. "AC repair" or "Fan installation". */
export function extractTask(text) {
  const object = OBJECTS.find(([re]) => re.test(text))?.[1];
  const action = ACTIONS.find(([re]) => re.test(text))?.[1];
  if (object && action) return `${object} ${action}`;
  if (action) return action[0].toUpperCase() + action.slice(1);
  if (object) return `${object} work`;
  return null;
}

/** Due date relative to `now`, as YYYY-MM-DD. "kal" is read as tomorrow (notes are about upcoming work). */
export function extractDate(text, now = new Date()) {
  const lower = text.toLowerCase();
  if (/\b(day after tomorrow|parso|parson)\b/.test(lower)) return isoDate(addDays(now, 2));
  if (/\b(tomorrow|kal)\b/.test(lower)) return isoDate(addDays(now, 1));
  if (/\b(today|aaj|abhi|tonight)\b/.test(lower)) return isoDate(now);
  for (let day = 0; day < 7; day++) {
    if (WEEKDAYS[day].some((w) => new RegExp(`\\b${w}\\b`).test(lower))) {
      const diff = (day - now.getDay() + 7) % 7 || 7; // next occurrence, never today
      return isoDate(addDays(now, diff));
    }
  }
  const dated = lower.match(/\b(\d{1,2})(?:st|nd|rd|th)?\s*(?:tarikh|tareekh|date)\b/)
    || lower.match(/\bon (?:the )?(\d{1,2})(?:st|nd|rd|th)\b/);
  if (dated) {
    const dayOfMonth = Number(dated[1]);
    if (dayOfMonth >= 1 && dayOfMonth <= 31) {
      const d = new Date(now.getFullYear(), now.getMonth(), dayOfMonth);
      if (d < new Date(now.getFullYear(), now.getMonth(), now.getDate())) d.setMonth(d.getMonth() + 1);
      return isoDate(d);
    }
  }
  return null;
}

/** Time of day as 24h "HH:MM". Understands "10 baje", "saade 4", "2:30 pm", "ten am", "shaam 6". */
export function extractTime(text) {
  const lower = text.toLowerCase();
  const num = '(\\d{1,2}|' + Object.keys(WORD_NUMBERS).join('|') + ')';
  const re = new RegExp(`\\b(saade|sade)?\\s*${num}(?:[:.](\\d{2}))?\\s*(a\\.?m\\.?|p\\.?m\\.?|baje|o'?clock)`, 'i');
  const m = lower.match(re);
  if (!m) return null;
  let hour = /^\d+$/.test(m[2]) ? Number(m[2]) : WORD_NUMBERS[m[2]];
  let minute = m[3] ? Number(m[3]) : 0;
  if (m[1]) minute = 30; // "saade 4" = 4:30
  if (hour > 23 || minute > 59) return null;
  const marker = m[4].replace(/\./g, '');
  if (marker === 'pm' && hour < 12) hour += 12;
  else if (marker === 'am' && hour === 12) hour = 0;
  else if (marker !== 'am' && marker !== 'pm' && hour <= 12) {
    // No am/pm: use Hindi time-of-day words, else assume working hours (1–7 means afternoon).
    if (/\b(shaam|sham|evening|raat|night)\b/.test(lower)) hour = hour < 12 ? hour + 12 : hour;
    else if (/\b(dopahar|afternoon)\b/.test(lower)) hour = hour < 12 && hour !== 11 ? hour + 12 : hour;
    else if (!/\b(subah|morning)\b/.test(lower) && hour >= 1 && hour <= 7) hour += 12;
  }
  return `${pad(hour)}:${pad(minute)}`;
}

/** Rupee amount as an integer. Ignores numbers that are times ("10 baje", "2:30"). */
export function extractAmount(text) {
  const money = '(?:₹|rs\\.?|inr|rupees?|rupaye|rupaiye|rupay)';
  const value = '(\\d{1,3}(?:,\\d{2,3})+|\\d+)(?:\\s*(k|hazaar|hazar|thousand))?';
  const patterns = [
    new RegExp(`${money}\\s*${value}`, 'i'),
    new RegExp(`${value}\\s*${money}`, 'i'),
    new RegExp(`(?:advance|payment|paisa|paise|fees?|charge|amount|bill)\\s*(?:of\\s*)?${value}(?![\\d,]|\\s*(?:baje|am|pm|a\\.m|p\\.m|[:.]\\d))`, 'i'),
    new RegExp(`${value}\\s*(?:ka|ki|ke)?\\s*(?:advance|payment)`, 'i'),
  ];
  for (const re of patterns) {
    const m = text.match(re);
    if (!m) continue;
    let amount = Number(m[1].replace(/,/g, ''));
    if (m[2]) amount *= 1000;
    if (Number.isFinite(amount) && amount > 0) return amount;
  }
  return null;
}

/** "received", "pending", "none" or "unknown". */
export function extractPaymentStatus(text) {
  if (NO_PAYMENT.test(text)) return 'none';
  if (PENDING.test(text)) return 'pending';
  if (RECEIVED.test(text)) return 'received';
  return 'unknown';
}

export function extractJobCard(rawText, now = new Date()) {
  const transcript = normalise(rawText);
  const amount = extractAmount(transcript);
  const card = {
    client: extractClient(transcript),
    task: extractTask(transcript),
    dueDate: extractDate(transcript, now),
    dueTime: extractTime(transcript),
    amount,
    paymentStatus: extractPaymentStatus(transcript),
    transcript,
  };
  card.missing = ['client', 'task', 'dueDate', 'dueTime']
    .filter((k) => card[k] == null)
    .concat(card.paymentStatus === 'unknown' ? ['paymentStatus'] : []);
  return card;
}

/** Short sentence read back to the worker after saving. */
export function confirmationText(card) {
  const parts = [`Saved: ${card.task || 'work'} for ${card.client || 'a new client'}`];
  if (card.dueDate || card.dueTime) parts.push(`on ${[card.dueDate, card.dueTime].filter(Boolean).join(' at ')}`);
  let sentence = parts.join(' ') + '.';
  if (card.amount != null && card.paymentStatus === 'received') sentence += ` ${card.amount} rupees received.`;
  else if (card.amount != null && card.paymentStatus === 'pending') sentence += ` ${card.amount} rupees to collect.`;
  else if (card.paymentStatus === 'none') sentence += ' No payment due.';
  return sentence;
}

import { encodeWav, toWav } from './audio.js';

const $ = (sel) => document.querySelector(sel);
const MAX_RECORD_MS = 25_000;
const state = { provider: 'mock', live: false, filter: 'open', draft: null, recorder: null };

// ---------- helpers ----------
async function api(path, options = {}) {
  const res = await fetch(path, options);
  if (res.status === 204) return null;
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data.error?.message || `Request failed (${res.status})`);
    err.details = data.error?.details;
    throw err;
  }
  return data;
}
const postJson = (path, body, method = 'POST') =>
  api(path, { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });

const rupees = (n) => `₹${Number(n).toLocaleString('en-IN')}`;

function formatWhen(job) {
  if (!job.dueDate && !job.dueTime) return 'Time to confirm';
  const parts = [];
  if (job.dueDate) {
    const d = new Date(`${job.dueDate}T00:00`);
    const today = new Date(); today.setHours(0, 0, 0, 0);
    const diff = Math.round((d - today) / 86_400_000);
    parts.push(diff === 0 ? 'Today' : diff === 1 ? 'Tomorrow' : d.toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' }));
  }
  if (job.dueTime) {
    const [h, m] = job.dueTime.split(':').map(Number);
    parts.push(new Date(2000, 0, 1, h, m).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' }));
  }
  return parts.join(' · ');
}

function paymentLabel(job) {
  if (job.paymentStatus === 'none') return 'No payment';
  if (job.amount == null) return job.paymentStatus === 'unknown' ? 'Payment to confirm' : job.paymentStatus === 'received' ? 'Paid' : 'To collect';
  return job.paymentStatus === 'received' ? `${rupees(job.amount)} received`
    : job.paymentStatus === 'pending' ? `${rupees(job.amount)} to collect` : `${rupees(job.amount)} (confirm)`;
}

let toastTimer;
function toast(message, isError = false) {
  const el = $('#toast');
  el.textContent = message;
  el.classList.toggle('error', isError);
  el.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.hidden = true; }, 4000);
}

function setStatus(text, busy = false) {
  $('#recordStatus').textContent = text;
  $('#recordStatus').classList.toggle('busy', busy);
}

/** Read text aloud: Gnani Timbre when live, otherwise the browser's own speech engine. */
async function speak(text) {
  const language = $('#language').value;
  if (state.live) {
    try {
      const res = await fetch('/api/tts', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text, language }) });
      if (!res.ok) throw new Error();
      const url = URL.createObjectURL(await res.blob());
      const audio = new Audio(url);
      audio.onended = () => URL.revokeObjectURL(url);
      await audio.play();
      return;
    } catch { /* fall through to browser speech */ }
  }
  if ('speechSynthesis' in window) {
    const u = new SpeechSynthesisUtterance(text);
    u.lang = language === 'hi-en' ? 'en-IN' : language;
    speechSynthesis.speak(u);
  }
}

// ---------- draft (confirm step) ----------
const FIELDS = ['client', 'task', 'dueDate', 'dueTime', 'amount', 'paymentStatus'];
const FIELD_NAMES = { client: 'client', task: 'work', dueDate: 'date', dueTime: 'time', paymentStatus: 'payment' };

function showDraft(draft) {
  state.draft = draft;
  const form = $('#draftForm');
  for (const f of FIELDS) {
    form.elements[f].value = draft[f] ?? (f === 'paymentStatus' ? 'unknown' : '');
    form.elements[f].classList.toggle('needs', draft.missing.includes(f));
  }
  $('#transcript').textContent = `“${draft.transcript}”`;
  $('#missing').hidden = !draft.missing.length;
  $('#missing').textContent = `Please check: ${draft.missing.map((m) => FIELD_NAMES[m]).join(', ')}`;
  $('#formError').hidden = true;
  $('#draftEmpty').hidden = true;
  form.hidden = false;
  if (window.matchMedia('(max-width: 999px)').matches) form.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function clearDraft() {
  state.draft = null;
  $('#draftForm').hidden = true;
  $('#draftEmpty').hidden = false;
}

async function saveDraft(event) {
  event.preventDefault();
  const form = event.target;
  const body = Object.fromEntries(FIELDS.map((f) => [f, form.elements[f].value]));
  body.transcript = state.draft?.transcript;
  body.language = $('#language').value;
  try {
    const { confirmation } = await postJson('/api/jobs', body);
    clearDraft();
    $('#note').value = '';
    toast(confirmation);
    speak(confirmation);
    state.filter = 'open';
    await loadJobs();
  } catch (err) {
    const details = err.details ? Object.entries(err.details).map(([k, v]) => `${FIELD_NAMES[k] || k}: ${v}`).join('; ') : '';
    $('#formError').textContent = details || err.message;
    $('#formError').hidden = false;
  }
}

async function extractTyped() {
  const text = $('#note').value.trim();
  if (!text) { toast('Type or record a note first.'); $('#note').focus(); return; }
  const btn = $('#extractButton');
  btn.disabled = true;
  try {
    const { draft } = await postJson('/api/extract', { text });
    showDraft(draft);
  } catch (err) {
    toast(err.message, true);
  } finally {
    btn.disabled = false;
  }
}

// ---------- voice capture ----------
async function transcribe(wavBlob) {
  setStatus('Transcribing', true);
  $('#recordCopy').textContent = 'Turning your voice into text…';
  try {
    const data = await api('/api/stt', { method: 'POST', headers: { 'Content-Type': 'audio/wav', 'X-File-Name': 'note.wav' }, body: wavBlob });
    $('#note').value = data.transcript;
    $('#recordCopy').textContent = state.live ? 'Voice note ready' : 'Sample note ready (offline demo)';
    setStatus('Ready');
    showDraft(data.draft);
  } catch (err) {
    $('#recordCopy').textContent = `Could not transcribe: ${err.message}`;
    setStatus('Try again');
  }
}

async function toggleRecording() {
  if (state.recorder?.state === 'recording') { state.recorder.stop(); return; }
  if (!navigator.mediaDevices?.getUserMedia) { toast('This browser cannot record audio. Type the note instead.', true); return; }
  let stream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: true });
  } catch {
    toast('Please allow microphone access, or type the note.', true);
    return;
  }
  const chunks = [];
  const recorder = new MediaRecorder(stream);
  state.recorder = recorder;
  const timer = setTimeout(() => recorder.state === 'recording' && recorder.stop(), MAX_RECORD_MS);
  recorder.ondataavailable = (e) => chunks.push(e.data);
  recorder.onstop = async () => {
    clearTimeout(timer);
    stream.getTracks().forEach((t) => t.stop());
    $('#recordButton').classList.remove('live');
    try {
      await transcribe(await toWav(new Blob(chunks, { type: recorder.mimeType })));
    } catch (err) {
      $('#recordCopy').textContent = `Could not read the recording: ${err.message}`;
      setStatus('Try again');
    }
  };
  recorder.start();
  $('#recordButton').classList.add('live');
  $('#recordCopy').textContent = 'Listening… tap again to stop';
  setStatus('Recording', true);
}

/** Offline demo: send a short silent WAV; the mock provider answers with a sample Hinglish note. */
function sendSample() {
  const length = 8000 + Math.floor(Math.random() * 4);
  transcribe(encodeWav(new Float32Array(length), 16000));
}

// ---------- job list ----------
function jobItem(job) {
  const li = document.createElement('li');
  li.className = `job${job.status === 'done' ? ' done' : ''}`;
  li.innerHTML = `
    <span class="when"></span><h3></h3><p class="client"></p>
    <div class="row"><span class="chip"></span><div class="jobActions"></div></div>`;
  li.querySelector('.when').textContent = formatWhen(job);
  li.querySelector('h3').textContent = job.task;
  li.querySelector('.client').textContent = job.client;
  const chip = li.querySelector('.chip');
  chip.textContent = paymentLabel(job);
  chip.classList.add(job.paymentStatus);
  const actions = li.querySelector('.jobActions');
  const button = (label, aria, onClick) => {
    const b = document.createElement('button');
    b.type = 'button'; b.textContent = label; b.setAttribute('aria-label', `${aria}: ${job.task} for ${job.client}`);
    b.onclick = onClick;
    actions.append(b);
  };
  button('🔊', 'Read aloud', () => speak(`${job.task} for ${job.client}. ${formatWhen(job)}. ${paymentLabel(job)}.`));
  if (job.status === 'open') {
    button('Done', 'Mark done', () => updateJob(job.id, { status: 'done' }, 'Marked done'));
  } else {
    button('Reopen', 'Reopen', () => updateJob(job.id, { status: 'open' }, 'Reopened'));
  }
  button('✕', 'Delete', async () => {
    if (!confirm(`Delete "${job.task}" for ${job.client}?`)) return;
    await api(`/api/jobs/${job.id}`, { method: 'DELETE' }).catch((e) => toast(e.message, true));
    loadJobs();
  });
  return li;
}

async function updateJob(id, changes, message) {
  try {
    await postJson(`/api/jobs/${id}`, changes, 'PATCH');
    toast(message);
    loadJobs();
  } catch (err) { toast(err.message, true); }
}

async function loadJobs() {
  try {
    const { jobs, summary } = await api(`/api/jobs?status=${state.filter}`);
    $('#jobList').replaceChildren(...jobs.map(jobItem));
    $('#jobsEmpty').hidden = jobs.length > 0;
    $('#statOpen').textContent = summary.open;
    $('#statCollect').textContent = rupees(summary.toCollect);
    $('#statReceived').textContent = rupees(summary.received);
    document.querySelectorAll('.tab').forEach((t) => {
      const active = t.dataset.filter === state.filter;
      t.classList.toggle('active', active);
      t.setAttribute('aria-selected', String(active));
    });
  } catch (err) {
    toast(`Could not load jobs: ${err.message}`, true);
  }
}

async function loadStatus() {
  try {
    const status = await api('/api/status');
    Object.assign(state, { provider: status.provider, live: status.live });
  } catch { /* keep defaults */ }
  $('#modeLabel').textContent = state.live ? 'Live · Gnani' : 'Offline demo';
  $('#mode').classList.toggle('live', state.live);
  $('#sampleButton').hidden = state.live;
}

// ---------- wire up ----------
$('#recordButton').addEventListener('click', toggleRecording);
$('#sampleButton').addEventListener('click', sendSample);
$('#extractButton').addEventListener('click', extractTyped);
$('#draftForm').addEventListener('submit', saveDraft);
$('#discardButton').addEventListener('click', clearDraft);
document.querySelectorAll('.tab').forEach((t) => t.addEventListener('click', () => { state.filter = t.dataset.filter; loadJobs(); }));

loadStatus();
loadJobs();

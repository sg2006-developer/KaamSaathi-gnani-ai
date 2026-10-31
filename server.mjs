import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join } from 'node:path';

const env = Object.fromEntries((await readFile('.env', 'utf8').catch(() => '')).split(/\r?\n/)
  .filter(line => line && !line.trim().startsWith('#')).map(line => { const i = line.indexOf('='); return [line.slice(0, i), line.slice(i + 1)]; }));
const key = env.GNANI_API_KEY || process.env.GNANI_API_KEY;
const port = Number(env.PORT || process.env.PORT || 3000);
const mime = { '.html':'text/html; charset=utf-8', '.js':'application/javascript; charset=utf-8', '.css':'text/css; charset=utf-8', '.svg':'image/svg+xml' };

function send(res, status, data, type = 'application/json') { res.writeHead(status, { 'Content-Type': type, 'Cache-Control': 'no-store' }); res.end(typeof data === 'string' || Buffer.isBuffer(data) ? data : JSON.stringify(data)); }
async function body(req) { const parts=[]; for await (const p of req) parts.push(p); return Buffer.concat(parts); }

http.createServer(async (req, res) => {
  try {
    if (req.method === 'GET' && req.url === '/api/status') {
      return send(res, 200, { gnaniConfigured: Boolean(key) });
    }
    if (req.method === 'POST' && req.url === '/api/stt') {
      if (!key) return send(res, 503, { error: 'GNANI_API_KEY is not configured. Demo mode remains available.' });
      const form = new FormData();
      const raw = await body(req); const type = req.headers['content-type'] || 'audio/webm';
      form.append('audio_file', new Blob([raw], { type }), req.headers['x-file-name'] || 'recording.webm');
      form.append('model', 'prisma-v3.0'); form.append('language_code', 'indic-auto'); form.append('format', 'codemix');
      form.append('topic', 'Informal work jobs, client names, appointments, advances, payments and task reminders in India.');
      form.append('keyterms', JSON.stringify(['KaamSathi', 'advance', 'payment', 'repair', 'service', 'client']));
      const upstream = await fetch('https://api.vachana.ai/stt/v3', { method:'POST', headers:{'X-API-Key-ID':key}, body:form });
      send(res, upstream.status, await upstream.text()); return;
    }
    if (req.method === 'POST' && req.url === '/api/tts') {
      if (!key) return send(res, 503, { error: 'GNANI_API_KEY is not configured.' });
      const input = JSON.parse((await body(req)).toString());
      const upstream = await fetch('https://api.vachana.ai/api/v1/tts/inference', { method:'POST', headers:{ 'X-API-Key-ID':key, 'Content-Type':'application/json' }, body: JSON.stringify({ text: input.text, model:'timbre-v2.5', voice:'Nalini', language:input.language || 'hi-en', speed:1, audio_config:{encoding:'linear_pcm',container:'wav',num_channels:1,sample_rate:24000,sample_width:2} }) });
      const contentType = upstream.headers.get('content-type') || 'audio/wav';
      send(res, upstream.status, Buffer.from(await upstream.arrayBuffer()), contentType); return;
    }
    const url = req.url === '/' ? '/index.html' : req.url.split('?')[0];
    const file = await readFile(join(process.cwd(), 'public', url));
    send(res, 200, file, mime[extname(url)] || 'application/octet-stream');
  } catch (error) { send(res, 404, { error: error.message }); }
}).listen(port, () => console.log(`KaamSathi running at http://localhost:${port}`));

import { readFile } from 'node:fs/promises';
import { extname, resolve, sep } from 'node:path';

export class HttpError extends Error {
  constructor(status, message, details) {
    super(message);
    this.status = status;
    this.details = details;
  }
}

const SECURITY_HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'Content-Security-Policy': "default-src 'self'; media-src 'self' blob:; img-src 'self' data:; style-src 'self'; script-src 'self'",
  'Permissions-Policy': 'microphone=(self)',
};

export function send(res, status, data, headers = {}) {
  const isBody = typeof data === 'string' || Buffer.isBuffer(data);
  res.writeHead(status, {
    ...SECURITY_HEADERS,
    'Content-Type': isBody ? 'text/plain; charset=utf-8' : 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    ...headers,
  });
  res.end(data == null ? undefined : isBody ? data : JSON.stringify(data));
}

/** Read the request body, refusing anything over `limit` bytes. */
export async function readBody(req, limit) {
  const declared = Number(req.headers['content-length'] || 0);
  if (declared > limit) throw new HttpError(413, `Body too large (limit ${limit} bytes)`);
  const parts = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > limit) throw new HttpError(413, `Body too large (limit ${limit} bytes)`);
    parts.push(chunk);
  }
  return Buffer.concat(parts);
}

export async function readJson(req, limit = 64 * 1024) {
  const type = req.headers['content-type'] || '';
  if (!type.includes('application/json')) throw new HttpError(415, 'Send Content-Type: application/json');
  const raw = await readBody(req, limit);
  try {
    return JSON.parse(raw.toString('utf8') || '{}');
  } catch {
    throw new HttpError(400, 'Invalid JSON body');
  }
}

const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon', '.json': 'application/json',
  '.webmanifest': 'application/manifest+json',
};

/**
 * Serve a file from `root`. Resolves the path and refuses anything that escapes `root`
 * (fixes the original prototype's path-traversal issue).
 */
export async function serveStatic(res, root, urlPath) {
  let path;
  try {
    path = decodeURIComponent(urlPath === '/' ? '/index.html' : urlPath);
  } catch {
    throw new HttpError(400, 'Bad path');
  }
  const base = resolve(root);
  const file = resolve(base, '.' + path);
  if (!file.startsWith(base + sep) || path.includes('\0')) throw new HttpError(404, 'Not found');
  const data = await readFile(file).catch(() => { throw new HttpError(404, 'Not found'); });
  send(res, 200, data, { 'Content-Type': MIME[extname(file)] || 'application/octet-stream', 'Cache-Control': 'public, max-age=300' });
}

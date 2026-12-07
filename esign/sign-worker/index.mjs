/**
 * ENESMA E-Sign fast sign store. Workers Free, one KV namespace, no R2.
 *
 * The signing token is the capability. KV keys are SHA-256 of the token, not the token.
 * GET is public. POST and DELETE require the SIGN_WRITE_KEY secret (header X-Sign-Key).
 * The stored value is the response body, returned as-is so a large PDF is not parsed.
 */

export const INVALID_LINK = 'This signing link is no longer valid. Ask the sender for a new one.';
export const MAX_BYTES = 20000000;
/** KV cannot cache a read for less than 30 seconds. A void is visible on a cold edge immediately and on an edge that already served the packet within 30 seconds. */
export const CACHE_TTL = 30;
const TTL_CAP = 400 * 24 * 3600;

const ORIGINS = {
  'https://app.enesmarealty.com': true,
  'https://enesmarealty.com': true
};

export default {
  fetch: handle
};

export async function handle(req, env) {
  const url = new URL(req.url);
  if (req.method === 'GET' && url.pathname === '/health') return json(req, { ok: true, service: 'enesma-esign-sign' }, 200);
  if (req.method === 'OPTIONS' && /^\/v1\/sign\/[^/]+$/.test(url.pathname)) return new Response(null, { status: 204, headers: cors(req) });

  const token = tokenFrom(url.pathname);
  if (!token) {
    if (req.method === 'GET') return invalid(req);
    return json(req, { ok: false, error: 'Rejected' }, 400);
  }
  const key = await tokenKey(token);

  if (req.method === 'GET') {
    const got = await env.SIGN_KV.getWithMetadata(key, { type: 'stream', cacheTtl: CACHE_TTL });
    if (!got || got.value == null || (got.metadata && got.metadata.void)) return invalid(req);
    const headers = cors(req);
    headers['content-type'] = 'application/json; charset=utf-8';
    return new Response(got.value, { status: 200, headers: headers });
  }

  if (req.method === 'POST') {
    if (!(await allowed(req, env))) return json(req, { ok: false, error: 'Rejected' }, 401);
    const len = Number(req.headers.get('content-length') || '0');
    if (!Number.isFinite(len) || len < 2 || len > MAX_BYTES) return json(req, { ok: false, error: 'Packet is too large to store.' }, 413);
    const ttl = expirationTtl(req.headers.get('x-sign-ttl'));
    await env.SIGN_KV.put(key, req.body, ttl ? { expirationTtl: ttl } : undefined);
    return json(req, { ok: true }, 200);
  }

  if (req.method === 'DELETE') {
    if (!(await allowed(req, env))) return json(req, { ok: false, error: 'Rejected' }, 401);
    // Replace the packet. A cold read 404s at once. An edge that already cached the packet drops it within CACHE_TTL.
    await env.SIGN_KV.put(key, '0', { expirationTtl: 60, metadata: { void: 1 } });
    return json(req, { ok: true }, 200);
  }

  return json(req, { ok: false, error: 'Rejected' }, 405);
}

function tokenFrom(pathname) {
  const m = pathname.match(/^\/v1\/sign\/([^/]+)$/);
  if (!m) return '';
  let token = m[1];
  try { token = decodeURIComponent(token); } catch (e) { return ''; }
  return /^[A-Za-z0-9_-]{16,200}$/.test(token) ? token : '';
}

export function expirationTtl(header) {
  if (header == null || String(header) === '') return 0;
  const n = Number(header);
  if (!Number.isFinite(n) || n <= 0) return 0;
  const secs = Math.floor(n);
  const bounded = secs > TTL_CAP ? TTL_CAP : secs;
  return bounded < 60 ? 60 : bounded;
}

async function tokenKey(token) {
  const dig = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token));
  const bytes = new Uint8Array(dig);
  let hex = '';
  for (let i = 0; i < bytes.length; i++) hex += bytes[i].toString(16).padStart(2, '0');
  return 's' + hex;
}

async function allowed(req, env) {
  const want = String(env && env.SIGN_WRITE_KEY || '');
  const got = String(req.headers.get('x-sign-key') || '');
  if (!want || !got) return false;
  const enc = new TextEncoder();
  const a = enc.encode(want);
  const b = enc.encode(got);
  if (a.byteLength !== b.byteLength) return false;
  let n = 0;
  for (let i = 0; i < a.byteLength; i++) n |= a[i] ^ b[i];
  return n === 0;
}

function cors(req) {
  const headers = { 'cache-control': 'no-store', vary: 'Origin' };
  const origin = req.headers.get('origin') || '';
  if (ORIGINS[origin]) {
    headers['access-control-allow-origin'] = origin;
    headers['access-control-allow-methods'] = 'GET, POST, DELETE, OPTIONS';
    headers['access-control-allow-headers'] = 'Content-Type, X-Sign-Key';
    headers['access-control-max-age'] = '86400';
  }
  return headers;
}

function json(req, obj, status) {
  const headers = cors(req);
  headers['content-type'] = 'application/json; charset=utf-8';
  return new Response(JSON.stringify(obj), { status: status, headers: headers });
}

function invalid(req) {
  return json(req, { ok: false, error: INVALID_LINK, code: 'INVALID' }, 404);
}

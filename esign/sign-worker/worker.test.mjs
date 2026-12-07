import assert from 'node:assert/strict';
import test from 'node:test';
import { handle, INVALID_LINK, MAX_BYTES, CACHE_TTL, expirationTtl } from './index.mjs';

const KEY = 'test-write-key';
const TOKEN = 'agenttoken_abcdefghij';
const OTHER = 'othertoken_abcdefghij';

function memoryKv() {
  const map = new Map();
  const meta = new Map();
  const puts = [];
  return {
    map: map,
    meta: meta,
    puts: puts,
    lastGet: null,
    async getWithMetadata(key, opts) {
      this.lastGet = opts;
      if (!map.has(key)) return { value: null, metadata: null };
      const v = map.get(key);
      const value = opts && opts.type === 'stream'
        ? new ReadableStream({ start: function (c) { c.enqueue(new TextEncoder().encode(v)); c.close(); } })
        : v;
      return { value: value, metadata: meta.get(key) || null };
    },
    async put(key, val, opts) {
      puts.push(opts || null);
      if (opts && opts.metadata) meta.set(key, opts.metadata);
      else meta.delete(key);
      if (val && typeof val.getReader === 'function') {
        const reader = val.getReader();
        const chunks = [];
        for (;;) {
          const step = await reader.read();
          if (step.done) break;
          chunks.push(step.value);
        }
        const n = chunks.reduce(function (sum, c) { return sum + c.length; }, 0);
        const all = new Uint8Array(n);
        let o = 0;
        chunks.forEach(function (c) { all.set(c, o); o += c.length; });
        map.set(key, new TextDecoder().decode(all));
      } else map.set(key, String(val));
    },
    async delete(key) { map.delete(key); meta.delete(key); }
  };
}

function env() {
  return { SIGN_KV: memoryKv(), SIGN_WRITE_KEY: KEY };
}

function call(e, method, path, body, headers) {
  const h = Object.assign({}, headers || {});
  if (body != null && h['content-length'] == null) h['content-length'] = String(body.length);
  return handle(new Request('https://enesma-esign-sign.enesma.workers.dev' + path, {
    method: method,
    headers: h,
    body: body == null ? undefined : body
  }), e);
}

test('health does not touch KV', async function () {
  const e = env();
  const res = await call(e, 'GET', '/health');
  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), { ok: true, service: 'enesma-esign-sign' });
  assert.equal(e.SIGN_KV.map.size, 0);
});

test('write requires the key and does not store the raw token', async function () {
  const e = env();
  const body = JSON.stringify({ ok: true, data: { pdf: 'JVBERi0=', signer: { status: 'sent' } } });
  const denied = await call(e, 'POST', '/v1/sign/' + TOKEN, body, { 'content-type': 'application/json' });
  assert.equal(denied.status, 401);
  assert.equal(e.SIGN_KV.map.size, 0);
  const wrong = await call(e, 'POST', '/v1/sign/' + TOKEN, body, { 'content-type': 'application/json', 'x-sign-key': 'nope' });
  assert.equal(wrong.status, 401);
  const ok = await call(e, 'POST', '/v1/sign/' + TOKEN, body, { 'content-type': 'application/json', 'x-sign-key': KEY });
  assert.equal(ok.status, 200);
  assert.equal(e.SIGN_KV.map.size, 1);
  const storedKey = Array.from(e.SIGN_KV.map.keys())[0];
  assert.equal(storedKey.indexOf(TOKEN), -1);
  assert.match(storedKey, /^s[0-9a-f]{64}$/);
});

test('GET returns the stored body and allows the E-Sign origin', async function () {
  const e = env();
  const body = JSON.stringify({ ok: true, data: { envelope: { name: 'Packet' }, pdf: 'JVBERi0=' } });
  await call(e, 'POST', '/v1/sign/' + TOKEN, body, { 'content-type': 'application/json', 'x-sign-key': KEY });
  const res = await call(e, 'GET', '/v1/sign/' + TOKEN, null, { origin: 'https://app.enesmarealty.com' });
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('content-type'), 'application/json; charset=utf-8');
  assert.equal(res.headers.get('cache-control'), 'no-store');
  assert.equal(res.headers.get('access-control-allow-origin'), 'https://app.enesmarealty.com');
  assert.equal(await res.text(), body);
});

test('unknown, malformed, and deleted tokens fail with the same error', async function () {
  const e = env();
  const body = JSON.stringify({ ok: true, data: { pdf: 'JVBERi0=' } });
  await call(e, 'POST', '/v1/sign/' + TOKEN, body, { 'x-sign-key': KEY });
  const missing = await call(e, 'GET', '/v1/sign/' + OTHER, null, { origin: 'https://app.enesmarealty.com' });
  assert.equal(missing.headers.get('access-control-allow-origin'), 'https://app.enesmarealty.com');
  const junk = await call(e, 'GET', '/v1/sign/short');
  const gonePath = await call(e, 'GET', '/nope');
  assert.equal(missing.status, 404);
  assert.equal(junk.status, 404);
  assert.equal(gonePath.status, 404);
  for (const res of [missing, junk, gonePath]) {
    assert.deepEqual(await res.json(), { ok: false, error: INVALID_LINK, code: 'INVALID' });
  }
  const del = await call(e, 'DELETE', '/v1/sign/' + TOKEN, null, { 'x-sign-key': KEY });
  assert.equal(del.status, 200);
  assert.deepEqual(e.SIGN_KV.meta.get(Array.from(e.SIGN_KV.map.keys())[0]), { void: 1 });
  const after = await call(e, 'GET', '/v1/sign/' + TOKEN);
  assert.equal(after.status, 404);
  assert.equal((await after.json()).error, INVALID_LINK);
  assert.equal(e.SIGN_KV.lastGet.cacheTtl, CACHE_TTL);
  const noKey = await call(e, 'DELETE', '/v1/sign/' + OTHER);
  assert.equal(noKey.status, 401);
});

test('lifetime follows X-Sign-Ttl and reads use the 30s KV floor', async function () {
  assert.equal(expirationTtl(''), 0);
  assert.equal(expirationTtl('10'), 60);
  assert.equal(expirationTtl('7200'), 7200);
  const e = env();
  const body = JSON.stringify({ ok: true, data: { pdf: 'JVBERi0=' } });
  const put = await call(e, 'POST', '/v1/sign/' + TOKEN, body, { 'x-sign-key': KEY, 'x-sign-ttl': '7200' });
  assert.equal(put.status, 200);
  assert.equal(e.SIGN_KV.puts[0].expirationTtl, 7200);
  const res = await call(e, 'GET', '/v1/sign/' + TOKEN, null, { origin: 'https://app.enesmarealty.com' });
  assert.equal(res.status, 200);
  assert.equal(e.SIGN_KV.lastGet.cacheTtl, CACHE_TTL);
  assert.equal(await res.text(), body);
});

test('oversized packets are refused', async function () {
  const e = env();
  const res = await call(e, 'POST', '/v1/sign/' + TOKEN, '{}', { 'x-sign-key': KEY, 'content-length': String(MAX_BYTES + 1) });
  assert.equal(res.status, 413);
  assert.equal(e.SIGN_KV.map.size, 0);
});

test('a stored packet is served from the handler in well under a second', async function () {
  const e = env();
  const data = {
    ok: true,
    data: {
      envelope: { id: 'ENV1', name: 'ENESMA Realty Onboarding Packet', sender: 'ENESMA Realty', senderEmail: 'broker@example.com', message: 'Please sign' },
      signer: { id: 'R1', name: 'Test Agent', email: 'enesma@mail.grokbot.com', roleLabel: 'Associate-Licensee', status: 'sent' },
      fields: [{ id: 'F1', type: 'signature', page: 1, x: 0.1, y: 0.2, w: 0.3, h: 0.05, required: true, label: '' }],
      disclosure: { text: 'Electronic records disclosure.' },
      pdf: 'A'.repeat(1024 * 1024),
      onboarding: true,
      welcome: true,
      completed: false
    }
  };
  const body = JSON.stringify(data);
  const put = await call(e, 'POST', '/v1/sign/' + TOKEN, body, { 'content-type': 'application/json', 'x-sign-key': KEY });
  assert.equal(put.status, 200);
  const samples = [];
  for (let i = 0; i < 5; i++) {
    const t0 = performance.now();
    const res = await call(e, 'GET', '/v1/sign/' + TOKEN);
    const text = await res.text();
    samples.push(performance.now() - t0);
    assert.equal(res.status, 200);
    assert.equal(text, body);
  }
  const worst = Math.max.apply(null, samples);
  assert.ok(worst < 200, 'slowest GET was ' + worst.toFixed(1) + 'ms');
  console.log('sign-worker local GET of 1MB payload ms: ' + samples.map(function (n) { return n.toFixed(1); }).join(', ') + ' (worst ' + worst.toFixed(1) + ')');
});

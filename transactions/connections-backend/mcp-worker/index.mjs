import { bearer, handleRpc } from './mcp.mjs';

// Cloudflare Worker: https://<worker>/mcp  (MCP, Authorization: Bearer ehk_...)   and   POST /v1/call {tool,args} (plain JSON)
// Env: HUB_API_URL (var) = the Transaction Center /exec URL. No secrets live here; the key is passed through and checked by Apps Script.
export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors() });
    if (url.pathname === '/' && req.method === 'GET') return json({ ok: true, service: 'ENESMA Agent Hub connector', mcp: '/mcp' });
    if (Number(req.headers.get('content-length') || 0) > 100000) return json({ ok: false, error: 'Request too large' }, 413);
    const key = bearer(req.headers);
    const call = async (tool, args) => {
      let r;
      try {
        r = await fetch(env.HUB_API_URL, { method: 'POST', headers: { 'content-type': 'text/plain;charset=utf-8' }, redirect: 'follow', body: JSON.stringify({ action: 'hubApi', key, tool, args }) });
        return await r.json();
      } catch (e) { return { ok: false, error: 'The Hub is not reachable right now.', code: 'UPSTREAM' }; }
    };
    if (url.pathname === '/v1/call' && req.method === 'POST') {
      if (!key) return json({ ok: false, error: 'Missing or malformed API key' }, 401);
      let b; try { b = await req.json(); } catch (e) { return json({ ok: false, error: 'Bad request' }, 400); }
      const out = await call(String(b.tool || 'tools/list'), b.args || {});
      return json(out, out.ok ? 200 : out.code === 'AUTH' ? 401 : out.code === 'RATE' ? 429 : 400);
    }
    if (url.pathname === '/mcp') {
      if (req.method === 'GET' || req.method === 'DELETE') return new Response('Method Not Allowed', { status: 405, headers: { allow: 'POST', ...cors() } });
      if (req.method !== 'POST') return json({ error: 'POST only' }, 405);
      let body; try { body = await req.json(); } catch (e) { return json({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } }, 400); }
      const batch = Array.isArray(body) ? body : [body];
      const out = (await Promise.all(batch.map((m) => handleRpc(m, key, call)))).filter(Boolean);
      if (!out.length) return new Response(null, { status: 202, headers: cors() });
      const unauthorized = out.some((o) => o.error && o.error.code === -32001);
      return json(Array.isArray(body) ? out : out[0], unauthorized ? 401 : 200, unauthorized ? { 'www-authenticate': 'Bearer realm="ENESMA Agent Hub"' } : {});
    }
    return json({ error: 'Not found' }, 404);
  }
};
// Grok Bot calls this server-to-server, so no browser origin is ever allowed (no CORS headers at all).
function cors() { return {}; }
function json(obj, status, extra) { return new Response(JSON.stringify(obj), { status: status || 200, headers: { 'content-type': 'application/json', 'cache-control': 'no-store', ...cors(), ...(extra || {}) } }); }

// node --test or plain node. Pure-function tests for the MCP adapter + an end-to-end pass through the real Worker fetch handler with a fake Apps Script.
import assert from 'node:assert';
import { bearer, schemaFor, toMcpTool, handleRpc, SUPPORTED } from './mcp.mjs';
import worker from './index.mjs';
const KEY = 'ehk_GKabcdefghijklmn_' + 'a'.repeat(40);
const ok = (...a) => console.log(' ✓', ...a);

assert.strictEqual(bearer({ authorization: 'Bearer ' + KEY }), KEY); assert.strictEqual(bearer(new Headers({ Authorization: 'Bearer ' + KEY })), KEY);
for (const bad of ['', 'Bearer', 'Basic ' + KEY, 'Bearer notakey', 'Bearer ehk_short', 'bearer ' + KEY.toUpperCase() + '!']) assert.strictEqual(bearer({ authorization: bad }), '', bad);
ok('bearer parsing accepts only well-formed ehk_ keys');
const s = schemaFor({ id: 'string (required)', limit: 'integer (max 50)', from: 'string YYYY-MM-DD', flag: 'boolean (default true)' });
assert.deepStrictEqual(s.required, ['id']); assert.strictEqual(s.properties.limit.type, 'integer'); assert.strictEqual(s.properties.from.format, 'date'); assert.strictEqual(s.additionalProperties, false); ok('input hints → JSON Schema');
const t = toMcpTool({ name: 'x', description: 'd', input: {}, write: false }); assert(t.annotations.readOnlyHint && !t.annotations.destructiveHint); assert(!toMcpTool({ name: 'y', description: '', input: {}, write: true }).annotations.readOnlyHint); ok('read tools are annotated read-only, none destructive');

const fake = async (tool, args) => tool === 'tools/list' ? { ok: true, data: { tools: [{ name: 'list_leads', description: 'List', input: { limit: 'integer' }, write: false }] } }
  : tool === 'list_leads' ? { ok: true, data: { result: { leads: [{ name: 'Demo' }] } } } : tool === 'boom' ? { ok: false, error: 'Not found.', code: 'NOT_FOUND' } : { ok: false, error: 'Invalid or revoked API key.', code: 'AUTH' };
let r = await handleRpc({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-03-26' } }, '', fake); assert.strictEqual(r.result.protocolVersion, '2025-03-26'); assert(r.result.capabilities.tools);
r = await handleRpc({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '1999' } }, '', fake); assert.strictEqual(r.result.protocolVersion, SUPPORTED[0]); ok('initialize negotiates the protocol version (no key needed)');
assert.strictEqual(await handleRpc({ jsonrpc: '2.0', method: 'notifications/initialized' }, '', fake), null);
r = await handleRpc({ jsonrpc: '2.0', id: 2, method: 'tools/list' }, '', fake); assert.strictEqual(r.error.code, -32001); ok('no key → unauthorized');
r = await handleRpc({ jsonrpc: '2.0', id: 3, method: 'tools/list' }, KEY, fake); assert.strictEqual(r.result.tools[0].name, 'list_leads');
r = await handleRpc({ jsonrpc: '2.0', id: 4, method: 'tools/call', params: { name: 'list_leads', arguments: {} } }, KEY, fake); assert.strictEqual(JSON.parse(r.result.content[0].text).leads[0].name, 'Demo'); assert(!r.result.isError);
r = await handleRpc({ jsonrpc: '2.0', id: 5, method: 'tools/call', params: { name: 'boom' } }, KEY, fake); assert(r.result.isError && /Not found/.test(r.result.content[0].text));
r = await handleRpc({ jsonrpc: '2.0', id: 6, method: 'tools/call', params: { name: 'zzz' } }, KEY, fake); assert.strictEqual(r.error.code, -32001); ok('tool results, tool errors (isError) and auth failures map correctly');
r = await handleRpc({ jsonrpc: '2.0', id: 7, method: 'resources/list' }, KEY, fake); assert.strictEqual(r.error.code, -32601); assert.strictEqual((await handleRpc({ foo: 1 }, KEY, fake)).error.code, -32600); ok('unknown methods and junk are rejected');

/* Worker fetch handler: the Bearer key is forwarded to Apps Script in the POST body, never logged, and the env only holds the public /exec URL. */
const seen = [];
globalThis.fetch = async (url, init) => { seen.push({ url, init }); const b = JSON.parse(init.body); const res = b.action === 'hubApi' && b.key === KEY ? (b.tool === 'tools/list' ? { ok: true, data: { tools: [{ name: 'get_profile', description: 'p', input: {}, write: false }] } } : { ok: true, data: { result: { name: 'Ana Demo' } } }) : { ok: false, code: 'AUTH', error: 'Invalid or revoked API key.' };
  return new Response(JSON.stringify(res), { status: 200, headers: { 'content-type': 'application/json' } }); };
const env = { HUB_API_URL: 'https://script.google.com/macros/s/DEMO/exec' };
const rq = (body, h, method = 'POST', path = '/mcp') => worker.fetch(new Request('https://hub-connector.example' + path, { method, headers: Object.assign({ 'content-type': 'application/json' }, h || {}), body: method === 'POST' ? JSON.stringify(body) : undefined }), env);
let res = await rq({ jsonrpc: '2.0', id: 1, method: 'tools/list' }, { Authorization: 'Bearer ' + KEY }); let j = await res.json(); assert.strictEqual(res.status, 200); assert.strictEqual(j.result.tools[0].name, 'get_profile');
assert.strictEqual(seen[0].url, env.HUB_API_URL); assert.strictEqual(JSON.parse(seen[0].init.body).key, KEY); assert(!JSON.stringify(seen[0].init.headers || {}).includes(KEY)); ok('Worker forwards the key in the POST body to the Hub (never in a URL or header)');
res = await rq({ jsonrpc: '2.0', id: 2, method: 'tools/list' }, { Authorization: 'Bearer ehk_GKabcdefghijklmn_' + 'b'.repeat(40) }); j = await res.json(); assert.strictEqual(j.error.code, -32001); ok('wrong key → JSON-RPC unauthorized');
res = await rq({ jsonrpc: '2.0', id: 3, method: 'tools/list' }, {}); j = await res.json(); assert.strictEqual(j.error.code, -32001);
res = await rq(null, {}, 'GET'); assert([405, 200].includes(res.status)); ok('GET and keyless calls do nothing');
res = await rq({ jsonrpc: '2.0', method: 'notifications/initialized' }, { Authorization: 'Bearer ' + KEY }); assert.strictEqual(res.status, 202); ok('notifications get 202');
const big = await worker.fetch(new Request('https://x.example/mcp', { method: 'POST', body: 'x'.repeat(300000), headers: { Authorization: 'Bearer ' + KEY, 'content-length': '300000' } }), env); assert.strictEqual(big.status, 413); ok('oversized bodies refused');
const cors = await worker.fetch(new Request('https://x.example/mcp', { method: 'OPTIONS', headers: { Origin: 'https://evil.example' } }), env); assert.strictEqual(cors.headers.get('access-control-allow-origin'), null); ok('no wildcard CORS for browsers');
console.log('\nmcp worker tests passed');

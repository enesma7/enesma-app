// ENESMA Hub connector: MCP (Model Context Protocol, streamable HTTP, stateless JSON) adapter.
// Pure functions only (no Cloudflare APIs) so they are unit-tested in Node. The Apps Script action "hubApi" does ALL
// authorization and scoping; this layer only translates protocol and forwards the caller's key. It stores nothing.
export const SUPPORTED = ['2025-06-18', '2025-03-26', '2024-11-05'];
export const SERVER_INFO = { name: 'enesma-agent-hub', version: '1.0.0' };

export function bearer(headers) {
  const h = (typeof headers.get === 'function' ? headers.get('authorization') : headers.authorization) || '';
  const m = /^Bearer\s+(ehk_[A-Za-z0-9_]{20,120})$/.exec(h.trim());
  return m ? m[1] : '';
}

/** "string (required)" / "integer (max 50)" / "boolean (default true)" -> JSON Schema property. */
export function schemaFor(input, write) {
  const props = {}, required = [];
  Object.keys(input || {}).forEach((k) => {
    const d = String(input[k]), t = /^(integer|boolean|string)/.exec(d);
    const p = { type: t ? t[1] : 'string' };
    const fmt = /YYYY-MM-DD/.test(d) ? 'date' : '';
    if (fmt) p.format = fmt;
    p.description = d;
    props[k] = p;
    if (/\(required\)/.test(d)) required.push(k);
  });
  const s = { type: 'object', properties: props, additionalProperties: false };
  if (required.length) s.required = required;
  return s;
}
export function toMcpTool(t) {
  return { name: t.name, description: t.description, inputSchema: schemaFor(t.input, t.write),
    annotations: { readOnlyHint: !t.write, destructiveHint: false, idempotentHint: !t.write, openWorldHint: false } };
}
const rpcOk = (id, result) => ({ jsonrpc: '2.0', id, result });
const rpcErr = (id, code, message) => ({ jsonrpc: '2.0', id: id === undefined ? null : id, error: { code, message } });

/**
 * handleRpc(msg, key, call) -> response object, or null for notifications.
 * call(tool, args) -> Promise<{ok, data|error, code}> (the Apps Script envelope).
 */
export async function handleRpc(msg, key, call) {
  if (!msg || msg.jsonrpc !== '2.0' || typeof msg.method !== 'string') return rpcErr(msg && msg.id, -32600, 'Invalid request');
  const id = msg.id, isNote = id === undefined || id === null;
  switch (msg.method) {
    case 'initialize': {
      const want = msg.params && msg.params.protocolVersion;
      return rpcOk(id, { protocolVersion: SUPPORTED.indexOf(want) >= 0 ? want : SUPPORTED[0], capabilities: { tools: { listChanged: false } }, serverInfo: SERVER_INFO,
        instructions: 'ENESMA Agent Hub. Your own transactions, leads, calendar and profile. Reads plus safe updates; nothing is deleted or sent.' });
    }
    case 'notifications/initialized': case 'notifications/cancelled': return null;
    case 'ping': return rpcOk(id, {});
    case 'tools/list': {
      if (!key) return rpcErr(id, -32001, 'Missing or malformed API key');
      const r = await call('tools/list', {});
      if (!r.ok) return rpcErr(id, -32001, r.error || 'Unauthorized');
      return rpcOk(id, { tools: r.data.tools.map(toMcpTool) });
    }
    case 'tools/call': {
      if (!key) return rpcErr(id, -32001, 'Missing or malformed API key');
      const p = msg.params || {};
      if (typeof p.name !== 'string') return rpcErr(id, -32602, 'Missing tool name');
      const r = await call(p.name, p.arguments && typeof p.arguments === 'object' ? p.arguments : {});
      if (!r.ok && r.code === 'AUTH') return rpcErr(id, -32001, r.error);
      if (!r.ok) return rpcOk(id, { isError: true, content: [{ type: 'text', text: r.error || 'The request failed.' }] });
      return rpcOk(id, { content: [{ type: 'text', text: JSON.stringify(r.data.result) }], structuredContent: typeof r.data.result === 'object' && r.data.result && !Array.isArray(r.data.result) ? r.data.result : undefined });
    }
    default:
      return isNote ? null : rpcErr(id, -32601, 'Method not found');
  }
}

import { connect } from 'cloudflare:sockets';
import { canon, smtpPlan, smtpData, allowedPort } from './protocol.mjs';

export default {
  async fetch(req, env) {
    if (req.method !== 'POST') return json({ ok: false, error: 'POST only' }, 405);
    let body;
    try { body = await req.json(); } catch (e) { return json({ ok: false, error: 'Bad request' }, 400); }
    if (!env.RELAY_KEY || !body || !body.sig || !body.ts) return json({ ok: false, error: 'Rejected' }, 401);
    if (Math.abs(Date.now() - Number(body.ts)) > 5 * 60 * 1000) return json({ ok: false, error: 'Rejected' }, 401);
    const expected = await hmacB64(env.RELAY_KEY, canon(body));
    if (!timingSame(expected, String(body.sig))) return json({ ok: false, error: 'Rejected' }, 401);
    const plan = smtpPlan(body);
    if (!plan.host || !allowedPort(plan.port) || (plan.port === 465 && plan.secure !== 'tls') || (plan.port === 587 && plan.secure !== 'starttls')) {
      return json({ ok: false, error: 'Use port 465 or 587.' }, 400);
    }
    const to = String(body.to || '').trim();
    const from = String(body.from || body.username || '').trim();
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(to) || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(from)) return json({ ok: false, error: 'Check the email address.' }, 400);
    try {
      const id = await sendSmtp(plan, body.password, from, to, smtpData(body));
      return json({ ok: true, id: id });
    } catch (e) {
      const msg = String(e && e.message || 'Mailbox refused the message').slice(0, 240);
      return json({ ok: false, error: msg.replace(String(body.password || ''), '') }, 502);
    }
  }
};

function json(obj, status) {
  return new Response(JSON.stringify(obj), { status: status || 200, headers: { 'content-type': 'application/json' } });
}
function timingSame(a, b) {
  if (a.length !== b.length) return false;
  let n = 0;
  for (let i = 0; i < a.length; i++) n |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return n === 0;
}
async function hmacB64(key, msg) {
  const cryptoKey = await crypto.subtle.importKey('raw', new TextEncoder().encode(key), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const raw = new Uint8Array(await crypto.subtle.sign('HMAC', cryptoKey, new TextEncoder().encode(msg)));
  let s = '';
  for (let i = 0; i < raw.length; i++) s += String.fromCharCode(raw[i]);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
async function readReply(reader, decoder, state) {
  while (state.buf.indexOf('\n') < 0) {
    const step = await reader.read();
    if (step.done) throw new Error('Mailbox closed the connection.');
    state.buf += decoder.decode(step.value, { stream: true });
  }
  const i = state.buf.indexOf('\n');
  const line = state.buf.slice(0, i).replace(/\r$/, '');
  state.buf = state.buf.slice(i + 1);
  return line;
}
async function expect(reader, decoder, state, codes) {
  let line = '';
  do {
    line = await readReply(reader, decoder, state);
  } while (line.length >= 4 && line.charAt(3) === '-');
  const code = line.slice(0, 3);
  if (codes.indexOf(code) < 0) throw new Error(line.slice(0, 180) || 'Mailbox refused the message.');
  return line;
}
async function sendSmtp(plan, password, from, to, data) {
  const socket = connect({ hostname: plan.host, port: plan.port }, { secureTransport: plan.secure === 'starttls' ? 'starttls' : 'on' });
  await socket.opened;
  let current = socket;
  let reader = current.readable.getReader();
  let writer = current.writable.getWriter();
  const decoder = new TextDecoder();
  const state = { buf: '' };
  const enc = new TextEncoder();
  async function say(line) { await writer.write(enc.encode(line + '\r\n')); }
  await expect(reader, decoder, state, ['220']);
  await say('EHLO enesma-realty');
  await expect(reader, decoder, state, ['250']);
  if (plan.secure === 'starttls') {
    await say('STARTTLS');
    await expect(reader, decoder, state, ['220']);
    current = current.startTls();
    reader.releaseLock();
    writer.releaseLock();
    reader = current.readable.getReader();
    writer = current.writable.getWriter();
    state.buf = '';
    await say('EHLO enesma-realty');
    await expect(reader, decoder, state, ['250']);
  }
  await say('AUTH PLAIN ' + plan.auth);
  await expect(reader, decoder, state, ['235']);
  await say('MAIL FROM:<' + from + '>');
  await expect(reader, decoder, state, ['250']);
  await say('RCPT TO:<' + to + '>');
  await expect(reader, decoder, state, ['250', '251']);
  await say('DATA');
  await expect(reader, decoder, state, ['354']);
  await writer.write(enc.encode(data + '\r\n'));
  const queued = await expect(reader, decoder, state, ['250']);
  await say('QUIT');
  try { writer.releaseLock(); reader.releaseLock(); socket.close(); } catch (e) {}
  return (queued.split(/\s+/)[2] || 'sent').slice(0, 80);
}

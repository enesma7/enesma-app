/**
 * ENESMA Realty · Unified Email Connector for E-Sign.
 *
 * ADD as a NEW script file named "EmailConnector" in the Transaction Center Apps Script project,
 * AFTER Connections (and GrokBotConnector / CalendarSync if those files are already installed) and BEFORE Perf.
 *
 * E-Sign keeps existing Google OAuth sessions. When Google is not connected, E-Sign asks this file
 * (HMAC with CDA_HOOK_SECRET) whether the agent's Email Connector mailbox is on, and can send through
 * the same ENESMA relay used by CRM (Gmail, Yahoo, iCloud, Outlook / Hotmail / MSN).
 *
 * Actions (public, HMAC only; a Hub login token is not accepted here):
 *   connEmailHook   { op: 'status'|'send', userId, ts, sig, ... }
 */
(function () {
  var basePing = ACTIONS.ping;
  if (typeof basePing === 'function') {
    ACTIONS.ping = function (ctx) {
      var r = basePing(ctx);
      r.features = (r.features || []).concat(['email_connector']);
      return r;
    };
  }
})();

if (typeof PUBLIC_ACTIONS !== 'undefined') PUBLIC_ACTIONS.connEmailHook = true;
if (typeof READ_ACTIONS !== 'undefined') READ_ACTIONS.connEmailHook = true;

function connEmailProviders_() {
  var p = typeof msgProviders_ === 'function' ? msgProviders_() : {};
  p.hotmail = p.hotmail || { label: 'Hotmail', host: 'smtp-mail.outlook.com', port: 587, secure: 'starttls' };
  p.msn = p.msn || { label: 'MSN', host: 'smtp-mail.outlook.com', port: 587, secure: 'starttls' };
  return p;
}

function connEmailSig_(userId, op, ts) {
  var sec = props_().getProperty('CDA_HOOK_SECRET') || '';
  if (!sec) return '';
  return Utilities.base64EncodeWebSafe(Utilities.computeHmacSha256Signature(String(userId) + '|' + String(op) + '|' + String(ts), sec, Utilities.Charset.UTF_8)).replace(/=+$/, '');
}

function connEmailEq_(a, b) {
  a = String(a || ''); b = String(b || '');
  if (a.length !== b.length) return false;
  var x = 0, i;
  for (i = 0; i < a.length; i++) x |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return x === 0;
}

function connEmailVerify_(b) {
  b = b || {};
  var ts = Number(b.ts || 0), op = String(b.op || ''), userId = String(b.userId || '');
  var want = connEmailSig_(userId, op, b.ts);
  if (!want || !connEmailEq_(want, String(b.sig || '')) || !ts || Math.abs(Date.now() - ts) > 10 * 60 * 1000) fail_('Forbidden', 'FORBIDDEN');
  if (!/^[A-Za-z0-9_-]{1,80}$/.test(userId)) fail_('Forbidden', 'FORBIDDEN');
  return userId;
}

function connEmailMailbox_(userId) {
  if (typeof msgConn_ !== 'function') return { connected: false, email: '', provider: '', source: '' };
  var c = msgConn_(userId, 'email');
  var on = !!(c && typeof msgOn_ === 'function' && msgOn_(c.enabled) && c.sender);
  var provider = on && c.config ? String(c.config.provider || '') : '';
  return { connected: on, email: on ? String(c.sender || '') : '', provider: provider, source: on ? 'mailbox' : '', fromName: on && c.config ? String(c.config.fromName || '') : '' };
}

function connEmailStatus_(userId) {
  var m = connEmailMailbox_(userId);
  return { connected: !!m.connected, email: m.email, provider: m.provider, source: m.source, providers: connEmailProviders_() };
}

function connEmailSend_(userId, mail) {
  if (typeof msgConn_ !== 'function' || typeof msgRelaySend_ !== 'function' || typeof msgSecret_ !== 'function') fail_('Email Connector is not installed on this server yet.', 'SETUP');
  var c = msgConn_(userId, 'email');
  if (!c || !msgOn_(c.enabled) || !c.sender) fail_('Connect Your Email in Agent Hub, then Connections.', 'GMAIL');
  var to = String(mail.to || '').trim();
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(to)) fail_('Check the email address.');
  var payload = {
    to: to,
    from: c.sender,
    fromName: mail.fromName || (c.config && c.config.fromName) || '',
    subject: String(mail.subject || ''),
    text: String(mail.text || ''),
    html: String(mail.html || '')
  };
  if (mail.attachments && mail.attachments.length) payload.attachments = mail.attachments;
  return msgRelaySend_(c, msgSecret_(c), payload);
}

ACTIONS.connEmailHook = function (ctx) {
  var b = ctx.body || {}, userId = connEmailVerify_(b), op = String(b.op || '');
  if (op === 'status') return connEmailStatus_(userId);
  if (op === 'send') return connEmailSend_(userId, b);
  fail_('Unknown action.');
};

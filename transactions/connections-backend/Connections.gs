/**
 * ENESMA Realty · Agent Hub "Connections" backend, phase 1 (Transaction Center add-on).
 *
 * ADD this file to the existing Transaction Center Apps Script project as a NEW script file named "Connections",
 * AFTER Onboarding and BEFORE Perf (Perf stays last). Nothing in Code.gs, Messaging.gs or Onboarding.gs is edited:
 * like Onboarding.gs it only extends ACTIONS / TABLES / READ_ACTIONS and wraps three existing actions.
 *
 * What it owns (one place per agent for every connection the Hub tools use):
 *   AgentConn sheet   one row per (agent, key): 'grok' (setup status).
 *                     Phase 2 (GrokBotConnector.gs) adds 'grokkey' and 'webhook' rows to the same sheet.
 *   connList          one read for the Hub tab: CRM mailbox, calendar feed, the agent's own Twilio account, Grok Bot setup.
 *                     Google email/calendar is the E-Sign project's OAuth (see esign/connections-backend/GoogleConnect.gs).
 *   Twilio            Each agent links their OWN Twilio account (Account SID, Auth Token, a number from that account). The token is sealed with
 *                     CONN_ENC_KEY (Script Properties, generated on first use, never logged or returned) on the agent's own MsgConnectors row.
 *                     No brokerage Twilio account and no fallback to one.
 *   No message copies ENESMA keeps no copy of email, text or calendar content: message bodies/subjects are not stored in MsgLogs, MsgRecipients
 *                     (after sending), MsgCampaigns (after completion) or CRM activity notes. See the "no message copies" section.
 *   Offboarding       obOffboard / obCancel are wrapped: after the original runs, every connection of that agent is revoked and cleared.
 */
var CONN = {
  VERSION: '1.0.0',
  FEATURE: 'connections',
  HUB_URL: 'https://agent.enesmarealty.com/',
  HUB_CONNECTIONS_URL: 'https://agent.enesmarealty.com/?open=connections'
};

TABLES.AgentConn = ['id', 'userId', 'key', 'status', 'data', 'secret', 'lastUsedAt', 'createdAt', 'updatedAt'];
if (typeof NEW_TABLES_170_ !== 'undefined') NEW_TABLES_170_.AgentConn = true;   // sheet_ creates the tab on first use
if (typeof JSON_COLS !== 'undefined') JSON_COLS.data = true;

READ_ACTIONS.connList = true;

(function () {
  var basePing = ACTIONS.ping;
  ACTIONS.ping = function (ctx) { var r = basePing(ctx); r.features = (r.features || []).concat([CONN.FEATURE]); return r; };
})();

/* ------------------------------ helpers ------------------------------ */
function connNow_() { return new Date().toISOString(); }
function connRow_(userId, key) {
  var rows = all_('AgentConn'), i;
  for (i = 0; i < rows.length; i++) if (rows[i].userId === userId && rows[i].key === key) return rows[i];
  return null;
}
function connData_(row) { return (row && row.data && typeof row.data === 'object') ? row.data : {}; }
function connUpsert_(userId, key, patch) {
  var row = connRow_(userId, key), now = connNow_();
  if (!row) return insert_('AgentConn', Object.assign({ id: newId_('CN'), userId: userId, key: key, status: '', data: {}, secret: '', lastUsedAt: '', createdAt: now, updatedAt: now }, patch));
  return update_('AgentConn', row, Object.assign({}, patch, { updatedAt: now }));
}
function connIsAgent_(u) { return !!u && u.active === '1' && (typeof hasRole_ === 'function' ? (hasRole_(u, 'agent') || u.role === 'admin') : true); }

/* ------------------------------ status read (one call for the whole tab) ------------------------------ */
function connMailboxPub_(userId) {
  if (typeof msgConn_ !== 'function') return { available: false, connected: false };
  var c = msgConn_(userId, 'email');
  var on = !!(c && msgOn_(c.enabled));
  return { available: true, connected: on, account: on ? (c.sender || '') : '', label: on ? (c.label || '') : '', status: c ? (c.status || '') : '', verifiedAt: c ? (c.verifiedAt || '') : '',
    provider: c && c.config ? (c.config.provider || '') : '', providers: typeof msgProviders_ === 'function' ? msgProviders_() : {} };
}
function connFeedPub_(userId) {
  var f = all_('CRM_Feeds').filter(function (x) { return x.userId === userId && x.tokenHash && !x.revokedAt; })[0];
  return { connected: !!f, since: f ? f.createdAt : '' };
}
function connGrokPub_(userId) {
  var d = connData_(connRow_(userId, 'grok'));
  return { setUp: !!d.setUp, setUpAt: d.setUpAt || '' };
}
function connSetupScriptUrl_() { return (typeof OB !== 'undefined' && OB.BOT_SETUP_DOC_URL) || ''; }
function connBoot_(ctx) {
  var u = ctx.user, out = { mailbox: connMailboxPub_(u.id), calendarFeed: connFeedPub_(u.id), twilio: connTwilioPub_(u.id), grok: connGrokPub_(u.id),
    setupScriptUrl: connSetupScriptUrl_(), version: CONN.VERSION, isAdmin: ctx.role === 'admin' };
  if (typeof connGrokBoot_ === 'function') out.grokConnector = connGrokBoot_(ctx);   // phase 2 adds key + webhook state
  return out;
}
ACTIONS.connList = function (ctx) { return connBoot_(ctx); };

/* ------------------------------ CRM mailbox (existing msgSaveConnector, driven from the Hub) ------------------------------ */
function connMsgCall_(ctx, fn, body) {
  if (typeof MSG_ACTIONS === 'undefined' || typeof MSG_ACTIONS[fn] !== 'function') fail_('CRM messaging is not installed on this server yet.', 'SETUP');
  return MSG_ACTIONS[fn]({ user: ctx.user, role: ctx.role, cache: ctx.cache, body: body, session: ctx.session });
}
ACTIONS.connMailboxSave = function (ctx) {
  var b = ctx.body, p = typeof msgProviders_ === 'function' ? msgProviders_() : {}, pr = p[b.provider] || p.gmail || { host: '', port: 465, secure: 'tls' };
  var r = connMsgCall_(ctx, 'msgSaveConnector', { channel: 'email', enabled: true, sender: b.sender, secret: b.secret, label: b.label || '',
    config: { provider: p[b.provider] ? b.provider : 'gmail', host: b.provider === 'other' ? String(b.host || '') : pr.host, port: pr.port, secure: pr.secure, fromName: String(b.fromName || '').slice(0, 80), dailyCap: 100, gapSec: 8 } });
  audit_('conn_mailbox_saved', '', '', { sender: String(b.sender || '').slice(0, 120) });
  return { mailbox: connMailboxPub_(ctx.user.id), connector: r.connector };
};
ACTIONS.connMailboxTest = function (ctx) { var r = connMsgCall_(ctx, 'msgTestConnector', { channel: 'email', to: ctx.body.to }); return { mailbox: connMailboxPub_(ctx.user.id), to: r.to }; };
ACTIONS.connMailboxDisconnect = function (ctx) {
  var c = msgConn_(ctx.user.id, 'email');
  if (c) connMsgCall_(ctx, 'msgDeleteConnector', { id: c.id });
  audit_('conn_mailbox_disconnected', '', '', {});
  return { mailbox: connMailboxPub_(ctx.user.id) };
};

/* ------------------------------ CRM calendar feed (existing crmFeed, driven from the Hub) ------------------------------ */
ACTIONS.connFeedSet = function (ctx) {
  if (typeof CRM_ACTIONS === 'undefined') fail_('The CRM is not installed on this server yet.', 'SETUP');
  var on = !!ctx.body.on, r = CRM_ACTIONS.crmFeed({ user: ctx.user, role: ctx.role, cache: ctx.cache, body: { op: on ? 'create' : 'revoke' } });
  return { calendarFeed: connFeedPub_(ctx.user.id), token: on ? r.token : '' };   // the token is shown once, as part of the feed link
};

/* ------------------------------ Twilio: each agent links their OWN Twilio account ------------------------------
   Account SID + Auth Token + one of the numbers on that account. The Auth Token is sealed with CONN_ENC_KEY (Script Properties, generated on
   first use, never logged or returned) and stored on the agent's own MsgConnectors row, so CRM texting sends from the agent's own account.
   There is no brokerage Twilio account and no fallback to one. */
function connE164_(v) {
  var d = String(v || '').replace(/\D/g, '');
  if (d.length === 11 && d.charAt(0) === '1') d = d.slice(1);
  return d.length === 10 ? '+1' + d : '';
}
function connKey_() {
  var p = props_(), k = p.getProperty('CONN_ENC_KEY');
  if (!k) { k = bytesToB64_(randomBytes_()) + bytesToB64_(randomBytes_()); p.setProperty('CONN_ENC_KEY', k); }
  return k;
}
function connMac_(msg) { return Utilities.computeHmacSha256Signature(String(msg), connKey_(), Utilities.Charset.UTF_8); }
/** Sealed form: "c1~nonce.cipher.mac" (HMAC-SHA256 keystream + MAC; same scheme as msgSeal_, own key). */
function connSeal_(plain) {
  var nonce = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, Utilities.getUuid(), Utilities.Charset.UTF_8).slice(0, 16), nb = bytesToB64_(nonce);
  var data = Utilities.newBlob(String(plain)).getBytes(), out = [], off = 0, ctr = 0, blk, i;
  while (off < data.length) { blk = connMac_(nb + ':' + ctr); for (i = 0; i < blk.length && off < data.length; i++, off++) out.push((data[off] ^ blk[i]) & 255); ctr++; }
  var cb = bytesToB64_(out);
  return 'c1~' + nb + '.' + cb + '.' + bytesToB64_(connMac_(nb + '.' + cb));
}
function connOpen_(token) {
  var t = String(token || ''); if (t.indexOf('c1~') !== 0) return '';
  var p = t.slice(3).split('.');
  if (p.length !== 3 || bytesToB64_(connMac_(p[0] + '.' + p[1])) !== p[2]) return '';
  var data = Utilities.base64DecodeWebSafe(p[1]), out = [], off = 0, ctr = 0, blk, i;
  while (off < data.length) { blk = connMac_(p[0] + ':' + ctr); for (i = 0; i < blk.length && off < data.length; i++, off++) out.push((data[off] ^ blk[i]) & 255); ctr++; }
  return Utilities.newBlob(out).getDataAsString();
}
/* Messaging.gs opens connector secrets through msgSecret_; tokens sealed here carry the "c1~" prefix. */
(function () {
  if (typeof msgSecret_ !== 'function') return;
  var base = msgSecret_;
  msgSecret_ = function (c) { return c && c.secret && String(c.secret).indexOf('c1~') === 0 ? connOpen_(c.secret) : base(c); };
})();
function connTwilioGet_(path, sid, token) {
  var res = UrlFetchApp.fetch('https://api.twilio.com/2010-04-01/Accounts/' + encodeURIComponent(sid) + path, { method: 'get', muteHttpExceptions: true, headers: { Authorization: 'Basic ' + Utilities.base64Encode(sid + ':' + token) } });
  var json = {}; try { json = JSON.parse(res.getContentText() || '{}'); } catch (e) { }
  return { code: res.getResponseCode(), json: json };
}
/** Validate the agent's credentials against their own Twilio account; returns the SMS-capable numbers on it. */
function connTwilioNumbers_(sid, token) {
  var acct = connTwilioGet_('.json', sid, token);
  if (acct.code === 401 || acct.code === 403 || acct.code === 404) fail_('Twilio rejected that Account SID or Auth Token.', 'AUTH_TWILIO');
  if (acct.code >= 300) fail_('Twilio could not be reached. Try again.', 'UPSTREAM');
  if (acct.json.status && acct.json.status !== 'active') fail_('That Twilio account is ' + acct.json.status + '.');
  var list = connTwilioGet_('/IncomingPhoneNumbers.json?PageSize=100', sid, token);
  if (list.code >= 300) fail_('Twilio could not list the numbers on that account.', 'UPSTREAM');
  return (list.json.incoming_phone_numbers || []).filter(function (n) { return !n.capabilities || n.capabilities.sms !== false; })
    .map(function (n) { return { number: n.phone_number, label: n.friendly_name || n.phone_number }; });
}
function connTwilioPub_(userId) {
  var c = typeof msgConn_ === 'function' ? msgConn_(userId, 'twilio') : null, on = !!(c && msgOn_(c.enabled) && c.sender && c.secret);
  var sid = on && c.config ? String(c.config.accountSid || '') : '';
  return { connected: on, number: on ? String(c.sender).replace(/^'/, '') : '', accountSid: sid ? sid.slice(0, 2) + '••••••••' + sid.slice(-4) : '', token: on ? '••••••••' : '' };
}
function connTwilioClear_(userId) {
  var c = typeof msgConn_ === 'function' ? msgConn_(userId, 'twilio') : null;
  if (c) update_('MsgConnectors', c, { deleted: '1', enabled: '', secret: '', sender: '', config: {}, updatedAt: connNow_() });
  var row = connRow_(userId, 'twilio');
  if (row) update_('AgentConn', row, { status: 'none', secret: '', data: {}, updatedAt: connNow_() });
}
ACTIONS.connTwilioConnect = function (ctx) {
  if (typeof msgReady_ === 'function') msgReady_();
  if (typeof msgPhase_ === 'function') msgPhase_('twilio');
  var b = ctx.body, u = ctx.user, sid = String(b.accountSid || '').trim(), token = String(b.authToken || '').trim(), num = connE164_(b.number);
  var cur = msgConn_(u.id, 'twilio');
  if (!sid && cur && cur.config) sid = String(cur.config.accountSid || '');   // already connected: keep the stored account, e.g. to change the number
  if (!/^AC[0-9a-fA-F]{32}$/.test(sid)) fail_('Enter your Twilio Account SID (it starts with AC).');
  if (!token && cur && cur.config && cur.config.accountSid === sid && cur.secret) token = msgSecret_(cur);   // same account: keep the stored token
  if (!token) fail_('Enter your Twilio Auth Token.');
  var numbers = connTwilioNumbers_(sid, token);
  if (!num && numbers.length === 1) num = numbers[0].number;
  if (!num) { if (!numbers.length) fail_('There are no SMS-capable numbers on that Twilio account.'); return { twilio: connTwilioPub_(u.id), numbers: numbers, needNumber: true }; }
  if (!numbers.some(function (n) { return n.number === num; })) fail_('That number is not on this Twilio account.');
  var row = { enabled: '1', label: 'My Twilio', sender: num, secret: connSeal_(token), config: { accountSid: sid, gapSec: 2, a2p: true, own: true }, status: 'own_account', deleted: '', updatedAt: connNow_() };
  if (cur) update_('MsgConnectors', cur, row); else insert_('MsgConnectors', Object.assign({ id: newId_('MX'), userId: u.id, channel: 'twilio', createdAt: connNow_() }, row));
  audit_('conn_twilio_connected', '', '', {});
  return { twilio: connTwilioPub_(u.id), numbers: numbers };
};
ACTIONS.connTwilioDisconnect = function (ctx) {
  connTwilioClear_(ctx.user.id);
  audit_('conn_twilio_disconnected', '', '', {});
  return { twilio: connTwilioPub_(ctx.user.id) };
};
/** Send test text: goes to the signed-in agent's own phone (Users.phone) only, from their own Twilio number. */
ACTIONS.connTwilioTest = function (ctx) {
  var c = msgConn_(ctx.user.id, 'twilio');
  if (!c || !msgOn_(c.enabled) || !c.secret) fail_('Connect Twilio first.');
  var to = connE164_(ctx.user.phone);
  if (!to) fail_('Add your mobile number to My Profile first.');
  msgTwilioSend_(c, msgSecret_(c), to, 'ENESMA test text');
  return { sent: true, to: '••••' + to.slice(-4) };
};

/* Twilio is linked in the Hub only: the CRM's own save / delete of a Twilio connector is closed for everyone. */
(function () {
  if (typeof MSG_ACTIONS === 'undefined') return;
  var save = MSG_ACTIONS.msgSaveConnector, del = MSG_ACTIONS.msgDeleteConnector;
  if (save) MSG_ACTIONS.msgSaveConnector = function (ctx) {
    if (ctx.body && ctx.body.channel === 'twilio') fail_('Managed in Agent Hub, then Connections.', 'FORBIDDEN');
    return save(ctx);
  };
  if (del) MSG_ACTIONS.msgDeleteConnector = function (ctx) {
    var c = get_('MsgConnectors', String(ctx.body && ctx.body.id || ''));
    if (c && c.channel === 'twilio') fail_('Managed in Agent Hub, then Connections.', 'FORBIDDEN');
    return del(ctx);
  };
})();

/* ------------------------------ Grok Bot (setup status; the script link reuses the onboarding share logic) ------------------------------ */
ACTIONS.connGrokSetUp = function (ctx) {
  var on = !!ctx.body.setUp;
  connUpsert_(ctx.user.id, 'grok', { status: on ? 'set_up' : '', data: { setUp: on, setUpAt: on ? connNow_() : '' } });
  audit_('conn_grok_setup', '', '', { setUp: on });
  return { grok: connGrokPub_(ctx.user.id) };
};
/** Returns the shared setup-script link. Ensures the signed-in agent has Viewer access (no Google notification; General access is never changed). */
ACTIONS.connGrokSetupLink = function (ctx) {
  var u = ctx.user, shared = null;
  if (connIsAgent_(u) && u.email && typeof obDrivePermissionCreate_ === 'function' && typeof OB !== 'undefined') {
    try { var r = obDrivePermissionCreate_(OB.BOT_SETUP_DOC_ID, String(u.email).toLowerCase()); shared = !!r.ok; if (!r.ok) audit_('conn_bot_setup_share_failed', '', '', { code: r.code || '' }); } catch (e) { shared = false; }
  }
  return { url: connSetupScriptUrl_(), shared: shared };
};

/* ------------------------------ revoke everything (offboarding / cancel) ------------------------------ */
function connRevokeAll_(userId) {
  var done = [];
  if (!userId) return done;
  // CRM mailbox (sealed app password) and Twilio row
  try { var mb = typeof msgConn_ === 'function' ? msgConn_(userId, 'email') : null; if (mb) { update_('MsgConnectors', mb, { deleted: '1', enabled: '', secret: '' }); done.push('CRM mailbox'); } } catch (e1) { }
  try { var tw = typeof msgConn_ === 'function' ? msgConn_(userId, 'twilio') : null; if (tw) { connTwilioClear_(userId); done.push('Twilio credentials'); } } catch (e2) { }
  // Calendar feed
  all_('CRM_Feeds').forEach(function (f) { if (f.userId === userId && f.tokenHash && !f.revokedAt) { update_('CRM_Feeds', f, { tokenHash: '', revokedAt: connNow_() }); if (done.indexOf('Calendar feed') < 0) done.push('Calendar feed'); } });
  // Hub rows: twilio, grok setup status, API key, webhook (phase 2 clears secrets through the same loop)
  all_('AgentConn').forEach(function (r) {
    if (r.userId !== userId) return;
    var had = !!(r.secret || (r.status && r.status !== 'revoked' && r.status !== 'none'));
    update_('AgentConn', r, { status: r.key === 'grokkey' || r.key === 'webhook' ? 'revoked' : 'none', secret: '', data: r.key === 'grokkey' ? { prefix: connData_(r).prefix || '', revokedAt: connNow_() } : { status: 'none' }, updatedAt: connNow_() });
    var label = r.key === 'grokkey' ? 'Grok Bot API key' : r.key === 'webhook' ? 'Grok Bot webhook' : r.key === 'grok' ? 'Grok Bot setup status' : 'Twilio credentials';
    if (had && done.indexOf(label) < 0) done.push(label);
  });
  audit_('conn_revoked_all', '', '', { target: userId, items: done.join(',') });
  return done;
}
(function () {
  var off = ACTIONS.obOffboard, cancel = ACTIONS.obCancel;
  if (off) ACTIONS.obOffboard = function (ctx) {
    var r = off(ctx), f = r && r.file ? obFile_(ctx.body.id) : null, test = f && f.isTest === '1';
    if (f && test) r.log.push({ step: 'connections', dryRun: true, text: 'Would revoke and clear every Hub connection (Google, CRM mailbox, Twilio credentials, calendar feed, Grok Bot key and webhook).' });
    else if (f) { var items = connRevokeAll_(f.userId); r.log.push({ step: 'connections', text: items.length ? 'Revoked Hub connections: ' + items.join(', ') + '. E-Sign revokes the Google token in its own step.' : 'No Hub connections to revoke.' }); }
    return r;
  };
  if (cancel) ACTIONS.obCancel = function (ctx) {
    var r = cancel(ctx), f = obFile_(ctx.body.id);
    if (f && f.userId && f.isTest !== '1') connRevokeAll_(f.userId);
    return r;
  };
})();

/* ------------------------------ No message copies ------------------------------
   ENESMA keeps no copy of email, text or calendar content: it lives in the agent's own accounts (Gmail, Twilio, calendar app).
   Only metadata is kept (who, when, channel, status). Transaction Center data, compliance documents and e-sign envelopes are not touched. */
var CONN_RECIP_DONE_ = { sent: 1, failed: 1, skipped: 1, canceled: 1, user_confirmed_sent: 1 };
var CONN_CAMP_DONE_ = { completed: 1, canceled: 1 };
(function () {
  if (typeof msgLogRow_ === 'function') {
    var baseLog = msgLogRow_;
    msgLogRow_ = function (row) { return baseLog(Object.assign({}, row, { subject: '', body: '' })); };
  }
  if (typeof msgActivity_ === 'function') {
    msgActivity_ = function (ctx, client, channel, status) {
      if (status !== 'user_confirmed_sent' && status !== 'sent') return;
      var line = channel === 'sms' && status === 'user_confirmed_sent' ? 'Phone Text' : (channel === 'email' ? 'Email sent' : 'Text sent');
      if (typeof crmAddNoteRow_ === 'function') crmAddNoteRow_(ctx, client, line);
      audit_('msg_sent', '', '', { clientId: client.id, channel: channel, status: status });
    };
  }
  var baseUpdate = update_;
  update_ = function (name, o, patch) {
    if (patch && name === 'MsgRecipients' && CONN_RECIP_DONE_[patch.status]) patch = Object.assign({}, patch, { subject: '', body: '' });
    else if (patch && name === 'MsgCampaigns' && CONN_CAMP_DONE_[patch.status]) patch = Object.assign({}, patch, { subject: '', body: '', fallbacks: {} });
    return baseUpdate.call(this, name, o, patch);
  };
})();
/** One-time clean-up of copies stored before this change. Run from the Apps Script editor (or the admin action). Returns counts. */
function connPurgeMessageCopies() {
  CTX = CTX || { body: {}, user: null, cache: {} };
  var n = { logs: 0, recipients: 0, campaigns: 0, notes: 0 };
  all_('MsgLogs').forEach(function (l) { if (l.subject || l.body) { update_('MsgLogs', l, { subject: '', body: '' }); n.logs++; } });
  all_('MsgRecipients').forEach(function (r) { if (CONN_RECIP_DONE_[r.status] && (r.subject || r.body)) { update_('MsgRecipients', r, { subject: '', body: '' }); n.recipients++; } });
  all_('MsgCampaigns').forEach(function (c) { if (CONN_CAMP_DONE_[c.status] && (c.subject || c.body)) { update_('MsgCampaigns', c, { subject: '', body: '', fallbacks: {} }); n.campaigns++; } });
  all_('CRM_Notes').forEach(function (x) {
    var m = /^(Phone Text|Text sent|Email sent)(?::[^\n]*)?\n[\s\S]*$/.exec(String(x.text || x.body || x.note || ''));
    if (m) { var f = x.text !== undefined ? 'text' : x.body !== undefined ? 'body' : 'note', patch = {}; patch[f] = m[1]; update_('CRM_Notes', x, patch); n.notes++; }
  });
  audit_('conn_purge_message_copies', '', '', n);
  return n;
}
ADMIN_ACTIONS.connPurgeMessageCopies = true;
ACTIONS.connPurgeMessageCopies = function () { return connPurgeMessageCopies(); };

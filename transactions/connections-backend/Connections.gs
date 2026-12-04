/**
 * ENESMA Realty · Agent Hub "Connections" backend, phase 1 (Transaction Center add-on).
 *
 * ADD this file to the existing Transaction Center Apps Script project as a NEW script file named "Connections",
 * AFTER Onboarding and BEFORE Perf (Perf stays last). Nothing in Code.gs, Messaging.gs or Onboarding.gs is edited:
 * like Onboarding.gs it only extends ACTIONS / TABLES / READ_ACTIONS and wraps three existing actions.
 *
 * What it owns (one place per agent for every connection the Hub tools use):
 *   AgentConn sheet   one row per (agent, key): 'twilio' (brokerage number), 'grok' (setup status).
 *                     Phase 2 (GrokBotConnector.gs) adds 'grokkey' and 'webhook' rows to the same sheet.
 *   connList          one read for the Hub tab: CRM mailbox, calendar feed, brokerage Twilio number, Grok Bot setup.
 *                     Google email/calendar is the E-Sign project's OAuth (see esign/connections-backend/GoogleConnect.gs).
 *   Twilio            ONE brokerage Twilio account (Script Properties TWILIO_ACCOUNT_SID / TWILIO_AUTH_TOKEN) with a number
 *                     per agent. The agent asks (connTwilioRequest); the broker assigns (connTwilioAssign); assigning writes the
 *                     agent's MsgConnectors twilio row, so the CRM messaging module sends from that number with no agent setup.
 *                     The auth token never leaves Script Properties except sealed inside that row (msgSeal_), and is never sent to a browser.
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

READ_ACTIONS.connList = true; READ_ACTIONS.connAdminList = true;
['connAdminList', 'connTwilioAssign', 'connTwilioRelease'].forEach(function (a) { ADMIN_ACTIONS[a] = true; });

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
function connTwilioPub_(userId) {
  var row = connRow_(userId, 'twilio'), d = connData_(row);
  var status = d.status || 'none';
  var c = typeof msgConn_ === 'function' ? msgConn_(userId, 'twilio') : null;
  return { status: status, number: status === 'assigned' ? (d.number || '') : '', requestedAt: d.requestedAt || '', assignedAt: d.assignedAt || '', areaCode: d.areaCode || '',
    connected: status === 'assigned' && !!d.number, applied: !!(c && msgOn_(c.enabled) && c.sender === d.number), brokerageReady: connTwilioConfigured_() };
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

/* ------------------------------ Twilio: one brokerage account, a number per agent ------------------------------ */
function connTwilioConfigured_() { var p = props_(); return !!(p.getProperty('TWILIO_ACCOUNT_SID') && p.getProperty('TWILIO_AUTH_TOKEN')); }
function connE164_(v) {
  var d = String(v || '').replace(/\D/g, '');
  if (d.length === 11 && d.charAt(0) === '1') d = d.slice(1);
  return d.length === 10 ? '+1' + d : '';
}
ACTIONS.connTwilioRequest = function (ctx) {
  var u = ctx.user, row = connRow_(u.id, 'twilio'), d = connData_(row);
  if (d.status === 'assigned') fail_('You already have a number: ' + d.number + '.');
  var area = String(ctx.body.areaCode || '').replace(/\D/g, '').slice(0, 3);
  var now = connNow_();
  connUpsert_(u.id, 'twilio', { status: 'requested', data: { status: 'requested', requestedAt: d.requestedAt || now, areaCode: area } });
  audit_('conn_twilio_requested', '', '', { areaCode: area });
  try {
    var owner = typeof obOwner_ === 'function' ? obOwner_() : null, to = (owner && owner.email) || 'enrique@enesmabroker.com';
    MailApp.sendEmail({ to: to, subject: 'ENESMA Hub: ' + displayName_(u) + ' requested a phone number', name: 'ENESMA Realty',
      body: displayName_(u) + ' (' + u.email + ') asked for a text-messaging number' + (area ? ' with area code ' + area : '') + '.\n\nAssign one in Agent Hub → My Profile → Connections (admin list), or run connTwilioAssign.\n' + CONN.HUB_CONNECTIONS_URL });
  } catch (e) { console.error('conn twilio mail: ' + (e && e.message)); }
  return { twilio: connTwilioPub_(u.id) };
};
/** Write the agent's CRM messaging connector from the brokerage account + assigned number. Secrets stay server-side (sealed). */
function connTwilioApply_(userId, number) {
  if (typeof msgReady_ === 'function') msgReady_();
  var p = props_(), sid = p.getProperty('TWILIO_ACCOUNT_SID') || '', tok = p.getProperty('TWILIO_AUTH_TOKEN') || '';
  if (!sid || !tok || typeof msgSeal_ !== 'function') return { applied: false, reason: 'brokerage Twilio account is not configured' };
  var cfg = { accountSid: sid, serviceSid: p.getProperty('TWILIO_MESSAGING_SERVICE_SID') || '', a2p: p.getProperty('TWILIO_A2P_REGISTERED') === '1', gapSec: 2, brokerage: true };
  var row = { enabled: '1', label: 'ENESMA number', sender: number, secret: msgSeal_(tok), config: cfg, status: 'brokerage', deleted: '', updatedAt: connNow_() };
  var c = msgConn_(userId, 'twilio');
  if (c) update_('MsgConnectors', c, row); else insert_('MsgConnectors', Object.assign({ id: newId_('MX'), userId: userId, channel: 'twilio', createdAt: connNow_() }, row));
  return { applied: true };
}
function connTwilioClear_(userId) {
  var c = typeof msgConn_ === 'function' ? msgConn_(userId, 'twilio') : null;
  if (c) update_('MsgConnectors', c, { deleted: '1', enabled: '', secret: '', sender: '' });
}
ACTIONS.connTwilioAssign = function (ctx) {
  var b = ctx.body, u = get_('Users', String(b.userId || '')), num = connE164_(b.number);
  if (!u) fail_('Agent not found.', 'NOT_FOUND');
  if (!num) fail_('Enter a 10-digit US number.');
  var clash = all_('AgentConn').filter(function (r) { return r.key === 'twilio' && r.userId !== u.id && connData_(r).number === num && connData_(r).status === 'assigned'; })[0];
  if (clash) fail_('That number is already assigned to another agent.', 'CONFLICT');
  var prev = connData_(connRow_(u.id, 'twilio'));
  var res = connTwilioApply_(u.id, num);
  connUpsert_(u.id, 'twilio', { status: 'assigned', data: { status: 'assigned', number: num, requestedAt: prev.requestedAt || '', assignedAt: connNow_(), assignedBy: ctx.user.id, applied: res.applied } });
  audit_('conn_twilio_assigned', '', '', { target: u.id, number: num, applied: res.applied });
  return { twilio: connTwilioPub_(u.id), applied: res.applied, note: res.applied ? '' : 'Number saved. Add TWILIO_ACCOUNT_SID and TWILIO_AUTH_TOKEN to Script Properties, then assign again to switch on messaging.' };
};
ACTIONS.connTwilioRelease = function (ctx) {
  var uid = String(ctx.body.userId || '');
  connTwilioClear_(uid);
  if (connRow_(uid, 'twilio')) connUpsert_(uid, 'twilio', { status: 'none', data: { status: 'none', releasedAt: connNow_() } });
  audit_('conn_twilio_released', '', '', { target: uid });
  return { twilio: connTwilioPub_(uid) };
};
ACTIONS.connAdminList = function (ctx) {
  var rows = all_('AgentConn').filter(function (r) { return r.key === 'twilio' && ['requested', 'assigned'].indexOf(connData_(r).status) >= 0; });
  return { twilio: rows.map(function (r) {
    var u = get_('Users', r.userId) || {}, d = connData_(r);
    return { userId: r.userId, name: displayName_(u), email: u.email || '', status: d.status, number: d.number || '', areaCode: d.areaCode || '', requestedAt: d.requestedAt || '', assignedAt: d.assignedAt || '' };
  }), brokerageReady: connTwilioConfigured_(), agents: all_('Users').filter(function (u) { return u.active === '1' && connIsAgent_(u); }).map(function (u) { return { userId: u.id, name: displayName_(u) }; }) };
};

/* Agents can no longer type their own Twilio account into the CRM: the number is managed here. */
(function () {
  if (typeof MSG_ACTIONS === 'undefined') return;
  var save = MSG_ACTIONS.msgSaveConnector, del = MSG_ACTIONS.msgDeleteConnector;
  if (save) MSG_ACTIONS.msgSaveConnector = function (ctx) {
    if (ctx.body && ctx.body.channel === 'twilio' && ctx.role !== 'admin') fail_('Your texting number is managed in Agent Hub → My Profile → Connections.', 'FORBIDDEN');
    return save(ctx);
  };
  if (del) MSG_ACTIONS.msgDeleteConnector = function (ctx) {
    var c = get_('MsgConnectors', String(ctx.body && ctx.body.id || ''));
    if (c && c.channel === 'twilio' && ctx.role !== 'admin') fail_('Your texting number is managed in Agent Hub → My Profile → Connections.', 'FORBIDDEN');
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
  try { var tw = typeof msgConn_ === 'function' ? msgConn_(userId, 'twilio') : null; if (tw) { connTwilioClear_(userId); done.push('Twilio number'); } } catch (e2) { }
  // Calendar feed
  all_('CRM_Feeds').forEach(function (f) { if (f.userId === userId && f.tokenHash && !f.revokedAt) { update_('CRM_Feeds', f, { tokenHash: '', revokedAt: connNow_() }); if (done.indexOf('Calendar feed') < 0) done.push('Calendar feed'); } });
  // Hub rows: twilio, grok setup status, API key, webhook (phase 2 clears secrets through the same loop)
  all_('AgentConn').forEach(function (r) {
    if (r.userId !== userId) return;
    var had = !!(r.secret || (r.status && r.status !== 'revoked' && r.status !== 'none'));
    update_('AgentConn', r, { status: r.key === 'grokkey' || r.key === 'webhook' ? 'revoked' : 'none', secret: '', data: r.key === 'grokkey' ? { prefix: connData_(r).prefix || '', revokedAt: connNow_() } : { status: 'none' }, updatedAt: connNow_() });
    var label = r.key === 'grokkey' ? 'Grok Bot API key' : r.key === 'webhook' ? 'Grok Bot webhook' : r.key === 'grok' ? 'Grok Bot setup status' : 'Twilio number';
    if (had && done.indexOf(label) < 0) done.push(label);
  });
  audit_('conn_revoked_all', '', '', { target: userId, items: done.join(',') });
  return done;
}
(function () {
  var off = ACTIONS.obOffboard, cancel = ACTIONS.obCancel;
  if (off) ACTIONS.obOffboard = function (ctx) {
    var r = off(ctx), f = r && r.file ? obFile_(ctx.body.id) : null, test = f && f.isTest === '1';
    if (f && test) r.log.push({ step: 'connections', dryRun: true, text: 'Would revoke and clear every Hub connection (Google, CRM mailbox, Twilio number, calendar feed, Grok Bot key and webhook).' });
    else if (f) { var items = connRevokeAll_(f.userId); r.log.push({ step: 'connections', text: items.length ? 'Revoked Hub connections: ' + items.join(', ') + '. E-Sign revokes the Google token in its own step.' : 'No Hub connections to revoke.' }); }
    return r;
  };
  if (cancel) ACTIONS.obCancel = function (ctx) {
    var r = cancel(ctx), f = obFile_(ctx.body.id);
    if (f && f.userId && f.isTest !== '1') connRevokeAll_(f.userId);
    return r;
  };
})();

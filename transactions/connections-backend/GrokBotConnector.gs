/**
 * ENESMA Realty · Agent Hub "Connections" backend, PHASE 2: the Grok Bot connector (Transaction Center add-on).
 *
 * ADD as a NEW script file named "GrokBotConnector" directly AFTER "Connections" (and before Perf). Needs Connections.gs and Messaging.gs (msgSeal_/msgOpen_ keep the webhook secret sealed).
 *
 * 1. Per-agent ENESMA Hub API key  ehk_<keyId>_<secret>
 *      Shown ONCE on creation. Only an HMAC of the secret is stored (AgentConn.secret, key='grokkey'). One key per agent:
 *      creating a new one replaces (revokes) the old one. Disconnect, offboarding and a disabled account all stop it. Rate limit 60 calls/min/key.
 * 2. Connector API   action "hubApi" (public action, authenticated ONLY by the key; no TC session is accepted here)
 *      { key, tool: "tools/list" | <tool name>, args: {...} }  ->  { ok:true, data:{...} }
 *      Every tool is hard-scoped to the key owner: their own transactions, leads, follow-ups/calendar and profile.
 *      Reads, plus safe updates only (notes, follow-ups, lead status, profile text). There is NO delete, NO send, NO e-sign, NO money, NO documents.
 *      The MCP adapter (transactions/connections-backend/mcp-worker) turns this into a standard MCP server with Authorization: Bearer <key>.
 * 3. Optional webhook   connWebhookSave / Test / Remove. The Hub POSTs { id, type, createdAt, data } to the agent's URL, signed:
 *      X-ENESMA-Timestamp: <unix seconds>   X-ENESMA-Signature: sha256=<hex HMAC-SHA256(secret, timestamp + "." + body)>
 *      Events: lead.created, document.signed, transaction.status_changed. Secret is per agent, shown once, rotatable.
 */
var GB = {
  KEY_PREFIX: 'ehk_', RATE_PER_MIN: 60, TOUCH_EVERY_MS: 60000,
  EVENTS: ['lead.created', 'document.signed', 'transaction.status_changed'],
  MAX_ITEMS: 50
};
PUBLIC_ACTIONS.hubApi = true; READ_ACTIONS.hubApi = true;

(function () {
  var basePing = ACTIONS.ping;
  ACTIONS.ping = function (ctx) { var r = basePing(ctx); r.features = (r.features || []).concat(['grokbot_connector']); return r; };
})();

/* ------------------------------ keys ------------------------------ */
function gbHash_(secret) { return 'h1.' + hmac_('hubkey:' + secret).replace(/[^A-Za-z0-9]/g, 'x'); }   // never starts with + - = (a sheet would read it as a formula)
function gbRandom_(n) { var o = ''; n = n || 32; while (o.length < n) o += bytesToB64_(randomBytes_()).replace(/[^A-Za-z0-9]/g, ''); return o.slice(0, n); }
function gbKeyRow_(userId) { return connRow_(userId, 'grokkey'); }
function gbKeyPub_(row) {
  if (!row || row.status !== 'active') return { hasKey: false, revokedAt: row ? (connData_(row).revokedAt || '') : '' };
  var d = connData_(row);
  return { hasKey: true, prefix: d.prefix || '', createdAt: row.createdAt, lastUsedAt: row.lastUsedAt || '', used: !!row.lastUsedAt };
}
function gbWebhookPub_(userId) {
  var r = connRow_(userId, 'webhook'), d = connData_(r);
  if (!r || r.status !== 'active') return { configured: false, events: GB.EVENTS.slice() };
  return { configured: true, url: d.url || '', host: d.host || '', events: d.events || GB.EVENTS.slice(), lastAt: d.lastAt || '', lastStatus: d.lastStatus || '', lastError: d.lastError || '', secretHint: d.secretHint || '' };
}
function connGrokBoot_(ctx) {
  var p = props_();
  return { key: gbKeyPub_(gbKeyRow_(ctx.user.id)), webhook: gbWebhookPub_(ctx.user.id), tools: GB_TOOLS.map(gbToolPub_),
    apiUrl: p.getProperty('HUB_API_URL') || ScriptUrlSafe_(), mcpUrl: p.getProperty('HUB_MCP_URL') || '', events: GB.EVENTS.slice() };
}
function ScriptUrlSafe_() { try { return ScriptApp.getService().getUrl() || ''; } catch (e) { return ''; } }

ACTIONS.connGrokKeyCreate = function (ctx) {
  var u = ctx.user;
  if (!connIsAgent_(u)) fail_('Only active agents can create a Hub API key.', 'FORBIDDEN');
  var old = gbKeyRow_(u.id), keyId = 'GK' + gbRandom_(14), secret = gbRandom_(40), now = connNow_(), full = GB.KEY_PREFIX + keyId + '_' + secret;
  // One key per agent: the old row is revoked (secret hash erased) and renamed so only the new row answers to 'grokkey'.
  if (old) update_('AgentConn', old, { key: 'grokkey_old', status: 'revoked', secret: '', data: { prefix: connData_(old).prefix || '', revokedAt: now, replaced: true }, updatedAt: now });
  insert_('AgentConn', { id: keyId, userId: u.id, key: 'grokkey', status: 'active', data: { prefix: GB.KEY_PREFIX + keyId.slice(0, 6) + '…' + secret.slice(-4) }, secret: gbHash_(secret), lastUsedAt: '', createdAt: now, updatedAt: now });
  audit_('conn_grok_key_created', '', '', { keyId: keyId, replaced: !!old });
  return { key: full, grokConnector: connGrokBoot_(ctx), shownOnce: true };
};
ACTIONS.connGrokKeyRevoke = function (ctx) {
  var r = gbKeyRow_(ctx.user.id);
  if (r) update_('AgentConn', r, { status: 'revoked', secret: '', data: { prefix: connData_(r).prefix || '', revokedAt: connNow_() }, updatedAt: connNow_() });
  audit_('conn_grok_key_revoked', '', '', { keyId: r ? r.id : '' });
  return { grokConnector: connGrokBoot_(ctx) };
};
/** Disconnect = revoke the key, remove the webhook and clear the setup mark. One click, nothing left behind. */
ACTIONS.connGrokDisconnect = function (ctx) {
  var u = ctx.user, k = gbKeyRow_(u.id), w = connRow_(u.id, 'webhook'), g = connRow_(u.id, 'grok'), now = connNow_();
  if (k) update_('AgentConn', k, { status: 'revoked', secret: '', data: { prefix: connData_(k).prefix || '', revokedAt: now }, updatedAt: now });
  if (w) update_('AgentConn', w, { status: 'revoked', secret: '', data: { revokedAt: now }, updatedAt: now });
  if (g) update_('AgentConn', g, { status: '', data: { setUp: false, setUpAt: '' }, updatedAt: now });
  audit_('conn_grok_disconnected', '', '', { keyId: k ? k.id : '' });
  return { grok: connGrokPub_(u.id), grokConnector: connGrokBoot_(ctx) };
};
/** Resolves a key to its active, scoped user, or fails with the same generic error for every kind of failure. */
function gbAuth_(key) {
  var m = /^ehk_(GK[A-Za-z0-9]{14})_([A-Za-z0-9]{40})$/.exec(String(key || '').trim());
  var bad = function () { fail_('Invalid or revoked API key.', 'AUTH'); };
  if (!m) bad();
  var row = get_('AgentConn', m[1]);
  if (!row || row.key !== 'grokkey' || row.status !== 'active' || !row.secret || !safeEq_(row.secret, gbHash_(m[2]))) bad();
  var u = get_('Users', row.userId);
  if (!u || u.active !== '1' || !connIsAgent_(u)) bad();
  var cache = CacheService.getScriptCache(), rk = 'gbr_' + row.id + '_' + Math.floor(Date.now() / 60000), n = Number(cache.get(rk) || 0) + 1;
  if (n > GB.RATE_PER_MIN) fail_('Rate limit: ' + GB.RATE_PER_MIN + ' calls per minute.', 'RATE');
  cache.put(rk, String(n), 120);
  if (!row.lastUsedAt || Date.now() - Date.parse(row.lastUsedAt) > GB.TOUCH_EVERY_MS) update_('AgentConn', row, { lastUsedAt: connNow_() });
  return { user: u, row: row };
}

/* ------------------------------ tools (names are what the agent's Grok Bot sees) ------------------------------ */
function gbLimit_(v, d) { var n = Math.floor(Number(v)); return isFinite(n) && n > 0 ? Math.min(n, GB.MAX_ITEMS) : (d || 20); }
function gbStr_(v, max) { return String(v == null ? '' : v).replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, ' ').trim().slice(0, max || 200); }
function gbName_(c) { return (String(c.firstName || '') + ' ' + String(c.lastName || '')).trim(); }
function gbOwnClient_(u, id) {
  var c = get_('CRM_Clients', gbStr_(id, 40));
  if (!c || c.deleted === '1' || c.ownerId !== u.id) fail_('Lead not found.', 'NOT_FOUND');
  return c;
}
function gbOwnTxn_(u, id) {
  var t = get_('Transactions', gbStr_(id, 40));
  if (!t || t.agentId !== u.id) fail_('Transaction not found.', 'NOT_FOUND');
  return t;
}
function gbCtx_(u) { return { body: {}, user: u, role: 'agent', cache: (CTX && CTX.cache) || {}, session: null }; }
function gbLeadOut_(c) {
  return { id: c.id, name: gbName_(c), phone: c.phone || '', email: c.email || '', type: c.type || '', source: c.source || '', status: c.status || '', tags: String(c.tags || '').split(',').map(function (x) { return x.trim(); }).filter(Boolean),
    createdAt: c.createdAt || '', lastNoteAt: c.lastNoteAt || '' };
}
function gbTxnOut_(t) {
  var i = t.intake || {}, keep = {};
  Object.keys(i).forEach(function (k) { if (/(date|price|contingen|lender|escrow)/i.test(k) && typeof i[k] !== 'object') keep[k] = gbStr_(i[k], 120); });
  return { id: t.id, type: t.type, side: t.side || '', status: t.status, address: [t.address, t.city, t.zip].filter(Boolean).join(', '), createdAt: t.createdAt || '', updatedAt: t.updatedAt || '', closedAt: t.closedAt || '', details: keep };
}
var GB_TOOLS = [
  { name: 'get_profile', write: false, description: 'Read your own ENESMA agent profile (name, title, phone, languages, website, social links, bio).', input: {},
    run: function (u) { return ACTIONS.profileGet(gbCtx_(u)).profile; } },
  { name: 'update_profile', write: true, description: 'Update text fields of your own public profile. Name and DRE number cannot be changed here.',
    input: { title: 'string', bio: 'string', languages: 'string', website: 'string', phone: 'string', instagram: 'string', facebook: 'string', tiktok: 'string', x: 'string', linkedin: 'string', youtube: 'string', zillow: 'string' },
    run: function (u, a) {
      var allowed = ['title', 'bio', 'languages', 'website', 'phone', 'instagram', 'facebook', 'tiktok', 'x', 'linkedin', 'youtube', 'zillow'], v = {}, any = false;
      allowed.forEach(function (k) { if (a[k] !== undefined) { v[k] = a[k]; any = true; } });
      if (!any) fail_('Send at least one profile field.');
      var c = gbCtx_(u); c.body = { values: v }; return ACTIONS.profileSave(c).profile;
    } },
  { name: 'list_transactions', write: false, description: 'List your own transactions (newest first). Optional status filter.', input: { status: 'string', limit: 'integer (max 50)' },
    run: function (u, a) {
      var st = gbStr_(a.status, 40).toLowerCase();
      return { transactions: all_('Transactions').filter(function (t) { return t.agentId === u.id && (!st || String(t.status).toLowerCase() === st); })
        .sort(function (x, y) { return String(y.updatedAt || y.createdAt).localeCompare(String(x.updatedAt || x.createdAt)); }).slice(0, gbLimit_(a.limit)).map(gbTxnOut_) };
    } },
  { name: 'get_transaction', write: false, description: 'One of your transactions with its checklist status and document names (no document contents).', input: { id: 'string (required)' },
    run: function (u, a) {
      var t = gbOwnTxn_(u, a.id), out = gbTxnOut_(t);
      out.checklist = all_('Items').filter(function (x) { return x.txnId === t.id && x.active !== '0'; }).slice(0, 80).map(function (x) { return { title: gbStr_(x.customTitle || x.title, 120), status: x.status || '', required: x.req === '1' }; });
      out.documents = all_('Documents').filter(function (d) { return d.txnId === t.id && d.removed !== '1'; }).slice(0, 80).map(function (d) { return { name: gbStr_(d.name, 120), status: d.status || '', uploadedAt: d.uploadedAt || '' }; });
      return out;
    } },
  { name: 'list_leads', write: false, description: 'List your own CRM leads and clients. Optional text search, status or limit.', input: { query: 'string', status: 'string', limit: 'integer (max 50)' },
    run: function (u, a) {
      var q = gbStr_(a.query, 80).toLowerCase(), st = gbStr_(a.status, 40).toLowerCase();
      return { leads: all_('CRM_Clients').filter(function (c) { return c.ownerId === u.id && c.deleted !== '1' && (!st || String(c.status).toLowerCase() === st) && (!q || (gbName_(c) + ' ' + c.email + ' ' + c.phone + ' ' + c.tags).toLowerCase().indexOf(q) >= 0); })
        .sort(function (x, y) { return String(y.createdAt).localeCompare(String(x.createdAt)); }).slice(0, gbLimit_(a.limit)).map(gbLeadOut_) };
    } },
  { name: 'get_lead', write: false, description: 'One of your leads with recent notes and open follow-ups.', input: { id: 'string (required)' },
    run: function (u, a) {
      var c = gbOwnClient_(u, a.id), out = gbLeadOut_(c);
      out.address = c.address || '';
      out.notes = all_('CRM_Notes').filter(function (n) { return n.clientId === c.id; }).sort(function (x, y) { return String(y.createdAt).localeCompare(String(x.createdAt)); }).slice(0, 10).map(function (n) { return { id: n.id, text: gbStr_(n.text, 1500), createdAt: n.createdAt }; });
      out.followups = all_('CRM_Reminders').filter(function (r) { return r.clientId === c.id && r.deleted !== '1' && r.done !== '1'; }).map(crmRemOut_);
      return out;
    } },
  { name: 'add_lead_note', write: true, description: 'Add a note to one of your leads. Notes cannot be edited or deleted through this connector.', input: { id: 'string (required)', text: 'string (required)' },
    run: function (u, a) { var c = gbCtx_(u); c.body = { clientId: a.id, text: a.text }; return CRM_ACTIONS.crmAddNote(c); } },
  { name: 'update_lead_status', write: true, description: 'Change the status of one of your leads. Statuses: New Lead, Contacted, Nurturing, Active, Under Contract, Closed, Past Client, Inactive.', input: { id: 'string (required)', status: 'string (required)' },
    run: function (u, a) {
      var c = gbOwnClient_(u, a.id), st = crmMatchStatus_(a.status);
      if (!st) fail_('Choose one of: ' + CRM.STATUSES.join(', ') + '.');
      update_('CRM_Clients', c, { status: st, updatedAt: connNow_(), updatedBy: u.id });
      audit_('crm_client_updated', '', '', { clientId: c.id, fields: ['status'], ownerId: c.ownerId, via: 'grok_api' });
      return gbLeadOut_(c);
    } },
  { name: 'add_followup', write: true, description: 'Add a follow-up reminder to one of your leads. dueAt must be an ISO date-time with a time zone, e.g. 2026-12-10T09:00:00-08:00.', input: { id: 'string (required)', dueAt: 'string (required)', note: 'string' },
    run: function (u, a) { var c = gbCtx_(u); c.body = { clientId: a.id, dueAt: a.dueAt, note: a.note }; return CRM_ACTIONS.crmAddReminder(c); } },
  { name: 'complete_followup', write: true, description: 'Mark one of your follow-ups done (or reopen it with done=false).', input: { id: 'string (required)', done: 'boolean (default true)' },
    run: function (u, a) { var c = gbCtx_(u); c.body = { id: a.id, done: a.done === false ? false : true }; return CRM_ACTIONS.crmSetReminderDone(c); } },
  { name: 'list_calendar', write: false, description: 'Your calendar: open follow-ups plus transaction dates (closing, expiration, acceptance) in a date range (default next 14 days).', input: { from: 'YYYY-MM-DD', to: 'YYYY-MM-DD' },
    run: function (u, a) {
      var from = /^\d{4}-\d{2}-\d{2}$/.test(a.from || '') ? a.from : new Date().toISOString().slice(0, 10), to = /^\d{4}-\d{2}-\d{2}$/.test(a.to || '') ? a.to : new Date(Date.parse(from) + 14 * 864e5).toISOString().slice(0, 10), ev = [];
      var names = {}; all_('CRM_Clients').forEach(function (c) { if (c.ownerId === u.id) names[c.id] = gbName_(c); });
      all_('CRM_Reminders').forEach(function (r) { if (r.ownerId === u.id && r.deleted !== '1' && r.done !== '1' && names[r.clientId] !== undefined) { var d = String(r.dueAt).slice(0, 10); if (d >= from && d <= to) ev.push({ type: 'followup', id: r.id, at: r.dueAt, title: 'Follow up: ' + names[r.clientId], note: gbStr_(r.note, 300), leadId: r.clientId }); } });
      all_('Transactions').forEach(function (t) { if (t.agentId !== u.id) return; var i = t.intake || {}; Object.keys(i).forEach(function (k) { var v = String(i[k] || ''); if (/date/i.test(k) && /^\d{4}-\d{2}-\d{2}/.test(v) && v.slice(0, 10) >= from && v.slice(0, 10) <= to) ev.push({ type: 'transaction_date', id: t.id, at: v.slice(0, 10), title: k + ': ' + [t.address, t.city].filter(Boolean).join(', ') }); }); });
      ev.sort(function (x, y) { return String(x.at).localeCompare(String(y.at)); });
      return { from: from, to: to, events: ev.slice(0, 200) };
    } }
];
function gbToolPub_(t) { return { name: t.name, description: t.description, write: !!t.write, input: t.input }; }
/** The ONLY entry for the connector. Auth = the key. Everything is scoped to that key's user. */
ACTIONS.hubApi = function (ctx) {
  var b = ctx.body, auth = gbAuth_(b.key), u = auth.user;
  CTX.user = u; CTX.role = 'agent';
  var tool = gbStr_(b.tool, 60);
  if (tool === 'tools/list' || !tool) return { tools: GB_TOOLS.map(gbToolPub_), scope: 'Your own data only. Reads plus safe updates. No deletes, no sends.' };
  var t = GB_TOOLS.filter(function (x) { return x.name === tool; })[0];
  if (!t) fail_('Unknown tool.', 'BAD_REQUEST');
  var args = b.args && typeof b.args === 'object' && !Array.isArray(b.args) ? b.args : {};
  var res;
  if (t.write) { var lock = LockService.getScriptLock(); lock.waitLock(20000); try { res = t.run(u, args); } finally { lock.releaseLock(); } }
  else res = t.run(u, args);
  audit_('grok_api_call', '', '', { tool: tool, write: !!t.write, keyId: auth.row.id });
  return { result: res };
};

/* ------------------------------ webhook ------------------------------ */
function gbHostOk_(url) {
  var m = /^https:\/\/([^\/:?#@]+)(:\d+)?(\/[^\s]*)?$/i.exec(String(url || '').trim());
  if (!m) return '';
  var h = m[1].toLowerCase();
  if (h === 'localhost' || !/\./.test(h) || /^\d{1,3}(\.\d{1,3}){3}$/.test(h) || /\.(local|internal|localdomain|lan|home|corp)$/.test(h) || /^\[/.test(h)) return '';
  return h;
}
function gbHex_(bytes) { return bytes.map(function (b) { return ('0' + (b & 255).toString(16)).slice(-2); }).join(''); }
function gbSign_(secret, ts, body) { return 'sha256=' + gbHex_(Utilities.computeHmacSha256Signature(ts + '.' + body, secret, Utilities.Charset.UTF_8)); }
ACTIONS.connWebhookSave = function (ctx) {
  var b = ctx.body, url = gbStr_(b.url, 500), host = gbHostOk_(url);
  if (!host) fail_('Enter the https:// webhook URL from your Grok Bot routine (a public address, not localhost).');
  var events = (Array.isArray(b.events) ? b.events : GB.EVENTS).filter(function (e) { return GB.EVENTS.indexOf(e) >= 0; });
  if (!events.length) fail_('Choose at least one event.');
  var prev = connRow_(ctx.user.id, 'webhook'), rotate = !prev || prev.status !== 'active' || !!b.rotate, secret = '', sealed = prev ? prev.secret : '';
  if (rotate) { secret = 'whsec_' + gbRandom_(40); sealed = msgSeal_(secret); }
  connUpsert_(ctx.user.id, 'webhook', { status: 'active', secret: sealed, data: Object.assign({}, connData_(prev), { url: url, host: host, events: events, secretHint: rotate ? '…' + secret.slice(-4) : connData_(prev).secretHint || '' }) });
  audit_('conn_webhook_saved', '', '', { host: host, events: events.join(','), rotated: rotate });
  return { grokConnector: connGrokBoot_(ctx), secret: secret, shownOnce: !!secret };
};
ACTIONS.connWebhookRemove = function (ctx) {
  var r = connRow_(ctx.user.id, 'webhook');
  if (r) update_('AgentConn', r, { status: 'revoked', secret: '', data: { revokedAt: connNow_() }, updatedAt: connNow_() });
  audit_('conn_webhook_removed', '', '', {});
  return { grokConnector: connGrokBoot_(ctx) };
};
ACTIONS.connWebhookTest = function (ctx) {
  var r = connRow_(ctx.user.id, 'webhook');
  if (!r || r.status !== 'active') fail_('Save a webhook URL first.');
  var res = gbDeliver_(r, { id: 'evt_' + gbRandom_(16), type: 'ping', createdAt: connNow_(), data: { message: 'ENESMA Agent Hub test event' } });
  return { delivered: res.ok, status: res.status, error: res.error || '', grokConnector: connGrokBoot_(ctx) };
};
function gbDeliver_(row, event) {
  var d = connData_(row), body = JSON.stringify(event), ts = String(Math.floor(Date.now() / 1000)), out = { ok: false, status: 0, error: '' };
  try {
    if (!gbHostOk_(d.url)) throw new Error('webhook URL not allowed');
    var secret = msgOpen_(row.secret);
    if (!secret) throw new Error('webhook secret unreadable; rotate it');
    var resp = UrlFetchApp.fetch(d.url, { method: 'post', contentType: 'application/json', payload: body, muteHttpExceptions: true, followRedirects: false,
      headers: { 'X-ENESMA-Event': event.type, 'X-ENESMA-Delivery': event.id, 'X-ENESMA-Timestamp': ts, 'X-ENESMA-Signature': gbSign_(secret, ts, body), 'User-Agent': 'ENESMA-Agent-Hub/1' } });
    out.status = resp.getResponseCode(); out.ok = out.status >= 200 && out.status < 300;
    if (!out.ok) out.error = 'HTTP ' + out.status;
  } catch (e) { out.error = gbStr_(e && e.message, 160); }
  try { update_('AgentConn', row, { data: Object.assign({}, d, { lastAt: connNow_(), lastStatus: out.ok ? 'ok' : 'failed', lastError: out.error }), updatedAt: connNow_() }); } catch (e2) { }
  return out;
}
/** Never throws: an event problem must not break the action that caused it. */
function connEmit_(userId, type, data) {
  try {
    var row = connRow_(userId, 'webhook');
    if (!row || row.status !== 'active' || (connData_(row).events || []).indexOf(type) < 0) return;
    var u = get_('Users', userId); if (!u || u.active !== '1') return;
    gbDeliver_(row, { id: 'evt_' + gbRandom_(16), type: type, createdAt: connNow_(), data: data });
  } catch (e) { console.error('connEmit ' + type + ': ' + (e && e.message)); }
}
/* Event sources: wrap the existing actions; nothing in Code.gs/Crm.gs is edited. */
(function () {
  if (typeof CRM_ACTIONS !== 'undefined' && CRM_ACTIONS.crmSaveClient) {
    var save = CRM_ACTIONS.crmSaveClient;
    CRM_ACTIONS.crmSaveClient = function (ctx) {
      var isNew = !(ctx.body && ctx.body.id), r = save(ctx);
      if (isNew && r && r.id) { var c = get_('CRM_Clients', r.id); if (c) connEmit_(c.ownerId, 'lead.created', { lead: { id: c.id, name: gbName_(c), source: c.source || '', type: c.type || '', status: c.status || '' } }); }
      return r;
    };
  }
  ['setStatus', 'approveClose', 'decideCancel'].forEach(function (name) {
    var base = ACTIONS[name]; if (typeof base !== 'function') return;
    ACTIONS[name] = function (ctx) {
      var id = String((ctx.body && (ctx.body.id || ctx.body.txnId)) || ''), before = get_('Transactions', id), from = before ? before.status : '';
      var r = base(ctx), after = get_('Transactions', id);
      if (after && after.status !== from) connEmit_(after.agentId, 'transaction.status_changed', { transaction: { id: after.id, address: [after.address, after.city].filter(Boolean).join(', '), from: from, to: after.status } });
      return r;
    };
  });
})();
/** E-Sign calls this when an envelope completes (signed with CDA_HOOK_SECRET: HMAC-SHA256 over ownerId|envelopeId|ts, web-safe base64). */
PUBLIC_ACTIONS.connDocSignedHook = true; READ_ACTIONS.connDocSignedHook = true;
ACTIONS.connDocSignedHook = function (ctx) {
  var b = ctx.body, sec = props_().getProperty('CDA_HOOK_SECRET'), ts = Number(b.ts || 0);
  var want = sec ? Utilities.base64EncodeWebSafe(Utilities.computeHmacSha256Signature(String(b.ownerId) + '|' + String(b.envelopeId) + '|' + String(b.ts), sec, Utilities.Charset.UTF_8)).replace(/=+$/, '') : '';
  if (!want || !safeEq_(want, String(b.sig || '')) || Math.abs(Date.now() - ts) > 10 * 60 * 1000) fail_('Forbidden', 'FORBIDDEN');
  var u = get_('Users', String(b.ownerId || ''));
  if (u) connEmit_(u.id, 'document.signed', { document: { envelopeId: gbStr_(b.envelopeId, 60), name: gbStr_(b.name, 160), completedAt: connNow_() } });
  return { received: true };
};

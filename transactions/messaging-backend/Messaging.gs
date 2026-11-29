/**
 * ENESMA CRM messaging (1.9.0). New file. Do not paste over Code.gs or Crm.gs.
 * Uses ss_(), get_(), all_(), insert_(), update_(), TABLES, CTX, crmGate_, crmOwns_, crmIsAdmin_.
 * migrate190() only adds tabs and empty header cells. It never rewrites client rows.
 */
var MSG_TABLES_ = {
  MsgClients: ['id', 'company', 'smsConsent', 'smsSource', 'smsAt', 'emailConsent', 'emailSource', 'emailAt', 'smsOptOut', 'emailOptOut', 'updatedAt'],
  MsgConnectors: ['id', 'userId', 'channel', 'enabled', 'label', 'sender', 'secret', 'config', 'status', 'verifiedAt', 'deleted', 'createdAt', 'updatedAt'],
  MsgTemplates: ['id', 'userId', 'channel', 'name', 'subject', 'body', 'deleted', 'createdAt', 'updatedAt'],
  MsgCampaigns: ['id', 'userId', 'channel', 'provider', 'name', 'subject', 'body', 'fallbacks', 'filter', 'status', 'approvedAt', 'nextAt', 'createdAt', 'updatedAt'],
  MsgRecipients: ['id', 'campaignId', 'clientId', 'address', 'subject', 'body', 'status', 'extId', 'error', 'confirmedAt', 'deliveredAt', 'createdAt', 'updatedAt'],
  MsgLogs: ['id', 'userId', 'clientId', 'campaignId', 'channel', 'method', 'address', 'subject', 'body', 'status', 'extId', 'error', 'createdAt', 'sentAt'],
  MsgSuppression: ['id', 'userId', 'channel', 'address', 'reason', 'deleted', 'createdAt']
};
var MSG_ACTIONS = {};
var MSG_READ_ACTIONS = { msgBoot: true, msgClient: true, msgPreview: true, msgCampaign: true };
var MSG_OFFICE_ = { name: 'ENESMA Realty', address: '8311 Haven Ave #150, Rancho Cucamonga, CA 91730' };
var MSG_CANON_ = ['ts', 'host', 'port', 'secure', 'username', 'from', 'fromName', 'to', 'subject', 'text', 'password'];

(function msgBootTables_() {
  if (typeof TABLES === 'undefined') return;
  Object.keys(MSG_TABLES_).forEach(function (name) { if (!TABLES[name]) TABLES[name] = MSG_TABLES_[name]; });
  if (typeof JSON_COLS !== 'undefined') { JSON_COLS.fallbacks = true; JSON_COLS.filter = true; JSON_COLS.config = true; }
})();

function messagingFeatures_() { return ['messaging', 'messaging_bulk', 'messaging_twilio', 'messaging_email']; }

function migrate190() {
  CTX = CTX || { body: {}, user: null, cache: {} };
  msgRegisterSheets_();
  var p = props_();
  if (!p.getProperty('MSG_ENC_KEY')) p.setProperty('MSG_ENC_KEY', bytesToB64_(randomBytes_()) + bytesToB64_(randomBytes_()));
  ['NATIVE', 'BULK', 'TWILIO', 'EMAIL'].forEach(function (k) { if (p.getProperty('MSG_PHASE_' + k) === null) p.setProperty('MSG_PHASE_' + k, '1'); });
  if (msgOpen_(msgSeal_('ok')) !== 'ok') throw new Error('Messaging encryption check failed. Nothing else was changed.');
  if (typeof ScriptApp !== 'undefined') {
    var have = ScriptApp.getProjectTriggers().some(function (t) { return t.getHandlerFunction() === 'msgCron'; });
    if (!have) ScriptApp.newTrigger('msgCron').timeBased().everyMinutes(5).create();
  }
  Logger.log('Messaging 1.9.0 tabs are ready. Deploy a new version of the existing web app.');
  return { ok: true };
}
function msgCron() { try { msgCronRun_(); } catch (e) { console.error(e); } }

function msgRegisterSheets_() {
  var ss = ss_(), name;
  for (name in MSG_TABLES_) if (MSG_TABLES_.hasOwnProperty(name)) msgEnsureSheet_(ss, name);
  if (CTX && CTX.cache) Object.keys(MSG_TABLES_).forEach(function (n) { delete CTX.cache[n]; });
}
function msgEnsureSheet_(ss, name) {
  var cols = TABLES[name], sh = ss.getSheetByName(name), i;
  if (!sh) {
    sh = ss.insertSheet(name);
    if (sh.getMaxColumns() < cols.length) sh.insertColumnsAfter(sh.getMaxColumns(), cols.length - sh.getMaxColumns());
    sh.getRange(1, 1, sh.getMaxRows(), cols.length).setNumberFormat('@');
    sh.getRange(1, 1, 1, cols.length).setValues([cols]).setFontWeight('bold');
    sh.setFrozenRows(1);
    return;
  }
  if (sh.getMaxColumns() < cols.length) sh.insertColumnsAfter(sh.getMaxColumns(), cols.length - sh.getMaxColumns());
  var width = Math.max(sh.getLastColumn(), cols.length);
  var headers = sh.getRange(1, 1, 1, width).getValues()[0], dirty = false;
  for (i = 0; i < cols.length; i++) {
    if (headers[i] && String(headers[i]) !== cols[i]) throw new Error(name + ' column ' + (i + 1) + ' is "' + headers[i] + '", expected "' + cols[i] + '". Nothing was rewritten.');
    if (!headers[i]) { headers[i] = cols[i]; dirty = true; }
  }
  if (dirty) sh.getRange(1, 1, 1, cols.length).setValues([headers.slice(0, cols.length)]);
}
function msgReady_() { msgRegisterSheets_(); }

function msgPhase_(key) {
  if (props_().getProperty('MSG_PHASE_' + key.toUpperCase()) === '0') fail_('That part of Messaging is turned off.', 'FORBIDDEN');
}
function msgPhases_() {
  function on(k) { return props_().getProperty('MSG_PHASE_' + k) !== '0'; }
  return { native: on('NATIVE'), bulk: on('BULK'), twilio: on('TWILIO'), email: on('EMAIL') };
}
function msgList_(v) {
  if (Array.isArray(v)) return v.map(function (x) { return String(x).trim(); }).filter(Boolean);
  return String(v || '').split(/[,;|]/).map(function (s) { return s.trim(); }).filter(Boolean);
}
function msgDigits_(v) { var d = String(v || '').replace(/\D/g, ''); if (d.charAt(0) === '1' && d.length === 11) d = d.slice(1); return d; }
function msgE164_(v) { var d = msgDigits_(v); return d.length === 10 ? '+1' + d : ''; }
function msgMail_(v) { return String(v || '').trim().toLowerCase(); }
function msgOn_(v) { return v === true || v === '1'; }
function msgProviders_() {
  return {
    gmail: { label: 'Gmail', host: 'smtp.gmail.com', port: 465, secure: 'tls' },
    yahoo: { label: 'Yahoo', host: 'smtp.mail.yahoo.com', port: 465, secure: 'tls' },
    icloud: { label: 'iCloud', host: 'smtp.mail.me.com', port: 587, secure: 'starttls' },
    outlook: { label: 'Outlook', host: 'smtp-mail.outlook.com', port: 587, secure: 'starttls' },
    other: { label: 'Other', host: '', port: 465, secure: 'tls' }
  };
}
function msgKey_() {
  var k = props_().getProperty('MSG_ENC_KEY');
  if (!k) { k = bytesToB64_(randomBytes_()); props_().setProperty('MSG_ENC_KEY', k); }
  return k;
}
function msgHmacBytes_(msg, key) { return Utilities.computeHmacSha256Signature(String(msg), String(key), Utilities.Charset.UTF_8); }
function msgSeal_(plain) {
  var key = msgKey_(), nonce = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, Utilities.getUuid(), Utilities.Charset.UTF_8).slice(0, 16);
  var nonceB64 = bytesToB64_(nonce), data = Utilities.newBlob(String(plain)).getBytes(), out = [], off = 0, counter = 0, block, i;
  while (off < data.length) {
    block = msgHmacBytes_(nonceB64 + ':' + counter, key);
    for (i = 0; i < block.length && off < data.length; i++, off++) out.push((data[off] ^ block[i]) & 255);
    counter++;
  }
  var cipherB64 = bytesToB64_(out);
  return nonceB64 + '.' + cipherB64 + '.' + bytesToB64_(msgHmacBytes_(nonceB64 + '.' + cipherB64, key));
}
function msgOpen_(token) {
  var p = String(token || '').split('.'), key = msgKey_();
  if (p.length !== 3 || bytesToB64_(msgHmacBytes_(p[0] + '.' + p[1], key)) !== p[2]) return '';
  var data = Utilities.base64DecodeWebSafe(p[1]), out = [], off = 0, counter = 0, block, i;
  while (off < data.length) {
    block = msgHmacBytes_(p[0] + ':' + counter, key);
    for (i = 0; i < block.length && off < data.length; i++, off++) out.push((data[off] ^ block[i]) & 255);
    counter++;
  }
  return Utilities.newBlob(out).getDataAsString();
}
function msgCanon_(o) { return MSG_CANON_.map(function (k) { return o[k] == null ? '' : String(o[k]); }).join('\n'); }
function msgRelaySig_(text) { return bytesToB64_(msgHmacBytes_(text, props_().getProperty('MSG_RELAY_KEY'))); }

function msgExtra_(id) {
  var row = get_('MsgClients', id);
  if (!row) return { id: id, company: '', smsConsent: 'unknown', emailConsent: 'unknown', smsOptOut: '', emailOptOut: '' };
  return row;
}
function msgSaveExtra_(row) {
  row.updatedAt = nowIso_();
  if (row._row) update_('MsgClients', row, row); else insert_('MsgClients', row);
}
function msgConn_(userId, channel) {
  var rows = all_('MsgConnectors'), i;
  for (i = 0; i < rows.length; i++) if (rows[i].userId === userId && rows[i].channel === channel && rows[i].deleted !== '1') return rows[i];
  return null;
}
function msgPub_(c) {
  if (!c) return null;
  var cfg = c.config || {};
  return { id: c.id, channel: c.channel, enabled: msgOn_(c.enabled), label: c.label || '', sender: c.sender || '', status: c.status || 'saved', verifiedAt: c.verifiedAt || '', config: { provider: cfg.provider || '', host: cfg.host || '', port: cfg.port || '', secure: cfg.secure || '', a2p: !!cfg.a2p, dailyCap: cfg.dailyCap || 100, gapSec: cfg.gapSec != null ? cfg.gapSec : 8, fromName: cfg.fromName || '', accountSid: cfg.accountSid || '', serviceSid: cfg.serviceSid || '' } };
}
function msgSecret_(c) { return c && c.secret ? msgOpen_(c.secret) : ''; }
function msgPerson_(c, extra) {
  var first = String(c.firstName || '').trim(), last = String(c.lastName || '').trim();
  return { first_name: first, last_name: last, full_name: (first + ' ' + last).trim(), company: String((extra && extra.company) || '').trim() };
}
function msgFill_(text, fields, fb) {
  var missing = [], seen = {}, keys = { first_name: 1, last_name: 1, full_name: 1, company: 1 };
  var alias = { firstname: 'first_name', lastname: 'last_name', fullname: 'full_name', first: 'first_name', last: 'last_name', name: 'full_name' };
  var out = String(text == null ? '' : text).replace(/\{\{\s*([a-z0-9_]+)\s*\}\}/gi, function (_, raw) {
    var k = alias[raw.toLowerCase()] || raw.toLowerCase();
    if (!keys[k]) return '';
    var rawV = (fields && fields[k] != null && fields[k] !== '') ? fields[k] : (fb && fb[k]);
    var v = rawV == null ? '' : String(rawV).trim();
    if (v === 'null' || v === 'undefined') v = '';
    if (!v) { if (!seen[k]) { missing.push(k); seen[k] = 1; } return ''; }
    return v;
  });
  return { text: out, missing: missing, ok: !missing.length && out.indexOf('{{') < 0 };
}
function msgFooter_(url) { return '\n\n—\n' + MSG_OFFICE_.name + '\n' + MSG_OFFICE_.address + '\nUnsubscribe: ' + (url || ''); }
function msgGsm_(text) {
  var s = String(text || ''), uni = /[^\n\r\t\x20-\x7e]/.test(s), n = s.length;
  var seg = uni ? (n <= 70 ? (n ? 1 : 0) : Math.ceil(n / 67)) : (n <= 160 ? (n ? 1 : 0) : Math.ceil(n / 153));
  return { encoding: uni ? 'Unicode' : 'GSM-7', chars: n, segments: seg };
}
function msgSuppressed_(userId, channel, address) {
  return all_('MsgSuppression').some(function (s) { return s.deleted !== '1' && s.userId === userId && s.channel === channel && s.address === address; });
}
function msgSuppress_(userId, channel, address, reason) {
  address = channel === 'email' ? msgMail_(address) : msgE164_(address);
  if (!address || msgSuppressed_(userId, channel, address)) return;
  insert_('MsgSuppression', { id: newId_('MS'), userId: userId, channel: channel, address: address, reason: reason, deleted: '', createdAt: nowIso_() });
}
function msgClearSup_(userId, channel, address) {
  address = channel === 'email' ? msgMail_(address) : msgE164_(address);
  all_('MsgSuppression').forEach(function (s) {
    if (s.deleted !== '1' && s.userId === userId && s.channel === channel && s.address === address) update_('MsgSuppression', s, { deleted: '1' });
  });
}
function msgLogRow_(row) {
  row.id = row.id || newId_('ML');
  row.createdAt = row.createdAt || nowIso_();
  return insert_('MsgLogs', row);
}
function msgActivity_(ctx, client, channel, status, subject, body) {
  if (status !== 'user_confirmed_sent' && status !== 'sent') return;
  var line = (channel === 'email' ? 'Email' : 'Text') + ' sent' + (subject ? ': ' + String(subject).slice(0, 80) : '') + '\n' + String(body || '').slice(0, 240);
  if (typeof crmAddNoteRow_ === 'function') crmAddNoteRow_(ctx, client, line);
  audit_('msg_sent', '', '', { clientId: client.id, channel: channel, status: status });
}
function msgOwnClients_(ctx) {
  return all_('CRM_Clients').filter(function (c) { return c.deleted !== '1' && c.ownerId === ctx.user.id; });
}
function msgLoad_(ctx, id) {
  var c = get_('CRM_Clients', String(id || ''));
  if (!c || c.deleted === '1' || !crmOwns_(ctx, c.ownerId)) fail_('Client not found.', 'NOT_FOUND');
  return c;
}
function msgSenderOnly_(ctx, c) {
  if (c.ownerId !== ctx.user.id) fail_('You can message your own clients.', 'FORBIDDEN');
}

MSG_ACTIONS.msgBoot = function (ctx) {
  msgReady_();
  var u = ctx.user.id;
  var twc = msgConn_(u, 'twilio');
  return { twilioHook: msgTwilioHook_(twc), phases: msgPhases_(), me: u, office: MSG_OFFICE_, relayConfigured: !!(props_().getProperty('MSG_RELAY_URL') && props_().getProperty('MSG_RELAY_KEY')), providers: msgProviders_(), connectors: { twilio: msgPub_(msgConn_(u, 'twilio')), email: msgPub_(msgConn_(u, 'email')) }, templates: all_('MsgTemplates').filter(function (t) { return t.userId === u && t.deleted !== '1'; }), campaigns: all_('MsgCampaigns').filter(function (c) { return c.userId === u; }).map(msgSummary_) };
};
/* Reply link an agent pastes into Twilio (number → Messaging → A message comes in, POST).
   Base = MSG_TWILIO_HOOK_BASE, else MSG_RELAY_URL + '/twilio/in'. Path id = the agent's connector id. */
function msgTwilioHook_(conn) {
  if (!conn || conn.deleted === '1') return '';
  var base = props_().getProperty('MSG_TWILIO_HOOK_BASE') || ((props_().getProperty('MSG_RELAY_URL') || '').replace(/\/+$/, '') ? (props_().getProperty('MSG_RELAY_URL') || '').replace(/\/+$/, '') + '/twilio/in' : '');
  return base ? base.replace(/\/+$/, '') + '/' + conn.id : '';
}
function msgSummary_(c) {
  var rs = all_('MsgRecipients').filter(function (r) { return r.campaignId === c.id; });
  return { id: c.id, name: c.name, channel: c.channel, provider: c.provider, status: c.status, approvedAt: c.approvedAt || '', createdAt: c.createdAt, total: rs.length, done: rs.filter(function (r) { return { user_confirmed_sent: 1, sent: 1, delivered: 1, failed: 1, skipped: 1, canceled: 1 }[r.status]; }).length };
}
MSG_ACTIONS.msgClient = function (ctx) {
  msgReady_();
  var c = msgLoad_(ctx, ctx.body.clientId || ctx.body.id);
  var logs = all_('MsgLogs').filter(function (n) { return n.clientId === c.id && (n.userId === ctx.user.id || crmIsAdmin_(ctx)); });
  logs.sort(function (a, b) { return String(a.createdAt).localeCompare(String(b.createdAt)); });
  var x = msgExtra_(c.id);
  return { extra: { company: x.company || '', smsConsent: x.smsConsent || 'unknown', emailConsent: x.emailConsent || 'unknown', smsOptOut: msgOn_(x.smsOptOut), emailOptOut: msgOn_(x.emailOptOut) }, logs: logs, canSend: c.ownerId === ctx.user.id };
};
MSG_ACTIONS.msgSaveClient = function (ctx) {
  msgReady_();
  var c = msgLoad_(ctx, ctx.body.clientId);
  msgSenderOnly_(ctx, c);
  var x = msgExtra_(c.id), p = ctx.body.extra || {};
  if (p.company !== undefined) x.company = crmLine_(p.company).slice(0, 80);
  ['sms', 'email'].forEach(function (ch) {
    var key = ch + 'Consent';
    if (p[key] && ['unknown', 'yes', 'no'].indexOf(p[key]) >= 0 && p[key] !== x[key]) { x[key] = p[key]; x[ch + 'Source'] = 'agent'; x[ch + 'At'] = nowIso_(); }
    if (p[ch + 'OptOut'] !== undefined) {
      x[ch + 'OptOut'] = p[ch + 'OptOut'] ? '1' : '';
      var addr = ch === 'email' ? c.email : c.phone;
      if (msgOn_(x[ch + 'OptOut'])) msgSuppress_(ctx.user.id, ch, addr, 'manual_opt_out'); else msgClearSup_(ctx.user.id, ch, addr);
    }
  });
  msgSaveExtra_(x);
  msgGen_(ctx.user.id, true);
  return { extra: MSG_ACTIONS.msgClient(ctx).extra };
};
function msgDirect_(ctx, channel) {
  var b = ctx.body, c = msgLoad_(ctx, b.clientId);
  msgSenderOnly_(ctx, c);
  if (b.confirmed !== true) fail_('Confirm the send before it is saved.');
  var x = msgExtra_(c.id);
  if (channel === 'sms' && msgOn_(x.smsOptOut)) fail_('This person is opted out of text.');
  if (channel === 'email' && msgOn_(x.emailOptOut)) fail_('This person is opted out of email.');
  var fields = msgPerson_(c, x);
  var body = msgFill_(b.body, fields, b.fallbacks || {});
  var subject = msgFill_(b.subject || '', fields, b.fallbacks || {});
  if (!body.ok || (channel === 'email' && b.subject && !subject.ok)) fail_('Fill in every blank before sending.');
  if (!String(body.text).trim()) fail_('Write a message first.');
  var address = channel === 'email' ? msgMail_(c.email) : msgE164_(c.phone);
  if (!address) fail_(channel === 'email' ? 'Add an email address first.' : 'Add a mobile number first.');
  if (msgSuppressed_(ctx.user.id, channel, address)) fail_(channel === 'email' ? 'This person is opted out of email.' : 'This person is opted out of text.');
  return { c: c, body: body, subject: subject, address: address };
}
MSG_ACTIONS.msgLog = function (ctx) {
  msgReady_(); msgPhase_('native');
  var d = msgDirect_(ctx, ctx.body.channel === 'email' ? 'email' : 'sms');
  var channel = ctx.body.channel === 'email' ? 'email' : 'sms';
  var row = msgLogRow_({ userId: ctx.user.id, clientId: d.c.id, campaignId: '', channel: channel, method: 'native_device', address: d.address, subject: d.subject.text, body: d.body.text, status: 'user_confirmed_sent', sentAt: nowIso_() });
  msgActivity_(ctx, d.c, channel, 'user_confirmed_sent', d.subject.text, d.body.text);
  return { log: row };
};
MSG_ACTIONS.msgSendTwilio = function (ctx) {
  msgReady_(); msgPhase_('twilio');
  var d = msgDirect_(ctx, 'sms'), conn = msgConn_(ctx.user.id, 'twilio');
  if (!conn || !msgOn_(conn.enabled)) fail_('Turn on your Twilio account first.');
  var res = msgTwilioSend_(conn, msgSecret_(conn), d.address, d.body.text);
  var row = msgLogRow_({ userId: ctx.user.id, clientId: d.c.id, channel: 'sms', method: 'twilio_byo', address: d.address, subject: '', body: d.body.text, status: 'sent', extId: res.sid || '', sentAt: nowIso_() });
  msgActivity_(ctx, d.c, 'sms', 'sent', '', d.body.text);
  return { log: row };
};
MSG_ACTIONS.msgSendEmail = function (ctx) {
  msgReady_(); msgPhase_('email');
  var d = msgDirect_(ctx, 'email'), conn = msgConn_(ctx.user.id, 'email');
  if (!conn || !msgOn_(conn.enabled)) fail_('Connect your mailbox first.');
  var cfg = conn.config || {};
  if (!String(d.subject.text).trim()) fail_('Add a subject first.');
  msgCapCheck_(ctx.user.id, cfg);
  var res = msgRelaySend_(conn, msgSecret_(conn), { to: d.address, from: conn.sender, fromName: cfg.fromName || '', subject: d.subject.text, text: d.body.text + msgFooter_(msgUnsubUrl_(ctx, d.address)) });
  var row = msgLogRow_({ userId: ctx.user.id, clientId: d.c.id, channel: 'email', method: 'email_connector', address: d.address, subject: d.subject.text, body: d.body.text, status: 'sent', extId: res.id || '', sentAt: nowIso_() });
  msgActivity_(ctx, d.c, 'email', 'sent', d.subject.text, d.body.text);
  return { log: row };
};
MSG_ACTIONS.msgSaveTemplate = function (ctx) {
  msgReady_(); msgPhase_('bulk');
  var b = ctx.body, t = null;
  if (b.id) { t = get_('MsgTemplates', b.id); if (!t || t.userId !== ctx.user.id) fail_('Template not found.', 'NOT_FOUND'); }
  var name = crmLine_(b.name).slice(0, 60); if (!name) fail_('Name the template.');
  var row = { channel: b.channel === 'email' ? 'email' : 'sms', name: name, subject: String(b.subject || '').slice(0, 200), body: String(b.body || '').slice(0, 5000), deleted: '', updatedAt: nowIso_() };
  if (!t) t = insert_('MsgTemplates', Object.assign({ id: newId_('MT'), userId: ctx.user.id, createdAt: nowIso_() }, row));
  else update_('MsgTemplates', t, row);
  return { template: t };
};
MSG_ACTIONS.msgDeleteTemplate = function (ctx) {
  msgReady_();
  var t = get_('MsgTemplates', String(ctx.body.id || ''));
  if (!t || t.userId !== ctx.user.id) fail_('Template not found.', 'NOT_FOUND');
  update_('MsgTemplates', t, { deleted: '1' });
  return {};
};
function msgEligible_(ctx, body) {
  var channel = body.channel === 'email' ? 'email' : 'sms';
  var list = msgOwnClients_(ctx);
  if (body.includeIds && body.includeIds.length) list = list.filter(function (c) { return body.includeIds.indexOf(c.id) >= 0; });
  if (body.groupIds && msgList_(body.groupIds).length) {
    var want = {};
    msgList_(body.groupIds).forEach(function (id) { want[id] = 1; });
    all_('CRM_Groups').forEach(function (g) { if (g.deleted !== '1' && (want[g.id] || want[g.name])) { want[g.id] = 1; want[g.name] = 1; } });
    list = list.filter(function (c) { return msgList_(c.groups).some(function (g) { return want[g]; }); });
  }
  if (body.types && body.types.length) list = list.filter(function (c) { return body.types.indexOf(c.type) >= 0; });
  if (body.statuses && body.statuses.length) list = list.filter(function (c) { return body.statuses.indexOf(c.status) >= 0; });
  if (body.tags && body.tags.length) list = list.filter(function (c) { return msgList_(c.tags).some(function (t) { return body.tags.some(function (w) { return String(w).toLowerCase() === t.toLowerCase(); }); }); });
  var seen = {}, eligible = [], excluded = [];
  list.forEach(function (c) {
    if (seen[c.id]) return; seen[c.id] = 1;
    var x = msgExtra_(c.id), name = crmName_(c) || 'Client';
    if (body.excludeIds && body.excludeIds.indexOf(c.id) >= 0) { excluded.push({ id: c.id, name: name, reason: 'Excluded' }); return; }
    var address = channel === 'email' ? msgMail_(c.email) : msgE164_(c.phone);
    if (!address) { excluded.push({ id: c.id, name: name, reason: channel === 'email' ? 'No email' : 'No mobile' }); return; }
    if ((channel === 'email' ? msgOn_(x.emailOptOut) : msgOn_(x.smsOptOut)) || msgSuppressed_(ctx.user.id, channel, address)) { excluded.push({ id: c.id, name: name, reason: 'Opted out' }); return; }
    if (body.bulk !== false && (channel === 'email' ? x.emailConsent : x.smsConsent) !== 'yes') { excluded.push({ id: c.id, name: name, reason: 'No consent' }); return; }
    eligible.push({ id: c.id, name: name, address: address, client: c, extra: x });
  });
  return { eligible: eligible, excluded: excluded };
}
function msgUnsubUrl_(ctx, email) {
  var tok = bytesToB64_(Utilities.newBlob(JSON.stringify({ u: ctx.user.id, e: msgMail_(email), exp: Date.now() + 400 * 86400000 })).getBytes());
  var sig = bytesToB64_(msgHmacBytes_(tok, msgKey_()));
  return String(props_().getProperty('MSG_PUBLIC_URL') || TC.APP_URL) + '#/unsub/' + tok + '.' + sig;
}
function msgReadUnsub_(token) {
  var p = String(token || '').split('.');
  if (p.length !== 2 || bytesToB64_(msgHmacBytes_(p[0], msgKey_())) !== p[1]) return null;
  var data; try { data = JSON.parse(Utilities.newBlob(Utilities.base64DecodeWebSafe(p[0])).getDataAsString()); } catch (e) { return null; }
  if (!data || Number(data.exp) < Date.now()) return null;
  return data;
}
function msgScriptCache_() {
  if (typeof CacheService === 'undefined') return null;
  try { return CacheService.getScriptCache(); } catch (e) { return null; }
}
function msgGen_(userId, bump) {
  var cache = msgScriptCache_(), k = 'mg:' + userId, n = '0';
  if (cache) { try { n = cache.get(k) || '0'; } catch (e) { n = '0'; } }
  if (bump) {
    n = String((Number(n) || 0) + 1);
    if (cache) { try { cache.put(k, n, 21600); } catch (e2) {} }
  }
  return n;
}
function msgCountKey_(ctx, b) {
  return 'pv:' + ctx.user.id + ':' + msgGen_(ctx.user.id, false) + ':' + (b.channel === 'email' ? 'e' : 's') + ':' + msgList_(b.groupIds || []).slice().sort().join('|');
}
function msgSlim_(pack) {
  return {
    rows: [],
    count: pack.eligible.length,
    people: pack.eligible.map(function (p) {
      return { id: p.id, name: p.name, firstName: p.client.firstName || '', lastName: p.client.lastName || '', company: (p.extra && p.extra.company) || '' };
    }),
    excluded: pack.excluded.slice(0, 8).map(function (x) { return { id: x.id, name: x.name, reason: x.reason }; }),
    excludedCount: pack.excluded.length
  };
}
MSG_ACTIONS.msgPreview = function (ctx) {
  msgReady_(); msgPhase_('bulk');
  var b = ctx.body;
  if (b.countsOnly) {
    var cache = msgScriptCache_(), key = msgCountKey_(ctx, b), hit = '';
    if (cache) { try { hit = cache.get(key) || ''; } catch (e) { hit = ''; } }
    if (hit) { try { return JSON.parse(hit); } catch (e2) {} }
    var slim = msgSlim_(msgEligible_(ctx, b));
    if (cache) {
      var raw = JSON.stringify(slim);
      if (raw.length < 90000) { try { cache.put(key, raw, 120); } catch (e3) {} }
    }
    return slim;
  }
  var pack = msgEligible_(ctx, b), fb = b.fallbacks || {};
  var rows = pack.eligible.map(function (p) {
    var fields = msgPerson_(p.client, p.extra);
    var msg = msgFill_(b.body || '', fields, fb);
    var sub = msgFill_(b.subject || '', fields, fb);
    var text = msg.text + (b.channel === 'email' && b.bulk !== false ? msgFooter_(msgUnsubUrl_(ctx, p.address)) : '');
    return { id: p.id, name: p.name, address: p.address, subject: sub.text, body: text, missing: msg.missing.concat(b.channel === 'email' ? sub.missing : []), ok: msg.ok && (b.channel !== 'email' || !b.subject || sub.ok) };
  });
  return { rows: rows, excluded: pack.excluded.slice(0, 20), excludedCount: pack.excluded.length, gsm: msgGsm_((rows[0] && rows[0].body) || b.body || '') };
};
function msgCamp_(ctx, id) {
  var c = get_('MsgCampaigns', String(id || ''));
  if (!c || c.userId !== ctx.user.id) fail_('Campaign not found.', 'NOT_FOUND');
  return c;
}
MSG_ACTIONS.msgSaveCampaign = function (ctx) {
  msgReady_(); msgPhase_('bulk');
  var b = ctx.body, c = b.id ? msgCamp_(ctx, b.id) : null;
  if (c && (c.status === 'running' || c.status === 'paused' || c.status === 'completed')) fail_('This campaign is already sending.');
  if (c && c.status === 'approved') {
    c.status = 'draft'; c.approvedAt = '';
    all_('MsgRecipients').forEach(function (r) { if (r.campaignId === c.id && r.status === 'pending') update_('MsgRecipients', r, { status: 'canceled' }); });
  }
  var row = { name: crmLine_(b.name || 'Campaign').slice(0, 80) || 'Campaign', channel: b.channel === 'email' ? 'email' : 'sms', provider: b.provider || 'native_device', subject: b.subject || '', body: b.body || '', fallbacks: b.fallbacks || {}, filter: { groupIds: b.groupIds || [], types: b.types || [], statuses: b.statuses || [], tags: b.tags || [], includeIds: b.includeIds || [], excludeIds: b.excludeIds || [] }, updatedAt: nowIso_() };
  if (!c) c = insert_('MsgCampaigns', Object.assign({ id: newId_('MC'), userId: ctx.user.id, status: 'draft', createdAt: nowIso_() }, row));
  else update_('MsgCampaigns', c, row);
  return { campaign: c };
};
MSG_ACTIONS.msgApprove = function (ctx) {
  msgReady_(); msgPhase_('bulk');
  var c = msgCamp_(ctx, ctx.body.id);
  if (c.status !== 'draft') fail_('Approve the campaign once, from a draft.');
  if (!String(c.body || '').trim()) fail_('Write a message first.');
  if (c.provider === 'twilio_byo') {
    msgPhase_('twilio');
    var tw = msgConn_(ctx.user.id, 'twilio');
    if (!tw || !msgOn_(tw.enabled)) fail_('Turn on your Twilio account first.');
    if (!tw.config || !tw.config.a2p) fail_('Confirm your Twilio campaign is registered first.');
  }
  if (c.provider === 'email_connector') {
    msgPhase_('email');
    var em = msgConn_(ctx.user.id, 'email');
    if (!em || !msgOn_(em.enabled)) fail_('Connect your mailbox first.');
  }
  var filter = c.filter || {};
  var prev = MSG_ACTIONS.msgPreview({ user: ctx.user, role: ctx.role, body: Object.assign({ channel: c.channel, bulk: true, body: c.body, subject: c.subject, fallbacks: c.fallbacks || {} }, filter) });
  if (!prev.rows.length) fail_('Nobody is eligible.');
  if (prev.rows.some(function (r) { return !r.ok; })) fail_('Fill every blank before approving.');
  prev.rows.forEach(function (r) {
    insert_('MsgRecipients', { id: newId_('MR'), campaignId: c.id, clientId: r.id, address: r.address, subject: r.subject, body: r.body, status: 'pending', extId: '', error: '', createdAt: nowIso_(), updatedAt: nowIso_() });
  });
  update_('MsgCampaigns', c, { status: 'approved', approvedAt: nowIso_(), updatedAt: nowIso_(), nextAt: '' });
  return { campaign: msgSummary_(c) };
};
MSG_ACTIONS.msgCampaign = function (ctx) {
  msgReady_();
  var c = msgCamp_(ctx, ctx.body.id);
  return { campaign: c, summary: msgSummary_(c), recipients: all_('MsgRecipients').filter(function (r) { return r.campaignId === c.id; }) };
};
function msgCurrent_(id) {
  var rs = all_('MsgRecipients').filter(function (r) { return r.campaignId === id; }), i;
  for (i = 0; i < rs.length; i++) if (rs[i].status === 'pending') return rs[i];
  return null;
}
function msgWriteSend_(ctx, c, r, status) {
  msgLogRow_({ userId: ctx.user.id, clientId: r.clientId, campaignId: c.id, channel: c.channel, method: c.provider === 'twilio_byo' ? 'twilio_byo' : c.provider === 'email_connector' ? 'email_connector' : 'native_device', address: r.address, subject: r.subject, body: r.body, status: status, extId: r.extId || '', error: r.error || '', sentAt: nowIso_() });
  var client = get_('CRM_Clients', r.clientId);
  if (client) msgActivity_(ctx, client, c.channel, status, r.subject, r.body);
}
MSG_ACTIONS.msgCampaignAct = function (ctx) {
  msgReady_();
  var c = msgCamp_(ctx, ctx.body.id), op = ctx.body.op;
  if (op === 'start') { if (c.status !== 'approved' && c.status !== 'paused') fail_('Approve the campaign first.'); update_('MsgCampaigns', c, { status: 'running' }); if (c.provider !== 'native_device') msgPump_(ctx, c, 1); }
  else if (op === 'pause') { if (c.status !== 'running') fail_('The campaign is not running.'); update_('MsgCampaigns', c, { status: 'paused' }); }
  else if (op === 'cancel') {
    update_('MsgCampaigns', c, { status: 'canceled' });
    all_('MsgRecipients').forEach(function (r) { if (r.campaignId === c.id && (r.status === 'pending' || r.status === 'send_initiated')) update_('MsgRecipients', r, { status: 'canceled', updatedAt: nowIso_() }); });
  } else if (op === 'skip' || op === 'confirm') {
    if (c.status !== 'running') fail_('Start the campaign first.');
    var r = msgCurrent_(c.id);
    if (!r) update_('MsgCampaigns', c, { status: 'completed' });
    else if (op === 'skip') { update_('MsgRecipients', r, { status: 'skipped', updatedAt: nowIso_() }); msgWriteSend_(ctx, c, r, 'skipped'); }
    else {
      if (c.provider !== 'native_device') fail_('This campaign sends on its own.');
      if (ctx.body.confirmed !== true) fail_('Confirm the send before it is saved.');
      update_('MsgRecipients', r, { status: 'user_confirmed_sent', confirmedAt: nowIso_(), updatedAt: nowIso_() });
      msgWriteSend_(ctx, c, r, 'user_confirmed_sent');
    }
    if (!msgCurrent_(c.id) && c.status === 'running') update_('MsgCampaigns', c, { status: 'completed' });
  } else if (op === 'refresh') {
    if (c.provider !== 'native_device' && c.status === 'running') msgPump_(ctx, c, 1);
  } else fail_('Unknown step.');
  return MSG_ACTIONS.msgCampaign(ctx);
};
function msgPump_(ctx, c, limit) {
  var conn = c.provider === 'twilio_byo' ? msgConn_(ctx.user.id, 'twilio') : msgConn_(ctx.user.id, 'email');
  var cfg = (conn && conn.config) || {}, gap = cfg.gapSec != null ? Number(cfg.gapSec) : (c.provider === 'twilio_byo' ? 2 : 8), n = 0;
  while (n < limit) {
    if (c.nextAt && Date.now() < Number(c.nextAt)) break;
    var r = msgCurrent_(c.id); if (!r) { update_('MsgCampaigns', c, { status: 'completed' }); break; }
    var x = msgExtra_(r.clientId);
    if ((c.channel === 'sms' && msgOn_(x.smsOptOut)) || (c.channel === 'email' && msgOn_(x.emailOptOut)) || msgSuppressed_(ctx.user.id, c.channel, r.address)) {
      update_('MsgRecipients', r, { status: 'skipped', error: 'Opted out', updatedAt: nowIso_() }); msgWriteSend_(ctx, c, r, 'skipped'); continue;
    }
    if (c.provider === 'email_connector') { try { msgCapCheck_(ctx.user.id, cfg); } catch (capErr) { update_('MsgCampaigns', c, { status: 'paused' }); break; } }
    update_('MsgRecipients', r, { status: 'send_initiated', updatedAt: nowIso_() });
    try {
      var res = c.provider === 'twilio_byo' ? msgTwilioSend_(conn, msgSecret_(conn), r.address, r.body) : msgRelaySend_(conn, msgSecret_(conn), { to: r.address, from: conn.sender, fromName: cfg.fromName || '', subject: r.subject, text: r.body });
      update_('MsgRecipients', r, { status: 'sent', extId: (res && (res.sid || res.id)) || '', updatedAt: nowIso_() });
      msgWriteSend_(ctx, c, r, 'sent');
    } catch (e) {
      update_('MsgRecipients', r, { status: 'failed', error: e.message || 'Send failed', updatedAt: nowIso_() });
      msgWriteSend_(ctx, c, r, 'failed');
    }
    update_('MsgCampaigns', c, { nextAt: String(Date.now() + gap * 1000) });
    n++;
  }
}
function msgCronRun_() {
  CTX = CTX || { body: {}, user: null, cache: {} };
  msgReady_();
  all_('MsgCampaigns').filter(function (c) { return c.status === 'running' && c.provider !== 'native_device'; }).forEach(function (c) {
    var user = get_('Users', c.userId);
    if (!user) return;
    msgPump_({ user: user, role: 'agent', body: {} }, c, 3);
  });
}
MSG_ACTIONS.msgSaveConnector = function (ctx) {
  msgReady_();
  var b = ctx.body, channel = b.channel === 'email' ? 'email' : 'twilio';
  msgPhase_(channel === 'email' ? 'email' : 'twilio');
  var c = msgConn_(ctx.user.id, channel), cfg = b.config || {};
  var sender = channel === 'email' ? msgMail_(b.sender) : msgE164_(b.sender);
  var nextSecret = b.secret ? String(b.secret) : msgSecret_(c);
  if (b.enabled && channel === 'email' && !sender) fail_('Enter the mailbox address.');
  if (b.enabled && channel === 'twilio' && !sender && !cfg.serviceSid) fail_('Enter the Twilio number or Messaging Service.');
  if (b.enabled && !nextSecret) fail_(channel === 'email' ? 'Enter the app password.' : 'Enter the auth token.');
  var row = { enabled: b.enabled ? '1' : '', label: crmLine_(b.label).slice(0, 60), sender: sender, config: cfg, updatedAt: nowIso_(), status: b.enabled ? 'saved' : 'off', deleted: '' };
  if (b.secret) row.secret = msgSeal_(String(b.secret));
  if (!c) c = insert_('MsgConnectors', Object.assign({ id: newId_('MX'), userId: ctx.user.id, channel: channel, createdAt: nowIso_() }, row));
  else update_('MsgConnectors', c, row);
  return { connector: msgPub_(c) };
};
MSG_ACTIONS.msgTestConnector = function (ctx) {
  msgReady_();
  var channel = ctx.body.channel === 'email' ? 'email' : 'twilio';
  var c = msgConn_(ctx.user.id, channel);
  if (!c) fail_('Save the connection first.');
  var sec = msgSecret_(c);
  var to = '';
  if (channel === 'twilio') { to = msgE164_(ctx.body.to || c.sender); msgTwilioSend_(c, sec, to, 'ENESMA test'); }
  else {
    to = msgMail_(ctx.body.to || ctx.user.email);
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(to)) fail_('Check the test email address.');
    msgRelaySend_(c, sec, { to: to, from: c.sender, fromName: (c.config && c.config.fromName) || '', subject: 'ENESMA mailbox test', text: 'This is a test from the ENESMA Transaction Center. Your mailbox is connected.' });
  }
  update_('MsgConnectors', c, { status: 'tested', verifiedAt: nowIso_() });
  return { connector: msgPub_(c), to: to };
};
MSG_ACTIONS.msgDeleteConnector = function (ctx) {
  msgReady_();
  var c = get_('MsgConnectors', String(ctx.body.id || ''));
  if (!c || c.userId !== ctx.user.id) fail_('Connection not found.', 'NOT_FOUND');
  update_('MsgConnectors', c, { deleted: '1', enabled: '', secret: '' });
  return {};
};
MSG_ACTIONS.msgSetPhases = function (ctx) {
  if (!crmIsAdmin_(ctx)) fail_('Admins only.', 'FORBIDDEN');
  var p = props_(), b = ctx.body.phases || {};
  if (b.native !== undefined) p.setProperty('MSG_PHASE_NATIVE', b.native ? '1' : '0');
  if (b.bulk !== undefined) p.setProperty('MSG_PHASE_BULK', b.bulk ? '1' : '0');
  if (b.twilio !== undefined) p.setProperty('MSG_PHASE_TWILIO', b.twilio ? '1' : '0');
  if (b.email !== undefined) p.setProperty('MSG_PHASE_EMAIL', b.email ? '1' : '0');
  return { phases: msgPhases_() };
};
MSG_ACTIONS.msgUnsubscribe = function (ctx) {
  msgReady_();
  var data = msgReadUnsub_(ctx.body.token);
  if (!data) fail_('This unsubscribe link is not valid.');
  msgSuppress_(data.u, 'email', data.e, 'email_unsubscribe');
  all_('CRM_Clients').forEach(function (c) {
    if (c.deleted !== '1' && c.ownerId === data.u && msgMail_(c.email) === msgMail_(data.e)) {
      var x = msgExtra_(c.id); x.emailOptOut = '1'; msgSaveExtra_(x);
    }
  });
  msgGen_(data.u, true);
  return { ok: true };
};
function msgTwilioSend_(conn, token, to, body) {
  var cfg = conn.config || {}, sid = cfg.accountSid;
  if (!sid || !token) fail_('Enter the Twilio Account SID and auth token.');
  var payload = { To: to, Body: body };
  if (cfg.serviceSid) payload.MessagingServiceSid = cfg.serviceSid; else payload.From = msgE164_(conn.sender);
  var res = UrlFetchApp.fetch('https://api.twilio.com/2010-04-01/Accounts/' + encodeURIComponent(sid) + '/Messages.json', {
    method: 'post', muteHttpExceptions: true,
    headers: { Authorization: 'Basic ' + Utilities.base64Encode(sid + ':' + token) },
    payload: payload
  });
  var json = {}; try { json = JSON.parse(res.getContentText() || '{}'); } catch (e) {}
  if (res.getResponseCode() >= 300) fail_(json.message || 'Twilio did not accept the message.', 'UPSTREAM');
  return { sid: json.sid || '', status: json.status || 'queued' };
}
/* Daily cap per agent mailbox (config.dailyCap, default 100): mailbox sends in the last 24 hours. */
function msgCapCheck_(userId, cfg) {
  var cap = Number(cfg && cfg.dailyCap) || 100, since = Date.now() - 86400000;
  var n = all_('MsgLogs').filter(function (l) {
    return l.userId === userId && l.method === 'email_connector' && l.status === 'sent' && l.sentAt && Date.parse(l.sentAt) >= since;
  }).length;
  if (n >= cap) fail_('Daily mailbox limit reached (' + cap + '). Try again tomorrow.');
}
/* From name falls back to the agent's CRM profile name. */
function msgUserName_(userId) {
  var u = userId ? get_('Users', userId) : null;
  if (!u) return '';
  return String(u.name || ((u.firstName || '') + ' ' + (u.lastName || ''))).replace(/[\r\n"]+/g, ' ').trim().slice(0, 80);
}
function msgRelaySend_(conn, password, mail) {
  var key = props_().getProperty('MSG_RELAY_KEY'), url = props_().getProperty('MSG_RELAY_URL');
  if (!key || !url) fail_('Mailbox sending is not configured. Use Open Mail on the phone.', 'SETUP');
  var cfg = conn.config || {}, port = Number(cfg.port) === 587 ? 587 : 465;
  var body = { ts: String(Date.now()), host: cfg.host || '', port: String(port), secure: port === 587 ? 'starttls' : 'tls', username: conn.sender, from: mail.from, fromName: mail.fromName || msgUserName_(conn.userId), to: mail.to, subject: mail.subject || '', text: mail.text || '', password: password };
  body.sig = msgRelaySig_(msgCanon_(body));
  var res = UrlFetchApp.fetch(url, { method: 'post', muteHttpExceptions: true, contentType: 'application/json', payload: JSON.stringify(body) });
  var json = {}; try { json = JSON.parse(res.getContentText() || '{}'); } catch (e2) {}
  if (res.getResponseCode() >= 300 || !json.ok) fail_(json.error || 'The mailbox did not accept the message.', 'UPSTREAM');
  return { id: json.id || '' };
}

/* Inbound text from Twilio, forwarded by the relay Worker. Public action: add msgTwilioInbound to PUBLIC_ACTIONS in Code.gs.
   Two checks: the relay HMAC (MSG_RELAY_KEY) and Twilio's own X-Twilio-Signature with the agent's auth token. */
var MSG_STOP_ = { stop: 1, stopall: 1, unsubscribe: 1, cancel: 1, end: 1, quit: 1, optout: 1, revoke: 1 };
var MSG_START_ = { start: 1, unstop: 1 };
function msgTwilioSigOk_(url, params, token, sig) {
  var data = String(url);
  Object.keys(params).sort().forEach(function (k) { data += k + String(params[k]); });
  var mac = Utilities.computeHmacSignature(Utilities.MacAlgorithm.HMAC_SHA_1, data, String(token), Utilities.Charset.UTF_8);
  var want = Utilities.base64Encode(mac), got = String(sig || ''), n = want.length === got.length ? 0 : 1, i;
  for (i = 0; i < want.length && i < got.length; i++) n |= want.charCodeAt(i) ^ got.charCodeAt(i);
  return n === 0;
}
MSG_ACTIONS.msgTwilioInbound = function (ctx) {
  CTX = CTX || { body: {}, user: null, cache: {} };
  msgReady_();
  var b = ctx.body || {}, key = props_().getProperty('MSG_RELAY_KEY');
  if (!key || !b.sig || Math.abs(Date.now() - Number(b.ts)) > 5 * 60 * 1000) fail_('Rejected.', 'AUTH');
  var canon = [b.ts, b.hook, b.url, b.twSig, b.params].map(function (v) { return v == null ? '' : String(v); }).join('\n');
  if (msgRelaySig_(canon) !== String(b.sig)) fail_('Rejected.', 'AUTH');
  var conn = get_('MsgConnectors', String(b.hook || ''));
  if (!conn || conn.channel !== 'twilio' || conn.deleted === '1') fail_('Rejected.', 'AUTH');
  var params = {}; try { params = JSON.parse(b.params || '{}'); } catch (e) { fail_('Rejected.', 'AUTH'); }
  var cfg = conn.config || {};
  if (cfg.accountSid && params.AccountSid !== cfg.accountSid) fail_('Rejected.', 'AUTH');
  if (!msgTwilioSigOk_(b.url, params, msgSecret_(conn), b.twSig)) fail_('Rejected.', 'AUTH');
  var sid = String(params.MessageSid || params.SmsSid || '');
  if (sid && all_('MsgLogs').some(function (l) { return l.extId === sid; })) return { ok: true, dup: true };
  var from = msgE164_(params.From), text = String(params.Body || '').slice(0, 2000), userId = conn.userId;
  var user = get_('Users', userId); if (!user) return { ok: true };
  var actx = { user: user, role: 'agent', body: {} };
  var client = all_('CRM_Clients').filter(function (c) { return c.deleted !== '1' && c.ownerId === userId && from && msgE164_(c.phone) === from; })[0] || null;
  var word = text.trim().toLowerCase().replace(/[^a-z]/g, '');
  if (client && MSG_STOP_[word]) { var x = msgExtra_(client.id); x.smsOptOut = '1'; msgSaveExtra_(x); msgSuppress_(userId, 'sms', from, 'sms_stop'); }
  if (client && MSG_START_[word]) { var y = msgExtra_(client.id); y.smsOptOut = ''; msgSaveExtra_(y); msgClearSup_(userId, 'sms', from); }
  msgLogRow_({ userId: userId, clientId: client ? client.id : '', campaignId: '', channel: 'sms', method: 'twilio_inbound', address: from, subject: '', body: text, status: 'received', extId: sid, sentAt: nowIso_() });
  if (client && typeof crmAddNoteRow_ === 'function') crmAddNoteRow_(actx, client, 'Text received' + (MSG_STOP_[word] ? ' (opted out)' : '') + '\n' + text.slice(0, 240));
  if (typeof audit_ === 'function') audit_('msg_received', '', '', { clientId: client ? client.id : '', channel: 'sms' });
  msgGen_(userId, true);
  return { ok: true };
};

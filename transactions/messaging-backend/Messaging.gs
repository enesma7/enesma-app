/**
 * ENESMA CRM messaging. Paste this file into the EXISTING Transaction Center
 * Apps Script project. Do not create a second project. See APPLY.md.
 *
 * New tabs only. Nothing is deleted or rewritten.
 */
var MSG_ACTIONS_ = {
  msgBoot: msgBoot_, msgClient: msgClient_, msgSaveClient: msgSaveClient_, msgLog: msgLog_,
  msgSendTwilio: msgSendTwilio_, msgSendEmail: msgSendEmail_, msgSaveTemplate: msgSaveTemplate_,
  msgDeleteTemplate: msgDeleteTemplate_, msgPreview: msgPreview_, msgSaveCampaign: msgSaveCampaign_,
  msgApprove: msgApprove_, msgCampaign: msgCampaign_, msgCampaignAct: msgCampaignAct_,
  msgSaveConnector: msgSaveConnector_, msgTestConnector: msgTestConnector_, msgDeleteConnector: msgDeleteConnector_,
  msgSetPhases: msgSetPhases_, msgUnsubscribe: msgUnsubscribe_, msgProcess: msgProcess_
};

function messagingOwns_(action) { return Object.prototype.hasOwnProperty.call(MSG_ACTIONS_, action); }
function messagingFeatures_() { return ['messaging', 'messaging_bulk', 'messaging_twilio', 'messaging_email']; }
function messagingDispatch_(action, body, user) {
  if (!messagingOwns_(action)) return undefined;
  if (action !== 'msgUnsubscribe') msgUser_(user);
  return MSG_ACTIONS_[action](body || {}, user || {});
}

function msgFail_(message, code) { var e = new Error(message); e.code = code || 'BAD_REQUEST'; throw e; }
function msgProps_() { return PropertiesService.getScriptProperties(); }
function msgNow_() { return new Date().toISOString(); }
function msgId_(p) { return p + Utilities.getUuid().replace(/-/g, '').slice(0, 10); }
function msgLock_(fn) {
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try { return fn(); } finally { lock.releaseLock(); }
}

function setupMessaging() {
  var ss = msgSs_();
  ['MsgExtra', 'MsgConnectors', 'MsgTemplates', 'MsgCampaigns', 'MsgRecipients', 'MsgLogs', 'MsgSuppression'].forEach(function (name) {
    var headers = {
      MsgExtra: ['clientId', 'company', 'smsConsent', 'smsSource', 'smsAt', 'emailConsent', 'emailSource', 'emailAt', 'smsOptOut', 'emailOptOut', 'updatedAt'],
      MsgConnectors: ['id', 'userId', 'channel', 'enabled', 'label', 'sender', 'secret', 'config', 'status', 'verifiedAt', 'deleted', 'createdAt', 'updatedAt'],
      MsgTemplates: ['id', 'userId', 'channel', 'name', 'subject', 'body', 'deleted', 'createdAt', 'updatedAt'],
      MsgCampaigns: ['id', 'userId', 'channel', 'provider', 'name', 'subject', 'body', 'fallbacks', 'filter', 'status', 'approvedAt', 'nextAt', 'createdAt', 'updatedAt'],
      MsgRecipients: ['id', 'campaignId', 'clientId', 'address', 'subject', 'body', 'status', 'extId', 'error', 'confirmedAt', 'deliveredAt', 'createdAt', 'updatedAt'],
      MsgLogs: ['id', 'userId', 'clientId', 'campaignId', 'channel', 'method', 'address', 'subject', 'body', 'status', 'extId', 'error', 'createdAt', 'sentAt'],
      MsgSuppression: ['id', 'userId', 'channel', 'address', 'reason', 'createdAt']
    }[name];
    var sh = ss.getSheetByName(name);
    if (!sh) sh = ss.insertSheet(name);
    if (sh.getLastRow() === 0) sh.appendRow(headers);
  });
  var p = msgProps_();
  if (!p.getProperty('MSG_ENC_KEY')) p.setProperty('MSG_ENC_KEY', Utilities.base64EncodeWebSafe(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, Utilities.getUuid() + Utilities.getUuid())));
  if (!p.getProperty('MSG_TOKEN_SECRET')) p.setProperty('MSG_TOKEN_SECRET', Utilities.getUuid() + Utilities.getUuid());
  ['MSG_PHASE_NATIVE', 'MSG_PHASE_BULK', 'MSG_PHASE_TWILIO', 'MSG_PHASE_EMAIL'].forEach(function (k) { if (p.getProperty(k) === null) p.setProperty(k, '1'); });
  if (!p.getProperty('MSG_PUBLIC_URL')) p.setProperty('MSG_PUBLIC_URL', 'https://app.enesmarealty.com/transactions/');
  var round = msgOpen_(msgSeal_('ok'));
  if (round !== 'ok') throw new Error('Messaging encryption check failed.');
  var triggers = ScriptApp.getProjectTriggers().filter(function (t) { return t.getHandlerFunction() === 'msgCron'; });
  if (!triggers.length) ScriptApp.newTrigger('msgCron').timeBased().everyMinutes(5).create();
  var found = '';
  try { found = msgClientSheet_().getName(); } catch (e) { found = e.message; }
  Logger.log('Messaging tabs are ready. Client sheet: ' + found + '. Deploy a NEW VERSION of the existing web app.');
  return { ok: true, clientSheet: found };
}
function msgCron() {
  try { msgCronRun_(); } catch (e) { console.error(e); }
}

function msgSs_() {
  var ss = null;
  try { ss = SpreadsheetApp.getActive(); } catch (e) {}
  if (!ss) {
    var id = msgProps_().getProperty('TC_SPREADSHEET_ID') || msgProps_().getProperty('SPREADSHEET_ID');
    if (!id) msgFail_('Set script property TC_SPREADSHEET_ID to the existing Transaction Center spreadsheet, then run setupMessaging.', 'SETUP');
    ss = SpreadsheetApp.openById(id);
  }
  return ss;
}
function msgSheet_(name) {
  var sh = msgSs_().getSheetByName(name);
  if (!sh) msgFail_('Run setupMessaging once in the script editor.', 'SETUP');
  return sh;
}
function msgHeaders_(sh) {
  var last = Math.max(sh.getLastColumn(), 1);
  var row = sh.getRange(1, 1, 1, last).getValues()[0];
  var map = {};
  row.forEach(function (h, i) { if (h) map[String(h)] = i; });
  return { row: row, map: map };
}
function msgAll_(name) {
  var sh = msgSheet_(name), h = msgHeaders_(sh);
  if (sh.getLastRow() < 2) return [];
  return sh.getRange(2, 1, sh.getLastRow() - 1, h.row.length).getValues().map(function (vals, n) {
    var o = { __row: n + 2 };
    h.row.forEach(function (k, i) { if (k) o[k] = vals[i]; });
    return o;
  });
}
function msgPut_(name, obj) {
  var sh = msgSheet_(name), h = msgHeaders_(sh);
  if (obj.__row) {
    var vals = h.row.map(function (k) { return k ? (obj[k] == null ? '' : obj[k]) : ''; });
    sh.getRange(obj.__row, 1, 1, vals.length).setValues([vals]);
    return obj;
  }
  var add = h.row.map(function (k) { return k ? (obj[k] == null ? '' : obj[k]) : ''; });
  sh.appendRow(add);
  obj.__row = sh.getLastRow();
  return obj;
}
function msgPhase_(key) {
  var on = msgProps_().getProperty('MSG_PHASE_' + key.toUpperCase()) !== '0';
  if (!on) msgFail_('That part of Messaging is turned off.', 'FORBIDDEN');
}
function msgPhases_() {
  var p = msgProps_();
  return { native: p.getProperty('MSG_PHASE_NATIVE') !== '0', bulk: p.getProperty('MSG_PHASE_BULK') !== '0', twilio: p.getProperty('MSG_PHASE_TWILIO') !== '0', email: p.getProperty('MSG_PHASE_EMAIL') !== '0' };
}
function msgUser_(u) {
  if (!u || !(u.id || u.userId) || u.active === false) msgFail_('Please sign in again.', 'AUTH');
  var role = u.role || (u.roles && u.roles[0]) || '';
  if (role !== 'admin' && role !== 'agent' && !(u.roles && u.roles.indexOf('agent') >= 0)) msgFail_('CRM is not available in this view.', 'FORBIDDEN');
  u.id = String(u.id || u.userId);
  return u;
}
function msgOffice_() { return { name: 'ENESMA Realty', address: '8311 Haven Ave #150, Rancho Cucamonga, CA 91730' }; }
function msgProviders_() {
  return {
    gmail: { label: 'Gmail', host: 'smtp.gmail.com', port: 465, secure: 'tls' },
    yahoo: { label: 'Yahoo', host: 'smtp.mail.yahoo.com', port: 465, secure: 'tls' },
    icloud: { label: 'iCloud', host: 'smtp.mail.me.com', port: 587, secure: 'starttls' },
    outlook: { label: 'Outlook', host: 'smtp-mail.outlook.com', port: 587, secure: 'starttls' },
    other: { label: 'Other', host: '', port: 465, secure: 'tls' }
  };
}

function msgKey_() { return msgProps_().getProperty('MSG_ENC_KEY'); }
function msgHmac_(msg, key) { return Utilities.computeHmacSha256Signature(String(msg), String(key)); }
function msgB64_(bytes) { return Utilities.base64EncodeWebSafe(bytes).replace(/=+$/, ''); }
function msgBytes_(b64) { return Utilities.base64DecodeWebSafe(String(b64 || '')); }
function msgXor_(text, nonceB64, key) {
  var data = Utilities.newBlob(String(text)).getBytes();
  var out = [], off = 0, counter = 0;
  while (off < data.length) {
    var block = msgHmac_(nonceB64 + ':' + counter, key);
    for (var i = 0; i < block.length && off < data.length; i++, off++) out.push((data[off] ^ block[i]) & 255);
    counter++;
  }
  return out;
}
function msgSeal_(plain) {
  var key = msgKey_();
  var nonce = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, Utilities.getUuid()).slice(0, 16);
  var nonceB64 = msgB64_(nonce);
  var cipher = msgXor_(plain, nonceB64, key);
  var cipherB64 = msgB64_(cipher);
  var mac = msgB64_(msgHmac_(nonceB64 + '.' + cipherB64, key));
  return nonceB64 + '.' + cipherB64 + '.' + mac;
}
function msgOpen_(token) {
  var p = String(token || '').split('.');
  if (p.length !== 3) return '';
  var key = msgKey_();
  if (msgB64_(msgHmac_(p[0] + '.' + p[1], key)) !== p[2]) return '';
  var data = msgBytes_(p[1]), out = [], off = 0, counter = 0;
  while (off < data.length) {
    var block = msgHmac_(p[0] + ':' + counter, key);
    for (var i = 0; i < block.length && off < data.length; i++, off++) out.push((data[off] ^ block[i]) & 255);
    counter++;
  }
  return Utilities.newBlob(out).getDataAsString();
}
function msgSign_(payload) {
  var body = msgB64_(Utilities.newBlob(JSON.stringify(payload)).getBytes());
  return body + '.' + msgB64_(msgHmac_(body, msgProps_().getProperty('MSG_TOKEN_SECRET')));
}
function msgRead_(token) {
  var p = String(token || '').split('.');
  if (p.length !== 2) return null;
  var secret = msgProps_().getProperty('MSG_TOKEN_SECRET');
  if (msgB64_(msgHmac_(p[0], secret)) !== p[1]) return null;
  var data; try { data = JSON.parse(Utilities.newBlob(msgBytes_(p[0])).getDataAsString()); } catch (e) { return null; }
  if (!data || Number(data.exp) < Date.now()) return null;
  return data;
}

function msgNormHead_(s) { return String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, ''); }
function msgClientSheet_() {
  var wanted = msgProps_().getProperty('MSG_CLIENT_SHEET');
  var ss = msgSs_(), sheets = ss.getSheets(), i, sh, heads, map, hit = null;
  for (i = 0; i < sheets.length; i++) {
    sh = sheets[i];
    if (sh.getName().indexOf('Msg') === 0) continue;
    if (wanted && sh.getName() !== wanted) continue;
    if (sh.getLastColumn() < 2) continue;
    heads = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0];
    map = {};
    heads.forEach(function (h, n) { map[msgNormHead_(h)] = n; });
    if ((map.id != null || map.clientid != null) && (map.firstname != null || map.first != null) && (map.phone != null || map.email != null) && (map.ownerid != null || map.agentid != null || map.owner != null)) { hit = sh; break; }
  }
  if (!hit) msgFail_('Could not find the client tab. Set script property MSG_CLIENT_SHEET to its exact tab name, then run setupMessaging again.', 'SETUP');
  return hit;
}
function msgCol_(map, names) { var i; for (i = 0; i < names.length; i++) if (map[names[i]] != null) return map[names[i]]; return -1; }
function msgCell_(row, i) { return i < 0 ? '' : row[i]; }
function msgList_(v) { return String(v || '').split(',').map(function (s) { return s.trim(); }).filter(Boolean); }
function msgClients_(user) {
  var sh = msgClientSheet_(), width = sh.getLastColumn();
  if (sh.getLastRow() < 2) return [];
  var heads = sh.getRange(1, 1, 1, width).getValues()[0], map = {};
  heads.forEach(function (h, n) { map[msgNormHead_(h)] = n; });
  var idI = msgCol_(map, ['id', 'clientid']), ownI = msgCol_(map, ['ownerid', 'agentid', 'owner']);
  var fnI = msgCol_(map, ['firstname', 'first']), lnI = msgCol_(map, ['lastname', 'last']);
  var phI = msgCol_(map, ['phone', 'mobile']), emI = msgCol_(map, ['email']);
  var tyI = msgCol_(map, ['type', 'clienttype']), stI = msgCol_(map, ['status']);
  var tgI = msgCol_(map, ['tags']), grI = msgCol_(map, ['groups']), delI = msgCol_(map, ['deleted']);
  return sh.getRange(2, 1, sh.getLastRow() - 1, width).getValues().map(function (row) {
    return {
      id: String(msgCell_(row, idI) || ''), ownerId: String(msgCell_(row, ownI) || ''),
      firstName: String(msgCell_(row, fnI) || ''), lastName: String(msgCell_(row, lnI) || ''),
      phone: String(msgCell_(row, phI) || ''), email: String(msgCell_(row, emI) || ''),
      type: String(msgCell_(row, tyI) || ''), status: String(msgCell_(row, stI) || ''),
      tags: msgList_(msgCell_(row, tgI)), groups: msgList_(msgCell_(row, grI)),
      deleted: /^(1|true|yes)$/i.test(String(msgCell_(row, delI) || ''))
    };
  }).filter(function (c) { return c.id && !c.deleted && (!user || c.ownerId === user.id); });
}
function msgClient_(id) {
  var all = msgClients_(null);
  // msgClients_ with null skips owner filter because !user is true... wait filter is (!user || owner). null user returns all. Good.
  var i; for (i = 0; i < all.length; i++) if (all[i].id === id) return all[i];
  return null;
}
function msgSee_(user, c) { return !!(c && (user.role === 'admin' || c.ownerId === user.id)); }
function msgDigits_(v) { var d = String(v || '').replace(/\D/g, ''); if (d.charAt(0) === '1' && d.length === 11) d = d.slice(1); return d; }
function msgE164_(v) { var d = msgDigits_(v); return d.length === 10 ? '+1' + d : ''; }
function msgEmail_(v) { return String(v || '').trim().toLowerCase(); }
function msgPerson_(c, extra) {
  var first = String(c.firstName || '').trim(), last = String(c.lastName || '').trim();
  return { first_name: first, last_name: last, full_name: [first, last].filter(Boolean).join(' '), company: String((extra && extra.company) || '').trim() };
}
function msgFill_(text, fields, fb) {
  var missing = [], seen = {}, keys = { first_name: 1, last_name: 1, full_name: 1, company: 1 };
  var out = String(text || '').replace(/\{\{\s*([a-z0-9_]+)\s*\}\}/gi, function (_, raw) {
    var k = raw.toLowerCase();
    if (!keys[k]) { if (!seen[k]) { missing.push(k); seen[k] = 1; } return ''; }
    var v = String((fields && fields[k]) || (fb && fb[k]) || '').trim();
    if (!v) { if (!seen[k]) { missing.push(k); seen[k] = 1; } return ''; }
    return v;
  });
  return { text: out, missing: missing, ok: !missing.length && out.indexOf('{{') < 0 };
}
function msgFooter_(unsub) { var o = msgOffice_(); return '\n\n—\n' + o.name + '\n' + o.address + '\nUnsubscribe: ' + (unsub || ''); }
function msgExtra_(id) {
  var rows = msgAll_('MsgExtra'), i;
  for (i = 0; i < rows.length; i++) if (String(rows[i].clientId) === String(id)) return msgExtraNorm_(rows[i]);
  return msgExtraNorm_({ clientId: id, smsConsent: 'unknown', emailConsent: 'unknown', smsOptOut: '', emailOptOut: '', company: '' });
}
function msgBool_(v) { return v === true || /^(1|true|yes)$/i.test(String(v || '')); }
function msgExtraNorm_(x) {
  x.smsConsent = x.smsConsent || 'unknown'; x.emailConsent = x.emailConsent || 'unknown';
  x.smsOptOut = msgBool_(x.smsOptOut); x.emailOptOut = msgBool_(x.emailOptOut); x.company = x.company || '';
  return x;
}
function msgSaveExtra_(x) {
  x.smsOptOut = x.smsOptOut ? '1' : ''; x.emailOptOut = x.emailOptOut ? '1' : ''; x.updatedAt = msgNow_();
  msgPut_('MsgExtra', x);
}
function msgJson_(v) { if (!v) return {}; if (typeof v === 'object') return v; try { return JSON.parse(v); } catch (e) { return {}; } }
function msgConns_(userId) { return msgAll_('MsgConnectors').filter(function (c) { return String(c.userId) === String(userId) && !msgBool_(c.deleted); }); }
function msgConn_(userId, channel) { var rows = msgConns_(userId), i; for (i = 0; i < rows.length; i++) if (cChannel_(rows[i]) === channel) return rows[i]; return null; }
function cChannel_(c) { return c.channel; }
function msgPub_(c) {
  if (!c) return null;
  var cfg = msgJson_(c.config);
  return { id: c.id, channel: c.channel, enabled: msgBool_(c.enabled), label: c.label || '', sender: c.sender || '', status: c.status || 'saved', verifiedAt: c.verifiedAt || '', config: { provider: cfg.provider || '', host: cfg.host || '', port: cfg.port || '', secure: cfg.secure || '', a2p: !!cfg.a2p, dailyCap: cfg.dailyCap || 100, gapSec: cfg.gapSec || 8, fromName: cfg.fromName || '', accountSid: cfg.accountSid || '', serviceSid: cfg.serviceSid || '' } };
}
function msgSecret_(c) { return c && c.secret ? msgOpen_(c.secret) : ''; }
function msgSuppressed_(userId, channel, address) {
  return msgAll_('MsgSuppression').some(function (s) { return String(s.userId) === String(userId) && s.channel === channel && s.address === address; });
}
function msgSuppress_(userId, channel, address, reason) {
  address = channel === 'email' ? msgEmail_(address) : msgE164_(address);
  if (!address || msgSuppressed_(userId, channel, address)) return;
  msgPut_('MsgSuppression', { id: msgId_('MS'), userId: userId, channel: channel, address: address, reason: reason, createdAt: msgNow_() });
}
function msgClearSup_(userId, channel, address) {
  address = channel === 'email' ? msgEmail_(address) : msgE164_(address);
  msgAll_('MsgSuppression').forEach(function (s) {
    if (String(s.userId) === String(userId) && s.channel === channel && s.address === address) {
      var sh = msgSheet_('MsgSuppression'); sh.getRange(s.__row, 1, 1, sh.getLastColumn()).clearContent();
    }
  });
}
function msgWriteRow_(row) {
  row.id = row.id || msgId_('ML'); row.createdAt = row.createdAt || msgNow_();
  msgPut_('MsgLogs', row); return row;
}
function msgOwn_(user, id) {
  var c = msgClient_(id);
  if (!c || !msgSee_(user, c)) msgFail_('Client not found.', 'NOT_FOUND');
  return c;
}

function msgBoot_(b, user) {
  user = msgUser_(user);
  return { phases: msgPhases_(), me: user.id, office: msgOffice_(), providers: msgProviders_(), connectors: { twilio: msgPub_(msgConn_(user.id, 'twilio')), email: msgPub_(msgConn_(user.id, 'email')) }, templates: msgAll_('MsgTemplates').filter(function (t) { return String(t.userId) === user.id && !msgBool_(t.deleted); }), campaigns: msgAll_('MsgCampaigns').filter(function (c) { return String(c.userId) === user.id; }).map(msgSummary_) };
}
function msgSummary_(c) {
  var rs = msgRecips_(c.id);
  return { id: c.id, name: c.name, channel: c.channel, provider: c.provider, status: c.status, approvedAt: c.approvedAt || '', createdAt: c.createdAt, total: rs.length, done: rs.filter(msgDone_).length };
}
function msgDone_(r) { return { user_confirmed_sent: 1, sent: 1, delivered: 1, failed: 1, skipped: 1, canceled: 1 }[r.status]; }
function msgRecips_(id) { return msgAll_('MsgRecipients').filter(function (r) { return String(r.campaignId) === String(id); }); }
function msgClientAct_(b, user) {
  user = msgUser_(user);
  var c = msgOwn_(user, b.clientId || b.id);
  var logs = msgAll_('MsgLogs').filter(function (n) { return String(n.clientId) === c.id && (String(n.userId) === user.id || user.role === 'admin'); });
  logs.sort(function (a, d) { return String(a.createdAt).localeCompare(String(d.createdAt)); });
  return { extra: msgExtraNorm_(msgExtra_(c.id)), logs: logs, canSend: c.ownerId === user.id };
}
function msgSaveClient_(b, user) {
  user = msgUser_(user);
  var c = msgOwn_(user, b.clientId);
  if (c.ownerId !== user.id) msgFail_('You can update consent on your own clients.', 'FORBIDDEN');
  var x = msgExtra_(c.id), p = b.extra || {};
  if (p.company !== undefined) x.company = String(p.company || '').slice(0, 80);
  ['sms', 'email'].forEach(function (ch) {
    var key = ch + 'Consent';
    if (p[key] && ['unknown', 'yes', 'no'].indexOf(p[key]) >= 0 && p[key] !== x[key]) { x[key] = p[key]; x[ch + 'Source'] = 'agent'; x[ch + 'At'] = msgNow_(); }
    var opt = ch + 'OptOut';
    if (p[opt] !== undefined) {
      x[opt] = !!p[opt];
      var addr = ch === 'email' ? c.email : c.phone;
      if (x[opt]) msgSuppress_(user.id, ch, addr, 'manual_opt_out'); else msgClearSup_(user.id, ch, addr);
    }
  });
  msgSaveExtra_(x);
  return { extra: msgExtraNorm_(x) };
}
function msgDirect_(b, user, channel) {
  var c = msgOwn_(user, b.clientId);
  if (c.ownerId !== user.id) msgFail_('You can message your own clients.', 'FORBIDDEN');
  if (b.confirmed !== true) msgFail_('Confirm the send before it is saved.');
  var x = msgExtraNorm_(msgExtra_(c.id));
  if (channel === 'sms' && x.smsOptOut) msgFail_('This person is opted out of text.');
  if (channel === 'email' && x.emailOptOut) msgFail_('This person is opted out of email.');
  var fields = msgPerson_(c, x);
  var body = msgFill_(b.body, fields, b.fallbacks || {});
  var subject = msgFill_(b.subject || '', fields, b.fallbacks || {});
  if (!body.ok || (channel === 'email' && b.subject && !subject.ok)) msgFail_('Fill in every blank before sending.');
  if (!String(body.text).trim()) msgFail_('Write a message first.');
  var address = channel === 'email' ? msgEmail_(c.email) : msgE164_(c.phone);
  if (!address) msgFail_(channel === 'email' ? 'Add an email address first.' : 'Add a mobile number first.');
  return { c: c, body: body, subject: subject, address: address };
}
function msgLog_(b, user) {
  user = msgUser_(user); msgPhase_('native');
  var d = msgDirect_(b, user, b.channel === 'email' ? 'email' : 'sms');
  return { log: msgWriteRow_({ userId: user.id, clientId: d.c.id, campaignId: '', channel: b.channel === 'email' ? 'email' : 'sms', method: 'native_device', address: d.address, subject: d.subject.text, body: d.body.text, status: 'user_confirmed_sent', sentAt: msgNow_() }) };
}
function msgSendTwilio_(b, user) {
  user = msgUser_(user); msgPhase_('twilio');
  var d = msgDirect_(b, user, 'sms'), conn = msgConn_(user.id, 'twilio');
  if (!conn || !msgBool_(conn.enabled)) msgFail_('Turn on your Twilio account first.');
  var res = msgTwilioSend_(conn, msgSecret_(conn), d.address, d.body.text);
  return { log: msgWriteRow_({ userId: user.id, clientId: d.c.id, channel: 'sms', method: 'twilio_byo', address: d.address, subject: '', body: d.body.text, status: 'sent', extId: res.sid || '', sentAt: msgNow_() }) };
}
function msgSendEmail_(b, user) {
  user = msgUser_(user); msgPhase_('email');
  var d = msgDirect_(b, user, 'email'), conn = msgConn_(user.id, 'email');
  if (!conn || !msgBool_(conn.enabled)) msgFail_('Connect your mailbox first.');
  var cfg = msgJson_(conn.config);
  var res = msgRelaySend_(conn, msgSecret_(conn), { to: d.address, from: conn.sender, fromName: cfg.fromName || '', subject: d.subject.text, text: d.body.text });
  return { log: msgWriteRow_({ userId: user.id, clientId: d.c.id, channel: 'email', method: 'email_connector', address: d.address, subject: d.subject.text, body: d.body.text, status: 'sent', extId: res.id || '', sentAt: msgNow_() }) };
}
function msgSaveTemplate_(b, user) {
  user = msgUser_(user); msgPhase_('bulk');
  var rows = msgAll_('MsgTemplates'), t = null, i;
  if (b.id) { for (i = 0; i < rows.length; i++) if (rows[i].id === b.id && String(rows[i].userId) === user.id) t = rows[i]; if (!t) msgFail_('Template not found.', 'NOT_FOUND'); }
  var name = String(b.name || '').trim().slice(0, 60); if (!name) msgFail_('Name the template.');
  if (!t) t = { id: msgId_('MT'), userId: user.id, createdAt: msgNow_() };
  t.channel = b.channel === 'email' ? 'email' : 'sms'; t.name = name; t.subject = String(b.subject || '').slice(0, 200); t.body = String(b.body || '').slice(0, 5000); t.updatedAt = msgNow_(); t.deleted = '';
  msgPut_('MsgTemplates', t); return { template: t };
}
function msgDeleteTemplate_(b, user) {
  user = msgUser_(user);
  var rows = msgAll_('MsgTemplates'), t = null, i;
  for (i = 0; i < rows.length; i++) if (rows[i].id === b.id && String(rows[i].userId) === user.id) t = rows[i];
  if (!t) msgFail_('Template not found.', 'NOT_FOUND');
  t.deleted = '1'; msgPut_('MsgTemplates', t); return {};
}
function msgEligible_(user, body) {
  var channel = body.channel === 'email' ? 'email' : 'sms', bulk = body.bulk !== false;
  var list = msgClients_(user);
  if (body.includeIds && body.includeIds.length) list = list.filter(function (c) { return body.includeIds.indexOf(c.id) >= 0; });
  if (body.groupIds && body.groupIds.length) list = list.filter(function (c) { return (c.groups || []).some(function (g) { return body.groupIds.indexOf(g) >= 0; }); });
  if (body.types && body.types.length) list = list.filter(function (c) { return body.types.indexOf(c.type) >= 0; });
  if (body.statuses && body.statuses.length) list = list.filter(function (c) { return body.statuses.indexOf(c.status) >= 0; });
  if (body.tags && body.tags.length) list = list.filter(function (c) { return (c.tags || []).some(function (t) { return body.tags.some(function (w) { return String(w).toLowerCase() === String(t).toLowerCase(); }); }); });
  var seen = {}, eligible = [], excluded = [];
  list.forEach(function (c) {
    if (seen[c.id]) return; seen[c.id] = 1;
    var x = msgExtraNorm_(msgExtra_(c.id));
    var name = [c.firstName, c.lastName].filter(Boolean).join(' ') || 'Client';
    if (body.excludeIds && body.excludeIds.indexOf(c.id) >= 0) { excluded.push({ id: c.id, name: name, reason: 'Excluded' }); return; }
    var address = channel === 'email' ? msgEmail_(c.email) : msgE164_(c.phone);
    if (!address) { excluded.push({ id: c.id, name: name, reason: channel === 'email' ? 'No email' : 'No mobile' }); return; }
    if ((channel === 'email' ? x.emailOptOut : x.smsOptOut) || msgSuppressed_(user.id, channel, address)) { excluded.push({ id: c.id, name: name, reason: 'Opted out' }); return; }
    if (bulk && (channel === 'email' ? x.emailConsent : x.smsConsent) !== 'yes') { excluded.push({ id: c.id, name: name, reason: 'No consent' }); return; }
    eligible.push({ id: c.id, name: name, address: address, client: c, extra: x });
  });
  return { eligible: eligible, excluded: excluded };
}
function msgGsm_(text) {
  var s = String(text || ''), uni = false, i;
  for (i = 0; i < s.length; i++) if (s.charCodeAt(i) > 127) { uni = true; break; }
  var n = s.length, seg = uni ? (n <= 70 ? (n ? 1 : 0) : Math.ceil(n / 67)) : (n <= 160 ? (n ? 1 : 0) : Math.ceil(n / 153));
  return { encoding: uni ? 'Unicode' : 'GSM-7', chars: n, segments: seg };
}
function msgUnsubUrl_(user, email) {
  var tok = msgSign_({ u: user.id, e: msgEmail_(email), exp: Date.now() + 400 * 86400000 });
  return String(msgProps_().getProperty('MSG_PUBLIC_URL') || 'https://app.enesmarealty.com/transactions/') + '#/unsub/' + tok;
}
function msgPreview_(b, user) {
  user = msgUser_(user); msgPhase_('bulk');
  var pack = msgEligible_(user, b), fb = b.fallbacks || {};
  var rows = pack.eligible.map(function (p) {
    var fields = msgPerson_(p.client, p.extra);
    var msg = msgFill_(b.body || '', fields, fb);
    var sub = msgFill_(b.subject || '', fields, fb);
    var text = msg.text + (b.channel === 'email' && b.bulk !== false ? msgFooter_(msgUnsubUrl_(user, p.address)) : '');
    return { id: p.id, name: p.name, address: p.address, subject: sub.text, body: text, missing: msg.missing.concat(b.channel === 'email' ? sub.missing : []), ok: msg.ok && (b.channel !== 'email' || !b.subject || sub.ok) };
  });
  return { rows: rows, excluded: pack.excluded, gsm: msgGsm_((rows[0] && rows[0].body) || b.body || '') };
}
function msgCamp_(user, id) {
  var rows = msgAll_('MsgCampaigns'), i;
  for (i = 0; i < rows.length; i++) if (rows[i].id === id && String(rows[i].userId) === user.id) return rows[i];
  msgFail_('Campaign not found.', 'NOT_FOUND');
}
function msgSaveCampaign_(b, user) {
  user = msgUser_(user); msgPhase_('bulk');
  var c = b.id ? msgCamp_(user, b.id) : null;
  if (c && (c.status === 'running' || c.status === 'paused' || c.status === 'completed')) msgFail_('This campaign is already sending.');
  if (!c) c = { id: msgId_('MC'), userId: user.id, status: 'draft', createdAt: msgNow_() };
  if (c.status === 'approved') { c.status = 'draft'; c.approvedAt = ''; msgRecips_(c.id).forEach(function (r) { r.status = 'canceled'; msgPut_('MsgRecipients', r); }); }
  c.name = String(b.name || 'Campaign').trim().slice(0, 80) || 'Campaign';
  c.channel = b.channel === 'email' ? 'email' : 'sms';
  c.provider = b.provider || 'native_device';
  c.subject = b.subject || ''; c.body = b.body || '';
  c.fallbacks = JSON.stringify(b.fallbacks || {});
  c.filter = JSON.stringify({ groupIds: b.groupIds || [], types: b.types || [], statuses: b.statuses || [], tags: b.tags || [], includeIds: b.includeIds || [], excludeIds: b.excludeIds || [] });
  c.updatedAt = msgNow_();
  msgPut_('MsgCampaigns', c);
  return { campaign: c };
}
function msgApprove_(b, user) {
  user = msgUser_(user); msgPhase_('bulk');
  return msgLock_(function () {
    var c = msgCamp_(user, b.id);
    if (c.status !== 'draft') msgFail_('Approve the campaign once, from a draft.');
    if (c.provider === 'twilio_byo') {
      msgPhase_('twilio');
      var tw = msgConn_(user.id, 'twilio');
      if (!tw || !msgBool_(tw.enabled)) msgFail_('Turn on your Twilio account first.');
      if (!msgJson_(tw.config).a2p) msgFail_('Confirm your Twilio campaign is registered first.');
    }
    if (c.provider === 'email_connector') {
      msgPhase_('email');
      var em = msgConn_(user.id, 'email');
      if (!em || !msgBool_(em.enabled)) msgFail_('Connect your mailbox first.');
    }
    var filter = msgJson_(c.filter);
    if (!String(c.body || '').trim()) msgFail_('Write a message first.');
    var prev = msgPreview_(Object.assign({ channel: c.channel, bulk: true, body: c.body, subject: c.subject, fallbacks: msgJson_(c.fallbacks) }, filter), user);
    if (!prev.rows.length) msgFail_('Nobody is eligible.');
    var bad = prev.rows.filter(function (r) { return !r.ok; });
    if (bad.length) msgFail_('Fill every blank. ' + bad.length + ' still have an empty field.');
    prev.rows.forEach(function (r) {
      msgPut_('MsgRecipients', { id: msgId_('MR'), campaignId: c.id, clientId: r.id, address: r.address, subject: r.subject, body: r.body, status: 'pending', extId: '', error: '', createdAt: msgNow_(), updatedAt: msgNow_() });
    });
    c.status = 'approved'; c.approvedAt = msgNow_(); c.updatedAt = msgNow_(); c.nextAt = '';
    msgPut_('MsgCampaigns', c);
    return { campaign: msgSummary_(c) };
  });
}
function msgCampaign_(b, user) {
  user = msgUser_(user);
  var c = msgCamp_(user, b.id);
  return { campaign: c, summary: msgSummary_(c), recipients: msgRecips_(c.id) };
}
function msgCurrent_(c) { var rs = msgRecips_(c.id), i; for (i = 0; i < rs.length; i++) if (rs[i].status === 'pending') return rs[i]; return null; }
function msgCampaignAct_(b, user) {
  user = msgUser_(user);
  var c = msgCamp_(user, b.id), op = b.op;
  if (op === 'start') { if (c.status !== 'approved' && c.status !== 'paused') msgFail_('Approve the campaign first.'); c.status = 'running'; }
  else if (op === 'pause') { if (c.status !== 'running') msgFail_('The campaign is not running.'); c.status = 'paused'; }
  else if (op === 'cancel') { c.status = 'canceled'; msgRecips_(c.id).forEach(function (r) { if (r.status === 'pending' || r.status === 'send_initiated') { r.status = 'canceled'; r.updatedAt = msgNow_(); msgPut_('MsgRecipients', r); } }); }
  else if (op === 'skip' || op === 'confirm') {
    if (c.status !== 'running') msgFail_('Start the campaign first.');
    var r = msgCurrent_(c);
    if (!r) c.status = 'completed';
    else if (op === 'skip') { r.status = 'skipped'; r.updatedAt = msgNow_(); msgPut_('MsgRecipients', r); msgWriteLog_(user, c, r, 'skipped'); }
    else {
      if (c.provider !== 'native_device') msgFail_('This campaign sends on its own.');
      if (b.confirmed !== true) msgFail_('Confirm the send before it is saved.');
      r.status = 'user_confirmed_sent'; r.confirmedAt = msgNow_(); r.updatedAt = msgNow_(); msgPut_('MsgRecipients', r); msgWriteLog_(user, c, r, 'user_confirmed_sent');
    }
    if (!msgCurrent_(c) && c.status === 'running') c.status = 'completed';
  } else if (op === 'refresh') { if (c.provider !== 'native_device' && c.status === 'running') msgPump_(user, c, 1); msgPoll_(user, c); }
  else msgFail_('Unknown step.');
  c.updatedAt = msgNow_(); msgPut_('MsgCampaigns', c);
  return msgCampaign_(b, user);
}
function msgWriteLog_(user, c, r, status) {
  msgWriteRow_({ userId: user.id, clientId: r.clientId, campaignId: c.id, channel: c.channel, method: c.provider === 'twilio_byo' ? 'twilio_byo' : c.provider === 'email_connector' ? 'email_connector' : 'native_device', address: r.address, subject: r.subject, body: r.body, status: status, extId: r.extId || '', error: r.error || '', sentAt: msgNow_() });
}
function msgPump_(user, c, limit) {
  var conn = c.provider === 'twilio_byo' ? msgConn_(user.id, 'twilio') : msgConn_(user.id, 'email');
  var cfg = msgJson_(conn && conn.config), gap = cfg.gapSec != null ? Number(cfg.gapSec) : (c.provider === 'twilio_byo' ? 2 : 8);
  var n = 0;
  while (n < limit) {
    if (c.nextAt && Date.now() < Number(c.nextAt)) break;
    var r = msgCurrent_(c); if (!r) { c.status = 'completed'; break; }
    var x = msgExtraNorm_(msgExtra_(r.clientId));
    if ((c.channel === 'sms' && x.smsOptOut) || (c.channel === 'email' && x.emailOptOut) || msgSuppressed_(user.id, c.channel, r.address)) {
      r.status = 'skipped'; r.error = 'Opted out'; r.updatedAt = msgNow_(); msgPut_('MsgRecipients', r); msgWriteLog_(user, c, r, 'skipped'); continue;
    }
    if (c.provider === 'email_connector') {
      var cap = Number(cfg.dailyCap) || 100, day = msgNow_().slice(0, 10);
      var sentToday = msgAll_('MsgLogs').filter(function (row) { return String(row.userId) === user.id && row.method === 'email_connector' && String(row.sentAt || '').slice(0, 10) === day && (row.status === 'sent' || row.status === 'delivered'); }).length;
      if (sentToday >= cap) { r.status = 'failed'; r.error = 'Daily cap reached'; r.updatedAt = msgNow_(); msgPut_('MsgRecipients', r); msgWriteLog_(user, c, r, 'failed'); continue; }
    }
    r.status = 'send_initiated'; r.updatedAt = msgNow_(); msgPut_('MsgRecipients', r);
    try {
      var res = c.provider === 'twilio_byo' ? msgTwilioSend_(conn, msgSecret_(conn), r.address, r.body) : msgRelaySend_(conn, msgSecret_(conn), { to: r.address, from: conn.sender, fromName: cfg.fromName || '', subject: r.subject, text: r.body });
      r.status = 'sent'; r.extId = (res && (res.sid || res.id)) || ''; r.updatedAt = msgNow_(); msgPut_('MsgRecipients', r); msgWriteLog_(user, c, r, 'sent');
    } catch (e) {
      r.status = 'failed'; r.error = e.message || 'Send failed'; r.updatedAt = msgNow_(); msgPut_('MsgRecipients', r); msgWriteLog_(user, c, r, 'failed');
    }
    c.nextAt = String(Date.now() + gap * 1000); n++;
  }
  msgPut_('MsgCampaigns', c);
}
function msgPoll_(user, c) {
  if (!c || c.provider !== 'twilio_byo') return;
  var conn = msgConn_(user.id, 'twilio'); if (!conn) return;
  var token = msgSecret_(conn), sid = msgJson_(conn.config).accountSid;
  msgRecips_(c.id).forEach(function (r) {
    if (r.status !== 'sent' || !r.extId) return;
    try {
      var st = msgTwilioGet_(sid, token, '/Messages/' + encodeURIComponent(r.extId) + '.json');
      if (st.status === 'delivered') { r.status = 'delivered'; r.deliveredAt = msgNow_(); msgPut_('MsgRecipients', r); }
      else if (st.status === 'failed' || st.status === 'undelivered') { r.status = 'failed'; r.error = (st.error_code || st.status) + ''; msgPut_('MsgRecipients', r); }
    } catch (e) {}
  });
  try {
    var from = msgE164_(conn.sender);
    if (!from) return;
    var box = msgTwilioGet_(sid, token, '/Messages.json?To=' + encodeURIComponent(from) + '&PageSize=20');
    (box.messages || []).forEach(function (m) {
      if (m.direction && m.direction.indexOf('inbound') === 0 && /^(stop|unsubscribe|cancel|end|quit)$/i.test(String(m.body || '').trim())) {
        msgSuppress_(user.id, 'sms', m.from, 'twilio_stop');
        msgClients_(user).forEach(function (cl) { if (msgE164_(cl.phone) === msgE164_(m.from)) { var x = msgExtra_(cl.id); x.smsOptOut = true; msgSaveExtra_(x); } });
      }
    });
  } catch (e2) {}
}
function msgCronRun_() {
  msgAll_('MsgCampaigns').filter(function (c) { return c.status === 'running' && c.provider !== 'native_device'; }).forEach(function (c) {
    var user = { id: String(c.userId), role: 'agent', active: true };
    try { msgPump_(user, c, 3); msgPoll_(user, c); } catch (e) { console.error(e); }
  });
}
function msgSaveConnector_(b, user) {
  user = msgUser_(user);
  var channel = b.channel === 'email' ? 'email' : 'twilio';
  msgPhase_(channel === 'email' ? 'email' : 'twilio');
  var c = msgConn_(user.id, channel);
  var cfg = b.config || {};
  var sender = channel === 'email' ? msgEmail_(b.sender) : msgE164_(b.sender);
  var nextSecret = b.secret ? String(b.secret) : msgSecret_(c);
  if (b.enabled && channel === 'email' && !sender) msgFail_('Enter the mailbox address.');
  if (b.enabled && channel === 'twilio' && !sender && !cfg.serviceSid) msgFail_('Enter the Twilio number or Messaging Service.');
  if (b.enabled && !nextSecret) msgFail_(channel === 'email' ? 'Enter the app password.' : 'Enter the auth token.');
  if (!c) c = { id: msgId_('MX'), userId: user.id, channel: channel, createdAt: msgNow_() };
  c.enabled = b.enabled ? '1' : ''; c.label = String(b.label || '').slice(0, 60); c.sender = sender;
  c.config = JSON.stringify(cfg); c.updatedAt = msgNow_(); c.status = b.enabled ? 'saved' : 'off'; c.deleted = '';
  if (b.secret) c.secret = msgSeal_(String(b.secret));
  msgPut_('MsgConnectors', c);
  return { connector: msgPub_(c) };
}
function msgTestConnector_(b, user) {
  user = msgUser_(user);
  var channel = b.channel === 'email' ? 'email' : 'twilio';
  var c = msgConn_(user.id, channel);
  if (!c) msgFail_('Save the connection first.');
  var sec = msgSecret_(c);
  if (channel === 'twilio') msgTwilioSend_(c, sec, msgE164_(b.to || c.sender), 'ENESMA test');
  else msgRelaySend_(c, sec, { to: b.to || user.email, from: c.sender, fromName: msgJson_(c.config).fromName || '', subject: 'ENESMA test', text: 'Mailbox test from ENESMA.' });
  c.status = 'saved'; c.verifiedAt = msgNow_(); msgPut_('MsgConnectors', c);
  return { connector: msgPub_(c) };
}
function msgDeleteConnector_(b, user) {
  user = msgUser_(user);
  var rows = msgAll_('MsgConnectors'), c = null, i;
  for (i = 0; i < rows.length; i++) if (rows[i].id === b.id && String(rows[i].userId) === user.id) c = rows[i];
  if (!c) msgFail_('Connection not found.', 'NOT_FOUND');
  c.deleted = '1'; c.enabled = ''; c.secret = ''; msgPut_('MsgConnectors', c); return {};
}
function msgSetPhases_(b, user) {
  user = msgUser_(user);
  if (user.role !== 'admin') msgFail_('Admins only.', 'FORBIDDEN');
  var p = msgProps_();
  if (b.phases) {
    if (b.phases.native !== undefined) p.setProperty('MSG_PHASE_NATIVE', b.phases.native ? '1' : '0');
    if (b.phases.bulk !== undefined) p.setProperty('MSG_PHASE_BULK', b.phases.bulk ? '1' : '0');
    if (b.phases.twilio !== undefined) p.setProperty('MSG_PHASE_TWILIO', b.phases.twilio ? '1' : '0');
    if (b.phases.email !== undefined) p.setProperty('MSG_PHASE_EMAIL', b.phases.email ? '1' : '0');
  }
  return { phases: msgPhases_() };
}
function msgUnsubscribe_(b) {
  var data = msgRead_(b.token);
  if (!data) msgFail_('This unsubscribe link is not valid.');
  msgSuppress_(data.u, 'email', data.e, 'email_unsubscribe');
  msgClients_({ id: data.u }).forEach(function (c) {
    if (msgEmail_(c.email) === msgEmail_(data.e)) { var x = msgExtra_(c.id); x.emailOptOut = true; msgSaveExtra_(x); }
  });
  return { ok: true };
}
function msgProcess_(b, user) {
  user = msgUser_(user);
  if (b && b.id) return msgCampaignAct_({ id: b.id, op: 'refresh' }, user);
  msgCronRun_();
  return { ok: true };
}
function msgTwilioSend_(conn, token, to, body) {
  var cfg = msgJson_(conn.config), sid = cfg.accountSid;
  if (!sid || !token) msgFail_('Enter the Twilio Account SID and auth token.');
  var payload = { To: to, Body: body };
  if (cfg.serviceSid) payload.MessagingServiceSid = cfg.serviceSid; else payload.From = msgE164_(conn.sender);
  var res = UrlFetchApp.fetch('https://api.twilio.com/2010-04-01/Accounts/' + encodeURIComponent(sid) + '/Messages.json', {
    method: 'post', muteHttpExceptions: true,
    headers: { Authorization: 'Basic ' + Utilities.base64Encode(sid + ':' + token) },
    payload: payload
  });
  var json = {}; try { json = JSON.parse(res.getContentText() || '{}'); } catch (e) {}
  if (res.getResponseCode() >= 300) msgFail_(json.message || 'Twilio did not accept the message.', 'UPSTREAM');
  return { sid: json.sid || '', status: json.status || 'queued' };
}
function msgTwilioGet_(sid, token, path) {
  var res = UrlFetchApp.fetch('https://api.twilio.com/2010-04-01/Accounts/' + encodeURIComponent(sid) + path, {
    method: 'get', muteHttpExceptions: true, headers: { Authorization: 'Basic ' + Utilities.base64Encode(sid + ':' + token) }
  });
  var json = {}; try { json = JSON.parse(res.getContentText() || '{}'); } catch (e) {}
  if (res.getResponseCode() >= 300) msgFail_(json.message || 'Twilio did not answer.', 'UPSTREAM');
  return json;
}
function msgRelaySend_(conn, password, mail) {
  var url = msgProps_().getProperty('MSG_RELAY_URL'), key = msgProps_().getProperty('MSG_RELAY_KEY');
  if (!url || !key) msgFail_('Mailbox sending is not turned on yet. Use Open Mail on the phone.');
  var cfg = msgJson_(conn.config);
  var port = Number(cfg.port) || 465;
  if (port !== 465 && port !== 587 && port !== 2525) msgFail_('Use port 465 or 587.');
  var res = UrlFetchApp.fetch(url, {
    method: 'post', muteHttpExceptions: true, contentType: 'application/json',
    payload: JSON.stringify({ secret: key, host: cfg.host, port: port, secure: cfg.secure || 'tls', username: conn.sender, password: password, from: mail.from, fromName: mail.fromName || '', to: mail.to, subject: mail.subject || '', text: mail.text || '' })
  });
  var json = {}; try { json = JSON.parse(res.getContentText() || '{}'); } catch (e) {}
  if (res.getResponseCode() >= 300 || !json.ok) msgFail_(json.error || 'The mailbox did not accept the message.', 'UPSTREAM');
  return { id: json.id || '' };
}

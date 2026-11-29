/* Loads the real Code.gs (1.8.0) + Crm.gs + Messaging.gs behind an in-memory Apps Script. */
'use strict';
var assert = require('assert');
var fs = require('fs');
var path = require('path');
var vm = require('vm');
var crypto = require('crypto');

var uploads = '/home/ubuntu/.cursor/projects/agent-repos-enesma-app/uploads';
var codePath = process.env.TC_CODE || path.join(uploads, 'Code-1.8.0.gs_c760.txt');
var crmPath = process.env.TC_CRM || path.join(uploads, 'Crm.gs_7533.txt');
var msgPath = path.join(__dirname, 'Messaging.gs');

function b64url(buf) {
  return Buffer.from(buf).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
function asBytes(input) {
  if (Buffer.isBuffer(input)) return Array.from(input);
  if (typeof input === 'string') return Array.from(Buffer.from(input, 'utf8'));
  return Array.from(input);
}

var sheets = {};
function makeSheet() {
  var rows = [];
  function ensure(r, c) {
    while (rows.length < r) rows.push([]);
    var line = rows[r - 1];
    while (line.length < c) line.push('');
  }
  return {
    getLastRow: function () {
      var i;
      for (i = rows.length - 1; i >= 0; i--) if (rows[i].some(function (x) { return x !== '' && x != null; })) return i + 1;
      return 0;
    },
    getLastColumn: function () {
      var m = 0;
      rows.forEach(function (row) { m = Math.max(m, row.length); });
      return m || 1;
    },
    getMaxColumns: function () { return Math.max(this.getLastColumn(), 40); },
    getMaxRows: function () { return Math.max(rows.length, 200); },
    insertColumnsAfter: function () {},
    setFrozenRows: function () {},
    appendRow: function (vals) { this.getRange(this.getLastRow() + 1, 1, 1, vals.length).setValues([vals]); },
    getRange: function (r, c, nr, nc) {
      return {
        getValues: function () {
          var out = [], i, j, line;
          for (i = 0; i < nr; i++) {
            line = [];
            for (j = 0; j < nc; j++) line.push((rows[r - 1 + i] && rows[r - 1 + i][c - 1 + j] != null) ? rows[r - 1 + i][c - 1 + j] : '');
            out.push(line);
          }
          return out;
        },
        setValues: function (v) {
          var i, j;
          for (i = 0; i < v.length; i++) {
            ensure(r + i, c + v[i].length - 1);
            for (j = 0; j < v[i].length; j++) rows[r - 1 + i][c - 1 + j] = v[i][j];
          }
          return this;
        },
        setNumberFormat: function () { return this; },
        setFontWeight: function () { return this; },
        clearContent: function () { return this; }
      };
    }
  };
}
var ss = {
  getSheetByName: function (name) { return sheets[name] || null; },
  insertSheet: function (name) { sheets[name] = makeSheet(); return sheets[name]; }
};
var props = {};
var fetches = [];
var triggers = [];
var sandbox = {
  console: console,
  Logger: { log: function () {} },
  SpreadsheetApp: { openById: function () { return ss; }, getActive: function () { return ss; } },
  PropertiesService: { getScriptProperties: function () { return { getProperty: function (k) { return props[k] == null ? null : props[k]; }, setProperty: function (k, v) { props[k] = String(v); } }; } },
  LockService: { getScriptLock: function () { return { waitLock: function () {}, releaseLock: function () {} }; } },
  CacheService: { getScriptCache: function () { return { get: function () { return null; }, put: function () {} }; } },
  ScriptApp: {
    getProjectTriggers: function () { return triggers; },
    newTrigger: function (name) { return { timeBased: function () { return { everyMinutes: function () { return { create: function () { triggers.push({ getHandlerFunction: function () { return name; } }); } }; } }; } }; }
  },
  UrlFetchApp: {
    fetch: function (url, opt) {
      fetches.push({ url: url, opt: opt });
      return { getResponseCode: function () { return 500; }, getContentText: function () { return '{"ok":false,"error":"relay answer"}'; } };
    }
  },
  Utilities: {
    Charset: { UTF_8: 'UTF_8' },
    DigestAlgorithm: { SHA_256: 'SHA_256' },
    getUuid: function () { return crypto.randomUUID(); },
    base64Encode: function (v) { return Buffer.from(asBytes(v)).toString('base64'); },
    base64EncodeWebSafe: function (v) { return b64url(asBytes(v)); },
    base64DecodeWebSafe: function (s) {
      s = String(s || '').replace(/-/g, '+').replace(/_/g, '/');
      while (s.length % 4) s += '=';
      return Array.from(Buffer.from(s, 'base64'));
    },
    computeDigest: function (alg, value) { return Array.from(crypto.createHash('sha256').update(String(value), 'utf8').digest()); },
    MacAlgorithm: { HMAC_SHA_1: 'sha1' },
    computeHmacSignature: function (alg, value, key) { return Array.from(crypto.createHmac(alg, String(key)).update(String(value), 'utf8').digest()); },
    computeHmacSha256Signature: function (value, key) { return Array.from(crypto.createHmac('sha256', String(key)).update(String(value), 'utf8').digest()); },
    newBlob: function (data) {
      var buf = Buffer.from(asBytes(data));
      return { getBytes: function () { return Array.from(buf); }, getDataAsString: function () { return buf.toString('utf8'); } };
    }
  }
};
vm.createContext(sandbox);

function patchCode(src) {
  function rep(from, to) {
    var n = src.split(from).length - 1;
    if (n !== 1) throw new Error('Expected 1 match, found ' + n + ' for: ' + from.slice(0, 100));
    src = src.replace(from, to);
  }
  rep("  VERSION: '1.8.0',", "  VERSION: '1.9.0',");
  rep(
    'var PUBLIC_ACTIONS = { cdaSignedHook: true, login: true, ping: true, requestPasswordCode: true, resetPasswordWithCode: true, verifyLoginOtp: true, resendLoginOtp: true };',
    'var PUBLIC_ACTIONS = { cdaSignedHook: true, login: true, ping: true, requestPasswordCode: true, resetPasswordWithCode: true, verifyLoginOtp: true, resendLoginOtp: true, msgUnsubscribe: true, msgTwilioInbound: true };'
  );
  rep(
    "  var isCda = typeof CDA_ACTIONS !== 'undefined' && own.call(CDA_ACTIONS, action);   // 1.7.1 CDA actions live in Cda.gs\n  var fn = isCda ? CDA_ACTIONS[action] : isMeb ? MEB_ACTIONS[action] : own.call(ACTIONS, action) ? ACTIONS[action] : (isCrm ? CRM_ACTIONS[action] : (isEb && typeof EB_ACTIONS !== 'undefined' && own.call(EB_ACTIONS, action) ? EB_ACTIONS[action] : null));",
    "  var isCda = typeof CDA_ACTIONS !== 'undefined' && own.call(CDA_ACTIONS, action);   // 1.7.1 CDA actions live in Cda.gs\n  var isMsg = typeof MSG_ACTIONS !== 'undefined' && own.call(MSG_ACTIONS, action);\n  var fn = isMsg ? MSG_ACTIONS[action] : isCda ? CDA_ACTIONS[action] : isMeb ? MEB_ACTIONS[action] : own.call(ACTIONS, action) ? ACTIONS[action] : (isCrm ? CRM_ACTIONS[action] : (isEb && typeof EB_ACTIONS !== 'undefined' && own.call(EB_ACTIONS, action) ? EB_ACTIONS[action] : null));"
  );
  rep(
    '    if (isCrm) crmGate_(ctx, action);   // CRM: agents (own clients), agent+TC users in either view (own clients), the admin; never TC-only',
    "    if (isCrm) crmGate_(ctx, action);   // CRM: agents (own clients), agent+TC users in either view (own clients), the admin; never TC-only\n    if (isMsg && action !== 'msgSetPhases') crmGate_(ctx, action);"
  );
  rep(
    '  if (READ_ACTIONS[action] || (isCrm && CRM_READ_ACTIONS[action])) return { ok: true, data: fn(ctx) };',
    "  if (READ_ACTIONS[action] || (isCrm && CRM_READ_ACTIONS[action]) || (isMsg && typeof MSG_READ_ACTIONS !== 'undefined' && MSG_READ_ACTIONS[action])) return { ok: true, data: fn(ctx) };"
  );
  rep(
    ".concat(typeof CRM_ACTIONS !== 'undefined' ? ['crm', 'crm_tc', 'crm_lender'].concat(typeof crmBirthdayReady_ === 'function' && crmBirthdayReady_() ? ['crm_birthday'] : []) : []) }; };",
    ".concat(typeof CRM_ACTIONS !== 'undefined' ? ['crm', 'crm_tc', 'crm_lender'].concat(typeof crmBirthdayReady_ === 'function' && crmBirthdayReady_() ? ['crm_birthday'] : []) : []).concat(typeof MSG_ACTIONS !== 'undefined' ? messagingFeatures_() : []) }; };"
  );
  return src;
}

vm.runInContext(patchCode(fs.readFileSync(codePath, 'utf8')), sandbox, { filename: 'Code.gs' });
vm.runInContext(fs.readFileSync(crmPath, 'utf8'), sandbox, { filename: 'Crm.gs' });
vm.runInContext(fs.readFileSync(msgPath, 'utf8'), sandbox, { filename: 'Messaging.gs' });

props.SHEET_ID = 'test-sheet';
sandbox.CTX = { body: {}, user: null, cache: {} };
['Users', 'Sessions', 'Audit', 'CRM_Clients', 'CRM_Notes', 'CRM_Groups', 'CRM_Reminders'].forEach(function (name) { sandbox.ensureSheet_(name); });
sandbox.migrate190();

function addUser(id, role, email) {
  return sandbox.insert_('Users', { id: id, username: email, email: email, role: role, active: '1', owner: role === 'admin' ? '1' : '', name: id, firstName: id, lastName: 'User' });
}
function addSession(user) {
  var token = 't'.repeat(24) + user.id + 'token-value-padding';
  sandbox.insert_('Sessions', { id: 'S' + user.id, tokenHash: sandbox.tokenHash_(token), userId: user.id, createdAt: String(Date.now()), lastSeen: String(Date.now()), expiresAt: String(Date.now() + 86400000) });
  return token;
}
addUser('U1', 'admin', 'enrique@enesmabroker.com');
addUser('U2', 'agent', 'agent@enesmarealty.com');
var adminTok = addSession(sandbox.get_('Users', 'U1'));
var agentTok = addSession(sandbox.get_('Users', 'U2'));
sandbox.insert_('CRM_Groups', { id: 'G1', ownerId: 'U2', name: 'Sphere', createdAt: new Date().toISOString(), createdBy: 'U2', deleted: '' });
sandbox.insert_('CRM_Clients', { id: 'C2', ownerId: 'U2', firstName: 'Riley', lastName: 'Chen', phone: '951-555-0190', email: 'riley@example.test', type: 'seller', status: 'Active', tags: 'VIP', groups: 'G1', deleted: '' });
sandbox.insert_('CRM_Clients', { id: 'C1', ownerId: 'U1', firstName: 'Jordan', lastName: 'Hale', phone: '951-555-0142', email: 'jordan@example.test', type: 'buyer', status: 'Active', tags: '', groups: '', deleted: '' });

function call(token, body) {
  body.token = token;
  return sandbox.handle_(body);
}
function failCall(token, body) {
  try { var r = call(token, body); if (r.ok) throw new Error('expected failure for ' + body.action); return { message: r.error, code: r.code }; }
  catch (e) { return { message: e.message, code: e.code }; }
}

var ping = call('', { action: 'ping' });
assert.strictEqual(ping.ok, true);
assert.strictEqual(ping.data.version, '1.9.0');
assert.ok(ping.data.features.indexOf('messaging') >= 0);

var boot = call(agentTok, { action: 'msgBoot' });
assert.strictEqual(boot.ok, true, boot.error);
assert.strictEqual(boot.data.connectors.twilio, null);
assert.strictEqual(boot.data.relayConfigured, false);
assert.ok(JSON.stringify(boot.data).indexOf('http') < 0);

var saved = call(agentTok, { action: 'msgSaveClient', clientId: 'C2', extra: { smsConsent: 'yes', emailConsent: 'yes', company: 'Chen Co' } });
assert.strictEqual(saved.ok, true, saved.error);
assert.strictEqual(saved.data.extra.smsConsent, 'yes');
assert.strictEqual(saved.data.extra.company, 'Chen Co');

call(agentTok, { action: 'msgSaveClient', clientId: 'C2', extra: { smsOptOut: true } });
var blocked = failCall(agentTok, { action: 'msgLog', clientId: 'C2', channel: 'sms', body: 'Hi', confirmed: true });
assert.ok(/opted out/i.test(blocked.message), blocked.message);
call(agentTok, { action: 'msgSaveClient', clientId: 'C2', extra: { smsOptOut: false } });

var logged = call(agentTok, { action: 'msgLog', clientId: 'C2', channel: 'sms', body: 'Hi {{first_name}}', confirmed: true });
assert.strictEqual(logged.ok, true, logged.error);
assert.strictEqual(logged.data.log.body, 'Hi Riley');
assert.ok(sandbox.all_('CRM_Notes').some(function (n) { return n.clientId === 'C2' && /Text sent/.test(n.text); }));

var unconfirmed = failCall(agentTok, { action: 'msgLog', clientId: 'C2', channel: 'sms', body: 'Hi', confirmed: false });
assert.ok(/Confirm/.test(unconfirmed.message));

var denied = failCall(agentTok, { action: 'msgClient', clientId: 'C1' });
assert.strictEqual(denied.code, 'NOT_FOUND');
var adminRead = call(adminTok, { action: 'msgClient', clientId: 'C2' });
assert.strictEqual(adminRead.ok, true, adminRead.error);
assert.strictEqual(adminRead.data.canSend, false);

var tpl = call(agentTok, { action: 'msgSaveTemplate', channel: 'sms', name: 'Hello', body: 'Hi {{first_name}}' });
assert.strictEqual(tpl.ok, true, tpl.error);
var tpl2 = call(agentTok, { action: 'msgSaveTemplate', id: tpl.data.template.id, channel: 'sms', name: 'Hello 2', body: 'Hey {{first_name}}' });
assert.strictEqual(tpl2.data.template.name, 'Hello 2');
assert.strictEqual(call(agentTok, { action: 'msgDeleteTemplate', id: tpl.data.template.id }).ok, true);

var preview = call(agentTok, { action: 'msgPreview', channel: 'sms', bulk: true, body: 'Hi {{first_name}}', groupIds: ['G1'] });
assert.strictEqual(preview.ok, true, preview.error);
assert.strictEqual(preview.data.rows.length, 1);
assert.strictEqual(preview.data.rows[0].id, 'C2');

var camp = call(agentTok, { action: 'msgSaveCampaign', name: 'Sphere text', channel: 'sms', provider: 'native_device', body: 'Hi {{first_name}}', groupIds: ['G1'] });
assert.strictEqual(camp.ok, true, camp.error);
var approved = call(agentTok, { action: 'msgApprove', id: camp.data.campaign.id });
assert.strictEqual(approved.ok, true, approved.error);
assert.strictEqual(approved.data.campaign.total, 1);
call(agentTok, { action: 'msgCampaignAct', id: camp.data.campaign.id, op: 'start' });
var step = call(agentTok, { action: 'msgCampaignAct', id: camp.data.campaign.id, op: 'confirm', confirmed: true });
assert.strictEqual(step.ok, true, step.error);
assert.ok(step.data.recipients.some(function (r) { return r.status === 'user_confirmed_sent'; }));

assert.strictEqual(failCall(agentTok, { action: 'msgLog', clientId: 'C1', channel: 'sms', body: 'Hi', confirmed: true }).code, 'NOT_FOUND');

var raw = Buffer.from(JSON.stringify({ u: 'U2', e: 'riley@example.test', exp: Date.now() + 86400000 }));
var body64 = b64url(raw);
var sig = b64url(crypto.createHmac('sha256', props.MSG_ENC_KEY).update(body64).digest());
var unsub = sandbox.handle_({ action: 'msgUnsubscribe', token: body64 + '.' + sig });
assert.strictEqual(unsub.ok, true, unsub.error);
assert.strictEqual(call(agentTok, { action: 'msgClient', clientId: 'C2' }).data.extra.emailOptOut, true);
call(agentTok, { action: 'msgSaveClient', clientId: 'C2', extra: { emailOptOut: false } });

fetches.length = 0;
var mailbox = call(agentTok, { action: 'msgSaveConnector', channel: 'email', enabled: true, sender: 'agent@enesmarealty.com', secret: 'app-pass', config: { provider: 'gmail', host: 'smtp.gmail.com', port: 465, secure: 'tls', fromName: 'Alex' } });
assert.strictEqual(mailbox.ok, true, mailbox.error);
assert.ok(!('secret' in mailbox.data.connector));
var send = failCall(agentTok, { action: 'msgSendEmail', clientId: 'C2', body: 'Hello', subject: 'Hi', confirmed: true });
assert.strictEqual(send.code, 'SETUP');
assert.strictEqual(send.message, 'Mailbox sending is not configured. Use Open Mail on the phone.');
assert.strictEqual(fetches.length, 0);

props.MSG_RELAY_KEY = 'relay-test-key';
props.MSG_RELAY_URL = 'https://mail.test.workers.dev';
fetches.length = 0;
failCall(agentTok, { action: 'msgSendEmail', clientId: 'C2', body: 'Hello there', subject: 'Hi', confirmed: true });
assert.strictEqual(fetches.length, 1);
var sent = JSON.parse(fetches[0].opt.payload);
assert.ok(/Unsubscribe: .*#\/unsub\//.test(sent.text), 'mailbox email carries an unsubscribe link');
assert.ok(!sent.secret);
assert.strictEqual(sent.port, '465');
assert.strictEqual(sent.secure, 'tls');
var canon = ['ts', 'host', 'port', 'secure', 'username', 'from', 'fromName', 'to', 'subject', 'text', 'password'].map(function (k) { return sent[k] == null ? '' : String(sent[k]); }).join('\n');
assert.strictEqual(sent.sig, b64url(crypto.createHmac('sha256', props.MSG_RELAY_KEY).update(canon).digest()));
assert.ok(fetches[0].opt.payload.indexOf('relay-test-key') < 0);
var bootOn = call(agentTok, { action: 'msgBoot' });
assert.strictEqual(bootOn.data.relayConfigured, true);
assert.ok(JSON.stringify(bootOn.data).indexOf(props.MSG_RELAY_URL) < 0);
assert.ok(JSON.stringify(bootOn.data).indexOf(props.MSG_RELAY_KEY) < 0);

var i, bulk = [];
for (i = 0; i < 600; i++) bulk.push({ id: 'B' + i, ownerId: 'U1', firstName: 'Person', lastName: String(i), phone: '951-555-0100', email: 'p' + i + '@example.test', type: 'buyer', status: 'Active', tags: '', groups: '', deleted: '' });
bulk.forEach(function (c) { sandbox.insert_('CRM_Clients', c); });
sandbox.insert_('CRM_Groups', { id: 'GQ', ownerId: 'U1', name: 'QA Group', createdAt: new Date().toISOString(), createdBy: 'U1', deleted: '' });
sandbox.insert_('CRM_Clients', { id: 'CQ', ownerId: 'U1', firstName: 'Only', lastName: 'Member', phone: '951-555-0160', email: 'only@example.test', type: 'buyer', status: 'Active', tags: '', groups: 'GQ', deleted: '' });
sandbox.insert_('CRM_Clients', { id: 'CX', ownerId: 'U2', firstName: 'Other', lastName: 'Agent', phone: '951-555-0161', email: 'other@example.test', type: 'buyer', status: 'Active', tags: '', groups: 'GQ', deleted: '' });
call(adminTok, { action: 'msgSaveClient', clientId: 'CQ', extra: { smsConsent: 'yes', emailConsent: 'yes' } });
var grouped = call(adminTok, { action: 'msgPreview', channel: 'sms', bulk: true, body: 'Hi {{first_name}}', groupIds: ['GQ'] });
assert.strictEqual(grouped.ok, true, grouped.error);
assert.strictEqual(grouped.data.rows.length, 1);
assert.strictEqual(grouped.data.rows[0].id, 'CQ');
assert.strictEqual(grouped.data.excludedCount, 0);
var named = call(adminTok, { action: 'msgPreview', channel: 'sms', bulk: true, body: 'Hi {{firstName}}', groupIds: ['QA Group'] });
assert.strictEqual(named.data.rows.length, 1);
assert.strictEqual(named.data.rows[0].body, 'Hi Only');
var counted = call(adminTok, { action: 'msgPreview', channel: 'sms', bulk: true, countsOnly: true, body: 'Hi {{first_name}}', groupIds: ['GQ'] });
assert.strictEqual(counted.ok, true, counted.error);
assert.strictEqual(counted.data.count, 1);
assert.strictEqual(counted.data.rows.length, 0);
assert.strictEqual(counted.data.excludedCount, 0);
assert.strictEqual(counted.data.people[0].firstName, 'Only');
assert.ok(JSON.stringify(counted.data).indexOf('Hi Only') < 0);
var blank = call(adminTok, { action: 'msgPreview', channel: 'sms', bulk: true, body: '{{null}}', groupIds: ['GQ'] });
assert.strictEqual(blank.data.rows.length, 1);
assert.strictEqual(blank.data.rows[0].body, '');
sandbox.insert_('CRM_Clients', { id: 'CW', ownerId: 'U1', firstName: 'Spaced', lastName: 'Member', phone: '951-555-0162', email: 'spaced@example.test', type: 'buyer', status: 'Active', tags: '', groups: ' GQ , GX ', deleted: '' });
call(adminTok, { action: 'msgSaveClient', clientId: 'CW', extra: { smsConsent: 'yes' } });
var spaced = call(adminTok, { action: 'msgPreview', channel: 'sms', bulk: true, body: 'Hi {{first_name}}', groupIds: ['GQ'] });
assert.strictEqual(Array.prototype.map.call(spaced.data.rows, function (r) { return r.id; }).sort().join(','), 'CQ,CW');
assert.strictEqual(spaced.data.excludedCount, 0);
call(adminTok, { action: 'msgSaveClient', clientId: 'CQ', extra: { emailOptOut: true } });
var emailBlocked = failCall(adminTok, { action: 'msgLog', clientId: 'CQ', channel: 'email', body: 'Hello', subject: 'Hi', confirmed: true });
assert.ok(/opted out/i.test(emailBlocked.message), emailBlocked.message);
var wide = call(adminTok, { action: 'msgPreview', channel: 'sms', bulk: true, body: 'Hi', groupIds: [] });
assert.ok(wide.data.excludedCount >= 600);
assert.ok(wide.data.rows.every(function (r) { return r.id !== 'B0' && r.id !== 'CX'; }));


/* Mailbox test goes to the address typed, else the signed-in user. */
fetches.length = 0;
var tBad = failCall(agentTok, { action: 'msgTestConnector', channel: 'email', to: 'not-an-email' });
assert.ok(/test email/i.test(tBad.message), tBad.message);
failCall(agentTok, { action: 'msgTestConnector', channel: 'email', to: 'enesma@mail.grokbot.com' });
assert.strictEqual(JSON.parse(fetches[0].opt.payload).to, 'enesma@mail.grokbot.com');

/* Inbound Twilio text: relay HMAC + Twilio signature, logs to history and notes, STOP opts out. */
var tw = call(agentTok, { action: 'msgSaveConnector', channel: 'twilio', enabled: true, sender: '951-555-0100', secret: 'tw-auth-token', config: { accountSid: 'AC123', a2p: true } });
assert.strictEqual(tw.ok, true, tw.error);
var hookId = tw.data.connector.id;
var bootTw = call(agentTok, { action: 'msgBoot' });
assert.strictEqual(bootTw.data.twilioHook, props.MSG_RELAY_URL + '/twilio/in/' + hookId);
function inbound(params, opts) {
  opts = opts || {};
  var url = props.MSG_RELAY_URL + '/twilio/in/' + hookId;
  var data = url + Object.keys(params).sort().map(function (k) { return k + params[k]; }).join('');
  var twSig = opts.badTw ? 'nope' : crypto.createHmac('sha1', 'tw-auth-token').update(data, 'utf8').digest('base64');
  var m = { action: 'msgTwilioInbound', ts: String(Date.now()), hook: hookId, url: url, twSig: twSig, params: JSON.stringify(params) };
  m.sig = b64url(crypto.createHmac('sha256', opts.key || props.MSG_RELAY_KEY).update([m.ts, m.hook, m.url, m.twSig, m.params].join('\n')).digest());
  return sandbox.handle_(m);
}
var base = { AccountSid: 'AC123', From: '+19515550190', To: '+19515550100' };
function rejects(fn) { try { var r = fn(); return r && r.ok === false; } catch (e) { return e.code === 'AUTH'; } }
assert.ok(rejects(function () { return inbound(Object.assign({ MessageSid: 'SM1', Body: 'Sounds good' }, base), { badTw: true }); }));
assert.ok(rejects(function () { return inbound(Object.assign({ MessageSid: 'SM1', Body: 'Sounds good' }, base), { key: 'wrong' }); }));
var inOk = inbound(Object.assign({ MessageSid: 'SM1', Body: 'Sounds good' }, base));
assert.strictEqual(inOk.ok, true, inOk.error);
assert.strictEqual(inbound(Object.assign({ MessageSid: 'SM1', Body: 'Sounds good' }, base)).data.dup, true);
var hist = call(agentTok, { action: 'msgClient', clientId: 'C2' }).data.logs;
assert.ok(hist.some(function (l) { return l.status === 'received' && l.body === 'Sounds good'; }));
assert.ok(sandbox.all_('CRM_Notes').some(function (n) { return n.clientId === 'C2' && /Text received/.test(n.text); }));
inbound(Object.assign({ MessageSid: 'SM2', Body: 'STOP' }, base));
assert.strictEqual(call(agentTok, { action: 'msgClient', clientId: 'C2' }).data.extra.smsOptOut, true);

console.log('gas harness ok');

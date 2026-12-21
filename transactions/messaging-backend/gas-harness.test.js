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
    deleteRow: function (r) { if (r >= 1 && r <= rows.length) rows.splice(r - 1, 1); },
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
    base64Decode: function (s) { return Array.from(Buffer.from(String(s || ''), 'base64')).map(function (b) { return b > 127 ? b - 256 : b; }); },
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
var driveFiles = {}, driveSeq = 0, driveShareFail = false;
sandbox.DriveApp = {
  Access: { ANYONE_WITH_LINK: 'ANYONE_WITH_LINK' }, Permission: { VIEW: 'VIEW' },
  getRootFolder: function () { return sandbox.DriveApp._folder('root'); },
  getFolderById: function (id) { if (id !== 'F1') throw new Error('no folder'); return sandbox.DriveApp._folder('F1'); },
  getFileById: function (id) { if (!driveFiles[id]) throw new Error('no file'); return driveFiles[id]; },
  _folder: function (id) {
    return {
      getId: function () { return id; },
      createFolder: function () { return sandbox.DriveApp._folder('F1'); },
      createFile: function (blob) {
        var fid = 'FILE' + (++driveSeq);
        driveFiles[fid] = { id: fid, blob: blob, trashed: false, shared: false, getId: function () { return fid; }, setTrashed: function (v) { this.trashed = v; }, setSharing: function () { if (driveShareFail) throw new Error('policy'); this.shared = true; } };
        return driveFiles[fid];
      }
    };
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
assert.strictEqual(logged.data.log.body, 'Hi Riley\nENESMA Realty');
assert.ok(sandbox.all_('CRM_Notes').some(function (n) { return n.clientId === 'C2' && /^Phone Text\n/.test(n.text); }));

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
assert.strictEqual(named.data.rows[0].body, 'Hi Only\nENESMA Realty');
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
assert.ok(/connected mailbox/i.test(emailBlocked.message), emailBlocked.message);   // email never logs as a phone/mail-app send
var wide = call(adminTok, { action: 'msgPreview', channel: 'sms', bulk: true, body: 'Hi', groupIds: [] });
assert.ok(wide.data.rows.some(function (r) { return r.id === 'B0'; }), 'Unknown text consent is included in a mass text');
assert.ok(wide.data.rows.every(function (r) { return r.id !== 'CX'; }));
call(adminTok, { action: 'msgSaveClient', clientId: 'B0', extra: { smsConsent: 'no' } });
var refusedSms = call(adminTok, { action: 'msgPreview', channel: 'sms', bulk: true, countsOnly: true, body: 'Hi', includeIds: ['B0'] });
assert.strictEqual(refusedSms.data.count, 0);
assert.ok(refusedSms.data.excluded.some(function (x) { return x.id === 'B0' && x.reason === 'No consent'; }));
call(adminTok, { action: 'msgSaveClient', clientId: 'B0', extra: { smsConsent: 'unknown' } });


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


/* ---------- Company templates, blueprints, signatures ---------- */
var seed1 = sandbox.seedCompanyMessaging();
assert.strictEqual(seed1.addedTemplates, 104);
assert.strictEqual(seed1.addedBlueprints, 12);
var seed2 = call(adminTok, { action: 'msgSeedCompany' });
assert.strictEqual(seed2.ok, true, seed2.error);
assert.strictEqual(seed2.data.addedTemplates, 0, 'seed is idempotent');
assert.strictEqual(seed2.data.addedBlueprints, 0);
assert.strictEqual(failCall(agentTok, { action: 'msgSeedCompany' }).code, 'FORBIDDEN');
assert.strictEqual(call('', { action: 'ping' }).data.features.indexOf('messaging_company') >= 0, true);

var cb = call(agentTok, { action: 'msgBoot' }).data;
var compT = cb.templates.filter(function (t) { return t.scope === 'company'; });
assert.strictEqual(compT.length, 104);
assert.strictEqual(compT.filter(function (t) { return t.lang === 'es'; }).length, 52);
assert.strictEqual(cb.blueprints.length, 12);
assert.strictEqual(cb.canCompany, false);
assert.strictEqual(cb.agent.agent_name, 'U2 User'.replace('U2 User', sandbox.msgUserName_('U2')));
assert.strictEqual(call(adminTok, { action: 'msgBoot' }).data.canCompany, true);
var oneCompany = compT.filter(function (t) { return t.key === 'follow_up_sms_en' && t.channel === 'sms'; })[0];
assert.ok(oneCompany);
assert.strictEqual(failCall(agentTok, { action: 'msgSaveTemplate', id: oneCompany.id, channel: 'sms', name: 'Mine', body: 'x' }).code, 'FORBIDDEN');
assert.strictEqual(failCall(agentTok, { action: 'msgDeleteTemplate', id: oneCompany.id }).code, 'FORBIDDEN');
assert.strictEqual(failCall(agentTok, { action: 'msgSaveTemplate', scope: 'company', channel: 'sms', name: 'Sneaky', body: 'x' }).code, 'FORBIDDEN');
var copy = call(agentTok, { action: 'msgSaveTemplate', channel: 'sms', name: oneCompany.name + ' (copy)', body: oneCompany.body, lang: 'en' });
assert.strictEqual(copy.ok, true, copy.error);
assert.strictEqual(copy.data.template.userId, 'U2');
assert.strictEqual(copy.data.template.scope, '');
var adminEdit = call(adminTok, { action: 'msgSaveTemplate', id: oneCompany.id, channel: 'sms', name: oneCompany.name, body: oneCompany.body + ' ' });
assert.strictEqual(adminEdit.ok, true, adminEdit.error);
assert.strictEqual(adminEdit.data.template.scope, 'company');
assert.strictEqual(adminEdit.data.template.key, 'follow_up_sms_en');

// Tokens: agent + text signature in SMS; email signature above the footer
call(agentTok, { action: 'msgSaveClient', clientId: 'C2', extra: { smsOptOut: false, smsConsent: 'yes', emailConsent: 'yes', emailOptOut: false } });
sandbox.update_('Users', sandbox.get_('Users', 'U2'), { phone: '(951) 555-0100' });
sandbox.CTX.cache = {};
var sms = call(agentTok, { action: 'msgPreview', channel: 'sms', bulk: false, body: 'Hi {{first_name}}, this is {{agent_name}} at {{agent_phone}}. {{signature}}', includeIds: ['C2'], groupIds: ['G1'] });
assert.strictEqual(sms.ok, true, sms.error);
assert.ok(/this is .+ at 951-555-0100\. - U2, ENESMA Realty$/.test(sms.data.rows[0].body), sms.data.rows[0].body);   // default text sign-off includes typed brokerage name
var em = call(agentTok, { action: 'msgPreview', channel: 'email', bulk: true, subject: 'Hi', body: 'Hello {{first_name}},\n\nBest regards,', groupIds: ['G1'] });
assert.strictEqual(em.ok, true, em.error);
var eb = em.data.rows[0].body;
assert.ok(eb.indexOf('Best regards,\n' + sandbox.msgUserName_('U2') + '\n951-555-0100\nagent@enesmarealty.com') >= 0, eb);
assert.ok(eb.indexOf('agent@enesmarealty.com') < eb.indexOf('Unsubscribe:'), 'signature sits above the unsubscribe footer');
assert.ok(eb.indexOf('\nENESMA Realty\nUnsubscribe: ') > 0, eb);
assert.ok(eb.indexOf('—\n') < 0, 'no dash + name footer line');
var afterMail = eb.slice(eb.indexOf('agent@enesmarealty.com') + 'agent@enesmarealty.com'.length);
assert.ok(afterMail.indexOf(sandbox.msgUserName_('U2')) < 0, 'footer does not repeat the agent name: ' + eb);
var missingDetail = call(agentTok, { action: 'msgPreview', channel: 'sms', bulk: true, body: 'See {{property_address}}', groupIds: ['G1'] });
assert.deepStrictEqual(Array.from(missingDetail.data.rows[0].missing), ['property_address']);
var withDetail = call(agentTok, { action: 'msgPreview', channel: 'sms', bulk: true, body: 'See {{property_address}}', fallbacks: { property_address: '12 Oak St' }, groupIds: ['G1'] });
assert.strictEqual(withDetail.data.rows[0].body, 'See 12 Oak St\nENESMA Realty');

// Signature save: limits, image checks, Drive link, HTML email
assert.ok(/60 characters/.test(failCall(agentTok, { action: 'msgSaveSignature', email: {}, text: 'x'.repeat(61) }).message));
assert.ok(/website/.test(failCall(agentTok, { action: 'msgSaveSignature', email: { website: 'not a site' }, text: '' }).message));
var png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(200)]);
assert.ok(/not a real PNG/.test(failCall(agentTok, { action: 'msgSaveSignature', email: {}, text: '', image: { mime: 'image/png', data: Buffer.from([1, 2, 3, 4]).toString('base64') } }).message));
assert.ok(/100 KB/.test(failCall(agentTok, { action: 'msgSaveSignature', email: {}, text: '', image: { mime: 'image/png', data: Buffer.concat([png, Buffer.alloc(102400)]).toString('base64') } }).message));
assert.ok(/PNG, JPG, or GIF/.test(failCall(agentTok, { action: 'msgSaveSignature', email: {}, text: '', image: { mime: 'image/webp', data: png.toString('base64') } }).message));
var sigSave = call(agentTok, { action: 'msgSaveSignature', email: { name: 'Alex Agent', title: 'Realtor', phone: '951-555-0100', email: 'agent@enesmarealty.com', website: 'example.com' }, text: '- Alex Agent, 951-555-0100', image: { mime: 'image/png', data: 'data:image/png;base64,' + png.toString('base64') } });
assert.strictEqual(sigSave.ok, true, sigSave.error);
assert.ok(/^https:\/\/lh3\.googleusercontent\.com\/d\/FILE1$/.test(sigSave.data.signature.imageUrl));
assert.strictEqual(driveFiles.FILE1.shared, true);
assert.strictEqual(sigSave.data.signature.text, '- Alex Agent, 951-555-0100');
var sms2 = call(agentTok, { action: 'msgPreview', channel: 'sms', bulk: true, body: 'Hi {{first_name}} {{signature}}', groupIds: ['G1'] });
assert.strictEqual(sms2.data.rows[0].body, 'Hi Riley - Alex Agent, 951-555-0100\nENESMA Realty');
var sigSave2 = call(agentTok, { action: 'msgSaveSignature', email: { name: 'Alex Agent' }, text: '', image: { mime: 'image/png', data: png.toString('base64') } });
assert.strictEqual(driveFiles.FILE1.trashed, true, 'old image goes to Drive trash (soft)');
var sms3 = call(agentTok, { action: 'msgPreview', channel: 'sms', bulk: true, body: 'Hi {{first_name}} {{signature}}', groupIds: ['G1'] });
assert.strictEqual(sms3.data.rows[0].body, 'Hi Riley\nENESMA Realty', 'empty text signature still gets the typed brokerage name');
call(agentTok, { action: 'msgSaveSignature', email: { name: 'Alex Agent', phone: '951-555-0100', email: 'agent@enesmarealty.com' }, text: '- Alex Agent, 951-555-0100' });
var html = sandbox.msgHtml_('U2', 'Hello <b>,\n\nBest regards,\nAlex Agent\n951-555-0100\nagent@enesmarealty.com' + sandbox.msgFooter_('https://x.test/#/unsub/abc', 'U2'));
assert.ok(html.indexOf('&lt;b&gt;') >= 0 && html.indexOf('<img src="https://lh3.googleusercontent.com/d/FILE2"') >= 0 && html.indexOf('<a href="https://x.test/#/unsub/abc"') >= 0, html);
props.MSG_RELAY_HTML = '1';
fetches.length = 0;
failCall(agentTok, { action: 'msgSendEmail', clientId: 'C2', body: 'Hello there', subject: 'Hi', confirmed: true });
var sentH = JSON.parse(fetches[0].opt.payload);
assert.ok(sentH.html && sentH.html.indexOf('<img') >= 0);
assert.ok(sentH.text.indexOf('Hello there\n\nAlex Agent') === 0, sentH.text);
var canonH = ['ts', 'host', 'port', 'secure', 'username', 'from', 'fromName', 'to', 'subject', 'text', 'password'].map(function (k) { return sentH[k] == null ? '' : String(sentH[k]); }).join('\n') + '\n' + sentH.html;
assert.strictEqual(sentH.sig, b64url(crypto.createHmac('sha256', props.MSG_RELAY_KEY).update(canonH).digest()));
delete props.MSG_RELAY_HTML;

// Blueprints
sandbox.insert_('CRM_Groups', { id: 'G2', ownerId: 'U2', name: 'Open house 12/5', createdAt: new Date().toISOString(), createdBy: 'U2', deleted: '' });
sandbox.insert_('CRM_Clients', { id: 'C3', ownerId: 'U2', firstName: 'Mara', lastName: 'Diaz', phone: '951-555-0177', email: 'mara@example.test', type: 'buyer', status: 'Active', tags: '', groups: 'G1,G2', deleted: '' });
call(agentTok, { action: 'msgSaveClient', clientId: 'C3', extra: { smsConsent: 'yes', emailConsent: 'yes' } });
var bps = call(agentTok, { action: 'msgBoot' }).data.blueprints;
var buyer = bps.filter(function (p) { return p.key === 'new_buyer_en'; })[0];
assert.strictEqual(failCall(agentTok, { action: 'msgStartBlueprint', id: buyer.id }).message, 'Pick at least one group.');
var run = call(agentTok, { action: 'msgStartBlueprint', id: buyer.id, groupIds: ['G2'] });
assert.strictEqual(run.ok, true, run.error);
assert.strictEqual(run.data.steps.length, 6);
run.data.steps.forEach(function (s) { assert.ok(s.status === 'approved' || s.status === 'running', JSON.stringify(s)); assert.strictEqual(s.count, 1); });
var camps = sandbox.all_('MsgCampaigns').filter(function (c) { return c.series === run.data.series; });
assert.strictEqual(camps.length, 6);
assert.ok(Date.parse(camps[5].sendAt) - Date.now() > 9 * 86400000, 'day 10 step is scheduled ahead');
assert.ok(/Reply STOP/.test(camps[0].body));
camps.forEach(function (c) { if (c.provider !== 'native_device' && Date.parse(c.sendAt) > Date.now() + 60000) assert.ok(Number(c.nextAt) >= Date.parse(c.sendAt) - 1000, 'auto steps wait for their date'); });
var oh = bps.filter(function (p) { return p.key === 'open_house_invite_es'; })[0];
assert.strictEqual(failCall(agentTok, { action: 'msgStartBlueprint', id: oh.id, groupIds: ['G2'] }).message, 'Pick the open house date.');
var ev = new Date(Date.now() + 10 * 86400000), evs = ev.getFullYear() + '-' + String(ev.getMonth() + 1).padStart(2, '0') + '-' + String(ev.getDate()).padStart(2, '0');
assert.strictEqual(failCall(agentTok, { action: 'msgStartBlueprint', id: oh.id, groupIds: ['G2'], eventDate: evs, details: { open_house_time: 'de 1 a 4 PM' } }).message, 'Add the property address.');
var ohRun = call(agentTok, { action: 'msgStartBlueprint', id: oh.id, groupIds: ['G2'], eventDate: evs, details: { property_address: '12 Oak St, Rialto', open_house_time: 'de 1 a 4 PM' } });
assert.strictEqual(ohRun.ok, true, ohRun.error);
assert.strictEqual(ohRun.data.steps.length, 3);
var ohC = sandbox.all_('MsgCampaigns').filter(function (c) { return c.series === ohRun.data.series; });
assert.ok(/ \d+ de [a-z]+$/.test(ohC[0].fallbacks.open_house_date), ohC[0].fallbacks.open_house_date);
var ohR = sandbox.all_('MsgRecipients').filter(function (r) { return r.campaignId === ohC[1].id; })[0];
assert.ok(/12 Oak St, Rialto el (lunes|martes|miércoles|jueves|viernes|sábado|domingo) \d+ de [a-z]+, de 1 a 4 PM/.test(ohR.body), ohR.body);
assert.ok(/Responda STOP/.test(ohR.body));
var past = new Date(Date.now() - 20 * 86400000), ps = past.getFullYear() + '-' + String(past.getMonth() + 1).padStart(2, '0') + '-' + String(past.getDate()).padStart(2, '0');
var late = call(agentTok, { action: 'msgStartBlueprint', id: oh.id, groupIds: ['G2'], eventDate: ps, details: { property_address: '12 Oak St', open_house_time: '1-4 PM' } });
assert.ok(late.data.steps.every(function (s) { return s.status === 'skipped'; }), 'past open house invites are skipped');
var noOne = call(agentTok, { action: 'msgStartBlueprint', key: 'nurture_en', groupIds: ['G-none'] });
assert.ok(noOne.data.steps.every(function (s) { return s.status === 'draft' && /eligible/.test(s.error); }));

// Spanish STOP words
inbound(Object.assign({ MessageSid: 'SM9', Body: 'START' }, base));
assert.strictEqual(call(agentTok, { action: 'msgClient', clientId: 'C2' }).data.extra.smsOptOut, false);
inbound(Object.assign({ MessageSid: 'SM10', Body: 'Alto' }, base));
assert.strictEqual(call(agentTok, { action: 'msgClient', clientId: 'C2' }).data.extra.smsOptOut, true);

// Personal mailbox is never a business connection
var personal = failCall(agentTok, { action: 'msgSaveConnector', channel: 'email', enabled: true, sender: 'Enesma7@Gmail.com', secret: 'x', config: { provider: 'gmail' } });
assert.ok(/personal address/i.test(personal.message), personal.message);
sandbox.props_().setProperty('MSG_BLOCKED_SENDERS', 'someone.personal@example.test, other@example.test');
assert.ok(/personal address/i.test(failCall(agentTok, { action: 'msgSaveConnector', channel: 'email', enabled: true, sender: 'someone.personal@example.test', secret: 'x', config: {} }).message));
sandbox.props_().setProperty('MSG_BLOCKED_SENDERS', '');

// Email campaigns always use the mailbox, never a mail app
var emC = call(agentTok, { action: 'msgSaveCampaign', name: 'Email blast', channel: 'email', provider: 'native_device', subject: 'Hi', body: 'Hi {{first_name}}', groupIds: ['G1'] });
assert.strictEqual(emC.data.campaign.provider, 'email_connector');

// Delete one item for good: owner of the client or admin
var noteRow = sandbox.insert_('CRM_Notes', { id: 'NDEL1', clientId: 'C2', ownerId: 'U2', userId: 'U1', text: 'Admin wrote this', createdAt: new Date().toISOString() });
var otherNote = sandbox.insert_('CRM_Notes', { id: 'NDEL2', clientId: 'C1', ownerId: 'U1', userId: 'U2', text: 'On admin client', createdAt: new Date().toISOString() });
assert.strictEqual(failCall(agentTok, { action: 'msgDeleteItem', kind: 'note', id: 'NDEL2' }).code, 'NOT_FOUND', 'not your client');
assert.strictEqual(call(agentTok, { action: 'msgDeleteItem', kind: 'note', id: 'NDEL1' }).ok, true, 'own client, any author');
assert.ok(!sandbox.all_('CRM_Notes').some(function (n) { return n.id === 'NDEL1'; }), 'row removed');
assert.strictEqual(call(adminTok, { action: 'msgDeleteItem', kind: 'note', id: 'NDEL2' }).ok, true);
var lg = sandbox.all_('MsgLogs').filter(function (l) { return l.clientId === 'C2'; })[0];
assert.ok(lg, 'a C2 log exists');
assert.strictEqual(call(agentTok, { action: 'msgDeleteItem', kind: 'message', id: lg.id }).ok, true);
assert.ok(!sandbox.all_('MsgLogs').some(function (l) { return l.id === lg.id; }));
assert.strictEqual(failCall(agentTok, { action: 'msgDeleteItem', kind: 'message', id: 'nope' }).code, 'NOT_FOUND');
var cl = call(agentTok, { action: 'msgClient', clientId: 'C2' });
assert.ok(cl.data.logs.every(function (l) { return l.id !== lg.id; }));

// Company default lenders: one read-only copy in each agent's roster, kept in step with the Partners source
sandbox.ensureSheet_('CRM_Lenders');
var syncA = sandbox.syncCompanyLenders();
assert.strictEqual(syncA.lenders, 2);
var coRows = sandbox.all_('CRM_Lenders').filter(function (l) { return /^LCO_/.test(l.id) && l.deleted !== '1'; });
assert.ok(coRows.some(function (l) { return l.ownerId === 'U2' && l.name === 'Eileen Mirabal' && l.nmls === '1587467' && l.email === 'eileen@yourlendingteam.net'; }));
assert.ok(coRows.some(function (l) { return l.ownerId === 'U1' && l.name === 'Mike Berrios' && l.company === 'Integrity Home Finance' && l.nmls === '155795'; }));
assert.strictEqual(sandbox.syncCompanyLenders().added, 0, 'idempotent');
var mine = sandbox.get_('CRM_Lenders', 'LCO_mirabal_U2');
sandbox.update_('CRM_Lenders', mine, { phone: '000-000-0000', deleted: '1' });
var syncB = sandbox.syncCompanyLenders();
assert.strictEqual(syncB.updated, 1);
assert.strictEqual(sandbox.get_('CRM_Lenders', 'LCO_mirabal_U2').deleted, '');
assert.ok(/362.?6087/.test(sandbox.get_('CRM_Lenders', 'LCO_mirabal_U2').phone));

// "All agents" lenders (admin): a company lender in every roster, admin-only edits, safe for older frontends
assert.ok(call('', { action: 'ping' }).data.features.indexOf('crm_lender_all') >= 0, 'ping advertises crm_lender_all');
var allL = { name: 'Dana Loans', company: 'Acme Mortgage', phone: '9095550123', email: 'Dana@Acme.test', nmls: 'NMLS 445566', notes: 'Preferred FHA' };
var agAll = failCall(agentTok, { action: 'crmSaveLender', ownerId: '*', lender: allL });
assert.strictEqual(agAll.code, 'FORBIDDEN', 'agents cannot add for all agents');
assert.ok(!sandbox.all_('CRM_Lenders').some(function (l) { return l.name === 'Dana Loans'; }), 'nothing written for the agent');
var mkAll = call(adminTok, { action: 'crmSaveLender', ownerId: '*', lender: allL });
assert.strictEqual(mkAll.ok, true, mkAll.error);
assert.strictEqual(mkAll.data.allAgents, true);
var allKey = mkAll.data.key;
assert.ok(/^all-[a-z0-9]{10}$/.test(allKey), allKey);
assert.strictEqual(mkAll.data.lender.id, 'LCO_' + allKey + '_U1', 'returns the admin copy');
['U1', 'U2'].forEach(function (u) {
  var r = sandbox.get_('CRM_Lenders', 'LCO_' + allKey + '_' + u);
  assert.ok(r && r.deleted !== '1' && r.ownerId === u, 'copy for ' + u);
  assert.strictEqual(r.email, 'dana@acme.test'); assert.strictEqual(r.nmls, '445566'); assert.strictEqual(r.phone, '909-555-0123'); assert.strictEqual(r.createdBy, 'company');
});
['Transactions', 'Items', 'Documents', 'Notes', 'CRM_Feeds', 'Teams', 'Goals'].forEach(function (n) { try { sandbox.ensureSheet_(n); } catch (e) { } });
if (typeof sandbox.crmBirthdayReady_ !== 'function') sandbox.crmBirthdayReady_ = function () { return false; };   // older Crm.gs copies
var agBoot = call(agentTok, { action: 'crmBoot' });
assert.strictEqual(agBoot.ok, true, agBoot.error);
assert.ok(agBoot.data.lenders.some(function (l) { return l.id === 'LCO_' + allKey + '_U2'; }), 'agent sees it in crmBoot');
assert.ok(!agBoot.data.lenders.some(function (l) { return l.id === 'LCO_' + allKey + '_U1'; }), 'agent sees only their own copy');
assert.strictEqual(failCall(adminTok, { action: 'crmSaveLender', ownerId: '*', lender: { name: 'dana loans', company: 'ACME MORTGAGE' } }).code, 'DUPLICATE');
assert.strictEqual(failCall(adminTok, { action: 'crmSaveLender', ownerId: '*', lender: { name: 'Eileen Mirabal', company: 'Exclusive Mortgage Company' } }).code, 'DUPLICATE', 'Partners lender is already for all');
assert.strictEqual(failCall(adminTok, { action: 'crmSaveLender', ownerId: '*', lender: { name: '' } }).message, 'Lender name is required.');
// agents can't change or remove any company copy; admins can't change Partners ones here
assert.strictEqual(failCall(agentTok, { action: 'crmSaveLender', id: 'LCO_' + allKey + '_U2', lender: Object.assign({}, allL, { phone: '9095550999' }) }).code, 'FORBIDDEN');
assert.strictEqual(failCall(agentTok, { action: 'crmDeleteLender', id: 'LCO_' + allKey + '_U2' }).code, 'FORBIDDEN');
assert.strictEqual(failCall(agentTok, { action: 'crmSaveLender', id: 'LCO_mirabal_U2', lender: { name: 'Hacked' } }).code, 'FORBIDDEN');
assert.strictEqual(failCall(agentTok, { action: 'crmDeleteLender', id: 'LCO_mirabal_U2' }).code, 'FORBIDDEN');
assert.strictEqual(failCall(adminTok, { action: 'crmSaveLender', id: 'LCO_mirabal_U2', lender: { name: 'Eileen X' } }).code, 'FORBIDDEN');
assert.strictEqual(failCall(adminTok, { action: 'crmDeleteLender', id: 'LCO_berrios_U1' }).code, 'FORBIDDEN');
assert.strictEqual(sandbox.get_('CRM_Lenders', 'LCO_' + allKey + '_U2').phone, '909-555-0123', 'unchanged');
assert.strictEqual(sandbox.get_('CRM_Lenders', 'LCO_mirabal_U2').deleted, '', 'Partners copy kept');
// an agent added later gets it on the next sync (same path as the Partners lenders)
addUser('U3', 'agent', 'new.agent@enesmarealty.com');
sandbox.CTX.cache = {};
sandbox.syncCompanyLenders();
assert.ok(sandbox.get_('CRM_Lenders', 'LCO_' + allKey + '_U3'), 'new agent got the all-agents lender');
assert.ok(sandbox.get_('CRM_Lenders', 'LCO_mirabal_U3'), 'and the Partners ones');
// admin edit applies to every copy
var edAll = call(adminTok, { action: 'crmSaveLender', id: 'LCO_' + allKey + '_U2', lender: Object.assign({}, allL, { phone: '909-555-0999' }) });
assert.strictEqual(edAll.ok, true, edAll.error);
['U1', 'U2', 'U3'].forEach(function (u) { assert.strictEqual(sandbox.get_('CRM_Lenders', 'LCO_' + allKey + '_' + u).phone, '909-555-0999'); });
// per-agent lenders still work exactly as before
var own = call(adminTok, { action: 'crmSaveLender', ownerId: 'U2', lender: { name: 'Solo Lender', company: 'Own Co' } });
assert.strictEqual(own.ok, true, own.error);
assert.strictEqual(own.data.lender.ownerId, 'U2'); assert.ok(!/^LCO_/.test(own.data.lender.id)); assert.ok(!own.data.allAgents);
var ownEd = call(agentTok, { action: 'crmSaveLender', id: own.data.lender.id, lender: { name: 'Solo Lender', company: 'Own Co', phone: '9095550111' } });
assert.strictEqual(ownEd.ok, true, ownEd.error);
assert.strictEqual(call(agentTok, { action: 'crmDeleteLender', id: own.data.lender.id }).ok, true);
// admin removes it: every copy soft-deleted, clients that had it show no lender, nothing comes back on sync
sandbox.update_('CRM_Clients', sandbox.get_('CRM_Clients', 'C2'), { lenderId: 'LCO_' + allKey + '_U2' });
var rmAll = call(adminTok, { action: 'crmDeleteLender', id: 'LCO_' + allKey + '_U1' });
assert.strictEqual(rmAll.ok, true, rmAll.error);
assert.strictEqual(rmAll.data.cleared, 1);
assert.strictEqual(sandbox.get_('CRM_Clients', 'C2').lenderId, '');
['U1', 'U2', 'U3'].forEach(function (u) { assert.strictEqual(sandbox.get_('CRM_Lenders', 'LCO_' + allKey + '_' + u).deleted, '1'); });
sandbox.syncCompanyLenders();
assert.strictEqual(sandbox.get_('CRM_Lenders', 'LCO_' + allKey + '_U2').deleted, '1', 'stays removed');
assert.strictEqual(sandbox.get_('CRM_Lenders', 'LCO_mirabal_U2').deleted, '', 'Partners lenders untouched');
assert.ok(!fetches.some(function (f) { return /relay|workers\.dev|mail/i.test(f.url) && /dana|acme/i.test(JSON.stringify(f.opt || {})); }), 'no email for an all-agents lender');

console.log('gas harness ok');

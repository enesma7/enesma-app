/* node lender-email.test.js — lender assignment email: new assignment (one email, agent CC'd), switch, unchanged re-save, no mailbox,
   no lender email, relay CC wire format. Every send is mocked: nothing leaves this process. */
'use strict';
var assert = require('assert'), fs = require('fs'), vm = require('vm'), path = require('path');
var users = [{ id: 'U1', name: 'Enrique Esparza', email: 'enrique@enesmabroker.com', phone: '9095551234', active: '1', role: 'admin' },
             { id: 'U2', name: 'Test Agent', email: 'testagent@enesmabroker.com', phone: '9095552222', active: '1', role: 'agent' }];
var clients = [{ id: 'K1', ownerId: 'U1', firstName: 'Ana', lastName: 'Lopez', phone: '9095550000', email: 'ana@example.com', type: 'buyer', lenderId: '' },
               { id: 'K2', ownerId: 'U2', firstName: 'Bo', lastName: '', phone: '', email: '', type: '', lenderId: '' }];
var lenders = [{ id: 'LCO_berrios_U1', ownerId: 'U1', name: 'Mike Berrios', email: 'berriosteam@ihfloans.com', deleted: '' },
               { id: 'LCO_mirabal_U1', ownerId: 'U1', name: 'Eileen Mirabal', email: 'eileen@yourlendingteam.net', deleted: '' },
               { id: 'L9', ownerId: 'U2', name: 'No Mail', email: '', deleted: '' }];
var notes = [{ id: 'N1', clientId: 'K1', text: 'Pre-approval needed, wants FHA', createdAt: '2026-11-28T10:00:00Z' },
             { id: 'N2', clientId: 'K1', text: 'Email sent: hello\nold', createdAt: '2026-11-28T11:00:00Z' }];
var logs = [], sent = [], conns = { U1: { userId: 'U1', enabled: '1', sender: 'enrique@enesmabroker.com', config: {} } };
var tables = { Users: users, CRM_Clients: clients, CRM_Lenders: lenders, CRM_Notes: notes, MsgLogs: logs, MsgSignatures: [] };
var g = {
  CTX: { body: {}, user: null, cache: {} }, TABLES: {}, JSON_COLS: {}, console: { log: function () {}, warn: function () {}, error: function () {} },
  Logger: { log: function () {} },
  ss_: function () { return { getSheetByName: function () { return null; } }; },
  get_: function (t, id) { return (tables[t] || []).filter(function (r) { return r.id === id; })[0] || null; },
  all_: function (t) { return tables[t] || []; },
  insert_: function (t, o) { (tables[t] = tables[t] || []).push(o); return o; }, update_: function (t, r, p) { return Object.assign(r, p); },
  newId_: function (p) { return p + Math.random().toString(36).slice(2, 8); }, nowIso_: function () { return '2026-11-29T00:00:00Z'; },
  crmLine_: function (v) { return String(v == null ? '' : v).trim(); }, fail_: function (m) { throw new Error(m); }, audit_: function () {},
  crmAddNoteRow_: function (ctx, c, text) { notes.push({ id: 'N' + notes.length + 1, clientId: c.id, text: text, createdAt: '2026-11-29T00:00:01Z' }); },
  props_: function () { return { getProperty: function () { return null; }, setProperty: function () {} }; },
  CRM_ACTIONS: { crmSaveClient: function (ctx) { var c = g.get_('CRM_Clients', ctx.body.id); if ('lenderId' in ctx.body.client) c.lenderId = ctx.body.client.lenderId; return { id: c.id }; } }
};
vm.createContext(g);
vm.runInContext(fs.readFileSync(path.join(__dirname, process.env.MSG_GS || (fs.existsSync(path.join(__dirname, 'Messaging.gs')) ? 'Messaging.gs' : '../Messaging.gs')), 'utf8'), g);
g.msgConn_ = function (u, ch) { return ch === 'email' ? conns[u] || null : null; };
g.msgSecret_ = function () { return 'x'; };
g.msgCapCheck_ = function () {};
var realRelaySend = g.msgRelaySend_;
g.msgRelaySend_ = function (conn, pw, mail) { sent.push(mail); return { id: 'R' + sent.length, cc: mail.cc ? [mail.cc] : [] }; };
function save(user, id, lenderId) { g.CTX = { cache: {} }; var ctx = { user: users.filter(function (u) { return u.id === user; })[0], body: { id: id, client: lenderId === undefined ? {} : { lenderId: lenderId } } }; return g.MSG_ACTIONS.crmSaveClient(ctx); }

// 1. New assignment: ONE email, To = the lender, Cc = the agent; no separate "Copy:" email; logged + note line.
var r = save('U1', 'K1', 'LCO_berrios_U1');
assert.strictEqual(r.lenderEmail.sent, true);
assert.strictEqual(sent.length, 1);
assert.strictEqual(sent[0].cc, 'enrique@enesmabroker.com');
assert.strictEqual(r.lenderEmail.cc, 'enrique@enesmabroker.com'); assert.strictEqual(r.lenderEmail.copied, true);
assert.strictEqual(r.lenderEmail.message, 'Lender emailed.');
assert.strictEqual(sent[0].to, 'berriosteam@ihfloans.com');
assert.strictEqual(sent[0].from, 'enrique@enesmabroker.com');
assert.strictEqual(sent[0].subject, 'New lead assigned by Enrique Esparza');
var lenderBody = 'Hi Mike,\n\nA lead has been assigned to you by Enrique Esparza.\n\nClient: Ana Lopez\nPhone: 909-555-0000\nEmail: ana@example.com\nType: Buyer\nNotes: Pre-approval needed, wants FHA\n\nEnrique Esparza\n909-555-1234\nenrique@enesmabroker.com';
assert.ok(sent[0].text.indexOf(lenderBody) === 0, sent[0].text);
assert.ok(/\nENESMA Realty\nUnsubscribe: https:\/\//.test(sent[0].text), sent[0].text);
assert.ok(!sent.some(function (m) { return /^Copy:/.test(m.subject); }));
assert.ok(!/Haven Ave/.test(sent[0].text));
assert.ok(sent[0].html && /logo-gold\.png/.test(sent[0].html) && />Unsubscribe<\/a>/.test(sent[0].html), sent[0].html);
assert.strictEqual(sent[0].html.split('Enrique Esparza').length, 3, 'name in the body and signature only, not a third footer line');
assert.ok(sent[0].html.indexOf('—') < 0);
assert.strictEqual(logs.length, 1); assert.strictEqual(logs[0].clientId, 'K1'); assert.strictEqual(logs[0].address, 'berriosteam@ihfloans.com');
assert.ok(/^Email sent: New lead assigned by Enrique Esparza/.test(notes[notes.length - 1].text));
// 2. Unchanged re-save (same lender, or lenderId not sent): no email.
r = save('U1', 'K1', 'LCO_berrios_U1'); assert.strictEqual(r.lenderEmail, undefined);
r = save('U1', 'K1'); assert.strictEqual(r.lenderEmail, undefined);
assert.strictEqual(sent.length, 1);
// 3. Switch to another lender: one more email to the new lender.
r = save('U1', 'K1', 'LCO_mirabal_U1');
assert.strictEqual(r.lenderEmail.sent, true); assert.strictEqual(sent.length, 2); assert.strictEqual(sent[1].to, 'eileen@yourlendingteam.net');
assert.strictEqual(sent[1].cc, 'enrique@enesmabroker.com');
assert.ok(/^Hi Eileen,/.test(sent[1].text));
// 4. Removing the lender: no email.
r = save('U1', 'K1', ''); assert.strictEqual(r.lenderEmail, undefined); assert.strictEqual(sent.length, 2);
// 5. No connected mailbox: save succeeds, nothing sent, skip message for the toast.
clients[1].lenderId = ''; tables.CRM_Lenders.push({ id: 'L8', ownerId: 'U2', name: 'Has Mail', email: 'has@mail.com', deleted: '' });
r = save('U2', 'K2', 'L8');
assert.deepStrictEqual([r.id, r.lenderEmail.sent, r.lenderEmail.reason, r.lenderEmail.message], ['K2', false, 'no_mailbox', 'Lender not emailed — connect your mailbox.']);
assert.strictEqual(sent.length, 2); assert.strictEqual(clients[1].lenderId, 'L8');
// 6. Lender without an email: skipped with its own message; empty client lines are left out of the body.
conns.U2 = { userId: 'U2', enabled: '1', sender: 'testagent@enesmabroker.com', config: {} };
r = save('U2', 'K2', 'L9'); assert.strictEqual(r.lenderEmail.reason, 'no_lender_email'); assert.strictEqual(sent.length, 2);
assert.strictEqual(g.msgLenderAssignBody_('Has Mail', 'Test Agent', clients[1], ''), 'Hi Has,\n\nA lead has been assigned to you by Test Agent.\n\nClient: Bo');
// 7. Relay failure never fails the save.
g.msgRelaySend_ = function () { throw new Error('Mailbox rejected the login.'); };
r = save('U2', 'K2', 'L8'); assert.strictEqual(r.id, 'K2'); assert.strictEqual(r.lenderEmail.sent, false); assert.ok(/^Lender not emailed — Mailbox rejected/.test(r.lenderEmail.message));
// 8. Never the personal address.
assert.strictEqual(g.msgBlockedSender_('enesma7@gmail.com'), true);
// 9. CC choice: agent profile email blocked -> falls back to the mailbox sender; never the blocked one; never = To.
g.msgRelaySend_ = function (conn, pw, mail) { sent.push(mail); return { id: 'R' + sent.length, cc: mail.cc ? [mail.cc] : [] }; };
var n0 = sent.length;
users[1].email = 'enesma7@gmail.com'; clients[1].lenderId = '';
r = save('U2', 'K2', 'L8'); assert.strictEqual(r.lenderEmail.sent, true); assert.strictEqual(sent.length, n0 + 1);
assert.strictEqual(sent[n0].cc, 'testagent@enesmabroker.com'); assert.ok(sent.every(function (m) { return !/enesma7@gmail\.com/.test(String(m.cc || '') + m.to); }));
users[1].email = 'has@mail.com'; conns.U2.sender = 'has@mail.com'; clients[1].lenderId = '';   // agent IS the lender: no CC
r = save('U2', 'K2', 'L8'); assert.strictEqual(sent[n0 + 1].cc, ''); assert.strictEqual(r.lenderEmail.copied, false); assert.strictEqual(r.lenderEmail.cc, '');
users[1].email = 'testagent@enesmabroker.com'; conns.U2.sender = 'testagent@enesmabroker.com';
// 10. Relay accepted the lender but refused the CC: still sent, copied=false, no second email.
g.msgRelaySend_ = function (conn, pw, mail) { sent.push(mail); return { id: 'R' + sent.length, cc: [] }; };
clients[1].lenderId = ''; var n1 = sent.length;
r = save('U2', 'K2', 'L8'); assert.strictEqual(r.lenderEmail.sent, true); assert.strictEqual(r.lenderEmail.copied, false); assert.strictEqual(sent.length, n1 + 1);
// 11. Real msgRelaySend_ wire format (UrlFetchApp mocked): cc in the body and in the signed canon; no cc key when absent.
var fetched = [], P = { MSG_RELAY_URL: 'https://mail.test.workers.dev', MSG_RELAY_KEY: 'k' };
g.props_ = function () { return { getProperty: function (k) { return P[k] || null; }, setProperty: function () {} }; };
g.UrlFetchApp = { fetch: function (url, o) { fetched.push(JSON.parse(o.payload)); return { getResponseCode: function () { return 200; }, getContentText: function () { return JSON.stringify({ ok: true, id: 'Q1', cc: fetched[fetched.length - 1].cc ? fetched[fetched.length - 1].cc.split(',') : [] }); } }; } };
g.Utilities = { computeHmacSha256Signature: function (m, k) { return Array.from(require('crypto').createHmac('sha256', k).update(m, 'utf8').digest()); }, Charset: { UTF_8: 'utf8' } };
g.bytesToB64_ = function (b) { return Buffer.from(b.map(function (x) { return x & 255; })).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); };
var conn = { userId: 'U1', sender: 'enrique@enesmabroker.com', config: { host: 'smtp.gmail.com', port: 465 } };
var res = realRelaySend.call(null, conn, 'pw', { to: 'lender@y.co', cc: 'ENRIQUE@enesmabroker.com', from: conn.sender, subject: 'S', text: 'T' });
assert.strictEqual(fetched[0].cc, 'enrique@enesmabroker.com'); assert.strictEqual(JSON.stringify(res.cc), '["enrique@enesmabroker.com"]');
assert.strictEqual(fetched[0].sig, g.msgRelaySig_(g.msgCanon_(fetched[0])));
assert.ok(g.msgCanon_(fetched[0]).split('\n').pop() === 'cc:enrique@enesmabroker.com');
realRelaySend.call(null, conn, 'pw', { to: 'lender@y.co', from: conn.sender, subject: 'S', text: 'T' });              // no cc
assert.ok(!('cc' in fetched[1])); assert.strictEqual(g.msgCanon_(fetched[1]).split('\n').length, 11);
realRelaySend.call(null, conn, 'pw', { to: 'lender@y.co', cc: 'lender@y.co, enesma7@gmail.com, bad', from: conn.sender, subject: 'S', text: 'T' });
assert.ok(!('cc' in fetched[2]));                                                                                       // To, blocked, junk all dropped
// Same canon as the relay Worker's protocol.mjs (relay/protocol.mjs), byte for byte.
var relayDir = path.join(__dirname, 'relay', 'protocol.mjs');
if (fs.existsSync(relayDir)) {
  var src = fs.readFileSync(relayDir, 'utf8').replace(/^export /gm, '').replace(/^import .*$/gm, '');
  var rc = new Function('Buffer', src + '; return canon;')(Buffer);
  assert.strictEqual(rc(fetched[0]), g.msgCanon_(fetched[0])); assert.strictEqual(rc(fetched[1]), g.msgCanon_(fetched[1]));
}
assert.strictEqual(sent.filter(function (m) { return /^Copy:/.test(m.subject); }).length, 0);
console.log('lender-email tests: all passed');
console.log('Sample:\nSubject: ' + sent[0].subject + '\n' + sent[0].text);

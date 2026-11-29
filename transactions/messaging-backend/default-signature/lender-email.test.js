/* node lender-email.test.js — lender assignment email: new assignment, switch, unchanged re-save, no mailbox, no lender email. */
'use strict';
var assert = require('assert'), fs = require('fs'), vm = require('vm'), path = require('path');
var users = [{ id: 'U1', name: 'Enrique Esparza', email: 'enrique@enesmabroker.com', phone: '9095551234', active: '1', role: 'admin' },
             { id: 'U2', name: 'Lilia Amador', email: 'lilia@enesmabroker.com', phone: '9095552222', active: '1', role: 'agent' }];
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
g.msgRelaySend_ = function (conn, pw, mail) { sent.push(mail); return { id: 'R' + sent.length }; };
function save(user, id, lenderId) { g.CTX = { cache: {} }; var ctx = { user: users.filter(function (u) { return u.id === user; })[0], body: { id: id, client: lenderId === undefined ? {} : { lenderId: lenderId } } }; return g.MSG_ACTIONS.crmSaveClient(ctx); }

// 1. New assignment: one email to the lender + the agent's copy; logged + note line.
var r = save('U1', 'K1', 'LCO_berrios_U1');
assert.strictEqual(r.lenderEmail.sent, true);
assert.strictEqual(sent.length, 2);
assert.strictEqual(sent[0].to, 'berriosteam@ihfloans.com');
assert.strictEqual(sent[0].from, 'enrique@enesmabroker.com');
assert.strictEqual(sent[0].subject, 'New lead assigned by Enrique Esparza');
assert.strictEqual(sent[0].text, 'Hi Mike,\n\nA lead has been assigned to you by Enrique Esparza.\n\nClient: Ana Lopez\nPhone: 909-555-0000\nEmail: ana@example.com\nType: Buyer\nNotes: Pre-approval needed, wants FHA\n\nEnrique Esparza\n909-555-1234\nenrique@enesmabroker.com');
assert.strictEqual(sent[1].to, 'enrique@enesmabroker.com');
assert.ok(/^Copy: New lead assigned/.test(sent[1].subject));
assert.ok(!/Unsubscribe|Haven Ave/.test(sent[0].text));
assert.strictEqual(logs.length, 1); assert.strictEqual(logs[0].clientId, 'K1'); assert.strictEqual(logs[0].address, 'berriosteam@ihfloans.com');
assert.ok(/^Email sent: New lead assigned by Enrique Esparza/.test(notes[notes.length - 1].text));
// 2. Unchanged re-save (same lender, or lenderId not sent): no email.
r = save('U1', 'K1', 'LCO_berrios_U1'); assert.strictEqual(r.lenderEmail, undefined);
r = save('U1', 'K1'); assert.strictEqual(r.lenderEmail, undefined);
assert.strictEqual(sent.length, 2);
// 3. Switch to another lender: one more email to the new lender.
r = save('U1', 'K1', 'LCO_mirabal_U1');
assert.strictEqual(r.lenderEmail.sent, true); assert.strictEqual(sent.length, 4); assert.strictEqual(sent[2].to, 'eileen@yourlendingteam.net');
assert.ok(/^Hi Eileen,/.test(sent[2].text));
// 4. Removing the lender: no email.
r = save('U1', 'K1', ''); assert.strictEqual(r.lenderEmail, undefined); assert.strictEqual(sent.length, 4);
// 5. No connected mailbox: save succeeds, nothing sent, skip message for the toast.
clients[1].lenderId = ''; tables.CRM_Lenders.push({ id: 'L8', ownerId: 'U2', name: 'Has Mail', email: 'has@mail.com', deleted: '' });
r = save('U2', 'K2', 'L8');
assert.deepStrictEqual([r.id, r.lenderEmail.sent, r.lenderEmail.reason, r.lenderEmail.message], ['K2', false, 'no_mailbox', 'Lender not emailed — connect your mailbox.']);
assert.strictEqual(sent.length, 4); assert.strictEqual(clients[1].lenderId, 'L8');
// 6. Lender without an email: skipped with its own message; empty client lines are left out of the body.
conns.U2 = { userId: 'U2', enabled: '1', sender: 'lilia@enesmabroker.com', config: {} };
r = save('U2', 'K2', 'L9'); assert.strictEqual(r.lenderEmail.reason, 'no_lender_email'); assert.strictEqual(sent.length, 4);
assert.strictEqual(g.msgLenderAssignBody_('Has Mail', 'Lilia Amador', clients[1], ''), 'Hi Has,\n\nA lead has been assigned to you by Lilia Amador.\n\nClient: Bo');
// 7. Relay failure never fails the save.
g.msgRelaySend_ = function () { throw new Error('Mailbox rejected the login.'); };
r = save('U2', 'K2', 'L8'); assert.strictEqual(r.id, 'K2'); assert.strictEqual(r.lenderEmail.sent, false); assert.ok(/^Lender not emailed — Mailbox rejected/.test(r.lenderEmail.message));
// 8. Never the personal address.
assert.strictEqual(g.msgBlockedSender_('enesma7@gmail.com'), true);
console.log('lender-email tests: all passed');
console.log('Sample:\nSubject: ' + sent[0].subject + '\n' + sent[0].text);

/* Preferred Partners sheet actions against an in-memory Apps Script.
   Run: node transactions/partners-backend/preferred-partners.test.js */
'use strict';
var assert = require('assert');
var fs = require('fs');
var path = require('path');
var vm = require('vm');

var sheets = {};
function makeSheet(name) {
  var rows = [];
  function ensure(r, c) {
    while (rows.length < r) rows.push([]);
    var line = rows[r - 1];
    while (line.length < c) line.push('');
  }
  return {
    name: name,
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
    getRange: function (r, c, nr, nc) {
      nr = nr || 1; nc = nc || 1;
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
        setFontWeight: function () { return this; }
      };
    },
    deleteRow: function (n) { if (n >= 1 && n <= rows.length) rows.splice(n - 1, 1); },
    _rows: function () { return rows; }
  };
}

var users = {
  agentTok: { id: 'U2', role: 'agent', owner: false },
  adminTok: { id: 'U1', role: 'admin', owner: true }
};
var ACTIONS = {};
var READ_ACTIONS = {};
var sandbox = {
  console: console,
  ACTIONS: ACTIONS,
  READ_ACTIONS: READ_ACTIONS,
  SpreadsheetApp: {
    openById: function (id) {
      assert.strictEqual(id, '1NYqdm4aPNcl2yVaMDMQJcoaxQLF2mCPfECBpCKReop4');
      return {
        getSheetByName: function (name) { return sheets[name] || null; },
        insertSheet: function (name) { sheets[name] = makeSheet(name); return sheets[name]; }
      };
    }
  },
  LockService: { getScriptLock: function () { return { waitLock: function () {}, releaseLock: function () {} }; } },
  ContentService: {
    MimeType: { JSON: 'application/json' },
    createTextOutput: function (text) {
      return { s: String(text), getContent: function () { return String(text); }, setMimeType: function () { return this; } };
    }
  },
  authenticate_: function (token) { return users[token] || null; },
  fail_: function (msg, code) { var e = new Error(msg); e.code = code || 'ERR'; throw e; },
  doGet: function () { return sandbox.ContentService.createTextOutput('ENESMA REALTY Transaction Center API'); },
  doPost: function (e) {
    var body = JSON.parse(e.postData.contents);
    var fn = ACTIONS[body.action];
    if (!fn) return sandbox.ContentService.createTextOutput(JSON.stringify({ ok: false, error: 'Unknown action.' }));
    try {
      var user = users[body.token];
      if (!user) return sandbox.ContentService.createTextOutput(JSON.stringify({ ok: false, error: 'Please sign in again.', code: 'AUTH' }));
      var data = fn({ user: user, role: user.role, body: body });
      return sandbox.ContentService.createTextOutput(JSON.stringify({ ok: true, data: data }));
    } catch (err) {
      return sandbox.ContentService.createTextOutput(JSON.stringify({ ok: false, error: err.message, code: err.code || 'ERR' }));
    }
  }
};
vm.createContext(sandbox);
vm.runInContext(fs.readFileSync(path.join(__dirname, 'PreferredPartners.gs'), 'utf8'), sandbox);

assert.strictEqual(typeof ACTIONS.getPreferredPartners, 'function');
assert.strictEqual(READ_ACTIONS.getPreferredPartners, true);

var unauth = JSON.parse(sandbox.doPost({ postData: { contents: JSON.stringify({ action: 'getPreferredPartners' }) } }).getContent());
assert.strictEqual(unauth.ok, false);
assert.strictEqual(unauth.code, 'AUTH');

var got = JSON.parse(sandbox.doPost({ postData: { contents: JSON.stringify({ action: 'getPreferredPartners', token: 'agentTok' }) } }).getContent());
assert.strictEqual(got.ok, true);
assert.strictEqual(got.partners.length, 4);
assert.strictEqual(got.data.partners.length, 4);
assert.deepStrictEqual(got.partners.map(function (p) { return p.id; }), ['escrow-safeguard', 'lender-eileen-mirabal', 'lender-mike-berrios', 'lender-enrique-esparza']);
assert.strictEqual(got.partners[0].contact_name, '');
assert.strictEqual(got.partners[0].company, 'Safeguard Escrow');
assert.strictEqual(got.partners[0].phone, '(909) 966-4488');
assert.strictEqual(got.partners[0].email, 'team@safeguardescrowinc.com');
assert.strictEqual(got.partners[0].aliases, 'safeguard,safe guard,sage guard,safeguardescrow');
assert.strictEqual(got.partners[1].nmls, '1587467');
assert.strictEqual(got.partners[2].email, 'berriosteam@ihfloans.com');
assert.strictEqual(got.partners[3].phone, '');
assert.ok(sheets.Preferred_Partners);
assert.deepStrictEqual(sheets.Preferred_Partners.getRange(1, 1, 1, 11).getValues()[0], ['id', 'type', 'company', 'contact_name', 'phone', 'email', 'nmls', 'aliases', 'active', 'created_at', 'updated_at']);

var again = ACTIONS.getPreferredPartners({ user: users.agentTok, role: 'agent', body: {} });
assert.strictEqual(again.partners.length, 4, 'second read does not duplicate the seed');

var denied = JSON.parse(sandbox.doPost({ postData: { contents: JSON.stringify({ action: 'savePreferredPartner', token: 'agentTok', partner: { type: 'escrow', company: 'Harbor Escrow' } }) } }).getContent());
assert.strictEqual(denied.ok, false);
assert.strictEqual(denied.code, 'FORBIDDEN');

var saved = JSON.parse(sandbox.doPost({ postData: { contents: JSON.stringify({
  action: 'savePreferredPartner', token: 'adminTok',
  partner: { type: 'escrow', company: 'Harbor Escrow', contact_name: 'Nina Cole', phone: '909-555-0144', email: 'nina@harborescrow.test' }
}) } }).getContent());
assert.strictEqual(saved.ok, true);
assert.ok(saved.partner.id);
assert.ok(saved.partner.aliases.indexOf('harbor') >= 0);
assert.ok(saved.partner.aliases.indexOf('nina') >= 0);
assert.strictEqual(saved.partner.aliases, saved.partner.aliases.toLowerCase());
assert.strictEqual(saved.partners.length, 5);
assert.strictEqual(saved.data.partner.company, 'Harbor Escrow');

var updated = ACTIONS.savePreferredPartner({
  user: users.adminTok, role: 'admin',
  body: { partner: { id: saved.partner.id, type: 'escrow', company: 'Harbor Escrow', phone: '909-555-0199', email: 'nina@harborescrow.test', aliases: 'harbor,nina' } }
});
assert.strictEqual(updated.partner.phone, '909-555-0199');
assert.strictEqual(updated.partner.created_at, saved.partner.created_at);
assert.strictEqual(updated.partners.length, 5);

var lender = ACTIONS.savePreferredPartner({
  user: users.adminTok, role: 'admin',
  body: { partner: { type: 'lender', company: 'Pacific Lending', contact_name: 'Ava Chen', email: 'ava@pacificlending.test', nmls: '999001' } }
});
assert.strictEqual(lender.partners.length, 6);

var removed = JSON.parse(sandbox.doPost({ postData: { contents: JSON.stringify({ action: 'deletePreferredPartner', token: 'adminTok', id: saved.partner.id }) } }).getContent());
assert.strictEqual(removed.ok, true);
assert.strictEqual(removed.partners.length, 5);
assert.ok(!removed.partners.some(function (p) { return p.id === saved.partner.id; }));
assert.strictEqual(sheets.Preferred_Partners.getLastRow(), 6, 'deleted row is removed, header plus five partners');

var getDenied = JSON.parse(sandbox.doGet({ parameter: { action: 'getPreferredPartners' } }).getContent());
assert.strictEqual(getDenied.ok, false);
var getOk = JSON.parse(sandbox.doGet({ parameter: { action: 'getPreferredPartners', token: 'agentTok' } }).getContent());
assert.strictEqual(getOk.ok, true);
assert.strictEqual(getOk.partners.length, 5);
var plain = sandbox.doGet({ parameter: {} }).getContent();
assert.ok(String(plain).indexOf('Transaction Center API') >= 0);

var agentDelete = JSON.parse(sandbox.doGet({ parameter: { action: 'deletePreferredPartner', token: 'agentTok', id: lender.partner.id } }).getContent());
assert.strictEqual(agentDelete.code, 'FORBIDDEN');

console.log('transactions/partners-backend/preferred-partners.test.js: all checks passed');

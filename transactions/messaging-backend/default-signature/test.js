/* node test.js — loads the patched Messaging.gs with an in-memory sheet stub and checks the default signature. */
'use strict';
var assert = require('assert'), fs = require('fs'), vm = require('vm'), path = require('path');
function sheet(rows) { return { rows: rows, getLastRow: function () { return rows.length; }, getLastColumn: function () { return Math.max.apply(null, rows.map(function (x) { return x.length; })); },
  getMaxColumns: function () { return this.getLastColumn(); }, insertColumnsAfter: function () {},
  getRange: function (r, c, nr, nc) { nr = nr || 1; nc = nc || 1; return {
    getValues: function () { return rows.slice(r - 1, r - 1 + nr).map(function (x) { var o = []; for (var j = 0; j < nc; j++) o.push(x[c - 1 + j] == null ? '' : x[c - 1 + j]); return o; }); },
    setNumberFormat: function (f) { this.fmt = f; return this; }, setValue: function (v) { while (rows[r - 1].length < c) rows[r - 1].push(''); rows[r - 1][c - 1] = v; return this; } }; } }; }
var users = [
  { id: 'U1', name: 'Enrique Esparza', email: 'enrique@enesmabroker.com', phone: '9095551234', active: '1', role: 'admin' },
  { id: 'U2', name: 'Test Agent', email: 'testagent@example.com', phone: '(909) 555-2222', active: '1', role: 'agent' },     // no DRE anywhere
  { id: 'U3', name: 'Pat Nophone', email: 'pat@example.com', phone: '', active: '1', role: 'agent' },                      // DRE in AgentProfiles only
  { id: 'U4', name: 'Sam Saved', email: 'sam@example.com', phone: '9095553333', active: '1', role: 'agent' }               // has a saved signature
];
var sigs = [{ id: 'MG1', userId: 'U4', emailSig: { name: 'Sam S.', title: 'Realtor', phone: '909-555-3333', email: 'sam@example.com', website: 'sam.com' }, textSig: '- Sam', imageUrl: '' }];
// Users tab: core columns + extra roster columns appended after them (photoUrl, dre). Sheets dropped Enrique's leading zero.
var usersTab = [['id', 'username', 'name', 'email', 'phone', 'role', 'photoUrl', 'dre']].concat(users.map(function (u) { return [u.id, u.email, u.name, u.email, u.phone, u.role, '', u.id === 'U1' ? 1926362 : '']; }));
var profilesTab = [['Email', 'DRE #', 'Bio'], ['PAT@example.com', '02000000', 'x']];
var tabs = { Users: sheet(usersTab), AgentProfiles: sheet(profilesTab) };
var lenders = [{ id: 'LCO_berrios_U1', ownerId: 'U1', name: 'Mike Berrios', company: 'Integrity Home Finance', phone: '909-841-3843', email: 'berriosteam@ihfloans.com', nmls: '', notes: 'Company lender (Agent Hub Partners). Team: Jorge Merlos 213-718-1696.', deleted: '' }];
var updates = [], props = {};
var g = {
  CTX: { body: {}, user: null, cache: {} }, TABLES: {}, JSON_COLS: {}, console: console, Logger: { log: function () {} },
  ss_: function () { return { getSheetByName: function (n) { return n === 'CRM_Lenders' ? {} : tabs[n] || null; } }; },
  get_: function (t, id) { return t === 'Users' ? users.filter(function (u) { return u.id === id; })[0] || null : null; },
  all_: function (t) { return t === 'MsgSignatures' ? sigs : t === 'Users' ? users : t === 'CRM_Lenders' ? lenders : []; },
  update_: function (t, r, p) { Object.assign(r, p); updates.push(t); return r; }, insert_: function (t, o) { updates.push(t); return o; },
  crmLine_: function (v) { return String(v == null ? '' : v).replace(/[\r\n]+/g, ' ').trim(); },
  fail_: function (m) { throw new Error(m); }, nowIso_: function () { return '2026-11-29T00:00:00Z'; }, audit_: function () {},
  props_: function () { return { getProperty: function (k) { return props[k] || null; }, setProperty: function (k, v) { props[k] = v; } }; },
  CacheService: (function () { var m = {}; return { getScriptCache: function () { return { get: function (k) { return m[k] || null; }, put: function (k, v) { m[k] = v; }, remove: function (k) { delete m[k]; } }; } }; })(),
  UrlFetchApp: { fetch: function () { throw new Error('offline'); } }, hasRole_: function (u, r) { return u.role === r; }
};
vm.createContext(g);
vm.runInContext(fs.readFileSync(path.join(__dirname, process.env.MSG_GS || (fs.existsSync(path.join(__dirname, 'Messaging.gs')) ? 'Messaging.gs' : '../Messaging.gs')), 'utf8'), g);
users.forEach(function (u, i) { u._row = i + 2; });
function lines(id) { return g.msgSigLines_(g.msgSignature_(id)); }

// 1. Full data: name / phone / email / DRE# (leading zero restored), no ENESMA name, no office address.
assert.strictEqual(lines('U1'), 'Enrique Esparza\n909-555-1234\nenrique@enesmabroker.com\nDRE# 01926362');
assert.ok(!/ENESMA Realty|Haven Ave/.test(lines('U1')));
assert.strictEqual(g.msgSignature_('U1').text, '- Enrique Esparza, ENESMA Realty');   // brokerage name, no DRE #
assert.strictEqual(g.msgSigPub_('U1').saved, false);
assert.strictEqual(g.msgSigPub_('U1').defaults.email.dre, '01926362');   // Signatures page prefill
var sample1 = lines('U1'), sample3 = lines('U3');
// 2. Missing DRE: no "DRE#" line at all.
assert.strictEqual(lines('U2'), 'Test Agent\n909-555-2222\ntestagent@example.com');
// 3. Missing phone: phone line skipped; DRE found in AgentProfiles by email (case-insensitive).
assert.strictEqual(lines('U3'), 'Pat Nophone\npat@example.com\nDRE# 02000000');
// 4. Saved signature untouched (no DRE line added, own text kept).
assert.strictEqual(lines('U4'), 'Sam S.\nRealtor\n909-555-3333\nsam@example.com\nsam.com');
assert.strictEqual(g.msgSignature_('U4').text, '- Sam');
// 5. Email body + HTML render.
assert.strictEqual(g.msgWithSig_('U1', 'Hi Alex,\n\nThanks.\n\nBest regards,'), 'Hi Alex,\n\nThanks.\n\nBest regards,\nEnrique Esparza\n909-555-1234\nenrique@enesmabroker.com\nDRE# 01926362');
assert.ok(/DRE# 01926362<\/div>/.test(g.msgHtml_('U1', g.msgWithSig_('U1', 'Hello'))));
// Script cache: a fresh request (new CTX) still gets the DRE from the cached index.
g.CTX.cache = {}; assert.strictEqual(lines('U1').split('\n')[3], 'DRE# 01926362');
// 6. DRE cleanup.
assert.strictEqual(g.msgCleanDre_('DRE# 01926362'), '01926362');
assert.strictEqual(g.msgCleanDre_(''), '');
// 7. Saving a signature keeps an optional DRE; junk DRE is rejected.
g.msgReady_ = function () {};
g.newId_ = function (p) { return p + '9'; };
g.insert_ = function (t, o) { if (t === 'MsgSignatures') sigs.push(o); return o; };
var saved = g.MSG_ACTIONS.msgSaveSignature({ user: { id: 'U2' }, body: { email: { name: 'Test Agent', phone: '909-555-2222', email: 'testagent@example.com', dre: '2000000' }, text: '- Test' } });
assert.strictEqual(saved.signature.saved, true);
assert.strictEqual(lines('U2'), 'Test Agent\n909-555-2222\ntestagent@example.com\nDRE# 02000000');
assert.throws(function () { g.MSG_ACTIONS.msgSaveSignature({ user: { id: 'U2' }, body: { email: { dre: 'abc' }, text: '' } }); }, /DRE/);
// 8. Company lender sync fills Mike Berrios's NMLS on an existing row (partners.json offline -> built-in copy).
var r = g.msgSyncCompanyLenders_(true);
assert.strictEqual(lenders.filter(function (l) { return l.id === 'LCO_berrios_U1'; })[0].nmls, '155795');
assert.ok(r.updated >= 1);
// 9. No address of any kind in a default signature (office or agent).
users.forEach(function (u) { assert.ok(!/Haven Ave|Rancho|CA 9\d{4}|ENESMA Realty/i.test(g.msgSigLines_({ email: g.msgSignature_(u.id).defaults.email }))); });
// 10. Admin sets DRE at onboarding / edit: written to the Users tab 'dre' column as text, used by the default signature at once.
g.audit_ = function () {}; g.CTX = { cache: {} };
var adminCtx = { user: users[0], role: 'admin', body: { userId: 'U2', dre: '02099999' } };
assert.deepStrictEqual(JSON.parse(JSON.stringify(g.MSG_ACTIONS.setUserDre(adminCtx))), { userId: 'U2', dre: '02099999' });
assert.strictEqual(usersTab[2][7], '02099999');
sigs.splice(1);   // drop U2's saved signature from step 7 so the default shows
assert.strictEqual(lines('U2'), 'Test Agent\n909-555-2222\ntestagent@example.com\nDRE# 02099999');
assert.throws(function () { g.MSG_ACTIONS.setUserDre({ user: users[0], role: 'admin', body: { userId: 'U2', dre: '' } }); }, /Enter the DRE #/);   // required for agents
assert.throws(function () { g.MSG_ACTIONS.setUserDre({ user: users[0], role: 'admin', body: { userId: 'U2', dre: '123' } }); }, /8-digit/);
assert.throws(function () { g.MSG_ACTIONS.setUserDre({ user: users[1], role: 'agent', body: { userId: 'U2', dre: '02099999' } }); }, /Admins only/);
// Users tab without a dre column: the header is added after the last used column (core columns untouched).
var bare = [['id', 'username', 'name', 'email', 'phone', 'role'], ['U3', 'pat@example.com', 'Pat', 'pat@example.com', '', 'agent']];
tabs.Users = sheet(bare); g.TABLES.Users = ['id', 'username', 'name', 'email', 'phone', 'role', 'x1', 'x2'];
users[2]._row = 2;
g.MSG_ACTIONS.setUserDre({ user: users[0], role: 'admin', body: { userId: 'U3', dre: '01234567' } });
assert.strictEqual(bare[0][8], 'dre'); assert.strictEqual(bare[1][8], '01234567'); assert.strictEqual(bare[1][5], 'agent');
assert.strictEqual(JSON.parse(JSON.stringify(g.MSG_ACTIONS.getUserDres({ user: users[0], role: 'admin', body: {} }))).dres.U3, '01234567');
console.log('default-signature tests: all passed');
console.log('U1 default:\n' + sample1 + '\n\nU2 (no DRE, before saving):\n' + 'Test Agent\n909-555-2222\ntestagent@example.com' + '\n\nU3 (no phone):\n' + sample3);
// 10. Client footer: no repeated name or dash line; logo sits under the DRE# inside the signature, then masked Unsubscribe.
(function () {
  var ft = g.msgFooter_('https://x.test/u', 'U1');
  assert.strictEqual(ft, '\nENESMA Realty\nUnsubscribe: https://x.test/u');
  assert.ok(!/Haven Ave|Rancho|DRE|—|Enrique/.test(ft));
  var html = g.msgHtml_('U1', g.msgWithSig_('U1', 'Hi') + ft);
  assert.ok(/<div style="border-left:3px solid #D5BE87[^"]*">[\s\S]*<img src="https:\/\/app\.enesmarealty\.com\/hub\/assets\/logo-gold\.png"[^>]*alt="ENESMA Realty"[^>]*margin:8px 0 6px 0"><a href="https:\/\/x\.test\/u"[^>]*>Unsubscribe<\/a><\/div><\/div>$/.test(html), html);
  assert.ok(html.indexOf('</div><img') < 0, 'logo is inside the signature box, not after it');
  assert.ok(html.indexOf('—') < 0 && html.split('Enrique Esparza').length === 2, 'agent name appears once, no dash line');
  assert.ok(!/Haven Ave|Rancho|Unsubscribe:|>https:\/\/x\.test/.test(html));
  assert.ok(typeof g.MSG_ACTIONS.msgUnsubscribe === 'function');   // old links keep working
  assert.ok(!/Haven Ave|Rancho/.test(g.msgSignature_('U2').text));
  assert.strictEqual(g.msgSmsBrand_('Hi Maria'), 'Hi Maria\nENESMA Realty');
  assert.strictEqual(g.msgSmsBrand_('- Enrique Esparza, ENESMA Realty'), '- Enrique Esparza, ENESMA Realty');
})();
console.log('footer ok');

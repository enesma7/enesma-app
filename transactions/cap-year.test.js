/* Calendar-year cap, proration, rollover, progress, and non-admin ignore. Run: node transactions/cap-year.test.js */
'use strict';
const fs = require('fs'), path = require('path'), assert = require('assert'), vm = require('vm');
const C = require('../shared/cap-year.js');

const months = [
  [1, 10000], [2, 9167], [3, 8333], [4, 7500], [5, 6667], [6, 5833],
  [7, 5000], [8, 4167], [9, 3333], [10, 2500], [11, 1667], [12, 833]
];
months.forEach(function (row) {
  const join = '2026-' + String(row[0]).padStart(2, '0') + '-15';
  assert.strictEqual(C.prorateCap(10000, join), row[1], 'prorate month ' + row[0]);
  assert.strictEqual(C.prorateCap(10000, join) === 10000 || row[0] !== 1, true);
});
assert.strictEqual(C.prorateCap(10000, '2026-07-01'), 5000);
assert.strictEqual(C.prorateCap(10000, '2026-01-31'), 10000);
assert.strictEqual(C.prorateCap(10000, '2026-12-01'), 833);

const unchecked = C.planFrom({ capBase: 10000, capProrate: '', effectiveDate: '2026-07-15' });
assert.strictEqual(unchecked.capProrate, false);
assert.strictEqual(C.capForYear({ capAmount: 10000, capProrate: '' }, 2026), 10000);
assert.strictEqual(C.capForYear({ capAmount: 10000 }, 2027), 10000);

const prorated = { capAnnual: 10000, capFirstYear: 5000, capProrate: '1', capJoinDate: '2026-07-15', capAmount: 5000 };
assert.strictEqual(C.capForYear(prorated, 2026), 5000);
assert.strictEqual(C.capForYear(prorated, 2027), 10000);
assert.strictEqual(C.capForYear(prorated, 2025), 10000);

const existing = { capAmount: 10000 };
assert.strictEqual(C.capForYear(existing, 2026), 10000);
assert.strictEqual(C.capForYear(existing, 2027), 10000);
assert.strictEqual(C.planFrom(existing).capProrate, false);

assert.strictEqual(C.txnYear({ closedAt: '2026-12-31T23:30:00' }), 2026);
assert.strictEqual(C.txnYear({ closedAt: '2027-01-01' }), 2027);
assert.strictEqual(C.pacificYear(new Date('2027-01-01T07:30:00Z')), 2026); // 11:30 PM Pacific on Dec 31
assert.strictEqual(C.pacificYear(new Date('2027-01-01T08:30:00Z')), 2027); // 12:30 AM Pacific on Jan 1

const deals = [
  { id: 'T1', status: 'Closed', closedAt: '2026-03-10', brokerage: 4000 },
  { id: 'T2', status: 'Closed', closedAt: '2026-08-02', brokerage: 1500 },
  { id: 'T3', status: 'Closed', closedAt: '2027-01-01', brokerage: 2000 },
  { id: 'T4', status: 'Closed', closedAt: '2026-12-31', brokerage: 4500 },
  { id: 'T5', status: 'Closed', closedAt: '2026-06-01', brokerage: 900, type: 'commercial' },
  { id: 'T6', status: 'Active', closedAt: '', brokerage: 800 }
];
const mid = C.capProgress(prorated, 2026, deals, 'T4');
assert.strictEqual(mid.capAmount, 5000);
assert.strictEqual(mid.paid, 5500);
assert.strictEqual(mid.reached, true);
const beforeClose = C.capProgress(prorated, 2026, deals, 'T4');
assert.ok(beforeClose.paid < 5500 + 4500);
const dec = C.capProgress({ capAmount: 10000 }, 2026, deals, null);
assert.strictEqual(dec.paid, 10000);
assert.strictEqual(dec.reached, true);
const jan = C.capProgress(prorated, 2027, deals, null);
assert.strictEqual(jan.capAmount, 10000);
assert.strictEqual(jan.paid, 2000);
assert.strictEqual(jan.reached, false);
const frozen = JSON.stringify(deals);
C.capProgress(prorated, 2026, deals, null);
assert.strictEqual(JSON.stringify(deals), frozen, 'progress does not rewrite deals');

/* Cap.gs math matches the shared module, and a non-admin flag is ignored by the onboarding saver. */
const gs = fs.readFileSync(path.join(__dirname, 'cap-backend', 'Cap.gs'), 'utf8');
const sandbox = {
  TABLES: { EB_Agents: ['id', 'capAmount'] },
  Utilities: { formatDate: function (d, tz, fmt) {
    const ymd = new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
    return fmt === 'yyyy-MM-dd' ? ymd : ymd;
  } },
  console: console
};
vm.createContext(sandbox);
vm.runInContext(gs.replace(/\(function \(\) \{\s*if \(typeof cdaSplit_[\s\S]*$/, ''), sandbox);
months.forEach(function (row) {
  const join = '2026-' + String(row[0]).padStart(2, '0') + '-15';
  assert.strictEqual(sandbox.capProrate_(10000, join), row[1], 'Cap.gs month ' + row[0]);
  assert.strictEqual(sandbox.capProrate_(10000, join), C.prorateCap(10000, join));
});
assert.strictEqual(sandbox.capForYear_({ capAmount: 10000 }, {}, 2026), 10000);
assert.strictEqual(sandbox.capForYear_({ capAnnual: 10000, capFirstYear: 833, capProrate: '1', capJoinDate: '2026-12-04' }, {}, 2026), 833);
assert.strictEqual(sandbox.capForYear_({ capAnnual: 10000, capFirstYear: 833, capProrate: '1', capJoinDate: '2026-12-04' }, {}, 2027), 10000);

/* Not prorated: capAmount wins over a stale capAnnual, and a blank cap falls back to the onboarding cap. */
assert.strictEqual(sandbox.capForYear_({ capAmount: 8000, capAnnual: 10000, capProrate: '' }, {}, 2026), 8000);
assert.strictEqual(sandbox.capForYear_({ capAmount: '', capAnnual: 10000, capProrate: '' }, { capBase: 10000 }, 2026), 10000);
assert.strictEqual(sandbox.capForYear_({ capAmount: '', capAnnual: '', capProrate: '' }, { capBase: 9000 }, 2026), 9000);

/* Posted-cap sync. Forms show the applicable cap. */
const rows = {};
sandbox.get_ = function (table, id) { return table === 'EB_Agents' ? rows[id] || null : null; };
sandbox.all_ = function () { return []; };
sandbox.update_ = function (table, row, patch) { Object.keys(patch).forEach(function (k) { row[k] = patch[k]; }); return row; };
sandbox.nowIso_ = function () { return '2026-07-15T00:00:00Z'; };
sandbox.sheet_ = function () { return { getLastColumn: function () { return 8; }, getRange: function () { return { getValues: function () { return [['id', 'capAmount', 'capAnnual', 'capFirstYear', 'capProrate', 'capJoinDate']]; }, setValue: function () {} }; }, getMaxColumns: function () { return 12; }, insertColumnsAfter: function () {} }; };
sandbox.capPacificYear_ = function () { return 2026; };
sandbox.capPacificYmd_ = function () { return '2026-07-15'; };

function seed(id, row) { rows[id] = Object.assign({ id: id }, row); }
seed('plain', { capAmount: '10000', capAnnual: '10000', capFirstYear: '10000', capProrate: '', capJoinDate: '' });
const plainBefore = Object.assign({}, rows.plain);
rows.plain.capAmount = '8000';
sandbox.capSyncPosted_('plain', '8000', plainBefore);
assert.strictEqual(sandbox.capForYear_(rows.plain, {}, 2026), 8000, 'a non-prorated cap edit takes effect');
const plainCleared = Object.assign({}, rows.plain);
rows.plain.capAmount = '';
sandbox.capSyncPosted_('plain', '', plainCleared);
assert.strictEqual(rows.plain.capAmount, '');
assert.strictEqual(sandbox.capForYear_(rows.plain, { capBase: 10000 }, 2026), 10000, 'clearing a non-prorated cap falls back to the onboarding cap');

seed('july', { capAmount: '5000', capAnnual: '10000', capFirstYear: '5000', capProrate: '1', capJoinDate: '2026-07-15' });
const julyBefore = Object.assign({}, rows.july);
sandbox.capSyncPosted_('july', '5000', julyBefore);
assert.strictEqual(rows.july.capAnnual, '10000', 'posting the displayed prorated cap does not change the annual cap');
assert.strictEqual(rows.july.capFirstYear, '5000', 'posting the displayed prorated cap does not re-prorate');
assert.strictEqual(rows.july.capAmount, '5000');

sandbox.capSyncPosted_('july', '12000', Object.assign({}, rows.july));
assert.strictEqual(rows.july.capAnnual, '12000', 'a prorated cap edit is the new annual cap');
assert.strictEqual(Number(rows.july.capFirstYear), 6000, 'first year is recalculated from the stored July join date');
assert.strictEqual(rows.july.capJoinDate, '2026-07-15');

/* setAgentSplit, E-Books save, and user create/save all post capAmount. The same sync covers each. */
seed('ebooks', { capAmount: '5000', capAnnual: '10000', capFirstYear: '5000', capProrate: '1', capJoinDate: '2026-07-15' });
sandbox.capSyncPosted_('ebooks', 5000, Object.assign({}, rows.ebooks));
assert.strictEqual(rows.ebooks.capAnnual, '10000');
assert.strictEqual(rows.ebooks.capFirstYear, '5000');
sandbox.capSyncPosted_('ebooks', '9000', Object.assign({}, rows.ebooks));
assert.strictEqual(rows.ebooks.capAnnual, '9000');
assert.strictEqual(Number(rows.ebooks.capFirstYear), 4500);

/* Referring-agent save posts the annual base. That must not prorate an already prorated referrer again. */
seed('referrer', { capAmount: '5000', capAnnual: '10000', capFirstYear: '5000', capProrate: '1', capJoinDate: '2026-07-15' });
sandbox.capSyncPosted_('referrer', '10000', Object.assign({}, rows.referrer));
assert.strictEqual(rows.referrer.capAnnual, '10000');
assert.strictEqual(rows.referrer.capFirstYear, '5000');
assert.strictEqual(rows.referrer.capAmount, '5000');
sandbox.capSyncPosted_('referrer', '5000', Object.assign({}, rows.referrer));
assert.strictEqual(rows.referrer.capAnnual, '10000');
assert.strictEqual(rows.referrer.capFirstYear, '5000');

const appSrc = fs.readFileSync(path.join(__dirname, 'app.js'), 'utf8');
assert.ok(appSrc.includes("prof.capAmount = qs('#pCap', m).value.trim()"), 'E-Books posts the displayed cap');
assert.ok(appSrc.includes("capAmount: capRaw"), 'Edit User posts the displayed cap through setAgentSplit');
assert.ok(gs.includes('saveAgentSplit_ = function'), 'Cap.gs wraps saveAgentSplit_ for user save and referrer updates');
assert.ok(gs.includes('EB_ACTIONS.ebSaveAgentProfile'), 'Cap.gs wraps the E-Books agent save');

const ob = fs.readFileSync(path.join(__dirname, 'onboarding-backend', 'Onboarding.gs'), 'utf8');
assert.ok(ob.includes("capProrate"), 'onboarding stores the prorate flag');
assert.ok(/function obProrateWanted_/.test(ob), 'non-admin prorate flag is ignored');
assert.ok(ob.includes('if (!ctx || (!obIsAdmin_(ctx) && !obIsOwner_(ctx))) return false;'), 'only admin or owner can set prorate');
const want = new Function('obIsAdmin_', 'obIsOwner_', 'obTruthy_', ob.slice(ob.indexOf('function obProrateWanted_'), ob.indexOf('function obPacificToday_')) + '\nreturn obProrateWanted_;');
const prorateWanted = want(ctx => ctx && ctx.role === 'admin', ctx => ctx && ctx.user && ctx.user.owner === '1', v => v === true || v === '1');
assert.strictEqual(prorateWanted({ capProrate: true }, { role: 'agent', user: { owner: '' } }), false);
assert.strictEqual(prorateWanted({ capProrate: true }, { role: 'admin', user: { owner: '' } }), true);
assert.strictEqual(prorateWanted({ capProrate: true }, { role: 'admin', user: { owner: '1' } }), true);
assert.strictEqual(prorateWanted({ capProrate: false }, { role: 'admin', user: { owner: '1' } }), false);

const ui = fs.readFileSync(path.join(__dirname, '..', 'esign', 'onboarding.js'), 'utf8');
assert.ok(ui.includes("' Prorate Cap'"), 'checkbox label');
assert.ok(ui.includes('showSplit ?'), 'checkbox is admin-only with the cap field');
assert.ok(!/January 1|Jan 1|anniversary/i.test(ui), 'UI does not mention the reset');

console.log('cap-year tests passed');

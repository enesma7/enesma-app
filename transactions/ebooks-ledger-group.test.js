/* Owner ledger groups entries that share a txnId into one card. Manual rows stay single cards.
   Run: node transactions/ebooks-ledger-group.test.js */
'use strict';
var assert = require('assert');
var fs = require('fs');
var vm = require('vm');

var app = fs.readFileSync(__dirname + '/app.js', 'utf8');
var css = fs.readFileSync(__dirname + '/app.css', 'utf8');
var html = fs.readFileSync(__dirname + '/index.html', 'utf8');
var mockSrc = fs.readFileSync(__dirname + '/mock.js', 'utf8');

assert.ok(html.indexOf('app.js?v=113') >= 0);
assert.ok(html.indexOf('app.css?v=93') >= 0);
assert.ok(app.indexOf('function ebLedgerItems') >= 0);
assert.ok(app.indexOf('function ebTxnCard') >= 0);
assert.ok(app.indexOf('function ebGroupNet') >= 0);
assert.ok(app.indexOf('function ebGroupDate') >= 0);
assert.ok(app.indexOf('function ebGroupRow') >= 0);
assert.ok(app.indexOf('ebLedgerItems(rows).map(ebLedgerCard)') >= 0);
assert.ok(app.indexOf("rows.map(ebEntryCard)") < 0, 'ledger no longer maps every entry to its own card');
assert.ok(app.indexOf("qsa('.eblist [data-id]')") >= 0);
assert.ok(app.indexOf('ebDeleteEntry(e)') >= 0);
assert.ok(app.indexOf("((EB.data && EB.data.entries) || []).forEach(function (e) { add(e.txnId); })") >= 0);
assert.ok(css.indexOf('.ebgrp-row{') >= 0);
assert.ok(css.indexOf('border-top:1px solid rgba(0,0,7,.08)') >= 0);
assert.ok(css.indexOf('.ebgrp-addr{') >= 0);
assert.ok(css.indexOf('.ebgrp-kind{') >= 0);
assert.ok(css.indexOf('.ebgrp-date{') >= 0);

function grab(name) {
  var start = app.indexOf('function ' + name + '(');
  assert.ok(start >= 0, name);
  var i = app.indexOf('{', start), depth = 0, j;
  for (j = i; j < app.length; j++) {
    if (app[j] === '{') depth++;
    else if (app[j] === '}') { depth--; if (!depth) return app.slice(start, j + 1); }
  }
  throw new Error('unclosed ' + name);
}

var box = {
  EB: {
    data: {
      categories: [
        { id: 'C1', name: 'Commission Income' },
        { id: 'C2', name: 'Compliance Fee' },
        { id: 'C3', name: 'Agent Commission' },
        { id: 'C4', name: 'Advertising & Marketing' }
      ],
      txns: [{ id: 'Tmary', title: '17455 Marygold Ave, Bloomington' }],
      entries: []
    },
    txns: {
      Tmary: { id: 'Tmary', intake: { address: '17455 Marygold Ave', unit: '74', city: 'Bloomington', state: 'CA', zip: '92316' } }
    }
  }
};
vm.createContext(box);
vm.runInContext(
  grab('h') + '\n' + grab('addrLines') + '\n' + grab('ebM') + '\n' + grab('ebCat') + '\n' + grab('ebTxn') + '\n' +
  grab('ebDay') + '\n' + grab('ebPendTxn') + '\n' + grab('ebPendAddrHtml') + '\n' + grab('ebPayeeKind') + '\n' +
  grab('ebSignedAmt') + '\n' + grab('ebIco') + '\n' + grab('ebEntryActs') + '\n' + grab('ebGroupNet') + '\n' + grab('ebGroupDate') + '\n' +
  grab('ebLedgerItems') + '\n' + grab('ebGroupAddrHtml') + '\n' + grab('ebGroupRow') + '\n' + grab('ebTxnCard') + '\n' +
  'this.ebGroupNet=ebGroupNet;this.ebGroupDate=ebGroupDate;this.ebLedgerItems=ebLedgerItems;this.ebTxnCard=ebTxnCard;this.ebGroupRow=ebGroupRow;this.ebPendAddrHtml=ebPendAddrHtml;',
  box
);

var mary = [
  { id: 'EEmaryInc', type: 'income', date: '2026-12-18', amount: 5000, categoryId: 'C1', payeeType: '', payeeName: 'ENESMA Realty', txnId: 'Tmary', createdAt: '2026-12-18T10:00:00.000Z' },
  { id: 'EEmaryFee', type: 'income', date: '2026-12-18', amount: 350, categoryId: 'C2', payeeType: '', payeeName: 'ENESMA Realty', txnId: 'Tmary', createdAt: '2026-12-18T10:00:01.000Z' },
  { id: 'EEmaryPay', type: 'expense', date: '2026-12-18', amount: 4750, categoryId: 'C3', payeeType: 'agent', payeeName: 'Lilia Amador', txnId: 'Tmary', createdAt: '2026-12-18T10:00:02.000Z' }
];
var signs = { id: 'EE1', type: 'expense', date: '2026-04-02', amount: 275, categoryId: 'C4', payeeType: 'vendor', payeeName: 'Bright Signs Co.', txnId: '', createdAt: '2026-04-02T10:00:00.000Z' };
var rows = mary.concat([signs]).sort(function (a, b) { return b.date.localeCompare(a.date) || String(b.createdAt).localeCompare(String(a.createdAt)); });
var items = box.ebLedgerItems(rows);
assert.strictEqual(items.length, 2, 'Marygold rows collapse to one group, signs stay single');
assert.ok(items[0].txnId === 'Tmary' && items[0].rows.length === 3, 'newest group is first');
assert.ok(items[1].single && items[1].single.id === 'EE1');
assert.strictEqual(box.ebGroupNet(mary), 600);

var card = box.ebTxnCard(items[0]);
assert.ok(card.indexOf('class="ebent ebgrp"') >= 0);
assert.ok(card.indexOf('<span class="ebaddr1">17455 Marygold Ave #74</span>') >= 0);
assert.ok(card.indexOf('<span class="ebaddr2">Bloomington, CA 92316</span>') >= 0);
assert.ok(card.indexOf('Dec 18, 2026') >= 0);
assert.strictEqual((card.match(/Dec 18, 2026/g) || []).length, 1, 'date appears once in the group header');
assert.strictEqual((card.match(/17455 Marygold Ave/g) || []).length, 1, 'address appears once in the group header');
mary.forEach(function (e) {
  var row = box.ebGroupRow(e);
  assert.ok(row.indexOf('Dec 18') < 0, 'group rows do not repeat the date');
  assert.ok(row.indexOf('Marygold') < 0 && row.indexOf('Bloomington') < 0, 'group rows do not repeat the address');
});
assert.ok(card.indexOf('+$600.00') >= 0);
assert.ok(card.indexOf('ENESMA Realty') >= 0);
assert.ok(card.indexOf('Lilia Amador') >= 0);
assert.ok(card.indexOf('ebgrp-kind">Agent<') >= 0);
assert.ok(card.indexOf('Commission Income') >= 0);
assert.ok(card.indexOf('Compliance Fee') >= 0);
assert.ok(card.indexOf('Agent Commission') >= 0);
assert.ok(card.indexOf('Agent Commission Payouts') < 0);
assert.ok(card.indexOf('+$5,000.00') >= 0);
assert.ok(card.indexOf('+$350.00') >= 0);
assert.ok(card.indexOf('−$4,750.00') >= 0);
assert.strictEqual((card.match(/data-id="/g) || []).length, 3);
assert.strictEqual((card.match(/class="ebico-btn ebEd"/g) || []).length, 3);
assert.strictEqual((card.match(/class="ebico-btn ebDel"/g) || []).length, 3);
assert.ok(card.indexOf('Bright Signs') < 0);

var incomeOnly = box.ebLedgerItems(mary.filter(function (e) { return e.type === 'income'; }));
assert.strictEqual(incomeOnly.length, 1);
assert.strictEqual(incomeOnly[0].rows.length, 2);
assert.strictEqual(box.ebGroupNet(incomeOnly[0].rows), 5350);
assert.strictEqual(box.ebLedgerItems([]).length, 0, 'empty filter hides the group');
assert.strictEqual(box.ebLedgerItems([signs])[0].single.id, 'EE1');
var mixed = [
  { id: 'A', type: 'income', date: '2026-12-10', amount: 100, categoryId: 'C1', payeeName: 'ENESMA Realty', txnId: 'Tmary' },
  { id: 'B', type: 'expense', date: '2026-12-18', amount: 40, categoryId: 'C3', payeeType: 'agent', payeeName: 'Lilia Amador', txnId: 'Tmary' }
];
assert.strictEqual(box.ebGroupDate(mixed), '2026-12-18');
var mixedCard = box.ebTxnCard({ txnId: 'Tmary', rows: mixed });
assert.ok(mixedCard.indexOf('Dec 18, 2026') >= 0);
assert.ok(mixedCard.indexOf('Dec 10, 2026') < 0, 'header keeps only the most recent group date');
assert.strictEqual((mixedCard.match(/ebgrp-date/g) || []).length, 1);

var window = {};
var context = { window: window, console: console, setTimeout: setTimeout, clearTimeout: clearTimeout };
vm.createContext(context);
vm.runInContext(fs.readFileSync(__dirname + '/cda-math.js', 'utf8'), context);
vm.runInContext(mockSrc, context);
var mock = context.window.TC_MOCK;
function call(body) {
  return mock.call(body).then(function (r) {
    if (!r.ok) { var e = new Error(r.error); e.code = r.code; throw e; }
    return r.data;
  });
}
call({ action: 'login', email: 'admin@demo.test', password: 'demo' }).then(function (admin) {
  return call({ action: 'ebLoad', token: admin.token });
}).then(function (book) {
  var posted = (book.entries || []).filter(function (e) { return e.id === 'EEmaryInc' || e.id === 'EEmaryFee' || e.id === 'EEmaryPay'; });
  assert.strictEqual(posted.length, 3);
  assert.ok(posted.every(function (e) { return e.txnId && e.txnId === posted[0].txnId; }));
  var signsRow = (book.entries || []).filter(function (e) { return e.payeeName === 'Bright Signs Co.'; })[0];
  assert.ok(signsRow);
  assert.ok(!signsRow.txnId);
  console.log('ebooks ledger grouping checks passed');
}).catch(function (e) { console.error(e); process.exit(1); });

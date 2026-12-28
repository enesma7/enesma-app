/* Pending signed-CDA rows show up for review and stay out of posted totals. Synthetic amounts only. */
'use strict';
var assert = require('assert');
var fs = require('fs');
var vm = require('vm');
var window = {};
var context = { window: window, console: console, setTimeout: setTimeout, clearTimeout: clearTimeout };
vm.createContext(context);
vm.runInContext(fs.readFileSync(__dirname + '/mock.js', 'utf8'), context);
var mock = context.window.TC_MOCK;
var app = fs.readFileSync(__dirname + '/app.js', 'utf8');
var css = fs.readFileSync(__dirname + '/app.css', 'utf8');
assert.ok(app.indexOf("api('ebCdaPending')") >= 0);
assert.ok(app.indexOf('function ebPendingVisible') >= 0);
assert.ok(app.indexOf('class="ebred"') >= 0);
assert.ok(app.indexOf('Review Pending CDA Amount') >= 0);
assert.ok(app.indexOf('>Pending</span>') >= 0);
assert.ok(app.indexOf("e.key === 'Escape'") >= 0);
assert.ok(app.indexOf('does not add it to income') < 0);
assert.ok(app.indexOf('One closed file. This is owner amount approval') < 0);
assert.ok(app.indexOf('Compliance review stays separate') < 0);
assert.ok(app.indexOf('The agent is not asked for a deposit date') < 0);
assert.ok(app.indexOf('Expense · Agent Commission') >= 0);
assert.ok(app.indexOf('Expense · Agent commission') < 0);
assert.ok(app.indexOf('function ebPendingCat') >= 0);
assert.ok(app.indexOf("return 'Commission Income'") >= 0);
assert.ok(app.indexOf("return 'Compliance Fee'") >= 0);
assert.ok(app.indexOf("return 'Agent Commission'") >= 0);
assert.ok(app.indexOf("return 'Agent Commission Payouts'") < 0);
assert.ok(css.indexOf('.ebred{') >= 0);
assert.ok(css.indexOf('.ebpend{') >= 0);
assert.ok(css.indexOf('.ebrev{') >= 0);
assert.ok(css.indexOf('rgba(154,0,7,.06)') < 0);
assert.ok(css.indexOf('.ebpendrow') < 0);
var ledger = app.slice(app.indexOf('function ebLedger'), app.indexOf('function ebRangeLabel'));
assert.ok(ledger.indexOf("if (e.type === 'income') tin += e.amount") >= 0);
assert.ok(ledger.indexOf('tin += r.amount') < 0);
assert.ok(ledger.indexOf('tin += waiting') < 0);
assert.ok(ledger.indexOf('Each closed, archived file is one batch') < 0);
assert.ok(ledger.indexOf('class="ebpend"') >= 0);
assert.ok(ledger.indexOf('class="ebrev"') >= 0);
assert.ok(ledger.indexOf('ebpend-meta">CDA<') >= 0);
assert.ok(ledger.indexOf('ebpend-meta">Signed CDA<') < 0);
var pendCard = ledger.slice(ledger.indexOf('class="ebpends"'), ledger.indexOf('html += rows.length'));
assert.ok(pendCard.indexOf('data-l="Source"') < 0);
assert.ok(pendCard.indexOf('Version ') < 0);
assert.ok(pendCard.indexOf(' lines') < 0);
assert.ok(pendCard.indexOf('ebpend-title') >= 0);
assert.ok(pendCard.indexOf('ebpendrow') < 0);
assert.ok(pendCard.indexOf('class="ebred"') < 0);
assert.ok(pendCard.indexOf('aria-hidden="true">!</span>') < 0);
assert.ok(app.indexOf('function ebPendTitle') >= 0);
assert.ok(app.indexOf('function ebPendTxn') >= 0);
assert.ok(app.indexOf('function ebPendAddrHtml') >= 0);
assert.ok(app.indexOf('function ebLoadPendTxns') >= 0);
assert.ok(app.indexOf("api('getTransaction', { id: id })") >= 0);
assert.ok(ledger.indexOf('ebPendTitle(b)') >= 0);
assert.ok(ledger.indexOf('ebPendAddrHtml(ebPendTxn(b))') >= 0);
assert.ok(app.indexOf('addrLines(t)') >= 0);
var modalFn = app.slice(app.indexOf('function ebCdaBatch'), app.indexOf('function ebRangeLabel'));
assert.ok(modalFn.indexOf('ebPendAddrHtml(ebPendTxn(batch))') >= 0, 'Review CDA Batch uses the two-line full address');
assert.ok(modalFn.indexOf('h(t.title)') < 0, 'Review CDA Batch no longer prints the short street, city title');
assert.ok(css.indexOf('.ebaddr1,.ebaddr2{display:block') >= 0);
assert.ok(css.indexOf('.ebaddr2{') >= 0);
assert.ok(css.indexOf('.ebpend-title .ebaddr1,.ebpend-title .ebaddr2{font-weight:700}') >= 0);
assert.ok(css.indexOf('.modal .ebkv .ebaddr1,.modal .ebkv .ebaddr2{font-weight:400') >= 0);
assert.ok(css.indexOf('.ebaddr2{margin-top:2px;font-weight:600') < 0, 'modal city line is not independently bold');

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
var addrBox = {};
vm.createContext(addrBox);
vm.runInContext(grab('h') + '\n' + grab('addrLines') + '\n' + grab('ebFullAddr') + '\n' + grab('ebPendAddrHtml') + '\nthis.addrLines=addrLines;this.ebFullAddr=ebFullAddr;this.ebPendAddrHtml=ebPendAddrHtml;', addrBox);
assert.strictEqual(addrBox.ebFullAddr({ intake: { address: '17455 Marygold Ave', unit: '74', city: 'Bloomington', state: 'CA', zip: '92316' } }), '17455 Marygold Ave #74, Bloomington, CA 92316');
assert.strictEqual(addrBox.ebFullAddr({ address: '3021 Mission Inn Ave', city: 'Riverside', zip: '92507', intake: { address: '3021 Mission Inn Ave', city: 'Riverside', zip: '92507' } }), '3021 Mission Inn Ave, Riverside, CA 92507');
assert.strictEqual(addrBox.ebFullAddr({ title: '3021 Mission Inn Ave, Riverside' }, '3021 Mission Inn Ave, Riverside'), '3021 Mission Inn Ave, Riverside, CA');
var maryHtml = addrBox.ebPendAddrHtml({ intake: { address: '17455 Marygold Ave', unit: '74', city: 'Bloomington', state: 'CA', zip: '92316' } });
assert.ok(maryHtml.indexOf('<span class="ebaddr1">17455 Marygold Ave #74</span>') >= 0);
assert.ok(maryHtml.indexOf('<span class="ebaddr2">Bloomington, CA 92316</span>') >= 0);
assert.ok(maryHtml.indexOf('Marygold Ave #74, Bloomington') < 0, 'unit stays on the street line');
var innHtml = addrBox.ebPendAddrHtml({ address: '3021 Mission Inn Ave', city: 'Riverside', zip: '92507', intake: { address: '3021 Mission Inn Ave', city: 'Riverside', zip: '92507' } });
assert.ok(innHtml.indexOf('<span class="ebaddr1">3021 Mission Inn Ave</span>') >= 0);
assert.ok(innHtml.indexOf('<span class="ebaddr2">Riverside, CA 92507</span>') >= 0);
assert.ok(innHtml.indexOf('Mission Inn Ave, Riverside') < 0, 'city stays off the street line');

function call(body) {
  return mock.call(body).then(function (r) {
    if (!r.ok) { var e = new Error(r.error); e.code = r.code; throw e; }
    return r.data;
  });
}
call({ action: 'login', email: 'admin@demo.test', password: 'demo' }).then(function (admin) {
  var token = admin.token;
  return call({ action: 'ebCdaPending', token: token }).then(function (q) {
    var rows = q.pending.filter(function (p) { return p.id === 'CPsampleB' || p.id === 'CPsampleA'; });
    assert.strictEqual(rows.length, 2);
    var income = rows.filter(function (p) { return p.type === 'income'; })[0];
    var expense = rows.filter(function (p) { return p.type === 'expense'; })[0];
    assert.strictEqual(income.amount, 640);
    assert.strictEqual(income.payeeType, '');
    assert.strictEqual(expense.amount, 2560);
    assert.strictEqual(expense.payeeId, 'U2');
    assert.notStrictEqual(income.importKey, expense.importKey);
    return call({ action: 'ebLoad', token: token }).then(function (book) {
      assert.ok(!book.entries.some(function (e) { return e.importKey === income.importKey || e.importKey === expense.importKey; }));
      var postedIn = book.entries.filter(function (e) { return e.type === 'income'; }).reduce(function (s, e) { return s + e.amount; }, 0);
      assert.ok(book.entries.every(function (e) { return e.amount !== 640 || e.importKey !== income.importKey; }));
      return call({ action: 'eb1099', token: token, year: '2026' }).then(function (y) {
        var u2 = (y.payees || []).filter(function (p) { return p.id === 'U2'; })[0];
        var before = u2 ? u2.fromTxns : 0;
        return call({ action: 'ebCdaDecide', token: token, ids: ['CPsampleB'], decision: 'approve' }).then(function (res) {
          assert.strictEqual(res.awaitingDeposit, 0);
          assert.strictEqual(res.approved, 1);
          return call({ action: 'ebLoad', token: token });
        }).then(function (after) {
          var postedBro = after.entries.filter(function (e) { return e.importKey === income.importKey; });
          assert.strictEqual(postedBro.length, 1);
          assert.strictEqual(postedBro[0].amount, 3200);
          assert.ok(postedBro[0].date);
          return call({ action: 'ebCdaDecide', token: token, ids: ['CPsampleA'], decision: 'approve' });
        }).then(function (res) {
          assert.strictEqual(res.approved, 1);
          assert.strictEqual(res.missingCloseDate, 0);
          return call({ action: 'ebLoad', token: token });
        }).then(function (posted) {
          var agent = posted.entries.filter(function (e) { return e.importKey === expense.importKey; });
          assert.strictEqual(agent.length, 1);
          assert.strictEqual(agent[0].amount, 2560);
          assert.strictEqual(agent[0].payeeId, 'U2');
          return call({ action: 'eb1099', token: token, year: '2026' });
        }).then(function (y) {
          var u2 = (y.payees || []).filter(function (p) { return p.id === 'U2'; })[0];
          assert.ok(u2);
          assert.strictEqual(Math.round((u2.fromTxns - before) * 100) / 100, 2560);
          console.log('pending CDA ledger checks passed');
        });
      });
    });
  });
}).catch(function (e) { console.error(e); process.exit(1); });

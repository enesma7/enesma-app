/* CDA approval posts gross Commission Income and the admin fee on the escrow closing date.
   Agent payout stays the agent amount. Confirming the check does not add a second income row.
   Legacy awaiting_deposit income is backfilled once. Synthetic amounts only. */
'use strict';
var assert = require('assert');
var fs = require('fs');
var vm = require('vm');
var window = {};
var context = { window: window, console: console, setTimeout: setTimeout, clearTimeout: clearTimeout };
vm.createContext(context);
vm.runInContext(fs.readFileSync(__dirname + '/cda-math.js', 'utf8'), context);
var mockSrc = fs.readFileSync(__dirname + '/mock.js', 'utf8').replace('window.TC_MOCK = {', 'window.TC_MOCK_DB = DB; window.TC_MOCK_EBD = EBD; window.TC_MOCK = {');
vm.runInContext(mockSrc, context);
var M = context.window.TCCda;
var mock = context.window.TC_MOCK;
var app = fs.readFileSync(__dirname + '/app.js', 'utf8');
var ui = fs.readFileSync(__dirname + '/cda-ui.js', 'utf8');
var books = fs.readFileSync(__dirname + '/ebooks-backend/EBooks.gs', 'utf8');

assert.ok(app.indexOf('waits for the deposit date') < 0);
assert.ok(app.indexOf('Brokerage income was not added') < 0);
assert.ok(ui.indexOf('Brokerage income stays off the books') < 0);
assert.ok(ui.indexOf('recorded only after you enter the date') < 0);
assert.ok(ui.indexOf('Brokerage income recorded on the deposit date') < 0);
assert.ok(books.indexOf('awaiting_deposit') >= 0);
assert.ok(books.indexOf('ebBackfillCdaIncome_') >= 0);
assert.ok(books.indexOf('ebCdaGrossCommission_') >= 0);
assert.ok(books.indexOf("'Compliance Fee'") >= 0);
assert.ok(books.indexOf('ebAdminFeeCat_') >= 0);
assert.ok(books.indexOf("expense: ['Agent Commission', 'Referral Fees Paid'") >= 0);
assert.ok(books.indexOf("c.name === 'Agent Commission' || c.name === 'Agent Commission Payouts'") >= 0);
assert.ok(books.indexOf("name === 'Agent Commission' && rows.some(ebIsAgentPayCat_)") >= 0);
assert.ok(books.indexOf('ebAgentPayCat_(cats)') >= 0);

function call(body) {
  return mock.call(body).then(function (r) {
    if (!r.ok) { var e = new Error(r.error); e.code = r.code; throw e; }
    return r.data;
  });
}
function rows(entries, txnId) {
  return entries.filter(function (e) { return String(e.importKey || '').indexOf('cda:' + txnId + ':') === 0 && !e.deleted; });
}
function sum(list, type) {
  return M.round2(list.filter(function (e) { return e.type === type; }).reduce(function (s, e) { return s + e.amount; }, 0));
}

call({ action: 'login', email: 'admin@demo.test', password: 'demo' }).then(function (admin) {
  var token = admin.token, txnId, gross, closeDate;
  return call({ action: 'dashboard', token: token, scope: 'company' }).then(function (dash) {
    txnId = (dash.transactions || []).filter(function (t) { return /Canyon Crest/.test(t.title || '') && t.status !== 'Closed'; })[0].id;
    return call({ action: 'cdaGet', token: token, txnId: txnId });
  }).then(function (pack) {
    gross = pack.header.totalGross;
    var agentAmt = M.round2(gross - 600);
    var lines = [
      { kind: 'brokerage', amount: 250, name: 'ENESMA Realty' },
      { kind: 'primary', amount: agentAmt, name: 'Alex Rivera', agentId: 'U2' },
      { kind: 'admin_fee', amount: 350, name: 'ENESMA Realty' }
    ];
    assert.strictEqual(M.sumLines(lines), gross);
    return call({ action: 'cdaSaveDraft', token: token, txnId: txnId, lines: lines });
  }).then(function () {
    return call({ action: 'cdaMarkSent', token: token, txnId: txnId, envelopeId: 'env-gross' });
  }).then(function () {
    return call({ action: 'cdaOnSigned', token: token, txnId: txnId, envelopeId: 'env-gross', base64: 'JVBERi0xLjEK', name: 'CDA-signed.pdf' });
  }).then(function () {
    return call({ action: 'setStatus', token: token, id: txnId, status: 'Closed', closeDate: '2026-12-18', finalPrice: '615000' });
  }).then(function () {
    return call({ action: 'ebLoad', token: token });
  }).then(function (book) {
    closeDate = (book.txns || []).filter(function (t) { return t.id === txnId; })[0].closedAt;
    assert.strictEqual(closeDate, '2026-12-18');
    return call({ action: 'ebCdaPending', token: token });
  }).then(function (q) {
    var ids = q.pending.filter(function (p) { return p.txnId === txnId; }).map(function (p) { return p.id; });
    assert.strictEqual(ids.length, 3);
    return call({ action: 'ebCdaDecide', token: token, ids: ids, decision: 'approve' });
  }).then(function (res) {
    assert.strictEqual(res.approved, 3);
    assert.strictEqual(res.awaitingDeposit, 0);
    return call({ action: 'ebLoad', token: token });
  }).then(function (book) {
    var list = rows(book.entries, txnId);
    var income = list.filter(function (e) { return e.importKey === 'cda:' + txnId + ':brokerage'; })[0];
    var fee = list.filter(function (e) { return e.importKey === 'cda:' + txnId + ':admin_fee'; })[0];
    var expense = list.filter(function (e) { return e.payeeType === 'agent'; })[0];
    var agentAmt = M.round2(gross - 600);
    assert.strictEqual(list.length, 3);
    assert.strictEqual(income.amount, M.round2(250 + agentAmt));
    assert.strictEqual(income.date, '2026-12-18');
    assert.strictEqual(fee.amount, 350);
    assert.strictEqual(fee.date, '2026-12-18');
    assert.strictEqual(book.categories.filter(function (c) { return c.id === fee.categoryId; })[0].name, 'Compliance Fee');
    assert.strictEqual(book.categories.filter(function (c) { return c.id === income.categoryId; })[0].name, 'Commission Income');
    assert.strictEqual(expense.amount, agentAmt);
    assert.strictEqual(expense.payeeId, 'U2');
    assert.strictEqual(expense.date, '2026-12-18');
    assert.strictEqual(book.categories.filter(function (c) { return c.id === expense.categoryId; })[0].name, 'Agent Commission');
    assert.strictEqual(book.categories.filter(function (c) { return c.type === 'expense' && (c.name === 'Agent Commission' || c.name === 'Agent Commission Payouts'); }).length, 1);
    assert.strictEqual(sum(list, 'income'), M.round2(250 + agentAmt + 350));
    assert.strictEqual(sum(list, 'expense'), agentAmt);
    assert.strictEqual(M.round2(sum(list, 'income') - sum(list, 'expense')), 600);
    return call({ action: 'login', email: 'agent@demo.test', password: 'demo' });
  }).then(function (agent) {
    return call({ action: 'mebLoad', token: agent.token });
  }).then(function (meb) {
    var mine = (meb.commission || []).filter(function (c) { return c.txnId === txnId; })[0];
    assert.ok(mine);
    assert.strictEqual(mine.amount, M.round2(gross - 600));
    assert.strictEqual(mine.basis, 'cda');
    return call({ action: 'eb1099', token: token, year: '2026' });
  }).then(function (y) {
    var payee = (y.payees || []).filter(function (p) { return p.id === 'U2'; })[0];
    assert.ok(payee);
    assert.ok(payee.fromTxns >= M.round2(gross - 600));
    return call({ action: 'cdaGet', token: token, txnId: txnId });
  }).then(function (pack) {
    var payable = M.enesmaPayable((pack.executed && pack.executed.lines) || []);
    assert.strictEqual(payable, 600);
    assert.notStrictEqual(payable, pack.header.totalGross);
    return call({ action: 'ebConfirmEscrowCheck', token: token, txnId: txnId, depositDate: '2027-01-04', checkNumber: '88', amount: pack.header.totalGross }).then(function (grossChk) {
      assert.strictEqual(grossChk.escrowCheck.match, false);
      return call({ action: 'ebConfirmEscrowCheck', token: token, txnId: txnId, depositDate: '2027-01-04', checkNumber: '88', amount: payable });
    });
  }).then(function (chk) {
    assert.strictEqual(chk.escrowCheck.match, true);
    assert.strictEqual(chk.escrowCheck.expected, 600);
    return call({ action: 'ebConfirmEscrowCheck', token: token, txnId: txnId, depositDate: '2027-01-05', checkNumber: '88', amount: chk.escrowCheck.expected });
  }).then(function () {
    return call({ action: 'ebLoad', token: token });
  }).then(function (book) {
    var list = rows(book.entries, txnId);
    assert.strictEqual(list.length, 3);
    var income = list.filter(function (e) { return e.importKey === 'cda:' + txnId + ':brokerage'; });
    var fee = list.filter(function (e) { return e.importKey === 'cda:' + txnId + ':admin_fee'; });
    var expense = list.filter(function (e) { return e.payeeType === 'agent'; });
    assert.strictEqual(income.length, 1);
    assert.strictEqual(fee.length, 1);
    assert.strictEqual(income[0].date, '2027-01-05');
    assert.strictEqual(fee[0].date, '2027-01-05');
    assert.strictEqual(expense[0].date, '2026-12-18');
    return call({ action: 'ebCdaPending', token: token });
  }).then(function () {
    return call({ action: 'ebLoad', token: token });
  }).then(function (again) {
    assert.strictEqual(rows(again.entries, txnId).length, 3);
    var db = context.window.TC_MOCK_DB;
    context.window.TC_MOCK_EBD.entries.forEach(function (e) {
      if (e.importKey === 'cda:' + txnId + ':brokerage' || e.importKey === 'cda:' + txnId + ':admin_fee') e.deleted = true;
    });
    db.cdaPending.forEach(function (p) {
      if (p.txnId === txnId && (p.kind === 'brokerage' || p.kind === 'admin_fee')) {
        p.status = 'awaiting_deposit';
        p.entryId = '';
      }
    });
    return call({ action: 'ebLoad', token: token });
  }).then(function (filled) {
    var list = rows(filled.entries, txnId);
    var income = list.filter(function (e) { return e.importKey === 'cda:' + txnId + ':brokerage'; });
    var fee = list.filter(function (e) { return e.importKey === 'cda:' + txnId + ':admin_fee'; });
    var expense = list.filter(function (e) { return e.payeeType === 'agent'; });
    assert.strictEqual(income.length, 1);
    assert.strictEqual(fee.length, 1);
    assert.strictEqual(expense.length, 1);
    assert.strictEqual(income[0].amount, M.round2(250 + (gross - 600)));
    assert.strictEqual(fee[0].amount, 350);
    assert.strictEqual(income[0].date, '2026-12-18');
    assert.strictEqual(fee[0].date, '2026-12-18');
    var pending = context.window.TC_MOCK_DB.cdaPending.filter(function (p) { return p.txnId === txnId && (p.kind === 'brokerage' || p.kind === 'admin_fee'); });
    assert.ok(pending.every(function (p) { return p.status === 'approved' && p.entryId; }));
    return call({ action: 'ebLoad', token: token });
  }).then(function (repeat) {
    assert.strictEqual(rows(repeat.entries, txnId).filter(function (e) { return e.type === 'income'; }).length, 2);
    var window2 = {};
    var context2 = { window: window2, console: console, setTimeout: setTimeout, clearTimeout: clearTimeout };
    vm.createContext(context2);
    vm.runInContext(fs.readFileSync(__dirname + '/cda-math.js', 'utf8'), context2);
    vm.runInContext(mockSrc, context2);
    var mock2 = context2.window.TC_MOCK;
    var pay = context2.window.TC_MOCK_EBD.cats.filter(function (c) { return c.name === 'Agent Commission'; })[0];
    assert.ok(pay);
    pay.name = 'Agent Commission Payouts';
    function call2(body) {
      return mock2.call(body).then(function (r) {
        if (!r.ok) { var e = new Error(r.error); e.code = r.code; throw e; }
        return r.data;
      });
    }
    return call2({ action: 'login', email: 'admin@demo.test', password: 'demo' }).then(function (admin) {
      return call2({ action: 'ebCdaDecide', token: admin.token, ids: ['CPsampleA'], decision: 'approve' }).then(function () {
        return call2({ action: 'ebLoad', token: admin.token });
      }).then(function (book) {
        var posted = book.entries.filter(function (e) { return e.importKey && e.importKey.indexOf(':agent:U2') >= 0 && e.payeeId === 'U2' && e.amount === 2560; })[0];
        assert.ok(posted, 'legacy Agent Commission Payouts category still receives the payout');
        assert.strictEqual(book.categories.filter(function (c) { return c.id === posted.categoryId; })[0].name, 'Agent Commission Payouts');
        assert.strictEqual(book.categories.filter(function (c) { return c.type === 'expense' && (c.name === 'Agent Commission' || c.name === 'Agent Commission Payouts'); }).length, 1);
        return call2({ action: 'eb1099', token: admin.token, year: '2026' });
      }).then(function (y) {
        var payee = (y.payees || []).filter(function (p) { return p.id === 'U2'; })[0];
        assert.ok(payee);
        assert.ok(payee.fromTxns >= 2560);
        console.log('cda income on close checks passed');
      });
    });
  });
}).catch(function (e) { console.error(e); process.exit(1); });

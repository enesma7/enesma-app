/* A non-owner agent sees only her own commission. Owner ledger and deposit actions stay owner-only. Synthetic data only. */
'use strict';
var assert = require('assert');
var fs = require('fs');
var vm = require('vm');
var window = {};
var context = { window: window, console: console, setTimeout: setTimeout, clearTimeout: clearTimeout };
vm.createContext(context);
vm.runInContext(fs.readFileSync(__dirname + '/cda-math.js', 'utf8'), context);
vm.runInContext(fs.readFileSync(__dirname + '/mock.js', 'utf8'), context);
var mock = context.window.TC_MOCK;
var app = fs.readFileSync(__dirname + '/app.js', 'utf8');
var books = fs.readFileSync(__dirname + '/ebooks-backend/EBooks.gs', 'utf8');

assert.ok(app.indexOf("if (booksMode() === 'agent') return mebView();") >= 0);
assert.ok(app.indexOf("['deposits', 'Deposits']") >= 0);
assert.ok(app.indexOf("function canEbooks() { return !!S.user && !!S.user.owner") >= 0);
assert.ok(books.indexOf('ebOwner_(ctx)') >= 0);
assert.ok(books.indexOf('EB_ACTIONS.ebDeposits') >= 0);
assert.ok(books.indexOf("u.owner !== '1'") >= 0);

function call(body) {
  return mock.call(body).then(function (r) {
    if (!r.ok) { var e = new Error(r.error); e.code = r.code; throw e; }
    return r.data;
  });
}
function denied(promise) {
  return promise.then(function () { throw new Error('owner-only action should reject the agent'); }, function (err) {
    assert.strictEqual(err.code, 'FORBIDDEN');
  });
}
function assertPrivate(meb, maryId) {
  var blob = JSON.stringify(meb);
  ['Commission Income', 'Compliance Fee', 'Admin Fee', 'admin_fee', 'brokerage', 'deposit', 'escrowCheck', 'checkNumber', '5000', '5350'].forEach(function (bad) {
    assert.ok(blob.indexOf(bad) < 0, 'agent payload leaked ' + bad);
  });
  assert.ok(!meb.entries);
  assert.ok(!meb.pending);
  assert.ok(!meb.registered);
  assert.ok(!meb.txns);
  assert.strictEqual((meb.commission || []).length, 1);
  assert.strictEqual(meb.commission[0].txnId, maryId);
  assert.strictEqual(meb.commission[0].amount, 4750);
  assert.strictEqual(meb.commission[0].basis, 'cda');
  assert.ok(/Marygold/.test(meb.commission[0].title || ''));
  assert.strictEqual((meb.expenses || []).length, 0);
}

call({ action: 'login', email: 'admin@demo.test', password: 'demo' }).then(function (admin) {
  var token = admin.token, mary;
  return call({ action: 'ebLoad', token: token }).then(function (book) {
    var maryRows = (book.entries || []).filter(function (e) { return /Marygold/.test(e.memo || ''); });
    assert.ok(maryRows.some(function (e) { return e.amount === 5000; }));
    assert.ok(maryRows.some(function (e) { return e.amount === 350; }));
    assert.ok(maryRows.some(function (e) { return e.amount === 4750 && e.payeeId === 'U6gIZHfhfvzyi5I'; }));
    return call({ action: 'ebCdaPending', token: token });
  }).then(function () {
    return call({ action: 'dashboard', token: token, scope: 'company' });
  }).then(function (dash) {
    mary = (dash.transactions || []).filter(function (t) { return /Marygold/.test(t.title || t.address || ''); })[0];
    assert.ok(mary, 'Marygold file');
    return call({ action: 'login', email: 'lilia@demo.test', password: 'demo' });
  }).then(function (agent) {
    assert.strictEqual(agent.user.id, 'U6gIZHfhfvzyi5I');
    assert.ok(!agent.user.owner);
    return call({ action: 'mebLoad', token: agent.token }).then(function (meb) {
      assertPrivate(meb, mary.id);
      return denied(call({ action: 'ebLoad', token: agent.token }));
    }).then(function () {
      return denied(call({ action: 'ebDeposits', token: agent.token }));
    }).then(function () {
      return denied(call({ action: 'ebCdaPending', token: agent.token }));
    }).then(function () {
      return denied(call({ action: 'ebCdaDecide', token: agent.token, txnId: mary.id, decision: 'approve' }));
    }).then(function () {
      return denied(call({ action: 'ebConfirmEscrowCheck', token: agent.token, txnId: mary.id, depositDate: '2026-12-22', checkNumber: '1', amount: 600 }));
    }).then(function () {
      return call({ action: 'mebLoad', token: agent.token });
    }).then(function (again) {
      assertPrivate(again, mary.id);
      return call({ action: 'login', email: 'agent@demo.test', password: 'demo' });
    }).then(function (other) {
      return call({ action: 'mebLoad', token: other.token });
    }).then(function (otherBook) {
      assert.ok(!(otherBook.commission || []).some(function (c) { return c.txnId === mary.id || c.amount === 4750; }));
      assert.ok(JSON.stringify(otherBook).indexOf('5000') < 0);
      console.log('agent ebooks isolation checks passed');
    });
  });
}).catch(function (e) { console.error(e); process.exit(1); });

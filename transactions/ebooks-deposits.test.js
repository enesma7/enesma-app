/* Owner deposits live in E-Books. The transaction checklist no longer shows the broker check card. Synthetic data only. */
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
var ui = fs.readFileSync(__dirname + '/cda-ui.js', 'utf8');
var css = fs.readFileSync(__dirname + '/app.css', 'utf8');
var books = fs.readFileSync(__dirname + '/ebooks-backend/EBooks.gs', 'utf8');

assert.ok(app.indexOf("['deposits', 'Deposits']") >= 0);
assert.ok(app.indexOf('function ebDepositsView') >= 0);
assert.ok(app.indexOf('Register Deposit') >= 0);
assert.ok(app.indexOf('Date Deposited') >= 0);
assert.ok(app.indexOf("api('ebDeposits')") >= 0);
assert.ok(app.indexOf('escrowHtml') < 0);
assert.ok(app.indexOf('wireEscrow') < 0);
assert.ok(ui.indexOf('Broker Commission Check') < 0);
assert.ok(ui.indexOf('escrowHtml') < 0);
assert.ok(css.indexOf('.ebtabs{display:flex;flex-wrap:wrap') >= 0);
assert.ok(css.indexOf('gap:6px') >= 0);
assert.ok(app.indexOf("Closed ' + h(fmtDate(row.closedAt))") < 0);
assert.ok(books.indexOf('EB_ACTIONS.ebDeposits') >= 0);

function call(body) {
  return mock.call(body).then(function (r) {
    if (!r.ok) { var e = new Error(r.error); e.code = r.code; throw e; }
    return r.data;
  });
}

call({ action: 'login', email: 'admin@demo.test', password: 'demo' }).then(function (admin) {
  var token = admin.token, row;
  return call({ action: 'ebDeposits', token: token }).then(function (list) {
    row = (list.pending || []).filter(function (p) { return p.address === '17455 Marygold Ave' && p.unit === '74'; })[0];
    assert.ok(row, 'Marygold deposit is pending');
    assert.strictEqual(row.city, 'Bloomington');
    assert.strictEqual(row.state, 'CA');
    assert.strictEqual(row.zip, '92316');
    assert.strictEqual(row.closedAt, '2026-12-18');
    assert.strictEqual(row.expected, 600);
    assert.ok(!(list.pending || []).some(function (p) { return p.txnId === row.txnId && p.depositDate; }));
    return call({ action: 'login', email: 'agent@demo.test', password: 'demo' });
  }).then(function (agent) {
    return call({ action: 'ebDeposits', token: agent.token }).then(function () {
      throw new Error('agent should not list deposits');
    }, function (err) { assert.strictEqual(err.code, 'FORBIDDEN'); });
  }).then(function () {
    return call({ action: 'ebConfirmEscrowCheck', token: token, txnId: row.txnId, depositDate: '2026-12-22', checkNumber: '1901', amount: 1 });
  }).then(function (bad) {
    assert.strictEqual(bad.escrowCheck.match, false);
    return call({ action: 'ebDeposits', token: token });
  }).then(function (afterBad) {
    assert.ok(!(afterBad.pending || []).some(function (p) { return p.txnId === row.txnId; }));
    assert.ok((afterBad.registered || []).some(function (p) { return p.txnId === row.txnId && p.checkNumber === '1901'; }));
    return call({ action: 'ebConfirmEscrowCheck', token: token, txnId: row.txnId, depositDate: '2026-12-23', checkNumber: '1902', amount: 600 });
  }).then(function (ok) {
    assert.strictEqual(ok.escrowCheck.match, true);
    return call({ action: 'ebLoad', token: token });
  }).then(function (book) {
    var posted = (book.entries || []).filter(function (e) { return String(e.importKey || '').indexOf('cda:' + row.txnId + ':') === 0 && !e.deleted; });
    assert.strictEqual(posted.filter(function (e) { return e.importKey === 'cda:' + row.txnId + ':brokerage'; }).length, 1);
    assert.strictEqual(posted.filter(function (e) { return e.importKey === 'cda:' + row.txnId + ':admin_fee'; }).length, 1);
    assert.strictEqual(posted.filter(function (e) { return e.importKey === 'cda:' + row.txnId + ':agent:U6gIZHfhfvzyi5I'; }).length, 1);
    return call({ action: 'ebDeposits', token: token });
  }).then(function (again) {
    var saved = (again.registered || []).filter(function (p) { return p.txnId === row.txnId; })[0];
    assert.ok(saved);
    assert.strictEqual(saved.depositDate, '2026-12-23');
    assert.strictEqual(saved.checkNumber, '1902');
    assert.strictEqual((again.pending || []).filter(function (p) { return p.txnId === row.txnId; }).length, 0);
    console.log('ebooks deposits checks passed');
  });
}).catch(function (e) { console.error(e); process.exit(1); });

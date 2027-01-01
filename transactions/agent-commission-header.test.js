/* Header card Agent Commission: ENESMA agent share, not gross. Run: node transactions/agent-commission-header.test.js */
'use strict';
var assert = require('assert');
var fs = require('fs');
var vm = require('vm');
var app = fs.readFileSync(__dirname + '/app.js', 'utf8');
var html = fs.readFileSync(__dirname + '/index.html', 'utf8');

assert.ok(app.indexOf("who.push(['Agent Commission', moneyAgent(agentCommissionAmount(t))])") >= 0);
assert.ok(app.indexOf('function canSeeAgentCommission') >= 0);
assert.ok(app.indexOf('function agentCommissionAmount') >= 0);
assert.ok(app.indexOf('t.readOnly && !isAdmin()') >= 0);
assert.ok(app.indexOf("return '—'") >= 0);
assert.ok(html.indexOf('app.js?v=115') >= 0);
assert.ok(app.indexOf('Our commission') < 0);

var window = {};
var context = { window: window, console: console, setTimeout: setTimeout, clearTimeout: clearTimeout };
vm.createContext(context);
vm.runInContext(fs.readFileSync(__dirname + '/cda-math.js', 'utf8'), context);
vm.runInContext(fs.readFileSync(__dirname + '/mock.js', 'utf8'), context);
var mock = context.window.TC_MOCK;
var M = context.window.TCCda;

function call(body) {
  return mock.call(body).then(function (r) {
    if (!r.ok) { var e = new Error(r.error); e.code = r.code; throw e; }
    return r.data;
  });
}
function amountFromPack(t, pack) {
  var agentId = t.agentId, lines, books, i, hit, pri;
  if (pack.executed && pack.executed.lines && pack.executed.lines.length) lines = pack.executed.lines;
  else lines = M.linesForEdit(pack);
  books = M.booksLines(lines || []);
  for (i = 0; i < books.length; i++) if (books[i].agentId === agentId && books[i].amount > 0) hit = books[i];
  if (hit) return hit.amount;
  pri = (lines || []).filter(function (l) { return l && l.kind === 'primary'; })[0];
  if (pri && pri.amount !== '' && pri.amount != null && M.num(pri.amount) > 0 && (!pri.agentId || pri.agentId === agentId)) return M.round2(M.num(pri.amount));
  return null;
}
function moneyAgent(n) {
  n = Math.round(Number(n) * 100) / 100;
  if (!(n > 0)) return '—';
  var cents = Math.round(n * 100) % 100 !== 0;
  return '$' + n.toLocaleString('en-US', { minimumFractionDigits: cents ? 2 : 0, maximumFractionDigits: cents ? 2 : 0 });
}

call({ action: 'login', email: 'admin@demo.test', password: 'demo' }).then(function (admin) {
  return call({ action: 'dashboard', token: admin.token, scope: 'company' }).then(function (dash) {
    var sunset = (dash.transactions || []).filter(function (t) { return /Sunset Ridge/.test(t.title || t.address || ''); })[0];
    var canyon = (dash.transactions || []).filter(function (t) { return /Canyon Crest/.test(t.title || t.address || ''); })[0];
    var mary = (dash.transactions || []).filter(function (t) { return /Marygold/.test(t.title || t.address || ''); })[0];
    var blank = (dash.transactions || []).filter(function (t) { return /Blank St/.test(t.title || t.address || ''); })[0];
    var listing = (dash.transactions || []).filter(function (t) { return /Vista Del Mar/.test(t.title || t.address || ''); })[0];
    assert.ok(sunset && canyon && mary && blank && listing);
    return Promise.all([sunset, canyon, mary, blank, listing].map(function (row) {
      return Promise.all([
        call({ action: 'getTransaction', token: admin.token, id: row.id }),
        call({ action: 'cdaGet', token: admin.token, txnId: row.id })
      ]).then(function (pair) { return { t: pair[0].txn, pack: pair[1] }; });
    }));
  });
}).then(function (rows) {
  var sunset = rows[0], canyon = rows[1], mary = rows[2], blank = rows[3], listing = rows[4];
  var sunsetAmt = amountFromPack(sunset.t, sunset.pack);
  var canyonAmt = amountFromPack(canyon.t, canyon.pack);
  var maryAmt = amountFromPack(mary.t, mary.pack);
  var blankAmt = amountFromPack(blank.t, blank.pack);
  var listingAmt = amountFromPack(listing.t, listing.pack);
  assert.strictEqual(sunset.pack.header.totalGross, 23000);
  assert.strictEqual(sunsetAmt, 15900);
  assert.strictEqual(moneyAgent(sunsetAmt), '$15,900');
  assert.ok(sunsetAmt !== sunset.pack.header.totalGross, 'header shows agent share, not gross');
  assert.strictEqual(canyon.pack.header.commissionType, 'percent');
  assert.strictEqual(canyonAmt, 10562.5);
  assert.strictEqual(moneyAgent(canyonAmt), '$10,562.50');
  assert.strictEqual(maryAmt, 4750);
  assert.strictEqual(moneyAgent(maryAmt), '$4,750');
  assert.strictEqual(blankAmt, null);
  assert.strictEqual(moneyAgent(blankAmt), '—');
  assert.strictEqual(listing.pack.header.totalGross, 21225);
  assert.strictEqual(listingAmt, 14657.5);
  return call({ action: 'login', email: 'agent@demo.test', password: 'demo' }).then(function (agent) {
    return call({ action: 'cdaGet', token: agent.token, txnId: sunset.t.id }).then(function (pack) {
      assert.strictEqual(amountFromPack(sunset.t, pack), 15900);
      return call({ action: 'cdaGet', token: agent.token, txnId: mary.t.id }).then(function () {
        throw new Error('agent should not open another agent file');
      }, function (err) {
        assert.ok(err);
      });
    });
  });
}).then(function () {
  console.log('agent commission header checks passed');
}).catch(function (e) { console.error(e); process.exit(1); });

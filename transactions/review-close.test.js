/* Admin Review prioritizes Closed / Close Requested files. Run: node transactions/review-close.test.js */
'use strict';
var assert = require('assert');
var fs = require('fs');
var vm = require('vm');

var app = fs.readFileSync(__dirname + '/app.js', 'utf8');
var css = fs.readFileSync(__dirname + '/app.css', 'utf8');
var html = fs.readFileSync(__dirname + '/index.html', 'utf8');

assert.ok(html.indexOf('app.js?v=111') >= 0);
assert.ok(app.indexOf('function loadCloseReviews') >= 0);
assert.ok(app.indexOf('function closeReviewCards') >= 0);
assert.ok(app.indexOf('>Review Transaction<') >= 0);
assert.ok(app.indexOf("api('dashboard', { scope: 'company' })") >= 0);
assert.ok(app.indexOf('closeReviewCards(closes, map)') >= 0);
assert.ok(app.indexOf('sortCloseFirst(d.groups, closes)') >= 0);
assert.ok(css.indexOf('.clrev{') >= 0);
assert.ok(css.indexOf('.clrev .btn{width:100%') >= 0);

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

var sandbox = {};
vm.createContext(sandbox);
vm.runInContext(
  grab('h') + '\n' + grab('statusPill') + '\n' + grab('addrLines') + '\n' + grab('reviewAddrHtml') + '\n' + grab('reviewAddrSource') + '\n' +
  grab('isCloseReviewTxn') + '\n' + grab('pendingReviewIds') + '\n' + grab('closeReviewTxn') + '\n' + grab('closeReviewCards') + '\n' + grab('sortCloseFirst') + '\n' +
  'this.isCloseReviewTxn=isCloseReviewTxn;this.closeReviewCards=closeReviewCards;this.sortCloseFirst=sortCloseFirst;this.pendingReviewIds=pendingReviewIds;',
  sandbox
);

assert.strictEqual(sandbox.isCloseReviewTxn({ closeRequest: { state: 'pending' }, status: 'In Escrow' }, {}), true);
assert.strictEqual(sandbox.isCloseReviewTxn({ status: 'Close Requested' }, {}), true);
assert.strictEqual(sandbox.isCloseReviewTxn({ id: 'T9', status: 'Closed' }, { T9: 1 }), true);
assert.strictEqual(sandbox.isCloseReviewTxn({ id: 'T9', status: 'Closed' }, {}), false);
assert.strictEqual(sandbox.isCloseReviewTxn({ status: 'In Escrow' }, {}), false);

var cards = sandbox.closeReviewCards([{
  id: 'TB', txnId: 'TB', status: 'In Escrow', title: '15 Blank St, Riverside',
  intake: { address: '15 Blank St', city: 'Riverside', state: 'CA', zip: '92501' },
  closeRequest: { state: 'pending' }, progress: { approved: 48, required: 48 }
}], {});
assert.ok(cards.indexOf('<h2>Close Requests</h2>') >= 0);
assert.ok(cards.indexOf('48 of 48 required approved') >= 0);
assert.ok(cards.indexOf('href="#/t/TB"') >= 0);
assert.ok(cards.indexOf('>Review Transaction<') >= 0);
assert.ok(cards.indexOf('Closing Requested') >= 0);
assert.ok(cards.indexOf('15 Blank St') >= 0);

var sorted = sandbox.sortCloseFirst(
  [{ txnId: 'A' }, { txnId: 'B' }, { txnId: 'C' }],
  [{ id: 'C' }]
);
assert.deepStrictEqual(Array.from(sorted.map(function (g) { return g.txnId; })), ['C', 'A', 'B']);

var window = {};
var context = { window: window, console: console, setTimeout: setTimeout, clearTimeout: clearTimeout };
vm.createContext(context);
vm.runInContext(fs.readFileSync(__dirname + '/mock.js', 'utf8'), context);
var mock = context.window.TC_MOCK;
function call(body) {
  return mock.call(body).then(function (r) {
    if (!r.ok) { var e = new Error(r.error); e.code = r.code; throw e; }
    return r.data;
  });
}

call({ action: 'login', email: 'admin@demo.test', password: 'demo' }).then(function (admin) {
  return call({ action: 'reviewQueue', token: admin.token }).then(function (q) {
    assert.ok(Array.isArray(q.closeRequests), 'reviewQueue includes closeRequests');
    var blank = q.closeRequests.filter(function (t) { return /15 Blank St/.test(t.title || t.txnTitle || ''); })[0];
    assert.ok(blank, '100% approved close-requested file is in the review payload');
    assert.strictEqual(blank.closeRequest.state, 'pending');
    assert.strictEqual(blank.progress.approved, blank.progress.required);
    assert.ok(blank.progress.required > 0);
    assert.ok(!q.groups.some(function (g) { return g.txnId === blank.txnId; }), 'fully approved close request is absent from pending doc groups');
    var htmlCards = sandbox.closeReviewCards(q.closeRequests, {});
    assert.ok(htmlCards.indexOf('Review Transaction') >= 0);
    assert.ok(htmlCards.indexOf('#/t/' + blank.txnId) >= 0);
    return call({ action: 'getTransaction', token: admin.token, id: blank.txnId });
  }).then(function (pack) {
    assert.strictEqual(pack.txn.closeRequest.state, 'pending');
    assert.strictEqual(pack.txn.progress.approved, pack.txn.progress.required);
    return call({ action: 'dashboard', token: admin.token, scope: 'company' });
  }).then(function (dash) {
    var row = (dash.transactions || []).filter(function (t) { return /15 Blank St/.test(t.title || ''); })[0];
    assert.ok(row, 'company dashboard lists the close-requested file');
    console.log('review-close.test.js ok');
  });
}).catch(function (e) {
  console.error(e);
  process.exit(1);
});

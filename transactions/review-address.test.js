/* Review shows street + unit, then city, state, and ZIP. Run: node transactions/review-address.test.js */
'use strict';
var assert = require('assert');
var fs = require('fs');
var vm = require('vm');

var app = fs.readFileSync(__dirname + '/app.js', 'utf8');
var css = fs.readFileSync(__dirname + '/app.css', 'utf8');
var html = fs.readFileSync(__dirname + '/index.html', 'utf8');

assert.ok(html.indexOf('app.js?v=111') >= 0);
assert.ok(html.indexOf('app.css?v=91') >= 0);
assert.ok(app.indexOf("reviewAddrHtml(reviewAddrSource(g, map), 'h1')") >= 0, 'review file heading uses the two-line address');
assert.ok(app.indexOf("reviewAddrHtml(reviewAddrSource(g, map), 'b')") >= 0, 'review queue card uses the two-line address');
assert.ok(app.indexOf("reviewAddrHtml(reviewAddrSource(it, map), 'span')") >= 0, 'item review list uses the two-line address');
assert.ok(app.indexOf("reviewAddrHtml(reviewAddrSource(c, map), 'b')") >= 0, 'cancellation card uses the two-line address');
assert.ok(app.indexOf("api('getTransaction', { id: id })") >= 0, 'review loads the transaction for unit, state, and ZIP');
assert.ok(app.indexOf('h(g.txnTitle)') < 0, 'review no longer prints the short street, city title');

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
vm.runInContext(grab('h') + '\n' + grab('addrLines') + '\n' + grab('reviewAddrHtml') + '\n' + grab('reviewAddrSource') + '\nthis.addrLines=addrLines;this.reviewAddrHtml=reviewAddrHtml;this.reviewAddrSource=reviewAddrSource;', sandbox);

function lines(t) { return Array.from(sandbox.addrLines(t)).join(' | '); }
var mary = {
  address: '17455 Marygold', city: 'Bloomington', zip: '92316',
  intake: { address: '17455 Marygold', unit: '5', city: 'Bloomington', state: 'CA', zip: '92316' }
};
assert.strictEqual(lines(mary), '17455 Marygold #5 | Bloomington, CA 92316');
var heading = sandbox.reviewAddrHtml(mary, 'h1');
assert.ok(heading.indexOf('<h1 class="rvaddr">17455 Marygold #5</h1>') >= 0);
assert.ok(heading.indexOf('<span class="rvcity">Bloomington, CA 92316</span>') >= 0);
assert.ok(heading.indexOf('Bloomington</h1>') < 0, 'city stays off the street line');
assert.ok(heading.indexOf('…') < 0 && heading.indexOf('...') < 0);

assert.strictEqual(lines({ intake: { address: '17455 Marygold', unit: '#5', city: 'Bloomington', state: 'ca', zip: '92316' } }), '17455 Marygold #5 | Bloomington, CA 92316');
assert.strictEqual(sandbox.addrLines({ intake: { address: '10 Oak St', unit: 'Apt 2', city: 'Rialto', state: 'CA', zip: '92376' } })[0], '10 Oak St Apt 2');
assert.strictEqual(lines({ address: '88 Canyon Crest Dr', city: 'Corona', zip: '92882', intake: { address: '88 Canyon Crest Dr', city: 'Corona', state: 'CA', zip: '92882' } }), '88 Canyon Crest Dr | Corona, CA 92882');
assert.strictEqual(lines({ intake: { address: '1 Main', city: 'Phoenix', state: 'AZ', zip: '85001' } }), '1 Main | Phoenix, AZ 85001');
assert.strictEqual(lines({ title: 'Referral – Paula Diaz' }), 'Referral – Paula Diaz | ');
assert.strictEqual(sandbox.addrLines({ title: '17455 Marygold, Bloomington' })[0], '17455 Marygold', 'a short title does not keep the city on line 1');

var longStreet = '17455 North Marygold Avenue Extension';
var longHtml = sandbox.reviewAddrHtml({ intake: { address: longStreet, unit: '5', city: 'Bloomington', state: 'CA', zip: '92316' } }, 'b');
assert.ok(longHtml.indexOf(longStreet + ' #5') >= 0, 'the full street is kept');
assert.ok(longHtml.indexOf('Bloomington, CA 92316') >= 0);

var escaped = sandbox.reviewAddrHtml({ intake: { address: 'A & B', unit: '5', city: 'Bloomington', state: 'CA', zip: '92316' } }, 'h1');
assert.ok(escaped.indexOf('A &amp; B #5') >= 0);

var fromTxn = sandbox.reviewAddrSource({ txnId: 'T1', txnTitle: '17455 Marygold, Bloomington' }, { T1: mary });
assert.strictEqual(sandbox.addrLines(fromTxn)[0], '17455 Marygold #5');
var fallback = sandbox.reviewAddrSource({ txnId: 'T9', txnTitle: '17455 Marygold, Bloomington', title: 'unused' }, {});
assert.strictEqual(fallback.title, '17455 Marygold, Bloomington');

var cssStart = css.indexOf('.rvaddr{');
assert.ok(cssStart >= 0);
var cssBlock = css.slice(cssStart, css.indexOf('a.rvfile .rvaddr{font-weight:700}') + 40);
assert.ok(cssBlock.indexOf('white-space:normal') >= 0);
assert.ok(cssBlock.indexOf('overflow-wrap:anywhere') >= 0);
assert.ok(cssBlock.indexOf('text-overflow:ellipsis') < 0, 'review address does not clip with an ellipsis');
assert.ok(cssBlock.indexOf('white-space:nowrap') < 0);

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
  assert.ok(admin.token);
  return call({ action: 'ping' }).then(function (ping) {
    assert.ok(ping.features.indexOf('batch_review') >= 0);
    return call({ action: 'reviewQueue', token: admin.token });
  }).then(function (q) {
    assert.ok(q.groups && q.groups.length, 'review queue groups files');
    var card = q.groups.filter(function (g) { return /Canyon Crest/.test(g.txnTitle); })[0];
    assert.ok(card, 'pending Canyon Crest file');
    assert.strictEqual(card.txnTitle, '88 Canyon Crest Dr, Corona', 'queue title is still the short street, city string');
    assert.ok(card.txnTitle.indexOf('#5') < 0 && card.txnTitle.indexOf('92882') < 0);
    return call({ action: 'getTransaction', token: admin.token, id: card.txnId }).then(function (pack) {
      var t = pack.txn;
      assert.strictEqual(t.intake.unit, '5');
      assert.strictEqual(t.intake.state, 'CA');
      assert.strictEqual(t.intake.zip, '92882');
      assert.strictEqual(lines(t), '88 Canyon Crest Dr #5 | Corona, CA 92882');
      var cardHtml = sandbox.reviewAddrHtml(sandbox.reviewAddrSource(card, {}), 'b');
      assert.ok(cardHtml.indexOf('>88 Canyon Crest Dr<') >= 0, 'without the transaction, the short title has no unit');
      assert.ok(cardHtml.indexOf('92882') < 0);
      var full = sandbox.reviewAddrHtml(sandbox.reviewAddrSource(card, (function () { var m = {}; m[card.txnId] = t; return m; })()), 'h1');
      assert.ok(full.indexOf('<h1 class="rvaddr">88 Canyon Crest Dr #5</h1>') >= 0);
      assert.ok(full.indexOf('<span class="rvcity">Corona, CA 92882</span>') >= 0);
      var vista = q.groups.filter(function (g) { return /Vista Del Mar/.test(g.txnTitle); })[0];
      assert.ok(vista);
      return call({ action: 'getTransaction', token: admin.token, id: vista.txnId });
    });
  }).then(function (pack) {
    assert.strictEqual(lines(pack.txn), '1420 Vista Del Mar #2 | Riverside, CA 92506');
  });
}).catch(function (e) { console.error(e); process.exit(1); });

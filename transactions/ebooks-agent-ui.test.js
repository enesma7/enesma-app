/* Agent E-Books hides blank commission rows, Title Cases summary labels, and uses ledger-style cards.
   Run: node transactions/ebooks-agent-ui.test.js */
'use strict';
var assert = require('assert');
var fs = require('fs');
var vm = require('vm');

var app = fs.readFileSync(__dirname + '/app.js', 'utf8');
var css = fs.readFileSync(__dirname + '/app.css', 'utf8');
var html = fs.readFileSync(__dirname + '/index.html', 'utf8');

assert.ok(html.indexOf('app.js?v=109') >= 0);
assert.ok(html.indexOf('app.css?v=89') >= 0);
assert.ok(app.indexOf('From your closed transactions in') < 0);
assert.ok(app.indexOf('file(s) have no amount yet') < 0);
assert.ok(app.indexOf('Read-only; the brokerage keeps these numbers') < 0);
assert.ok(app.indexOf('function mebHasAmount') >= 0);
assert.ok(app.indexOf('c.year === Y && mebHasAmount(c)') >= 0);
assert.ok(app.indexOf('<small>Agent Commission</small>') >= 0);
assert.ok(app.indexOf('<small>Closed Files</small>') >= 0);
assert.ok(app.indexOf('<small>Commission Income</small>') < 0);
assert.ok(app.indexOf('<small>Commission income</small>') < 0);
assert.ok(app.indexOf('<small>Closed files</small>') < 0);
assert.ok(app.indexOf('<td>Agent Commission</td>') >= 0);
assert.ok(app.indexOf('<td>Commission Income</td>') < 0);
assert.ok(app.indexOf('<td>Total Expenses</td>') >= 0);
assert.ok(app.indexOf('data-l="">Commission income') < 0);
assert.ok(app.indexOf('data-l="">Total expenses') < 0);
assert.ok(app.indexOf('class="ebbar mebbar"') >= 0);
assert.ok(app.indexOf('<select id="mY" aria-label="Year">') >= 0);
assert.ok(app.indexOf('label class="ebyr">Year') < 0);
assert.ok(app.indexOf('function mebComCard') >= 0);
assert.ok(app.indexOf('com.map(mebComCard)') >= 0);
assert.ok(app.indexOf('class="ebent ebgrp mebcom"') >= 0);
assert.ok(app.indexOf('<span class="ebtype income">In</span><span class="ebent-cname">Agent Commission</span>') >= 0);
assert.ok(app.indexOf('<span class="ebtype income">In</span><span class="ebent-cname">Commission Income</span>') < 0);
assert.ok(app.indexOf("'<b class=\"ebent-amt income\">+' + ebM(c.amount)") >= 0);
assert.ok(app.indexOf('data-l="Closed"') < 0);
assert.ok(app.indexOf("'<h2 class=\"ebh2\">Tax Summary '") < 0, 'agent view no longer shows the Tax Summary section');
assert.ok(app.indexOf('mebSummaryTable(tin, tout, byCat)') >= 0, 'print can still include the totals table');
assert.ok(app.indexOf('id="mYearSum">Year Summary</button>') >= 0);
assert.ok(app.indexOf('function mebYearSummary') >= 0);
assert.ok(app.indexOf("Year Summary ' + h(Y)") >= 0);
assert.ok(app.indexOf('<span>Agent Commission</span>') >= 0);
assert.ok(app.indexOf('<span>Commission Income</span>') < 0);
assert.ok(app.indexOf('<span>Total Expenses</span>') >= 0);
assert.ok(app.indexOf('<span>Closed Files</span>') >= 0);
assert.ok(app.indexOf('id="mYsClose">Close</button>') >= 0);
assert.ok(css.indexOf('.mebcom-row{') >= 0);
assert.ok(css.indexOf('.mebbar{align-items:center}') >= 0);
assert.ok(css.indexOf('.mebbar{flex-wrap:wrap') >= 0);
assert.ok(css.indexOf('.mebbar #mY{width:auto;flex:0 0 auto') >= 0);
assert.ok(css.indexOf('.mebyear{') >= 0);
assert.ok(css.indexOf('.mebsum td:before{content:none!important}') >= 0);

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
var box = {};
vm.createContext(box);
vm.runInContext(grab('mebHasAmount') + '\nthis.mebHasAmount=mebHasAmount;', box);
assert.strictEqual(box.mebHasAmount({ amount: 4750 }), true);
assert.strictEqual(box.mebHasAmount({ amount: 0 }), true);
assert.strictEqual(box.mebHasAmount({ amount: null }), false);
assert.strictEqual(box.mebHasAmount({ amount: '' }), false);
assert.strictEqual(box.mebHasAmount({}), false);

var window = {};
var context = { window: window, console: console, setTimeout: setTimeout, clearTimeout: clearTimeout };
vm.createContext(context);
vm.runInContext(fs.readFileSync(__dirname + '/cda-math.js', 'utf8'), context);
vm.runInContext(fs.readFileSync(__dirname + '/mock.js', 'utf8'), context);
var mock = context.window.TC_MOCK;
function call(body) {
  return mock.call(body).then(function (r) {
    if (!r.ok) { var e = new Error(r.error); e.code = r.code; throw e; }
    return r.data;
  });
}
call({ action: 'login', email: 'lilia@demo.test', password: 'demo' }).then(function (agent) {
  return call({ action: 'mebLoad', token: agent.token });
}).then(function (meb) {
  var shown = (meb.commission || []).filter(function (c) { return box.mebHasAmount(c); });
  assert.ok(shown.some(function (c) { return /Marygold/.test(c.title || '') && c.amount === 4750; }));
  assert.ok(shown.every(function (c) { return c.amount !== null && c.amount !== ''; }));
  console.log('agent ebooks ui checks passed');
}).catch(function (e) { console.error(e); process.exit(1); });

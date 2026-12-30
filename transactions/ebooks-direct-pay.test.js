/* Agent My E-Books: direct payments with no txnId stay in totals, skip Closed Files, and show as plain titles.
   Run: node transactions/ebooks-direct-pay.test.js */
'use strict';
var assert = require('assert');
var fs = require('fs');
var vm = require('vm');

var app = fs.readFileSync(__dirname + '/app.js', 'utf8');
var css = fs.readFileSync(__dirname + '/app.css', 'utf8');
var html = fs.readFileSync(__dirname + '/index.html', 'utf8');

assert.ok(html.indexOf('app.js?v=100') >= 0);
assert.ok(app.indexOf('function mebClosedCount') >= 0);
assert.ok(app.indexOf('var closed = mebClosedCount(com);') >= 0);
assert.ok(app.indexOf('<small>Closed Files</small><b>\' + closed + \'</b>') >= 0);
assert.ok(app.indexOf('mebYearSummary(Y, tin, tout, closed)') >= 0);
assert.ok(app.indexOf('mebYearSummary(Y, tin, tout, com.length)') < 0);
assert.ok(app.indexOf('<small>Closed Files</small><b>\' + com.length + \'</b>') < 0);
assert.ok(app.indexOf("com.forEach(function (c) { r.push(['Agent Commission', c.closedAt, c.title, basis[c.basis], Number(c.amount).toFixed(2)]); });") >= 0);
assert.ok(app.indexOf("tin = com.reduce(function (s, c) { return s + (Number(c.amount) || 0); }, 0)") >= 0);
assert.ok(css.indexOf('.ebgrp-addr{display:flex;flex-direction:column;gap:1px;font-size:17px;line-height:1.3;font-weight:700;color:#000007;text-decoration:none;overflow-wrap:anywhere;white-space:normal}') >= 0);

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

var box = { MEB: { txns: { Tcedar: { title: '88 Cedar Court, Redlands, CA 92373', intake: { address: '88 Cedar Court', city: 'Redlands', state: 'CA', zip: '92373' } } } } };
vm.createContext(box);
vm.runInContext(
  grab('h') + '\n' + grab('addrLines') + '\n' + grab('ebFullAddr') + '\n' + grab('ebPendAddrHtml') + '\n' +
  grab('ebM') + '\n' + grab('ebDay') + '\n' + grab('mebHasAmount') + '\n' + grab('mebClosedCount') + '\n' +
  grab('mebAddrHtml') + '\n' + grab('mebComCard') + '\n' +
  'this.h=h;this.mebHasAmount=mebHasAmount;this.mebClosedCount=mebClosedCount;this.mebAddrHtml=mebAddrHtml;this.mebComCard=mebComCard;',
  box
);

var fileRow = { txnId: 'Tcedar', title: '88 Cedar Court, Redlands', type: 'purchase', closedAt: '2026-06-12', year: '2026', amount: 3120, basis: 'paid' };
var bonusRow = { txnId: '', title: 'Year-end bonus, paid by check <script>alert(1)</script>', type: '', closedAt: '2026-11-04', year: '2026', amount: 180, basis: 'paid' };
var longMemo = 'Holiday thank-you payment for extra weekend coverage at the Oak Street open houses and the Maple Ridge listing appointments in November';
var longRow = { txnId: '', title: longMemo, type: '', closedAt: '2026-11-20', year: '2026', amount: 42.5, basis: 'paid' };

assert.strictEqual(box.mebClosedCount([fileRow, bonusRow, longRow]), 1);
assert.strictEqual(box.mebClosedCount([fileRow]), 1);
assert.strictEqual(box.mebClosedCount([bonusRow, longRow]), 0);
assert.strictEqual(box.mebClosedCount([]), 0);
assert.strictEqual([fileRow, bonusRow, longRow].reduce(function (s, c) { return s + (Number(c.amount) || 0); }, 0), 3342.5);

var fileHtml = box.mebAddrHtml(fileRow);
assert.ok(fileHtml.indexOf('<a class="ebgrp-addr" href="#/t/Tcedar">') >= 0);
assert.ok(fileHtml.indexOf('<span class="ebaddr1">88 Cedar Court</span>') >= 0);
assert.ok(fileHtml.indexOf('<span class="ebaddr2">Redlands, CA 92373</span>') >= 0);

var bonusHtml = box.mebAddrHtml(bonusRow);
assert.ok(bonusHtml.indexOf('<div class="ebgrp-addr">') >= 0);
assert.ok(bonusHtml.indexOf('<a ') < 0);
assert.ok(bonusHtml.indexOf('#/t/') < 0);
assert.ok(bonusHtml.indexOf('Year-end bonus, paid by check') >= 0);
assert.ok(bonusHtml.indexOf('ebaddr1') < 0, 'memo is not split like an address');
assert.ok(bonusHtml.indexOf('ebaddr2') < 0);
assert.ok(bonusHtml.indexOf('<script>') < 0);
assert.ok(bonusHtml.indexOf('&lt;script&gt;alert(1)&lt;/script&gt;') >= 0);

var longHtml = box.mebAddrHtml(longRow);
assert.ok(longHtml.indexOf(longMemo) >= 0);
assert.ok(longHtml.indexOf('ebaddr1') < 0);
assert.ok(longHtml.indexOf('#/t/') < 0);

var fileCard = box.mebComCard(fileRow);
assert.ok(fileCard.indexOf('data-txn="Tcedar"') >= 0);
assert.ok(fileCard.indexOf('href="#/t/Tcedar"') >= 0);
assert.ok(fileCard.indexOf('+$3,120.00') >= 0);
assert.ok(fileCard.indexOf('Agent Commission') >= 0);

var bonusCard = box.mebComCard(bonusRow);
assert.ok(bonusCard.indexOf('class="ebent ebgrp mebcom"') >= 0);
assert.ok(bonusCard.indexOf('data-txn=""') >= 0);
assert.ok(bonusCard.indexOf('<div class="ebgrp-addr">Year-end bonus, paid by check &lt;script&gt;alert(1)&lt;/script&gt;</div>') >= 0);
assert.ok(bonusCard.indexOf('href="#/t/"') < 0);
assert.ok(bonusCard.indexOf('+$180.00') >= 0);
assert.ok(bonusCard.indexOf('Nov 4, 2026') >= 0);
assert.ok(bonusCard.indexOf('Agent Commission') >= 0);

var shown = [fileRow, bonusRow, longRow].filter(function (c) { return c.year === '2026' && box.mebHasAmount(c); });
assert.strictEqual(shown.length, 3);
assert.strictEqual(box.mebClosedCount(shown), 1);

console.log('ebooks direct-pay checks passed');

/* Non-owner agents see E-Books without the Owner | Agent toggle.
   Owner-only hashes still fall back to the agent's own books.
   Run: node transactions/ebooks-agent-toggle.test.js */
'use strict';
var assert = require('assert');
var fs = require('fs');
var vm = require('vm');

var app = fs.readFileSync(__dirname + '/app.js', 'utf8');
var html = fs.readFileSync(__dirname + '/index.html', 'utf8');

assert.ok(html.indexOf('app.js?v=111') >= 0);
assert.ok(app.indexOf("function ebSwitch(mode) {\n  if (!(S.user && S.user.owner)) return '';") >= 0);
assert.ok(app.indexOf("id=\"ebOwn\"' + (ownerOk ? '' : ' disabled')") < 0);
assert.ok(app.indexOf("if (!canEbooks()) EB.mode = 'agent'") >= 0);
assert.ok(app.indexOf("if (booksMode() === 'agent') return mebView();") >= 0);
assert.ok(app.indexOf("/^\\/ebooks(?:\\/([a-z0-9]+))?\\/?$/") >= 0);
assert.ok(app.indexOf("ebSwitch('agent')") >= 0);
assert.ok(app.indexOf("ebSwitch('owner')") >= 0);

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

var box = { S: { user: { owner: false, role: 'agent' } }, EB: { mode: '' } };
vm.createContext(box);
vm.runInContext(grab('booksMode') + '\n' + grab('ebSwitch') + '\nthis.booksMode=booksMode;this.ebSwitch=ebSwitch;', box);

assert.strictEqual(box.ebSwitch('agent'), '');
assert.strictEqual(box.ebSwitch('owner'), '');
assert.strictEqual(box.booksMode(), 'agent');
box.EB.mode = 'owner';
assert.strictEqual(box.booksMode(), 'agent');

box.S.user = { owner: true, role: 'admin' };
box.EB.mode = '';
var ownerHtml = box.ebSwitch('owner');
assert.ok(ownerHtml.indexOf('class="ebsw"') >= 0);
assert.ok(ownerHtml.indexOf('id="ebOwn"') >= 0);
assert.ok(ownerHtml.indexOf('id="ebAgt"') >= 0);
assert.ok(ownerHtml.indexOf('>Owner</button>') >= 0);
assert.ok(ownerHtml.indexOf('>Agent</button>') >= 0);
assert.ok(ownerHtml.indexOf('disabled') < 0);
assert.ok(ownerHtml.indexOf('id="ebOwn" class="on"') >= 0);
assert.strictEqual(box.booksMode(), 'owner');
box.EB.mode = 'agent';
assert.strictEqual(box.booksMode(), 'agent');
assert.ok(box.ebSwitch('agent').indexOf('id="ebAgt" class="on"') >= 0);

var route = app.slice(app.indexOf('function route()'), app.indexOf('function applyFeatures'));
assert.ok(route.indexOf("if (!canEbooks()) EB.mode = 'agent'") >= 0);
assert.ok(route.indexOf("return ebView(me && me[1] || 'ledger')") >= 0);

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
function denied(promise) {
  return promise.then(function () { throw new Error('owner-only action should reject the agent'); }, function (err) {
    assert.strictEqual(err.code, 'FORBIDDEN');
  });
}

call({ action: 'login', email: 'lilia@demo.test', password: 'demo' }).then(function (agent) {
  assert.strictEqual(agent.user.id, 'U6gIZHfhfvzyi5I');
  assert.ok(!agent.user.owner);
  return call({ action: 'mebLoad', token: agent.token }).then(function (meb) {
    assert.ok((meb.commission || []).some(function (c) { return /Marygold/.test(c.title || '') && c.amount === 4750; }));
    return denied(call({ action: 'ebLoad', token: agent.token }));
  }).then(function () {
    return denied(call({ action: 'ebDeposits', token: agent.token }));
  }).then(function () {
    return call({ action: 'login', email: 'admin@demo.test', password: 'demo' });
  }).then(function (admin) {
    assert.ok(admin.user.owner);
    return call({ action: 'ebLoad', token: admin.token });
  }).then(function (book) {
    assert.ok(book && (book.entries || book.txns));
    console.log('agent ebooks toggle checks passed');
  });
}).catch(function (e) { console.error(e); process.exit(1); });

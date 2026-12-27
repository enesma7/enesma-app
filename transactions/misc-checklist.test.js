/* Misc rows stay inside their parent checklist section. Run: node transactions/misc-checklist.test.js */
'use strict';
var assert = require('assert');
var fs = require('fs');
var vm = require('vm');

var app = fs.readFileSync(__dirname + '/app.js', 'utf8');
var css = fs.readFileSync(__dirname + '/app.css', 'utf8');
var html = fs.readFileSync(__dirname + '/index.html', 'utf8');

assert.ok(html.indexOf('app.js?v=106') >= 0);
assert.ok(html.indexOf('app.css?v=86') >= 0);
assert.ok(app.indexOf("if (it.misc) return 'Misc'") < 0, 'Misc items no longer force a Misc category');
assert.ok(app.indexOf('function checklistCats') >= 0);
assert.ok(app.indexOf('Required for compliance · Only admins can remove uploaded documents.') >= 0);
assert.ok(app.indexOf('The note bubble on each item shows how many notes it has') < 0);
assert.ok(app.indexOf('Agents can upload but cannot delete') < 0);
assert.ok(app.indexOf('data-item="\' + h(it.id) + \'" title="Rename this item"') >= 0 || app.indexOf('title="Rename this item"') >= 0);
assert.ok(css.indexOf('.clfoot{') >= 0);
assert.ok(css.indexOf('.clfoot .req-dot{margin:0 8px 0 0}') >= 0);
assert.ok(css.indexOf('background:var(--gold)') >= 0);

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

var sandbox = { CL_CATS: ['Listing Documents', 'Buyer Representation', 'Sales Documentation', 'Escrow Documentation', 'Disclosures', 'Misc', 'Reports and Invoices', 'Closing Documents'] };
vm.createContext(sandbox);
vm.runInContext(grab('itemOwnCat') + '\n' + grab('itemCat') + '\n' + grab('checklistCats') + '\nthis.itemCat=itemCat;this.checklistCats=checklistCats;', sandbox);

function headings(items) {
  var cats = sandbox.checklistCats(items), out = [], lastPhase = null, lastCat = null;
  items.forEach(function (it, i) {
    var ph = it.phase;
    if (ph !== lastPhase) { out.push('phase:' + ph); lastPhase = ph; lastCat = null; }
    var cat = cats[i];
    if (cat && cat !== lastCat) { out.push('cat:' + cat); lastCat = cat; }
  });
  return out;
}

var listing = [
  { phase: 'listing', forms: 'Listing Documents', title: 'MLS Print out (Active)' },
  { phase: 'listing', misc: true, forms: 'Rename to what you uploaded', title: 'Misc', code: 'L_MISC1' },
  { phase: 'listing', misc: true, category: 'Misc', forms: 'Rename to what you uploaded', title: 'Misc', code: 'L_MISC2' },
  { phase: 'listing', forms: 'Listing Documents · Optional', title: 'Rejected Offers - Complete Offer (& sup docs)' },
  { phase: 'listing', cancel: true, forms: 'Required to request cancellation', title: 'Cancellation of Listing' }
];
var listingHeads = headings(listing);
assert.deepStrictEqual(listingHeads, ['phase:listing', 'cat:Listing Documents', 'cat:Cancellation']);
assert.ok(listingHeads.indexOf('cat:Misc') < 0);
assert.strictEqual(sandbox.checklistCats(listing).filter(function (c) { return c === 'Listing Documents'; }).length, 4);
assert.strictEqual(sandbox.itemCat(listing[1], 'Listing Documents'), 'Listing Documents');
assert.ok(listing[1].misc && listing[2].misc, 'rename still keys off it.misc');

var purchase = [
  { phase: 'purchase_buyer', forms: 'Disclosures', title: 'Seller to Remain in Possession - SIP' },
  { phase: 'purchase_buyer', misc: true, forms: 'Rename to what you uploaded', title: 'Misc', code: 'P_MISC1' },
  { phase: 'purchase_buyer', misc: true, forms: 'Rename to what you uploaded', title: 'Misc', code: 'P_MISC2' },
  { phase: 'purchase_buyer', misc: true, category: 'Misc', forms: 'Rename to what you uploaded', title: 'Misc', code: 'P_MISC3' },
  { phase: 'purchase_buyer', misc: true, forms: 'Rename to what you uploaded', title: 'Misc', code: 'P_MISC4' },
  { phase: 'purchase_buyer', forms: 'Reports and Invoices', title: 'Preliminary Title Report' }
];
assert.deepStrictEqual(headings(purchase), ['phase:purchase_buyer', 'cat:Disclosures', 'cat:Reports and Invoices']);
assert.ok(headings(purchase).indexOf('cat:Misc') < 0);

var lease = [
  { phase: 'lease_listing', forms: 'LL · Lease Listing Agreement', title: 'Listing' },
  { phase: 'lease_listing', misc: true, forms: 'Rename to what you uploaded', title: 'Misc', code: 'MISC_L1' },
  { phase: 'lease_listing', misc: true, forms: 'Rename to what you uploaded', title: 'Misc', code: 'MISC_L2' }
];
assert.deepStrictEqual(headings(lease), ['phase:lease_listing']);

var leading = [
  { phase: 'listing', misc: true, forms: 'Rename to what you uploaded', title: 'Misc' },
  { phase: 'listing', forms: 'Listing Documents', title: 'Property Profile' }
];
assert.deepStrictEqual(Array.from(sandbox.checklistCats(leading)), ['Listing Documents', 'Listing Documents']);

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
  return call({ action: 'search', token: admin.token, q: 'Vista Del Mar' }).then(function (found) {
    return call({ action: 'getTransaction', token: admin.token, id: found.results[0].id });
  }).then(function (d) {
    var active = d.items.filter(function (it) { return it.active; });
    active = active.filter(function (it) { return !it.cancel; }).concat(active.filter(function (it) { return it.cancel; }));
    var heads = headings(active);
    assert.deepStrictEqual(heads.filter(function (x) { return x.indexOf('cat:') === 0; }), ['cat:Listing Documents', 'cat:Cancellation']);
    var misc = active.filter(function (it) { return it.misc; });
    assert.ok(misc.length >= 2);
    var cats = sandbox.checklistCats(active);
    misc.forEach(function (it) {
      var i = active.indexOf(it);
      assert.strictEqual(cats[i], 'Listing Documents');
    });
    var rejected = active.filter(function (it) { return /Rejected Offers/.test(it.title); })[0];
    assert.ok(rejected);
    assert.strictEqual(cats[active.indexOf(rejected)], 'Listing Documents');
    return call({ action: 'search', token: admin.token, q: 'Canyon Crest' });
  }).then(function (found) {
    var hit = found.results.filter(function (t) { return /88 Canyon Crest/.test(t.title || ''); })[0];
    return call({ action: 'getTransaction', token: admin.token, id: hit.id });
  }).then(function (d) {
    var active = d.items.filter(function (it) { return it.active; });
    var cats = sandbox.checklistCats(active);
    var misc = active.filter(function (it) { return it.misc; });
    assert.ok(misc.length >= 4);
    misc.forEach(function (it) {
      assert.strictEqual(cats[active.indexOf(it)], 'Disclosures');
    });
    var heads = headings(active);
    assert.ok(heads.indexOf('cat:Disclosures') >= 0);
    assert.ok(heads.indexOf('cat:Misc') < 0);
    var discAt = heads.indexOf('cat:Disclosures');
    var reportsAt = heads.indexOf('cat:Reports and Invoices');
    assert.ok(discAt >= 0 && reportsAt > discAt);
    assert.strictEqual(heads.slice(discAt, reportsAt).filter(function (x) { return x === 'cat:Disclosures'; }).length, 1);
    console.log('misc-checklist.test.js ok');
  });
}).catch(function (e) {
  console.error(e);
  process.exit(1);
});

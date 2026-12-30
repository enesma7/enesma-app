/* Checklist template, park intake, and row layout. Run: node transactions/checklist-batch.test.js */
'use strict';
var assert = require('assert');
var fs = require('fs');
var vm = require('vm');

var app = fs.readFileSync(__dirname + '/app.js', 'utf8');
var css = fs.readFileSync(__dirname + '/app.css', 'utf8');
var html = fs.readFileSync(__dirname + '/index.html', 'utf8');
var gs = fs.readFileSync(__dirname + '/checklists-backend/Checklists.gs', 'utf8');
var mockSrc = fs.readFileSync(__dirname + '/mock.js', 'utf8');

assert.ok(html.indexOf('app.js?v=114') >= 0);
assert.ok(app.indexOf('Admin note:') < 0);
assert.ok(app.indexOf('Add Note &amp; Resubmit') < 0);
assert.ok(app.indexOf('Rejection Note') >= 0);
assert.ok(app.indexOf('function itemNoteList') >= 0);
assert.ok(html.indexOf('app.css?v=94') >= 0);
assert.ok(css.indexOf('.clrow .n b{display:flex;flex-wrap:nowrap;align-items:center;min-width:0;min-height:18px;font-size:12px;line-height:1.25}') >= 0);
assert.ok(app.indexOf('class="ttl-txt"') >= 0);
assert.ok(css.indexOf('.phase{font-size:20px;font-weight:700;letter-spacing:-.01em;line-height:1.25;padding:16px 18px 8px;color:var(--k)}') >= 0);
assert.ok(css.indexOf('.cat{font-size:12px;font-weight:700;letter-spacing:.08em;text-transform:uppercase;padding:10px 18px;border-bottom:0;background:#000007;color:#FBFBFB}') >= 0);
assert.ok(app.indexOf("'mock.js?v=62'") >= 0);
assert.ok(app.indexOf("'Manufactured Home (on land)'") >= 0);
assert.ok(app.indexOf("'Manufactured Home (in a park)'") >= 0);
assert.ok(app.indexOf('Manufactured / Mobile') < 0);
assert.ok(app.indexOf('clrow') >= 0);
assert.ok(app.indexOf('cl-st') >= 0 && app.indexOf('cl-rq') >= 0 && app.indexOf('cl-up') >= 0 && app.indexOf('cl-nt') >= 0);
assert.ok(css.indexOf('.clrow.is-ok:before') >= 0);
assert.ok(css.indexOf('.clrow.is-rej:before{content:"";position:absolute;left:0;top:8px;bottom:8px;width:3px;border-radius:0 2px 2px 0;background:var(--red)}') >= 0);
assert.ok(app.indexOf("it.status === 'Rejected' ? ' is-rej'") >= 0);
assert.ok(css.indexOf('.clrow .p-ok{background:#d9f0e1;color:#146c38}') >= 0);
assert.ok(css.indexOf('.clrow.is-ok{padding-left:18px}') < 0);
assert.ok(gs.indexOf('L_PROPERTY_PROFILE') >= 0);
assert.ok(gs.indexOf('Transaction Coordinator Advisory - TCA') >= 0);
assert.ok(gs.indexOf('Artificial Intelligence Advisory - AIA') >= 0);
assert.ok(gs.indexOf('Transfer Disclosure Statement - TDS or MHTDS') >= 0);
assert.ok(gs.indexOf('P_COUNTER_OFFERS_ADDENDUMS') < 0);
assert.ok(gs.indexOf('P_COUNTER_OFFERS') >= 0 && gs.indexOf('P_ADDENDUMS') >= 0);
assert.ok(gs.indexOf('Termite Waiver') < 0);
assert.ok(mockSrc.indexOf('Termite Waiver') < 0);

var window = {};
var context = { window: window, console: console, setTimeout: setTimeout, clearTimeout: clearTimeout };
vm.createContext(context);
vm.runInContext(mockSrc, context);
var mock = context.window.TC_MOCK;

function call(body) {
  return mock.call(body).then(function (r) {
    if (!r.ok) { var e = new Error(r.error); e.code = r.code; throw e; }
    return r.data;
  });
}

function titles(items) { return items.filter(function (i) { return i.active; }).map(function (i) { return i.title; }); }
function byCode(items, code) { return items.filter(function (i) { return i.code === code && i.active; })[0]; }

(async function () {
  var login = await call({ action: 'login', email: 'agent@demo.test', password: 'demo' });
  var token = login.token;

  var listing = await call({
    action: 'createTransaction', token: token, type: 'listing',
    intake: {
      address: '1 Test St', city: 'Riverside', zip: '92506', propertyType: 'Single Family',
      listingDate: '2026-12-01', expirationDate: '2027-06-01', listPrice: '500000',
      sellers: [{ name: 'Pat Seller' }], listingCommission: '2.5', listingCommissionType: 'percent'
    }
  });
  var listingFile = await call({ action: 'getTransaction', token: token, id: listing.id });
  var listingItems = listingFile.items.filter(function (i) { return i.active && !i.cancel; });
  assert.strictEqual(listingItems[0].title, 'Property Profile');
  assert.strictEqual(listingItems[0].code, 'L_PROPERTY_PROFILE');
  var tcaAt = listingItems.findIndex(function (i) { return i.code === 'L_TRANSACTION_COORDINATOR_TCA'; });
  var aiaAt = listingItems.findIndex(function (i) { return i.code === 'L_ARTIFICIAL_INTELLIGENCE_AIA'; });
  assert.ok(tcaAt >= 0 && aiaAt === tcaAt + 1, 'AIA sits immediately after TCA');
  assert.ok(listingItems.some(function (i) { return i.title === 'Agency Disclosure - AD'; }));

  var seller = await call({
    action: 'createTransaction', token: token, type: 'purchase',
    intake: {
      address: '2 Test St', city: 'Riverside', zip: '92506', propertyType: 'Single Family', side: 'seller',
      contractDate: '2026-12-01', estCloseDate: '2027-01-15', purchasePrice: '500000', emdAmount: '10000',
      buyers: [{ name: 'Buyer' }], sellers: [{ name: 'Seller' }], otherAgentName: 'Other Agent',
      otherAgentBrokerage: 'Other Co', escrowCompany: 'Escrow Co', listingCommission: '2.5',
      listingCommissionType: 'percent', commission: '2.5', commissionType: 'percent'
    }
  });
  var sellerFile = await call({ action: 'getTransaction', token: token, id: seller.id });
  var sellerItems = sellerFile.items.filter(function (i) { return i.active; });
  assert.ok(!byCode(sellerItems, 'P_MLS_ACTIVE_PENDING'), 'seller purchase uses listing MLS printout');
  assert.ok(byCode(sellerItems, 'L_MLS_PRINT_OUT_ACTIVE'));
  assert.ok(byCode(sellerItems, 'L_PROPERTY_PROFILE'));
  assert.ok(!byCode(sellerItems, 'P_PROPERTY_PROFILE'), 'listing Property Profile is not duplicated');
  ['P_AGENCY_DISCLOSURE_AD_FOR_BUY', 'P_BUYERS_HOMEOWNERS_INSURANCE_', 'P_WIRE_FRAUD_ADVISORY_WFA_SIGN', 'P_BUYERS_INVESTIGATION_ADVISOR'].forEach(function (code) {
    assert.ok(byCode(sellerItems, code), code + ' is on the purchase bundle');
  });
  assert.ok(byCode(sellerItems, 'P_COUNTER_OFFERS') && !byCode(sellerItems, 'P_COUNTER_OFFERS').req);
  assert.ok(byCode(sellerItems, 'P_ADDENDUMS') && !byCode(sellerItems, 'P_ADDENDUMS').req);
  assert.strictEqual(byCode(sellerItems, 'P_REAL_ESTATE_TRANSFER_DISCLOS').title, 'Transfer Disclosure Statement - TDS or MHTDS');
  assert.ok(byCode(sellerItems, 'P_TERMITE_REPORT_OR_BIW'));
  assert.ok(!sellerItems.some(function (i) { return /termite waiver/i.test(i.title); }));

  var buyer = await call({
    action: 'createTransaction', token: token, type: 'purchase',
    intake: {
      address: '3 Test St', city: 'Riverside', zip: '92506', propertyType: 'Manufactured Home (on land)', side: 'buyer',
      contractDate: '2026-12-01', estCloseDate: '2027-01-15', purchasePrice: '500000', emdAmount: '10000',
      buyers: [{ name: 'Buyer' }], sellers: [{ name: 'Seller' }], otherAgentName: 'Other Agent',
      otherAgentBrokerage: 'Other Co', escrowCompany: 'Escrow Co', buyerBrokerComp: '2.5',
      buyerBrokerCompType: 'percent', commission: '2.5', commissionType: 'percent'
    }
  });
  var buyerFile = await call({ action: 'getTransaction', token: token, id: buyer.id });
  var buyerItems = buyerFile.items.filter(function (i) { return i.active && !i.cancel; });
  var sales = buyerItems.filter(function (i) { return String(i.forms).indexOf('Sales Documentation') === 0; });
  assert.strictEqual(sales[0].title, 'Property Profile');
  assert.ok(byCode(buyerItems, 'P_MLS_ACTIVE_PENDING'), 'buyer-only purchase keeps MLS Active/Pending');
  assert.strictEqual(byCode(buyerItems, 'P_NOTICE_OF_YOUR_SUPPLEMENTAL_').req, true);
  assert.strictEqual(byCode(buyerItems, 'P_AFFIDVT_OF_NONFOREIGN_AS_SEL').req, true);
  assert.strictEqual(byCode(buyerItems, 'P_MANUFACTURED_HOME_ADDENDUM').req, true);

  var park = await call({
    action: 'createTransaction', token: token, type: 'purchase',
    intake: {
      address: '4 Test St', city: 'Riverside', zip: '92506', propertyType: 'Manufactured Home (in a park)', side: 'buyer',
      contractDate: '2026-12-01', estCloseDate: '2027-01-15', purchasePrice: '180000', emdAmount: '5000',
      buyers: [{ name: 'Buyer' }], sellers: [{ name: 'Seller' }], otherAgentName: 'Other Agent',
      otherAgentBrokerage: 'Other Co', escrowCompany: 'Escrow Co', buyerBrokerComp: '2.5',
      buyerBrokerCompType: 'percent', commission: '2.5', commissionType: 'percent'
    }
  });
  var parkFile = await call({ action: 'getTransaction', token: token, id: park.id });
  var parkItems = parkFile.items.filter(function (i) { return i.active; });
  assert.strictEqual(byCode(parkItems, 'P_NOTICE_OF_YOUR_SUPPLEMENTAL_').req, false);
  assert.strictEqual(byCode(parkItems, 'P_AFFIDVT_OF_NONFOREIGN_AS_SEL').req, false);
  assert.strictEqual(byCode(parkItems, 'P_MANUFACTURED_HOME_ADDENDUM').req, false);
  assert.strictEqual(byCode(parkItems, 'P_RESIDENTIAL_PURCHASE_AGREEME').req, true);

  console.log('checklist-batch.test.js ok');
})().catch(function (e) {
  console.error(e);
  process.exit(1);
});

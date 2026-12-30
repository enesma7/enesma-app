/* Side commissions on every transaction. Run: node transactions/commission-fields.test.js */
'use strict';
var assert = require('assert');
var fs = require('fs');
var vm = require('vm');
var app = fs.readFileSync(__dirname + '/app.js', 'utf8');
var html = fs.readFileSync(__dirname + '/index.html', 'utf8');

assert.ok(app.indexOf("l: 'Listing Agent Commission'") >= 0);
assert.ok(app.indexOf('l: "Buyer\'s Agent Commission"') >= 0);
assert.ok(app.indexOf('Our commission') < 0);
assert.ok(app.indexOf('Offered to buyer broker') < 0);
assert.ok(app.indexOf("l: 'Listing commission'") < 0);
assert.ok(app.indexOf("{ k: 'commission'") < 0);
assert.ok(app.indexOf("k: 'referralFee', l: 'Referral fee', r: 1, comm: 1") >= 0);
assert.strictEqual((app.match(/comm: 1/g) || []).length, 9);
assert.ok(app.indexOf('function syncCommReq') >= 0);
assert.ok(app.indexOf('function mirrorSideCommission') >= 0);
assert.ok(app.indexOf('function withSideCommission') >= 0);
assert.ok(app.indexOf("out.commission = v") >= 0);
assert.ok(app.indexOf("% · ") >= 0);
assert.ok(html.indexOf('app.js?v=100') >= 0);
assert.ok(app.indexOf("'mock.js?v=50'") >= 0);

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
function fail(body) {
  return mock.call(body).then(function (r) {
    assert.strictEqual(r.ok, false, body.action + ' should reject');
    return r;
  });
}
var person = function (n) { return [{ name: n }]; };
var purchaseBase = {
  address: '1 Test St', city: 'Riverside', zip: '92501', contractDate: '2026-01-01', estCloseDate: '2026-02-01',
  purchasePrice: '90000', emdAmount: '1000', buyers: person('Buyer'), sellers: person('Seller'),
  otherAgentName: 'Pat Agent', otherAgentBrokerage: 'Other Co', escrowCompany: 'Escrow Co'
};
var leaseBase = {
  address: '2 Lease St', city: 'Riverside', zip: '92501', leaseStart: '2026-03-01', monthlyRent: '2400',
  landlords: person('Landlord'), tenants: person('Tenant'), otherAgentName: 'Pat Agent', otherAgentBrokerage: 'Other Co'
};

call({ action: 'login', email: 'agent@demo.test', password: 'demo' }).then(function (d) {
  var token = d.token;
  return fail({ action: 'createTransaction', token: token, type: 'purchase', intake: Object.assign({ side: 'buyer', commission: '3', commissionType: 'percent' }, purchaseBase) }).then(function (r) {
    assert.ok(/buyerBrokerComp/.test(r.error));
    return fail({ action: 'createTransaction', token: token, type: 'purchase', intake: Object.assign({ side: 'buyer', buyerBrokerComp: '3', buyerBrokerCompType: 'percent' }, purchaseBase) });
  }).then(function (r) {
    assert.ok(/commission/.test(r.error));
    return fail({ action: 'createTransaction', token: token, type: 'purchase', intake: Object.assign({ side: 'seller', commission: '3', commissionType: 'percent', buyerBrokerComp: '2' }, purchaseBase) });
  }).then(function (r) {
    assert.ok(/listingCommission/.test(r.error));
    return fail({ action: 'createTransaction', token: token, type: 'purchase', intake: Object.assign({ side: 'both', listingCommission: '2.5', listingCommissionType: 'percent', commission: '2.5', commissionType: 'percent' }, purchaseBase) });
  }).then(function (r) {
    assert.ok(/buyerBrokerComp/.test(r.error));
    return call({ action: 'createTransaction', token: token, type: 'purchase', intake: Object.assign({ side: 'buyer', buyerBrokerComp: '3', buyerBrokerCompType: 'percent', commission: '3', commissionType: 'percent', listingCommission: '1', listingCommissionType: 'percent' }, purchaseBase) });
  }).then(function (made) {
    return call({ action: 'getTransaction', token: token, id: made.id });
  }).then(function (file) {
    assert.strictEqual(file.txn.side, 'buyer');
    assert.strictEqual(file.txn.intake.buyerBrokerComp, '3');
    assert.strictEqual(file.txn.intake.commission, '3');
    assert.strictEqual(file.txn.intake.commissionType, 'percent');
    return call({ action: 'createTransaction', token: token, type: 'purchase', intake: Object.assign({ side: 'seller', listingCommission: '3', listingCommissionType: 'amount', commission: '3', commissionType: 'amount' }, purchaseBase, { address: '3 Seller St' }) });
  }).then(function (made) {
    return call({ action: 'getTransaction', token: token, id: made.id });
  }).then(function (file) {
    assert.strictEqual(file.txn.intake.listingCommission, '3');
    assert.strictEqual(file.txn.intake.listingCommissionType, 'amount');
    assert.strictEqual(file.txn.intake.commissionType, 'amount');
    return call({ action: 'createTransaction', token: token, type: 'purchase', intake: Object.assign({ side: 'both', listingCommission: '2.5', listingCommissionType: 'percent', buyerBrokerComp: '2', buyerBrokerCompType: 'percent', commission: '2.5', commissionType: 'percent' }, purchaseBase, { address: '4 Both St' }) });
  }).then(function (made) {
    return call({ action: 'getTransaction', token: token, id: made.id });
  }).then(function (file) {
    assert.strictEqual(file.txn.intake.listingCommission, '2.5');
    assert.strictEqual(file.txn.intake.buyerBrokerComp, '2');
    assert.strictEqual(file.txn.intake.commission, '2.5');
    return call({ action: 'createTransaction', token: token, type: 'listing', intake: { address: '5 List St', city: 'Riverside', zip: '92501', listingDate: '2026-01-01', expirationDate: '2026-06-01', listPrice: '90000', sellers: person('Seller'), listingCommission: '3', listingCommissionType: 'percent', buyerBrokerComp: '2', buyerBrokerCompType: 'amount' } });
  }).then(function (made) {
    return call({ action: 'getTransaction', token: token, id: made.id });
  }).then(function (file) {
    assert.strictEqual(file.txn.intake.listingCommission, '3');
    assert.strictEqual(file.txn.intake.buyerBrokerComp, '2');
    assert.strictEqual(file.txn.intake.buyerBrokerCompType, 'amount');
    return call({ action: 'createTransaction', token: token, type: 'lease', intake: Object.assign({ side: 'tenant', buyerBrokerComp: '1200', buyerBrokerCompType: 'amount', commission: '1200', commissionType: 'amount' }, leaseBase) });
  }).then(function (made) {
    return call({ action: 'getTransaction', token: token, id: made.id });
  }).then(function (file) {
    assert.strictEqual(file.txn.intake.buyerBrokerComp, '1200');
    assert.strictEqual(file.txn.intake.commission, '1200');
    return call({ action: 'createTransaction', token: token, type: 'lease_listing', intake: { address: '6 Rent St', city: 'Riverside', zip: '92501', listingDate: '2026-01-01', expirationDate: '2026-06-01', monthlyRent: '2400', landlords: person('Landlord'), listingCommission: '2400', listingCommissionType: 'amount' } });
  }).then(function () {
    return call({ action: 'dashboard', token: token });
  }).then(function (dash) {
    var canyon = (dash.transactions || []).filter(function (t) { return /Canyon Crest/.test(t.title || ''); })[0];
    assert.ok(canyon);
    return call({ action: 'getTransaction', token: token, id: canyon.id }).then(function (file) {
      assert.strictEqual(file.txn.intake.commission, '2.5');
      assert.ok(!file.txn.intake.buyerBrokerComp);
      return call({ action: 'updateIntake', token: token, id: canyon.id, intake: { buyerBrokerComp: '3', buyerBrokerCompType: 'percent', commission: '3', commissionType: 'percent' } }).then(function () {
        return call({ action: 'getTransaction', token: token, id: canyon.id });
      });
    }).then(function (file) {
      assert.strictEqual(file.txn.intake.buyerBrokerComp, '3');
      assert.strictEqual(file.txn.intake.commission, '3');
      var orchard = (dash.transactions || []).filter(function (t) { return /Orchard/.test(t.title || ''); })[0];
      return call({ action: 'cdaGet', token: token, txnId: orchard.id });
    }).then(function (pack) {
      assert.strictEqual(pack.header.totalGross, 27000);
      assert.strictEqual(pack.header.commission, 5);
      var vista = (dash.transactions || []).filter(function (t) { return /Vista Del Mar/.test(t.title || ''); })[0];
      return call({ action: 'cdaGet', token: token, txnId: vista.id });
    }).then(function (pack) {
      assert.strictEqual(pack.header.totalGross, 21225);
      assert.strictEqual(pack.header.commission, 2.5);
      console.log('commission field checks passed');
    });
  });
}).catch(function (e) { console.error(e); process.exit(1); });

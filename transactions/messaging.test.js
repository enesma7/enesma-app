/* Messaging rules: consent, approval lock, own-clients only, encrypted-looking secrets stay off the wire. */
'use strict';
var assert = require('assert');
var fs = require('fs');
var vm = require('vm');
var window = {};
var context = { window: window, console: console, setTimeout: setTimeout, clearTimeout: clearTimeout, crypto: require('crypto') };
vm.createContext(context);
vm.runInContext(fs.readFileSync(__dirname + '/messaging-logic.js', 'utf8'), context);
vm.runInContext(fs.readFileSync(__dirname + '/messaging-server.js', 'utf8'), context);
vm.runInContext(fs.readFileSync(__dirname + '/mock.js', 'utf8'), context);
var mock = context.window.TC_MOCK;
var L = context.window.TCMsgLogic;
var app = fs.readFileSync(__dirname + '/app.js', 'utf8');
var ui = fs.readFileSync(__dirname + '/messaging.js', 'utf8');
assert.ok(app.indexOf('href="#/crm/messages"') >= 0);
assert.ok(app.indexOf('id="cText"') >= 0);
assert.ok(app.indexOf('id="msgMount"') >= 0);
assert.ok(ui.indexOf('I sent it') >= 0);
assert.ok(ui.indexOf('Open Messages') >= 0);
assert.ok(ui.indexOf('Opt out') >= 0);
assert.ok(!/Follow Up Boss|BoldTrail|kvCORE/i.test(ui));

assert.strictEqual(L.hex(L.sha256([])), 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855');
assert.strictEqual(L.openSeal(L.seal('auth-token', 'k'), 'k'), 'auth-token');
assert.strictEqual(L.openSeal(L.seal('auth-token', 'k'), 'other'), '');
var filled = L.fill('Hi {{first_name}} at {{company}}', { first_name: 'Sam', company: '' }, { company: 'your team' });
assert.strictEqual(filled.text, 'Hi Sam at your team');
assert.strictEqual(filled.ok, true);
var missing = L.fill('Hi {{company}}', { company: '' }, {});
assert.strictEqual(missing.ok, false);
var pack = L.eligible([
  { id: '1', firstName: 'A', phone: '951-555-0100', email: 'a@e.test', groups: ['G1'], deleted: false },
  { id: '1', firstName: 'A', phone: '951-555-0100', email: 'a@e.test', groups: ['G1'], deleted: false },
  { id: '2', firstName: 'B', phone: '', email: 'b@e.test', deleted: false }
], { channel: 'sms', bulk: false, extras: {}, suppression: [] });
assert.strictEqual(pack.eligible.length, 1);
assert.strictEqual(pack.excluded[0].reason, 'No mobile');

function raw(body) { return mock.call(body); }
function call(body) {
  return raw(body).then(function (r) {
    if (!r.ok) { var e = new Error(r.error); e.code = r.code; throw e; }
    return r.data;
  });
}

call({ action: 'login', email: 'agent@demo.test', password: 'demo' }).then(function (agent) {
  return raw({ action: 'msgClient', token: agent.token, clientId: 'C1' }).then(function (hidden) {
    assert.strictEqual(hidden.ok, false);
    return call({ action: 'msgBoot', token: agent.token });
  }).then(function (boot) {
    assert.strictEqual(boot.phases.twilio, true);
    assert.strictEqual(boot.connectors.twilio, null);
    return call({ action: 'login', email: 'admin@demo.test', password: 'demo' });
  }).then(function (admin) {
    var t = admin.token;
    return raw({ action: 'msgLog', token: t, clientId: 'C1', channel: 'sms', body: 'Hi {{first_name}}', confirmed: false }).then(function (no) {
      assert.strictEqual(no.ok, false);
      return call({ action: 'msgLog', token: t, clientId: 'C1', channel: 'sms', body: 'Hi {{first_name}}', confirmed: true });
    }).then(function (logged) {
      assert.strictEqual(logged.log.status, 'user_confirmed_sent');
      assert.ok(logged.log.body.indexOf('Jordan') >= 0);
      assert.ok(logged.log.body.indexOf('{{') < 0);
      return call({ action: 'msgPreview', token: t, channel: 'sms', bulk: true, body: 'Hi {{first_name}}' });
    }).then(function (prev) {
      var ids = prev.rows.map(function (r) { return r.id; });
      assert.ok(ids.indexOf('C1') >= 0);
      assert.ok(ids.indexOf('M1') >= 0);
      assert.ok(ids.indexOf('M3') < 0);
      assert.ok(prev.excluded.some(function (x) { return x.id === 'M3' && x.reason === 'Opted out'; }));
      assert.ok(prev.excluded.some(function (x) { return x.id === 'M2' && x.reason === 'No mobile'; }));
      return call({ action: 'msgSaveCampaign', token: t, name: 'Hello list', channel: 'sms', provider: 'native_device', body: 'Hi {{first_name}}', groupIds: [] });
    }).then(function (saved) {
      return call({ action: 'msgApprove', token: t, id: saved.campaign.id }).then(function (ap) {
        assert.strictEqual(ap.campaign.status, 'approved');
        return call({ action: 'msgSaveCampaign', token: t, id: saved.campaign.id, name: 'Hello list', channel: 'sms', provider: 'native_device', body: 'Changed {{first_name}}' });
      }).then(function (again) {
        assert.strictEqual(again.campaign.status, 'draft');
        return call({ action: 'msgApprove', token: t, id: again.campaign.id });
      });
    }).then(function (ap) {
      return call({ action: 'msgCampaignAct', token: t, id: ap.campaign.id, op: 'start' }).then(function () {
        return call({ action: 'msgCampaignAct', token: t, id: ap.campaign.id, op: 'confirm', confirmed: true });
      });
    }).then(function (step) {
      assert.ok(step.recipients.some(function (r) { return r.status === 'user_confirmed_sent'; }));
      return call({ action: 'msgSaveConnector', token: t, channel: 'twilio', enabled: true, sender: '951-555-0199', secret: 'test-token', config: { accountSid: 'AC123', a2p: true, gapSec: 0 } });
    }).then(function (conn) {
      assert.ok(!conn.connector.secret);
      assert.ok(!/test-token/.test(JSON.stringify(conn)));
      return call({ action: 'msgSaveCampaign', token: t, name: 'Twilio list', channel: 'sms', provider: 'twilio_byo', body: 'Hi {{first_name}}' });
    }).then(function (saved) {
      return call({ action: 'msgApprove', token: t, id: saved.campaign.id }).then(function () {
        return call({ action: 'msgCampaignAct', token: t, id: saved.campaign.id, op: 'start' });
      }).then(function () {
        return call({ action: 'msgCampaignAct', token: t, id: saved.campaign.id, op: 'refresh' });
      });
    }).then(function (ran) {
      assert.ok(ran.recipients.some(function (r) { return r.status === 'delivered' || r.status === 'sent'; }));
      return call({ action: 'msgSetPhases', token: t, phases: { twilio: false } }).then(function () {
        return raw({ action: 'msgSendTwilio', token: t, clientId: 'C1', body: 'Hi', confirmed: true });
      });
    }).then(function (blocked) {
      assert.strictEqual(blocked.ok, false);
      return call({ action: 'msgSetPhases', token: t, phases: { twilio: true } });
    }).then(function () {
      var tok = L.signToken({ u: 'U1', e: 'jordan.hale.sample.client@example.test', exp: Date.now() + 86400000 }, 'demo-msg-secret');
      return call({ action: 'msgUnsubscribe', token: tok });
    }).then(function (out) {
      assert.strictEqual(out.ok, true);
      return call({ action: 'msgClient', token: t, clientId: 'C1' });
    }).then(function (view) {
      assert.strictEqual(view.extra.emailOptOut, true);
      console.log('messaging tests ok');
    });
  });
}).catch(function (e) { console.error(e); process.exit(1); });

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
assert.ok(app.indexOf('href="#/crm/campaigns">Campaigns<') >= 0);
assert.ok(app.indexOf('href="#/crm/messages/campaigns">Messages<') >= 0);
assert.ok(app.indexOf('href="#/crm/messages/templates">Templates<') >= 0);
assert.ok(app.indexOf('>Messaging</a>') < 0);
assert.ok(app.indexOf('Lender Rosters') < 0 && app.indexOf('>Lenders</a>') >= 0);
assert.ok(app.indexOf('<details class="cfd"') >= 0 && app.indexOf('class="crh"') >= 0);
assert.ok(app.indexOf('id="cText"') >= 0);
assert.ok(app.indexOf('id="msgMount"') >= 0);
assert.ok(ui.indexOf("qsa('[data-key]'") >= 0);
assert.ok(ui.indexOf('class="msg-pick"') >= 0);
assert.ok(ui.indexOf("qsa('[data-g]'") >= 0);
assert.ok(ui.indexOf('goBtn.disabled = true') >= 0);
assert.ok(ui.indexOf('yes.disabled = true') >= 0);
assert.ok(ui.indexOf('Not connected') >= 0);
assert.ok(ui.indexOf('Managed in Agent Hub, then Connections') >= 0, 'tools show connections read-only with a lock');
assert.ok(ui.indexOf("A().api('msgSaveConnector'") < 0 && ui.indexOf("A().api('msgDeleteConnector'") < 0, 'no connect/disconnect in the CRM tool');
assert.ok(ui.indexOf('https://agent.enesmarealty.com/?open=connections') >= 0);
assert.ok(ui.indexOf('Opted out') >= 0);
assert.ok(ui.indexOf("ht.disabled = opted('sms')") >= 0);
assert.ok(ui.indexOf('he.disabled = opted(\'email\')') >= 0);
assert.ok(ui.indexOf('id="msgTpl"') >= 0);
assert.ok(ui.indexOf('id="tpv"') >= 0);
assert.ok(ui.indexOf('boot.templates[i] = r.template') >= 0);
assert.ok(ui.indexOf('noteLine(') >= 0);
assert.ok(ui.indexOf('function bubble') >= 0);
assert.ok(ui.indexOf('if (bootP) return bootP') >= 0);
assert.ok(ui.indexOf('Phone Text') >= 0);
assert.ok(ui.indexOf('Sent from your phone') < 0);
assert.ok(ui.indexOf('mailLink(') < 0, 'email never opens a mail app');
assert.ok(ui.indexOf('Open Mail') < 0);
assert.ok(ui.indexOf("'Mailbox in Agent Hub'") >= 0);
assert.ok(ui.indexOf("A().api('msgDeleteItem', { kind: 'message'") >= 0);
assert.ok(ui.indexOf('function signaturesPage') >= 0 && app.indexOf('#/signatures') >= 0);
assert.ok(ui.indexOf("A().api('msgStartBlueprint'") >= 0);
assert.ok(ui.indexOf('data-copy=') >= 0);
assert.ok(ui.indexOf('function bulk(') >= 0 && ui.indexOf("provider: ch === 'email' ? 'email_connector' : 'twilio_byo'") >= 0, 'bulk sends via mailbox or Twilio only');
assert.ok(ui.indexOf('id="mSendNow"') >= 0);
assert.ok(app.indexOf('id="cEmAll">Email All<') >= 0 && app.indexOf('id="cTxAll">Text All<') >= 0 && app.indexOf('id="cAll"') >= 0);
assert.ok(app.indexOf('Google Calendar</a>') < 0 && app.indexOf('data-act="notes">Notes<') >= 0 && app.indexOf('data-act="next">New Follow Up<') >= 0);
assert.ok(app.indexOf('id="cfGq"') >= 0 && app.indexOf('id="cfXq"') >= 0);
assert.strictEqual(L.fill('Hi {{first_name}} {{signature}}', { first_name: 'Sam', signature: '' }, {}).text, 'Hi Sam');
assert.strictEqual(L.fill('Hi {{first_name}} {{signature}}', { first_name: 'Sam', signature: '' }, {}).ok, true);
assert.deepStrictEqual(Array.from(L.fill('See {{property_address}}', {}, {}).missing), ['property_address']);
assert.deepStrictEqual(Array.from(L.detailKeys('{{property_address}} {{first_name}} {{open_house_time}} {{property_address}}')), ['property_address', 'open_house_time']);
assert.ok(L.detailKeys('{{city}} {{property_address}}').indexOf('city') < 0, 'city is filled from the contact, not a shared box');
assert.strictEqual(L.emailAllows({ emailConsent: 'unknown' }), true);
assert.strictEqual(L.emailAllows({}), true);
assert.strictEqual(L.emailAllows({ emailConsent: 'yes' }), true);
assert.strictEqual(L.emailAllows({ emailConsent: 'no' }), false);
assert.strictEqual(L.smsAllows({ smsConsent: 'unknown' }), true);
assert.strictEqual(L.smsAllows({}), true);
assert.strictEqual(L.smsAllows({ smsConsent: 'yes' }), true);
assert.strictEqual(L.smsAllows({ smsConsent: 'no' }), false);
assert.strictEqual(L.soloEmail(' A@B.co '), 'a@b.co');
assert.strictEqual(L.soloEmail('a@b.co, c@d.co'), '');
assert.strictEqual(L.soloEmail('not-an-email'), '');
function placeIs(address, cityField, street, city) {
  var got = L.placeOf({ address: address, city: cityField });
  assert.strictEqual(got.property_address, street, address);
  assert.strictEqual(got.city, city, address);
}
placeIs('400 Sample St', '', '400 Sample St', '');
placeIs('123 Main St, Rialto', '', '123 Main St', 'Rialto');
placeIs('123 Main St, Rialto, CA 91730', '', '123 Main St', 'Rialto');
placeIs('123 Main St, Rialto CA 91730', '', '123 Main St', 'Rialto');
placeIs('123 Main St, Apt 4, Rialto, CA', '', '123 Main St, Apt 4', 'Rialto');
placeIs('12 Sample Ln', 'Fontana', '12 Sample Ln', 'Fontana');
placeIs('8311 Haven Ave #150, Rancho Cucamonga, CA 91730', '', '8311 Haven Ave #150', 'Rancho Cucamonga');
var mailBook = L.eligible([
  { id: 'U', firstName: 'Una', email: 'una@e.test', deleted: false },
  { id: 'N', firstName: 'No', email: 'no@e.test', deleted: false },
  { id: 'O', firstName: 'Out', email: 'out@e.test', deleted: false },
  { id: 'B', firstName: 'Bad', email: 'not-an-email', deleted: false },
  { id: 'S', firstName: 'Stop', email: 'gone@e.test', deleted: false }
], { channel: 'email', bulk: true, extras: { U: { emailConsent: 'unknown' }, N: { emailConsent: 'no' }, O: { emailConsent: 'yes', emailOptOut: true }, B: { emailConsent: 'yes' }, S: { emailConsent: 'yes' } }, suppression: [{ channel: 'email', address: 'gone@e.test', reason: 'unsubscribe' }] });
assert.deepStrictEqual(Array.from(mailBook.eligible.map(function (x) { return x.id; })), ['U']);
assert.ok(mailBook.excluded.some(function (x) { return x.id === 'N' && x.reason === 'No consent'; }));
assert.ok(mailBook.excluded.some(function (x) { return x.id === 'O' && x.reason === 'Opted out'; }));
assert.ok(mailBook.excluded.some(function (x) { return x.id === 'B' && x.reason === 'Bad email'; }));
assert.ok(mailBook.excluded.some(function (x) { return x.id === 'S' && x.reason === 'Opted out'; }));
var smsBook = L.eligible([
  { id: 'U', firstName: 'Una', phone: '951-555-0100', deleted: false },
  { id: 'K', firstName: 'Blank', phone: '951-555-0101', deleted: false },
  { id: 'N', firstName: 'No', phone: '951-555-0102', deleted: false },
  { id: 'O', firstName: 'Out', phone: '951-555-0103', deleted: false },
  { id: 'S', firstName: 'Stop', phone: '951-555-0104', deleted: false },
  { id: 'M', firstName: 'None', phone: '', deleted: false }
], { channel: 'sms', bulk: true, extras: { U: { smsConsent: 'unknown' }, N: { smsConsent: 'no' }, O: { smsConsent: 'yes', smsOptOut: true }, S: { smsConsent: 'yes' }, M: { smsConsent: 'unknown' } }, suppression: [{ channel: 'sms', address: '+19515550104', reason: 'sms_stop' }] });
assert.deepStrictEqual(Array.from(smsBook.eligible.map(function (x) { return x.id; })), ['U', 'K']);
assert.ok(smsBook.excluded.some(function (x) { return x.id === 'N' && x.reason === 'No consent'; }));
assert.ok(smsBook.excluded.some(function (x) { return x.id === 'O' && x.reason === 'Opted out'; }));
assert.ok(smsBook.excluded.some(function (x) { return x.id === 'S' && x.reason === 'Opted out'; }));
assert.ok(smsBook.excluded.some(function (x) { return x.id === 'M' && x.reason === 'No mobile'; }));
var smsPlaced = L.applyPlaceList(L.eligible([
  { id: 'A', firstName: 'Ann', phone: '951-555-0110', address: '1 Oak St, Rialto, CA 92376', deleted: false },
  { id: 'Z', firstName: 'Zoe', phone: '951-555-0111', address: '9 Pine St', deleted: false }
], { channel: 'sms', bulk: true, extras: {}, suppression: [] }), 'Hi {{first_name}} in {{city}} at {{property_address}}');
assert.deepStrictEqual(Array.from(smsPlaced.eligible.map(function (x) { return x.id; })), ['A']);
assert.strictEqual(smsPlaced.excluded[0].reason, 'No city');
var placed = L.applyPlaceList(L.eligible([
  { id: 'A', firstName: 'Ann', email: 'ann@e.test', address: '1 Oak St, Rialto, CA 92376', deleted: false },
  { id: 'Z', firstName: 'Zoe', email: 'zoe@e.test', address: '9 Pine St', deleted: false }
], { channel: 'email', bulk: true, extras: {}, suppression: [] }), 'Hi {{first_name}} in {{city}} at {{property_address}}');
assert.deepStrictEqual(Array.from(placed.eligible.map(function (x) { return x.id; })), ['A']);
assert.strictEqual(placed.excluded[0].reason, 'No city');
assert.ok(ui.indexOf('perContact: true') >= 0, 'Email All and Text All send per contact');
assert.ok(ui.indexOf('perContact: ch === \'email\'') < 0, 'Text All is not left on the old shared-address path');
assert.ok(ui.indexOf('k !== \'property_address\' && k !== \'city\'') >= 0, 'Email All and Text All have no shared address box');
assert.ok(ui.indexOf('Each person gets their own text') >= 0, 'Text All says each text is individual');
assert.ok(app.indexOf('class="ebad"') >= 0 && app.indexOf('emailMarked(') >= 0, 'bad email mark sits on the address');
assert.strictEqual(L.footer('u', 'Alex Agent'), '\nENESMA Realty\nUnsubscribe: u');   // brokerage name only, no repeated agent name, no DRE #
assert.ok(!/Haven Ave|Rancho Cucamonga|Alex Agent|—/.test(L.footer('u', 'Alex Agent')));   // no office address, no dash/name line
assert.strictEqual(L.smsBrand('Hi Maria, are you free Thursday?'), 'Hi Maria, are you free Thursday?\nENESMA Realty');
assert.strictEqual(L.smsBrand('- Alex Agent, ENESMA Realty'), '- Alex Agent, ENESMA Realty');   // already present, not duplicated
assert.strictEqual(L.smsBrand('Thanks\nENESMA Realty'), 'Thanks\nENESMA Realty');
assert.ok(ui.indexOf('Opt out') >= 0);
assert.ok(app.indexOf('TCMsg.prefetch(id)') >= 0);
assert.ok(ui.indexOf('Counting…') >= 0);
assert.ok(ui.indexOf('countsOnly: true') >= 0);
assert.ok(ui.indexOf('setTimeout(fetchCount, 280)') >= 0);
assert.ok(ui.indexOf('function paintLocal') >= 0);
assert.ok(ui.indexOf('packs[id]') >= 0);
var pickAt = ui.indexOf("var sel = qs('#ctpl')");
assert.ok(pickAt > 0);
var pick = ui.slice(pickAt, pickAt + 500);
assert.ok(pick.indexOf('sel.value') >= 0);
assert.ok(pick.indexOf('this.value') < 0);
assert.ok(ui.indexOf("? 'Email' : 'Text'") >= 0);
assert.ok(app.indexOf('msg-skel') >= 0);
assert.ok(!/Follow Up Boss|BoldTrail|kvCORE/i.test(ui));

assert.strictEqual(L.hex(L.sha256([])), 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855');
assert.strictEqual(L.openSeal(L.seal('auth-token', 'k'), 'k'), 'auth-token');
assert.strictEqual(L.openSeal(L.seal('auth-token', 'k'), 'other'), '');
var filled = L.fill('Hi {{first_name}} at {{company}}', { first_name: 'Sam', company: '' }, { company: 'your team' });
assert.strictEqual(filled.text, 'Hi Sam at your team');
assert.strictEqual(filled.ok, true);
assert.strictEqual(L.fill('Hi {{firstName}}', { first_name: 'Sam' }, {}).text, 'Hi Sam');
assert.strictEqual(L.fill('{{null}}', {}, {}).text, '');
assert.ok(L.fill('{{first_name}}', { first_name: null }, {}).text.indexOf('null') < 0);
var book = [];
for (var n = 0; n < 600; n++) book.push({ id: 'B' + n, firstName: 'Person', lastName: String(n), phone: '951-555-0100', email: 'p' + n + '@e.test', groups: '', deleted: false });
book.push({ id: 'CQ', firstName: 'Only', lastName: 'Member', phone: '951-555-0160', email: 'only@e.test', groups: ' GQ , GX ', deleted: false });
book.push({ id: 'CN', firstName: 'Named', lastName: 'Member', phone: '951-555-0163', email: 'named@e.test', groups: 'QA Group', deleted: false });
var crowd = L.eligible(book, { channel: 'sms', bulk: true, groupIds: ['GQ'], extras: { CQ: { smsConsent: 'yes' }, CN: { smsConsent: 'yes' } }, suppression: [] });
assert.strictEqual(crowd.eligible.length, 1);
assert.strictEqual(crowd.eligible[0].id, 'CQ');
assert.strictEqual(crowd.excluded.length, 0);
var namedGroup = L.eligible(book, { channel: 'sms', bulk: true, groupIds: ['qa group'], extras: { CQ: { smsConsent: 'yes' }, CN: { smsConsent: 'yes' } }, suppression: [] });
assert.strictEqual(namedGroup.eligible.length, 1);
assert.strictEqual(namedGroup.eligible[0].id, 'CN');
book.push({ id: 'CO', firstName: 'Out', lastName: 'Member', phone: '951-555-0164', email: 'out@e.test', groups: 'GQ', deleted: false });
var optedGroup = L.eligible(book, { channel: 'sms', bulk: true, groupIds: ['GQ'], extras: { CQ: { smsConsent: 'yes' }, CO: { smsConsent: 'yes', smsOptOut: true } }, suppression: [] });
assert.strictEqual(optedGroup.eligible.length, 1);
assert.strictEqual(optedGroup.excluded.length, 1);
assert.strictEqual(optedGroup.excluded[0].reason, 'Opted out');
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
      return call({ action: 'msgSaveClient', token: t, clientId: 'C1', extra: { smsOptOut: true } }).then(function () {
        return raw({ action: 'msgLog', token: t, clientId: 'C1', channel: 'sms', body: 'Nope', confirmed: true });
      }).then(function (blockedSms) {
        assert.strictEqual(blockedSms.ok, false);
        assert.ok(/opted out/i.test(blockedSms.error));
        return call({ action: 'msgSaveClient', token: t, clientId: 'C1', extra: { smsOptOut: false, emailOptOut: true } });
      }).then(function () {
        return raw({ action: 'msgLog', token: t, clientId: 'C1', channel: 'email', body: 'Nope', subject: 'Hi', confirmed: true });
      }).then(function (blockedEm) {
        assert.strictEqual(blockedEm.ok, false);
        assert.ok(/connected mailbox/i.test(blockedEm.error), blockedEm.error);
        return call({ action: 'msgSaveClient', token: t, clientId: 'C1', extra: { emailOptOut: false } });
      }).then(function () {
        return call({ action: 'msgPreview', token: t, channel: 'sms', bulk: true, body: 'Hi {{first_name}}' });
      });
    }).then(function (prev) {
      var ids = prev.rows.map(function (r) { return r.id; });
      assert.ok(ids.indexOf('C1') >= 0);
      assert.ok(ids.indexOf('M1') >= 0);
      assert.ok(ids.indexOf('M3') < 0);
      assert.ok(prev.excluded.some(function (x) { return x.id === 'M3' && x.reason === 'Opted out'; }));
      assert.ok(prev.excluded.some(function (x) { return x.id === 'M2' && x.reason === 'No mobile'; }));
      assert.ok(prev.excludedCount >= prev.excluded.length);
      return call({ action: 'msgPreview', token: t, channel: 'sms', bulk: true, body: 'Hi {{firstName}}', groupIds: ['G1'] }).then(function (grouped) {
        assert.strictEqual(Array.prototype.map.call(grouped.rows, function (r) { return r.id; }).sort().join(','), 'C1,M1');
        assert.strictEqual(grouped.excludedCount, 0);
        assert.ok(grouped.rows.every(function (r) { return r.body.indexOf('{{') < 0 && r.body.indexOf('null') < 0; }));
        return call({ action: 'msgPreview', token: t, channel: 'sms', bulk: true, body: '{{null}}', groupIds: ['G1'] });
      }).then(function (blank) {
        assert.ok(blank.rows.every(function (r) { return r.body === ''; }));
        return call({ action: 'msgPreview', token: t, channel: 'sms', bulk: true, countsOnly: true, body: 'Hi {{firstName}}', groupIds: ['G1'] });
      }).then(function (fast) {
        assert.strictEqual(fast.count, 2);
        assert.strictEqual(fast.rows.length, 0);
        assert.ok(fast.people.some(function (p) { return p.firstName === 'Jordan'; }));
        assert.ok(fast.people.some(function (p) { return p.firstName === 'Sam'; }));
        assert.strictEqual(fast.excludedCount, 0);
        return call({ action: 'msgBoot', token: t });
      }).then(function (again) {
        assert.strictEqual(again.relayConfigured, false);
        assert.ok(JSON.stringify(again).indexOf('http') < 0);
        return call({ action: 'msgSaveCampaign', token: t, name: 'Hello list', channel: 'sms', provider: 'native_device', body: 'Hi {{first_name}}', groupIds: [] });
      });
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
      return call({ action: 'msgSaveClient', token: t, clientId: 'M1', extra: { emailConsent: 'unknown', emailOptOut: false } });
    }).then(function () {
      return call({ action: 'msgPreview', token: t, channel: 'email', bulk: true, perContact: true, countsOnly: true, subject: 'Hi', body: 'Hi {{first_name}}', includeIds: ['C1', 'M1'] });
    }).then(function (unk) {
      assert.strictEqual(unk.count, 2, 'Unknown email consent is included');
      return call({ action: 'msgSaveClient', token: t, clientId: 'M1', extra: { emailConsent: 'no' } });
    }).then(function () {
      return call({ action: 'msgPreview', token: t, channel: 'email', bulk: true, perContact: true, countsOnly: true, subject: 'Hi', body: 'Hi {{first_name}}', includeIds: ['C1', 'M1'] });
    }).then(function (refused) {
      assert.strictEqual(refused.count, 1);
      assert.ok(refused.excluded.some(function (x) { return x.id === 'M1' && x.reason === 'No consent'; }));
      return call({ action: 'msgSaveClient', token: t, clientId: 'M1', extra: { emailConsent: 'yes', emailOptOut: false } });
    }).then(function () {
      return call({ action: 'msgPreview', token: t, channel: 'email', bulk: true, perContact: true, subject: 'Your home', body: 'See {{property_address}} in {{city}}', includeIds: ['C1', 'M2'] });
    }).then(function (homes) {
      var byId = {};
      homes.rows.forEach(function (r) { byId[r.id] = r; });
      assert.ok(!byId.C1, 'a contact with no city is left out when the message uses city');
      assert.ok(homes.excluded.some(function (x) { return x.id === 'C1' && x.reason === 'No city'; }));
      assert.ok(byId.M2 && byId.M2.body.indexOf('12 Sample Ln') >= 0 && byId.M2.body.indexOf('Fontana') >= 0, byId.M2 && byId.M2.body);
      assert.ok(byId.M2.body.indexOf('SHARED') < 0);
      return call({ action: 'msgPreview', token: t, channel: 'email', bulk: true, perContact: true, subject: 'Your home', body: 'See {{property_address}}', includeIds: ['C1', 'M1'], fallbacks: { property_address: 'SHARED BOX' } });
    }).then(function (streets) {
      var byId = {};
      streets.rows.forEach(function (r) { byId[r.id] = r; });
      assert.ok(byId.C1 && byId.C1.body.indexOf('400 Sample St') >= 0 && byId.C1.body.indexOf('SHARED BOX') < 0, byId.C1 && byId.C1.body);
      assert.ok(byId.M1 && byId.M1.body.indexOf('10 Sample Ln') >= 0 && byId.M1.body.indexOf('400 Sample St') < 0, byId.M1 && byId.M1.body);
      return call({ action: 'msgSaveCampaign', token: t, name: 'Separate emails', channel: 'email', subject: 'Your home', body: 'See {{property_address}}', includeIds: ['C1', 'M1'], perContact: true, fallbacks: { property_address: 'SHARED BOX' } });
    }).then(function (saved) {
      assert.strictEqual(saved.campaign.filter.perContact, true);
      return call({ action: 'msgApprove', token: t, id: saved.campaign.id });
    }).then(function (ap) {
      return call({ action: 'msgCampaignAct', token: t, id: ap.campaign.id, op: 'start' });
    }).then(function (started) {
      return call({ action: 'msgCampaignAct', token: t, id: started.campaign.id, op: 'refresh' });
    }).then(function (one) {
      return call({ action: 'msgCampaignAct', token: t, id: one.campaign.id, op: 'refresh' });
    }).then(function (two) {
      var sent = two.recipients.filter(function (r) { return r.status === 'sent'; });
      assert.strictEqual(sent.length, 2);
      var tos = Array.from(sent.map(function (r) { return r.address; })).sort();
      assert.strictEqual(tos.join(','), 'jordan.hale.sample.client@example.test,sam.sample.client@example.test');
      sent.forEach(function (r) {
        assert.ok(r.body.indexOf('SHARED BOX') < 0, r.body);
        assert.strictEqual((r.address.match(/@/g) || []).length, 1);
      });
      var jordan = sent.filter(function (r) { return r.address === 'jordan.hale.sample.client@example.test'; })[0];
      var sam = sent.filter(function (r) { return r.address === 'sam.sample.client@example.test'; })[0];
      assert.ok(jordan.body.indexOf('400 Sample St') >= 0 && jordan.body.indexOf('10 Sample Ln') < 0, jordan.body);
      assert.ok(sam.body.indexOf('10 Sample Ln') >= 0 && sam.body.indexOf('400 Sample St') < 0, sam.body);
      assert.ok(jordan.body.indexOf('sam.sample.client@example.test') < 0 && sam.body.indexOf('jordan.hale.sample.client@example.test') < 0);
      return call({ action: 'msgSaveClient', token: t, clientId: 'M1', extra: { smsConsent: 'unknown', smsOptOut: false } });
    }).then(function () {
      return call({ action: 'msgPreview', token: t, channel: 'sms', bulk: true, perContact: true, countsOnly: true, body: 'Hi {{first_name}}', includeIds: ['C1', 'M1'] });
    }).then(function (smsUnk) {
      assert.strictEqual(smsUnk.count, 2, 'Unknown text consent is included');
      return call({ action: 'msgSaveClient', token: t, clientId: 'M1', extra: { smsConsent: 'no' } });
    }).then(function () {
      return call({ action: 'msgPreview', token: t, channel: 'sms', bulk: true, perContact: true, countsOnly: true, body: 'Hi {{first_name}}', includeIds: ['C1', 'M1'] });
    }).then(function (smsNo) {
      assert.strictEqual(smsNo.count, 1);
      assert.ok(smsNo.excluded.some(function (x) { return x.id === 'M1' && x.reason === 'No consent'; }));
      return call({ action: 'msgSaveClient', token: t, clientId: 'M1', extra: { smsConsent: 'yes', smsOptOut: false } });
    }).then(function () {
      return call({ action: 'msgPreview', token: t, channel: 'sms', bulk: true, perContact: true, body: 'See {{property_address}} in {{city}}', includeIds: ['C1', 'M1'] });
    }).then(function (smsHomes) {
      var byId = {};
      smsHomes.rows.forEach(function (r) { byId[r.id] = r; });
      assert.ok(!byId.C1, 'a contact with no city is left out when the text uses city');
      assert.ok(smsHomes.excluded.some(function (x) { return x.id === 'C1' && x.reason === 'No city'; }));
      assert.ok(byId.M1 && byId.M1.body.indexOf('10 Sample Ln') >= 0 && byId.M1.body.indexOf('Rialto') >= 0, byId.M1 && byId.M1.body);
      return call({ action: 'msgPreview', token: t, channel: 'sms', bulk: true, perContact: true, body: 'See {{property_address}}', includeIds: ['C1', 'M1'], fallbacks: { property_address: 'SHARED BOX' } });
    }).then(function (smsStreets) {
      var byId = {};
      smsStreets.rows.forEach(function (r) { byId[r.id] = r; });
      assert.ok(byId.C1 && byId.C1.body.indexOf('400 Sample St') >= 0 && byId.C1.body.indexOf('SHARED BOX') < 0, byId.C1 && byId.C1.body);
      assert.ok(byId.M1 && byId.M1.body.indexOf('10 Sample Ln') >= 0 && byId.M1.body.indexOf('400 Sample St') < 0, byId.M1 && byId.M1.body);
      return call({ action: 'msgSaveCampaign', token: t, name: 'Separate texts', channel: 'sms', provider: 'twilio_byo', body: 'See {{property_address}}', includeIds: ['C1', 'M1'], perContact: true, fallbacks: { property_address: 'SHARED BOX' } });
    }).then(function (saved) {
      assert.strictEqual(saved.campaign.filter.perContact, true);
      return call({ action: 'msgApprove', token: t, id: saved.campaign.id });
    }).then(function (ap) {
      return call({ action: 'msgCampaignAct', token: t, id: ap.campaign.id, op: 'start' });
    }).then(function (started) {
      return call({ action: 'msgCampaignAct', token: t, id: started.campaign.id, op: 'refresh' });
    }).then(function (one) {
      return call({ action: 'msgCampaignAct', token: t, id: one.campaign.id, op: 'refresh' });
    }).then(function (two) {
      var sent = two.recipients.filter(function (r) { return r.status === 'sent' || r.status === 'delivered'; });
      assert.strictEqual(sent.length, 2);
      var tos = Array.from(sent.map(function (r) { return r.address; })).sort();
      assert.strictEqual(tos.join(','), '+19515550142,+19515550160');
      sent.forEach(function (r) {
        assert.ok(r.body.indexOf('SHARED BOX') < 0, r.body);
        assert.ok(r.address.indexOf(',') < 0 && r.address.indexOf(';') < 0, r.address);
      });
      var jordan = sent.filter(function (r) { return r.address === '+19515550142'; })[0];
      var sam = sent.filter(function (r) { return r.address === '+19515550160'; })[0];
      assert.ok(jordan.body.indexOf('400 Sample St') >= 0 && jordan.body.indexOf('10 Sample Ln') < 0, jordan.body);
      assert.ok(sam.body.indexOf('10 Sample Ln') >= 0 && sam.body.indexOf('400 Sample St') < 0, sam.body);
      assert.ok(jordan.body.indexOf('+19515550160') < 0 && sam.body.indexOf('+19515550142') < 0);
      return call({ action: 'msgSaveClient', token: t, clientId: 'M1', extra: { emailOptOut: true } });
    }).then(function () {
      return call({ action: 'msgPreview', token: t, channel: 'email', bulk: true, perContact: true, countsOnly: true, subject: 'Hi', body: 'Hi', includeIds: ['M1'] });
    }).then(function (opt) {
      assert.strictEqual(opt.count, 0);
      assert.strictEqual(opt.excluded[0].reason, 'Opted out');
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

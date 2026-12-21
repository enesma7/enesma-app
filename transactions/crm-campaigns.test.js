/* Email campaigns: eight starters, Holidays by primary language, manual nurturing and open houses. */
'use strict';
var assert = require('assert');
var fs = require('fs');
var vm = require('vm');
var window = {};
var context = { window: window, console: console, setTimeout: setTimeout, clearTimeout: clearTimeout, crypto: require('crypto') };
vm.createContext(context);
['crm-campaigns-logic.js', 'crm-campaigns-server.js', 'messaging-logic.js', 'messaging-server.js', 'mock.js'].forEach(function (f) {
  vm.runInContext(fs.readFileSync(__dirname + '/' + f, 'utf8'), context, { filename: f });
});
var L = context.window.TCCampLogic;
var mock = context.window.TC_MOCK;
var app = fs.readFileSync(__dirname + '/app.js', 'utf8');
var ui = fs.readFileSync(__dirname + '/crm-campaigns.js', 'utf8');

assert.strictEqual(L.easter(2026), '2026-04-05');
assert.strictEqual(L.floatDate('thanksgiving', 2026), '2026-11-26');
assert.strictEqual(L.floatDate('mothers', 2026), '2026-05-10');
assert.strictEqual(L.floatDate('fathers', 2026), '2026-06-21');
assert.strictEqual(L.floatDate('memorial', 2026), '2026-05-25');
assert.strictEqual(L.floatDate('labor', 2026), '2026-09-07');
assert.strictEqual(L.nextFixed(12, 25, '2026-12-15'), '2026-12-25');
assert.strictEqual(L.nextFixed(1, 1, '2026-12-15'), '2027-01-01');
assert.strictEqual(L.nextMonthly(1, '2026-12-15'), '2027-01-01');
assert.strictEqual(L.nextMonthly(31, '2026-02-01'), '2026-02-28');
assert.strictEqual(L.dripDate({ delayDays: 0, anchor: 'enroll' }, '2026-12-15', ''), '2026-12-15');
assert.strictEqual(L.dripDate({ delayDays: 3, anchor: 'previous' }, '2026-12-15', ''), '');
assert.strictEqual(L.dripDate({ delayDays: 3, anchor: 'previous' }, '2026-12-15', '2026-12-15'), '2026-12-18');
assert.strictEqual(L.normLang(''), 'en');
assert.strictEqual(L.normLang('Spanish'), 'es');
assert.strictEqual(L.normLang('español'), 'es');
assert.strictEqual(L.catalog().length, 8);
assert.strictEqual(L.catalog().map(function (c) { return c.name; }).join('|'), 'Holidays (English)|Holidays (Spanish)|Open Houses (English)|Open Houses (Spanish)|Nurturing Buyer (English)|Nurturing Buyer (Spanish)|Nurturing Seller (English)|Nurturing Seller (Spanish)');
assert.ok(L.catalog().filter(function (c) { return c.autoNew; }).every(function (c) { return c.key.indexOf('holidays_') === 0 && c.requireApproval; }));
assert.ok(L.catalog().filter(function (c) { return c.key.indexOf('nurture_') === 0 || c.key.indexOf('open_houses_') === 0; }).every(function (c) { return !c.autoNew; }));
assert.ok(app.indexOf('Primary language') >= 0 && app.indexOf('id="cfCamps"') >= 0 && app.indexOf('id="cCamp"') >= 0);
assert.ok(ui.indexOf('Add email') >= 0 && ui.indexOf('Require my approval') >= 0 && ui.indexOf('Send test') >= 0 && ui.indexOf('imageUrl') >= 0);
assert.strictEqual(L.SEND_CAP, 40);
assert.strictEqual(L.httpsUrl('https://lh3.googleusercontent.com/d/1nR4vMNrZHQ5KVV0r5jX32SzkchIh1zk9'), 'https://lh3.googleusercontent.com/d/1nR4vMNrZHQ5KVV0r5jX32SzkchIh1zk9');
assert.strictEqual(L.httpsUrl('http://example.com/x.png'), null);
L.catalog().filter(function (c) { return c.key.indexOf('holidays_') === 0; }).forEach(function (c) {
  c.steps.forEach(function (s) {
    assert.ok(!/[-–—]/.test(s.subject + '\n' + s.body), c.name + ' ' + s.subject);
  });
});
(function () {
  var en = L.catalog().filter(function (c) { return c.key === 'holidays_en'; })[0];
  var es = L.catalog().filter(function (c) { return c.key === 'holidays_es'; })[0];
  var xmas = en.steps.filter(function (s) { return s.month === 12 && s.day === 25; })[0];
  var nye = en.steps.filter(function (s) { return s.month === 1 && s.day === 1; })[0];
  var xmasEs = es.steps.filter(function (s) { return s.month === 12 && s.day === 25; })[0];
  var nyeEs = es.steps.filter(function (s) { return s.month === 1 && s.day === 1; })[0];
  assert.strictEqual(xmas.subject, 'Merry Christmas, {{first_name}}');
  assert.ok(xmas.body.indexOf('Wishing you and your loved ones an amazing Christmas!') >= 0);
  assert.strictEqual(xmas.imageUrl, 'https://lh3.googleusercontent.com/d/1nR4vMNrZHQ5KVV0r5jX32SzkchIh1zk9');
  assert.strictEqual(xmas.imageAlt, 'Merry Christmas');
  assert.strictEqual(nye.subject, 'Happy New Year, {{first_name}}');
  assert.ok(nye.body.indexOf('I hope 2027 brings you lots of happiness, health, and wonderful new memories.') >= 0);
  assert.strictEqual(nye.imageUrl, 'https://lh3.googleusercontent.com/d/1LUyx7TIwJTx5mnfOHNIwx675AOZVSpRD');
  assert.strictEqual(xmasEs.imageAlt, 'Feliz Navidad');
  assert.strictEqual(nyeEs.subject, 'Feliz Año Nuevo, {{first_name}}');
  assert.ok(xmasEs.body.indexOf('¡Te deseo una Navidad increíble') >= 0);
})();
var gs = fs.readFileSync(__dirname + '/crm-campaigns-backend/Campaigns.gs', 'utf8');
var msg = fs.readFileSync(__dirname + '/messaging-backend/Messaging.gs', 'utf8');
assert.ok(gs.indexOf('SEND_CAP') >= 0 && gs.indexOf('crmCampaignSendTest') >= 0);
assert.ok(msg.indexOf('msgHtmlCampaign_') >= 0 && msg.indexOf('width="560"') >= 0 && msg.indexOf('msgEsc_(bodyText)') >= 0);
assert.ok(app.indexOf('data-bc=') < 0);

function raw(body) { return mock.call(body); }
function call(body) {
  return raw(body).then(function (r) {
    if (!r.ok) { var e = new Error((body && body.action) + ': ' + r.error); e.code = r.code; throw e; }
    return r.data;
  });
}
function names(c) { return (c.campaignNames || []).slice().sort().join('|'); }

call({ action: 'login', email: 'admin@demo.test', password: 'demo' }).then(function (admin) {
  return call({ action: 'crmCampaignBoot', token: admin.token }).then(function (boot) {
    var mine = boot.campaigns.filter(function (c) { return c.ownerId === admin.user.id; });
    assert.strictEqual(mine.length, 8);
    assert.strictEqual(boot.templates.length, 8);
    assert.ok(mine.every(function (c) { return c.scope !== 'template'; }));
    var hol = mine.filter(function (c) { return c.templateKey === 'holidays_en'; })[0];
    assert.ok(hol.requireApproval && hol.autoNew && hol.enrolled >= 1);
    assert.ok(mine.filter(function (c) { return c.templateKey === 'nurture_buyer_en'; })[0].enrolled === 0);
    assert.ok(mine.filter(function (c) { return c.templateKey === 'open_houses_en'; })[0].enrolled === 0);
    return call({ action: 'crmBoot', token: admin.token, agentId: admin.user.id });
  }).then(function (crm) {
    crm.clients.forEach(function (c) {
      assert.strictEqual(names(c), 'Holidays (English)');
      assert.ok(!c.language || c.language === 'en');
    });
    return call({ action: 'crmCampaignMembers', token: admin.token, templateKey: 'holidays_en', agentId: admin.user.id });
  }).then(function (mem) {
    assert.ok(mem.count >= 1 && mem.contacts.every(function (c) { return c.campaign === 'Holidays (English)' && c.languageCode === 'en'; }));
    return call({ action: 'crmExport', token: admin.token, agentId: admin.user.id });
  }).then(function (exp) {
    assert.ok(exp.csv.indexOf('Primary Language') >= 0 && exp.csv.indexOf('Holidays (English)') >= 0);
    assert.ok(exp.csv.indexOf('Holidays (Spanish)') < 0);
    return call({ action: 'crmSaveClient', token: admin.token, client: { firstName: 'New', lastName: 'Lead', phone: '951-555-0199', email: 'new.lead.sample@example.test', type: 'buyer', status: 'New Lead' } });
  }).then(function (made) {
    assert.strictEqual(names(made.client), 'Holidays (English)');
    return call({ action: 'crmSaveClient', token: admin.token, client: { firstName: 'Nueva', lastName: 'Cliente', phone: '951-555-0188', email: 'nueva.cliente.sample@example.test', type: 'seller', status: 'Nurturing', language: 'es' } });
  }).then(function (es) {
    assert.strictEqual(names(es.client), 'Holidays (Spanish)');
    assert.strictEqual(es.client.language, 'es');
    return call({ action: 'crmSaveClient', token: admin.token, id: es.client.id, client: { firstName: 'Nueva', lastName: 'Cliente', phone: '951-555-0188', email: 'nueva.cliente.sample@example.test', type: 'seller', status: 'Active', language: 'en', campaigns: es.client.campaignIds } });
  }).then(function (switched) {
    assert.strictEqual(names(switched.client), 'Holidays (English)');
    return call({ action: 'crmSaveClient', token: admin.token, client: { firstName: 'Plain', lastName: 'Manual', phone: '951-555-0170', email: 'plain.manual.sample@example.test', type: 'buyer', status: 'New Lead', language: 'en', campaigns: [] } });
  }).then(function (bare) {
    assert.strictEqual(names(bare.client), '');
    return call({ action: 'crmCampaignBoot', token: admin.token });
  }).then(function (boot) {
    var open = boot.campaigns.filter(function (c) { return c.ownerId === admin.user.id && c.templateKey === 'open_houses_en'; })[0];
    return call({ action: 'crmCampaignEnroll', token: admin.token, campaignId: open.id, clientIds: ['C1'] }).then(function () {
      return call({ action: 'crmGetClient', token: admin.token, id: 'C1' });
    }).then(function (got) {
      assert.ok(names(got.client).indexOf('Open Houses (English)') >= 0);
      assert.ok(names(got.client).indexOf('Nurturing Buyer (English)') < 0);
      return call({ action: 'crmCampaignTick', token: admin.token });
    }).then(function (tick) {
      assert.ok(tick.sent >= 1);
      return call({ action: 'crmCampaignTick', token: admin.token });
    }).then(function (again) {
      assert.strictEqual(again.sent, 0);
      return call({ action: 'crmCampaignGet', token: admin.token, id: open.id });
    });
  }).then(function (open) {
    assert.strictEqual(open.steps.length, 3);
    assert.ok(open.steps[1].anchor === 'previous');
    return call({ action: 'msgSaveClient', token: admin.token, clientId: 'C1', extra: { emailOptOut: true, emailConsent: 'yes' } });
  }).then(function () {
    return call({ action: 'crmGetClient', token: admin.token, id: 'C1' });
  }).then(function (gone) {
    assert.strictEqual(names(gone.client), '');
    var again = context.window.TCCampHooks.backfill();
    assert.strictEqual(again.added, 0);
    return call({ action: 'crmCampaignBoot', token: admin.token });
  }).then(function (boot) {
    var adminHol = boot.campaigns.filter(function (c) { return c.ownerId === admin.user.id && c.templateKey === 'holidays_en'; })[0];
    return call({ action: 'login', email: 'agent@demo.test', password: 'demo' }).then(function (agent) {
      return { agent: agent, adminHol: adminHol };
    });
  }).then(function (ctx) {
    return call({ action: 'crmBoot', token: ctx.agent.token }).then(function (crm) {
      assert.ok(crm.clients.every(function (c) { return c.ownerId === ctx.agent.user.id; }));
      var mine = crm.clients.filter(function (c) { return c.email === 'riley.chen.longname.client@example.test'; })[0];
      assert.strictEqual(names(mine), 'Holidays (English)');
      assert.ok((crm.emailCampaigns || []).every(function (c) { return c.ownerId === ctx.agent.user.id; }));
      return raw({ action: 'crmCampaignSave', token: ctx.agent.token, id: ctx.adminHol.id, name: 'Hijack', type: 'drip', steps: [{ subject: 'X', body: 'Y', delayDays: 0, anchor: 'enroll' }] });
    });
  }).then(function (blocked) {
    assert.strictEqual(blocked.ok, false);
    return call({ action: 'crmDeleteClient', token: admin.token, id: 'M3' });
  }).then(function () {
    return call({ action: 'crmCampaignMembers', token: admin.token, name: 'Holidays (English)', agentId: admin.user.id });
  }).then(function (mem) {
    assert.ok(!mem.contacts.some(function (c) { return c.id === 'M3' || c.id === 'C1'; }));
    return call({ action: 'crmCampaignBoot', token: admin.token });
  }).then(function (boot) {
    var hol = boot.campaigns.filter(function (c) { return c.ownerId === admin.user.id && c.templateKey === 'holidays_en'; })[0];
    return call({ action: 'crmCampaignGet', token: admin.token, id: hol.id }).then(function (pack) {
      var xmas = pack.steps.filter(function (s) { return +s.month === 12 && +s.day === 25; })[0];
      assert.ok(xmas && xmas.imageUrl.indexOf('https://') === 0);
      return call({ action: 'crmGetClient', token: admin.token, id: 'M1' }).then(function (before) {
        return call({ action: 'crmCampaignSendTest', token: admin.token, to: 'admin@demo.test', subject: xmas.subject, body: xmas.body, imageUrl: xmas.imageUrl, imageAlt: xmas.imageAlt }).then(function (test) {
          return { test: test, before: names(before.client) };
        });
      });
    });
  }).then(function (pack) {
    assert.strictEqual(pack.test.test, true);
    assert.ok(pack.test.subject.indexOf('[TEST]') === 0);
    return call({ action: 'crmGetClient', token: admin.token, id: 'M1' }).then(function (after) {
      assert.strictEqual(names(after.client), pack.before);
      console.log('campaign checks passed');
    });
  });
}).catch(function (e) { console.error(e); process.exit(1); });

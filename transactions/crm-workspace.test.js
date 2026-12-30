/* Personal / Brokerage CRM: admin-only Office Roster and Recruiting stay apart from Personal. */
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
var mock = context.window.TC_MOCK;
var app = fs.readFileSync(__dirname + '/app.js', 'utf8');
var html = fs.readFileSync(__dirname + '/index.html', 'utf8');
var gs = fs.readFileSync(__dirname + '/crm-workspace-backend/CrmWorkspace.gs', 'utf8');
var camps = fs.readFileSync(__dirname + '/crm-campaigns-backend/Campaigns.gs', 'utf8');
var msg = fs.readFileSync(__dirname + '/messaging-backend/Messaging.gs', 'utf8');

assert.ok(app.indexOf('data-crmside') >= 0 && app.indexOf("'Personal'") >= 0 && app.indexOf("'Brokerage'") >= 0);
assert.ok(app.indexOf('Office Roster') >= 0 && app.indexOf("'Recruiting'") >= 0);
assert.ok(app.indexOf('Import ENESMA Agents') >= 0);
assert.ok(app.indexOf('isAdmin() || !S.crmWsApi') >= 0);
assert.ok(app.indexOf("workspace: 'personal'") >= 0);
assert.ok(html.indexOf('app.js?v=114') >= 0 && html.indexOf('app.css?v=94') >= 0);
assert.ok(app.indexOf('crm-email-bad') >= 0 && app.indexOf('This email bounced') >= 0);
assert.ok(app.indexOf('function crmListContact') >= 0 && app.slice(app.indexOf('function crmListContact'), app.indexOf('function crmLangLabel')).indexOf('ebad') < 0);
assert.ok(gs.indexOf("fail_('Brokerage CRM is admin only.'") >= 0);
assert.ok(gs.indexOf("ws === 'office' || ws === 'recruiting'") >= 0);
assert.ok(camps.indexOf("crmCampEnsureOwner_(u.id, 'office')") >= 0 && camps.indexOf("crmCampEnsureOwner_(u.id, 'recruiting')") >= 0);
assert.ok(msg.indexOf('msgWsOk_') >= 0);

function raw(body) { return mock.call(body); }
function call(body) {
  return raw(body).then(function (r) {
    if (!r.ok) { var e = new Error((body && body.action) + ': ' + r.error); e.code = r.code; throw e; }
    return r.data;
  });
}
function ids(boot) { return (boot.clients || []).map(function (c) { return c.id; }).sort().join(','); }
function names(boot) { return (boot.clients || []).map(function (c) { return [c.firstName, c.lastName].join(' '); }).sort().join('|'); }

call({ action: 'login', email: 'admin@demo.test', password: 'demo' }).then(function (admin) {
  var at = admin.token;
  return call({ action: 'crmBoot', token: at, agentId: admin.user.id }).then(function (personal) {
    assert.ok(personal.clients.some(function (c) { return c.id === 'C1'; }));
    assert.ok(!personal.clients.some(function (c) { return c.workspace === 'office' || c.workspace === 'recruiting'; }));
    return call({ action: 'crmSaveClient', token: at, workspace: 'office', client: { firstName: 'Office', lastName: 'Agent', phone: '951-555-0108', email: 'office.agent.sample@example.test', type: 'buyer', status: 'Active' } });
  }).then(function (officeMade) {
    assert.strictEqual(officeMade.client.workspace, 'office');
    return call({ action: 'crmSaveClient', token: at, workspace: 'recruiting', client: { firstName: 'Recruit', lastName: 'Prospect', phone: '951-555-0109', email: 'recruit.prospect.sample@example.test', type: 'seller', status: 'New Lead' } });
  }).then(function (recMade) {
    assert.strictEqual(recMade.client.workspace, 'recruiting');
    return Promise.all([
      call({ action: 'crmBoot', token: at, workspace: 'personal', agentId: admin.user.id }),
      call({ action: 'crmBoot', token: at, workspace: 'office' }),
      call({ action: 'crmBoot', token: at, workspace: 'recruiting' })
    ]).then(function (boots) {
      var personal = boots[0], office = boots[1], recruiting = boots[2];
      assert.ok(personal.clients.every(function (c) { return c.workspace === 'personal'; }));
      assert.ok(!names(personal).includes('Office Agent') && !names(personal).includes('Recruit Prospect'));
      assert.strictEqual(names(office), 'Office Agent');
      assert.strictEqual(names(recruiting), 'Recruit Prospect');
      assert.ok(office.clients.every(function (c) { return c.workspace === 'office'; }));
      assert.ok(recruiting.clients.every(function (c) { return c.workspace === 'recruiting'; }));
      return call({ action: 'crmGetClient', token: at, workspace: 'personal', id: office.clients[0].id }).then(function () {
        throw new Error('personal should not open office client');
      }, function (e) { assert.strictEqual(e.code, 'NOT_FOUND'); });
    }).then(function () {
      return call({ action: 'crmSaveGroup', token: at, workspace: 'office', name: 'Top Producers' });
    }).then(function (g) {
      return call({ action: 'crmBoot', token: at, workspace: 'office' }).then(function (office) {
        assert.ok(office.groups.some(function (x) { return x.id === g.id && x.name === 'Top Producers'; }));
        return call({ action: 'crmBoot', token: at, workspace: 'recruiting' });
      }).then(function (recruiting) {
        assert.ok(!recruiting.groups.some(function (x) { return x.name === 'Top Producers'; }));
        return call({ action: 'crmImportAgents', token: at, workspace: 'office' });
      });
    }).then(function (imp) {
      assert.ok(imp.added >= 1);
      return call({ action: 'crmBoot', token: at, workspace: 'office' });
    }).then(function (office) {
      assert.ok(office.clients.some(function (c) { return (c.tags || []).indexOf('ENESMA Agent') >= 0; }));
      return call({ action: 'crmBoot', token: at, workspace: 'recruiting' });
    }).then(function (recruiting) {
      assert.ok(!recruiting.clients.some(function (c) { return (c.tags || []).indexOf('ENESMA Agent') >= 0; }));
      return call({ action: 'crmCampaignBoot', token: at, workspace: 'office' });
    }).then(function (officeCamps) {
      assert.ok(officeCamps.campaigns.length >= 8);
      assert.ok(officeCamps.campaigns.every(function (c) { return c.ownerId === admin.user.id; }));
      return call({ action: 'crmCampaignBoot', token: at, workspace: 'recruiting' }).then(function (recCamps) {
        var officeIds = officeCamps.campaigns.map(function (c) { return c.id; }).sort().join(',');
        var recIds = recCamps.campaigns.map(function (c) { return c.id; }).sort().join(',');
        assert.ok(officeIds && recIds && officeIds !== recIds);
        return call({ action: 'crmCampaignBoot', token: at, workspace: 'personal' });
      }).then(function (personalCamps) {
        var personalIds = personalCamps.campaigns.filter(function (c) { return c.ownerId === admin.user.id; }).map(function (c) { return c.id; });
        assert.ok(personalIds.length >= 8);
        officeCamps.campaigns.forEach(function (c) { assert.ok(personalIds.indexOf(c.id) < 0); });
      });
    }).then(function () {
      return call({ action: 'login', email: 'agent@demo.test', password: 'demo' });
    });
  });
}).then(function (agent) {
  var t = agent.token;
  return raw({ action: 'crmBoot', token: t, workspace: 'office' }).then(function (r) {
    assert.strictEqual(r.ok, false);
    assert.strictEqual(r.code, 'FORBIDDEN');
    return raw({ action: 'crmBoot', token: t, workspace: 'recruiting' });
  }).then(function (r) {
    assert.strictEqual(r.ok, false);
    assert.strictEqual(r.code, 'FORBIDDEN');
    return raw({ action: 'crmSaveClient', token: t, workspace: 'office', client: { firstName: 'Nope', lastName: 'Agent', type: 'buyer', status: 'Active' } });
  }).then(function (r) {
    assert.strictEqual(r.ok, false);
    return raw({ action: 'crmImportAgents', token: t, workspace: 'office' });
  }).then(function (r) {
    assert.strictEqual(r.ok, false);
    return call({ action: 'crmBoot', token: t });
  }).then(function (boot) {
    assert.ok(boot.clients.some(function (c) { return c.id === 'C2'; }));
    assert.ok(!boot.clients.some(function (c) { return c.firstName === 'Office' || c.firstName === 'Recruit'; }));
    return raw({ action: 'crmGetClient', token: t, workspace: 'personal', id: 'C1' });
  }).then(function (hidden) {
    assert.strictEqual(hidden.ok, false);
  });
}).then(function () {
  console.log('crm-workspace.test.js ok');
}).catch(function (e) {
  console.error(e);
  process.exit(1);
});

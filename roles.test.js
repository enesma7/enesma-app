/* Role combinations and User Records sections. Run: node roles.test.js */
'use strict';
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const R = require('./roles.js');

function same(a, b) { assert.deepStrictEqual(a, b); }

same(R.parseRoles('agent'), ['agent']);
same(R.parseRoles('tc'), ['tc']);
same(R.parseRoles('admin'), ['admin']);
same(R.parseRoles('team_leader'), ['team_leader']);
same(R.sortOnboard(['admin', 'agent', 'team_leader', 'tc']), ['agent', 'team_leader', 'tc', 'admin']);

const single = ['agent', 'team_leader', 'tc', 'admin'];
single.forEach(function (role) {
  const plan = R.planStart(null, [role], false);
  assert.strictEqual(plan.createUser, true);
  assert.strictEqual(plan.linkUserId, '');
  assert.strictEqual(plan.packet, role === 'team_leader' ? 'team_leader' : role);
  if (role === 'team_leader') same(plan.roles, ['agent']);
  else same(plan.roles, [role === 'agent' ? 'agent' : role]);
  assert.strictEqual(R.listedUnder({ roles: plan.onboardRoles }, role === 'team_leader' ? 'team' : role), true);
});

const agentTl = R.planStart(null, ['agent', 'team_leader'], false);
same(agentTl.roles, ['agent']);
same(agentTl.onboardRoles, ['agent', 'team_leader']);
assert.strictEqual(agentTl.packet, 'team_leader');
assert.strictEqual(agentTl.teamRole, 'leader');
assert.strictEqual(agentTl.staff, false);
assert.strictEqual(R.listedUnder({ roles: agentTl.onboardRoles }, 'agent'), true);
assert.strictEqual(R.listedUnder({ roles: agentTl.onboardRoles }, 'team'), true);
assert.strictEqual(R.listedUnder({ roles: agentTl.onboardRoles }, 'tc'), false);
assert.strictEqual(R.listedUnder({ roles: agentTl.onboardRoles }, 'admin'), false);

const agentTc = R.planStart(null, ['tc', 'agent'], false);
same(agentTc.roles, ['agent', 'tc']);
assert.strictEqual(agentTc.packet, 'agent');
assert.strictEqual(agentTc.staff, false);
assert.strictEqual(R.listedUnder({ roles: agentTc.onboardRoles }, 'agent'), true);
assert.strictEqual(R.listedUnder({ roles: agentTc.onboardRoles }, 'tc'), true);

const agentAdmin = R.planStart(null, ['agent', 'admin'], false);
same(agentAdmin.roles, ['admin', 'agent']);
assert.strictEqual(agentAdmin.packet, 'agent');
assert.strictEqual(agentAdmin.staff, false);
assert.strictEqual(agentAdmin.disableUntilSign, false);
assert.strictEqual(R.listedUnder({ roles: agentAdmin.onboardRoles }, 'agent'), true);
assert.strictEqual(R.listedUnder({ roles: agentAdmin.onboardRoles }, 'admin'), true);

const owner = { id: 'U-OWNER', role: 'admin', roles: 'admin', owner: '1', email: 'enrique@enesmabroker.com' };
const self = R.planStart(owner, ['agent'], false);
assert.strictEqual(self.createUser, false, 'existing owner is not a second login');
assert.strictEqual(self.linkUserId, 'U-OWNER');
same(self.roles, ['admin', 'agent']);
assert.strictEqual(self.keptAdmin, true);
assert.strictEqual(self.keptOwner, true);
assert.strictEqual(self.packet, 'agent');
assert.strictEqual(self.staff, false);
assert.strictEqual(self.onboardRoles.indexOf('admin'), -1, 'the agent file does not replace his admin account');
same(self.onboardRoles, ['agent']);

const ownerRoster = [
  { name: 'Enrique Esparza Martinez Jr', email: 'enrique@enesmabroker.com', roles: ['admin'], owner: '1' },
  { name: 'Enrique Esparza Martinez Jr', email: 'enrique@enesmabroker.com', roles: ['agent'] }
];
function names(section) {
  return ownerRoster.filter(function (p) { return R.listedUnder(p, section); }).map(function (p) { return p.name; });
}
assert.deepStrictEqual(names('admin'), ['Enrique Esparza Martinez Jr']);
assert.deepStrictEqual(names('agent'), ['Enrique Esparza Martinez Jr']);
assert.deepStrictEqual(names('team'), []);
assert.deepStrictEqual(names('tc'), []);

const multi = { name: 'Enrique Esparza Martinez Jr', roles: ['agent', 'team_leader', 'tc', 'admin'], owner: '1' };
['agent', 'team', 'tc', 'admin'].forEach(function (section) {
  assert.strictEqual(R.listedUnder(multi, section), true, 'listed under ' + section);
});

const lilia = { name: 'Lilia Amador', role: 'agent', roles: ['agent'] };
assert.strictEqual(R.listedUnder(lilia, 'agent'), true);
assert.strictEqual(R.listedUnder(lilia, 'admin'), false);
assert.strictEqual(R.listedUnder(lilia, 'team'), false);
assert.strictEqual(R.listedUnder(lilia, 'tc'), false);
assert.strictEqual(R.packetRole('agent'), 'agent');

const again = R.planStart(Object.assign({}, owner, { roles: 'admin,agent' }), ['agent', 'team_leader'], false);
same(again.roles, ['admin', 'agent']);
assert.strictEqual(again.createUser, false);
assert.strictEqual(again.keptAdmin, true);
same(again.onboardRoles, ['agent', 'team_leader']);

const former = { id: 'U-OLD', role: 'agent', roles: 'agent,team_leader', active: '' };
const rehire = R.planStart(former, ['agent'], false);
same(rehire.roles, ['agent']);
assert.strictEqual(rehire.teamRole, '');
assert.strictEqual(rehire.createUser, false);
const rehireLead = R.planStart(former, ['team_leader'], false);
assert.strictEqual(rehireLead.teamRole, 'leader');
same(rehireLead.roles, ['agent']);
same(R.planStart({ id: 'U2', role: 'agent', roles: 'agent', active: '1' }, ['tc'], false).roles, ['agent', 'tc']);

const testPlan = R.planStart(owner, ['agent'], true);
assert.strictEqual(testPlan.test, true);
assert.strictEqual(testPlan.createUser, false);
assert.strictEqual(testPlan.linkUserId, '');

same(R.readUserRoles({ role: 'admin', roles: 'admin,agent', owner: '1' }), ['admin', 'agent']);
same(R.readUserRoles({ role: 'admin', owner: '1' }), ['admin']);
same(R.readUserRoles({ role: 'agent', roles: 'agent,tc' }), ['agent', 'tc']);
same(R.rosterSections({ role: 'admin' }), ['admin']);

const tc = fs.readFileSync(path.join(__dirname, 'transactions/onboarding-backend/Onboarding.gs'), 'utf8');
const start = tc.indexOf('/* ROLE_COMBINE_START */');
const end = tc.indexOf('/* ROLE_COMBINE_END */');
assert(start > 0 && end > start, 'role helpers are in the Transaction Center onboarding file');
const gas = new Function(tc.slice(start, end) + '\nreturn { obParseRoles_: obParseRoles_, obPlanStart_: obPlanStart_, obRosterSections_: obRosterSections_, obReadUserRoles_: obReadUserRoles_, obPacketRole_: obPacketRole_, obPrimaryLogin_: obPrimaryLogin_, obFileBlocksStart_: obFileBlocksStart_, obRolesAfterCancel_: obRolesAfterCancel_ };')();
assert.strictEqual(gas.obFileBlocksStart_('invited'), true);
assert.strictEqual(gas.obFileBlocksStart_('intake'), true);
assert.strictEqual(gas.obFileBlocksStart_('packet_sent'), true);
assert.strictEqual(gas.obFileBlocksStart_('active'), false);
assert.strictEqual(gas.obFileBlocksStart_('signed'), false);
assert.strictEqual(gas.obFileBlocksStart_('offboarding'), false);
assert.deepStrictEqual(gas.obRolesAfterCancel_('agent', ['agent', 'tc', 'admin'], ['agent']), ['agent', 'tc', 'admin']);
assert.deepStrictEqual(gas.obRolesAfterCancel_('', ['agent', 'tc'], ['agent']), ['tc']);
assert.deepStrictEqual(gas.obRolesAfterCancel_('agent', ['agent', 'team_leader', 'tc'], ['team_leader']), ['agent', 'tc']);
assert.deepStrictEqual(gas.obRolesAfterCancel_('tc', ['agent', 'tc', 'admin'], ['agent']), ['tc', 'admin']);
assert(!tc.includes('leaderId: members[0]'), 'removing Team Leader does not hand the team to someone else');
assert(!tc.includes('obSyncTeamLeader_'), 'team changes are not tied to every role write');
assert(tc.includes('Reassign their team in Teams before removing Team Leader.'), 'a live team stays with its leader');
assert(tc.includes('user: who'), 'team writes record the person who made the change');
assert(/if \(su && su\.active !== '1'\) \{ update_\('Users', su, \{ active: '1' \}\); su\.active = '1'; turnedOn = true; \}/.test(tc), 'a completed licensee onboarding turns the login back on before the team is created');
var confirmAt = tc.indexOf('ACTIONS.obConfirmDre'), ensureAt = tc.indexOf('obEnsureTeamLeader_(f.userId', confirmAt);
assert(confirmAt > 0 && ensureAt > confirmAt && tc.indexOf("active: '1'", confirmAt) < ensureAt, 'the login is active before Team Leader confirm creates a team');
assert(tc.includes('loginWasActive'), 'a rehire records whether the login was already active');
assert(tc.includes('obDisableRehire_'), 'a disabled login is disabled again when that onboarding ends');
assert(tc.includes('obFlagLedTeams_'), 'offboarding flags a team for reassignment');
assert(/function obFlagLedTeams_\(userId\) \{[\s\S]*?memberIds: members\.join\(','\)/.test(tc), 'a former leader is removed from the team member list');
assert(!tc.includes("u.active !== '1' && !obIsOwnerUser_(u) && (role === 'agent' || role === 'team_leader')) return false"), 'an inactive agent still counts as an agent for eBooks');
assert(tc.includes('obApplyOffboard_'), 'offboarding removes only the role that file is ending');
assert(!/else if \(u && linked\) \{ obRestoreLinkedUser_\(u, f\); obDisableRehire_\(u, f\);/.test(tc), 'staff offboard does not disable a login that still has another role');
assert(!tc.includes('leaderId: members[0]'), 'offboarding does not promote another member');
assert.deepStrictEqual(R.rosterSections({ roles: [], role: 'agent' }), []);
assert.strictEqual(R.primaryLogin(['admin', 'tc']), 'admin');
assert.strictEqual(R.primaryLogin(['team_leader', 'tc']), 'agent');
assert.strictEqual(R.primaryLogin(['agent', 'tc']), 'agent');
assert.strictEqual(R.primaryLogin(['tc']), 'tc');
assert.ok(R.readUserRoles({ role: 'admin', roles: 'admin,agent,tc', owner: '1' }).indexOf('tc') >= 0);
assert.strictEqual(gas.obPrimaryLogin_(['admin', 'team_leader', 'agent', 'tc']), 'admin');
assert.strictEqual(gas.obPrimaryLogin_(['agent', 'tc']), 'agent');
same(gas.obPlanStart_(owner, ['agent'], false), self);
same(gas.obPlanStart_(former, ['agent'], false).roles, ['agent']);
assert.strictEqual(gas.obPlanStart_(former, ['team_leader'], false).teamRole, 'leader');
same(gas.obPlanStart_(null, ['agent', 'tc'], false).roles, ['agent', 'tc']);
same(gas.obPlanStart_(null, ['agent', 'admin'], false).roles, ['admin', 'agent']);
same(gas.obRosterSections_({ roles: ['agent', 'team_leader'] }), ['agent', 'team']);
same(gas.obRosterSections_({ roles: ['admin'], owner: '1' }), ['admin']);
same(gas.obReadUserRoles_({ role: 'admin', roles: '', owner: '1' }), ['admin']);
assert.strictEqual(gas.obPacketRole_('agent'), 'agent');
assert(tc.includes("fail_('The owner account cannot change role.', 'FORBIDDEN')"), 'owner role guard stays');
assert(tc.includes('createUser: false'), 'linking an existing login does not create another');
assert(!/if \(!test\) \{\s*if \(findUser_\(email\)\) fail_\('A Transaction Center user already has that email\./.test(tc), 'an existing email is linked instead of rejected');

const es = fs.readFileSync(path.join(__dirname, 'esign/onboarding-backend/Onboarding.gs'), 'utf8');
assert(es.includes('if (f && f.accountRoles && f.accountRoles.length) return f.accountRoles.slice();'), 'user records list every current role');
assert(!es.includes('payload.isTest = true'), 'the owner email is not forced into a test onboarding');
assert(es.includes('directory'), 'user records can include an admin who was not onboarded');

const rec = fs.readFileSync(path.join(__dirname, 'esign/agent-records.js'), 'utf8');
assert(rec.includes('ENESMA_ROLES') && rec.includes('listedUnder'), 'user records filters by every role');

console.log('roles.test.js: all checks passed');

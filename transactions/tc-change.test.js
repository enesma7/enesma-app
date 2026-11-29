// TC change/remove: admins on any file (incl. Closed), agents only on open files; current TC always listed; removal confirms.
const fs = require('fs'), assert = require('assert');
const s = fs.readFileSync(__dirname + '/app.js', 'utf8');
const fn = s.slice(s.indexOf('function canTc()'), s.indexOf('function tcModal()'));
function run(user, txn) { const S = { tcApi: true, user, txn: { txn } }; const isAdmin = () => user.role === 'admin'; return new Function('S', 'isAdmin', fn + 'return canTc();')(S, isAdmin); }
assert.strictEqual(run({ role: 'admin' }, { status: 'Closed', canAssignTc: true }), true, 'admin on Closed');
assert.strictEqual(run({ role: 'admin' }, { status: 'Cancelled' }), true, 'admin on Cancelled');
assert.strictEqual(run({ role: 'agent' }, { status: 'Closed', canAssignTc: true, tcId: 'U1' }), true, 'agent may remove TC on Closed');
assert.strictEqual(run({ role: 'agent' }, { status: 'Closed', canAssignTc: true }), false, 'agent cannot add TC on Closed');
assert.strictEqual(run({ role: 'agent' }, { status: 'Cancelled', canAssignTc: false, tcId: 'U1' }), false, 'not the file agent');
assert.strictEqual(run({ role: 'agent' }, { status: 'Active', canAssignTc: true }), true, 'agent on open file');
assert.strictEqual(run({ role: 'agent' }, { status: 'Active', canAssignTc: false }), false, 'agent not owner');
assert.strictEqual(run({ role: 'admin' }, { status: 'Closed', readOnly: true }), false, 'read-only');
assert.ok(/canEdit\(\) \|\| canTc\(\)/.test(s), 'TC button not gated on canEdit');
const m = s.slice(s.indexOf('function tcModal()'), s.indexOf('function tcModal()') + 4000);
assert.ok(m.indexOf("u.id === t.tcId") > 0 && m.indexOf('account off') > 0, 'current (inactive) TC listed');
assert.ok(m.indexOf("confirmModal('Remove TC?'") > 0 && m.indexOf('id="tcRm"') > 0, 'remove confirm');
assert.ok(m.indexOf('if (tcRemoveOnly())') > 0 && /tcId: ''/.test(m), 'agent remove-only path');
console.log('tc-change tests passed');

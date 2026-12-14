// Day-5 DRE transfer reminder. Run: node transactions/onboarding-backend/dre-reminder.test.js
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const assert = require('assert');

const src = fs.readFileSync(path.join(__dirname, 'Onboarding.gs'), 'utf8');
new Function(src);

function fnSource(name) {
  const start = src.indexOf('function ' + name + '(');
  assert(start >= 0, 'missing ' + name);
  let i = src.indexOf('{', start);
  let depth = 0;
  for (; i < src.length; i++) {
    const c = src[i];
    if (c === '{') depth++;
    else if (c === '}') {
      depth--;
      if (depth === 0) return src.slice(start, i + 1);
    }
  }
  throw new Error('unclosed ' + name);
}

const names = ['obEsc_', 'obBrandBtn_', 'obBtnCaption_', 'obWelcomeCta_', 'obSectionHead_', 'obMailHtml_',
  'obDreLicenseInner_', 'obDreLicenseBlock_', 'obDreLicenseText_', 'obWelcomeHtml_', 'obWelcomeText_',
  'obDreRemindGreeting_', 'obDreTransferReminderHtml_', 'obDreTransferReminderText_',
  'obDreRemindHourOk_', 'obDreDaySpan_', 'obDreSlotSent_', 'obDreAgentReminderDecision_', 'obMailAllowed_'];
const disregardLine = src.split('\n').find(function (l) { return l.indexOf('var OB_DRE_REMIND_DISREGARD_') === 0; });
assert(disregardLine, 'disregard line');
const ctx = {
  OB: {
    ELICENSING_URL: 'https://secure.dre.ca.gov/elicensing/',
    BROKER: { corpDre: '02452262' },
    DRE_AGENT_REMIND_DAYS: [5],
    DRE_REMIND_SUBJECT: 'Reminder: Transfer your license to ENESMA Realty',
    HUB_URL: 'https://agent.enesmarealty.com/',
    HUB_TUTORIAL_URL: 'https://youtu.be/n71sxW34iRI',
    BOT_SETUP_DOC_URL: 'https://docs.google.com/document/d/19qnQwOY504PD5qZ7jR0-Z2Ie8FYBzVIZjpOIBkIX_Eo/edit',
    ESIGN_URL: 'https://app.enesmarealty.com/esign/',
    APPS_URL: 'https://apps.enesmarealty.com/',
    MANUAL_DOC_URL: 'https://docs.google.com/document/d/18Zclurji3sVfhAbXlJQUT5QswNleJrQ2CLRtzh9C67o/view'
  }
};
vm.createContext(ctx);
vm.runInContext(disregardLine + '\n' + names.map(fnSource).join('\n'), ctx);

assert.strictEqual(ctx.OB_DRE_REMIND_DISREGARD_, 'If you\'ve already transferred your license, please disregard this email.');
assert(/DRE_AGENT_REMIND_DAYS: \[5\]/.test(src), 'schedule is day 5 only');
assert(!/DRE_AGENT_REMIND_DAYS: \[3,\s*5\]/.test(src), 'day 3 is not on the schedule');
assert(/DRE_REMIND_SUBJECT: 'Reminder: Transfer your license to ENESMA Realty'/.test(src), 'subject');
assert(/name: 'ENESMA Realty'/.test(fnSource('obMail_')), 'sender display name');
assert(!/MailApp\.sendEmail/.test(fnSource('obSendDreTransferReminder_')), 'reminder goes through obMail_');
assert(/obDreRemindHourOk_\(obDreRemindHourNow_\(\)\)/.test(fnSource('obSendDreTransferReminder_')), 'send path keeps quiet hours');

const welcomeFn = fnSource('obSendWelcome_');
assert(/if \(ok\) \{ obEnsureDreRemindCol_\(\); update_\('AgentFile', f, \{ welcomeSentAt: obNow_\(\), dreTransferRemind: 'open' \}\); \}/.test(welcomeFn), 'welcome marks eligibility only when it sends');
assert(!/dreTransferRemind/.test(fnSource('obSendTcWelcome_')), 'staff TC welcome is not a DRE reminder');
const daily = fnSource('obDaily');
assert(/var agentPlan = obDreAgentReminderDecision_\(f, today, remindHour, welcomeDay\)/.test(daily), 'daily job decides');
assert(/if \(agentPlan\.send && obSendDreTransferReminder_\(f\)\) update_\('AgentFile', f, \{ dreTransferRemind: agentPlan\.next \}\)/.test(daily), 'mark only after a real send');
assert(/Utilities\.formatDate\(new Date\(f\.welcomeSentAt\), 'America\/Los_Angeles', 'yyyy-MM-dd'\)/.test(daily), 'day count is Pacific');
assert(/atHour\(7\)\.inTimezone\('America\/Los_Angeles'\)/.test(src), 'trigger stays 7 AM Pacific');
assert(!/obSendDreReminderTest/.test(daily), 'the daily job does not use the manual test send');
assert(/reason: 'not-test'/.test(fnSource('obSendDreReminderTest')), 'manual send refuses a real onboarding');
assert(/Only a test onboarding can send this reminder immediately/.test(src.slice(src.indexOf('ACTIONS.obSendDreReminder'), src.indexOf('function obSendDreReminderTest'))), 'admin action is test-only');

const WELCOME = '2026-12-14';
const DAY5 = '2026-12-19';
function file(over) {
  return Object.assign({ status: 'signed', dreTransferRemind: 'open', firstName: 'Ana', email: 'ana@example.com', isTest: '', dreConfirmedAt: '' }, over || {});
}
function decide(over, today, hour) {
  return ctx.obDreAgentReminderDecision_(file(over), today || DAY5, hour == null ? 7 : hour, WELCOME);
}

assert.strictEqual(decide(null, '2026-12-14').reason, 'not-due', 'day 0');
assert.strictEqual(decide(null, '2026-12-16').reason, 'not-due', 'day 2');
function plain(v) { return JSON.parse(JSON.stringify(v)); }
assert.deepStrictEqual(plain(decide(null, '2026-12-17')), { send: false, reason: 'not-due', span: 3 }, 'no day 3');
assert.strictEqual(decide(null, '2026-12-18').reason, 'not-due', 'day 4');
const due = decide();
assert.deepStrictEqual(plain(due), { send: true, slot: '5', next: 'open 5', span: 5 }, 'day 5 sends once');
assert.strictEqual(decide({ dreTransferRemind: due.next }).reason, 'duplicate', 'no second send on day 5');
assert.strictEqual(decide({ dreTransferRemind: 'open 5' }, '2026-12-20').reason, 'not-due', 'day 6 does not send another');
assert.strictEqual(decide(null, '2026-12-20').reason, 'not-due', 'a missed day 5 is not sent late');
assert.strictEqual(decide(null, DAY5, 6).reason, 'quiet', 'before 7 AM');
assert.strictEqual(decide(null, DAY5, 19).reason, 'quiet', '7 PM and after');
assert.strictEqual(decide(null, DAY5, 0).reason, 'quiet', 'overnight');
assert.strictEqual(decide(null, DAY5, 18).send, true, '6 PM still sends');
assert.strictEqual(decide(null, DAY5, 7).send, true, '7 AM sends');
assert.strictEqual(decide({ status: 'active' }).reason, 'affiliated');
assert.strictEqual(decide({ dreConfirmedAt: '2026-12-18' }).reason, 'affiliated');
assert.strictEqual(decide({ status: 'offboarding' }).reason, 'closed');
assert.strictEqual(decide({ status: 'terminated' }).reason, 'closed');
assert.strictEqual(decide({ status: 'canceled' }).reason, 'closed');
assert.strictEqual(decide({ status: 'cancelled' }).reason, 'closed');
assert.strictEqual(decide({ status: 'invited' }).reason, 'status');
assert.strictEqual(decide({ dreTransferRemind: '', email: 'realtorlilia1@example.com', firstName: 'Lilia', lastName: 'Amador' }).reason, 'ineligible', 'pre-existing welcome, including an agent who already transferred');
assert.strictEqual(decide({ dreTransferRemind: '' }).reason, 'ineligible');
assert.strictEqual(decide({ isTest: '1', email: 'enrique@enesmabroker.com' }).send, true, 'a test file is still due on day 5');

ctx.OB.DRE_AGENT_REMIND_DAYS = [3, 5];
assert.strictEqual(decide(null, '2026-12-17').send, false, 'adding day 3 to the list does not send');
assert.strictEqual(decide().send, false, 'a two-day list sends nothing');
ctx.OB.DRE_AGENT_REMIND_DAYS = [3];
assert.strictEqual(decide(null, '2026-12-17').send, false, 'day 3 alone does not send');
ctx.OB.DRE_AGENT_REMIND_DAYS = [5];

const owner = 'enrique@enesmabroker.com';
assert.strictEqual(ctx.obMailAllowed_({ isTest: '1', email: 'someone@example.com' }, 'someone@example.com', owner, ''), false, 'test mode does not mail the agent address');
assert.strictEqual(ctx.obMailAllowed_({ isTest: '1', email: owner }, owner, owner, ''), true, 'test mode mails the owner');
assert.strictEqual(ctx.obMailAllowed_({ isTest: '', email: 'ana@example.com' }, 'ana@example.com', owner, ''), true, 'a real day-5 reminder can reach that agent');
assert.strictEqual(ctx.obMailAllowed_({ isTest: '' }, '', owner, ''), false);
assert.strictEqual(ctx.obMailAllowed_({ isTest: '1', email: owner }, owner, owner, 'other@example.com'), false, 'allowlist still applies');

const agent = { firstName: 'Ana', email: 'ana@example.com' };
const text = ctx.obDreTransferReminderText_(agent);
assert.strictEqual(text, [
  'Hi Ana, this is a friendly reminder to transfer your license in the DRE via eLicensing.',
  '',
  'If you\'ve already transferred your license, please disregard this email.',
  '',
  'Instructions',
  'Update your responsible broker to ENESMA in DRE eLicensing:',
  'https://secure.dre.ca.gov/elicensing/',
  '1. Sign in to eLicensing.',
  '2. Choose Change Responsible Broker.',
  '3. Choose Yes to change your broker.',
  '4. Enter license number 02452262 and choose Display Broker Information. Select the ENESMA corporation license.',
  '5. Choose Save Broker Information.',
  'Once you submit, your responsible broker will certify your transfer request.',
  '',
  'ENESMA Realty · DRE# 02452262'
].join('\n'));

const html = ctx.obDreTransferReminderHtml_(agent);
const instructions = ctx.obDreLicenseBlock_('Instructions');
const steps = ctx.obDreLicenseInner_();
assert(html.includes(instructions), 'styled Instructions block');
assert(html.includes(steps), 'same steps as the welcome email');
assert(ctx.obWelcomeHtml_(agent).includes(ctx.obDreLicenseBlock_('Update your DRE license')), 'welcome still uses the shared steps');
assert(ctx.obWelcomeHtml_(agent).includes(steps));
assert(!html.includes('>Update your DRE license<'), 'reminder heading is Instructions');
assert(html.includes('>Instructions</p>'));
assert(html.includes('Open DRE eLicensing'));
assert(html.includes('linear-gradient(90deg, #EF0207, #9A0007)'), 'red eLicensing button');
assert(html.includes('02452262'));
assert(html.includes('Once you submit, your responsible broker will certify your transfer request.'));
assert(html.includes('ENESMA Realty · DRE# 02452262'));
assert(!html.includes('<h2'), 'no extra heading');
assert.strictEqual((html.match(/Hi Ana, this is a friendly reminder/g) || []).length, 1);
assert.strictEqual((html.match(/If you've already transferred your license, please disregard this email\./g) || []).length, 1);
assert(!/5-day|day 3|broker will confirm/i.test(html));
const escaped = ctx.obDreTransferReminderHtml_({ firstName: "O'Brien", email: 'o@example.com' });
assert(escaped.includes('Hi O&#39;Brien, this is a friendly reminder'));
assert(!escaped.includes("Hi O'Brien"));

const welcomeText = ctx.obWelcomeText_(agent);
assert(welcomeText.includes('Update your DRE license'));
assert(welcomeText.includes('Enter license number 02452262'));
assert(!welcomeText.startsWith('Instructions'));

console.log('dre-reminder.test.js: all checks passed');

// Sequential Broker links (CDA and any later envelope), parallel packets, and TC-sent envelopes.
// Run: node esign/onboarding-backend/sign-link.test.js
const fs = require('fs'), path = require('path'), assert = require('assert');
const es = fs.readFileSync(path.join(__dirname, 'Onboarding.gs'), 'utf8');
new Function(es);

const openable = new Function('ES', es.slice(es.indexOf('function obSignIsOpenable_'), es.indexOf('function obSignAttachIds_')) + '\nreturn obSignIsOpenable_;')({ OB_BROKER_ROLE: 'Broker' });
const tokensInMail = new Function(es.slice(es.indexOf('function obSignTokensInMail_'), es.indexOf('function obSignNoteToken_')) + '\nreturn obSignTokensInMail_;')();

function row(status, role, ord, cur, mode, extra) {
  extra = extra || {};
  return {
    data: {
      completed: !!extra.completed,
      pdf: extra.noPdf ? '' : 'PDF',
      disclosure: extra.noDisc ? null : { text: 'disclosure' },
      signer: { status: status }
    },
    pre: { r: { roleLabel: role, ord: ord }, e: { orderMode: mode, currentOrder: cur } }
  };
}
function opens(status, role, ord, cur, mode, extra) {
  const x = row(status, role, ord, cur, mode, extra);
  return openable(x.data, x.pre);
}

// CDA: agent signs first, then the Broker. The broker link is stored only once it is their turn.
assert.strictEqual(opens('waiting', 'Broker', 2, 1, 'sequential'), false, 'sequential Broker waiting is not stored');
assert.strictEqual(opens('sent', 'Broker', 2, 1, 'sequential'), false, 'sequential Broker ahead of current order is not stored');
assert.strictEqual(opens('created', 'Broker', 2, 1, 'sequential'), false, 'sequential Broker created before their turn is not stored');
assert.strictEqual(opens('sent', 'Broker', 2, 2, 'sequential'), true, 'sequential Broker is stored when the envelope reaches their order');
assert.strictEqual(opens('viewed', 'Broker', 2, 2, 'sequential'), true, 'sequential Broker who already opened is stored');
assert.strictEqual(opens('sent', 'Broker', 2, 2, 'sequential', { noPdf: true }), false, 'sequential Broker still needs the packet');
assert.strictEqual(opens('declined', 'Broker', 2, 2, 'sequential'), false, 'declined Broker is not stored');
assert.strictEqual(opens('signed', 'Broker', 2, 2, 'sequential', { noPdf: true }), true, 'a signed Broker link stays stored');
assert.strictEqual(opens('sent', 'Agent', 1, 1, 'sequential'), true, 'the agent link is unchanged');
assert.strictEqual(opens('created', 'Agent', 1, 1, 'sequential'), true, 'a just-minted agent link is openable');

// Parallel onboarding packets: the broker can sign at any time, same as 1.7.15.
assert.strictEqual(opens('sent', 'Broker', 1, 1, 'parallel'), true, 'parallel Broker is stored');
assert.strictEqual(opens('created', 'Broker', 1, 1, 'parallel'), true, 'parallel Broker created is stored');
assert.strictEqual(opens('waiting', 'Broker', 1, 1, 'parallel'), false, 'a waiting signer is still not stored');
assert.strictEqual(opens('sent', 'Associate-Licensee', 1, 1, 'parallel'), true, 'parallel agent is stored');

// TC-sent envelopes use the same rule. Nothing here is an onboarding packet.
assert(!/function obSignIsOpenable_[\s\S]*?function obSignAttachIds_/.test(es) || !/OB_ENV_|obFileId|obIsPacket_/.test(es.slice(es.indexOf('function obSignIsOpenable_'), es.indexOf('function obSignAttachIds_'))), 'openable does not special-case onboarding');
assert(/else obSignStorePublishCaptured_\(captured, out && out\.envelope && out\.envelope\.id\)/.test(es), 'createEnvelope stores a TC-sent envelope (no onboarding file id)');

// A signing email is stored before it is sent. A miss is logged and the message is not sent.
assert.deepStrictEqual(tokensInMail('Review\nhttps://app.enesmarealty.com/esign/#/sign/ca0d90f9170d7eb9b22104fa\n'), ['ca0d90f9170d7eb9b22104fa']);
assert.deepStrictEqual(tokensInMail('no link'), []);
const gate = es.slice(es.indexOf('function obSignGateMail_'), es.indexOf('function obSignerTurnNow_'));
assert(gate.includes('obSignPublishForMail_') && gate.includes("audit_('ob_sign_mail_blocked'") && gate.includes('return { send: false }'), 'a refused publish blocks the email and is logged');
assert(/for \(i = 0; i < 3 && !ok; i\+\+\)/.test(es.slice(es.indexOf('function obSignPublishForMail_'), es.indexOf('function obSignGateMail_'))), 'publish is retried');
assert(/sendMail_ = function \(to, subject, html, envelopeId\) \{\s*var gate = obSignGateMail_\(html, envelopeId\);\s*if \(!gate\.send\) return false;/.test(es), 'sendMail_ stores the link before the send');
assert(/gmailSend_ = function \(userId, fromName, fromEmail, to, subject, html, attachments, replyTo\) \{\s*var gate = obSignGateMail_\(html, ''\);\s*if \(!gate\.send\) return false;/.test(es), 'gmailSend_ stores the link before the send');
assert(!/obIsPacket_\(/.test(es.slice(es.indexOf('sendMail_ = function (to, subject, html, envelopeId)'), es.indexOf('var baseCompletion = sendCompletion_'))), 'the mail gate is not limited to onboarding packets');

// Scheduled republish. No email.
const heal = es.slice(es.indexOf('function obSignHealSweep_'), es.indexOf('function obSignHealRun'));
assert(heal.includes('OBSIGNRAW_') && heal.includes('obSignerTurnNow_') && heal.includes('obSignStorePublishOne_'), 'sweep republishes a remembered current signer');
assert(!/sendInvite_|sendMail_|MailApp|GmailApp/.test(heal), 'the sweep sends no mail');
assert(es.includes('obSignHealSweep_()'), 'the 15-minute safety run calls the sweep');
assert(/ES\.VERSION = '1\.7\.31'/.test(es), 'version');

console.log('sign-link.test.js: all checks passed');

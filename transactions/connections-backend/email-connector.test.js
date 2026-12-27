/* Email Connector HMAC + mailbox send path. Run: node transactions/connections-backend/email-connector.test.js */
'use strict';
const fs = require('fs'), path = require('path'), assert = require('assert');
const tc = fs.readFileSync(path.join(__dirname, 'EmailConnector.gs'), 'utf8');
const es = fs.readFileSync(path.join(__dirname, '../../esign/connections-backend/EmailConnect.gs'), 'utf8');
const msg = fs.readFileSync(path.join(__dirname, '../messaging-backend/Messaging.gs'), 'utf8');
new Function(tc); new Function(es);
assert.ok(tc.includes("PUBLIC_ACTIONS.connEmailHook = true"));
assert.ok(tc.includes("op === 'status'") && tc.includes("op === 'send'"));
assert.ok(tc.includes('CDA_HOOK_SECRET'));
assert.ok(tc.includes('hotmail') && tc.includes('msn'));
assert.ok(es.includes("gmailStatus_ = function"));
assert.ok(es.includes("source: 'mailbox'"));
assert.ok(es.includes('if (rec && rec.rt && !rec.error) return base.apply(this, arguments);'), 'Google OAuth send stays first');
assert.ok(msg.includes("hotmail: { label: 'Hotmail'") && msg.includes("msn: { label: 'MSN'"));
assert.ok(msg.includes('mail.attachments'));
console.log('email-connector.test.js: all checks passed');

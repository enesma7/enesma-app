import assert from 'assert';
import { canon, smtpPlan, smtpData, allowedPort } from './protocol.mjs';

const plan = smtpPlan({ host: 'smtp.gmail.com', port: 465, secure: 'tls', username: 'a@b.co', password: 'pw' });
assert.strictEqual(plan.port, 465);
assert.strictEqual(plan.secure, 'tls');
assert.strictEqual(Buffer.from(plan.auth, 'base64').toString('utf8'), '\u0000a@b.co\u0000pw');
assert.strictEqual(allowedPort(25), false);
assert.strictEqual(allowedPort(2525), false);
assert.strictEqual(allowedPort(465), true);
assert.strictEqual(allowedPort(587), true);
assert.strictEqual(canon({ ts: '1', host: 'smtp.gmail.com', port: 465, secure: 'tls', username: 'a@b.co', from: 'a@b.co', fromName: 'Ada', to: 'c@d.co', subject: 'Hi', text: 'Hello', password: 'pw' }),
  ['1', 'smtp.gmail.com', '465', 'tls', 'a@b.co', 'a@b.co', 'Ada', 'c@d.co', 'Hi', 'Hello', 'pw'].join('\n'));
const data = smtpData({ from: 'a@b.co', fromName: 'Ada', to: 'c@d.co', subject: 'Hi', text: 'Hello\n.dot' });
assert.ok(data.indexOf('Subject: =?UTF-8?B?') === 0 || data.indexOf('Subject: =?UTF-8?B?') > 0);
assert.ok(data.indexOf('\r\n..dot') >= 0);
assert.strictEqual((data.match(/^To: /gm) || []).length, 1);
assert.ok(!/^Cc: /m.test(data) && !/^Bcc: /m.test(data));
assert.ok(data.trim().endsWith('.'));
assert.strictEqual(canon({ ts: '1', text: 'a', html: '<b>a</b>' }).split('\n').pop(), '<b>a</b>');
const mixed = smtpData({ from: 'a@b.co', to: 'c@d.co', subject: 'Hi', text: 'Hello', html: '<p>Hello</p>' });
assert.ok(mixed.indexOf('multipart/alternative') > 0 && mixed.indexOf('text/html') > 0);
assert.ok(mixed.indexOf(Buffer.from('<p>Hello</p>').toString('base64')) > 0);
assert.ok(mixed.split('\r\n').every(function (l) { return l.length <= 998; }));
assert.ok(mixed.trim().endsWith('.'));
const attached = smtpData({ from: 'a@b.co', to: 'c@d.co', subject: 'Hi', text: 'Hello', html: '<p>Hello</p>', attachments: [{ name: 'packet.pdf', mime: 'application/pdf', base64: Buffer.from('%PDF').toString('base64') }] });
assert.ok(attached.indexOf('multipart/mixed') > 0 && attached.indexOf('packet.pdf') > 0);
assert.ok(canon({ ts: '1', text: 'a', html: '<b>a</b>', attachments: [{ name: 'a.pdf', base64: 'QQ==' }] }).indexOf('a.pdf') > 0);
console.log('relay protocol ok');

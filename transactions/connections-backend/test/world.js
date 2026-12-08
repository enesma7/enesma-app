/* Two Apps Script projects (Transaction Center + E-Sign) in Node, the real .gs sources, for the Connections tests.
 * Source locations come from env vars (Code.gs etc. live in the Apps Script project, not in this repo); the defaults are the box paths. */
'use strict';
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const { makeEnv, makeDrive } = require('./gas-mock');
const REPO = path.join(__dirname, '..', '..', '..');
const TCB = process.env.TC_BACKEND_DIR || '/workspace/tc-191-footer/backup-live-1.9.0/';
const OB = process.env.ONBOARDING_GS || '/workspace/welcome-email-pr/transactions/onboarding-backend/Onboarding.gs';
const ES = process.env.ESIGN_BACKEND_DIR || '/workspace/esign-132-dre/';
const ESOB = process.env.ESIGN_ONBOARDING_GS || '/workspace/onboarding-build/esign-gs/Onboarding.gs';
const ROSTER = process.env.ROSTER_GS || '/workspace/roster/RosterPublic.v2.gs';
const need = [TCB + 'Code.gs', OB, ES + 'Code.gs', ESOB, ROSTER];
function available() { return need.every(f => fs.existsSync(f)); }
/* The messaging routing patch (messaging-backend/Code-patch.diff) applied to the Code.gs text, so msg* actions are reachable like in production. */
function patchedCode() {
  let src = fs.readFileSync(TCB + 'Code.gs', 'utf8');
  if (/isMsg/.test(src)) return TCB + 'Code.gs';
  const rep = (a, b) => { if (src.indexOf(a) < 0) throw new Error('Code.gs patch anchor missing: ' + a.slice(0, 40)); src = src.replace(a, b); };
  rep("resendLoginOtp: true };\nvar READ_ACTIONS", "resendLoginOtp: true, msgUnsubscribe: true };\nvar READ_ACTIONS");
  rep("  var fn = isCda ?", "  var isMsg = typeof MSG_ACTIONS !== 'undefined' && own.call(MSG_ACTIONS, action);\n  var fn = isMsg ? MSG_ACTIONS[action] : isCda ?");
  rep("    if (isMeb) mebGate_(ctx, action);", "    if (isMeb) mebGate_(ctx, action);\n    if (isMsg && action !== 'msgSetPhases') crmGate_(ctx, action);");
  rep("if (READ_ACTIONS[action] || (isCrm && CRM_READ_ACTIONS[action]))", "if (READ_ACTIONS[action] || (isCrm && CRM_READ_ACTIONS[action]) || (isMsg && typeof MSG_READ_ACTIONS !== 'undefined' && MSG_READ_ACTIONS[action]))");
  const out = path.join(require('os').tmpdir(), 'connections-test-Code.gs'); fs.writeFileSync(out, src); return out;
}
const here = f => path.join(__dirname, '..', f);
function build(opt) {
  opt = opt || {};
  const D = makeDrive(), sheets = {};
  D.folders.ROOT = { name: 'My Drive', parent: null };
  D.folders['1ikbfcExnX987yfLV8_LZkmCCejb8O5Wb'] = { name: 'Transaction Center', parent: 'ROOT' };
  D.folders['1H2E4FC8E8mGYnyxLFJkGXCHKpcw6eFNA'] = { name: 'ENESMA E-Sign', parent: 'ROOT' };
  D.folders['1s1hL7C4Ajr3UwSdGL4fDdf5JD5hmYjUO'] = { name: 'Agent Roster & Profiles', parent: 'ROOT' };
  D.files['19qnQwOY504PD5qZ7jR0-Z2Ie8FYBzVIZjpOIBkIX_Eo'] = { name: 'ENESMA Agent Bot Setup Script', bytes: [], mime: 'application/vnd.google-apps.document', parent: 'ROOT' };
  const W = { D, fetches: [], twilio: { sent: [], accounts: { AC11111111111111111111111111111111: { token: 'demo_auth_token_ana_000000000000', numbers: ['+19095550100', '+19095550101'] }, AC22222222222222222222222222222222: { token: 'demo_auth_token_ben_000000000000', numbers: ['+19095550199'] } } }, webhook: { status: 200 }, google: { scope: 'openid email https://www.googleapis.com/auth/gmail.send https://www.googleapis.com/auth/calendar.events', email: 'enrique@enesmabroker.com', revoked: [], codes: {} } };
  const tcFiles = [patchedCode(), TCB + 'Cda.gs', TCB + 'Checklists.gs', TCB + 'Crm.gs', TCB + 'EBooks.gs', path.join(REPO, 'transactions/messaging-backend/Messaging.gs'), TCB + 'MyBooks.gs', ROSTER, OB,
    here('Connections.gs'), here('GrokBotConnector.gs'), here('CalendarSync.gs'), TCB + 'Perf.gs'];
  W.tc = makeEnv({ name: 'TC', drive: D, sheets, files: tcFiles, fetch: (url, o) => {
    W.fetches.push({ url, o });
    if (/^https:\/\/api\.twilio\.com\/2010-04-01\/Accounts\//.test(url)) {
      const sid = (/Accounts\/([^/.]+)/.exec(url) || [])[1], auth = ((o.headers || {}).Authorization || '').replace(/^Basic /, ''), cred = Buffer.from(auth, 'base64').toString(), acct = W.twilio.accounts[sid];
      const res = (code, body) => ({ getResponseCode: () => code, getContentText: () => JSON.stringify(body) });
      if (!acct || cred !== sid + ':' + acct.token) return res(401, { message: 'Authenticate' });
      if (/Messages\.json$/.test(url)) { W.twilio.sent.push({ sid, from: o.payload.From, to: o.payload.To, body: o.payload.Body }); return res(201, { sid: 'SMdemo' + W.twilio.sent.length, status: 'queued' }); }
      if (/IncomingPhoneNumbers\.json/.test(url)) return res(200, { incoming_phone_numbers: acct.numbers.map(n => ({ phone_number: n, friendly_name: n, capabilities: { sms: true } })) });
      return res(200, { status: acct.status || 'active' });
    }
    if (/^https:\/\/hooks\.example\.test\//.test(url)) return { getResponseCode: () => W.webhook.status, getContentText: () => 'ok' };
    return { getResponseCode: () => 404, getContentText: () => '{}' };
  } });
  W.tc.state.props.ARCHIVE_ROOT_ID = '1ikbfcExnX987yfLV8_LZkmCCejb8O5Wb';
  require('vm').runInContext("(function(){var p=ACTIONS.ping;ACTIONS.ping=function(){var r=p();r.features=r.features.concat(messagingFeatures_());return r;};})()", W.tc.ctx);   // production Code.gs does this through Code-patch.diff
  W.tc.ctx.setup();
  const secret = crypto.randomBytes(24).toString('hex');
  W.tc.state.props.CDA_HOOK_SECRET = secret; W.secret = secret;
  const esFiles = [ES + 'Code.gs', ES + 'Seal.gs', ES + 'Forge.gs', ESOB, path.join(REPO, 'esign/connections-backend/GoogleConnect.gs')];
  W.es = makeEnv({ name: 'ES', drive: D, sheets, files: esFiles, fetch: (url, o) => {
    if (/tc\.example/.test(url)) { const res = W.tc.post(JSON.parse(o.payload)); return { getContentText: () => JSON.stringify(res), getResponseCode: () => 200 }; }
    if (/oauth2\.googleapis\.com\/token/.test(url)) {
      const p = o.payload || {}; W.google.lastTokenRequest = p;
      if (p.grant_type === 'authorization_code') return { getResponseCode: () => 200, getContentText: () => JSON.stringify({ access_token: 'at-' + p.code, refresh_token: 'rt-' + p.code, expires_in: 3600, scope: W.google.scope }) };
      return { getResponseCode: () => 200, getContentText: () => JSON.stringify({ access_token: 'at-refresh', expires_in: 3600 }) };
    }
    if (/oauth2\.googleapis\.com\/revoke/.test(url)) { W.google.revoked.push(o.payload.token); return { getResponseCode: () => 200, getContentText: () => '{}' }; }
    if (/openidconnect\.googleapis\.com/.test(url)) return { getResponseCode: () => 200, getContentText: () => JSON.stringify({ email: W.google.email }) };
    return { getResponseCode: () => 404, getContentText: () => '{}' };
  } });
  W.es.state.props.ROOT_FOLDER_ID = '1H2E4FC8E8mGYnyxLFJkGXCHKpcw6eFNA';
  W.es.ctx.setup();
  Object.assign(W.es.state.props, { TC_API_URL: 'https://tc.example/exec', CDA_HOOK_SECRET: secret, GMAIL_REQUIRED: '0', TEST_MODE: '1', TEST_ALLOWLIST: 'enrique@enesmabroker.com', GOOGLE_CLIENT_ID: 'demo-client-id', GOOGLE_CLIENT_SECRET: 'demo-client-secret' });
  const T = W.tc.ctx; T.CTX = { body: {}, user: null, cache: {} };
  W.owner = T.findUser_('enrique@enesmabroker.com');
  T.update_('Users', W.owner, { passHash: T.hashPassword_('Owner-Password-123!'), mustChange: '' });
  const mk = (email, first, last, roles) => { const u = T.createUserRecord_({ email, firstName: first, lastName: last, phone: '909-555-0100', roles, noPassword: true }).user; T.CTX = { body: {}, user: null, cache: {} }; T.update_('Users', T.get_('Users', u.id), { passHash: T.hashPassword_('Demo-Password-123!'), mustChange: '' }); return T.get_('Users', u.id); };
  W.mk = mk;
  W.mk = mk;
  W.ana = mk('ana.demo@example.com', 'Ana', 'Demo', ['agent']);
  W.ben = mk('ben.demo@example.com', 'Ben', 'Sample', ['agent']);
  W.tc1 = mk('tina.demo@example.com', 'Tina', 'Coordinator', ['tc']);
  /* The in-memory sheet turns a hash that looks like a number (e.g. 12e5…) into a number, which real Sheets text cells do not; retry those rare tokens. */
  W.session = u => { for (let i = 0; i < 20; i++) { T.CTX = { body: {}, user: null, cache: {} }; const t = T.newSession_(T.get_('Users', u.id)); T.CTX = { body: {}, user: null, cache: {} }; const h = T.tokenHash_(t); if (T.all_('Sessions').some(s => s.tokenHash === h)) return t; } throw new Error('no usable session'); };
  W.call = (u, action, body) => W.tc.post(Object.assign({ action, token: W.session(u) }, body || {}));
  W.ok = (u, action, body) => { const r = W.call(u, action, body); if (!r.ok) throw Object.assign(new Error(action + ': ' + r.error), { r }); return r.data; };
  W.hub = (key, tool, args) => W.tc.post({ action: 'hubApi', key, tool, args });
  W.esLogin = u => { const r = W.es.post({ action: 'loginWithToken', tcToken: W.session(u) }); if (!r.ok) throw new Error('es login ' + r.error); return r.data.token; };
  W.esCall = (tok, action, body) => W.es.post(Object.assign({ action, token: tok }, body || {}));
  return W;
}
module.exports = { build, available, need };

/* Connections (phase 1 + 2) against the real Transaction Center + E-Sign sources in an in-memory Apps Script. Demo data only.
 * Run: node transactions/connections-backend/connections.test.js   (skips with exit 0 when the Apps Script sources are not on this machine). */
'use strict';
const assert = require('assert'), crypto = require('crypto');
const { build, available, need } = require('./test/world');
if (!available()) { console.log('SKIP connections tests: missing sources:', need.filter(f => !require('fs').existsSync(f)).join(', ')); process.exit(0); }
const ok = (...a) => console.log(' ✓', ...a);
const W = build(), T = W.tc.ctx;
const props = W.tc.state.props;
const dumpConn = () => JSON.stringify(Object.keys(W.tc.state.sheets).map(k => W.tc.state.sheets[k].tabs.AgentConn && W.tc.state.sheets[k].tabs.AgentConn.rows));
const hmacHex = (secret, text) => crypto.createHmac('sha256', secret).update(text).digest('hex');
function seed() {
  T.CTX = { body: {}, user: null, cache: {} };
  const lead = (owner, first, last) => T.insert_('CRM_Clients', { id: T.newId_('K'), ownerId: owner.id, firstName: first, lastName: last, phone: '909-555-0111', email: first.toLowerCase() + '@example.test', type: 'buyer', source: 'Website', status: 'New Lead', tags: 'demo', createdAt: new Date().toISOString(), createdBy: owner.id });
  W.anaLead = lead(W.ana, 'Mia', 'Buyer'); W.benLead = lead(W.ben, 'Noah', 'Seller');
  const txn = (owner, addr) => T.insert_('Transactions', { id: T.newId_('T'), type: 'purchase', side: 'buyer', status: 'Active', agentId: owner.id, address: addr, city: 'Ontario', zip: '91761', intake: { purchasePrice: '500000', closeDate: new Date(Date.now() + 5 * 864e5).toISOString().slice(0, 10), notes: 'PRIVATE NOTE' }, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() });
  W.anaTxn = txn(W.ana, '1 Demo St'); W.benTxn = txn(W.ben, '2 Sample Ave');
}
seed();

/* ---------- ping / list ---------- */
const ping = W.tc.post({ action: 'ping' }).data; assert(ping.features.includes('connections') && ping.features.includes('grokbot_connector')); ok('ping lists connections + grokbot_connector');
let boot = W.ok(W.ana, 'connList');
assert.strictEqual(boot.twilio.status, 'none'); assert.strictEqual(boot.mailbox.connected, false); assert.strictEqual(boot.calendarFeed.connected, false); assert.strictEqual(boot.grok.setUp, false);
assert(/docs\.google\.com\/document/.test(boot.setupScriptUrl)); ok('connList: every row starts Not connected; setup script link is the onboarding link');
assert.strictEqual(boot.isAdmin, false); assert.strictEqual(W.ok(W.owner, 'connList').isAdmin, true);
assert.strictEqual(W.call(W.ana, 'connAdminList').code, 'FORBIDDEN'); assert.strictEqual(W.call(W.ana, 'connTwilioAssign', { userId: W.ana.id, number: '9095550100' }).code, 'FORBIDDEN'); ok('admin-only actions refuse agents');

/* ---------- Twilio: brokerage account, a number per agent ---------- */
props.MSG_PHASE_TWILIO = '1'; props.MSG_PHASE_EMAIL = '1'; props.MSG_ENC_KEY = props.MSG_ENC_KEY || '';
const TWTOKEN = 'DEMO_TWILIO_AUTH_TOKEN_0123456789';
let r = W.ok(W.ana, 'connTwilioRequest', { areaCode: '909' }); assert.strictEqual(r.twilio.status, 'requested');
const reqMail = W.tc.state.mails.filter(m => /requested a phone number/.test(m.subject)).pop(); assert(reqMail && /ana\.demo/.test(reqMail.body) && reqMail.to === 'enrique@enesmabroker.com'); ok('Request a number → status requested, broker emailed');
assert.strictEqual(W.call(W.ana, 'msgSaveConnector', { channel: 'twilio', enabled: true, sender: '9095550101', secret: 'x', config: { accountSid: 'AC1' } }).code, 'FORBIDDEN'); ok('agents can no longer enter their own Twilio account in the CRM');
let as = W.ok(W.owner, 'connTwilioAssign', { userId: W.ana.id, number: '(909) 555-0100' });
assert.strictEqual(as.twilio.number, '+19095550100'); assert.strictEqual(as.applied, false); assert(/Script Properties/.test(as.note)); ok('assign without brokerage keys: number saved, clear note, messaging not switched on');
Object.assign(props, { TWILIO_ACCOUNT_SID: 'ACdemo000000000000000000000000000', TWILIO_AUTH_TOKEN: TWTOKEN });
as = W.ok(W.owner, 'connTwilioAssign', { userId: W.ana.id, number: '9095550100' }); assert.strictEqual(as.applied, true);
T.CTX = { body: {}, user: null, cache: {} }; const conn = T.msgConn_(W.ana.id, 'twilio');
assert(conn && String(conn.sender).replace(/^'/, '') === '+19095550100' && conn.enabled === '1' && conn.config.brokerage === true && conn.config.accountSid === props.TWILIO_ACCOUNT_SID);
assert(conn.secret && conn.secret.indexOf(TWTOKEN) < 0 && T.msgOpen_(conn.secret) === TWTOKEN); ok('assigned number writes the agent\'s CRM messaging connector; token stored sealed, not plain');
const everything = JSON.stringify([W.ok(W.ana, 'connList'), W.ok(W.owner, 'connList'), W.ok(W.owner, 'connAdminList'), W.ok(W.ana, 'msgBoot', {})]);
assert(everything.indexOf(TWTOKEN) < 0 && !/"secret"/.test(everything)); ok('no Twilio secret in any response sent to a browser');
assert.strictEqual(W.call(W.ben, 'connTwilioAssign', { userId: W.ben.id, number: '9095550100' }).code, 'FORBIDDEN');
assert.strictEqual(W.call(W.owner, 'connTwilioAssign', { userId: W.ben.id, number: '9095550100' }).code, 'CONFLICT'); assert.strictEqual(W.call(W.owner, 'connTwilioAssign', { userId: W.ben.id, number: '123' }).ok, false); ok('duplicate or invalid numbers refused');
assert.strictEqual(W.ok(W.ana, 'connList').twilio.connected, true);
assert(W.call(W.ana, 'connTwilioRequest', {}).error.indexOf('already have') >= 0);

/* ---------- CRM mailbox + calendar feed driven from the Hub ---------- */
let mb = W.ok(W.ana, 'connMailboxSave', { sender: 'ana@brokerage.example', secret: 'abcd efgh ijkl mnop', provider: 'gmail', fromName: 'Ana Demo' });
assert.strictEqual(mb.mailbox.connected, true); assert.strictEqual(mb.mailbox.account, 'ana@brokerage.example'); assert(JSON.stringify(mb).indexOf('abcd efgh') < 0); ok('mailbox saved through the existing connector; app password never echoed');
assert.strictEqual(W.call(W.ben, 'connMailboxSave', { sender: 'enesma7@gmail.com', secret: 'x', provider: 'gmail' }).ok, false); ok('enesma7@gmail.com is still refused for a business mailbox');
assert.strictEqual(W.ok(W.ana, 'connMailboxDisconnect').mailbox.connected, false); ok('mailbox disconnect');
const feed = W.ok(W.ana, 'connFeedSet', { on: true }); assert(feed.calendarFeed.connected && feed.token.length > 30); assert.strictEqual(W.ok(W.ana, 'connList').calendarFeed.connected, true);
assert(JSON.stringify(W.ok(W.ana, 'connList')).indexOf(feed.token) < 0); assert.strictEqual(W.ok(W.ana, 'connFeedSet', { on: false }).calendarFeed.connected, false); ok('calendar feed on/off; link shown once, never in connList');

/* ---------- Grok Bot setup status + script link ---------- */
assert.strictEqual(W.ok(W.ana, 'connGrokSetUp', { setUp: true }).grok.setUp, true);
const link = W.ok(W.ana, 'connGrokSetupLink'); assert(/docs\.google\.com\/document\/d\/19qnQwOY/.test(link.url)); assert.strictEqual(link.shared, true);
const share = W.tc.state.fetches.filter(f => /permissions/.test(f.url)).pop(); assert(/sendNotificationEmail=false/.test(share.url) && /ana\.demo@example\.com/.test(share.payload)); assert(!/anyone/i.test(share.payload)); ok('Mark as set up + setup link reuses the onboarding share (Viewer, no notification, never anyone-with-link)');

/* ---------- PHASE 2: API key ---------- */
const kc = W.ok(W.ana, 'connGrokKeyCreate'); const KEY = kc.key;
assert(/^ehk_GK[A-Za-z0-9]{14}_[A-Za-z0-9]{40}$/.test(KEY)); assert(kc.shownOnce);
const st1 = W.ok(W.ana, 'connList').grokConnector.key; assert(st1.hasKey && !st1.used && st1.prefix.startsWith('ehk_') && st1.prefix.indexOf(KEY.split('_')[2]) < 0); ok('key created; Not connected until first use; only a masked prefix is listed');
const secretPart = KEY.split('_')[2];
const dump = dumpConn(); assert(dump.length > 50, 'AgentConn rows found');
assert(dump.indexOf(secretPart) < 0 && dump.indexOf(KEY) < 0); ok('only a hash of the key is stored (secret not found anywhere in the sheet)');
assert.strictEqual(W.hub('ehk_GKabcdefghijklmn_' + 'x'.repeat(40), 'tools/list').ok, false); assert.strictEqual(W.hub('', 'tools/list').ok, false); assert.strictEqual(W.hub(KEY.slice(0, -1) + 'Z', 'tools/list').code, 'AUTH'); ok('wrong / missing key refused with the same error');
const tl = W.hub(KEY, 'tools/list'); assert(tl.ok); const names = tl.data.tools.map(t => t.name);
['get_profile', 'update_profile', 'list_transactions', 'get_transaction', 'list_leads', 'get_lead', 'add_lead_note', 'update_lead_status', 'add_followup', 'complete_followup', 'list_calendar'].forEach(n => assert(names.includes(n), n));
assert(!names.some(n => /delete|remove|send|email|text|sms|sign|pay|export/i.test(n)), 'no delete/send tools'); ok('tool list: ' + names.join(', ') + ' (no delete, no send)');
const used = W.ok(W.ana, 'connList').grokConnector.key; assert(used.used && used.lastUsedAt); ok('after first use the row shows a last-used time');

/* scoping */
const leads = W.hub(KEY, 'list_leads', {}).data.result.leads; assert.deepStrictEqual(leads.map(l => l.name), ['Mia Buyer']);
assert.strictEqual(W.hub(KEY, 'get_lead', { id: W.benLead.id }).ok, false); assert.strictEqual(W.hub(KEY, 'add_lead_note', { id: W.benLead.id, text: 'hi' }).ok, false);
assert.strictEqual(W.hub(KEY, 'update_lead_status', { id: W.benLead.id, status: 'Closed' }).ok, false); assert.strictEqual(W.hub(KEY, 'add_followup', { id: W.benLead.id, dueAt: '2026-12-20T09:00:00-08:00' }).ok, false);
const txs = W.hub(KEY, 'list_transactions', {}).data.result.transactions; assert.deepStrictEqual(txs.map(t => t.address.split(',')[0]), ['1 Demo St']);
assert(JSON.stringify(txs).indexOf('PRIVATE NOTE') < 0 && txs[0].details.purchasePrice === '500000', 'only date/price details, no free text');
assert.strictEqual(W.hub(KEY, 'get_transaction', { id: W.benTxn.id }).ok, false); assert.strictEqual(W.hub(KEY, 'get_transaction', { id: W.anaTxn.id }).ok, true); ok('every read and write is scoped to the key owner (other agent\'s lead/transaction → not found)');
const note = W.hub(KEY, 'add_lead_note', { id: W.anaLead.id, text: 'Called, wants 3 bed.' }); assert(note.ok);
assert.strictEqual(W.hub(KEY, 'update_lead_status', { id: W.anaLead.id, status: 'Contacted' }).data.result.status, 'Contacted'); assert.strictEqual(W.hub(KEY, 'update_lead_status', { id: W.anaLead.id, status: 'Hacked' }).ok, false);
const fu = W.hub(KEY, 'add_followup', { id: W.anaLead.id, dueAt: new Date(Date.now() + 2 * 864e5).toISOString().replace('Z', '+00:00'), note: 'Send listings' }); assert(fu.ok, JSON.stringify(fu));
const gl = W.hub(KEY, 'get_lead', { id: W.anaLead.id }).data.result; assert.strictEqual(gl.notes.length, 1); assert.strictEqual(gl.followups.length, 1);
const cal = W.hub(KEY, 'list_calendar', { from: new Date().toISOString().slice(0, 10), to: new Date(Date.now() + 10 * 864e5).toISOString().slice(0, 10) }).data.result; assert(cal.events.some(e => e.type === 'followup') && cal.events.some(e => e.type === 'transaction_date'));
assert(W.hub(KEY, 'complete_followup', { id: fu.data.result.id }).ok);
const benFu = (T.CTX = { body: {}, user: null, cache: {} }, T.insert_('CRM_Reminders', { id: 'RBEN1', clientId: W.benLead.id, ownerId: W.ben.id, dueAt: new Date().toISOString(), note: 'x', done: '', createdAt: '', createdBy: W.ben.id }));
assert.strictEqual(W.hub(KEY, 'complete_followup', { id: 'RBEN1' }).ok, false); ok('safe updates work (note, status, follow-up, complete); another agent\'s follow-up is untouchable');
for (const bad of ['delete_lead', 'send_email', 'send_text', 'delete_note', 'tools/call', '__proto__', 'constructor']) assert.strictEqual(W.hub(KEY, bad, {}).ok, false, bad); ok('delete / send / unknown tools do not exist');
assert.strictEqual(W.hub(KEY, 'update_profile', { name: 'Hacker' }).ok, false);
assert.strictEqual(W.hub(KEY, 'update_profile', { bio: 'Helping Inland Empire families.', title: 'REALTOR®' }).ok, true);
const prof = W.hub(KEY, 'get_profile', {}).data.result; assert.strictEqual(prof.bio, 'Helping Inland Empire families.'); assert.strictEqual(prof.name, 'Ana Demo'); ok('profile read + text update; name/DRE locked');
assert.strictEqual(W.tc.post({ action: 'hubApi', token: W.session(W.ana), tool: 'list_leads' }).ok, false, 'a Hub session is not an API key'); ok('a normal sign-in token does not open the connector');

/* regenerate replaces; disconnect revokes */
const KEY2 = W.ok(W.ana, 'connGrokKeyCreate').key; assert.notStrictEqual(KEY2, KEY); assert.strictEqual(W.ok(W.ana, 'connList').grokConnector.key.used, false);
assert.strictEqual(W.hub(KEY, 'tools/list').ok, false); assert.strictEqual(W.hub(KEY2, 'tools/list').ok, true); ok('regenerating replaces the old key (old one dead at once)');
assert.strictEqual(W.hub(W.ok(W.ben, 'connGrokKeyCreate').key, 'list_leads', {}).data.result.leads[0].name, 'Noah Seller'); ok('second agent gets their own key and only sees their own data');
for (let i = 0; i < 62; i++) { var rl = W.hub(KEY2, 'tools/list'); if (!rl.ok) break; } assert.strictEqual(rl.code, 'RATE'); W.tc.state.cache = {}; ok('rate limit 60/min per key');
W.tc.state.cache = {};
assert.strictEqual(W.ok(W.ana, 'connGrokDisconnect').grokConnector.key.hasKey, false); assert.strictEqual(W.hub(KEY2, 'tools/list').ok, false); assert.strictEqual(W.ok(W.ana, 'connList').grok.setUp, false); ok('Disconnect revokes the key (and clears the setup mark)');

/* ---------- PHASE 2: webhook ---------- */
for (const u of ['http://hooks.example.test/x', 'https://localhost/x', 'https://127.0.0.1/x', 'https://10.0.0.5/x', 'ftp://x.example', 'https://intranet/x', 'https://svc.internal/x']) assert.strictEqual(W.call(W.ana, 'connWebhookSave', { url: u }).ok, false, u); ok('webhook URL must be public https');
const K3 = W.ok(W.ana, 'connGrokKeyCreate').key;
const wh = W.ok(W.ana, 'connWebhookSave', { url: 'https://hooks.example.test/routines/abc?x=1', events: ['lead.created', 'document.signed', 'transaction.status_changed'] });
const SEC = wh.secret; assert(/^whsec_[A-Za-z0-9]{40}$/.test(SEC)); assert(JSON.stringify(W.ok(W.ana, 'connList')).indexOf(SEC) < 0 && dumpConn().indexOf(SEC) < 0 && dumpConn().length > 50); ok('webhook secret shown once, stored sealed');
const lastHook = () => W.fetches.filter(f => /hooks\.example\.test/.test(f.url)).pop();
function verifySig(f) { const ts = f.o.headers['X-ENESMA-Timestamp']; assert(Math.abs(Date.now() / 1000 - Number(ts)) < 60); assert.strictEqual(f.o.headers['X-ENESMA-Signature'], 'sha256=' + hmacHex(SEC, ts + '.' + f.o.payload)); return JSON.parse(f.o.payload); }
assert.strictEqual(W.ok(W.ana, 'connWebhookTest').delivered, true); let ev = verifySig(lastHook()); assert.strictEqual(ev.type, 'ping'); ok('test event is signed (HMAC-SHA256 of timestamp.body with the per-agent secret)');
const before = W.fetches.length;
W.ok(W.ana, 'crmSaveClient', { client: { firstName: 'Zoe', lastName: 'Newlead', phone: '909-555-0122', email: 'zoe@example.test', type: 'buyer', source: 'Website', status: 'New Lead' } });
ev = verifySig(lastHook()); assert.strictEqual(ev.type, 'lead.created'); assert.strictEqual(ev.data.lead.name, 'Zoe Newlead'); assert(W.fetches.length === before + 1); ok('new lead → lead.created');
W.ok(W.ana, 'crmSaveClient', { id: W.anaLead.id, client: { firstName: 'Mia', lastName: 'Buyer', phone: '909-555-0111', email: 'mia@example.test', type: 'buyer', source: 'Website', status: 'Contacted' } }); assert.strictEqual(W.fetches.length, before + 1); ok('editing a lead does not fire lead.created');
W.ok(W.owner, 'setStatus', { id: W.anaTxn.id, status: 'In Escrow' }); ev = verifySig(lastHook()); assert.strictEqual(ev.type, 'transaction.status_changed'); assert.deepStrictEqual([ev.data.transaction.from, ev.data.transaction.to], ['Active', 'In Escrow']); ok('transaction status change → transaction.status_changed');
W.ok(W.owner, 'setStatus', { id: W.benTxn.id, status: 'In Escrow' }); assert.strictEqual(lastHook().o.payload.indexOf('2 Sample'), -1); ok("another agent's transaction never reaches this webhook");
const ts = String(Date.now()), sig = id => crypto.createHmac('sha256', W.secret).update(W.ana.id + '|' + id + '|' + ts).digest('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
assert.strictEqual(W.tc.post({ action: 'connDocSignedHook', ownerId: W.ana.id, envelopeId: 'E1', ts, sig: 'bad', name: 'Offer' }).ok, false);
assert.strictEqual(W.tc.post({ action: 'connDocSignedHook', ownerId: W.ana.id, envelopeId: 'E1', ts, sig: sig('E1'), name: 'Offer.pdf' }).ok, true); ev = verifySig(lastHook()); assert.strictEqual(ev.type, 'document.signed'); assert.strictEqual(ev.data.document.name, 'Offer.pdf'); ok('E-Sign completion hook (signed with the shared secret) → document.signed; forged hook refused');
W.webhook.status = 500; W.ok(W.ana, 'connWebhookTest'); let g = W.ok(W.ana, 'connList').grokConnector.webhook; assert.strictEqual(g.lastStatus, 'failed'); assert(/500/.test(g.lastError)); W.webhook.status = 200; ok('a failing webhook is recorded, never throws into the caller');
W.ok(W.ana, 'connWebhookSave', { url: 'https://hooks.example.test/routines/abc', events: ['lead.created'] }); const n0 = W.fetches.length; W.ok(W.owner, 'setStatus', { id: W.anaTxn.id, status: 'Active' }); assert.strictEqual(W.fetches.length, n0, 'event filter'); ok('only the chosen events are sent; saving again keeps the same secret (no rotate)');
assert.strictEqual(W.ok(W.ana, 'connWebhookSave', { url: 'https://hooks.example.test/routines/abc', rotate: true }).secret.length > 20, true);

/* ---------- offboarding / revoke-all ---------- */
const ana = T.get_('Users', W.ana.id);
T.CTX = { body: {}, user: null, cache: {} };
const file = T.insert_('AgentFile', { id: 'AF-DEMO-1', userId: W.ana.id, agentType: 'individual', status: 'active', isTest: '', firstName: 'Ana', lastName: 'Demo', email: W.ana.email, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() });
W.ok(W.ana, 'connMailboxSave', { sender: 'ana@brokerage.example', secret: 'pw pw pw pw', provider: 'gmail' }); W.ok(W.ana, 'connFeedSet', { on: true });
const KEYN = W.ok(W.ana, 'connGrokKeyCreate').key; assert(W.hub(KEYN, 'tools/list').ok);
const off = W.ok(W.owner, 'obOffboard', { id: file.id, reason: 'Left the brokerage' });
const line = off.log.filter(l => l.step === 'connections')[0]; assert(line && /Grok Bot API key/.test(line.text) && /Twilio/.test(line.text) && /CRM mailbox/.test(line.text) && /Calendar feed/.test(line.text) && /webhook/.test(line.text), JSON.stringify(line)); ok('offboarding log: ' + line.text);
assert.strictEqual(W.hub(KEYN, 'tools/list').ok, false); assert.strictEqual(W.ok(W.owner, 'connAdminList').twilio.length, 0);
T.CTX = { body: {}, user: null, cache: {} }; assert.strictEqual(T.msgConn_(W.ana.id, 'twilio'), null); assert.strictEqual(T.msgConn_(W.ana.id, 'email'), null);
const n1 = W.fetches.length; W.ok(W.owner, 'setStatus', { id: W.anaTxn.id, status: 'In Escrow' }); assert.strictEqual(W.fetches.length, n1); ok('after offboarding: key dead, Twilio + mailbox cleared, feed off, webhook gone');
const KEYB = W.ok(W.ben, 'connGrokKeyCreate').key; assert(W.hub(KEYB, 'tools/list').ok);
T.CTX = { body: {}, user: null, cache: {} }; T.update_('Users', T.get_('Users', W.ben.id), { active: '' }); assert.strictEqual(W.hub(KEYB, 'tools/list').ok, false); ok('a disabled account\'s key stops working immediately');
const tfile = (T.CTX = { body: {}, user: null, cache: {} }, T.insert_('AgentFile', { id: 'OBT-DEMO', userId: '', status: 'active', isTest: '1', firstName: 'Test', lastName: 'Agent', email: 'enrique@enesmabroker.com', createdAt: '', updatedAt: '' }));
const toff = W.ok(W.owner, 'obOffboard', { id: tfile.id }); assert(toff.log.some(l => l.step === 'connections' && l.dryRun)); ok('test-agent offboarding is a dry run for connections too');

W.cara = W.mk('cara.demo@example.com', 'Cara', 'Demo', ['agent']);
/* ---------- E-Sign: ONE Google connection (email + calendar) ---------- */
const ES = W.esLogin(W.cara);
const gs = W.esCall(ES, 'gmailStart', { via: 'hub' }); assert(gs.ok); const url = new URL(gs.data.url);
assert.strictEqual(url.searchParams.get('redirect_uri'), 'https://agent.enesmarealty.com/'); assert(/gmail\.send/.test(url.searchParams.get('scope')) && /calendar\.events/.test(url.searchParams.get('scope'))); assert(!/gmail\.readonly|mail\.google\.com/.test(url.searchParams.get('scope')));
assert.strictEqual(url.searchParams.get('access_type'), 'offline'); assert.strictEqual(url.searchParams.get('login_hint'), 'cara.demo@example.com'); ok('Connect Google: consent URL = gmail.send + calendar.events, returns to the Hub');
assert.strictEqual(new URL(W.esCall(ES, 'gmailStart', { via: 'esign' }).data.url).searchParams.get('redirect_uri'), 'https://app.enesmarealty.com/esign/'); assert.strictEqual(new URL(W.esCall(ES, 'gmailStart', { via: 'https://evil.example/' }).data.url).searchParams.get('redirect_uri'), 'https://app.enesmarealty.com/esign/'); ok('redirect URI is a fixed allow-list');
W.google.email = 'cara.demo@example.com';
const st = url.searchParams.get('state'); const con = W.esCall(ES, 'gmailConnect', { code: 'abc', state: st }); assert(con.ok, JSON.stringify(con));
assert.strictEqual(W.google.lastTokenRequest.redirect_uri, 'https://agent.enesmarealty.com/'); assert(con.data.connected && con.data.calendar && !con.data.calendarNeedsReconnect && con.data.email === 'cara.demo@example.com'); ok('return to the Hub: tokens exchanged with the same redirect, email + calendar connected');
assert(JSON.stringify(con).indexOf('rt-abc') < 0 && JSON.stringify(W.esCall(ES, 'me').data).indexOf('rt-abc') < 0); ok('refresh token never leaves Apps Script');
assert.strictEqual(W.esCall(ES, 'gmailConnect', { code: 'abc', state: st }).ok, false); ok('state is single-use');
W.google.email = 'someone.else@example.com'; const st2 = new URL(W.esCall(ES, 'gmailStart', { via: 'hub' }).data.url).searchParams.get('state'); assert.strictEqual(W.esCall(ES, 'gmailConnect', { code: 'zzz', state: st2 }).ok, false); ok('wrong Google account refused');
W.google.email = 'cara.demo@example.com'; W.google.scope = 'openid email https://www.googleapis.com/auth/gmail.send'; const st3 = new URL(W.esCall(ES, 'gmailStart', { via: 'hub' }).data.url).searchParams.get('state');
const noCal = W.esCall(ES, 'gmailConnect', { code: 'nocal', state: st3 }); assert(noCal.data.connected && !noCal.data.calendar && noCal.data.calendarNeedsReconnect); ok('Google screen with Calendar unticked: email works, Calendar shows "reconnect"');
W.google.scope = 'openid email https://www.googleapis.com/auth/calendar.events'; const st4 = new URL(W.esCall(ES, 'gmailStart', { via: 'hub' }).data.url).searchParams.get('state'); assert.strictEqual(W.esCall(ES, 'gmailConnect', { code: 'nomail', state: st4 }).ok, false); ok('gmail.send is mandatory');
assert.strictEqual(W.esCall(ES, 'gmailDisconnect').data.connected, false); assert(W.google.revoked.includes('rt-nocal')); ok('Disconnect revokes at Google');
/* offboarding revokes the Google token at Google (E-Sign step) */
W.google.scope = 'openid email https://www.googleapis.com/auth/gmail.send https://www.googleapis.com/auth/calendar.events'; const st5 = new URL(W.esCall(ES, 'gmailStart', { via: 'hub' }).data.url).searchParams.get('state'); W.esCall(ES, 'gmailConnect', { code: 'final', state: st5 });
const ESOWN = W.esLogin(W.owner); const rev = W.esCall(ESOWN, 'obRevokeGmail', { userId: W.cara.id }); assert(rev.ok && W.google.revoked.includes('rt-final')); assert.strictEqual(W.esCall(ES, 'gmailStatus').ok === false || !W.esCall(ES, 'gmailStatus').data.connected, true); ok('E-Sign offboarding step revokes the Google token at Google, then deletes it');

console.log('\nconnections tests passed');

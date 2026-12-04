/* End-to-end for the READ-ONLY tool pages: Transaction Center (CRM Connections, calendar card) and E-Sign (connect / profile) in headless Chrome against the real
 * Apps Script code in memory. Proves no tool still has its own connect / disconnect / change-account control, and writes the review screenshots. Demo data only.
 *   SHOTS=/path node transactions/connections-backend/test/lock-e2e.js */
'use strict';
const http = require('http'), fs = require('fs'), path = require('path'), assert = require('assert');
const { build, available } = require('./world');
let pw; try { pw = require(process.env.PLAYWRIGHT_CORE || '/workspace/agent-hub-tutorial/node_modules/playwright-core'); } catch (e) { }
const CHROME = process.env.CHROME || '/usr/bin/google-chrome', APP = path.join(__dirname, '../../..'), SHOTS = process.env.SHOTS || '/workspace/connections-build/shots';
if (!pw || !fs.existsSync(CHROME) || !available()) { console.log('SKIP lock e2e (playwright-core, Chrome or Apps Script sources missing)'); process.exit(0); }
fs.mkdirSync(SHOTS, { recursive: true });
const ok = (...a) => console.log(' ✓', ...a);
const HUBCONN = 'https://agent.enesmarealty.com/?open=connections';
const FORBIDDEN_BTN = /^(connect|disconnect|reconnect|change|save mailbox|save|turn on|turn off|new link|revoke|remove|connect your google email|reconnect your google email)\b/i;

(async () => {
  const W = build(); const T = W.tc.ctx;
  const P = W.tc.state.props; P.MSG_PHASE_TWILIO = '1'; P.MSG_PHASE_EMAIL = '1'; P.MSG_PHASE_NATIVE = '1'; P.MSG_PHASE_BULK = '1';
  Object.assign(P, { TWILIO_ACCOUNT_SID: 'ACdemo000000000000000000000000000', TWILIO_AUTH_TOKEN: 'DEMO_TOKEN_NOT_REAL_0123456789' });
  const mime = { '.html': 'text/html', '.js': 'application/javascript', '.css': 'text/css', '.png': 'image/png', '.svg': 'image/svg+xml', '.json': 'application/json', '.webmanifest': 'application/manifest+json' };
  const srv = http.createServer((q, s) => { let p = decodeURIComponent(q.url.split('?')[0]); if (p.endsWith('/')) p += 'index.html'; const f = path.join(APP, p); if (!f.startsWith(APP) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { s.writeHead(404); return s.end('nf'); } s.writeHead(200, { 'content-type': mime[path.extname(f)] || 'application/octet-stream' }); s.end(fs.readFileSync(f)); }).listen(0);
  const BASE = 'http://127.0.0.1:' + srv.address().port;
  W.es.state.props.GMAIL_REQUIRED = '1';
  const browser = await pw.chromium.launch({ executablePath: CHROME, args: ['--no-sandbox'] });
  async function page(vp, init) {
    const ctx = await browser.newContext({ viewport: vp, deviceScaleFactor: vp.width < 500 ? 2 : 1 }), pg = await ctx.newPage(); pg.api = []; pg.errs = [];
    pg.on('pageerror', e => pg.errs.push(e.message)); pg.on('console', m => { if (m.type() === 'error' && !/Failed to load|net::ERR|Content Security Policy/.test(m.text())) pg.errs.push(m.text()); });
    await pg.addInitScript(init);
    await pg.route(/script\.google\.com\/macros\/s\//, async route => { const req = route.request(), body = JSON.parse(req.postData() || '{}'), eng = req.url().indexOf('AKfycbz9yr') > 0 ? W.es : W.tc; const res = eng.post(body); pg.api.push((eng === W.es ? 'es:' : 'tc:') + body.action); await route.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(res) }); });
    await pg.route(/^https?:\/\/(?!127\.0\.0\.1)/, r => /script\.google/.test(r.request().url()) ? r.fallback() : r.abort());
    pg.ctx = ctx; return pg;
  }
  const tcPage = (user, vp) => { const tok = W.session(user); return page(vp || { width: 1280, height: 1000 }, t => { try { sessionStorage.setItem('tc_t', t); } catch (e) { } }, tok).then(async pg => { await pg.ctx.addInitScript(t => { try { sessionStorage.setItem('tc_t', t); } catch (e) { } }, tok); return pg; }); };
  const esPage = async (user, vp) => { const pg = await page(vp || { width: 1280, height: 900 }, () => { }); const tok = W.esLogin(user), u = JSON.parse(JSON.stringify(W.es.post({ action: 'me', token: tok }).data.user)); await pg.ctx.addInitScript(a => { localStorage.setItem('es_token', a.t); localStorage.setItem('es_user', JSON.stringify(a.u)); }, { t: tok, u }); return pg; };
  async function noControls(pg, scope, label) {
    const btns = await pg.$$eval(scope + ' button, ' + scope + ' a.btn, ' + scope + ' input[type=submit]', bs => bs.filter(b => b.offsetParent !== null).map(b => (b.textContent || b.value || '').trim()));
    const bad = btns.filter(t => FORBIDDEN_BTN.test(t)); assert.deepStrictEqual(bad, [], label + ' still has controls: ' + bad.join(' | '));
    const fields = await pg.$$eval(scope + ' input:not([type=hidden]):not([type=search]), ' + scope + ' select, ' + scope + ' textarea', is => is.filter(i => i.offsetParent !== null).map(i => i.id || i.name || i.type));
    assert.deepStrictEqual(fields, [], label + ' has editable fields: ' + fields.join(','));
  }

  /* ---------- nothing connected (Ben) ---------- */
  let tc = await tcPage(W.ben); await tc.goto(BASE + '/transactions/#/connections'); await tc.waitForSelector('#emC', { timeout: 15000 }); await tc.waitForSelector('#twC'); await tc.waitForFunction(() => !/Checking/.test(document.body.innerText));
  const cards = await tc.$$eval('.cn-locked', cs => cs.map(c => ({ id: c.id, text: c.innerText.replace(/\s+/g, ' '), href: (c.querySelector('a.cn-lock') || {}).href, ico: !!c.querySelector('svg.cn-lock-ico') })));
  assert(cards.length >= 3, JSON.stringify(cards)); cards.forEach(c => { assert(c.ico && c.href === HUBCONN && /Managed in Agent Hub, then Connections/.test(c.text) && /Not connected/.test(c.text), JSON.stringify(c)); });
  ok('Transaction Center → Connections (nothing connected): ' + cards.map(c => c.id).join(', ') + ' show locked "Not connected" + link to Hub Connections');
  await noControls(tc, '#app', 'TC Connections'); ok('TC Connections page: no connect / disconnect / change / save controls and no editable fields');
  assert(!tc.api.some(a => /msgSaveConnector|msgDeleteConnector|crmFeed|gmailStart/.test(a))); ok('the page makes no write call');
  await tc.screenshot({ path: SHOTS + '/10-transaction-center-connections-locked-not-connected.png' }); assert.deepStrictEqual(tc.errs, []);
  await tc.ctx.close();

  /* ---------- everything connected (Ana) ---------- */
  W.ok(W.ana, 'connMailboxSave', { sender: 'ana@brokerage.example', secret: 'abcd efgh ijkl mnop', provider: 'gmail', fromName: 'Ana Demo' });
  W.ok(W.ana, 'connFeedSet', { on: true }); W.ok(W.owner, 'connTwilioAssign', { userId: W.ana.id, number: '9095550100' });
  const ESa = W.esLogin(W.ana); W.google.email = 'ana.demo@example.com';
  const st = new URL(W.esCall(ESa, 'gmailStart', { via: 'hub' }).data.url).searchParams.get('state'); assert(W.esCall(ESa, 'gmailConnect', { code: 'demo', state: st }).ok);
  tc = await tcPage(W.ana); await tc.goto(BASE + '/transactions/#/connections'); await tc.waitForSelector('#emC'); await tc.waitForSelector('#twC');
  await tc.waitForFunction(() => /Connected/.test((document.querySelector('#calCS') || {}).textContent || ''), null, { timeout: 8000 });
  const txt = await tc.$$eval('.cn-locked', cs => cs.map(c => c.innerText.replace(/\s+/g, ' ')).join(' || '));
  assert(/Connected · ana@brokerage\.example/.test(txt) && /Connected · '?\+19095550100/.test(txt) && /Connected · calendar feed on/.test(txt), txt); ok('connected state shows the account read-only: mailbox ana@brokerage.example · number +19095550100 · calendar feed on');
  await noControls(tc, '#app', 'TC Connections (connected)'); ok('still no controls when connected (nothing to disconnect or change here)');
  await tc.screenshot({ path: SHOTS + '/11-transaction-center-connections-locked-connected.png' }); assert.deepStrictEqual(tc.errs, []);
  await tc.ctx.close();
  tc = await tcPage(W.ana, { width: 390, height: 844 }); await tc.goto(BASE + '/transactions/#/connections'); await tc.waitForSelector('#twC'); await tc.waitForTimeout(800);
  assert(await tc.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1)); await tc.screenshot({ path: SHOTS + '/12-transaction-center-connections-locked-mobile.png', fullPage: true }); ok('mobile TC Connections page fits 390px'); await tc.ctx.close();

  /* ---------- E-Sign ---------- */
  let es = await esPage(W.ben); await es.goto(BASE + '/esign/#/connect?blocked=1'); await es.waitForSelector('.cn-locked', { timeout: 15000 });
  assert(/#\/connect/.test(es.url())); const c = await es.$eval('.cn-locked', n => ({ t: n.innerText.replace(/\s+/g, ' '), href: (n.querySelector('a.cn-lock') || {}).href, ico: !!n.querySelector('svg.cn-lock-ico') }));
  assert(c.ico && c.href === HUBCONN && /Not connected/.test(c.t) && /Managed in Agent Hub, then Connections/.test(c.t), JSON.stringify(c)); ok('E-Sign without Google: sending is blocked, page shows locked "Not connected" + link to Hub Connections');
  await noControls(es, '.card.connect', 'E-Sign connect card'); assert(!es.api.some(a => /gmailStart|gmailConnect|gmailDisconnect/.test(a))); ok('E-Sign connect page: no Connect / Reconnect button, no OAuth call');
  await es.screenshot({ path: SHOTS + '/13-esign-connect-locked-not-connected.png' }); await es.ctx.close();
  es = await esPage(W.ana); await es.goto(BASE + '/esign/#/profile'); await es.waitForSelector('.cn-locked', { timeout: 15000 });
  const t2 = await es.$eval('.cn-locked', n => n.innerText.replace(/\s+/g, ' ')); assert(/Connected/.test(t2) && /ana\.demo@example\.com/.test(t2), t2);
  await noControls(es, '#app', 'E-Sign profile'); ok('E-Sign profile (connected): shows ana.demo@example.com read-only with the lock; no Disconnect / Reconnect');
  await es.screenshot({ path: SHOTS + '/14-esign-profile-locked-connected.png' }); assert.deepStrictEqual(es.errs, []); await es.ctx.close();
  es = await esPage(W.ana, { width: 390, height: 844 }); await es.goto(BASE + '/esign/#/profile'); await es.waitForSelector('.cn-locked'); assert(await es.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1)); await es.screenshot({ path: SHOTS + '/15-esign-profile-locked-mobile.png' }); ok('mobile E-Sign profile fits 390px'); await es.ctx.close();

  console.log('\nlock e2e passed'); await browser.close(); srv.close();
})().catch(e => { console.error(e); process.exit(1); });

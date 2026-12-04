/* End-to-end: the real Agent Hub pages (enesma-agent-hub checkout) in headless Chrome, talking to the REAL Transaction Center + E-Sign Apps Script code
 * running in memory (test/world.js). Demo agents and demo data only. Also writes the review screenshots.
 *   HUB_DIR=/path/to/enesma-agent-hub SHOTS=/path node transactions/connections-backend/test/hub-e2e.js
 * Needs playwright-core and Chrome (skips with exit 0 otherwise). */
'use strict';
const http = require('http'), fs = require('fs'), path = require('path'), assert = require('assert');
const { build, available } = require('./world');
let pw; try { pw = require(process.env.PLAYWRIGHT_CORE || '/workspace/agent-hub-tutorial/node_modules/playwright-core'); } catch (e) { }
const CHROME = process.env.CHROME || '/usr/bin/google-chrome';
const HUB = process.env.HUB_DIR || path.join(__dirname, '../../../../hubrepo');
const SHOTS = process.env.SHOTS || '/workspace/connections-build/shots';
const TCURL = 'https://script.google.com/macros/s/AKfycbzYtmzYv74D0yi0sVy-_JaLDYlNLSU795sqhREsqbGYYU1BEDR5KDAB7Du9Mm0Gp4ba/exec';
const ESURL = 'https://script.google.com/macros/s/AKfycbz9yr9pL_glGeRq_a1t3q43FObdARB_LPidFTnePscNbMer1rPdGTocmFHqkVvTWLSc/exec';
if (!pw || !fs.existsSync(CHROME) || !available() || !fs.existsSync(path.join(HUB, 'connections.js'))) { console.log('SKIP hub e2e (playwright-core, Chrome, Apps Script sources or Hub checkout missing)'); process.exit(0); }
fs.mkdirSync(SHOTS, { recursive: true });
const ok = (...a) => console.log(' ✓', ...a);

(async () => {
  const W = build(); const T = W.tc.ctx;
  W.tc.state.props.MSG_PHASE_TWILIO = '1'; W.tc.state.props.MSG_PHASE_EMAIL = '1';
  W.tc.state.props.HUB_MCP_URL = 'https://enesma-hub-connector.demo.workers.dev/mcp';
  const mime = { '.html': 'text/html', '.js': 'application/javascript', '.css': 'text/css', '.png': 'image/png', '.svg': 'image/svg+xml', '.json': 'application/json', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.woff2': 'font/woff2' };
  const srv = http.createServer((q, s) => { let p = decodeURIComponent(q.url.split('?')[0]); if (p.endsWith('/')) p += 'index.html'; const f = path.join(HUB, p); if (!f.startsWith(HUB) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { s.writeHead(404); return s.end('nf'); } s.writeHead(200, { 'content-type': mime[path.extname(f)] || 'application/octet-stream' }); s.end(fs.readFileSync(f)); }).listen(0);
  const BASE = 'http://127.0.0.1:' + srv.address().port + '/';
  const browser = await pw.chromium.launch({ executablePath: CHROME, args: ['--no-sandbox'] });

  async function newPage(user, vp, opts) {
    opts = opts || {};
    const ctx = await browser.newContext({ viewport: vp || { width: 1280, height: 1500 }, deviceScaleFactor: opts.dsf || 1 });
    const page = await ctx.newPage(); const log = [];
    page.on('pageerror', e => log.push('PAGEERROR ' + e.message));
    page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource|net::ERR/.test(m.text())) log.push('CONSOLE ' + m.text()); });
    const tok = W.session(user); page.api = []; page.nav = [];
    await page.addInitScript(t => { try { sessionStorage.setItem('hub_t', t); } catch (e) { } window.confirm = () => true; }, tok);
    await page.route(/script\.google\.com\/macros\/s\//, async route => {
      const req = route.request(); const url = req.url(), body = JSON.parse(req.postData() || '{}'); const eng = url.indexOf('AKfycbz9yr') > 0 ? W.es : W.tc;
      const res = (eng === W.tc && !/^(me|profileGet|conn|crm|msg)/.test(body.action)) ? { ok: true, data: {} } : eng.post(body);
      page.api.push({ project: eng === W.es ? 'esign' : 'tc', action: body.action, ok: res.ok, error: res.error });
      await route.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(res) });
    });
    await page.route(/accounts\.google\.com\//, async route => { page.nav.push(route.request().url()); await route.fulfill({ status: 200, contentType: 'text/html', body: '<h1>Google (stub)</h1>' }); });
    await page.route(/docs\.google\.com\//, route => route.fulfill({ status: 200, contentType: 'text/html', body: '<h1>Setup script (stub)</h1>' }));
    await page.route(/^https?:\/\/(?!127\.0\.0\.1)/, route => /script\.google|accounts\.google|docs\.google/.test(route.request().url()) ? route.fallback() : route.abort());
    page.log = log; page.ctx = ctx;
    return page;
  }
  const openHub = async (page, q) => { await page.goto(BASE + (q || '')); await page.waitForSelector('.user-chip[data-pf]', { timeout: 15000 }); };
  const rowOf = (page, name) => page.locator('.cn-row', { hasText: name }).first();
  const tabNames = page => page.$$eval('.pf-tabs button', bs => bs.map(b => b.textContent));

  /* ---- 1. first run, agent Ana: tab order, six rows, all Not connected ---- */
  const ana = await newPage(W.ana);
  await openHub(ana); await ana.click('.user-chip'); await ana.waitForSelector('.pf-tabs');
  assert.deepStrictEqual(await tabNames(ana), ['Profile', 'Connections', 'Password', 'Login email']); ok('tab order: Profile, Connections, Password, Login email');
  await ana.click('.pf-tabs button[data-tab=connections]'); await ana.waitForSelector('.cn-row');
  const names = await ana.$$eval('.cn-row .cn-name', n => n.map(x => x.firstChild.textContent));
  assert.deepStrictEqual(names, ['Email (Google)', 'Calendar (Google)', 'CRM mailbox', 'Calendar feed', 'Twilio', 'Grok Bot']); ok('rows (data-driven): ' + names.join(' · '));
  const rowsInfo = await ana.$$eval('.cn-row', rs => rs.map(r => ({ icon: !!r.querySelector('svg.cn-ico'), name: !!r.querySelector('.cn-name'), desc: (r.querySelector('.cn-desc') || {}).textContent || '', paras: r.querySelectorAll('p.pf-h, .cn-lead').length, status: (r.querySelector('.cn-pill') || {}).textContent, btn: r.querySelectorAll('.cn-acts button').length })));
  rowsInfo.forEach(r => { assert(r.icon && r.name && !r.desc && /Not connected|Connected/.test(r.status) && r.btn >= 1, JSON.stringify(r)); }); ok('every row: icon, name, status badge, a button — no description text');
  assert(!rowsInfo.some(r => /^Connected/.test(r.status))); ok('first run: everything shows "Not connected"');
  await ana.screenshot({ path: SHOTS + '/01-connections-desktop-first-run.png' });
  await ana.waitForTimeout(100);

  /* ---- 2. Connect Google → Google consent URL (gmail.send + calendar) → return to the Hub ---- */
  await rowOf(ana, 'Email (Google)').locator('button', { hasText: 'Connect Google' }).click(); await ana.waitForURL(/accounts\.google\.com/);
  const gurl = new URL(ana.nav[0]); assert.strictEqual(gurl.searchParams.get('redirect_uri'), 'https://agent.enesmarealty.com/'); assert(/calendar\.events/.test(gurl.searchParams.get('scope')) && /gmail\.send/.test(gurl.searchParams.get('scope'))); ok('Connect Google sends the agent to Google for gmail.send + calendar.events, returning to agent.enesmarealty.com');
  W.google.email = 'ana.demo@example.com';
  const state = gurl.searchParams.get('state');
  await ana.goto(BASE + '?code=demo-code&state=' + encodeURIComponent(state)); await ana.waitForSelector('.cn-row'); await ana.waitForSelector('.cn-row:has-text("ana.demo@example.com") .cn-pill.on', { timeout: 10000 });
  assert(!/code=/.test(ana.url())); ok('returning from Google: query stripped, tokens exchanged server-side, row now Connected (ana.demo@example.com)');
  assert.strictEqual((await rowOf(ana, 'Calendar (Google)').locator('.cn-pill').textContent()).trim().startsWith('Connected'), true);
  await ana.screenshot({ path: SHOTS + '/02-connections-desktop-google-connected.png' });
  const gcalls = ana.api.filter(a => a.project === 'esign').map(a => a.action); assert(gcalls.includes('loginWithToken') && gcalls.includes('gmailConnect')); assert(!(JSON.stringify(ana.api)).includes('rt-demo'));

  /* ---- 3. CRM mailbox form, feed, Twilio request ---- */
  await rowOf(ana, 'CRM mailbox').locator('button', { hasText: 'Connect mailbox' }).click();
  await ana.fill('.cn-form input[type=email]', 'ana@brokerage.example'); await ana.fill('.cn-form input[type=password]', 'abcd efgh ijkl mnop');
  await ana.click('.cn-form button:has-text("Save mailbox")'); await ana.waitForSelector('.cn-row:has-text("CRM mailbox") .cn-pill.on'); ok('CRM mailbox connected from the Hub tab');
  assert(!(await ana.content()).includes('abcd efgh')); ok('app password is not left in the page after saving');
  await rowOf(ana, 'Calendar feed').locator('button', { hasText: 'Turn on' }).click(); await ana.waitForSelector('.cn-row:has-text("Calendar feed") .cn-pill.on'); ok('calendar feed on (link copyable once)');
  const twRow = rowOf(ana, 'Twilio'), twPan = ana.locator('.cn-panel', { has: ana.locator('input[aria-label="Account SID"]') }); await twRow.scrollIntoViewIfNeeded();
  assert.deepStrictEqual(await twPan.locator('label .pf-l').allTextContents(), ['Account SID', 'Auth Token', 'Phone number']); assert.strictEqual(await twRow.locator('button', { hasText: 'Request' }).count(), 0); ok('Twilio card: Account SID, Auth Token, Phone number — no "Request a number"');
  await twPan.locator('input[aria-label="Account SID"]').fill('AC11111111111111111111111111111111'); await twPan.locator('input[aria-label="Auth Token"]').fill('demo_auth_token_ana_000000000000'); await twRow.locator('button', { hasText: /^Connect$/ }).click();
  await ana.waitForSelector('.cn-panel select[aria-label="Phone number"]', { timeout: 8000 }); ok('valid credentials → the numbers on Ana\'s own Twilio account are listed');
  await twPan.locator('select[aria-label="Phone number"]').selectOption('+19095550101'); await twRow.locator('button', { hasText: /^Connect$/ }).click();
  await ana.waitForSelector('.cn-row:has-text("Twilio") .cn-pill.on', { timeout: 8000 }); ok('Twilio connected with her own number');
  assert(!(await ana.content()).includes('demo_auth_token_ana') && !(await ana.evaluate(() => JSON.stringify([localStorage, sessionStorage]))).includes('demo_auth_token')); ok('the Auth Token is not left in the page or storage');
  assert.strictEqual(await twPan.locator('input[aria-label="Auth Token"]').getAttribute('placeholder'), '••••••••'); ok('token shown masked');
  await twRow.locator('button', { hasText: 'Send test text' }).click(); await ana.waitForFunction(() => /Test text sent/.test(document.body.innerText), null, { timeout: 8000 });
  const sentT = W.twilio.sent[W.twilio.sent.length - 1]; assert(sentT.to === '+19095550100' && sentT.from === '+19095550101'); ok('Send test text goes to her own phone from her own number');
  assert(!ana.api.some(a => /Twilio(Assign|Request|Release)|connAdmin/.test(a.action))); ok('the Hub never calls a broker request/assign flow');
  await ana.screenshot({ path: SHOTS + '/03-connections-desktop-mailbox-feed-twilio.png', fullPage: false });

  /* ---- 4. Grok Bot row ---- */
  const gr = rowOf(ana, 'Grok Bot'); await gr.scrollIntoViewIfNeeded();
  await gr.locator('button', { hasText: 'Generate Grok Bot key' }).click(); await ana.waitForSelector('.cn-key input');
  const keyText = await ana.evaluate(() => { const k = document.querySelector('.cn-key input'); return k ? k.value : ''; });
  const KEY = (/ehk_GK[A-Za-z0-9]{14}_[A-Za-z0-9]{40}/.exec(keyText) || [])[0]; assert(KEY, 'key shown once'); ok('Generate Grok Bot key → key shown once in the Hub');
  const vals = await ana.$$eval('.cn input', is => is.map(i => i.value)); assert(vals.includes('https://enesma-hub-connector.demo.workers.dev/mcp'), JSON.stringify(vals)); ok('connector address shown for copy');
  assert(W.hub(KEY, 'tools/list').ok); ok('the key shown really works against the backend');
  await ana.screenshot({ path: SHOTS + '/04-grok-bot-row-key-shown-once.png', fullPage: false });
  await ana.waitForTimeout(200);
  await ana.goto(BASE + '?open=connections'); await ana.waitForSelector('.cn-row'); await ana.waitForTimeout(300);
  assert(!(await ana.content()).includes(KEY)); assert(!(await ana.evaluate(() => JSON.stringify([localStorage, sessionStorage]))).includes(KEY.slice(10))); ok('after reload the key is gone from page + storage (server keeps only a hash)');
  assert.deepStrictEqual(await tabNames(ana), ['Profile', 'Connections', 'Password', 'Login email']); ok('deep link ?open=connections opens straight to the tab');
  W.hub(KEY, 'list_leads', {}); await ana.goto(BASE + '?open=connections'); await ana.waitForSelector('.cn-row:has-text("Grok Bot") .cn-pill.on'); ok('after first use the Grok Bot row shows Connected + last used');
  await rowOf(ana, 'Grok Bot').locator('.cn-more, button:has-text("Set up"), summary').first().click().catch(() => { });
  await ana.waitForTimeout(200);
  await ana.screenshot({ path: SHOTS + '/05-grok-bot-row-connected-last-used.png', fullPage: false });
  // webhook
  const url = ana.locator('input[aria-label="Webhook URL"]'); await url.scrollIntoViewIfNeeded(); await url.fill('https://hooks.example.test/routines/demo'); await ana.click('button:has-text("Save webhook")');
  await ana.waitForSelector('.cn-key:has-text("signing secret")'); ok('webhook saved; signing secret shown once');
  await ana.locator('.cn-steps').scrollIntoViewIfNeeded(); await ana.screenshot({ path: SHOTS + '/06-grok-bot-setup-steps-and-webhook.png' });
  assert((await ana.content()).includes('unverified')); ok('Grok Bot-side steps are labelled "unverified"');
  await rowOf(ana, 'Grok Bot').locator('button', { hasText: 'Disconnect' }).click(); await ana.waitForFunction(() => !/Last used/.test(document.body.innerText), null, { timeout: 8000 });
  assert.strictEqual(W.hub(KEY, 'tools/list').ok, false); ok('Disconnect → key revoked on the server at once');
  assert.deepStrictEqual(ana.log, [], ana.log.join('\n')); ok('no page errors or console errors');
  await ana.ctx.close();

  /* ---- 5. mobile ---- */
  const mob = await newPage(W.ben, { width: 390, height: 844 }, { dsf: 2 });
  await mob.goto(BASE); await mob.waitForSelector('#menuBtn'); await mob.click('#menuBtn'); await mob.waitForSelector('.user-chip[data-pf]', { state: 'visible' }); await mob.click('.user-chip'); await mob.waitForSelector('.pf-tabs'); await mob.click('.pf-tabs button[data-tab=connections]'); await mob.waitForSelector('.cn-row');
  const over = await mob.evaluate(() => { const b = document.querySelector('.pf-box').getBoundingClientRect(); return { sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth, left: b.left, right: b.right, iw: innerWidth }; });
  assert(over.sw <= over.cw + 1 && over.left >= 0 && over.right <= over.iw, JSON.stringify(over)); ok('mobile 390px: no horizontal scroll');
  await mob.screenshot({ path: SHOTS + '/07-connections-mobile.png' });
  await mob.locator('.cn-row', { hasText: 'Grok Bot' }).scrollIntoViewIfNeeded(); await mob.screenshot({ path: SHOTS + '/08-connections-mobile-grok-bot.png' });
  await mob.ctx.close();

  console.log('\nhub e2e passed'); await browser.close(); srv.close();
})().catch(e => { console.error(e); process.exit(1); });

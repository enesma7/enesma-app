/* ENESMA REALTY · Transaction Center — single-page app (talks to the Apps Script API in config.js). */
(function () {
'use strict';
var CFG = window.TC_CONFIG || {};
var DEMO = /[?&]demo=1\b/.test(location.search) || sessionStorage.getItem('tc_demo') === '1';
var $app = document.getElementById('app');
var S = { token: null, user: null, scope: 'personal', filter: '', dash: null, txn: null, tab: 'checklist', badges: { review: 0 }, tcApi: undefined, crmApi: false, crm: null, asRole: sessionStorage.getItem('tc_role') || '', preferredPartners: null };

/* ---------------- utilities ---------------- */
function h(v) { return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
function qs(sel, root) { return (root || document).querySelector(sel); }
function qsa(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }
function money(n) { n = Number(String(n || '').replace(/[$,\s]/g, '')); if (!n) return '$0'; return '$' + n.toLocaleString('en-US', { maximumFractionDigits: 0 }); }
function moneyShort(n) { n = Number(n) || 0; if (n >= 1e6) return '$' + (n / 1e6).toFixed(n >= 1e7 ? 1 : 2).replace(/\.?0+$/, '') + 'M'; if (n >= 1e3) return '$' + Math.round(n / 1e3) + 'K'; return '$' + n; }
function fmtDate(s) { if (!s) return ''; var m = String(s).match(/^(\d{4})-(\d{2})-(\d{2})/); if (!m) return s; return m[2] + '/' + m[3] + '/' + m[1]; }
function fmtTs(s) { if (!s) return ''; var d = new Date(s); if (isNaN(d)) return s; return d.toLocaleString('en-US', { timeZone: 'America/Los_Angeles', month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' }) + ' PT'; }
function initials(n) { return String(n || '?').split(/\s+/).filter(Boolean).slice(0, 2).map(function (x) { return x[0]; }).join('').toUpperCase(); }
function toast(msg, bad) { var t = document.createElement('div'); t.className = 'toast' + (bad ? ' bad' : ''); t.textContent = msg; document.body.appendChild(t); setTimeout(function () { t.remove(); }, bad ? 6000 : 3500); }
function debounce(fn, ms) { var t; return function () { var a = arguments, s = this; clearTimeout(t); t = setTimeout(function () { fn.apply(s, a); }, ms); }; }
/* Display name: First Last (v1.2.1+), else the legacy name, else the email (older backends). */
function hasName(u) { return !!(u && (String(u.firstName || '').trim() || String(u.lastName || '').trim() || String(u.name || '').trim())); }
function uName(u) { if (!u) return ''; var fl = [u.firstName, u.lastName].map(function (x) { return String(x || '').trim(); }).filter(Boolean).join(' '); return fl || String(u.name || '').trim() || u.email || u.username || ''; }
function splitNm(u) { if (u.firstName || u.lastName) return { f: u.firstName || '', l: u.lastName || '' }; var p = String(u.name || '').trim().split(/\s+/); return { f: p[0] || '', l: p.slice(1).join(' ') }; }
var NAME_MAX = 50;
function nameErr(f, l) { if (!f) return 'First name is required.'; if (!l) return 'Last name is required.'; if (f.length > NAME_MAX || l.length > NAME_MAX) return 'Names must be ' + NAME_MAX + ' characters or fewer.'; return ''; }
/* Activity labels. 'converted' from a listing (older backends) and 'accepted_contract' both read as Accepted Contract. */
function actLabel(a, t) { var x = String(a.action || ''); if (x === 'accepted_contract' || (x === 'converted' && t && t.convertedFrom === 'listing')) return 'Accepted Contract'; var s = x.replace(/_/g, ' '); return s ? s.charAt(0).toUpperCase() + s.slice(1) : s; }
function isAdmin() { return !!(S.user && (S.user.role === 'admin' || S.user.owner || holdsRole('admin'))); }
/* 1.4.4: the backend can switch off transaction creation for TCs (user.canCreate false). Older backends don't send it. */
function canCreate() { return !S.user || S.user.canCreate !== false; }
/* Roles (backend 1.3.0+, detected from ping). Older backends: the single role field, and no TC features at all. */
function myRoles() { if (!S.user) return []; if (window.ENESMA_ROLES) return ENESMA_ROLES.readUserRoles(S.user); if (S.tcApi && S.user.roles && S.user.roles.length) return S.user.roles; return [S.user.role === 'tc' ? 'tc' : S.user.role === 'admin' ? 'admin' : 'agent']; }
function holdsRole(name) { var r = myRoles(); if (name === 'agent') return r.indexOf('agent') >= 0 || r.indexOf('team_leader') >= 0; return r.indexOf(name) >= 0; }
function isDual() { return !!S.tcApi && holdsRole('tc') && holdsRole('agent') && !holdsRole('admin') && !(S.user && S.user.owner); }
function activeRole() { var r = myRoles().filter(function (x) { return x === 'agent' || x === 'tc'; }); if (!r.length) return myRoles()[0] || 'agent'; return r.indexOf(S.asRole) >= 0 ? S.asRole : r[0]; }
function isTC() { if (!S.tcApi || !holdsRole('tc') || holdsRole('admin') || (S.user && S.user.owner)) return false; if (holdsRole('agent')) return activeRole() === 'tc'; return true; }
function dreDigits(v) { var d = String(v || '').replace(/\D/g, '').slice(0, 10); return d.length >= 5 && d.length < 8 ? ('00000000' + d).slice(-8) : d; }
function needsDre(roles) { return !roles || roles.indexOf('agent') >= 0 || roles.indexOf('admin') >= 0; }
/* DRE # is saved with its own call (setUserDre) after create/update; an older backend without it is skipped. */
function saveDre(userId, dre) { return api('setUserDre', { userId: userId, dre: dre }).catch(function (e) { if (/unknown action/i.test(e.message || '')) return null; throw e; }); }
function rolesOf(u) { if (!u) return []; if (window.ENESMA_ROLES) return ENESMA_ROLES.readUserRoles(u); if (u.roles && u.roles.length) { var list = Array.isArray(u.roles) ? u.roles.slice() : String(u.roles).split(','); if ((u.role === 'admin' || u.owner) && list.indexOf('admin') < 0) list.unshift('admin'); return list; } return [u.role === 'tc' ? 'tc' : u.role === 'admin' ? 'admin' : 'agent']; }
var TC_AGR = '<div class="f"><label class="tcagr" style="display:flex;gap:8px;align-items:center"><input type="checkbox" id="tcAgr"> Written TC agreement on file</label></div>';
function roleLabel(u) { var r = rolesOf(u); return r.map(function (x) { return x === 'tc' ? 'Transaction Coordinator' : x === 'admin' ? 'Admin' : x === 'team_leader' ? 'Team Leader' : 'Agent'; }).join(' · '); }
function setRole(r) { S.asRole = r; sessionStorage.setItem('tc_role', r); S.scope = 'personal'; S.filter = ''; S.dash = null; S.txn = null; S.crm = null; if (location.hash && location.hash !== '#/') location.hash = '#/'; else route(); }
var SEARCH_ICON = '<svg viewBox="0 0 24 24"><defs><linearGradient id="sgr" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#EAD59E"/><stop offset="1" stop-color="#D5BE87"/></linearGradient></defs><g fill="none" stroke="url(#sgr)" stroke-width="2.6" stroke-linecap="round"><circle cx="10.5" cy="10.5" r="7"/><path d="M16 16l5 5"/></g></svg>';

/* ---------------- API ---------------- */
function crmWsAction(action) { return /^(crm|msg)/.test(action) && action !== 'msgUnsubscribe'; }
function crmScope() {
  if (!isAdmin() || !S.crmWsApi) return 'personal';
  if (S.crmSide !== 'brokerage' && S.crmSide !== 'personal') {
    try { S.crmSide = localStorage.getItem('tc_crm_side') === 'brokerage' ? 'brokerage' : 'personal'; } catch (e) { S.crmSide = 'personal'; }
  }
  if (S.crmSide !== 'brokerage') return 'personal';
  if (S.crmBucket !== 'recruiting' && S.crmBucket !== 'office') {
    try { S.crmBucket = localStorage.getItem('tc_crm_bucket') === 'recruiting' ? 'recruiting' : 'office'; } catch (e2) { S.crmBucket = 'office'; }
  }
  return S.crmBucket;
}
function crmSide() { return crmScope() === 'personal' ? 'personal' : 'brokerage'; }
function setCrmSide(side, bucket) {
  S.crmSide = side === 'brokerage' ? 'brokerage' : 'personal';
  if (bucket === 'recruiting' || bucket === 'office') S.crmBucket = bucket;
  else if (S.crmBucket !== 'recruiting') S.crmBucket = 'office';
  try { localStorage.setItem('tc_crm_side', S.crmSide); localStorage.setItem('tc_crm_bucket', S.crmBucket || 'office'); } catch (e) { }
  S.crm = null; CRM_UI.sel = {}; CRM_UI.group = ''; CRM_UI.campaign = ''; CRM_UI.q = ''; CRM_UI.status = ''; CRM_UI.type = ''; CRM_UI.tag = '';
  CRM_PICK.cache = {};
  if (S.crmSide === 'brokerage' && S.user) CRM_UI.agentId = S.user.id;
}
function crmWsParams(params) {
  var p = Object.assign({}, params || {});
  if (!p.workspace) p.workspace = crmScope();
  return p;
}
function api(action, params) {
  var body = Object.assign({ action: action, token: S.token }, params || {});
  if (crmWsAction(action) && !body.workspace) body.workspace = (params && params.workspace) || crmScope();
  if (isDual() && action !== 'ping' && action !== 'login') body.asRole = activeRole();   // the server checks every call against this role
  if (DEMO || !CFG.API_URL) {
    if (!DEMO) return Promise.reject(Object.assign(new Error('The Transaction Center backend is not connected yet.'), { code: 'SETUP' }));
    return afterCall(action, loadMock().then(function (m) { return m.call(body); }).then(unwrap));
  }
  return afterCall(action, fetch(CFG.API_URL, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(body), redirect: 'follow', credentials: 'omit', cache: 'no-store' })
    .then(function (r) { if (!r.ok) throw new Error('Server error ' + r.status); return r.json().catch(function () { throw new Error('The server could not finish that request. Try again.'); }); }, function () { throw new Error('Could not reach the server. Check your connection and try again.'); })
    .then(unwrap));
}
/* Demo data (mock.js) is only downloaded in demo mode. */
var mockP = null;
function loadMock() {
  if (window.TC_MOCK) return Promise.resolve(window.TC_MOCK);
  if (!mockP) mockP = new Promise(function (res, rej) {
    var sc = document.createElement('script'); sc.src = 'mock.js?v=62';
    sc.onload = function () { res(window.TC_MOCK); }; sc.onerror = function () { mockP = null; rej(new Error('Could not load the demo.')); };
    document.head.appendChild(sc);
  });
  return mockP;
}
window.TCLoadMock = loadMock;
/* Calls that only read. Any other call (a save, delete, send ...) clears this user's cached pages when it finishes,
   whether it worked or not, so the next page view never starts from pre-save data. Unknown calls count as saves. */
var READ_CALLS = { ping: 1, me: 1, dashboard: 1, search: 1, getTransaction: 1, getPreferredPartners: 1, cdaGet: 1, cdaLookupAgent: 1, reviewQueue: 1, purgeQueue: 1, listUsers: 1, listPeople: 1, listTeams: 1, getGoals: 1, crmBoot: 1, crmGetClient: 1, crmImportPreview: 1, crmCampaignBoot: 1, crmCampaignGet: 1, crmCampaignMembers: 1, msgBoot: 1, msgClient: 1, msgPreview: 1, msgCampaign: 1, getListingAlerts: 1, searchListingAlertMatches: 1, previewListingAlert: 1, getListingFavorites: 1, ebLoad: 1, mebLoad: 1, getFile: 1, getFileChunk: 1, ebGetReceipt: 1, mebGetReceipt: 1, ebCdaPending: 1, ebDeposits: 1 };
function afterCall(action, p) {
  if (READ_CALLS[action]) return p;
  LC.wrote();
  return p.then(function (d) { LC.wrote(); return d; }, function (e) { LC.wrote(); throw e; });
}

/* ---------------- fast loading: display-only page cache ----------------
   A page first draws the copy this browser last saw (same user, same role), greyed out with every button and field
   inside the page switched off, then ALWAYS asks the server and redraws with the fresh answer. Nothing can be saved
   from the cached copy. Saves clear the cache (afterCall); sign-out and any expired/disabled session clear it all
   (signOutLocal). Copies older than 24 h are ignored. Nothing is cached in demo mode. */
var LC = {
  P: 'tcc:', V: '1', MAX: 24 * 60 * 60 * 1000, gen: 0,
  on: function () { try { return !DEMO && !!window.localStorage; } catch (e) { return false; } },
  key: function (k) { return S.user && S.user.id ? this.P + S.user.id + ':' + this.V + ':' + activeRole() + ':' + k : ''; },
  get: function (k) {
    var key = this.on() && this.key(k); if (!key) return null;
    try { var v = JSON.parse(localStorage.getItem(key) || 'null'); return v && Date.now() - v.t < this.MAX ? v.d : null; } catch (e) { return null; }
  },
  set: function (k, d, gen) {
    if (gen !== undefined && gen !== this.gen) return;   // a save happened while this was loading
    var key = this.on() && this.key(k); if (!key || d == null) return;
    try { localStorage.setItem(key, JSON.stringify({ t: Date.now(), d: d })); } catch (e) { this.clear(this.P + S.user.id + ':'); }
  },
  wrote: function () { this.gen++; if (S.user && S.user.id) this.clear(this.P + S.user.id + ':'); },
  clear: function (prefix) {
    try {
      prefix = prefix || this.P; var ks = [], i, k;
      for (i = 0; i < localStorage.length; i++) { k = localStorage.key(i); if (k && k.indexOf(prefix) === 0) ks.push(k); }
      ks.forEach(function (x) { localStorage.removeItem(x); });
    } catch (e) { /* storage blocked: nothing cached */ }
  }
};
/* Last signed-in user + backend features, tied to this session token (a one-way fingerprint, never the token). */
function tokFp(t) { var h1 = 0xdeadbeef, h2 = 0x41c6ce57, i, c; t = String(t || ''); for (i = 0; i < t.length; i++) { c = t.charCodeAt(i); h1 = Math.imul(h1 ^ c, 2654435761); h2 = Math.imul(h2 ^ c, 1597334677); } h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909); h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909); return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36); }
var BOOT = {
  K: 'tcc:boot',
  get: function () {
    if (!LC.on() || !S.token) return null;
    try { var v = JSON.parse(localStorage.getItem(this.K) || 'null'); return v && v.fp === tokFp(S.token) && Date.now() - v.t < LC.MAX && v.user && v.feat ? v : null; } catch (e) { return null; }
  },
  set: function (user, feat) { if (!LC.on() || !S.token || !user) return; try { localStorage.setItem(this.K, JSON.stringify({ t: Date.now(), fp: tokFp(S.token), user: user, feat: feat || null })); } catch (e) { } }
};
/* While a cached copy shows, the page (not the header) is locked: fields and buttons disabled, and clicks, typing and
   submits inside it are stopped, except plain links to another page. */
var STALE = {
  on: false,
  lock: function () {
    var m = qs('#app main'); if (!m) return;
    this.on = true; m.classList.add('tc-stale'); m.setAttribute('aria-busy', 'true');
    qsa('button, input, select, textarea', m).forEach(function (el) { el.disabled = true; });
    var b = document.createElement('div'); b.className = 'stalebar'; b.setAttribute('role', 'status'); b.innerHTML = '<span class="spin"></span>Updating…'; m.insertBefore(b, m.firstChild);
  },
  off: function () { this.on = false; }
};
['click', 'submit', 'change', 'input', 'keydown'].forEach(function (type) {
  document.addEventListener(type, function (e) {
    if (!STALE.on) return;
    var m = qs('#app main'); if (!m || !m.contains(e.target)) return;
    var a = e.target.closest && e.target.closest('a[href]');
    if (a && !a.id && /^#\//.test(a.getAttribute('href') || '') && (type === 'click' || type === 'keydown')) return;
    if (type === 'keydown' && e.key !== 'Enter' && e.key !== ' ') return;
    e.preventDefault(); e.stopPropagation();
  }, true);
});
/* Stale-while-revalidate for one page. o: { get() cached or null, put(fresh), fetch() promise, draw(data, stale), active } */
var NAVSEQ = 0;
function swr(o) {
  var my = ++NAVSEQ, gen = LC.gen, cached = null, shown = false;
  try { cached = o.get ? o.get() : null; } catch (e) { cached = null; }
  if (cached) {
    try { o.draw(cached, true); STALE.lock(); shown = true; }
    catch (e) { STALE.off(); shown = false; }
  }
  if (!shown && o.active) loading(o.active);
  return o.fetch().then(function (d) {
    if (o.put && gen === LC.gen) o.put(d, gen);
    if (my !== NAVSEQ) return;
    STALE.off();
    if (shown) page.keepScroll = true;
    o.draw(d, false);
  }).catch(function (e) { if (my !== NAVSEQ) return; STALE.off(); if ((e && e.code === 'AUTH') || !S.user) return; failView(o.active || 'dash', e); });   // AUTH: already signed out to the sign-in page
}
function unwrap(res) {
  if (res && res.ok) return res.data;
  var e = new Error((res && res.error) || 'Something went wrong.'); e.code = res && res.code; e.fields = res && res.fields;
  if (e.code === 'AUTH') { signOutLocal(); render(); }
  if (e.code === 'MUST_CHANGE' && S.user) { S.user.mustChange = true; render(); }
  throw e;
}
/* The session token lives in sessionStorage (cleared when the tab closes) and, for Hub / E-Sign single sign-on, in an
   enesma_sso cookie (Domain=.enesmarealty.com, 24h). It is never stored in localStorage or a URL. The cookie is JS-readable
   because the Apps Script API receives the token in the POST body. enesma_dt is a 30-day trusted-device token and is kept
   across sign-out so the next login on this browser can skip the emailed code. */
function cookieDomain() {
  return /(^|\.)enesmarealty\.com$/.test(location.hostname) ? '; Domain=.enesmarealty.com' : '';
}
function getCookie(n) {
  var m = document.cookie.match(new RegExp('(?:^|; )' + n.replace(/[-[\]{}()*+?.,\\^$|#\s]/g, '\\$&') + '=([^;]*)'));
  return m ? decodeURIComponent(m[1]) : '';
}
function setCookie(n, v, maxAge) {
  var secure = location.protocol === 'https:' ? '; Secure' : '';
  document.cookie = n + '=' + encodeURIComponent(v) + '; Path=/; Max-Age=' + maxAge + '; SameSite=Lax' + secure + cookieDomain();
}
function clearCookie(n) {
  document.cookie = n + '=; Path=/; Max-Age=0; SameSite=Lax' + (location.protocol === 'https:' ? '; Secure' : '') + cookieDomain();
}
var SESSION_TOKEN_TTL = 30 * 24 * 60 * 60;
var DEVICE_TOKEN_TTL = 90 * 24 * 60 * 60;
function getDeviceToken() {
  var tok = getCookie('enesma_dt') || '';
  if (tok) return tok;
  try { tok = localStorage.getItem('enesma_dt') || ''; } catch (e) { tok = ''; }
  if (tok) setCookie('enesma_dt', tok, DEVICE_TOKEN_TTL);
  return tok;
}
function saveDeviceToken(tok) {
  tok = String(tok || '').trim();
  if (!tok) return;
  setCookie('enesma_dt', tok, DEVICE_TOKEN_TTL);
  try { localStorage.setItem('enesma_dt', tok); } catch (e) { }
}
function refreshDeviceToken() {
  var tok = getDeviceToken();
  if (tok) saveDeviceToken(tok);
  return tok;
}
function storeToken(tok) {
  S.token = tok;
  sessionStorage.removeItem('tc_t');
  try { localStorage.removeItem('tc_t'); } catch (e) { /* clean up tokens saved by older versions */ }
  if (tok) {
    sessionStorage.setItem('tc_t', tok);
    try { localStorage.setItem('enesma_sso', tok); } catch (e) { }
    setCookie('enesma_sso', tok, SESSION_TOKEN_TTL);
  } else {
    try { localStorage.removeItem('enesma_sso'); } catch (e) { }
    clearCookie('enesma_sso');
  }
}
function finishLogin(d) {
  if (!d || !d.token) throw new Error('Sign-in did not complete. Please try again.');
  if (d.deviceToken) saveDeviceToken(d.deviceToken);
  else refreshDeviceToken();
  storeToken(d.token); S.user = d.user; BOOT.set(d.user, S.pingData); render();
}
function signOutLocal() { LC.clear(); STALE.off(); storeToken(null); S.user = null; S.crm = null; CRM_UI.agentId = null; S.dash = null; S.txn = null; S.asRole = ''; sessionStorage.removeItem('tc_role'); }

/* ---------------- intake definitions ---------------- */
var TYPES = [
  { k: 'listing', l: 'Listing', d: 'Seller listing agreement' },
  { k: 'purchase', l: 'Purchase', d: 'Accepted offer / escrow' },
  { k: 'lease_listing', l: 'Lease Listing', d: 'Property listed for rent' },
  { k: 'lease', l: 'Lease', d: 'Signed lease' },
  { k: 'referral', l: 'Referral', d: 'Client referred out' }
];
var TYPE_LABEL = { listing: 'Listing', purchase: 'Purchase', lease_listing: 'Lease Listing', lease: 'Lease', referral: 'Referral' };
var PROP_TYPES = ['Single Family', 'Condo', 'Townhome', '2-4 Units', '5+ Units', 'Manufactured Home (on land)', 'Manufactured Home (in a park)', 'Land', 'Commercial'];
var PROPERTY = [
  { k: 'address', l: 'Street address', r: 1, w: 2 }, { k: 'unit', l: 'Apt / Unit # (Optional)' }, { k: 'city', l: 'City', r: 1 }, { k: 'state', l: 'State', ph: 'CA' }, { k: 'zip', l: 'ZIP', r: 1 },
  { k: 'apn', l: 'APN' }, { k: 'propertyType', l: 'Property type', opts: PROP_TYPES }, { k: 'yearBuilt', l: 'Year built', t: 'number' }, { k: 'mlsNumber', l: 'MLS #' }
];
var F = {
  listing: [
    { h: 'Property' }].concat(PROPERTY).concat([
    { h: 'Listing Agreement' },
    { k: 'listingDate', l: 'Listing contract date', t: 'date', r: 1 }, { k: 'expirationDate', l: 'Expiration date', t: 'date', r: 1 },
    { k: 'listPrice', l: 'List price', t: 'money', r: 1 }, { k: 'listingCommission', l: 'Listing Agent Commission', r: 1, comm: 1 },
    { k: 'buyerBrokerComp', l: "Buyer's Agent Commission", comm: 1 }, { k: 'occupancy', l: 'Occupancy', opts: ['Owner occupied', 'Tenant occupied', 'Vacant'] },
    { h: 'Sellers' }, { k: 'sellers', l: 'Sellers', people: 1, r: 1 },
    { h: 'Notes' }, { k: 'notes', l: 'Notes for the office', ta: 1, w: 3 }]),
  purchase: [
    { h: 'Who We Represent' }, { k: 'side', l: 'We represent', r: 1, radio: [['buyer', 'Buyer'], ['seller', 'Seller'], ['both', 'Both Sides']], w: 3 },
    { h: 'Property' }].concat(PROPERTY).concat([
    { h: 'Contract' },
    { k: 'contractDate', l: 'Contract (acceptance) date', t: 'date', r: 1 }, { k: 'estCloseDate', l: 'Estimated close of escrow', t: 'date', r: 1 },
    { k: 'purchasePrice', l: 'Purchase price', t: 'money', r: 1 }, { k: 'emdAmount', l: 'Earnest money deposit', t: 'money', r: 1 },
    { k: 'listingCommission', l: 'Listing Agent Commission', comm: 1 }, { k: 'buyerBrokerComp', l: "Buyer's Agent Commission", comm: 1 },
    { k: 'financing', l: 'Financing', opts: ['Conventional', 'FHA', 'VA', 'Cash', 'Other'] },
    { h: 'Buyers' }, { k: 'buyers', l: 'Buyers', people: 1, r: 1 },
    { h: 'Sellers' }, { k: 'sellers', l: 'Sellers', people: 1, r: 1 },
    { h: 'Other Agent' },
    { k: 'otherAgentName', l: 'Agent name', r: 1, oa: 1 }, { k: 'otherAgentBrokerage', l: 'Company', r: 1, oa: 1 }, { k: 'otherAgentDre', l: 'DRE # (Optional)' },
    { k: 'otherAgentPhone', l: 'Phone (Optional)', t: 'tel' }, { k: 'otherAgentEmail', l: 'Email (Optional)', t: 'email' },
    { h: 'Escrow' },
    { k: 'escrowCompany', l: 'Escrow company', r: 1 }, { k: 'escrowNumber', l: 'Escrow #' },
    { k: 'escrowOfficerName', l: 'Escrow officer name' }, { k: 'escrowPhone', l: 'Escrow phone', t: 'tel' }, { k: 'escrowEmail', l: 'Escrow email', t: 'email' },
    { h: 'Title' },
    { k: 'titleCompany', l: 'Title company' }, { k: 'titleOfficerName', l: 'Title officer name' }, { k: 'titlePhone', l: 'Title phone', t: 'tel' }, { k: 'titleEmail', l: 'Title email', t: 'email' },
    { h: 'Lender' },
    { k: 'lender', l: 'Lender (company)' }, { k: 'loanOfficerName', l: 'Loan officer name' }, { k: 'lenderPhone', l: 'Lender phone', t: 'tel' }, { k: 'lenderEmail', l: 'Lender email', t: 'email' },
    { h: 'Notes' }, { k: 'notes', l: 'Notes for the office', ta: 1, w: 3 }]),
  lease_listing: [
    { h: 'Property' }].concat(PROPERTY).concat([
    { h: 'Lease Listing Agreement' },
    { k: 'listingDate', l: 'Listing contract date', t: 'date', r: 1 }, { k: 'expirationDate', l: 'Expiration date', t: 'date', r: 1 },
    { k: 'monthlyRent', l: 'Monthly rent', t: 'money', r: 1 }, { k: 'listingCommission', l: 'Listing Agent Commission', r: 1, comm: 1 },
    { k: 'buyerBrokerComp', l: "Buyer's Agent Commission", comm: 1 },
    { h: 'Landlords' }, { k: 'landlords', l: 'Landlords', people: 1, r: 1 },
    { h: 'Notes' }, { k: 'notes', l: 'Notes for the office', ta: 1, w: 3 }]),
  lease: [
    { h: 'Who We Represent' }, { k: 'side', l: 'We represent', r: 1, radio: [['tenant', 'Tenant'], ['landlord', 'Landlord'], ['both', 'Both Sides']], w: 3 },
    { h: 'Property' }].concat(PROPERTY).concat([
    { h: 'Lease' },
    { k: 'leaseStart', l: 'Lease start', t: 'date', r: 1 }, { k: 'leaseEnd', l: 'Lease end', t: 'date' },
    { k: 'monthlyRent', l: 'Monthly rent', t: 'money', r: 1 }, { k: 'securityDeposit', l: 'Security deposit', t: 'money' },
    { k: 'listingCommission', l: 'Listing Agent Commission', comm: 1 }, { k: 'buyerBrokerComp', l: "Buyer's Agent Commission", comm: 1 },
    { h: 'Landlords' }, { k: 'landlords', l: 'Landlords', people: 1, r: 1 },
    { h: 'Tenants' }, { k: 'tenants', l: 'Tenants', people: 1, r: 1 },
    { h: 'Other Agent' },
    { k: 'otherAgentName', l: 'Agent name', r: 1, oa: 1 }, { k: 'otherAgentBrokerage', l: 'Company', r: 1, oa: 1 }, { k: 'otherAgentDre', l: 'DRE # (Optional)' },
    { k: 'otherAgentPhone', l: 'Phone (Optional)', t: 'tel' }, { k: 'otherAgentEmail', l: 'Email (Optional)', t: 'email' },
    { h: 'Notes' }, { k: 'notes', l: 'Notes for the office', ta: 1, w: 3 }]),
  referral: [
    { h: 'Referral' },
    { k: 'clientName', l: 'Client name', r: 1 }, { k: 'clientPhone', l: 'Client phone', t: 'tel' }, { k: 'clientEmail', l: 'Client email', t: 'email' },
    { k: 'referredTo', l: 'Referred to (Agent · Brokerage)', r: 1, w: 2 }, { k: 'referralFee', l: 'Referral fee', r: 1, comm: 1 },
    { k: 'location', l: 'Area / location', r: 1 }, { k: 'expectedClose', l: 'Expected close', t: 'date' }, { k: 'referralSide', l: 'Client is', opts: ['Buyer', 'Seller', 'Tenant', 'Landlord'] },
    { h: 'Notes' }, { k: 'notes', l: 'Notes for the office', ta: 1, w: 3 }]
};

/* Commission inputs: number + %/$ toggle. Stored as <k> = number, <k>Type = 'percent' | 'amount'.
   The represented side is required (seller/landlord -> listing, buyer/tenant -> buyer, both -> both). */
function commType(v, ty) { return ty === 'amount' || ty === 'percent' ? ty : (/\$/.test(String(v || '')) ? 'amount' : 'percent'); }
function moneyCents(n) { return '$' + Number(n).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); }
function commPrice(ii) {
  ii = ii || {};
  function n(v) { var x = Number(String(v == null ? '' : v).replace(/[$,\s]/g, '')); return isFinite(x) && x ? x : 0; }
  return n(ii.finalPrice) || n(ii.purchasePrice) || n(ii.listPrice) || n(ii.monthlyRent);
}
function fmtComm(v, ty, ii) {
  if (v === undefined || v === null || String(v).trim() === '') return '';
  var n = String(v).replace(/[$,%\s]/g, '');
  if (!/^\d+(\.\d+)?$/.test(n)) return String(v);
  if (commType(v, ty) === 'amount') return moneyCents(n);
  var shown = String(Number(n)), price = ii ? commPrice(ii) : 0;
  if (!price) return shown + '%';
  return shown + '% · ' + moneyCents(Math.round((price * Number(n) / 100) * 100) / 100);
}
function formSide(root) {
  var c = root.querySelector('.f[data-k="side"] input:checked');
  if (c && c.value) return c.value;
  var ds = root.getAttribute('data-side') || '';
  if (ds) return ds;
  var ty = root.getAttribute('data-type') || '';
  if (ty === 'listing') return 'seller';
  if (ty === 'lease_listing') return 'landlord';
  return '';
}
function syncCommReq(root) {
  var side = formSide(root);
  var req = { listingCommission: side === 'seller' || side === 'landlord' || side === 'both', buyerBrokerComp: side === 'buyer' || side === 'tenant' || side === 'both' };
  ['listingCommission', 'buyerBrokerComp'].forEach(function (k) {
    var el = root.querySelector('.f[data-k="' + k + '"]');
    if (!el) return;
    var on = !!req[k];
    el.setAttribute('data-r', on ? '1' : '');
    var lab = el.querySelector('label');
    if (!lab) return;
    var star = lab.querySelector('.req');
    if (on && !star) lab.insertAdjacentHTML('beforeend', ' <span class="req">*</span>');
    if (!on && star) star.remove();
  });
}
/* Old files stored one commission. Show it on the represented side until the agent saves the new fields.
   Both sides keep that single number on the listing field so it is not added twice. */
function withSideCommission(ii, side, type) {
  var o = {}; Object.keys(ii || {}).forEach(function (k) { o[k] = ii[k]; });
  var legacy = o.commission;
  if (legacy === undefined || legacy === null || String(legacy).trim() === '') return o;
  var sd = side || (type === 'listing' ? 'seller' : type === 'lease_listing' ? 'landlord' : '');
  function empty(k) { return o[k] === undefined || o[k] === null || String(o[k]).trim() === ''; }
  function take(k) { if (!empty(k)) return; o[k] = legacy; if (!o[k + 'Type'] && o.commissionType) o[k + 'Type'] = o.commissionType; }
  if (sd === 'seller' || sd === 'landlord' || sd === 'both') take('listingCommission');
  if (sd === 'buyer' || sd === 'tenant') take('buyerBrokerComp');
  return o;
}
function mirrorSideCommission(out, side) {
  var key = (side === 'buyer' || side === 'tenant') ? 'buyerBrokerComp' : (side === 'seller' || side === 'landlord' || side === 'both') ? 'listingCommission' : '';
  if (!key || !Object.prototype.hasOwnProperty.call(out, key)) return;
  var v = out[key];
  if (v === undefined || v === null || String(v).trim() === '') return;
  out.commission = v;
  out.commissionType = out[key + 'Type'] === 'amount' ? 'amount' : 'percent';
}
function fieldHtml(f, v, pre, all) {
  var id = (pre || 'f') + '_' + f.k, req = f.r ? ' <span class="req">*</span>' : '';
  var cls = 'f' + (f.w === 2 ? ' w2' : f.w === 3 ? ' w3' : '');
  if (f.comm) {
    var ty = commType(v, (all || {})[f.k + 'Type']), num = String(v == null ? '' : v).replace(/[$,%\s]/g, '');
    return '<div class="' + cls + '" data-k="' + f.k + '" data-r="' + (f.r ? 1 : '') + '" data-comm="1"><label for="' + id + '">' + h(f.l) + req + '</label><div class="comm"><input id="' + id + '" type="text" inputmode="decimal" placeholder="' + (ty === 'amount' ? 'Amount' : 'Rate') + '" value="' + h(num) + '">' +
      '<div class="seg" role="radiogroup" aria-label="' + h(f.l) + ' unit">' + [['percent', '%'], ['amount', '$']].map(function (o) {
        return '<label class="' + (ty === o[0] ? 'on' : '') + '" title="' + (o[0] === 'percent' ? 'Percent' : 'Dollar amount') + '"><input type="radio" name="' + id + '_ty" value="' + o[0] + '"' + (ty === o[0] ? ' checked' : '') + '>' + o[1] + '</label>';
      }).join('') + '</div></div></div>';
  }
  if (f.people) {
    var arr = (v && v.length) ? v : [{}];
    return '<div class="f w3 people" data-k="' + f.k + '" data-r="' + (f.r ? 1 : '') + '"><label>' + h(f.l) + req + ' · Name, phone, email</label><div class="plist">' +
      arr.map(personRow).join('') + '</div><div><button type="button" class="link addp">+ Add Another</button></div></div>';
  }
  if (f.radio) {
    return '<div class="' + cls + '" data-k="' + f.k + '" data-r="' + (f.r ? 1 : '') + '"><label>' + h(f.l) + req + '</label><div class="radios">' + f.radio.map(function (o) {
      return '<label class="' + (v === o[0] ? 'on' : '') + '"><input type="radio" name="' + id + '" value="' + o[0] + '"' + (v === o[0] ? ' checked' : '') + '> ' + h(o[1]) + '</label>';
    }).join('') + '</div></div>';
  }
  var inner;
  if (f.opts) inner = '<select id="' + id + '"><option value="">Select…</option>' + f.opts.map(function (o) { return '<option' + (v === o ? ' selected' : '') + '>' + h(o) + '</option>'; }).join('') + '</select>';
  else if (f.ta) inner = '<textarea id="' + id + '">' + h(v) + '</textarea>';
  else {
    var t = f.t === 'money' ? 'text' : (f.t || 'text');
    inner = '<input id="' + id + '" type="' + t + '"' + (f.t === 'money' ? ' inputmode="decimal" placeholder="$"' : '') + (f.ph ? ' placeholder="' + h(f.ph) + '"' : '') + ' value="' + h(v) + '"' + (f.k === 'zip' ? ' inputmode="numeric" maxlength="10"' : '') + '>';
  }
  if (f.k === 'escrowCompany' || f.k === 'lender' || f.k === 'loanOfficerName') {
    inner = inner.replace('<input ', '<input autocomplete="off" ');
    inner = '<div class="acwrap">' + inner + (f.k === 'lender' ? '<div class="lend-picks">' + partnerPills('lender') + '</div>' : '') + '<div class="acdrop hidden" role="listbox"></div></div>';
  }
  if (f.k === 'escrowCompany') inner = '<div class="escrow-pick"><div class="escrow-picks">' + partnerPills('escrow') + '</div>' + inner + '</div>';
  return '<div class="' + cls + '" data-k="' + f.k + '" data-r="' + (f.r ? 1 : '') + '"' + (f.oa ? ' data-oa="1"' : '') + '><label for="' + id + '">' + h(f.l) + req + '</label>' + inner + '</div>';
}
var DEFAULT_PARTNERS = [
  { id: 'escrow-safeguard', type: 'escrow', company: 'Safeguard Escrow', contact_name: '', phone: '(909) 966-4488', email: 'team@safeguardescrowinc.com', nmls: '', aliases: 'safeguard,safe guard,sage guard,safeguardescrow', active: true },
  { id: 'lender-eileen-mirabal', type: 'lender', company: 'Exclusive Mortgage Company', contact_name: 'Eileen Mirabal', phone: '714-362-6087', email: 'eileen@yourlendingteam.net', nmls: '1587467', aliases: 'eileen,mirabal,yourlendingteam', active: true },
  { id: 'lender-mike-berrios', type: 'lender', company: 'Integrity Home Finance', contact_name: 'Mike Berrios', phone: '909-841-3843', email: 'berriosteam@ihfloans.com', nmls: '155795', aliases: 'mike,berrios,integrity,ihfloans', active: true },
  { id: 'lender-enrique-esparza', type: 'lender', company: 'Exclusive Mortgage Company', contact_name: 'Enrique Esparza', phone: '', email: 'loansbyenrique@gmail.com', nmls: '', aliases: 'enrique,esparza,loansbyenrique', active: true }
];
function partnerActive(p) {
  if (!p) return false;
  if (p.active === false || p.active === 0 || p.active === '0' || p.active === 'false') return false;
  return true;
}
function partnerList() {
  var list = Array.isArray(S.preferredPartners) ? S.preferredPartners : DEFAULT_PARTNERS;
  return list.filter(partnerActive);
}
function partnersOf(type) {
  return partnerList().filter(function (p) { return String(p.type || '').toLowerCase() === type; });
}
function partnerPills(type) {
  return partnersOf(type).map(function (p) {
    var label = type === 'lender' ? (p.contact_name || p.company) : p.company;
    return '<button type="button" class="ub ' + (type === 'escrow' ? 'sgEsc' : 'lendPick') + '" data-partner="' + h(p.id) + '">' + h(label) + '</button>';
  }).join('');
}
function loadPreferredPartners() {
  return api('getPreferredPartners').then(function (d) {
    S.preferredPartners = d && Array.isArray(d.partners) ? d.partners : DEFAULT_PARTNERS.slice();
    return S.preferredPartners;
  }, function () {
    S.preferredPartners = DEFAULT_PARTNERS.slice();
    return S.preferredPartners;
  });
}
function partnerById(id) {
  return partnerList().filter(function (p) { return p.id === id; })[0] || null;
}
function setFieldInput(root, key, value) {
  var el = root.querySelector('.f[data-k="' + key + '"] input');
  if (el) el.value = value;
}
function fillEscrowPartner(root, id) {
  var p = partnerById(id);
  if (!p) return;
  setFieldInput(root, 'escrowCompany', p.company || '');
  setFieldInput(root, 'escrowPhone', p.phone || '');
  setFieldInput(root, 'escrowEmail', p.email || '');
  if (p.contact_name) setFieldInput(root, 'escrowOfficerName', p.contact_name);
}
function fillLenderPartner(root, id) {
  var p = partnerById(id);
  if (!p) return;
  setFieldInput(root, 'lender', p.company || '');
  setFieldInput(root, 'loanOfficerName', p.contact_name || '');
  if (p.phone) setFieldInput(root, 'lenderPhone', p.phone);
  if (p.email) setFieldInput(root, 'lenderEmail', p.email);
}
function partnerHay(p) {
  return [p.company, p.contact_name, p.email, p.phone, p.aliases, p.nmls].join(' ').toLowerCase();
}
function partnerMatches(type, q) {
  q = String(q || '').trim().toLowerCase();
  if (!q) return [];
  return partnersOf(type).filter(function (p) { return partnerHay(p).indexOf(q) >= 0; });
}
function closeAc(root) {
  qsa('.acdrop', root).forEach(function (d) { d.classList.add('hidden'); d.innerHTML = ''; });
}
function showAc(input, html) {
  var wrap = input.closest('.acwrap');
  var drop = wrap && wrap.querySelector('.acdrop');
  if (!drop) return;
  if (!html) { drop.classList.add('hidden'); drop.innerHTML = ''; return; }
  drop.innerHTML = html;
  drop.classList.remove('hidden');
}
function refreshAc(root, input) {
  var field = input.closest('.f'), key = field && field.getAttribute('data-k');
  if (key === 'escrowCompany') {
    showAc(input, partnerMatches('escrow', input.value).map(function (p, i) {
      return '<button type="button" class="acitem' + (i === 0 ? ' on' : '') + '" data-partner="' + h(p.id) + '" data-kind="escrow"><b>' + h(p.company) + '</b><small>' + h([p.phone, p.email].filter(Boolean).join(' · ')) + '</small></button>';
    }).join(''));
    return;
  }
  if (key === 'lender' || key === 'loanOfficerName') {
    showAc(input, partnerMatches('lender', input.value).map(function (p, i) {
      return '<button type="button" class="acitem' + (i === 0 ? ' on' : '') + '" data-partner="' + h(p.id) + '" data-kind="lender"><b>' + h(p.contact_name || p.company) + '</b><small>' + h([p.company, p.phone, p.email].filter(Boolean).join(' · ')) + '</small></button>';
    }).join(''));
  }
}
function personRow(p) {
  p = p || {};
  return '<div class="prow"><input type="text" placeholder="Full name" value="' + h(p.name) + '" data-p="name"><input type="tel" placeholder="Phone" value="' + h(p.phone) + '" data-p="phone"><input type="email" placeholder="Email" value="' + h(p.email) + '" data-p="email"><button type="button" class="x" title="Remove">×</button></div>';
}
function formHtml(type, intake, pre, skip) {
  var out = '', open = false;
  F[type].forEach(function (f) {
    if (skip && skip[f.k]) return;
    if (f.h) { if (open) out += '</div></div>'; var oh = f.h === 'Other Agent'; out += '<div class="card gb" data-h="' + h(f.h) + '"><h3' + (oh ? ' class="oah"' : '') + '>' + h(oh ? oaLabel(type, (intake || {}).side) : f.h) + '</h3><div class="fgrid">'; open = true; return; }
    out += fieldHtml(f, (intake || {})[f.k], pre, intake);
  });
  if (open) out += '</div></div>';
  return out.replace(/<div class="card gb" data-h="[^"]*"><h3>[^<]*<\/h3><div class="fgrid"><\/div><\/div>/g, '');
}
function wireForm(root) {
  if (qs('.oah', root)) oaRelabel(root);
  syncCommReq(root);
  root.addEventListener('change', function (e) { if (e.target.closest && e.target.closest('.f[data-k="side"]')) { oaRelabel(root); syncCommReq(root); } });
  root.addEventListener('click', function (e) {
    if (e.target.classList.contains('addp')) { var l = e.target.closest('.people').querySelector('.plist'); l.insertAdjacentHTML('beforeend', personRow()); }
    if (e.target.classList.contains('x') && e.target.closest('.prow')) { var pl = e.target.closest('.plist'); if (pl.children.length > 1) e.target.closest('.prow').remove(); else qsa('input', e.target.closest('.prow')).forEach(function (i) { i.value = ''; }); }
    var pick = e.target.closest('.sgEsc,.lendPick');
    if (pick) {
      if (pick.classList.contains('sgEsc')) fillEscrowPartner(root, pick.getAttribute('data-partner'));
      else fillLenderPartner(root, pick.getAttribute('data-partner'));
      closeAc(root);
    }
    var ac = e.target.closest('.acitem');
    if (ac) {
      if (ac.getAttribute('data-kind') === 'escrow') fillEscrowPartner(root, ac.getAttribute('data-partner'));
      else fillLenderPartner(root, ac.getAttribute('data-partner'));
      closeAc(root);
    }
  });
  function acInput(el) {
    if (!el || el.tagName !== 'INPUT') return false;
    var field = el.closest('.f'), key = field && field.getAttribute('data-k');
    return key === 'escrowCompany' || key === 'lender' || key === 'loanOfficerName';
  }
  root.addEventListener('input', function (e) {
    if (acInput(e.target)) refreshAc(root, e.target);
  });
  root.addEventListener('keydown', function (e) {
    if (!acInput(e.target)) return;
    var drop = e.target.closest('.acwrap') && e.target.closest('.acwrap').querySelector('.acdrop');
    if (!drop || drop.classList.contains('hidden')) return;
    var items = qsa('.acitem', drop), on = drop.querySelector('.acitem.on') || items[0], idx = items.indexOf(on);
    if (e.key === 'Escape') { closeAc(root); return; }
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      if (!items.length) return;
      idx = e.key === 'ArrowDown' ? Math.min(items.length - 1, idx + 1) : Math.max(0, idx - 1);
      items.forEach(function (x) { x.classList.remove('on'); });
      items[idx].classList.add('on');
      return;
    }
    if (e.key === 'Enter' && on) {
      e.preventDefault();
      if (on.getAttribute('data-kind') === 'escrow') fillEscrowPartner(root, on.getAttribute('data-partner'));
      else fillLenderPartner(root, on.getAttribute('data-partner'));
      closeAc(root);
    }
  });
  root.addEventListener('focusout', function (e) {
    setTimeout(function () { if (!root.contains(document.activeElement)) closeAc(root); }, 120);
  });
  root.addEventListener('change', function (e) {
    if (e.target.type === 'radio') qsa('label', e.target.closest('.radios,.seg')).forEach(function (l) { l.classList.toggle('on', l.contains(e.target)); });
    if (e.target.type === 'radio' && e.target.closest('.seg')) { var ci = qs('input[type=text]', e.target.closest('.comm')); if (ci) ci.placeholder = e.target.value === 'amount' ? 'Amount' : 'Rate'; }
  });
}
/* Other Agent: required unless we represent both sides. Legacy free-text 'otherAgent' (name · brokerage · phone) prefills the new keys. */
function oaBoth(root) { var c = root.querySelector('.f[data-k="side"] input:checked'); var sd = c ? c.value : (root.getAttribute('data-side') || ''); return sd === 'both'; }
/* 1.5.0: agents are always titled by role, "Listing Agent" or "Buyer's Agent" (never "Agent" / "Other Agent").
   Leases use the same two titles (tenant's agent = Buyer's Agent). The other side's agent stays mandatory. */
function oaLabel(type, side) {
  if (side === 'buyer' || side === 'tenant') return 'Listing Agent';
  if (side === 'seller' || side === 'landlord') return "Buyer's Agent";
  return "Listing Agent / Buyer's Agent";
}
function agentRole(t) {
  var ty = t.type, sd = t.side;
  if (ty === 'listing' || ty === 'lease_listing') return 'Listing Agent';
  if (ty === 'purchase' || ty === 'lease') return sd === 'both' ? "Listing & Buyer's Agent" : (sd === 'seller' || sd === 'landlord') ? 'Listing Agent' : "Buyer's Agent";
  return 'Referring Agent';
}
function oaRelabel(root) {
  var c = root.querySelector('.f[data-k="side"] input:checked'), sd = c ? c.value : (root.getAttribute('data-side') || ''), lb = oaLabel(root.getAttribute('data-type') || '', sd);
  qsa('.oah', root).forEach(function (x) { x.textContent = lb; });
  qsa('.f[data-k="otherAgentName"] > label', root).forEach(function (x) { var r = qs('.req', x); x.textContent = lb.replace(/ \/ .*/, '') + ' name'; if (r) { x.appendChild(document.createTextNode(' ')); x.appendChild(r); } });
}
function oaLegacy(ii) {
  var o = {}; Object.keys(ii || {}).forEach(function (k) { o[k] = ii[k]; });
  if (o.otherAgent && !o.otherAgentName && !o.otherAgentBrokerage) {
    var parts = String(o.otherAgent).split(/\s*[·,|\/]\s*|\s+-\s+/).filter(Boolean);
    o.otherAgentName = parts[0] || ''; o.otherAgentBrokerage = parts[1] || '';
    parts.slice(2).forEach(function (x) { if (/@/.test(x)) o.otherAgentEmail = o.otherAgentEmail || x; else if (/\d{3}/.test(x)) o.otherAgentPhone = o.otherAgentPhone || x; });
  }
  return o;
}
function splitParty(s) {
  var name = '', phone = '', email = '';
  String(s || '').split(/\s*[·|]\s*/).forEach(function (p) {
    p = p.trim(); if (!p) return;
    if (/@/.test(p)) { if (!email) email = p; }
    else if (p.replace(/\D/g, '').length >= 7) { if (!phone) phone = p; }
    else if (!name) name = p;
  });
  return { name: name, phone: phone, email: email };
}
function partyIntake(ii) {
  var o = oaLegacy(ii);
  if (!o.escrowOfficerName && o.escrowOfficer) { var e = splitParty(o.escrowOfficer); o.escrowOfficerName = e.name; if (!o.escrowPhone) o.escrowPhone = e.phone; if (!o.escrowEmail) o.escrowEmail = e.email; }
  if (!o.titleOfficerName && o.titleOfficer) { var t = splitParty(o.titleOfficer); o.titleOfficerName = t.name; if (!o.titlePhone) o.titlePhone = t.phone; if (!o.titleEmail) o.titleEmail = t.email; }
  if (!o.loanOfficerName && o.loanOfficer) { var l = splitParty(o.loanOfficer); o.loanOfficerName = l.name; if (!o.lenderPhone) o.lenderPhone = l.phone; if (!o.lenderEmail) o.lenderEmail = l.email; }
  return o;
}
function readForm(root) {
  syncCommReq(root);
  var out = {}, missing = [];
  qsa('.f[data-k]', root).forEach(function (el) {
    var k = el.getAttribute('data-k'), v;
    if (el.classList.contains('people')) {
      v = qsa('.prow', el).map(function (r) { var p = {}; qsa('input', r).forEach(function (i) { p[i.getAttribute('data-p')] = i.value.trim(); }); return p; }).filter(function (p) { return p.name; });
    } else if (el.getAttribute('data-comm')) {
      var ck = qs('.seg input:checked', el); v = qs('input[type=text]', el).value.replace(/[$,%\s]/g, '');
      out[k + 'Type'] = ck ? ck.value : 'percent';
      if (v && (!/^\d+(\.\d+)?$/.test(v) || (out[k + 'Type'] === 'percent' && Number(v) > 100))) { el.classList.add('bad'); missing.push(qs('label', el).textContent.replace(/\s*\*.*$/, '') + ' (number only, % up to 100)'); out[k] = v; return; }
    } else if (qs('.radios', el)) { var c = qs('input:checked', el); v = c ? c.value : ''; }
    else { var inp = qs('input,select,textarea', el); v = inp ? inp.value.trim() : ''; }
    out[k] = v;
    var bad = el.getAttribute('data-r') && (Array.isArray(v) ? !v.length : !v);
    el.classList.toggle('bad', !!bad); if (bad) missing.push(qs('label', el).textContent.replace(/\s*\*.*$/, '').replace(/ · name.*$/i, ''));
  });
  if (out.listingDate && out.expirationDate && out.expirationDate <= out.listingDate) missing.push('Expiration must be after the listing contract date');
  mirrorSideCommission(out, formSide(root));
  return { intake: out, missing: missing };
}


/* ---------- CRM client picker on the New Transaction form ----------
   Represented client sections only. Picking a CRM client fills name, phone and email; the backend
   Transaction-to-CRM sync then matches that client by email, phone or full name and links it. */
var CRM_PICK = { cache: {}, seq: 0 };
function crmPickName(c) { return [c.firstName, c.lastName].map(function (x) { return String(x || '').trim(); }).filter(Boolean).join(' '); }
function crmPickSpouse(c) { return [c.spouseFirstName, c.spouseLastName].map(function (x) { return String(x || '').trim(); }).filter(Boolean).join(' '); }
function crmPickOwner(form) {
  var sel = qs('#agentId', form);
  if (isAdmin() && sel) return sel.value || (S.user && S.user.id) || '';
  return (S.user && S.user.id) || '';
}
function crmPickLoad(owner) {
  if (!owner) return Promise.resolve([]);
  if (!CRM_PICK.cache[owner]) {
    CRM_PICK.cache[owner] = api('crmBoot', isAdmin() ? { agentId: owner, workspace: 'personal' } : { workspace: 'personal' }).then(function (d) {
      return ((d && d.clients) || []).filter(function (c) { return !c.ownerId || c.ownerId === owner; });
    }, function () { delete CRM_PICK.cache[owner]; return []; });
  }
  return CRM_PICK.cache[owner];
}
/* Which sections hold the represented client(s) for this type and "We represent" choice. */
function crmPickTargets(form) {
  var type = form.getAttribute('data-type'), side = formSide(form), keys = [];
  if (type === 'listing') keys = ['sellers'];
  else if (type === 'lease_listing') keys = ['landlords'];
  else if (type === 'referral') keys = ['clientName'];
  else if (type === 'purchase') keys = side === 'buyer' ? ['buyers'] : side === 'seller' ? ['sellers'] : side === 'both' ? ['buyers', 'sellers'] : [];
  else if (type === 'lease') keys = side === 'tenant' ? ['tenants'] : side === 'landlord' ? ['landlords'] : side === 'both' ? ['landlords', 'tenants'] : [];
  return keys.map(function (k) { return form.querySelector('.f[data-k="' + k + '"]'); }).filter(Boolean);
}
function crmPickHtml(id) {
  return '<div class="f crmpick" data-crmpick="1"><label for="' + id + '">CRM client</label><select id="' + id + '"><option value="">Select…</option></select></div>';
}
function crmPickFill(target, people) {
  if (!target.classList.contains('people')) {
    var card = target.closest('.card') || target.parentNode;
    var set = function (k, v) { var i = card.querySelector('.f[data-k="' + k + '"] input'); if (i) i.value = v || ''; };
    set('clientName', people[0].name); set('clientPhone', people[0].phone); set('clientEmail', people[0].email);
    return;
  }
  var list = target.querySelector('.plist');
  people.forEach(function (p) {
    if (!p.name) return;
    var rows = qsa('.prow', list), dup = rows.some(function (r) { return qs('[data-p="name"]', r).value.trim().toLowerCase() === p.name.toLowerCase(); });
    if (dup) return;
    var empty = rows.filter(function (r) { return !qs('[data-p="name"]', r).value.trim() && !qs('[data-p="phone"]', r).value.trim() && !qs('[data-p="email"]', r).value.trim(); })[0];
    if (!empty) { list.insertAdjacentHTML('beforeend', personRow()); empty = list.lastElementChild; }
    qs('[data-p="name"]', empty).value = p.name; qs('[data-p="phone"]', empty).value = p.phone || ''; qs('[data-p="email"]', empty).value = p.email || '';
  });
}
function crmPickRefresh(form) {
  var seq = ++CRM_PICK.seq, targets = crmPickTargets(form);
  qsa('.crmpick', form).forEach(function (p) { if (targets.indexOf(p.parentNode) < 0 && !(p.nextElementSibling && targets.indexOf(p.nextElementSibling) >= 0)) p.remove(); });
  if (!targets.length) return;
  var owner = crmPickOwner(form);
  crmPickLoad(owner).then(function (clients) {
    if (seq !== CRM_PICK.seq || !form.isConnected) return;
    targets = crmPickTargets(form);
    targets.forEach(function (t, n) {
      var isPeople = t.classList.contains('people');
      var pick = isPeople ? t.querySelector(':scope > .crmpick') : (t.previousElementSibling && t.previousElementSibling.classList.contains('crmpick') ? t.previousElementSibling : null);
      if (!pick) {
        var html = crmPickHtml('crmpick_' + n + '_' + seq);
        if (isPeople) t.querySelector('label').insertAdjacentHTML('afterend', html); else t.insertAdjacentHTML('beforebegin', html);
        pick = isPeople ? t.querySelector(':scope > .crmpick') : t.previousElementSibling;
        pick._clients = null;
      }
      var s = qs('select', pick), cur = s.value;
      pick._clients = clients;
      s.innerHTML = '<option value="">Select…</option>' + clients.map(function (c) {
        var nm = crmPickName(c); if (!nm) return '';
        var extra = [c.phone, c.email].filter(Boolean).join(' · ');
        return '<option value="' + h(c.id) + '">' + h(nm + (extra ? ' · ' + extra : '')) + '</option>';
      }).join('');
      if (cur && clients.some(function (c) { return c.id === cur; })) s.value = cur;
      s.onchange = function () {
        var id = s.value; s.value = '';
        var c = (pick._clients || []).filter(function (x) { return x.id === id; })[0]; if (!c) return;
        var people = [{ name: crmPickName(c), phone: c.phone || '', email: c.email || '' }];
        var sp = crmPickSpouse(c);
        if (sp && isPeople) people.push({ name: sp, phone: c.spousePhone || '', email: c.spouseEmail || '' });
        crmPickFill(isPeople ? t : t, people);
      };
    });
  });
}
function wireCrmPick(form) {
  if (!canCrm() || form.getAttribute('data-crmpick-wired')) return;
  form.setAttribute('data-crmpick-wired', '1');
  CRM_PICK.cache = {};
  form.addEventListener('change', function (e) {
    if (e.target.closest && (e.target.closest('.f[data-k="side"]') || e.target.id === 'agentId')) crmPickRefresh(form);
  });
  var ag = qs('#agentId', form);
  if (ag) ag.addEventListener('change', function () { crmPickRefresh(form); });
  crmPickRefresh(form);
}
/* ---------------- shell ---------------- */
/* Title lockup: TRANSACTION (Michroma, wide tracking) over CENTER (smaller, wider tracking, Aztec Gold gradient). Live text, no image. */
/* Shared title lockup: the ONE source for the product name. Used by the sign-in screen, the header, the page <title>,
   and (rendered to assets/tc-title-email.png from this same markup + app.css) the backend's emails and the Agent Hub tile. */
var APP_NAME = CFG.APP_NAME || 'Transaction Center';
function titleMark(size) {
  var w = APP_NAME.split(/\s+/), last = w.pop();
  return '<span class="tc-title ' + size + '" role="img" aria-label="' + h(APP_NAME) + '"><span class="tc-t1" aria-hidden="true">' + h(w.join(' ')) + '</span> <span class="tc-t2" aria-hidden="true">' + h(last) + '</span></span>';
}
document.title = APP_NAME;
function shell(active, inner) {
  // No '+ New' tab: My Transactions has the '+ New Transaction' button; the new-transaction screen lights up Transactions.
  var nav = '<a href="#/" class="' + (active === 'dash' || active === 'new' ? 'on' : '') + '">Transactions</a>';
  if (isAdmin()) nav += '<a href="#/review" class="' + (active === 'review' ? 'on' : '') + '">Review' + (S.badges.review ? '<span class="cnt">' + S.badges.review + '</span>' : '') + '</a><a href="#/users" class="' + (active === 'users' ? 'on' : '') + '">Users</a><a href="#/archive" class="' + (active === 'archive' ? 'on' : '') + '">Archive</a>';
  nav += '<a href="#/office-documents" class="restab' + (active === 'office' ? ' on' : '') + '">Office Documents</a>';
  var tog = isDual() ? '<div class="rtog seg" role="group" aria-label="View as">' + [['agent', 'My Files'], ['tc', 'TC View']].map(function (x) { return '<button type="button" data-role="' + x[0] + '" class="' + (activeRole() === x[0] ? 'on' : '') + '" aria-pressed="' + (activeRole() === x[0]) + '">' + x[1] + '</button>'; }).join('') + '</div>' : '';
  return (DEMO ? '<div class="demo"><b>DEMO PREVIEW</b> · Sample data only, nothing is saved · <a href="#" id="exitDemo" style="color:#FBFBFB">Exit demo</a></div>' : '') +
    '<header id="hdr"><button class="nbtn" id="nbtn" type="button" aria-label="Menu" aria-expanded="false" aria-controls="mnav"><span></span><span></span><span></span></button>' +
    '<a class="brand" href="#/" aria-label="Transaction Center home">' + titleMark('tc-sm tc-dark') + '</a>' +
    '<nav class="main" id="mnav" aria-label="Main">' + nav + '</nav><div class="hspace"></div>' + tog +
    '<div class="search"><span>' + SEARCH_ICON + '</span><input id="q" type="search" placeholder="Search address, client, escrow #" autocomplete="off" aria-label="Search transactions"><div class="sres hidden" id="sres"></div></div>' +
    '<div class="umenu"><button class="ubtn" id="ubtn" aria-label="Account">' + h(initials(uName(S.user))) + '</button><div class="udrop hidden" id="udrop"><div class="who"><b>' + h(uName(S.user)) + '</b>' + h(roleLabel(S.user)) + (isDual() ? '<br><small>Now: ' + (isTC() ? 'TC View' : 'My Files') + '</small>' : '') + '</div>' + (canGoals() ? '<a href="#/" id="goalsLnk">Goals</a>' : '') + (canCrm() ? '<a href="#/connections">Connections</a><a href="#/signatures">Signatures</a>' : '') + '<a href="#/account">Change Password</a><button id="signout">Sign Out</button></div></div></header>' +
    '<main>' + inner + '</main>';
}
var docClickBound = false;
function wireShell() {
  var q = qs('#q'), box = qs('#sres');
  if (q) {
    var run = debounce(function () {
      var v = q.value.trim(); if (v.length < 2) { box.classList.add('hidden'); return; }
      api('search', { q: v }).then(function (d) {
        box.innerHTML = d.results.length ? d.results.map(function (r) { return '<a href="#/t/' + h(r.id) + '"><b>' + h(r.title) + '</b><small>' + h(r.typeLabel) + ' · ' + h(r.status) + ' · ' + h(r.clients) + (isAdmin() || isTC() ? ' · ' + h(r.agentName) : '') + '</small></a>'; }).join('') : '<div class="empty">No matches for “' + h(v) + '”.</div>';
        box.classList.remove('hidden');
      }).catch(function (e) { toast(e.message, 1); });
    }, 300);
    q.addEventListener('input', run);
    box.addEventListener('click', function () { box.classList.add('hidden'); q.value = ''; });
  }
  if (!docClickBound) {
    docClickBound = true;
    document.addEventListener('click', function (e) {
      var b = qs('#sres'); if (b && !e.target.closest('.search')) b.classList.add('hidden');
      var u = qs('#udrop'); if (u && !e.target.closest('.umenu')) u.classList.add('hidden');
    });
  }
  var ub = qs('#ubtn'); if (ub) { ub.setAttribute('aria-haspopup', 'true'); ub.setAttribute('aria-expanded', 'false'); ub.onclick = function () { var d = qs('#udrop'); d.classList.toggle('hidden'); ub.setAttribute('aria-expanded', d.classList.contains('hidden') ? 'false' : 'true'); }; }
  /* narrow screens: tabs live behind the hamburger */
  var nb = qs('#nbtn'), hd = qs('#hdr');
  if (nb && hd) {
    var setNav = function (open, focusBtn) { hd.classList.toggle('navopen', open); nb.setAttribute('aria-expanded', open ? 'true' : 'false'); nb.setAttribute('aria-label', open ? 'Close menu' : 'Menu'); if (open) { var f = qs('#mnav a'); if (f) f.focus(); } else if (focusBtn) nb.focus(); };
    nb.onclick = function () { setNav(!hd.classList.contains('navopen')); };
    hd.addEventListener('keydown', function (e) { if (e.key === 'Escape' && hd.classList.contains('navopen')) { setNav(false, true); } });
    qsa('#mnav a').forEach(function (a) { a.addEventListener('click', function () { setNav(false); }); });
  }
  qsa('.rtog button').forEach(function (b) { b.onclick = function () { if (b.getAttribute('data-role') !== activeRole()) setRole(b.getAttribute('data-role')); }; });
  var gl = qs('#goalsLnk'); if (gl) gl.onclick = function (e) { e.preventDefault(); qs('#udrop').classList.add('hidden'); goalsModal(); };
  var so = qs('#signout'); if (so) so.onclick = function () { api('logout').catch(function () { }); signOutLocal(); location.hash = '#/'; render(); };
  var ex = qs('#exitDemo'); if (ex) ex.onclick = function (e) { e.preventDefault(); sessionStorage.removeItem('tc_demo'); try { sessionStorage.removeItem('tc_demo_state'); localStorage.removeItem('tc_demo_state'); } catch (err) { } signOutLocal(); location.href = location.pathname; };
}
/* Which page the current URL should show; a slow response for a page the user already left is dropped. */
function expectedPage() {
  var hs = location.hash.replace(/^#/, '') || '/';
  if (hs === '/new') return 'new';
  if (hs === '/account') return '';
  if (hs === '/connections' && canCrm()) return 'connections';
  if (hs === '/signatures' && canCrm()) return 'signatures';
  if (/^\/crm(\/|$)/.test(hs) && canCrm()) return 'crm';
  if ((/^\/ebooks(\/|$)/.test(hs) || /^\/mybooks\/?$/.test(hs)) && (canEbooks() || canMyEbooks())) return 'ebooks';
  if (/^\/(review|users|archive)$/.test(hs) && isAdmin()) return hs.slice(1);
  if (/^\/review\/[A-Za-z0-9_-]+$/.test(hs) && isAdmin() && S.batchReview) return 'review';
  if (window.TCResources) { var rp = TCResources.pageFor(hs); if (rp) return rp; }
  return 'dash';
}
function page(active, inner, after) { if (S.user && !S.user.mustChange && active !== expectedPage()) return; STALE.off(); $app.innerHTML = shell(active, inner); wireShell(); if (!page.keepScroll) window.scrollTo(0, 0); page.keepScroll = false; if (after) after(); }
function skeleton(active) {
  var ln = function (w) { return '<i class="skl" style="width:' + w + '"></i>'; }, rep = function (n, f) { var o = ''; for (var i = 0; i < n; i++) o += f(i); return o; };
  if (active === 'dash') return '<div class="skh">' + ln('34%') + ln('22%') + '</div><div class="sks">' + rep(6, function () { return '<div class="skb gb"></div>'; }) + '</div><div class="skv gb"></div><div class="skg">' + rep(6, function () { return '<div class="skt gb">' + ln('45%') + ln('80%') + ln('60%') + ln('35%') + '</div>'; }) + '</div>';
  if (active === 'crm') return '<div class="skh">' + ln('18%') + '</div><div class="skv gb"></div>' + rep(7, function (i) { return '<div class="skr gb">' + ln((40 + (i * 7) % 30) + '%') + ln('22%') + '</div>'; });
  return '<div class="skh">' + ln('30%') + '</div>' + rep(5, function (i) { return '<div class="skr gb">' + ln((50 + (i * 9) % 35) + '%') + '</div>'; });
}
function loading(active) { page(active, '<div class="skel" role="status" aria-live="polite"><span class="sr-only">Loading…</span><div aria-hidden="true">' + skeleton(active) + '</div></div>'); }
function failView(active, e) { page(active, '<div class="err">' + h(e.message) + '</div><a class="ub" href="#/">Back to transactions</a>'); }

/* ---------------- My E-Books (backend 1.6.1, ping 'my_ebooks'): each agent's own private book. The server scopes every meb* call to the signed-in user. ---------------- */
function canMyEbooks() { return !!S.user && !S.user.owner && (S.myEbooks || DEMO) && activeRole() !== 'tc' && (isAdmin() || myRoles().indexOf('agent') >= 0); }
var MEB = { data: null, year: '' };
function mebYears(d) {
  var y = {}, cur = String(new Date().getFullYear()); y[cur] = 1;
  d.commission.forEach(function (c) { if (c.year) y[c.year] = 1; }); d.expenses.forEach(function (e) { y[String(e.date).slice(0, 4)] = 1; });
  return Object.keys(y).sort().reverse();
}
function mebHasAmount(c) {
  return !!(c && c.amount !== null && c.amount !== undefined && c.amount !== '' && isFinite(Number(c.amount)));
}
function mebClosedCount(com) {
  return (com || []).filter(function (c) { return !!(c && c.txnId); }).length;
}
function mebLoadTxns(d) {
  var ids = [];
  ((d && d.commission) || []).forEach(function (c) { if (c.txnId && ids.indexOf(c.txnId) < 0) ids.push(c.txnId); });
  if (!ids.length) { MEB.txns = {}; return Promise.resolve(MEB.txns); }
  return Promise.all(ids.map(function (id) {
    return api('getTransaction', { id: id }).then(function (pack) { return { id: id, txn: pack && pack.txn }; }, function (e) {
      if (e && (e.code === 'AUTH' || e.code === 'MUST_CHANGE')) throw e;
      return { id: id, txn: null };
    });
  })).then(function (rows) {
    var map = {};
    rows.forEach(function (r) { if (r.txn) map[r.id] = r.txn; });
    MEB.txns = map;
    return map;
  });
}
function mebAddrHtml(c) {
  if (!c || !c.txnId) return '<div class="ebgrp-addr">' + h((c && c.title) || '') + '</div>';
  var t = (MEB.txns && MEB.txns[c.txnId]) || { title: c.title };
  return '<a class="ebgrp-addr" href="#/t/' + h(c.txnId) + '">' + ebPendAddrHtml(t) + '</a>';
}
function mebComCard(c) {
  return '<article class="ebent ebgrp mebcom" data-txn="' + h(c.txnId) + '"><div class="ebgrp-top"><div class="ebgrp-head">' +
    mebAddrHtml(c) + (c.closedAt ? '<div class="ebgrp-date">' + h(ebDay(c.closedAt)) + '</div>' : '') +
    '</div></div><div class="ebgrp-rows"><div class="ebgrp-row mebcom-row"><div class="ebent-cat"><span class="ebtype income">In</span><span class="ebent-cname">Agent Commission</span></div>' +
    '<b class="ebent-amt income">+' + ebM(c.amount) + '</b></div></div></article>';
}
function mebView() {
  loading('ebooks');
  api('mebLoad', {}).then(function (d) { MEB.data = d; if (!MEB.year) MEB.year = String(new Date().getFullYear()); return mebLoadTxns(d); }).then(function () { mebRender(); }, function (e) {
    if (!(S.user && S.user.owner)) return failView('ebooks', e);
    var ready = EB.data ? Promise.resolve(EB.data) : api('ebLoad').then(function (d) { EB.data = d; return d; });
    ready.then(function (d) {
      var me = S.user.id;
      MEB.data = { categories: ['Auto/Mileage', 'Marketing', 'MLS/Dues', 'Licensing & Education', 'Phone', 'Meals', 'Supplies', 'Gifts', 'Other'], expenses: [], commission: (d.txns || []).filter(function (t) { return t.agentId === me; }).map(function (t) {
        var row = (d.entries || []).filter(function (x) { return x.payeeType === 'agent' && x.payeeId === me && x.txnId === t.id; })[0];
        return { txnId: t.id, title: t.title, closedAt: t.closedAt, year: String(t.closedAt || '').slice(0, 4), amount: row ? row.amount : null, basis: row ? 'paid' : 'pending' };
      }) };
      if (!MEB.year) MEB.year = String(new Date().getFullYear());
      return mebLoadTxns(MEB.data);
    }).then(function () { mebRender(); }).catch(function (err) { failView('ebooks', err); });
  });
}
function mebAfter(msg) { return api('mebLoad', {}).then(function (d) { MEB.data = d; return mebLoadTxns(d); }).then(function () { if (msg) toast(msg); page.keepScroll = true; mebRender(); }); }
function mebRender() {
  var d = MEB.data, Y = MEB.year;
  var com = d.commission.filter(function (c) { return c.year === Y && mebHasAmount(c); }), ex = d.expenses.filter(function (e) { return String(e.date).slice(0, 4) === Y; });
  var tin = com.reduce(function (s, c) { return s + (Number(c.amount) || 0); }, 0), tout = ex.reduce(function (s, e) { return s + e.amount; }, 0);
  var closed = mebClosedCount(com);
  var byCat = d.categories.map(function (c) { return { label: c, a: ex.filter(function (e) { return e.category === c; }).reduce(function (s, e) { return s + e.amount; }, 0), neg: true }; }).filter(function (r) { return r.a; });
  var basis = { paid: 'Paid by brokerage', split: 'Estimated from your split', pending: 'Not set yet', cda: 'Signed CDA', cda_pending: 'Signed CDA · Waiting for owner approval' };
  var html = '<div class="ebooks"><div class="ebhead"><h1>E-Books</h1>' + ebSwitch('agent') + '</div>' +
    '<div class="ebbar mebbar"><select id="mY" aria-label="Year">' + mebYears(d).map(function (y) { return '<option' + (y === Y ? ' selected' : '') + '>' + y + '</option>'; }).join('') + '</select>' +
    '<button class="btn red" id="mAdd">+ Expense</button><button class="ub" id="mYearSum">Year Summary</button><span class="hspace"></span><button class="ub" id="mCsv">Export CSV</button><button class="ub" id="mPrint">Print</button></div>' +
    '<div class="ebsum"><div><small>Agent Commission</small><b>' + ebM(tin) + '</b></div><div><small>Expenses</small><b>' + ebM(tout) + '</b></div><div class="' + (tin - tout < 0 ? 'neg' : '') + '"><small>Net</small><b>' + ebM(tin - tout) + '</b></div><div><small>Closed Files</small><b>' + closed + '</b></div></div>' +
    '<h2 class="ebh2">Commission Earned</h2>' +
    (com.length ? '<div class="eblist">' + com.map(mebComCard).join('') + '</div>' : '<div class="empty">No closed transactions in ' + h(Y) + '.</div>') +
    '<h2 class="ebh2">My Expenses</h2>' +
    (ex.length ? '<div class="ebtable"><table class="ebt"><thead><tr><th>Date</th><th>Category</th><th class="hm">Memo</th><th class="r">Amount</th><th></th></tr></thead><tbody>' + ex.map(function (e) {
      return '<tr data-id="' + h(e.id) + '"><td data-l="Date">' + h(fmtDate(e.date)) + '</td><td data-l="Category">' + h(e.category) + '</td><td data-l="Memo" class="hm">' + h(e.memo || '') + '</td><td data-l="Amount" class="r">' + ebM(-e.amount) + '</td>' +
        '<td class="acts">' + (e.receipt ? '<button class="ub sm mRc">Receipt</button>' : '') + '<button class="ub sm mEd">Edit</button><button class="ub sm mDl" aria-label="Delete">×</button></td></tr>';
    }).join('') + '</tbody></table></div>' : '<div class="empty">No expenses in ' + h(Y) + ' yet. Add one with + Expense.</div>') + '</div>';
  page('ebooks', html, function () {
    wireBooksSwitch();
    qs('#mY').onchange = function () { MEB.year = this.value; mebRender(); };
    qs('#mAdd').onclick = function () { mebModal(null); };
    qs('#mYearSum').onclick = function () { mebYearSummary(Y, tin, tout, closed); };
    qs('#mCsv').onclick = function () {
      var r = [['My E-Books tax summary', Y], [], ['Section', 'Date', 'Item', 'Category', 'Amount']];
      com.forEach(function (c) { r.push(['Agent Commission', c.closedAt, c.title, basis[c.basis], Number(c.amount).toFixed(2)]); });
      ex.forEach(function (e) { r.push(['Expense', e.date, e.memo || '', e.category, (-e.amount).toFixed(2)]); });
      r.push([]); r.push(['Total Agent Commission', '', '', '', tin.toFixed(2)]); byCat.forEach(function (c) { r.push(['Expenses: ' + c.label, '', '', '', (-c.a).toFixed(2)]); }); r.push(['Total Expenses', '', '', '', (-tout).toFixed(2)]); r.push(['Net', '', '', '', (tin - tout).toFixed(2)]);
      ebCsv('my-ebooks-' + Y + '.csv', r);
    };
    qs('#mPrint').onclick = function () { ebPrint('My E-Books · Tax Summary ' + Y + ' · ' + (S.user.name || ''), mebSummaryTable(tin, tout, byCat) + (ex.length ? '<h2>Expenses</h2><table class="ebt"><thead><tr><th>Date</th><th>Category</th><th>Memo</th><th class="r">Amount</th></tr></thead><tbody>' + ex.map(function (e) { return '<tr><td>' + h(fmtDate(e.date)) + '</td><td>' + h(e.category) + '</td><td>' + h(e.memo || '') + '</td><td class="r">' + ebM(-e.amount) + '</td></tr>'; }).join('') + '</tbody></table>' : '')); };
    qsa('.ebt tr[data-id]').forEach(function (tr) {
      var e = d.expenses.filter(function (x) { return x.id === tr.getAttribute('data-id'); })[0];
      var b; if ((b = qs('.mEd', tr))) b.onclick = function () { mebModal(e); };
      if ((b = qs('.mDl', tr))) b.onclick = function () { mebDelete(e); };
      if ((b = qs('.mRc', tr))) b.onclick = function () { mebReceipt(e); };
    });
  });
}
function mebYearSummary(Y, tin, tout, closed) {
  var net = tin - tout;
  var m = modal('<h2>Year Summary ' + h(Y) + '</h2><div class="mebyear">' +
    '<div><span>Agent Commission</span><b>' + ebM(tin) + '</b></div>' +
    '<div><span>Total Expenses</span><b>' + ebM(tout) + '</b></div>' +
    '<div class="' + (net < 0 ? 'neg' : '') + '"><span>Net</span><b>' + ebM(net) + '</b></div>' +
    '<div><span>Closed Files</span><b>' + closed + '</b></div></div>' +
    '<div class="actions"><button type="button" class="ub" id="mYsClose">Close</button></div>');
  qs('#mYsClose', m).onclick = m.close;
}
function mebSummaryTable(tin, tout, byCat) {
  return '<div class="ebtable"><table class="ebt mebsum"><tbody><tr><td>Agent Commission</td><td class="r"><b>' + ebM(tin) + '</b></td></tr>' +
    byCat.map(function (c) { return '<tr><td>Expenses · ' + h(c.label) + '</td><td class="r">' + ebM(-c.a) + '</td></tr>'; }).join('') +
    '<tr><td>Total Expenses</td><td class="r"><b>' + ebM(-tout) + '</b></td></tr><tr><td><b>Net</b></td><td class="r"><b' + (tin - tout < 0 ? ' class="neg"' : '') + '>' + ebM(tin - tout) + '</b></td></tr></tbody></table></div>';
}
function mebModal(e) {
  e = e || { date: new Date().toISOString().slice(0, 10), amount: '', category: '', memo: '' };
  var m = modal('<h2>' + (e.id ? 'Edit Expense' : 'New Expense') + '</h2><div id="me"></div><div class="ebform">' +
    '<label>Date<input type="date" id="mDate" value="' + h(e.date) + '"></label>' +
    '<label>Amount ($)<input type="text" inputmode="decimal" id="mAmt" value="' + h(e.amount ? Number(e.amount).toFixed(2) : '') + '" placeholder="0.00" autocomplete="off"></label>' +
    '<label class="full">Category<select id="mCat"><option value="">Pick a category</option>' + MEB.data.categories.map(function (c) { return '<option' + (c === e.category ? ' selected' : '') + '>' + h(c) + '</option>'; }).join('') + '</select></label>' +
    '<label class="full">Memo<textarea id="mMemo" maxlength="300" rows="2">' + h(e.memo || '') + '</textarea></label>' +
    '<label class="full">Receipt (Optional · PDF, JPG or PNG)' + (e.receipt ? '<span class="sub"> On file: ' + h(e.receiptName) + ' · Choosing a file replaces it</span>' : '') + '<input type="file" id="mRc" accept="' + UP_ACCEPT + '"></label></div>' +
    '<div class="actions"><button class="ub" id="mCn">Cancel</button><button class="btn" id="mSv">Save</button></div>', true);
  qs('#mCn', m).onclick = m.close;
  qs('#mSv', m).onclick = function () {
    var b = this, file = qs('#mRc', m).files[0], err = function (x) { qs('#me', m).innerHTML = '<div class="err">' + h(x) + '</div>'; b.disabled = false; };
    var amt = parseFloat(String(qs('#mAmt', m).value).replace(/[$,\s]/g, ''));
    if (!(amt > 0)) return err('Enter an amount greater than $0.');
    if (!qs('#mCat', m).value) return err('Choose a category.');
    if (file) { var bad = upCheck(file); if (bad) return err(bad); }
    b.disabled = true;
    api('mebSaveExpense', { expense: { id: e.id || '', date: qs('#mDate', m).value, amount: qs('#mAmt', m).value, category: qs('#mCat', m).value, memo: qs('#mMemo', m).value } }).then(function (d) {
      if (!file) return;
      return prepUpload(file).then(function (p) { return api('mebUploadReceipt', { id: d.expense.id, name: p.name, mime: 'application/pdf', base64: bytesToB64(p.bytes) }); });
    }).then(function () { m.close(); return mebAfter(e.id ? 'Expense updated.' : 'Expense added.'); }).catch(function (x) { err(x.message); });
  };
}
function mebDelete(e) {
  confirmModal('Delete this expense?', h(e.category) + ' · <b>' + ebM(e.amount) + '</b> on ' + h(fmtDate(e.date)) + '.', 'Delete', function () {
    return api('mebDeleteExpense', { id: e.id }).then(function () { return mebAfter('Expense deleted.'); });
  });
}
function mebReceipt(e) {
  var m = modal('<h2>Loading…</h2><div class="loading"><span class="spin"></span></div>', true);
  api('mebGetReceipt', { id: e.id }).then(function (f) {
    var bin = atob(f.base64), u = new Uint8Array(bin.length); for (var i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
    var url = URL.createObjectURL(new Blob([u], { type: f.mime })), pdf = /pdf/.test(f.mime);
    qs('.box', m).innerHTML = '<button class="close" aria-label="Close">×</button><h2 style="padding-right:30px;word-break:break-word">' + h(f.name) + '</h2>' + (pdf ? '<div class="pdfv"></div>' : '<img src="' + url + '" alt="" style="max-width:100%">') + '<div class="actions"><a class="btn" href="' + url + '" download="' + h(f.name) + '">Download</a></div>';
    var stop = pdf ? renderPdfPages(qs('.pdfv', m), u, f.name) : null;
    qs('.close', m).onclick = function () { if (stop) stop(); m.close(); URL.revokeObjectURL(url); };
  }).catch(function (x) { m.close(); toast(x.message, 1); });
}

/* ---------------- E-Books (1.6.0): owner-only bookkeeping. The server refuses every eb* call from anyone but the owner. ---------------- */
function canEbooks() { return !!S.user && !!S.user.owner && isAdmin() && (S.ebooks || DEMO); }
var EB = { data: null, tab: 'ledger', mode: '', f: { from: '', to: '', type: '', cat: '', q: '' }, rep: 'pl', rf: '', rt: '', year: '', txns: {} };
var EB_TABS = [['ledger', 'Ledger'], ['deposits', 'Deposits'], ['payees', 'Payees'], ['categories', 'Categories'], ['1099', '1099-NEC'], ['reports', 'Reports']];
function booksMode() { return (S.user && S.user.owner && EB.mode !== 'agent') ? 'owner' : 'agent'; }
function ebSwitch(mode) {
  if (!(S.user && S.user.owner)) return '';
  return '<div class="ebsw" role="group" aria-label="Whose books"><button type="button" id="ebOwn" class="' + (mode === 'owner' ? 'on' : '') + '" aria-pressed="' + (mode === 'owner') + '">Owner</button><button type="button" id="ebAgt" class="' + (mode === 'agent' ? 'on' : '') + '" aria-pressed="' + (mode === 'agent') + '">Agent</button></div>';
}
function wireBooksSwitch() {
  var o = qs('#ebOwn'), a = qs('#ebAgt');
  if (o && !o.disabled) o.onclick = function () { EB.mode = 'owner'; EB.data = null; if (location.hash.indexOf('#/ebooks') !== 0) location.hash = '#/ebooks'; else ebView(EB.tab || 'ledger'); };
  if (a) a.onclick = function () { EB.mode = 'agent'; MEB.data = null; if (location.hash.indexOf('#/ebooks') !== 0) location.hash = '#/ebooks'; else mebView(); };
}
function ebM(n) { n = Number(n) || 0; return (n < 0 ? '-$' : '$') + Math.abs(n).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); }
function ebCat(id) { return (EB.data.categories.filter(function (c) { return c.id === id; })[0] || { name: '(deleted category)', type: '' }); }
function ebTxn(id) { return EB.data.txns.filter(function (t) { return t.id === id; })[0]; }
function ebYear() { return new Date().getFullYear(); }
function ebCsv(name, rows) {
  var esc = function (v) { v = v === undefined || v === null ? '' : String(v); if (/^[=+\-@\t\r]/.test(v) && !/^-?\d/.test(v)) v = "'" + v; return /[",\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; };
  var blob = new Blob(['\ufeff' + rows.map(function (r) { return r.map(esc).join(','); }).join('\r\n')], { type: 'text/csv;charset=utf-8' });
  var a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click(); setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 500);
}
function ebPrint(title, html) {
  var old = qs('#ebprint'); if (old) old.remove();
  var d = document.createElement('div'); d.id = 'ebprint';
  d.innerHTML = '<div class="ebp-h"><b>ENESMA Realty · E-Books</b><span>Printed ' + h(fmtDate(new Date().toISOString().slice(0, 10))) + '</span></div><h1>' + h(title) + '</h1>' + html;
  document.body.appendChild(d); document.body.classList.add('ebprinting');
  var done = function () { document.body.classList.remove('ebprinting'); d.remove(); window.removeEventListener('afterprint', done); };
  window.addEventListener('afterprint', done);
  setTimeout(function () { window.print(); }, 50);
}
function ebBars(rows, opt) {   // rows: [{label, a, b?}] -> simple responsive SVG bar chart (brand colors only)
  opt = opt || {}; if (!rows.length) return '<div class="empty">Nothing to chart for this range.</div>';
  var max = 0; rows.forEach(function (r) { max = Math.max(max, Math.abs(r.a || 0), Math.abs(r.b || 0)); }); max = max || 1;
  var rh = opt.pair ? 30 : 22, W = 640, lw = 170, H = rows.length * (rh + 8) + 6, bw = W - lw - 90;
  var g = '<defs><linearGradient id="ebg" x1="0" x2="1"><stop offset="0" stop-color="#EAD59E"/><stop offset="1" stop-color="#D5BE87"/></linearGradient><linearGradient id="ebr" x1="0" x2="1"><stop offset="0" stop-color="#EF0207"/><stop offset="1" stop-color="#9A0007"/></linearGradient></defs>';
  rows.forEach(function (r, i) {
    var y = 4 + i * (rh + 8), lab = String(r.label); if (lab.length > 24) lab = lab.slice(0, 23) + '…';
    g += '<text x="' + (lw - 8) + '" y="' + (y + rh / 2 + 4) + '" text-anchor="end" font-size="12" fill="#000007">' + h(lab) + '</text>';
    if (opt.pair) {
      g += '<rect x="' + lw + '" y="' + y + '" height="' + (rh / 2 - 1) + '" width="' + Math.max(1, Math.abs(r.a) / max * bw) + '" rx="3" fill="url(#ebg)"/>';
      g += '<rect x="' + lw + '" y="' + (y + rh / 2 + 1) + '" height="' + (rh / 2 - 1) + '" width="' + Math.max(1, Math.abs(r.b) / max * bw) + '" rx="3" fill="url(#ebr)"/>';
      g += '<text x="' + (lw + Math.abs(r.a) / max * bw + 6) + '" y="' + (y + rh / 2 - 3) + '" font-size="10" fill="#000007">' + h(moneyShort(Math.round(r.a))) + '</text>';
      g += '<text x="' + (lw + Math.abs(r.b) / max * bw + 6) + '" y="' + (y + rh - 1) + '" font-size="10" fill="#000007">' + h(moneyShort(Math.round(r.b))) + '</text>';
    } else {
      g += '<rect x="' + lw + '" y="' + y + '" height="' + rh + '" width="' + Math.max(1, Math.abs(r.a) / max * bw) + '" rx="4" fill="url(#' + (r.neg ? 'ebr' : 'ebg') + ')"/>';
      g += '<text x="' + (lw + Math.abs(r.a) / max * bw + 6) + '" y="' + (y + rh / 2 + 4) + '" font-size="11" fill="#000007">' + h(ebM(r.a)) + '</text>';
    }
  });
  return '<div class="ebchart"><svg viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="' + h(opt.label || 'Chart') + '" preserveAspectRatio="xMinYMin meet">' + g + '</svg>' +
    (opt.pair ? '<div class="eblegend"><span class="lg g"></span>Money in <span class="lg r"></span>Money out</div>' : '') + '</div>';
}
function ebInRange(e, from, to) { return (!from || e.date >= from) && (!to || e.date <= to); }

function ebView(tab) {
  if (booksMode() === 'agent') return mebView();
  EB.tab = EB_TABS.some(function (t) { return t[0] === tab; }) ? tab : 'ledger';
  if (!EB.data) { loading('ebooks'); return ebReload().then(function () { ebRender(); }).catch(function (e) { failView('ebooks', e); }); }
  ebRender();
}
function ebFullAddr(t, fallback) {
  if (t) {
    var a = addrLines(t), full = [a[0], a[1]].filter(Boolean).join(', ');
    if (full) return full;
  }
  return arguments.length > 1 ? fallback : 'Transaction';
}
function ebPendTxn(batch) {
  var loaded = batch && EB.txns && EB.txns[batch.txnId];
  if (loaded) return loaded;
  var books = batch ? ebTxn(batch.txnId) : null;
  if (books && (books.intake || books.address)) return books;
  var title = (batch && batch.title) || (books && books.title) || '';
  return title ? { title: title } : {};
}
function ebPendTitle(batch) {
  return ebFullAddr(ebPendTxn(batch), '') || 'Transaction';
}
/* Street + unit on line 1. City, state, and ZIP on line 2. Same source as the pending card title. */
function ebPendAddrHtml(t) {
  var a = addrLines(t || {});
  var street = a[0] || 'Transaction';
  return '<span class="ebaddr1">' + h(street) + '</span>' + (a[1] ? '<span class="ebaddr2">' + h(a[1]) + '</span>' : '');
}
function ebLoadPendTxns() {
  var ids = [];
  function add(id) { if (id && ids.indexOf(id) < 0) ids.push(id); }
  (EB.cdaPending || []).forEach(function (r) { add(r.txnId); });
  ((EB.data && EB.data.entries) || []).forEach(function (e) { add(e.txnId); });
  if (!ids.length) { EB.txns = {}; return Promise.resolve(EB.txns); }
  return Promise.all(ids.map(function (id) {
    return api('getTransaction', { id: id }).then(function (pack) { return { id: id, txn: pack && pack.txn }; }, function (e) {
      if (e && (e.code === 'AUTH' || e.code === 'MUST_CHANGE')) throw e;
      return { id: id, txn: null };
    });
  })).then(function (rows) {
    var map = {};
    rows.forEach(function (r) { if (r.txn) map[r.id] = r.txn; });
    EB.txns = map;
    return map;
  });
}
function ebReload() {
  return api('ebLoad').then(function (d) {
    EB.data = d;
    return api('ebCdaPending').then(function (p) { EB.cdaPending = (p && p.pending) || []; }, function () { EB.cdaPending = []; }).then(function () {
      return api('ebDeposits').then(function (d) { EB.deposits = d || { pending: [], registered: [] }; }, function () { EB.deposits = { pending: [], registered: [] }; });
    }).then(ebLoadPendTxns);
  });
}
function ebAfter(msg) { return ebReload().then(function () { if (msg) toast(msg); page.keepScroll = true; ebRender(); }); }
function ebRender() {
  var pendN = ebPendingBatches().length;
  var depN = ((EB.deposits && EB.deposits.pending) || []).length;
  var tabs = '<div class="ebtabs" role="tablist">' + EB_TABS.map(function (t) {
    var n = t[0] === 'ledger' ? pendN : (t[0] === 'deposits' ? depN : 0);
    var label = t[0] === 'ledger' ? ' waiting for approval' : ' waiting for deposit';
    return '<a role="tab" href="#/ebooks/' + t[0] + '" class="' + (EB.tab === t[0] ? 'on' : '') + '" aria-selected="' + (EB.tab === t[0]) + '">' + t[1] + (n ? ' <span class="ebflag" aria-label="' + n + label + '">' + n + '</span>' : '') + '</a>';
  }).join('') + '</div>';
  var body = ({ ledger: ebLedger, deposits: ebDepositsView, payees: ebPayees, categories: ebCats, '1099': eb1099View, reports: ebReports })[EB.tab]();
  page('ebooks', '<div class="ebooks"><div class="ebhead"><h1>E-Books</h1>' + ebSwitch('owner') + '</div>' + tabs + '<div id="ebbody">' + body.html + '</div></div>', function () { wireBooksSwitch(); if (body.wire) body.wire(); });
}

/* ---- Ledger ---- */
function ebFiltered() {
  var f = EB.f, q = f.q.toLowerCase();
  return EB.data.entries.filter(function (e) {
    if (!ebInRange(e, f.from, f.to) || (f.type && e.type !== f.type) || (f.cat && e.categoryId !== f.cat)) return false;
    if (q) { var t = ebTxn(e.txnId); if ((e.payeeName + ' ' + e.memo + ' ' + ebCat(e.categoryId).name + ' ' + e.method + ' ' + (t ? t.title : '') + ' ' + e.amount).toLowerCase().indexOf(q) < 0) return false; }
    return true;
  }).sort(function (a, b) { return b.date.localeCompare(a.date) || String(b.createdAt).localeCompare(String(a.createdAt)); });
}
function ebCatOptions(type, sel, withArchived) {
  return EB.data.categories.filter(function (c) { return (!type || c.type === type) && (withArchived || !c.archived || c.id === sel); })
    .map(function (c) { return '<option value="' + h(c.id) + '"' + (c.id === sel ? ' selected' : '') + '>' + h(c.name + (type ? '' : ' (' + c.type + ')') + (c.archived ? ' · Archived' : '')) + '</option>'; }).join('');
}
function ebPendingCat(r) {
  var mark = String((r && (r.kind || r.kinds)) || '') + ' ' + String((r && r.importKey) || '');
  if (r && r.type === 'expense') return 'Agent Commission';
  if (mark.indexOf('admin_fee') >= 0) return 'Compliance Fee';
  return 'Commission Income';
}
function ebPendingVisible() {
  var f = EB.f, q = (f.q || '').toLowerCase();
  return (EB.cdaPending || []).filter(function (r) {
    var t = ebTxn(r.txnId);
    if (!t || !t.archived || t.booksExcluded) return false;
    if (r.type !== 'income' && r.type !== 'expense') return false;
    if (f.cat) return false;
    if (f.type && r.type !== f.type) return false;
    if (q && (String(r.payeeName || '') + ' ' + String(r.title || '') + ' ' + String(t.title || '') + ' ' + String(r.kind || r.kinds || '') + ' ' + r.amount).toLowerCase().indexOf(q) < 0) return false;
    return true;
  });
}
function ebPendingBatches() {
  var by = {}, order = [];
  ebPendingVisible().forEach(function (r) {
    var id = r.txnId || r.id;
    if (!by[id]) { var t = ebTxn(r.txnId); by[id] = { txnId: r.txnId, title: r.title || (t && t.title) || '', version: r.version, rows: [] }; order.push(id); }
    by[id].rows.push(r);
    if (r.title) by[id].title = r.title;
    if (r.version) by[id].version = r.version;
  });
  return order.map(function (id) { return by[id]; });
}
function ebDay(s) {
  var m = String(s || '').match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return s || '';
  return new Date(Date.UTC(+m[1], +m[2] - 1, +m[3])).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
}
function ebSplitAddr(s) {
  var bits = String(s || '').trim().split(/\s*,\s*/).filter(Boolean);
  if (!bits.length) return ['', ''];
  return [bits[0], bits.slice(1).join(', ')];
}
function ebMemoAddr(memo) {
  var s = String(memo || '').trim(), tail, cand = '', m;
  if (!s) return null;
  tail = s.split(/\s*[·•|]\s*/).pop();
  if (/^\d{1,6}\s+\S/.test(tail)) cand = tail;
  else if (/^\d{1,6}\s+\S/.test(s)) cand = s;
  else {
    m = s.match(/\b(\d{1,6}\s+[A-Za-z0-9.'#\-]+(?:\s+[A-Za-z0-9.'#\-]+){0,6}(?:,\s*[A-Za-z .'\-]+)?(?:,\s*[A-Z]{2})?(?:\s+\d{5}(?:-\d{4})?)?)/);
    if (m) cand = m[1];
  }
  return cand ? ebSplitAddr(cand) : null;
}
function ebEntryAddrLines(e, t) {
  var a, parsed, memo = ebMemoAddr(e.memo);
  if (t) {
    a = addrLines(t);
    if (a[0]) {
      if (memo && memo[0] && memo[1] && memo[1].length > String(a[1] || '').length) return memo;
      return a;
    }
    if (t.title && t.title !== 'Transaction') {
      parsed = ebSplitAddr(t.title);
      if (parsed[0]) {
        if (memo && memo[0] && memo[1] && memo[1].length > String(parsed[1] || '').length) return memo;
        return parsed;
      }
    }
  }
  return memo;
}
function ebAddrHtml(lines, txnId) {
  var inner;
  if (!lines || !lines[0]) return '';
  inner = '<span class="ebent-st">' + h(lines[0]) + '</span>' + (lines[1] ? '<span class="ebent-city">' + h(lines[1]) + '</span>' : '');
  return txnId ? '<a class="ebent-addr" href="#/t/' + h(txnId) + '">' + inner + '</a>' : '<div class="ebent-addr">' + inner + '</div>';
}
function ebIco(kind) {
  if (kind === 'edit') return '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" d="M12.5 6.5l5 5M4 20l.9-4.1L16.2 4.6a1.8 1.8 0 0 1 2.5 0l.7.7a1.8 1.8 0 0 1 0 2.5L8.1 19.1 4 20z"/></svg>';
  if (kind === 'del') return '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" d="M5 7h14M9 7V5h6v2M8 7l.8 13h6.4L16 7"/></svg>';
  return '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" d="M8 4h6l4 4v12H8zM14 4v4h4"/></svg>';
}
function ebPayeeKind(e) {
  return e && e.payeeType === 'agent' ? 'Agent' : (e && e.payeeType === 'vendor' ? 'Vendor' : '');
}
function ebSignedAmt(amount, expense) {
  return '<b class="ebent-amt ' + (expense ? 'expense' : 'income') + '">' + (expense ? '−' : '+') + ebM(Math.abs(Number(amount) || 0)) + '</b>';
}
function ebEntryActs(e) {
  return '<div class="ebent-acts">' + (e.receiptId ? '<button type="button" class="ebico-btn ebRc" title="View Receipt" aria-label="View Receipt">' + ebIco('rc') + '</button>' : '') +
    '<button type="button" class="ebico-btn ebEd" title="Edit Entry" aria-label="Edit Entry">' + ebIco('edit') + '</button>' +
    '<button type="button" class="ebico-btn ebDel" title="Delete Entry" aria-label="Delete Entry">' + ebIco('del') + '</button></div>';
}
function ebEntryCard(e) {
  var t = ebTxn(e.txnId), c = ebCat(e.categoryId), kind = ebPayeeKind(e);
  var meta = [kind, ebDay(e.date)].filter(Boolean).join(' · ');
  var addr = ebEntryAddrLines(e, t);
  return '<article class="ebent" data-id="' + h(e.id) + '"><div class="ebent-top"><b class="ebent-payee">' + h(e.payeeName || '—') + '</b>' + ebSignedAmt(e.amount, e.type === 'expense') + '</div>' +
    '<div class="ebent-cat"><span class="ebtype ' + e.type + '">' + (e.type === 'income' ? 'In' : 'Out') + '</span><span class="ebent-cname">' + h(c.name) + '</span>' + (e.source === 'import' ? '<small class="ebimp">Imported</small>' : '') + '</div>' +
    (meta ? '<div class="ebent-meta">' + h(meta) + '</div>' : '') + ebAddrHtml(addr, t && t.id) +
    ebEntryActs(e) + '</article>';
}
function ebGroupNet(rows) {
  var n = 0;
  (rows || []).forEach(function (e) { n += e.type === 'expense' ? -(Number(e.amount) || 0) : (Number(e.amount) || 0); });
  return Math.round(n * 100) / 100;
}
function ebGroupDate(rows) {
  var best = '';
  (rows || []).forEach(function (e) { if (e && e.date && String(e.date) > best) best = String(e.date); });
  return best;
}
function ebLedgerItems(rows) {
  var out = [], seen = {}, i, e, id, pack;
  rows = rows || [];
  for (i = 0; i < rows.length; i++) {
    e = rows[i];
    id = String(e.txnId || '');
    if (!id) { out.push({ single: e }); continue; }
    if (seen[id]) { seen[id].rows.push(e); continue; }
    pack = { txnId: id, rows: [e] };
    seen[id] = pack;
    out.push(pack);
  }
  return out;
}
function ebGroupAddrHtml(txnId) {
  var t = ebPendTxn({ txnId: txnId }), inner = ebPendAddrHtml(t);
  return txnId ? '<a class="ebgrp-addr" href="#/t/' + h(txnId) + '">' + inner + '</a>' : '<div class="ebgrp-addr">' + inner + '</div>';
}
function ebGroupRow(e) {
  var c = ebCat(e.categoryId), kind = ebPayeeKind(e);
  return '<div class="ebgrp-row" data-id="' + h(e.id) + '"><div class="ebgrp-who"><b class="ebgrp-payee">' + h(e.payeeName || '—') + '</b>' +
    (kind ? '<small class="ebgrp-kind">' + h(kind) + '</small>' : '') + '</div>' +
    ebSignedAmt(e.amount, e.type === 'expense') +
    '<div class="ebent-cat"><span class="ebtype ' + e.type + '">' + (e.type === 'income' ? 'In' : 'Out') + '</span><span class="ebent-cname">' + h(c.name) + '</span>' + (e.source === 'import' ? '<small class="ebimp">Imported</small>' : '') + '</div>' +
    ebEntryActs(e) + '</div>';
}
function ebTxnCard(group) {
  var rows = group.rows || [], net = ebGroupNet(rows), date = ebDay(ebGroupDate(rows));
  return '<article class="ebent ebgrp" data-txn="' + h(group.txnId) + '"><div class="ebgrp-top"><div class="ebgrp-head">' +
    ebGroupAddrHtml(group.txnId) + (date ? '<div class="ebgrp-date">' + h(date) + '</div>' : '') + '</div>' +
    ebSignedAmt(net, net < 0) + '</div><div class="ebgrp-rows">' + rows.map(ebGroupRow).join('') + '</div></article>';
}
function ebLedgerCard(item) {
  return item.single ? ebEntryCard(item.single) : ebTxnCard(item);
}
function ebLedger() {
  var f = EB.f, rows = ebFiltered(), tin = 0, tout = 0, waiting = ebPendingVisible();
  rows.forEach(function (e) { if (e.type === 'income') tin += e.amount; else tout += e.amount; });
  var batches = ebPendingBatches();
  var html = '<div class="ebbar"><button class="btn" id="ebAddIn">+ Income</button><button class="btn red" id="ebAddEx">+ Expense</button><span class="hspace"></span><button class="ub" id="ebCsvL">Export CSV</button><button class="ub" id="ebPrintL">Print</button></div>' +
    '<div class="ebfilt"><label>From<input type="date" id="fFrom" value="' + h(f.from) + '"></label><label>To<input type="date" id="fTo" value="' + h(f.to) + '"></label>' +
    '<label>Type<select id="fType"><option value="">All</option><option value="income"' + (f.type === 'income' ? ' selected' : '') + '>Income</option><option value="expense"' + (f.type === 'expense' ? ' selected' : '') + '>Expense</option></select></label>' +
    '<label>Category<select id="fCat"><option value="">All</option>' + ebCatOptions(f.type, f.cat, true) + '</select></label>' +
    '<label class="grow">Search<input type="search" id="fQ" value="' + h(f.q) + '" placeholder="Payee, memo, address…"></label></div>' +
    '<div class="ebsum"><div><small>Income</small><b>' + ebM(tin) + '</b></div><div><small>Expenses</small><b>' + ebM(tout) + '</b></div><div class="' + (tin - tout < 0 ? 'neg' : '') + '"><small>Net</small><b>' + ebM(tin - tout) + '</b></div><div><small>Entries</small><b>' + rows.length + '</b></div></div>';
  if (batches.length) html += '<div class="ebpends">' + batches.map(function (b) {
    var inn = 0, out = 0; b.rows.forEach(function (r) { if (r.type === 'income') inn += Number(r.amount) || 0; else out += Number(r.amount) || 0; });
    var title = ebPendTitle(b);
    return '<article class="ebpend" data-cda="' + h(b.txnId) + '"><div class="ebpend-top"><span class="ebflag">Pending</span></div><h2 class="ebpend-title">' + ebPendAddrHtml(ebPendTxn(b)) + '</h2><p class="ebpend-meta">CDA</p><div class="ebpend-amts"><div><small>In</small><b>' + ebM(inn) + '</b></div><div><small>Out</small><b>' + ebM(out) + '</b></div></div><button type="button" class="ebrev" aria-label="Review Pending CDA Amount for ' + h(title) + '">Review</button></article>';
  }).join('') + '</div>';
  html += rows.length ? '<div class="eblist">' + ebLedgerItems(rows).map(ebLedgerCard).join('') + '</div>' : '<div class="empty">' + (EB.data.entries.length ? 'No entries match these filters.' : 'No entries yet. Add income or an expense. Signed CDA amounts appear here after the file is closed and archived.') + '</div>';
  return { html: html, wire: function () {
    var set = function (k, v) { EB.f[k] = v; if (k === 'type') EB.f.cat = ''; page.keepScroll = true; ebRender(); };
    qs('#fFrom').onchange = function () { set('from', this.value); }; qs('#fTo').onchange = function () { set('to', this.value); };
    qs('#fType').onchange = function () { set('type', this.value); }; qs('#fCat').onchange = function () { set('cat', this.value); };
    qs('#fQ').oninput = debounce(function () { var p = qs('#fQ').selectionStart; set('q', qs('#fQ').value); var n = qs('#fQ'); n.focus(); try { n.setSelectionRange(p, p); } catch (x) { } }, 350);
    qs('#ebAddIn').onclick = function () { ebEntryModal(null, 'income'); }; qs('#ebAddEx').onclick = function () { ebEntryModal(null, 'expense'); };
    qs('#ebCsvL').onclick = function () { ebCsv('e-books-ledger.csv', [['Date', 'Type', 'Category', 'Payee', 'Payee type', 'Method', 'Memo', 'Transaction', 'Amount', 'Receipt']].concat(rows.map(function (e) { var t = ebTxn(e.txnId); return [e.date, e.type, ebCat(e.categoryId).name, e.payeeName, e.payeeType, e.method, e.memo, t ? t.title : '', (e.type === 'expense' ? -e.amount : e.amount).toFixed(2), e.receiptName || '']; }))); };
    qs('#ebPrintL').onclick = function () { ebPrint('Ledger' + ebRangeLabel(f.from, f.to), '<table class="ebt"><thead><tr><th>Date</th><th>Category</th><th>Payee</th><th>Memo</th><th class="r">Amount</th></tr></thead><tbody>' + rows.map(function (e) { return '<tr><td>' + h(fmtDate(e.date)) + '</td><td>' + h(ebCat(e.categoryId).name) + '</td><td>' + h(e.payeeName) + '</td><td>' + h(e.memo) + '</td><td class="r">' + (e.type === 'expense' ? '−' : '') + ebM(e.amount) + '</td></tr>'; }).join('') + '</tbody><tfoot><tr><td colspan="4">Income ' + ebM(tin) + ' · Expenses ' + ebM(tout) + '</td><td class="r"><b>' + ebM(tin - tout) + '</b></td></tr></tfoot></table>'); };
    qsa('.eblist [data-id]').forEach(function (card) {
      var id = card.getAttribute('data-id'), e = EB.data.entries.filter(function (x) { return x.id === id; })[0];
      var ed = qs('.ebEd', card), dl = qs('.ebDel', card), rc = qs('.ebRc', card);
      if (ed) ed.onclick = function () { ebEntryModal(e); };
      if (dl) dl.onclick = function () { ebDeleteEntry(e); };
      if (rc) rc.onclick = function () { ebOpenReceipt(e); };
    });
    qsa('.ebpend[data-cda] .ebrev').forEach(function (b) {
      b.onclick = function () {
        var id = b.closest('[data-cda]').getAttribute('data-cda');
        var batch = ebPendingBatches().filter(function (x) { return x.txnId === id; })[0];
        if (batch) ebCdaBatch(batch, this);
      };
    });
  } };
}
function ebCdaBatch(batch, opener) {
  var t = ebTxn(batch.txnId);
  var addr = ebPendAddrHtml(ebPendTxn(batch));
  var lines = batch.rows.map(function (r) {
    var income = r.type === 'income';
    return '<div><dt>' + (income ? 'Income · ' + ebPendingCat(r) : 'Expense · Agent Commission') + '</dt><dd>' + h(r.payeeName || '—') + ' · <b>' + ebM(r.amount) + '</b></dd></div>';
  }).join('');
  opener = opener || document.activeElement;
  var m = modal('<h2>Review CDA Batch</h2><div id="cdaRv"></div><dl class="ebkv">' +
    '<div><dt>Transaction</dt><dd>' + (t ? '<a href="#/t/' + h(t.id) + '">' + addr + '</a>' : addr) + '</dd></div>' +
    '<div><dt>Signed CDA</dt><dd>' + (batch.version ? 'Version ' + h(batch.version) : 'Latest signed version') + '</dd></div>' +
    lines + '</dl><div class="actions"><button type="button" class="ub" id="cdaNo">Not Now</button><button type="button" class="ub" id="cdaRj">Reject</button><button type="button" class="ebred" id="cdaYes">Approve This Batch</button></div>', true);
  function restore() { if (opener && opener.focus) setTimeout(function () { opener.focus(); }, 0); }
  function dismiss() { m.close(); restore(); }
  qs('.close', m).onclick = dismiss;
  m.addEventListener('click', function (e) { if (e.target === m) restore(); });
  m.addEventListener('keydown', function (e) { if (e.key === 'Escape') { e.preventDefault(); dismiss(); } });
  qs('#cdaNo', m).onclick = dismiss;
  qs('#cdaNo', m).focus();
  function decide(decision) {
    api('ebCdaDecide', { ids: batch.rows.map(function (r) { return r.id; }), decision: decision }).then(function (res) {
      res = res || {};
      m.close();
      var parts = [];
      if (decision === 'reject') parts.push('Rejected. Nothing was posted.');
      else {
        if (res.approved) parts.push('Recorded ' + res.approved + ' amount' + (res.approved === 1 ? '' : 's') + '.');
        if (res.missingCloseDate) parts.push('Agent commission was not recorded. The actual escrow closing date is missing.');
        if (!parts.length) parts.push('Nothing new was posted.');
      }
      return ebAfter(parts.join(' '));
    }, function (e) { qs('#cdaRv', m).innerHTML = '<div class="err">' + h(e.message) + '</div>'; });
  }
  qs('#cdaRj', m).onclick = function () { decide('reject'); };
  qs('#cdaYes', m).onclick = function () { decide('approve'); };
}
function ebDepositCard(row, registered) {
  var title = ebFullAddr(row, '') || 'Transaction';
  var meta = registered
    ? '<p class="ebpend-meta">Registered · ' + h(fmtDate(row.depositDate)) + (row.checkNumber ? ' · Check ' + h(row.checkNumber) : '') + '</p>'
    : '';
  var amtLabel = registered ? 'Amount' : 'Expected Check';
  var amt = registered && row.amount !== '' && row.amount != null ? row.amount : row.expected;
  return '<article class="ebpend ebdep" data-dep="' + h(row.txnId) + '"><div class="ebpend-top"><span class="ebflag">' + (registered ? 'Registered' : 'Pending') + '</span></div><h2 class="ebpend-title">' + ebPendAddrHtml(row) + '</h2>' + meta +
    '<div class="ebpend-amts"><div><small>Closing Date</small><b>' + h(fmtDate(row.closedAt) || '—') + '</b></div><div><small>' + amtLabel + '</small><b>' + ebM(amt) + '</b></div></div>' +
    (registered ? '' : '<button type="button" class="ebrev ebdepGo" aria-label="Register Deposit for ' + h(title) + '">Register Deposit</button>') + '</article>';
}
function ebDepositsView() {
  var pack = EB.deposits || { pending: [], registered: [] };
  var pending = pack.pending || [], registered = pack.registered || [];
  var html = pending.length ? '<div class="ebpends">' + pending.map(function (row) { return ebDepositCard(row, false); }).join('') + '</div>' : '<div class="empty">No deposits are waiting.</div>';
  if (registered.length) html += '<h2 class="ebh2">Registered</h2><div class="ebpends">' + registered.map(function (row) { return ebDepositCard(row, true); }).join('') + '</div>';
  return { html: html, wire: function () {
    qsa('.ebdepGo').forEach(function (b) {
      b.onclick = function () {
        var id = b.closest('[data-dep]').getAttribute('data-dep');
        var row = pending.filter(function (x) { return x.txnId === id; })[0];
        if (row) ebDepositModal(row, this);
      };
    });
  } };
}
function ebDepositModal(row, opener) {
  opener = opener || document.activeElement;
  var m = modal('<h2>Register Deposit</h2><div id="depRv"></div><dl class="ebkv"><div><dt>Transaction</dt><dd>' + ebPendAddrHtml(row) + '</dd></div><div><dt>Closing Date</dt><dd>' + h(fmtDate(row.closedAt) || '—') + '</dd></div><div><dt>Expected Check</dt><dd>' + ebM(row.expected) + '</dd></div></dl>' +
    '<div class="ebform"><label>Date Deposited<input type="date" id="depDate"></label><label>Check #<input id="depNum" maxlength="40" autocomplete="off"></label><label>Amount<input id="depAmt" inputmode="decimal" placeholder="0.00" autocomplete="off"></label></div>' +
    '<div class="actions"><button type="button" class="ub" id="depNo">Not Now</button><button type="button" class="btn" id="depYes">Register Deposit</button></div>', true);
  function restore() { if (opener && opener.focus) setTimeout(function () { opener.focus(); }, 0); }
  function dismiss() { m.close(); restore(); }
  qs('.close', m).onclick = dismiss;
  m.addEventListener('click', function (e) { if (e.target === m) restore(); });
  m.addEventListener('keydown', function (e) { if (e.key === 'Escape') { e.preventDefault(); dismiss(); } });
  qs('#depNo', m).onclick = dismiss;
  qs('#depDate', m).focus();
  qs('#depYes', m).onclick = function () {
    var date = qs('#depDate', m).value, num = qs('#depNum', m).value.trim(), amt = qs('#depAmt', m).value.trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !num || !(Number(String(amt).replace(/[$,\s]/g, '')) > 0)) { qs('#depRv', m).innerHTML = '<div class="err">Enter the date deposited, the check number, and the amount.</div>'; return; }
    var b = this; b.disabled = true;
    api('ebConfirmEscrowCheck', { txnId: row.txnId, depositDate: date, checkNumber: num, amount: amt }).then(function (d) {
      var c = (d && d.escrowCheck) || {};
      m.close();
      return ebAfter(c.match ? 'Deposit registered.' : 'Recorded. The check does not match the CDA.');
    }, function (e) { b.disabled = false; qs('#depRv', m).innerHTML = '<div class="err">' + h(e.message) + '</div>'; });
  };
}
function ebRangeLabel(from, to) { return from || to ? ' · ' + (from ? fmtDate(from) : 'Start') + ' – ' + (to ? fmtDate(to) : 'Today') : ''; }
function ebDeleteEntry(e) {
  confirmModal('Delete this entry?', h(ebCat(e.categoryId).name) + ' · ' + h(e.payeeName || '') + ' · <b>' + ebM(e.amount) + '</b> on ' + h(fmtDate(e.date)) + '.' + (e.source === 'import' ? '<br>It was imported from a transaction; you can import it again later.' : ''), 'Delete', function () {
    return api('ebDeleteEntry', { id: e.id }).then(function () { qsa('.modal').forEach(function (m) { if (m.close) m.close(); }); return ebAfter('Entry deleted.'); });
  });
}
function ebPayeeOptions(sel) {
  var ag = EB.data.agents.filter(function (a) { return a.active || 'agent:' + a.id === sel; }), vs = EB.data.vendors.filter(function (v) { return !v.archived || 'vendor:' + v.id === sel; });
  return '<option value="">No payee / other (type below)</option>' +
    (ag.length ? '<optgroup label="Agents">' + ag.map(function (a) { return '<option value="agent:' + h(a.id) + '"' + (sel === 'agent:' + a.id ? ' selected' : '') + '>' + h(a.name) + '</option>'; }).join('') + '</optgroup>' : '') +
    (vs.length ? '<optgroup label="Vendors">' + vs.map(function (v) { return '<option value="vendor:' + h(v.id) + '"' + (sel === 'vendor:' + v.id ? ' selected' : '') + '>' + h(v.name) + (v.is1099 ? ' (1099)' : '') + '</option>'; }).join('') + '</optgroup>' : '');
}
function ebEntryModal(e, type) {
  e = e || { type: type, date: new Date().toISOString().slice(0, 10), amount: '', categoryId: '', payeeType: '', payeeId: '', payeeName: '', method: '', memo: '', txnId: '' };
  var st = { type: e.type };
  var txOpts = '<option value="">None</option>' + EB.data.txns.map(function (t) { return '<option value="' + h(t.id) + '"' + (t.id === e.txnId ? ' selected' : '') + '>' + h(t.title + (t.closedAt ? ' · Closed ' + fmtDate(t.closedAt) : '')) + '</option>'; }).join('');
  var m = modal('<h2>' + (e.id ? 'Edit Entry' : 'New Entry') + '</h2><div id="ee"></div>' +
    '<div class="seg ebseg" role="group" aria-label="Type"><button type="button" data-t="income">Income</button><button type="button" data-t="expense">Expense</button></div>' +
    '<div class="ebform"><label>Date<input type="date" id="eDate" value="' + h(e.date) + '" required></label>' +
    '<label>Amount ($)<input type="text" inputmode="decimal" id="eAmt" value="' + h(e.amount ? Number(e.amount).toFixed(2) : '') + '" placeholder="0.00" autocomplete="off"></label>' +
    '<label>Category<select id="eCat"></select></label>' +
    '<label>Payee<select id="ePay">' + ebPayeeOptions(e.payeeType ? e.payeeType + ':' + e.payeeId : '') + '</select></label>' +
    '<label id="ePnL">Payee / payer name (Optional)<input type="text" id="ePn" maxlength="120" value="' + h(e.payeeType ? '' : e.payeeName) + '"></label>' +
    '<label>Payment method<select id="eMeth"><option value="">—</option>' + (EB.data.methods || []).map(function (x) { return '<option' + (x === e.method ? ' selected' : '') + '>' + h(x) + '</option>'; }).join('') + '</select></label>' +
    '<label class="full">Linked transaction (Optional)<select id="eTx">' + txOpts + '</select></label>' +
    '<label class="full">Memo<textarea id="eMemo" maxlength="500" rows="2">' + h(e.memo) + '</textarea></label>' +
    '<label class="full">Receipt (Optional · PDF, JPG or PNG)' + (e.receiptId ? '<span class="sub"> On file: ' + h(e.receiptName) + ' · Choosing a file replaces it</span>' : '') + '<input type="file" id="eRc" accept="' + UP_ACCEPT + '"></label></div>' +
    '<div class="actions">' + (e.id ? '<button class="ub" id="eDel">Delete</button><span class="hspace"></span>' : '') + '<button class="ub" id="eCn">Cancel</button><button class="btn" id="eSv">Save</button></div>', true);
  function paintType() {
    qsa('.ebseg button', m).forEach(function (b) { var on = b.getAttribute('data-t') === st.type; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); });
    var cur = qs('#eCat', m).value || e.categoryId, ok = EB.data.categories.some(function (c) { return c.id === cur && c.type === st.type; });
    qs('#eCat', m).innerHTML = '<option value="">Pick a category</option>' + ebCatOptions(st.type, ok ? cur : '');
  }
  qsa('.ebseg button', m).forEach(function (b) { b.onclick = function () { st.type = b.getAttribute('data-t'); paintType(); }; });
  var pn = function () { qs('#ePnL', m).style.display = qs('#ePay', m).value ? 'none' : ''; };
  qs('#ePay', m).onchange = pn; pn(); paintType();
  qs('#eCn', m).onclick = m.close;
  if (e.id) qs('#eDel', m).onclick = function () { ebDeleteEntry(e); };
  qs('#eSv', m).onclick = function () {
    var b = this, pay = qs('#ePay', m).value.split(':'), file = qs('#eRc', m).files[0], err = function (x) { qs('#ee', m).innerHTML = '<div class="err">' + h(x) + '</div>'; b.disabled = false; };
    if (file) { var bad = upCheck(file); if (bad) return err(bad); }
    b.disabled = true;
    var entry = { id: e.id || '', type: st.type, date: qs('#eDate', m).value, amount: qs('#eAmt', m).value, categoryId: qs('#eCat', m).value, payeeType: pay[0] || '', payeeId: pay[1] || '', payeeName: qs('#ePn', m).value, method: qs('#eMeth', m).value, memo: qs('#eMemo', m).value, txnId: qs('#eTx', m).value };
    api('ebSaveEntry', { entry: entry }).then(function (d) {
      if (!file) return;
      return prepUpload(file).then(function (p) { return api('ebUploadReceipt', { entryId: d.entry.id, name: p.name, mime: 'application/pdf', base64: bytesToB64(p.bytes) }); });
    }).then(function () { m.close(); return ebAfter(e.id ? 'Entry updated.' : 'Entry added.'); }).catch(function (x) { err(x.message); });
  };
}
function ebOpenReceipt(e) {
  var m = modal('<h2>Loading…</h2><div class="loading"><span class="spin"></span></div>', true);
  api('ebGetReceipt', { entryId: e.id }).then(function (f) {
    var bin = atob(f.base64), u = new Uint8Array(bin.length); for (var i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
    var url = URL.createObjectURL(new Blob([u], { type: f.mime })), pdf = /pdf/.test(f.mime);
    qs('.box', m).innerHTML = '<button class="close" aria-label="Close">×</button><h2 style="padding-right:30px;word-break:break-word">' + h(f.name) + '</h2>' + (pdf ? '<div class="pdfv"></div>' : '<img src="' + url + '" alt="" style="max-width:100%">') + '<div class="actions"><a class="btn" href="' + url + '" download="' + h(f.name) + '">Download</a></div>';
    var stop = pdf ? renderPdfPages(qs('.pdfv', m), u, f.name) : null;
    qs('.close', m).onclick = function () { if (stop) stop(); m.close(); URL.revokeObjectURL(url); };
  }).catch(function (x) { m.close(); toast(x.message, 1); });
}

/* ---- Payees ---- */
function ebTinCell(p) { return p.hasTin ? '•••-••-' + h(p.tinLast4) : '<span class="ebwarn">Missing</span>'; }
function ebPayees() {
  var html = '<h2 class="ebh2">Agents <small class="muted">From Transaction Center users</small></h2><div class="ebtable"><table class="ebt"><thead><tr><th>Agent</th><th class="hm">Email</th><th>Default Split</th><th>TIN</th><th class="hm">Address</th><th></th></tr></thead><tbody>' +
    EB.data.agents.map(function (a) {
    var owed = ebPendingVisible().filter(function (p) { return p.type === 'expense' && p.payeeType === 'agent' && p.payeeId === a.id; });
    return '<tr data-a="' + h(a.id) + '"><td data-l="Agent">' + h(a.name) + (a.active ? '' : ' <small class="muted">Inactive</small>') + (owed.length ? ' <span class="ebflag">Pending</span>' : '') + '</td><td data-l="Email" class="hm">' + h(a.email) + '</td><td data-l="Split">' + (a.splitPct === '' ? '—' : h(a.splitPct) + '%') + (a.capAmount === '' || a.capAmount == null ? '' : '<br><small class="muted">Cap ' + ebM(a.capAmount) + '</small>') + '</td><td data-l="TIN">' + ebTinCell(a) + '</td><td data-l="Address" class="hm">' + h(a.address || '—') + '</td><td class="acts">' + (owed.length ? '<button type="button" class="ebred ebAgPend" data-txn="' + h(owed[0].txnId) + '" aria-label="Review Pending CDA Amount for ' + h(a.name) + '"><span aria-hidden="true">!</span> Review</button>' : '') + '<button class="ub sm ebAg">Edit</button></td></tr>';
  }).join('') + '</tbody></table></div>' +
    '<h2 class="ebh2">Vendors <button class="btn sm" id="vAdd">+ Vendor</button></h2>' +
    (EB.data.vendors.length ? '<div class="ebtable"><table class="ebt"><thead><tr><th>Vendor</th><th class="hm">Email / phone</th><th>1099</th><th>TIN</th><th class="hm">Address</th><th></th></tr></thead><tbody>' + EB.data.vendors.map(function (v) {
      return '<tr data-v="' + h(v.id) + '" class="' + (v.archived ? 'arch' : '') + '"><td data-l="Vendor">' + h(v.name) + (v.archived ? ' <small class="muted">Archived</small>' : '') + '</td><td data-l="Contact" class="hm">' + h([v.email, v.phone].filter(Boolean).join(' · ') || '—') + '</td><td data-l="1099">' + (v.is1099 ? '<span class="ebyes">Yes</span>' : 'No') + '</td><td data-l="TIN">' + (v.is1099 ? ebTinCell(v) : (v.hasTin ? '•••-••-' + h(v.tinLast4) : '—')) + '</td><td data-l="Address" class="hm">' + h(v.address || '—') + '</td><td class="acts"><button class="ub sm ebVe">Edit</button></td></tr>';
    }).join('') + '</tbody></table></div>' : '<div class="empty">No vendors yet.</div>');
  return { html: html, wire: function () {
    qs('#vAdd').onclick = function () { ebPayeeModal('vendor', null); };
    qsa('.ebAgPend').forEach(function (b) { b.onclick = function (ev) { ev.stopPropagation(); var batch = ebPendingBatches().filter(function (x) { return x.txnId === b.getAttribute('data-txn'); })[0]; if (batch) ebCdaBatch(batch, b); }; });
    qsa('tr[data-a]').forEach(function (tr) { qs('.ebAg', tr).onclick = function () { ebPayeeModal('agent', EB.data.agents.filter(function (a) { return a.id === tr.getAttribute('data-a'); })[0]); }; });
    qsa('tr[data-v]').forEach(function (tr) { qs('.ebVe', tr).onclick = function () { ebPayeeModal('vendor', EB.data.vendors.filter(function (v) { return v.id === tr.getAttribute('data-v'); })[0]); }; });
  } };
}
function ebPayeeModal(kind, p) {
  var ag = kind === 'agent'; p = p || { name: '', email: '', phone: '', address: '', is1099: true };
  var tinHelp = p.hasTin ? 'On file: •••-••-' + h(p.tinLast4) + '. Type a new one to replace it.' : 'SSN or EIN, 9 digits. Stored encrypted; only the last 4 show here.';
  var m = modal('<h2>' + (ag ? h(p.name) : (p.id ? 'Edit Vendor' : 'New Vendor')) + '</h2><div id="pe"></div><div class="ebform">' +
    (ag ? '<p class="sub full">Name, email and phone come from the Users page. Example split: Enrique Esparza, 90% agent / 10% brokerage.</p><label>Default payout split (% of gross)<input id="pSp" inputmode="decimal" value="' + h(p.splitPct === '' || p.splitPct === undefined ? '' : p.splitPct) + '" placeholder="E.g. 90"></label><label>Annual cap ($)<input id="pCap" inputmode="decimal" value="' + h(p.capAmount === '' || p.capAmount == null ? '' : p.capAmount) + '" placeholder="Optional"></label><label class="full">Cap note<textarea id="pCapN" rows="2" maxlength="240">' + h(p.capNote || '') + '</textarea></label>' :
      '<label class="full">Name<input id="pN" maxlength="120" value="' + h(p.name) + '"></label><label>Email<input id="pE" type="email" maxlength="120" value="' + h(p.email) + '"></label><label>Phone<input id="pPh" type="tel" maxlength="40" value="' + h(p.phone) + '"></label>') +
    '<label class="full">Address (for 1099)<textarea id="pA" rows="2" maxlength="250">' + h(p.address) + '</textarea></label>' +
    '<label>Taxpayer ID (TIN)<input id="pT" inputmode="numeric" autocomplete="off" maxlength="11" placeholder="' + (p.hasTin ? '•••-••-' + h(p.tinLast4) : '123-45-6789') + '"><span class="sub">' + tinHelp + '</span></label>' +
    (p.hasTin ? '<label class="chk"><input type="checkbox" id="pTc"> Remove TIN on file</label>' : '') +
    (ag ? '' : '<label class="chk full"><input type="checkbox" id="p99"' + (p.is1099 ? ' checked' : '') + '> 1099-eligible (include on 1099-NEC)</label>' + (p.id ? '<label class="chk full"><input type="checkbox" id="pAr"' + (p.archived ? ' checked' : '') + '> Archived (hidden from new entries)</label>' : '')) +
    '</div><div class="actions"><button class="ub" id="pCn">Cancel</button><button class="btn" id="pSv">Save</button></div>', true);
  qs('#pCn', m).onclick = m.close;
  qs('#pSv', m).onclick = function () {
    var b = this; b.disabled = true;
    var tin = qs('#pT', m).value.trim(), clr = qs('#pTc', m) && qs('#pTc', m).checked;
    var prof = null;
    if (ag) {
      prof = { userId: p.id, splitPct: qs('#pSp', m).value.trim(), address: qs('#pA', m).value, tin: tin, clearTin: clr };
      if (qs('#pCap', m).value.trim() !== '' || p.capAmount) prof.capAmount = qs('#pCap', m).value.trim();
      if (qs('#pCapN', m).value.trim() !== '' || p.capNote) prof.capNote = qs('#pCapN', m).value;
    }
    var call = ag ? api('ebSaveAgentProfile', { profile: prof })
      : api('ebSaveVendor', { vendor: { id: p.id || '', name: qs('#pN', m).value, email: qs('#pE', m).value.trim(), phone: qs('#pPh', m).value, address: qs('#pA', m).value, tin: tin, clearTin: clr, is1099: qs('#p99', m).checked, archived: !!(qs('#pAr', m) && qs('#pAr', m).checked) } });
    call.then(function () { m.close(); return ebAfter('Saved.'); }).catch(function (x) { b.disabled = false; qs('#pe', m).innerHTML = '<div class="err">' + h(x.message) + '</div>'; });
  };
}

/* ---- Categories ---- */
function ebCats() {
  var col = function (type, label) {
    var cs = EB.data.categories.filter(function (c) { return c.type === type; });
    return '<div class="ebcol"><h2 class="ebh2">' + label + ' <button class="btn sm ebCadd" data-t="' + type + '">+ Add</button></h2><ul class="ebcats">' + cs.map(function (c) {
      var used = EB.data.entries.filter(function (e) { return e.categoryId === c.id; }).length;
      return '<li data-c="' + h(c.id) + '" class="' + (c.archived ? 'arch' : '') + '"><span>' + h(c.name) + (c.archived ? ' <small class="muted">Archived</small>' : '') + (used ? ' <small class="muted">' + used + '</small>' : '') + '</span><button class="ub sm cRen">Rename</button><button class="ub sm cArc">' + (c.archived ? 'Restore' : 'Archive') + '</button></li>';
    }).join('') + '</ul></div>';
  };
  return { html: '<p class="sub">Archived categories stay on past entries and in reports but can\'t be picked for new ones.</p><div class="ebcols">' + col('income', 'Income') + col('expense', 'Expenses') + '</div>', wire: function () {
    qsa('.ebCadd').forEach(function (b) { b.onclick = function () { var t = b.getAttribute('data-t'); promptModal('New ' + t + ' category', 'Name it the way you want it on reports.', 'Add', function (v) { return api('ebSaveCategory', { category: { type: t, name: v } }).then(function () { return ebAfter(); }); }, true); }; });
    qsa('.ebcats li').forEach(function (li) {
      var c = ebCat(li.getAttribute('data-c'));
      qs('.cRen', li).onclick = function () { promptModal('Rename category', 'Past entries keep this category under its new name.', 'Save', function (v) { return api('ebSaveCategory', { category: { id: c.id, name: v, archived: c.archived } }).then(function () { return ebAfter(); }); }, true, c.name); };
      qs('.cArc', li).onclick = function () { var b = this; b.disabled = true; api('ebSaveCategory', { category: { id: c.id, name: c.name, archived: !c.archived } }).then(function () { return ebAfter(c.archived ? 'Category restored.' : 'Category archived.'); }).catch(function (x) { b.disabled = false; toast(x.message, 1); }); };
    });
  } };
}

/* ---- 1099-NEC ---- */
function eb1099View() {
  var y = EB.year || String(ebYear() - (new Date().getMonth() < 3 ? 1 : 0)), years = [], cy = ebYear();
  for (var i = cy; i >= cy - 6; i--) years.push(String(i));
  var html = '<div class="ebbar"><label>Calendar year <select id="yY">' + years.map(function (x) { return '<option' + (x === y ? ' selected' : '') + '>' + x + '</option>'; }).join('') + '</select></label><span class="hspace"></span><button class="ub" id="yCsv" disabled>Export CSV</button><button class="ub" id="yPa" disabled>Print All</button></div><div id="y99"><div class="loading"><span class="spin"></span>Loading…</div></div>';
  return { html: html, wire: function () {
    qs('#yY').onchange = function () { EB.year = this.value; page.keepScroll = true; ebRender(); };
    api('eb1099', { year: y }).then(function (d) {
      var host = qs('#y99'); if (!host) return;
      var P = d.payees, over = P.filter(function (p) { return p.over; }), miss = over.filter(function (p) { return p.missingTin; });
      host.innerHTML = '<div class="ebsum"><div><small>Payees paid</small><b>' + P.length + '</b></div><div><small>At or over $' + d.threshold + '</small><b>' + over.length + '</b></div><div class="' + (miss.length ? 'neg' : '') + '"><small>Missing TIN (over $' + d.threshold + ')</small><b>' + miss.length + '</b></div><div><small>Total paid</small><b>' + ebM(P.reduce(function (s, p) { return s + p.total; }, 0)) + '</b></div></div>' +
        (miss.length ? '<div class="err">Missing taxpayer ID for ' + miss.map(function (p) { return h(p.name); }).join(', ').replace(/\.$/, '') + '. Add it on the Payees tab (request a W-9) before filing.</div>' : '') +
        (P.length ? '<div class="ebtable"><table class="ebt"><thead><tr><th>Payee</th><th>TIN</th><th class="hm">Address</th><th class="r">Box 1 total</th><th>$' + d.threshold + '+</th><th></th></tr></thead><tbody>' + P.map(function (p, k) {
          return '<tr><td data-l="Payee">' + h(p.name) + ' <small class="muted">' + p.payeeType + '</small></td><td data-l="TIN">' + (p.tin ? '<span class="tinm" data-t="' + h(p.tin) + '">•••-••-' + h(p.tin.slice(-4)) + '</span>' : '<span class="ebwarn">Missing</span>') + '</td><td data-l="Address" class="hm">' + (p.address ? h(p.address) : '<span class="ebwarn">Missing</span>') + '</td><td data-l="Total" class="r"><b>' + ebM(p.total) + '</b></td><td data-l="Threshold">' + (p.over ? '<span class="ebflag">Over $' + d.threshold + '</span>' : '<span class="muted">Under</span>') + '</td><td class="acts"><button class="ub sm yPr" data-k="' + k + '">Print / PDF</button></td></tr>';
        }).join('') + '</tbody></table></div><p class="sub">Totals are every expense paid to the agent or 1099-eligible vendor dated in ' + h(d.year) + '. This is a worksheet for 1099-NEC filing, not the IRS form itself.</p>' : '<div class="empty">No payments to agents or 1099 vendors in ' + h(d.year) + '.</div>');
      var sheet = function (p) { return '<div class="ebp-page"><h2>1099-NEC worksheet · ' + h(d.year) + '</h2><table class="ebkv"><tr><th>Payer</th><td>' + h(d.payer.name) + '</td></tr><tr><th>Recipient</th><td>' + h(p.name) + ' (' + p.payeeType + ')</td></tr><tr><th>Recipient TIN</th><td>' + (p.tin ? h(p.tin) : '<b class="ebwarn">MISSING</b>') + '</td></tr><tr><th>Address</th><td>' + (p.address ? h(p.address) : '<b class="ebwarn">MISSING</b>') + '</td></tr><tr><th>Email</th><td>' + h(p.email || '') + '</td></tr><tr><th>Box 1 · Nonemployee Compensation</th><td><b>' + ebM(p.total) + '</b></td></tr><tr><th>Payments</th><td>' + p.count + (p.fromTxns ? ' (' + ebM(p.fromTxns) + ' from transactions)' : '') + '</td></tr><tr><th>$' + d.threshold + ' threshold</th><td>' + (p.over ? 'Reportable' : 'Under threshold') + '</td></tr></table></div>'; };
      qsa('.yPr', host).forEach(function (b) { b.onclick = function () { var p = P[+b.getAttribute('data-k')]; ebPrint('1099-NEC · ' + p.name, sheet(p)); }; });
      qsa('.tinm', host).forEach(function (s) { s.title = 'Click to show'; s.onclick = function () { s.textContent = s.textContent.indexOf('•') >= 0 ? s.getAttribute('data-t') : '•••-••-' + s.getAttribute('data-t').slice(-4); }; });
      var c = qs('#yCsv'), pa = qs('#yPa'); c.disabled = pa.disabled = !P.length;
      c.onclick = function () { ebCsv('1099-NEC-' + d.year + '.csv', [['Year', 'Payee', 'Type', 'TIN', 'Address', 'Email', 'Box 1 total', 'Over threshold', 'Missing TIN']].concat(P.map(function (p) { return [d.year, p.name, p.payeeType, p.tin, p.address, p.email, p.total.toFixed(2), p.over ? 'Yes' : 'No', p.missingTin ? 'Yes' : 'No']; }))); };
      pa.onclick = function () { ebPrint('1099-NEC worksheets · ' + d.year, P.map(sheet).join('')); };
    }).catch(function (x) { var host = qs('#y99'); if (host) host.innerHTML = '<div class="err">' + h(x.message) + '</div>'; });
  } };
}

/* ---- Reports ---- */
function ebReports() {
  var cy = String(ebYear()); if (!EB.rInit) { EB.rInit = 1; EB.rf = cy + '-01-01'; EB.rt = cy + '-12-31'; }
  var from = EB.rf, to = EB.rt, E = EB.data.entries.filter(function (e) { return ebInRange(e, from, to); }), out = '', csv = [], ptitle = '';
  var pendNote = (EB.cdaPending || []).length ? '<p class="sub">Pending signed-CDA amounts are not included in these totals.</p>' : '';
  var reps = [['pl', 'Profit & Loss'], ['cf', 'Cash Flow'], ['payee', 'Expenses by Payee']];
  if (EB.rep === 'pl') {
    var by = { income: {}, expense: {} }, tot = { income: 0, expense: 0 };
    E.forEach(function (e) { by[e.type][e.categoryId] = (by[e.type][e.categoryId] || 0) + e.amount; tot[e.type] += e.amount; });
    var sec = function (type, label) {
      var ids = Object.keys(by[type]).sort(function (a, b) { return by[type][b] - by[type][a]; });
      ids.forEach(function (id) { csv.push([label, ebCat(id).name, by[type][id].toFixed(2)]); });
      csv.push(['Total ' + label, '', tot[type].toFixed(2)]);
      return '<tr class="sec"><th colspan="2">' + label + '</th></tr>' + (ids.length ? ids.map(function (id) { return '<tr><td>' + h(ebCat(id).name) + '</td><td class="r">' + ebM(by[type][id]) + '</td></tr>'; }).join('') : '<tr><td class="muted">None</td><td class="r">' + ebM(0) + '</td></tr>') + '<tr class="tot"><td>Total ' + label + '</td><td class="r">' + ebM(tot[type]) + '</td></tr>';
    };
    csv.unshift(['Section', 'Category', 'Amount']);
    var tb = '<table class="ebt ebrep"><tbody>' + sec('income', 'Income') + sec('expense', 'Expenses') + '<tr class="net ' + (tot.income - tot.expense < 0 ? 'neg' : '') + '"><td>Net income</td><td class="r">' + ebM(tot.income - tot.expense) + '</td></tr></tbody></table>';
    csv.push(['Net income', '', (tot.income - tot.expense).toFixed(2)]);
    var ex = Object.keys(by.expense).sort(function (a, b) { return by.expense[b] - by.expense[a]; }).slice(0, 10).map(function (id) { return { label: ebCat(id).name, a: by.expense[id], neg: true }; });
    out = '<div class="ebrepg"><div>' + tb + '</div><div><h3>Income vs Expenses</h3>' + ebBars([{ label: 'Income', a: tot.income }, { label: 'Expenses', a: tot.expense, neg: true }, { label: 'Net', a: tot.income - tot.expense, neg: tot.income - tot.expense < 0 }], { label: 'Income vs Expenses' }) + '<h3>Top Expense Categories</h3>' + ebBars(ex, { label: 'Expenses by Category' }) + '</div></div>';
    ptitle = 'Profit & Loss'; EB._print = tb;
  } else if (EB.rep === 'cf') {
    var mo = {}, prior = 0;
    EB.data.entries.forEach(function (e) { if (from && e.date < from) prior += e.type === 'income' ? e.amount : -e.amount; });
    E.forEach(function (e) { var k = e.date.slice(0, 7); mo[k] = mo[k] || { i: 0, o: 0 }; mo[k][e.type === 'income' ? 'i' : 'o'] += e.amount; });
    var keys = [], d0 = new Date((from || (E.length ? E.map(function (e) { return e.date; }).sort()[0] : cy + '-01-01')).slice(0, 7) + '-01T12:00:00'), d1 = (to || new Date().toISOString()).slice(0, 7);
    for (var g = 0; g < 240; g++) { var k = d0.toISOString().slice(0, 7); if (k > d1) break; keys.push(k); d0.setMonth(d0.getMonth() + 1); }
    var run = prior, mname = function (k) { return new Date(k + '-15T12:00:00').toLocaleString('en-US', { month: 'short', year: 'numeric' }); };
    csv.push(['Month', 'Money in', 'Money out', 'Net', 'Running balance']);
    var rowsH = keys.map(function (k) { var r = mo[k] || { i: 0, o: 0 }; run += r.i - r.o; csv.push([k, r.i.toFixed(2), r.o.toFixed(2), (r.i - r.o).toFixed(2), run.toFixed(2)]); return '<tr><td>' + h(mname(k)) + '</td><td class="r">' + ebM(r.i) + '</td><td class="r">' + ebM(r.o) + '</td><td class="r ' + (r.i - r.o < 0 ? 'neg' : '') + '">' + ebM(r.i - r.o) + '</td><td class="r"><b>' + ebM(run) + '</b></td></tr>'; }).join('');
    var tb2 = '<table class="ebt ebrep"><thead><tr><th>Month</th><th class="r">In</th><th class="r">Out</th><th class="r">Net</th><th class="r">Running balance</th></tr></thead><tbody>' + (prior ? '<tr class="muted"><td>Opening balance (before ' + h(fmtDate(from)) + ')</td><td></td><td></td><td></td><td class="r">' + ebM(prior) + '</td></tr>' : '') + rowsH + '</tbody></table>';
    out = '<div class="ebrepg"><div class="ebtable">' + tb2 + '</div><div><h3>Monthly in / Out</h3>' + ebBars(keys.map(function (k) { var r = mo[k] || { i: 0, o: 0 }; return { label: mname(k), a: r.i, b: r.o }; }), { pair: true, label: 'Monthly Cash Flow' }) + '</div></div>';
    ptitle = 'Cash Flow'; EB._print = tb2;
  } else {
    var pp = {}, tt = 0;
    E.forEach(function (e) { if (e.type !== 'expense') return; var k = e.payeeName || '(no payee)'; pp[k] = pp[k] || { a: 0, n: 0, t: e.payeeType }; pp[k].a += e.amount; pp[k].n++; tt += e.amount; });
    var ks = Object.keys(pp).sort(function (a, b) { return pp[b].a - pp[a].a; });
    csv.push(['Payee', 'Payee type', 'Payments', 'Total', 'Share']);
    var tb3 = '<table class="ebt ebrep"><thead><tr><th>Payee</th><th class="r">Payments</th><th class="r">Total</th><th class="r">Share</th></tr></thead><tbody>' + ks.map(function (k) { var sh = tt ? Math.round(pp[k].a / tt * 1000) / 10 : 0; csv.push([k, pp[k].t || 'other', pp[k].n, pp[k].a.toFixed(2), sh + '%']); return '<tr><td>' + h(k) + (pp[k].t === 'agent' ? ' <small class="muted">Agent</small>' : '') + '</td><td class="r">' + pp[k].n + '</td><td class="r">' + ebM(pp[k].a) + '</td><td class="r">' + sh + '%</td></tr>'; }).join('') + '<tr class="tot"><td>Total expenses</td><td></td><td class="r">' + ebM(tt) + '</td><td></td></tr></tbody></table>';
    out = '<div class="ebrepg"><div class="ebtable">' + tb3 + '</div><div><h3>Top Payees</h3>' + ebBars(ks.slice(0, 12).map(function (k) { return { label: k, a: pp[k].a, neg: true }; }), { label: 'Expenses by Payee' }) + '</div></div>';
    ptitle = 'Expenses by Payee'; EB._print = tb3;
  }
  var html = pendNote + '<div class="seg ebrseg" role="group" aria-label="Report">' + reps.map(function (r) { return '<button type="button" data-r="' + r[0] + '" class="' + (EB.rep === r[0] ? 'on' : '') + '" aria-pressed="' + (EB.rep === r[0]) + '">' + r[1] + '</button>'; }).join('') + '</div>' +
    '<div class="ebfilt"><label>From<input type="date" id="rF" value="' + h(from) + '"></label><label>To<input type="date" id="rT" value="' + h(to) + '"></label><div class="ebpre"><button class="ub sm" data-p="ty">This Year</button><button class="ub sm" data-p="ly">Last Year</button><button class="ub sm" data-p="tm">This Month</button><button class="ub sm" data-p="all">All Time</button></div><span class="hspace"></span><button class="ub" id="rCsv">Export CSV</button><button class="ub" id="rPr">Print</button></div>' + out;
  return { html: html, wire: function () {
    var re = function () { page.keepScroll = true; ebRender(); };
    qsa('.ebrseg button').forEach(function (b) { b.onclick = function () { EB.rep = b.getAttribute('data-r'); re(); }; });
    qs('#rF').onchange = function () { EB.rf = this.value; re(); }; qs('#rT').onchange = function () { EB.rt = this.value; re(); };
    qsa('.ebpre button').forEach(function (b) { b.onclick = function () { var p = b.getAttribute('data-p'), y = ebYear(), n = new Date(); if (p === 'ty') { EB.rf = y + '-01-01'; EB.rt = y + '-12-31'; } else if (p === 'ly') { EB.rf = (y - 1) + '-01-01'; EB.rt = (y - 1) + '-12-31'; } else if (p === 'tm') { var mm = n.toISOString().slice(0, 7); EB.rf = mm + '-01'; EB.rt = new Date(n.getFullYear(), n.getMonth() + 1, 0, 12).toISOString().slice(0, 10); } else { EB.rf = ''; EB.rt = ''; } re(); }; });
    qs('#rCsv').onclick = function () { ebCsv('e-books-' + EB.rep + '-' + (from || 'all') + '_' + (to || 'today') + '.csv', csv); };
    qs('#rPr').onclick = function () { ebPrint(ptitle + ebRangeLabel(from, to), EB._print + qs('.ebrepg > div:last-child').innerHTML); };
  } };
}

/* ---------------- login / password ---------------- */
function loginView(msg) {
  var noApi = !CFG.API_URL && !DEMO;
  $app.innerHTML = '<div class="login"><form class="box" id="lf" autocomplete="on"><h1 class="app">' + titleMark('tc-lg') + '</h1>' +
    (msg ? '<div class="err">' + h(msg) + '</div>' : '') +
    (noApi ? '<div class="ok">The secure backend is being connected. Sign-in opens as soon as setup is finished.<br><a href="?demo=1">Preview with sample data</a></div>' : '') +
    (DEMO ? '<div class="ok">Demo preview. Sign in as <b>admin@demo.test</b> or <b>agent@demo.test</b> with password <b>demo</b>.</div>' : '') +
    '<div class="f"><label for="lu">Email</label><input id="lu" type="email" autocomplete="username" autocapitalize="none" spellcheck="false" inputmode="email" required></div>' +
    '<div class="f"><label for="lp">Password</label><input id="lp" type="password" autocomplete="current-password" required></div>' +
    '<button class="btn" id="lb"' + (noApi ? ' disabled' : '') + '>Sign in</button><div class="fine"><a href="#" id="lc">First Time or Forgot Password?</a><br>Private system · Access is logged.</div></form></div>';
  qs('#lc').onclick = function (e) { e.preventDefault(); codeView(qs('#lu').value.trim()); };
  qs('#lf').onsubmit = function (e) {
    e.preventDefault(); var b = qs('#lb'); b.disabled = true; b.innerHTML = '<span class="spin"></span>Signing in…';
    api('login', { email: qs('#lu').value.trim().toLowerCase(), username: qs('#lu').value.trim().toLowerCase(), password: qs('#lp').value, deviceToken: getDeviceToken() || '' }).then(function (d) {
      if (d && d.needsOtp) return otpView(d);
      finishLogin(d);
    }).catch(function (err) { var em = qs('#lu').value; loginView(err.message); qs('#lu').value = em; qs('#lp').focus(); });
  };
}
function otpView(ch, msg, okMsg) {
  var hint = (ch && ch.emailHint) || 'your account email';
  $app.innerHTML = '<div class="login"><form class="box" id="of" autocomplete="on"><h1 class="app">' + titleMark('tc-lg') + '</h1>' +
    '<h2 style="font-size:17px;margin:0 0 6px">Enter Your Sign-In Code</h2>' +
    '<p class="sub" style="margin:0 0 14px">We emailed a 6-digit code to <b>' + h(hint) + '</b>. It expires in about 10 minutes. Check spam if you don’t see it.</p>' +
    (msg ? '<div class="err">' + h(msg) + '</div>' : '') + (okMsg ? '<div class="ok">' + h(okMsg) + '</div>' : '') +
    '<div class="f"><label for="oc">Code</label><input id="oc" type="text" inputmode="numeric" autocomplete="one-time-code" maxlength="6" pattern="[0-9]{6}" required></div>' +
    '<label class="sub" style="display:flex;gap:8px;align-items:flex-start;margin:0 0 14px;font-size:13px"><input id="ot" type="checkbox" checked style="margin-top:3px"> Trust this device for 30 days. We won’t ask for a code again on this browser until then.</label>' +
    '<button class="btn" id="ob">Verify and Sign in</button>' +
    '<div class="fine"><a href="#" id="or">Send a new code</a> · <a href="#" id="obk">Back to Sign in</a></div></form></div>';
  qs('#obk').onclick = function (e) { e.preventDefault(); loginView(); };
  qs('#or').onclick = function (e) {
    e.preventDefault();
    api('resendLoginOtp', { challengeId: ch.challengeId }).then(function (d) {
      otpView({ challengeId: ch.challengeId, emailHint: (d && d.emailHint) || hint }, '', 'A new code is on its way.');
    }).catch(function (err) { otpView(ch, err.message); });
  };
  qs('#of').onsubmit = function (e) {
    e.preventDefault(); var b = qs('#ob'); b.disabled = true; b.innerHTML = '<span class="spin"></span>Verifying…';
    api('verifyLoginOtp', { challengeId: ch.challengeId, code: qs('#oc').value.trim(), rememberDevice: qs('#ot').checked, deviceLabel: (navigator.userAgent || '').slice(0, 120) })
      .then(finishLogin)
      .catch(function (err) { otpView(ch, err.message); });
  };
  setTimeout(function () { var el = qs('#oc'); if (el) el.focus(); }, 30);
}
/* First sign-in and forgot password: a 6-digit code is emailed from Enrique's Apps Script account. */
function codeView(email, step, msg, okMsg, need) {
  var two = step === 2; need = need || [];
  $app.innerHTML = '<div class="login"><form class="box" id="cf" autocomplete="on"><h1 class="app">' + titleMark('tc-lg') + '</h1>' +
    '<h2 style="font-size:17px;margin:0 0 6px">' + (two ? 'Enter Your Code' : 'Set Up or Reset Your Password') + '</h2>' +
    '<p class="sub" style="margin:0 0 14px">' + (two ? 'We emailed a 6-digit code to <b>' + h(email) + '</b>. It expires in 15 minutes. Check spam if you don’t see it.' : 'Enter the email address the office registered for you. We’ll email you a code.') + '</p>' +
    (msg ? '<div class="err">' + h(msg) + '</div>' : '') + (okMsg ? '<div class="ok">' + h(okMsg) + '</div>' : '') +
    (two ? '<input type="hidden" id="ce" value="' + h(email) + '"><div class="f"><label for="cc">Code</label><input id="cc" type="text" inputmode="numeric" autocomplete="one-time-code" maxlength="6" pattern="[0-9]{6}" required></div>' +
      '<div class="f"><label for="c1">New Password</label><input id="c1" type="password" autocomplete="new-password" minlength="10" required></div>' +
      '<div class="f"><label for="c2">Repeat New Password</label><input id="c2" type="password" autocomplete="new-password" required></div>' +
      '<p class="sub" style="font-size:12px;margin:0 0 12px">At least 10 characters with letters and numbers.</p>' +
      (need.indexOf('firstName') >= 0 ? '<div class="f"><label for="cfn">First name</label><input id="cfn" type="text" autocomplete="given-name" maxlength="50" required></div>' : '') +
      (need.indexOf('lastName') >= 0 ? '<div class="f"><label for="cln">Last name</label><input id="cln" type="text" autocomplete="family-name" maxlength="50" required></div>' : '') +
      (need.indexOf('phone') >= 0 ? '<div class="f"><label for="cph">Phone</label><input id="cph" type="tel" inputmode="tel" autocomplete="tel" placeholder="000-000-0000" required></div>' : '')
      : '<div class="f"><label for="ce">Email</label><input id="ce" type="email" autocomplete="username" autocapitalize="none" spellcheck="false" inputmode="email" value="' + h(email) + '" required></div>') +
    '<button class="btn" id="cb">' + (two ? 'Save Password and Sign in' : 'Email Me a Code') + '</button><div class="fine">' + (two ? '<a href="#" id="cr">Send a new code</a> · ' : '') + '<a href="#" id="cbk">Back to Sign in</a></div></form></div>';
  qs('#cbk').onclick = function (e) { e.preventDefault(); loginView(); };
  if (qs('#cr')) qs('#cr').onclick = function (e) { e.preventDefault(); codeView(email); };
  if (qs('#cph')) qs('#cph').oninput = function () { this.value = fmtPhone(this.value); };
  if (two && codeView.keep) { qs('#cc').value = codeView.keep; codeView.keep = ''; }
  function unsupported(err) { return /unknown action/i.test(err.message) ? 'Password setup by email isn’t switched on yet. Ask Enrique to reset your password.' : err.message; }
  qs('#cf').onsubmit = function (e) {
    e.preventDefault(); var b = qs('#cb'), em = qs('#ce').value.trim().toLowerCase();
    if (!two) {
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(em)) return codeView(em, 1, 'Enter a valid email address.');
      b.disabled = true; b.innerHTML = '<span class="spin"></span>Sending…';
      return api('requestPasswordCode', { email: em }).then(function () { codeView(em, 2, '', 'If that email has an account, a code is on its way.'); }).catch(function (err) { codeView(em, 1, unsupported(err)); });
    }
    var p1 = qs('#c1').value;
    if (p1 !== qs('#c2').value) return codeView(em, 2, 'The new passwords do not match.');
    if (p1.length < 10 || !/[A-Za-z]/.test(p1) || !/\d/.test(p1)) return codeView(em, 2, 'Use at least 10 characters with letters and numbers.');
    var body = { email: em, code: qs('#cc').value.trim(), newPassword: p1 };
    if (qs('#cfn')) body.firstName = qs('#cfn').value.trim();
    if (qs('#cln')) body.lastName = qs('#cln').value.trim();
    if (qs('#cph')) { body.phone = qs('#cph').value.trim(); if (phoneDigits(body.phone).length !== 10) return codeView(em, 2, 'Enter a 10-digit phone number (000-000-0000).', '', need); }
    if ((qs('#cfn') && !body.firstName) || (qs('#cln') && !body.lastName)) return codeView(em, 2, 'Enter your first and last name.', '', need);
    b.disabled = true; b.innerHTML = '<span class="spin"></span>Saving…';
    api('resetPasswordWithCode', body).then(function (d) { storeToken(d.token); S.user = d.user; toast('Password saved. You’re signed in.'); location.hash = '#/'; render(); })
      .catch(function (err) {
        // 1.4.4: first name, last name and phone are required; the code isn't used up, so keep it and ask for the missing details.
        if (err.code === 'PROFILE_REQUIRED') { codeView.keep = body.code; return codeView(em, 2, err.message, '', err.fields || ['phone']); }
        codeView(em, 2, unsupported(err), '', need);
      });
  };
}
function passwordView(forced) {
  var inner = '<div style="max-width:520px"><h1>' + (forced ? 'Set Your Password' : 'Change Password') + '</h1><p class="sub">' + (forced ? 'Choose your own password before continuing. ' : '') + 'At least 10 characters with letters and numbers.</p>' +
    (forced ? '' : '<div class="card gb" id="acct" style="margin-bottom:14px"><h3>' + h(uName(S.user)) + '</h3><small>' + h(roleLabel(S.user)) + '</small></div>') +
    '<form class="card gb" id="pf"><div id="pe"></div><div class="f" style="margin-bottom:12px"><label>Current password</label><input type="password" id="p0" autocomplete="current-password" required></div>' +
    '<div class="f" style="margin-bottom:12px"><label>New Password</label><input type="password" id="p1" autocomplete="new-password" minlength="10" required></div>' +
    '<div class="f"><label>Repeat New Password</label><input type="password" id="p2" autocomplete="new-password" required></div><div class="actions">' + (forced ? '<button type="button" class="ub" id="pout">Sign Out</button>' : '') + '<button class="btn">Save Password</button></div></form></div>';
  if (forced) {
    $app.innerHTML = '<header><a class="brand">' + titleMark('tc-sm') + '</a></header><main>' + inner + '</main>';
    qs('#pout').onclick = function () { api('logout').catch(function () { }); signOutLocal(); render(); };
  } else page('', inner);
  qs('#pf').onsubmit = function (e) {
    e.preventDefault(); var p1 = qs('#p1').value;
    if (p1 !== qs('#p2').value) { qs('#pe').innerHTML = '<div class="err">The new passwords do not match.</div>'; return; }
    if (p1.length < 10 || !/[A-Za-z]/.test(p1) || !/\d/.test(p1)) { qs('#pe').innerHTML = '<div class="err">Use at least 10 characters with letters and numbers.</div>'; return; }
    api('changePassword', { current: qs('#p0').value, newPassword: p1 }).then(function (d) { if (d.token) storeToken(d.token); S.user = d.user; toast('Password saved.'); location.hash = '#/'; render(); })
      .catch(function (err) { qs('#pe').innerHTML = '<div class="err">' + h(err.message) + '</div>'; });
  };
}

/* ---------------- dashboard ---------------- */
function statusPill(st) {
  var c = { 'Active': 'p-ok', 'In Escrow': 'p-pend', 'Closed': 'p-dark', 'Expired Contract': 'p-miss', 'Cancelled': 'p-miss' }[st] || 'p-miss';
  return '<span class="pill ' + c + '">' + h(st) + '</span>';
}
function tileHtml(t) {
  var p = t.progress || {}, pct = p.required ? Math.round(p.approved / p.required * 100) : 0;
  var pills = statusPill(t.status) + (p.rejected ? '<span class="pill p-rej"><span class="rt">' + p.rejected + ' Rejected</span></span>' : '') + (p.pending ? '<span class="pill p-pend">' + p.pending + ' Pending</span>' : '') + (t.cancelPending ? '<span class="pill p-rej"><span class="rt">Cancel Requested</span></span>' : '');
  return '<a class="tile ' + (p.rejected || t.cancelPending ? 'rb' : 'gb') + '" href="#/t/' + h(t.id) + '"><div class="pills">' + pills + '</div>' + addrHtml(t, 'h3', 'tline') + '<p>' + h(t.typeLabel) + ' · ' + h(t.keyDate) + '</p><p>' + h(t.clients) + '</p>' +
    ((isAdmin() && S.scope === 'company') || isTC() || S.scope === 'team' ? '<p>' + h(agentRole(t)) + ': ' + h(t.agentName) + '</p>' : '') + (t.tcName && !isTC() ? '<p>TC: ' + h(t.tcName) + '</p>' : '') + '<div class="grow"></div><div class="bar"><i style="width:' + pct + '%"></i></div><p>' + (p.approved || 0) + '/' + (p.required || 0) + ' required docs approved</p></a>';
}
function dashView() {
  if (S.scope === 'team' && !isLeader()) S.scope = 'personal';
  var teamId = isAdmin() && S.scope === 'company' && S.teamId ? S.teamId : undefined, ck = 'dash:' + S.scope + ':' + (teamId || '');
  swr({ active: 'dash', get: function () { return LC.get(ck); }, put: function (d, g) { LC.set(ck, d, g); },
    fetch: function () { return api('dashboard', { scope: S.scope, teamId: teamId }); }, draw: function (d) {
    S.dash = d; if (isAdmin()) S.badges.review = (d.pendingReview || 0) + (d.cancelRequests || 0);
    var c = d.counts, st = d.stats;
    var statDefs = [['type:listing', c.listings, 'Listings'], ['type:purchase', c.purchases, 'Purchases'], ['Active', c.Active, 'Active'], ['In Escrow', c['In Escrow'], 'In Escrow'], ['Closed', c.Closed, 'Closed'], ['Expired Contract', c['Expired Contract'], 'Expired']];
    var extra = [];
    if (c.leaseListings) extra.push(c.leaseListings + ' lease listings'); if (c.leases) extra.push(c.leases + ' leases'); if (c.referrals) extra.push(c.referrals + ' referrals'); if (c.Cancelled) extra.push(c.Cancelled + ' cancelled');
    var inner = '<div class="top"><div><h1>' + (S.scope === 'company' ? 'Company Transactions' : S.scope === 'team' ? 'My Team' : isTC() ? 'My TC Files' : 'My Transactions') + '</h1><p class="sub">' + h(S.scope === 'company' ? (d.team ? d.team.name : 'All agents') : S.scope === 'team' ? (d.team ? d.team.name : 'Team') + ' · ' + (d.team ? d.team.agents.length : 0) + ' agents' : isTC() ? uName(S.user) + ' · Files you created or coordinate' : uName(S.user)) + ' · ' + d.transactions.length + ' files' + (extra.length ? ' · ' + extra.join(' · ') : '') + '</p></div>' +
      '<div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap">' + (isAdmin() ? '<div class="seg"><button data-s="personal" class="' + (S.scope === 'personal' ? 'on' : '') + '">Personal</button><button data-s="company" class="' + (S.scope === 'company' ? 'on' : '') + '">Company</button></div>' : '') +
      (isAdmin() && S.scope === 'company' && d.teams && d.teams.length ? '<select id="teamF" class="teamf" aria-label="Filter by team"><option value="">All teams</option>' + d.teams.map(function (x) { return '<option value="' + h(x.id) + '"' + (x.id === S.teamId ? ' selected' : '') + '>' + h(x.name) + '</option>'; }).join('') + '</select>' : '') +
      (isLeader() && !isTC() ? '<div class="seg"><button data-s="personal" class="' + (S.scope === 'personal' ? 'on' : '') + '">My Transactions</button><button data-s="team" class="' + (S.scope === 'team' ? 'on' : '') + '">My Team</button></div>' : '') + (canCreate() ? '<a class="btn" href="#/new">+ New Transaction</a>' : '') + '</div></div>' +
      (isAdmin() && S.badges.review ? '<a class="ok" href="#/review" style="display:block;text-decoration:none"><b>' + d.pendingReview + '</b> checklist item(s) waiting for review' + (d.cancelRequests ? ' · <b>' + d.cancelRequests + '</b> cancellation request(s)' : '') + ' → Open Review</a>' : '') +
      '<div class="stats">' + statDefs.map(function (s) { return '<button class="stat gb' + (S.filter === s[0] ? ' on' : '') + '" data-f="' + h(s[0]) + '"><b>' + (s[1] || 0) + '</b><span>' + s[2] + '</span></button>'; }).join('') + '</div>' +
      '<div class="vol gb"><div class="ttl">Closed in the last 12 months' + (S.scope === 'company' ? ' · Company' : '') + '</div><div><span>Closed deals</span><b>' + st.closedCount + '</b></div><div><span>Seller volume (' + st.sellerSides + ')</span><b>' + moneyShort(st.sellerVolume) + '</b></div><div><span>Buyer volume (' + st.buyerSides + ')</span><b>' + moneyShort(st.buyerVolume) + '</b></div><div><span>Combined volume</span><b class="gt">' + moneyShort(st.combinedVolume) + '</b></div></div>' +
      (d.goals && S.scope === 'personal' && !isTC() ? goalBars(d.goals) : '') + (d.team ? teamTable(d.team) : '') +
      '<div class="chips">' + [['', 'All'], ['open', 'Open'], ['type:listing', 'Listings'], ['type:purchase', 'Purchases'], ['type:lease_listing', 'Lease Listings'], ['type:lease', 'Leases'], ['type:referral', 'Referrals'], ['Active', 'Active'], ['In Escrow', 'In Escrow'], ['Closed', 'Closed'], ['Expired Contract', 'Expired'], ['Cancelled', 'Cancelled']].map(function (x) { return '<button class="chip' + (S.filter === x[0] ? ' on' : '') + '" data-f="' + h(x[0]) + '">' + x[1] + '</button>'; }).join('') + '</div>' +
      '<div class="grid" id="tiles"></div>';
    page('dash', inner, function () {
      drawTiles();
      qsa('[data-f]').forEach(function (b) { b.onclick = function () { var f = b.getAttribute('data-f'); S.filter = (S.filter === f && b.classList.contains('stat')) ? '' : f; qsa('[data-f]').forEach(function (x) { x.classList.toggle('on', x.getAttribute('data-f') === S.filter); }); drawTiles(); }; });
      qsa('.seg button[data-s]').forEach(function (b) { b.onclick = function () { S.scope = b.getAttribute('data-s'); S.filter = ''; dashView(); }; });
      if (qs('#teamF')) qs('#teamF').onchange = function () { S.teamId = this.value; S.filter = ''; dashView(); };
    });
  } });
}
function drawTiles() {
  var f = S.filter, list = S.dash.transactions.filter(function (t) {
    if (!f) return true; if (f === 'open') return t.status === 'Active' || t.status === 'In Escrow';
    if (f.indexOf('type:') === 0) return t.type === f.slice(5); return t.status === f;
  });
  qs('#tiles').innerHTML = list.length ? list.map(tileHtml).join('') : '<div class="card gb"><b>No transactions here yet.</b>' + (canCreate() ? '<p class="sub" style="margin:6px 0 0">Start one with <a href="#/new">+ New Transaction</a>.</p>' : '') + '</div>';
}

/* ---------------- new transaction ---------------- */
function newView(type) {
  var tcMode = isTC();
  var agentsP = isAdmin() ? api('listUsers') : Promise.resolve(null);
  var peopleP = (S.tcApi && !isAdmin()) ? api('listPeople') : Promise.resolve(null);
  Promise.all([agentsP, peopleP, loadPreferredPartners()]).then(function (res) {
    var users = res[0], ppl = res[1], me = S.user.id;
    var tcOpts = function (list) { return '<option value="">None</option>' + list.map(function (u) { return '<option value="' + h(u.id) + '">' + h(uName(u)) + '</option>'; }).join(''); };
    var people = '';
    if (users) {
      var act = users.filter(function (u) { return u.active; });
      people = '<div class="card gb"><h3>Agent' + (S.tcApi ? ' &amp; coordinator' : '') + '</h3><div class="fgrid"><div class="f w2"><label>File belongs to</label><select id="agentId">' + act.filter(function (u) { return !S.tcApi || rolesOf(u).indexOf('tc') < 0 || rolesOf(u).length > 1; }).map(function (u) { return '<option value="' + h(u.id) + '"' + (u.id === me ? ' selected' : '') + '>' + h(uName(u)) + (u.role === 'admin' ? ' (admin)' : '') + '</option>'; }).join('') + '</select></div>' +
        (S.tcApi ? '<div class="f"><label>Transaction coordinator</label><select id="tcId">' + tcOpts(act.filter(function (u) { return rolesOf(u).indexOf('tc') >= 0; })) + '</select></div>' : '') + '</div>' + (S.tcApi ? TC_AGR : '') + '</div>';
    } else if (ppl && tcMode) {
      var ags = ppl.agents.filter(function (u) { return u.id !== me; });
      people = '<div class="card gb"><h3>Agent</h3><p class="sub" style="margin:0 0 12px">Pick the agent this file belongs to. It shows up in their files as their own, with you as the coordinator.</p><div class="fgrid"><div class="f w2"><label>Agent <span class="req">*</span></label><select id="agentId" required><option value="">Choose the agent…</option>' + ags.map(function (u) { return '<option value="' + h(u.id) + '">' + h(uName(u)) + '</option>'; }).join('') + '</select></div></div></div>';
    } else if (ppl) {
      people = '<div class="card gb"><h3>Transaction Coordinator</h3><p class="sub" style="margin:0 0 12px">Is there a TC on this file? They can upload and edit details but can’t approve anything. Optional.</p><div class="fgrid"><div class="f w2"><label>TC</label><select id="tcId">' + tcOpts(ppl.tcs.filter(function (u) { return u.id !== me; })) + '</select></div></div>' + TC_AGR + '</div>';
    }
    var inner = '<h1>New Transaction</h1><p class="sub">Choose the type, then answer the intake questions. The checklist unlocks once intake is complete.</p>' +
      '<div class="types">' + TYPES.map(function (t) { return '<button class="type' + (type === t.k ? ' sel' : '') + '" data-t="' + t.k + '">' + t.l + '<small>' + t.d + '</small></button>'; }).join('') + '</div>' +
      (type ? '<form id="nf" novalidate><div id="ne"></div>' +
        people +
        formHtml(type, {}, 'n') + '<div class="actions"><a class="ub" href="#/">Cancel</a><button class="btn" id="nb">Create &amp; Open Checklist</button></div></form>' : '');
    page('new', inner, function () {
      qsa('.type').forEach(function (b) { b.onclick = function () { newView(b.getAttribute('data-t')); }; });
      var form = qs('#nf'); if (!form) return;
      form.setAttribute('data-type', type); wireForm(form); wireCrmPick(form);
      form.onsubmit = function (e) {
        e.preventDefault(); var r = readForm(form);
        if (tcMode && qs('#agentId') && !qs('#agentId').value) r.missing.unshift('Agent');
        if (qs('#tcId') && qs('#tcId').value && qs('#tcAgr') && !qs('#tcAgr').checked) r.missing.push('Written TC agreement on file');
        if (r.missing.length) { qs('#ne').innerHTML = '<div class="err">Please complete: ' + h(r.missing.join(', ')) + '</div>'; qs('#ne').scrollIntoView({ behavior: 'smooth' }); return; }
        var b = qs('#nb'); b.disabled = true; b.innerHTML = '<span class="spin"></span>Creating folder…';
        api('createTransaction', { type: type, intake: r.intake, agentId: qs('#agentId') ? qs('#agentId').value : undefined, tcId: qs('#tcId') && qs('#tcId').value ? qs('#tcId').value : undefined, tcAgreementOnFile: qs('#tcId') && qs('#tcId').value ? true : undefined }).then(function (d) { toast('Transaction created. Checklist unlocked.'); location.hash = '#/t/' + d.id; })
          .catch(function (err) { b.disabled = false; b.textContent = 'Create & Open Checklist'; qs('#ne').innerHTML = '<div class="err">' + h(err.message) + '</div>'; qs('#ne').scrollIntoView({ behavior: 'smooth' }); });
      };
    });
  }).catch(function (e) { failView('new', e); });
}

/* ---------------- transaction view ---------------- */
function itemPill(s, req) {
  if (req === false && (!s || s === 'Missing')) return '<span class="pill p-opt">Not Required</span>';
  return '<span class="pill ' + ({ Approved: 'p-ok', Rejected: 'p-rej', Pending: 'p-pend', Missing: 'p-miss' }[s] || 'p-miss') + '">' + (s === 'Rejected' ? '<span class="rt">Rejected</span>' : ({ Pending: 'Uploaded – Pending Review' }[s] || h(s))) + '</span>';
}
/* Missing Only filters the checklist view. A missing item is required and not Approved, so Missing, Pending (uploaded, awaiting review), Rejected, and any other non-Approved status stay. Not Required and Approved are hidden. Nothing is written back to the file. */
var MISS_ONLY_KEY = 'tc_missing_only';
function checklistItemMissing(it) { return !!(it && it.req && it.status !== 'Approved'); }
function checklistMissingOnly() {
  if (S.missingOnly === true || S.missingOnly === false) return S.missingOnly;
  try { S.missingOnly = localStorage.getItem(MISS_ONLY_KEY) === '1'; } catch (e) { S.missingOnly = false; }
  return S.missingOnly;
}
function setChecklistMissingOnly(on) {
  S.missingOnly = !!on;
  try { localStorage.setItem(MISS_ONLY_KEY, S.missingOnly ? '1' : '0'); } catch (e) { /* private mode keeps the choice for this visit */ }
}
function invText(v) {
  var s = String(v == null ? '' : v).replace(/\s+/g, ' ').trim();
  if (!s || s === 'undefined' || s === 'null' || s === 'NaN') return '';
  return s;
}
function invNames(arr) {
  if (!arr) return '';
  if (typeof arr === 'string') return invText(arr);
  if (!Array.isArray(arr)) return invText(arr.name || arr);
  return arr.map(function (x) { return invText(x && (typeof x === 'string' ? x : x.name)); }).filter(Boolean).join(', ');
}
function invoiceDate() {
  var d = new Date();
  return String(d.getMonth() + 1).padStart(2, '0') + '/' + String(d.getDate()).padStart(2, '0') + '/' + d.getFullYear();
}
function invoiceUrl(t) {
  t = t || {};
  var a = addrLines(t), i = t.intake || {};
  var q = [];
  function add(k, v) { v = invText(v); if (v) q.push(encodeURIComponent(k) + '=' + encodeURIComponent(v)); }
  add('address1', a[0] || i.location || t.title);
  add('address2', a[1] || (t.type === 'referral' ? i.location : ''));
  add('agent', t.agentName || uName(S.user));
  add('escrow', i.escrowNumber || t.escrowNumber || '');
  add('client', invNames(i.buyers) || invNames(i.sellers) || i.clientName || [invNames(i.tenants), invNames(i.landlords)].filter(Boolean).join(', ') || '');
  add('date', invoiceDate());
  add('txnId', t.id);
  add('back', location.pathname + location.search + '#/t/' + invText(t.id));
  return '../forms/invoice.html' + (q.length ? '?' + q.join('&') : '');
}
function invoiceBtn() {
  return '<button type="button" class="ub invBtn" id="invBtn">Invoice</button>';
}
function openInvoice(t) {
  location.href = invoiceUrl(t);
}
function missingOnlySwitch() {
  var on = checklistMissingOnly();
  return '<button type="button" class="missw" id="missOnly" role="switch" aria-checked="' + (on ? 'true' : 'false') + '" aria-label="Missing Only"><span class="missw-lab">Missing Only</span><span class="missw-ui" aria-hidden="true"></span></button>';
}
function wireMissingOnly() {
  var sw = qs('#missOnly'); if (!sw) return;
  sw.onclick = function () {
    var on = sw.getAttribute('aria-checked') !== 'true';
    setChecklistMissingOnly(on);
    sw.setAttribute('aria-checked', on ? 'true' : 'false');
    if (S.tab === 'checklist') drawTab();
  };
}
var PHASE_LABEL = { listing: 'Listing', purchase: 'Purchase', purchase_buyer: 'Purchase', purchase_seller: 'Purchase', lease_listing: 'Lease Listing', lease: 'Lease', lease_landlord: 'Lease', lease_tenant: 'Lease', referral: 'Referral' };
function phaseLabel(p) { p = String(p || ''); return PHASE_LABEL[p] || p.replace(/_(buyer|seller|landlord|tenant|both)$/, '').split('_').map(function (w) { return w.charAt(0).toUpperCase() + w.slice(1).toLowerCase(); }).join(' '); }
function txnView(id, keep) {
  if (!keep) S.tab = 'checklist';
  var ck = 't:' + id;
  var fetch2 = function () {   // both calls at once; a CDA error never hides the file
    var cdaP = api('cdaGet', { txnId: id }).then(function (pack) { return { ok: true, pack: pack }; }, function (err) { return { ok: false, err: err }; });
    return api('getTransaction', { id: id }).then(function (d) {
      return cdaP.then(function (r) {
        if (r.ok) d.cdaPack = r.pack;
        else { d.cdaPack = null; if (r.err && r.err.code !== 'AUTH' && !/unknown action/i.test(r.err.message || '')) toast(r.err.message, 1); }
        return d;
      });
    });
  };
  var draw = function (d) { S.txn = d; drawTxn(); };
  if (keep || (S.txn && S.txn.txn.id === id)) {   // refresh of the open file (e.g. after a save): fresh data only, no flash
    var my = ++NAVSEQ, gen = LC.gen;
    fetch2().then(function (d) { LC.set(ck, d, gen); if (my !== NAVSEQ) return; page.keepScroll = !!keep; draw(d); }).catch(function (e) { if (my !== NAVSEQ || (e && e.code === 'AUTH') || !S.user) return; failView('dash', e); });
    return;
  }
  swr({ active: 'dash', get: function () { return LC.get(ck); }, put: function (d, g) { LC.set(ck, d, g); }, fetch: fetch2, draw: draw });
}
function canEdit() { var t = S.txn.txn; if (t.readOnly) return false; return isAdmin() || (t.status !== 'Closed' && t.status !== 'Cancelled'); }
function canCda() { var t = S.txn && S.txn.txn; return !!(t && !t.readOnly && t.status !== 'Cancelled' && window.TCCda); }
function cdaActs(it) {
  if (!canCda() || !TCCda.isCdaItem(it)) return '';
  var c = S.txn.cdaPack && S.txn.cdaPack.cda, st = c && c.status;
  var revise = st === 'draft' || st === 'sent' || st === 'executed';
  var chip = st === 'sent' ? 'Out for signature' : st === 'executed' ? 'Signed' : st === 'draft' ? 'Draft' : '';
  return '<button type="button" class="ub cdaBtn" data-item="' + h(it.id) + '">' + (revise ? 'Revise CDA' : 'CDA') + '</button>' + (chip ? '<small class="cda-st">' + chip + '</small>' : '');
}
/* Two-line address: [street + unit, "City, ST ZIP"]. Uses intake fields when present, else parses the title string ("street, city[, ST] [zip]"). */
function addrLines(t) {
  var i = (t && t.intake) || {}, street = i.address || t.address || '', city = i.city || t.city || '', st = i.state || t.state || '', zip = i.zip || t.zip || '', unit = i.unit || t.unit || '';
  if (!street && t.title) {
    if (/^Referral/.test(t.title)) return [t.title, ''];
    var parts = String(t.title).split(/\s*,\s*/); street = parts.shift() || '';
    var rest = parts.join(', '), m = rest.match(/\s*(\d{5}(?:-\d{4})?)\s*$/); if (m) { zip = zip || m[1]; rest = rest.slice(0, m.index); }
    var sm = rest.match(/,?\s*([A-Z]{2})\s*$/); if (sm) { st = sm[1]; rest = rest.slice(0, sm.index); }
    city = city || rest.trim();
  }
  if (unit) street += (/^(apt|unit|ste|suite|#)/i.test(unit) ? ' ' : ' #') + unit;
  var l2 = city ? city + ', ' + (st || 'CA').toUpperCase() + (zip ? ' ' + zip : '') : (zip ? (st || 'CA') + ' ' + zip : '');
  return [street, l2];
}
function addrHtml(t, tag, cls) { var a = addrLines(t); return '<' + tag + ' class="' + cls + '" title="' + h(a.join(', ')) + '">' + h(a[0]) + '</' + tag + '>' + (a[1] ? '<div class="addr2" title="' + h(a[1]) + '">' + h(a[1]) + '</div>' : ''); }
function names(arr) { return (arr || []).map(function (x) { return x.name; }).join(', '); }
function moneyAgent(n) {
  n = Math.round(Number(n) * 100) / 100;
  if (!(n > 0)) return '—';
  var cents = Math.round(n * 100) % 100 !== 0;
  return '$' + n.toLocaleString('en-US', { minimumFractionDigits: cents ? 2 : 0, maximumFractionDigits: cents ? 2 : 0 });
}
/* File owner, the assigned TC, and admins. Team read-only views stay off another agent's payout. */
function canSeeAgentCommission(t) {
  if (!S.user || !t) return false;
  if (t.readOnly && !isAdmin()) return false;
  if (isAdmin() || isTC()) return true;
  return !t.agentId || t.agentId === S.user.id;
}
/* ENESMA agent share: executed/saved CDA agent line, else the same split math CDA uses (gross from % or $, minus the compliance fee). */
function agentCommissionAmount(t) {
  var M = window.TCCda, pack = S.txn && S.txn.cdaPack, agentId = (t && t.agentId) || '', lines, books, i, hit, pri;
  if (!M || !pack || !agentId) return null;
  if (pack.executed && pack.executed.lines && pack.executed.lines.length) lines = pack.executed.lines;
  else lines = M.linesForEdit(pack);
  books = M.booksLines(lines || []);
  for (i = 0; i < books.length; i++) if (books[i].agentId === agentId && books[i].amount > 0) hit = books[i];
  if (hit) return hit.amount;
  pri = (lines || []).filter(function (l) { return l && l.kind === 'primary'; })[0];
  if (pri && pri.amount !== '' && pri.amount != null && M.num(pri.amount) > 0 && (!pri.agentId || pri.agentId === agentId)) return M.round2(M.num(pri.amount));
  return null;
}
/* Summary card on every transaction page (Side, Price, parties, agents, escrow, and whatever else that card shows). */
function txnCardFields(t) {
  var i = t.intake || {};
  var sideTxt = { buyer: 'Buyer side', seller: 'Seller side', both: 'Both sides', tenant: 'Tenant side', landlord: 'Landlord side' }[t.side] || '';
  var who = [];
  if (sideTxt) who.push(['Side', sideTxt.replace(/ side$/, '')]);
  var pv = function (v) { return Number(String(v == null ? '' : v).replace(/[$,\s]/g, '')) > 0; };
  if (pv(i.monthlyRent)) who.push(['Rent', money(i.monthlyRent) + '/mo']);
  else if (pv(i.purchasePrice) || pv(i.salePrice) || pv(i.price) || pv(i.listPrice)) who.push(['Price', money([i.purchasePrice, i.salePrice, i.price, i.listPrice].filter(pv)[0])]);
  if (i.sellers && i.sellers.length) who.push(['Sellers', names(i.sellers)]);
  if (i.buyers && i.buyers.length) who.push(['Buyers', names(i.buyers)]);
  if (i.landlords && i.landlords.length) who.push(['Landlords', names(i.landlords)]);
  if (i.tenants && i.tenants.length) who.push(['Tenants', names(i.tenants)]);
  if (i.clientName) who.push(['Client', i.clientName]);
  var oa = oaLegacy(i);
  if (oa.otherAgentName || oa.otherAgentBrokerage) who.push([oaLabel(t.type, t.side), [oa.otherAgentName, oa.otherAgentBrokerage].filter(Boolean).join(' · ')]);
  if (i.escrowNumber) who.push(['Escrow #', i.escrowNumber]);
  if ((isAdmin() || isTC() || t.readOnly) && t.agentName) who.push([agentRole(t), t.agentName]);
  if (t.tcName) who.push(['TC', t.tcName]);
  if (canSeeAgentCommission(t)) who.push(['Agent Commission', moneyAgent(agentCommissionAmount(t))]);
  return who;
}
/* Details tab, same labels and values as the on-screen card. */
function intakePrintRows(t) {
  var ii = withSideCommission(partyIntake(t.intake), t.side, t.type);
  var defs = F[t.type] || [], rows = [], secOpen = false;
  defs.forEach(function (f) {
    if (f.h) { rows.push({ h: f.h === 'Other Agent' ? oaLabel(t.type, t.side) : f.h }); secOpen = true; return; }
    var v = ii[f.k];
    if (f.k === 'state' && !v && ii.address) v = 'CA';
    var fl = f.k === 'otherAgentName' ? oaLabel(t.type, t.side).replace(/ \/ .*/, '') + ' name' : f.l;
    if (f.people) v = (v || []).map(function (pp) { return [pp.name, pp.phone, pp.email].filter(Boolean).join(' · '); }).filter(Boolean).join('\n');
    else if (f.radio) v = (f.radio.filter(function (o) { return o[0] === (f.k === 'side' ? t.side : v); })[0] || [])[1] || '';
    else if (f.t === 'date') v = fmtDate(v);
    else if (f.t === 'money' && v) v = money(v);
    else if (f.comm) v = fmtComm(v, ii[f.k + 'Type'], ii);
    rows.push({ l: fl, v: v ? String(v) : '—' });
  });
  if (secOpen) rows.push({ h: 'File' });
  if (ii.otherAgent && t.intake && t.intake.otherAgent) rows.push({ l: oaLabel(t.type, t.side) + ' (original entry)', v: String(t.intake.otherAgent) });
  if (ii.finalPrice) rows.push({ l: 'Final Sales Price', v: money(ii.finalPrice) });
  if (t.closedAt) rows.push({ l: 'Closed', v: fmtDate(t.closedAt) });
  if (t.retentionUntil) rows.push({ l: 'Keep Records Until', v: fmtDate(t.retentionUntil) });
  if (S.tcApi) rows.push({ l: 'Transaction Coordinator', v: t.tcName ? t.tcName : 'None' });
  rows.push({ l: 'File ID', v: String(t.id) });
  return rows;
}
function printFieldRows(t) {
  var detail = intakePrintRows(t), labels = {};
  detail.forEach(function (r) { if (r.l) labels[r.l] = 1; });
  var rows = [];
  txnCardFields(t).forEach(function (x) {
    if (labels[x[0]]) return;
    if (x[0] === 'TC' && labels['Transaction Coordinator']) return;
    rows.push({ l: x[0], v: x[1] });
  });
  return rows.concat(detail);
}
function printVal(v) { return h(v).replace(/\n/g, '<br>'); }
function printFieldsHtml(rows) {
  var html = '<table class="tcp-fields"><tbody>', buf = [];
  function cell(r) { return '<span class="k">' + h(r.l) + '</span> ' + printVal(r.v); }
  function flush() {
    if (!buf.length) return;
    if (buf.length === 1) html += '<tr><td colspan="2">' + cell(buf[0]) + '</td></tr>';
    else html += '<tr><td>' + cell(buf[0]) + '</td><td>' + cell(buf[1]) + '</td></tr>';
    buf = [];
  }
  rows.forEach(function (r) {
    if (r.h) { flush(); html += '<tr class="tcp-sec"><td colspan="2">' + h(r.h) + '</td></tr>'; return; }
    if (/\n/.test(String(r.v || ''))) { flush(); html += '<tr><td colspan="2">' + cell(r) + '</td></tr>'; return; }
    buf.push(r);
    if (buf.length === 2) flush();
  });
  flush();
  return html + '</tbody></table>';
}
function printItemStatus(it) {
  var s = it.status || 'Missing';
  if (s === 'Pending') return 'Uploaded – Pending Review';
  return s;
}
function printChecklistHtml(items) {
  var act = (items || []).filter(function (it) { return it.active; });
  act = act.filter(function (it) { return !it.cancel; }).concat(act.filter(function (it) { return it.cancel; }));
  var rows = '', lastPhase = null;
  act.forEach(function (it) {
    var ph = it.cancel && lastPhase ? lastPhase : phaseLabel(it.phase);
    if (ph !== lastPhase) {
      if (ph) rows += '<tr class="tcp-group"><td colspan="3">' + h(ph + ' Checklist') + '</td></tr>';
      lastPhase = ph;
    }
    rows += '<tr><td>' + h(it.title) + '</td><td>' + (it.req ? 'Yes' : 'No') + '</td><td>' + h(printItemStatus(it)) + '</td></tr>';
  });
  return '<table class="tcp-check"><thead><tr><th>Checklist Items</th><th>Required?</th><th>Status</th></tr></thead><tbody>' + rows + '</tbody></table>';
}
function txnPrintHtml() {
  var d = S.txn, t = d.txn, a = addrLines(t);
  var badges = [t.status, t.typeLabel].filter(Boolean);
  if (t.convertedFrom) badges.push(t.convertedFrom === 'listing' ? 'Accepted Contract · From Listing' : 'Converted from ' + (TYPE_LABEL[t.convertedFrom] || t.convertedFrom));
  return '<section class="tcp-sheet"><div class="tcp-brand">ENESMA Realty Transaction Center</div><h1>' + h(a[0]) + '</h1>' +
    (a[1] ? '<p class="tcp-city">' + h(a[1]) + '</p>' : '') +
    (badges.length ? '<p class="tcp-badges">' + badges.map(function (x) { return h(x); }).join(' · ') + '</p>' : '') +
    printFieldsHtml(printFieldRows(t)) + '</section><section class="tcp-sheet tcp-next">' + printChecklistHtml(d.items) + '</section>';
}
function printTxn() {
  var old = qs('#tcprint'); if (old) old.remove();
  var node = document.createElement('div');
  node.id = 'tcprint';
  node.setAttribute('aria-hidden', 'true');
  node.innerHTML = txnPrintHtml();
  document.body.appendChild(node);
  document.documentElement.classList.add('tcprinting');
  document.body.classList.add('tcprinting');
  var cleaned = false;
  var cleanup = function () {
    if (cleaned) return;
    cleaned = true;
    document.documentElement.classList.remove('tcprinting');
    document.body.classList.remove('tcprinting');
    if (node.parentNode) node.remove();
    window.removeEventListener('afterprint', onAfter);
  };
  var onAfter = function () { setTimeout(cleanup, 200); };
  window.addEventListener('afterprint', onAfter);
  window.print();
}
function drawTxn() {
  var d = S.txn, t = d.txn, p = t.progress, pct = p.required ? Math.round(p.approved / p.required * 100) : 0;
  var who = txnCardFields(t);
  var open = t.status === 'Active' || t.status === 'In Escrow';
  var cr = t.cancelRequest, crPending = cr && cr.state === 'pending';
  var acts = '';
  if (canEdit()) acts += '<button class="btn" id="aSplit">Upload &amp; Split Packet</button>';
  if (open && !t.readOnly && (t.type === 'listing' || t.type === 'lease_listing') && !crPending) acts += '<button class="ub" id="aConv">' + (t.type === 'listing' ? 'Accepted Contract' : 'Convert to Lease') + '</button>';
  if (open && !crPending && !t.readOnly) acts += '<button class="ub red" id="aCancel">Request Cancellation</button>';
  if (isAdmin() || canEdit()) acts += '<button class="ub" id="aStatus">Set Status</button>';
  acts += '<button type="button" class="ub" id="aPrint">Print</button>';
  var banner = '';
  var closeAsk = t.closeRequest && t.closeRequest.state === 'pending';
  if (closeAsk) banner += '<div class="err closeask"><b>Closing Requested</b>' + (isAdmin() ? '<div class="closeask-acts"><button type="button" class="btn" id="aCloseOk">Approve</button><button type="button" class="ub" id="aCloseNo">Decline</button></div>' : '') + '</div>';
  else if (t.closeRequest && t.closeRequest.state === 'declined') banner += '<div class="err"><b>Close Declined</b>' + (t.closeRequest.declinedByName ? ' by ' + h(t.closeRequest.declinedByName) : '') + (t.closeRequest.declinedAt ? ' on ' + h(fmtTs(t.closeRequest.declinedAt)) : '') + (t.closeRequest.note ? '. ' + h(t.closeRequest.note) : '') + ' Set the status to Closed again after this note is addressed.</div>';
  if (crPending) banner += '<div class="err"><b>Cancellation requested</b> by ' + h(cr.requestedByName) + ' on ' + h(fmtTs(cr.requestedAt)) + (cr.reason ? ' · “' + h(cr.reason) + '”' : '') + (cr.relist === true ? ' · Going back on the market (a new listing is created on approval)' : cr.relist === false ? ' · Not going back on the market' : '') + '. Waiting for admin approval.' + (isAdmin() ? ' <a href="#/review">Decide in Review</a>' : '') + '</div>';
  else if (cr && cr.state === 'denied') banner += '<div class="ok">Cancellation request was denied' + (cr.note ? ': “' + h(cr.note) + '”' : '') + '.</div>';
  if (t.readOnly) banner += '<div class="ok">Team view · ' + h(t.agentName) + '’s file. You can read the checklist, notes and documents; only ' + h(t.agentName) + ', their TC or an admin can change it.</div>';
  if (t.childId) banner += '<div class="ok">Relisted as a new file: <a href="#/t/' + h(t.childId) + '">Open the new listing</a>.</div>';
  if (t.parentId) banner += '<div class="ok">Relisted from a cancelled file: <a href="#/t/' + h(t.parentId) + '">Open the previous file</a>.</div>';
  var docCount = d.documents.filter(function (x) { return !x.removed; }).length;
  var inner = '<div class="top"><div><div style="display:flex;gap:8px;align-items:center;margin-bottom:6px;flex-wrap:wrap">' + statusPill(t.status) + '<span class="pill p-pend">' + h(t.typeLabel) + '</span>' + (t.convertedFrom ? '<span class="pill p-miss">' + (t.convertedFrom === 'listing' ? 'Accepted Contract · From Listing' : 'Converted from ' + h(TYPE_LABEL[t.convertedFrom] || t.convertedFrom)) + '</span>' : '') + '</div>' + addrHtml(t, 'h1', 'taddr') + '' +
    (who.length ? '<dl class="tmeta gb">' + who.map(function (x) { return '<div><dt>' + h(x[0]) + '</dt><dd>' + h(x[1]) + '</dd></div>'; }).join('') + '</dl>' : '') + '</div><div style="display:flex;gap:8px;flex-wrap:wrap">' + acts + '</div></div>' + banner +
    '<div class="tabs"><div class="tabbtns">' + [['checklist', 'Checklist'], ['storage', 'Document Storage (' + docCount + ')'], ['details', 'Details'], ['activity', 'Notes & Activity']].map(function (x) { return '<button data-tab="' + x[0] + '" class="' + (S.tab === x[0] ? 'on' : '') + '">' + x[1] + '</button>'; }).join('') + '</div>' + invoiceBtn(t) + missingOnlySwitch() + '</div><div id="tabc"></div>' +
    '<div class="pbar"><div class="in"><b>' + p.approved + ' of ' + p.required + ' required approved</b><div class="bar"><i style="width:' + pct + '%"></i></div><b class="gt">' + pct + '%</b></div></div>';
  page('dash', inner, function () {
    qsa('.tabbtns button').forEach(function (b) { b.onclick = function () { S.tab = b.getAttribute('data-tab'); qsa('.tabbtns button').forEach(function (x) { x.classList.toggle('on', x === b); }); drawTab(); }; });
    wireMissingOnly();
    if (qs('#aSplit')) qs('#aSplit').onclick = function () { splitModal(); };
    if (qs('#aConv')) qs('#aConv').onclick = convertModal;
    if (qs('#aCancel')) qs('#aCancel').onclick = cancelModal;
    if (qs('#aStatus')) qs('#aStatus').onclick = statusModal;
    if (qs('#aPrint')) qs('#aPrint').onclick = printTxn;
    if (qs('#invBtn')) qs('#invBtn').onclick = function () { openInvoice(t); };
    if (qs('#aCloseOk')) qs('#aCloseOk').onclick = function () { var b = this; b.disabled = true; api('approveClose', { id: t.id }).then(function () { toast('Closed and archived.'); refresh(); }).catch(function (e) { b.disabled = false; toast(e.message, 1); }); };
    if (qs('#aCloseNo')) qs('#aCloseNo').onclick = function () { declineCloseModal(t); };
    drawTab();
  });
}
function docsOf(itemId) { return S.txn.documents.filter(function (x) { return x.itemId === itemId && !x.removed; }); }
function refresh() { txnView(S.txn.txn.id, true); }
function drawTab() {
  var d = S.txn, c = qs('#tabc'), t = d.txn;
  if (S.tab === 'checklist') {
    /* 1.5.0: categories are section subtitles; admins toggle Required per item; notes open in a popup; admins can delete attachments. */
    var html = '', lastPhase = null, lastCat = null, groups = 0, v15 = !!S.v150;
    var act = d.items.filter(function (it) { return it.active; });
    act = act.filter(function (it) { return !it.cancel; }).concat(act.filter(function (it) { return it.cancel; }));   // Cancellation always sits at the very end
    var missingOnly = checklistMissingOnly();
    if (missingOnly) act = act.filter(checklistItemMissing);   // view only: headings below are emitted from the items that remain
    if (!act.length && missingOnly) html = '<div class="ok miss-empty" role="status">All Required Files Approved</div>';
    var cats = v15 ? checklistCats(act) : [];
    act.forEach(function (it, idx) {
      var ph = it.cancel && lastPhase ? lastPhase : phaseLabel(it.phase);
      if (ph !== lastPhase) { if (groups++) html += '</div><div class="phsep" role="separator" aria-hidden="true"></div>'; html += '<div class="gb" style="padding:4px 0;margin-bottom:16px"><div class="phase">' + h(ph) + ' Checklist</div>'; lastPhase = ph; lastCat = null; }
      var cat = v15 ? cats[idx] : '', rest = v15 ? formsRest(it) : it.forms;
      if (v15 && cat && cat !== lastCat) { html += '<div class="cat">' + h(cat) + '</div>'; lastCat = cat; }
      var docs = docsOf(it.id), allNotes = itemNoteList(d, it), notes = allNotes.filter(function (n) { return n.kind !== 'rejection'; }).slice(-3);
      var untitled = needsMiscTitle(it);
      var rqHtml = (v15 && isAdmin() && !it.cancel)
        ? '<button class="rq' + (it.req ? ' on' : '') + '" data-item="' + h(it.id) + '" data-r="' + (it.req ? '1' : '') + '" aria-pressed="' + (it.req ? 'true' : 'false') + '" title="Switch between Required and Not Required for this file">' + (it.req ? 'Required' : 'Optional') + '</button>'
        : '<span class="rqbadge' + (it.req ? ' on' : '') + '">' + (it.req ? 'Required' : 'Optional') + '</span>';
      var upHtml = cdaActs(it) +
        (canEdit() && !(window.TCCda && TCCda.isCdaItem(it)) ? '<label class="ub">' + (it.status === 'Rejected' ? 'Re-upload' : 'Upload') + '<input type="file" class="hidden up" data-item="' + h(it.id) + '" accept="' + UP_ACCEPT + '"></label>' : '');
      var noteHtml = v15
        ? '<button class="nind' + (allNotes.length ? ' has' : '') + '" data-item="' + h(it.id) + '" title="' + (allNotes.length ? 'Read Notes' : 'Add a Note') + '" aria-label="Notes (' + allNotes.length + ')"><span class="ico" aria-hidden="true"></span>' + (allNotes.length ? allNotes.length : '+') + '</button>'
        : (t.readOnly ? '' : '<button class="link addn" data-item="' + h(it.id) + '">Note</button>');
      html += '<div class="row clrow' + (it.status === 'Approved' ? ' is-ok' : it.status === 'Rejected' ? ' is-rej' : '') + '" id="it_' + h(it.id) + '"><div class="n"><b>' + (docs.length ? '<button class="ttl-att" data-item="' + h(it.id) + '" title="View attachments" aria-haspopup="dialog" aria-label="' + h(it.title) + ', ' + docs.length + (docs.length === 1 ? ' attachment' : ' attachments') + '"><span class="ttl-txt">' + h(it.title) + '</span><span class="acnt" aria-hidden="true">' + docs.length + '</span></button>' : '<span class="ttl-txt">' + h(it.title) + '</span>') + (it.req ? '<span class="req-dot" title="Required"></span>' : '') + (it.misc && canEdit() ? '<button class="ren tpen" data-item="' + h(it.id) + '" data-t="' + h(it.customTitle || '') + '" title="Rename this item" aria-label="Rename ' + h(it.title) + '">&#9998;</button>' : '') + '</b>' + (rest ? '<small>' + h(rest) + '</small>' : '') +
        (v15 ? '' : notes.map(function (n) { return '<div class="note">' + h(n.by) + ': ' + h(n.text) + '</div>'; }).join('')) +
        '</div>' +
        '<div class="cl-st">' + itemPill(it.status, it.req) + '</div>' +
        '<div class="cl-rq">' + rqHtml + '</div>' +
        '<div class="cl-up">' + upHtml + '</div>' +
        '<div class="cl-nt">' + noteHtml + '</div></div>';
    });
    if (groups) html += '</div>';
    var foot = (!act.length && missingOnly) ? '' : '<p class="sub clfoot"><span class="req-dot"></span> Required for compliance · Only admins can remove uploaded documents.</p>';
    c.innerHTML = html + foot;
    qsa('.cdaBtn', c).forEach(function (b) { b.onclick = function () { if (window.TCCdaUi) TCCdaUi.open(b.getAttribute('data-item')); }; });
    qsa('.up', c).forEach(function (inp) { inp.onchange = function () { var f = inp.files[0], id = inp.getAttribute('data-item'); inp.value = ''; if (!f) return; var it = d.items.filter(function (x) { return x.id === id; })[0];
      if (S.v150 && needsMiscTitle(it)) return titleModal(it, function (mt) { return uploadFile(f, id, false, mt); });
      uploadFile(f, id); }; });
    qsa('.ren', c).forEach(function (b) { b.onclick = function () { promptModal('Title this Misc item', 'Name it after the document it holds.', 'Save', function (txt) { return api('renameMisc', { itemId: b.getAttribute('data-item'), title: txt }); }, true, b.getAttribute('data-t')); }; });
    qsa('.addn', c).forEach(function (b) { b.onclick = function () { promptModal('Add a Note', 'Visible to the office and the agent on this file.', 'Add Note', function (txt) { return api('addNote', { txnId: t.id, itemId: b.getAttribute('data-item'), text: txt }); }); }; });
    qsa('.nind', c).forEach(function (b) { b.onclick = function () { itemNotesModal(b.getAttribute('data-item')); }; });
    qsa('.ttl-att', c).forEach(function (b) { b.onclick = function () { itemDocsModal(b.getAttribute('data-item')); }; });
    qsa('.rq', c).forEach(function (b) { b.onclick = function () { b.disabled = true; var on = !b.getAttribute('data-r'); api('setItemRequired', { txnId: t.id, itemId: b.getAttribute('data-item'), required: on }).then(function () { toast(on ? 'Marked Required for this file.' : 'Marked Not Required for this file.'); refresh(); }).catch(function (e) { b.disabled = false; toast(e.message, 1); }); }; });
  } else if (S.tab === 'storage') {
    var items = d.items.filter(function (x) { return x.active; });
    var assignable = items.filter(function (x) { return !(window.TCCda && TCCda.isCdaItem(x)); });
    var opts = function (sel) { return '<option value="">Document Storage (unassigned)</option>' + assignable.map(function (x) { return '<option value="' + h(x.id) + '"' + (x.id === sel ? ' selected' : '') + '>' + h(x.title) + '</option>'; }).join(''); };
    var docs = d.documents.slice().sort(function (a, b) { return String(b.uploadedAt).localeCompare(String(a.uploadedAt)); });
    c.innerHTML = '<div class="top"><p class="sub" style="margin:0;max-width:640px">Every file uploaded to this transaction. Store files here, then assign each one to a checklist item, or split a PDF packet into items.</p>' + (canEdit() ? '<label class="btn">Upload to Storage<input type="file" class="hidden" id="stUp" multiple accept="' + UP_ACCEPT + '"></label>' : '') + '</div>' +
      '<div class="gb tbl" style="margin-top:14px"><table><thead><tr><th>File</th><th>Checklist item</th><th>Status</th><th>Uploaded</th><th></th></tr></thead><tbody>' +
      (docs.length ? docs.map(function (x) {
        var it = items.filter(function (y) { return y.id === x.itemId; })[0];
        var canAssign = canEdit() && !x.removed && !(it && window.TCCda && TCCda.isCdaItem(it)) && (isAdmin() || !x.itemId || x.status === 'Pending');
        return '<tr' + (x.removed ? ' style="opacity:.55"' : '') + '><td><button class="link dl" data-doc="' + h(x.id) + '">' + h(x.name) + '</button><br><small>' + h({ packet: 'Packet', split: 'Split' + (x.pageRange ? ' · Pages ' + x.pageRange : ''), file: 'File' }[x.kind] || '') + (x.pages ? ' · ' + h(x.pages) + ' pages' : '') + ' · ' + Math.max(1, Math.round((x.size || 0) / 1024)) + ' KB</small>' + (x.removed ? '<div class="note rt">Removed by admin · Kept in archive' + (x.removeReason ? ': ' + h(x.removeReason) : '') + '</div>' : '') + '</td>' +
          '<td>' + (canAssign ? '<select class="asg" data-doc="' + h(x.id) + '" aria-label="Checklist item">' + opts(x.itemId) + '</select>' : h(it ? it.title : 'Document Storage')) + '</td>' +
          '<td>' + (x.status === 'Stored' || !x.itemId ? '<span class="pill p-miss">Stored</span>' : itemPill(x.status)) + '</td><td><small>' + h(fmtTs(x.uploadedAt)) + '<br>' + h(x.uploadedByName || '') + '</small></td>' +
          '<td style="white-space:nowrap">' + (x.mime === 'application/pdf' && !x.removed && canEdit() ? '<button class="link spl" data-doc="' + h(x.id) + '">Split</button> ' : '') + (isAdmin() ? (x.removed ? '<button class="link rst" data-doc="' + h(x.id) + '">Restore</button>' : '<button class="link rm" data-doc="' + h(x.id) + '">Remove</button>') : '') + '</td></tr>';
      }).join('') : '<tr><td colspan="5">No documents yet.</td></tr>') + '</tbody></table></div>';
    var su = qs('#stUp'); if (su) su.onchange = function () { var fs = Array.prototype.slice.call(su.files); fs.reduce(function (pr, f) { return pr.then(function () { return uploadFile(f, '', true); }); }, Promise.resolve()).then(refresh); };
    qsa('.asg', c).forEach(function (s) { s.onchange = function () { withMiscTitle(s.value, function (mt) { return api('assignDocument', { docId: s.getAttribute('data-doc'), itemId: s.value, miscTitle: mt }); }, refresh).then(function () { toast(s.value ? 'Assigned and sent for review.' : 'Moved to Document Storage.'); refresh(); }).catch(function (e) { toast(e.message, 1); refresh(); }); }; });
    qsa('.spl', c).forEach(function (b) { b.onclick = function () { splitModal(b.getAttribute('data-doc')); }; });
    qsa('.rm', c).forEach(function (b) { b.onclick = function () { if (S.v150) return delDocModal(b.getAttribute('data-doc')); promptModal('Remove Document (Admin)', 'The file leaves the checklist but stays in the Drive archive, flagged for Enrique. Nothing is deleted. Give a reason.', 'Remove', function (txt) { return api('removeDocument', { docId: b.getAttribute('data-doc'), reason: txt }); }); }; });
    qsa('.rst', c).forEach(function (b) { b.onclick = function () { api('restoreDocument', { docId: b.getAttribute('data-doc') }).then(function () { toast('Restored.'); refresh(); }).catch(function (e) { toast(e.message, 1); }); }; });
  } else if (S.tab === 'details') {
    var ii = withSideCommission(partyIntake(t.intake), t.side, t.type), defs = F[t.type], secOpen = false, secTitle = '';
    c.innerHTML = '<div class="card gb dsec"><div class="kv">' + defs.map(function (f) {
      if (f.h) { var hh = (secOpen ? '</div>' : '') + '<h3 class="dh">' + h(f.h === 'Other Agent' ? oaLabel(t.type, t.side) : f.h) + '</h3><div class="kv">'; secOpen = true; return hh; }
      var v = ii[f.k];
      if (f.k === 'state' && !v && ii.address) v = 'CA';
      var fl = f.k === 'otherAgentName' ? oaLabel(t.type, t.side).replace(/ \/ .*/, '') + ' name' : f.l;
      if (f.oa && !v) return '<div><span>' + h(fl) + '</span><b class="miss">Missing · Required</b></div>';
      if (f.people) v = (v || []).map(function (pp) { return [pp.name, pp.phone, pp.email].filter(Boolean).join(' · '); }).join('\n');
      else if (f.radio) v = (f.radio.filter(function (o) { return o[0] === (f.k === 'side' ? t.side : v); })[0] || [])[1];
      else if (f.t === 'date') v = fmtDate(v); else if (f.t === 'money' && v) v = money(v); else if (f.comm) v = fmtComm(v, ii[f.k + 'Type'], ii);
      return '<div' + (f.w === 3 || f.people ? ' style="grid-column:1/-1"' : '') + '><span>' + h(fl) + '</span><b style="white-space:pre-line">' + (v ? h(v) : '—') + '</b></div>';
    }).join('') + (secOpen ? '</div><h3 class="dh">File</h3><div class="kv">' : '') + (ii.otherAgent && t.intake && t.intake.otherAgent ? '<div style="grid-column:1/-1"><span>' + h(oaLabel(t.type, t.side)) + ' (original entry)</span><b>' + h(t.intake.otherAgent) + '</b></div>' : '') + (ii.finalPrice ? '<div><span>Final Sales Price</span><b>' + money(ii.finalPrice) + '</b></div>' : '') + (t.closedAt ? '<div><span>Closed</span><b>' + fmtDate(t.closedAt) + '</b></div>' : '') +
      (t.retentionUntil ? '<div><span>Keep Records Until</span><b>' + fmtDate(t.retentionUntil) + '</b></div>' : '') + (S.tcApi ? '<div><span>Transaction Coordinator</span><b>' + (t.tcName ? h(t.tcName) : 'None') + '</b></div>' : '') + '<div><span>File ID</span><b>' + h(t.id) + '</b></div></div>' +
      (canEdit() || canTc() ? '<div class="actions">' + (canTc() ? '<button class="ub' + (tcRemoveOnly() ? ' red' : '') + '" id="editTc">' + (tcRemoveOnly() ? 'Remove TC' : t.tcId || t.tcName ? 'Change TC' : 'Add TC') + '</button>' : '') + (canEdit() ? '<button class="ub" id="editI">Edit Intake</button>' : '') + '</div>' : '') + '</div>';
    if (qs('#editTc')) qs('#editTc').onclick = tcModal;
    if (qs('#editI')) qs('#editI').onclick = function () {
      loadPreferredPartners().then(function () {
      c.innerHTML = '<form id="ef" novalidate><div id="ee"></div>' + formHtml(t.type, withSideCommission(partyIntake(t.intake), t.side, t.type), 'e', { side: 1 }) + '<div class="actions"><button type="button" class="ub" id="ecan">Cancel</button><button class="btn">Save Intake</button></div></form>';
      var f = qs('#ef'); f.setAttribute('data-side', t.side || ''); f.setAttribute('data-type', t.type); wireForm(f); qs('#ecan').onclick = drawTab;
      qsa('.f[data-oa]', f).forEach(function (el) { var x = qs('input', el); if (x && !x.value) el.classList.add('bad'); });
      f.onsubmit = function (e) { e.preventDefault(); var r = readForm(f); if (r.missing.length) { qs('#ee').innerHTML = '<div class="err">Please complete: ' + h(r.missing.join(', ')) + '</div>'; return; }
        api('updateIntake', { id: t.id, intake: r.intake }).then(function () { toast('Saved.'); refresh(); }).catch(function (err) { qs('#ee').innerHTML = '<div class="err">' + h(err.message) + '</div>'; }); };
      });
    };
  } else {
    c.innerHTML = '<div class="split" style="grid-template-columns:1fr 1fr"><div class="card gb"><h3>Notes</h3><textarea id="nt" placeholder="Add a note for this file"></textarea><div class="actions" style="margin-top:8px"><button class="btn sm" id="ntb">Add Note</button></div><div class="feed">' +
      txnNoteList(d).slice().reverse().map(function (n) { var it = d.items.filter(function (x) { return x.id === n.itemId; })[0]; return '<div class="ev"><b>' + h(n.by) + '</b> ' + (n.kind === 'rejection' ? '<span class="rt">Rejected</span> ' : n.kind === 'resubmit' ? '<span class="gt">Resubmitted</span> ' : n.kind === 'review_update' ? '<span class="gt">Review update</span> ' : n.kind === 'review' ? '<span class="gt">Approved</span> ' : '') + (it ? '· ' + h(it.title) : '') + (canDelNotes() && n.id ? '<button class="nx" data-note="' + h(n.id) + '" title="Delete Note" aria-label="Delete Note">×</button>' : '') + '<br>' + h(n.text).replace(/\n/g, '<br>') + '<small>' + h(fmtTs(n.createdAt)) + '</small></div>'; }).join('') + '</div></div>' +
      '<div class="card gb"><h3>Activity</h3><div class="feed">' + d.activity.map(function (a) { return '<div class="ev">' + h(actLabel(a, d.txn)) + '<small>' + h(a.by) + ' · ' + h(fmtTs(a.ts)) + '</small></div>'; }).join('') + '</div></div></div>';
    qsa('.nx', c).forEach(function (b) { b.onclick = function () { delNoteModal(b.getAttribute('data-note')); }; });
    qs('#ntb').onclick = function () { var v = qs('#nt').value.trim(); if (!v) return; api('addNote', { txnId: t.id, text: v }).then(function () { toast('Note added.'); refresh(); }).catch(function (e) { toast(e.message, 1); }); };
  }
  qsa('.dl', c).forEach(function (b) { b.onclick = function () { openDoc(b.getAttribute('data-doc'), b); }; });
}

/* Who may change the TC: an admin on any file (also Closed/Cancelled), the file's agent while it is still open. The server re-checks. */
function canTc() {
  var t = S.txn && S.txn.txn; if (!t || !S.tcApi || t.readOnly) return false;
  if (isAdmin()) return true;
  if (!t.canAssignTc) return false;
  return !tcFinal(t) || !!(t.tcId || t.tcName);   // final file: the agent may only remove the TC
}
function tcFinal(t) { return t.status === 'Closed' || t.status === 'Cancelled'; }
/* The file's agent on a Closed/Cancelled file: remove only (the server allows removal, not a new TC). */
function tcRemoveOnly() { var t = S.txn.txn; return !isAdmin() && tcFinal(t); }
/* Assign / change / remove the TC of a file. The current TC is always listed (even if their account is turned off),
   so "None" is a deliberate choice; removing asks to confirm. */
function tcModal() {
  var t = S.txn.txn;
  if (tcRemoveOnly()) {
    return confirmModal('Remove TC?', 'Remove <b>' + h(t.tcName || 'the TC') + '</b> from this ' + h(t.status) + ' file? They lose access to it. This is recorded in the activity log. Only an admin can assign a new TC to a ' + h(t.status) + ' file.', 'Remove', function () {
      return api('setTransactionTc', { id: t.id, tcId: '' }).then(function () { toast('TC removed.'); refresh(); });
    });
  }
  (isAdmin() ? api('listUsers').then(function (us) { return us.filter(function (u) { return (u.active || u.id === t.tcId) && rolesOf(u).indexOf('tc') >= 0; }); }) : api('listPeople').then(function (p) { return p.tcs; })).then(function (tcs) {
    tcs = tcs.filter(function (u) { return u.id !== t.agentId; });
    if (t.tcId && !tcs.some(function (u) { return u.id === t.tcId; })) tcs.unshift({ id: t.tcId, name: t.tcName || 'Current TC', active: false });
    var cur = t.tcId || '';
    var m = modal('<h2>Transaction Coordinator</h2><p class="sub">The TC sees this file, can upload documents and edit details, but can’t review or approve anything. Changes are recorded in the activity log.</p><div id="te"></div><div class="f"><label for="tcSel">TC</label><select id="tcSel"><option value=""' + (cur ? '' : ' selected') + '>None</option>' +
      tcs.map(function (u) { return '<option value="' + h(u.id) + '"' + (u.id === cur ? ' selected' : '') + '>' + h(uName(u) + (u.active === false ? ' (account off)' : '')) + '</option>'; }).join('') + '</select></div>' + TC_AGR +
      '<div class="actions">' + (cur ? '<button class="ub red" id="tcRm" type="button">Remove TC</button>' : '') + '<button class="btn" id="tcSave">Save</button></div>');
    var save = function (id) {
      if (id && !qs('#tcAgr', m).checked) return Promise.reject(new Error('Check “Written TC agreement on file”.'));
      return api('setTransactionTc', { id: t.id, tcId: id, tcAgreementOnFile: id ? true : undefined }).then(function () { m.close(); toast(id ? 'Coordinator updated.' : 'TC removed.'); refresh(); });
    };
    var fail = function (e) { qs('#te', m).innerHTML = '<div class="err">' + h(e.message) + '</div>'; };
    var askRemove = function () {
      confirmModal('Remove TC?', 'Remove <b>' + h(t.tcName || 'the TC') + '</b> from this file? They lose access to it. This is recorded in the activity log.', 'Remove', function () { return save(''); });
    };
    qs('#tcSave', m).onclick = function () {
      var v = qs('#tcSel', m).value;
      if (v === cur) { m.close(); return; }
      if (!v && cur) return askRemove();
      save(v).catch(fail);
    };
    var rm = qs('#tcRm', m); if (rm) rm.onclick = askRemove;
  }).catch(function (e) { toast(e.message, 1); });
}

/* ---------------- files ---------------- */
var MAX = 20 * 1024 * 1024;
var UP_LARGE_MAX = 150 * 1024 * 1024;
var UP_CHUNK = 2560 * 1024;
function upMax() { return S.largeUpload ? UP_LARGE_MAX : MAX; }
function bytesToB64(bytes) { var s = '', ch = 0x8000; for (var i = 0; i < bytes.length; i += ch) s += String.fromCharCode.apply(null, bytes.subarray(i, i + ch)); return btoa(s); }
function upProgress(name, sent, total) {
  var el = document.getElementById('uprog');
  if (!el) {
    el = document.createElement('div'); el.id = 'uprog'; el.className = 'uprog';
    el.innerHTML = '<div class="uprog-n"></div><div class="uprog-b"><i></i></div><div class="uprog-p"></div>';
    document.body.appendChild(el);
  }
  var pct = total ? Math.min(100, Math.round((sent / total) * 100)) : 0;
  el.querySelector('.uprog-n').textContent = name || '';
  el.querySelector('.uprog-p').textContent = pct + '% · ' + (sent ? fmtSize(sent) : '0 KB') + ' / ' + fmtSize(total || 0);
  el.querySelector('i').style.width = pct + '%';
}
function upProgressDone() { var el = document.getElementById('uprog'); if (el) el.remove(); }
function upRetry(fn, left) {
  return fn().catch(function (e) {
    if (left <= 1 || (e && (e.code === 'AUTH' || e.code === 'UPLOAD_EXPIRED' || e.code === 'FILE_TOO_LARGE'))) throw e;
    return new Promise(function (res) { setTimeout(res, 400); }).then(function () { return upRetry(fn, left - 1); });
  });
}
function chunkUpload(meta, bytes, onProg) {
  var uploadId = '', sent = 0, total = bytes.length;
  if (onProg) onProg(0, total);
  return api('uploadBegin', { txnId: meta.txnId, itemId: meta.itemId || '', name: meta.name, mime: 'application/pdf', size: total, kind: meta.kind || 'file', pages: meta.pages || '', sourceDocId: meta.sourceDocId || '', pageRange: meta.pageRange || '', miscTitle: meta.miscTitle || undefined }).then(function (d) {
    uploadId = d.uploadId;
    var chunk = Number(d.chunkSize) || UP_CHUNK;
    function next() {
      if (sent >= total) return Promise.resolve();
      var end = Math.min(total, sent + chunk), part = bytes.subarray(sent, end), offset = sent;
      return upRetry(function () { return api('uploadChunk', { uploadId: uploadId, offset: offset, base64: bytesToB64(part) }); }, 3).then(function (r) {
        sent = Number(r.received) || end;
        if (onProg) onProg(sent, total);
        return next();
      });
    }
    return next();
  }).then(function () { return api('uploadFinish', { uploadId: uploadId }); }).then(function (d) {
    if (onProg) onProg(total, total);
    return d;
  }).catch(function (e) {
    if (uploadId) api('uploadAbort', { uploadId: uploadId }).catch(function () {});
    var msg = (e && e.message) || 'Upload failed.';
    if (sent && total && sent < total) msg = msg.replace(/\.*$/, '') + ' Stopped at ' + fmtSize(sent) + ' of ' + fmtSize(total) + '.';
    var err = new Error(msg); err.code = e && e.code; throw err;
  });
}
function sendDoc(meta, bytes, onProg) {
  if (S.largeUpload) return chunkUpload(meta, bytes, onProg);
  if (bytes.length > MAX) return Promise.reject(new Error((meta.name || 'file') + ' is larger than 20 MB.'));
  if (onProg) onProg(0, bytes.length);
  return api('upload', Object.assign({}, meta, { mime: 'application/pdf', base64: bytesToB64(bytes) })).then(function (d) { if (onProg) onProg(bytes.length, bytes.length); return d; });
}
function uploadFile(file, itemId, quiet, miscTitle) {
  var bad = upCheck(file); if (bad) { toast(bad, 1); return Promise.resolve(); }
  upProgress(file.name, 0, file.size);
  return prepUpload(file).then(function (p) {
    upProgress(p.name, 0, p.bytes.length);
    return sendDoc({ txnId: S.txn.txn.id, itemId: itemId || '', name: p.name, kind: 'file', pages: p.pages || '', miscTitle: miscTitle || undefined }, p.bytes, function (sent, total) { upProgress(p.name, sent, total); })
      .then(function () { upProgressDone(); toast('Uploaded ' + p.name + ' (' + fmtSize(p.bytes.length) + ')' + (itemId ? '. Sent for review.' : ' to Document Storage.')); if (!quiet) refresh(); });
  }).catch(function (e) { upProgressDone(); toast(e.message, 1); });
}
/* ---- 1.4.3 uploads: PDF, JPG or PNG only. JPG/PNG become a one-page PDF in the browser, so every stored transaction file is a PDF.
   Everything is shrunk only losslessly or visually losslessly, and the smaller of original vs optimized always wins:
   - images: never upscaled; long edge capped at UP_CAP px (~300 DPI on Letter); the original JPEG/PNG data is embedded as-is when it
     can be; JPEG re-encoding (q UP_JPEG_Q) is tried only for photo-like pictures and kept only when smaller; text/line art stays lossless PNG.
   - PDFs: pdf-lib re-save with object streams + unreachable objects dropped, kept only when smaller with the same page count.
     Never rasterized or downsampled. Encrypted PDFs and PDFs with form/signature fields (AcroForm) are uploaded untouched. ---- */
var UP_ACCEPT = 'application/pdf,image/jpeg,image/png,.pdf,.jpg,.jpeg,.png';
var UP_ERR = 'Only PDF, JPG or PNG files can be uploaded.';
var UP_CAP = 3300, UP_JPEG_Q = 0.88, UP_IN_MAX = 60 * 1024 * 1024;
function upInMax() { return S.largeUpload ? UP_LARGE_MAX : UP_IN_MAX; }
function fmtSize(n) { return n >= 1048576 ? (n / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(n / 1024)) + ' KB'; }
function upCheck(file) {
  var ext = (String(file.name || '').split('.').pop() || '').toLowerCase(), ty = String(file.type || '').toLowerCase();
  var hasExt = /\.[a-z0-9]{1,5}$/i.test(String(file.name || ''));
  if (hasExt ? ['pdf', 'jpg', 'jpeg', 'png'].indexOf(ext) < 0 : ['application/pdf', 'image/jpeg', 'image/png'].indexOf(ty) < 0) return UP_ERR;
  if (file.size > upInMax()) return file.name + ' is too large to upload.';
  return '';
}
function sniffKind(b) {
  if (b[0] === 0xFF && b[1] === 0xD8 && b[2] === 0xFF) return 'jpg';
  if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4E && b[3] === 0x47) return 'png';
  for (var i = 0; i < Math.min(1024, b.length - 4); i++) if (b[i] === 0x25 && b[i + 1] === 0x50 && b[i + 2] === 0x44 && b[i + 3] === 0x46) return i ? 'pdf+junk' : 'pdf';
  return '';
}
function jpegOrientation(b) {   // EXIF Orientation tag (1-8), 1 if none
  var i = 2;
  while (i + 10 < b.length && b[i] === 0xFF) {
    var mk = b[i + 1], len = (b[i + 2] << 8) | b[i + 3];
    if (mk === 0xDA || mk === 0xD9) break;
    if (mk === 0xE1 && b[i + 4] === 0x45 && b[i + 5] === 0x78 && b[i + 6] === 0x69 && b[i + 7] === 0x66) {
      var t = i + 10, le = b[t] === 0x49;
      var r16 = function (o) { return le ? b[o] | (b[o + 1] << 8) : (b[o] << 8) | b[o + 1]; };
      var r32 = function (o) { return le ? (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24)) >>> 0 : ((b[o] << 24) | (b[o + 1] << 16) | (b[o + 2] << 8) | b[o + 3]) >>> 0; };
      var ifd = t + r32(t + 4); if (ifd + 2 > b.length) return 1;
      for (var k = 0, n = r16(ifd); k < n && ifd + 14 + k * 12 <= b.length; k++) { var e = ifd + 2 + k * 12; if (r16(e) === 0x0112) { var v = r16(e + 8); return v >= 1 && v <= 8 ? v : 1; } }
      return 1;
    }
    i += 2 + len;
  }
  return 1;
}
function loadImg(bytes, mime) {
  return new Promise(function (res, rej) {
    var url = URL.createObjectURL(new Blob([bytes], { type: mime })), im = new Image();
    im.onload = function () { URL.revokeObjectURL(url); res(im); };   // browsers apply EXIF orientation (image-orientation: from-image)
    im.onerror = function () { URL.revokeObjectURL(url); rej(new Error('Could not read that image. ' + UP_ERR)); };
    im.src = url;
  });
}
function drawScaled(im, w, h, bg) {   // high-quality downscale (halving steps), optional white background for JPEG
  var src = im, sw = im.naturalWidth || im.width, sh = im.naturalHeight || im.height;
  while (sw / 2 >= w * 1.0001 && sh / 2 >= h) {
    var c0 = document.createElement('canvas'); c0.width = Math.round(sw / 2); c0.height = Math.round(sh / 2);
    var x0 = c0.getContext('2d'); x0.imageSmoothingEnabled = true; x0.imageSmoothingQuality = 'high'; x0.drawImage(src, 0, 0, c0.width, c0.height);
    src = c0; sw = c0.width; sh = c0.height;
  }
  var c = document.createElement('canvas'); c.width = w; c.height = h;
  var x = c.getContext('2d'); if (bg) { x.fillStyle = '#FBFBFB'; x.fillRect(0, 0, w, h); }
  x.imageSmoothingEnabled = true; x.imageSmoothingQuality = 'high'; x.drawImage(src, 0, 0, w, h);
  return c;
}
function canvasBytes(c, type, q) {
  return new Promise(function (res) { c.toBlob(function (b) { if (!b) return res(null); b.arrayBuffer().then(function (ab) { res(new Uint8Array(ab)); }); }, type, q); });
}
function photoLike(c) {   // text, scans and line art reuse a handful of exact colors; photos don't. Only photo-like pictures may become JPEG.
  var x = c.getContext('2d'), w = c.width, rows = Math.min(64, c.height), seen = {}, n = 0, tot = 0, top = 0, cnt = {};
  for (var r = 0; r < rows; r++) {
    var d = x.getImageData(0, Math.floor((r + 0.5) * c.height / rows), w, 1).data;
    for (var i = 0; i < d.length; i += 4 * Math.max(1, Math.floor(w / 512))) {
      var k = ((d[i] >> 2) << 12) | ((d[i + 1] >> 2) << 6) | (d[i + 2] >> 2); tot++;
      if (!seen[k]) { seen[k] = 1; n++; } cnt[k] = (cnt[k] || 0) + 1;
    }
  }
  Object.keys(cnt).map(function (k) { return cnt[k]; }).sort(function (a, b) { return b - a; }).slice(0, 8).forEach(function (v) { top += v; });
  return n > 4096 && top / tot < 0.5;
}
function imageDoc(L, w, h, title, draw) {   // one page sized to the image (px at 72 DPI), shrunk to fit Letter when bigger
  return L.PDFDocument.create().then(function (doc) {
    var fit = w <= h ? Math.min(1, 612 / w, 792 / h) : Math.min(1, 792 / w, 612 / h), pw = w * fit, ph = h * fit, pg = doc.addPage([pw, ph]);
    doc.setTitle(title); doc.setProducer('ENESMA REALTY Transaction Center'); doc.setCreator('ENESMA REALTY Transaction Center');
    return Promise.resolve(draw(doc, pg, pw, ph)).then(function () { return doc.save({ useObjectStreams: true }); });
  });
}
function imagePdf(L, data, kind, w, h, title) {   // embeds the JPEG/PNG data (JPEG bytes go in untouched)
  return imageDoc(L, w, h, title, function (doc, pg, pw, ph) {
    return (kind === 'png' ? doc.embedPng(data) : doc.embedJpg(data)).then(function (img) { pg.drawImage(img, { x: 0, y: 0, width: pw, height: ph }); });
  });
}
function rawImagePdf(L, c, title) {   // lossless: the exact pixels, DeviceGray when there is no color, Flate + PNG 'Up' predictor. Opaque images only.
  var w = c.width, h = c.height, d = c.getContext('2d').getImageData(0, 0, w, h).data, gray = true, i;
  for (i = 0; i < d.length; i += 4) { if (d[i + 3] !== 255) return Promise.resolve(null); if (gray && (d[i] !== d[i + 1] || d[i] !== d[i + 2])) gray = false; }
  var nc = gray ? 1 : 3, row = w * nc, buf = new Uint8Array((row + 1) * h), prev = new Uint8Array(row), cur = new Uint8Array(row);
  for (var y = 0; y < h; y++) {
    for (var x = 0, q = y * w * 4; x < w; x++, q += 4) { if (gray) cur[x] = d[q]; else { cur[x * 3] = d[q]; cur[x * 3 + 1] = d[q + 1]; cur[x * 3 + 2] = d[q + 2]; } }
    var o = y * (row + 1); buf[o] = 2; for (var k = 0; k < row; k++) buf[o + 1 + k] = (cur[k] - prev[k]) & 255;
    var t = prev; prev = cur; cur = t;
  }
  return imageDoc(L, w, h, title, function (doc, pg, pw, ph) {
    var ref = doc.context.register(doc.context.flateStream(buf, { Type: 'XObject', Subtype: 'Image', Width: w, Height: h, ColorSpace: gray ? 'DeviceGray' : 'DeviceRGB', BitsPerComponent: 8, DecodeParms: { Predictor: 15, Colors: nc, BitsPerComponent: 8, Columns: w } }));
    var nm = pg.node.newXObject('Im', ref);
    pg.pushOperators(L.pushGraphicsState(), L.concatTransformationMatrix(pw, 0, 0, ph, 0, 0), L.drawObject(nm), L.popGraphicsState());
  });
}
function imageToPdf(L, bytes, kind, name) {
  var orient = kind === 'jpg' ? jpegOrientation(bytes) : 1;
  return loadImg(bytes, kind === 'png' ? 'image/png' : 'image/jpeg').then(function (im) {
    var W = im.naturalWidth, H = im.naturalHeight; if (!W || !H) throw new Error('Could not read that image. ' + UP_ERR);
    var sc = Math.min(1, UP_CAP / Math.max(W, H)), w = Math.max(1, Math.round(W * sc)), h = Math.max(1, Math.round(H * sc));
    var asIs = sc === 1 && orient === 1, tries = [], info = { w: w, h: h, srcW: W, srcH: H, orient: orient, tried: [] };
    var c = drawScaled(im, w, h, false), photo = photoLike(c), sfx = sc < 1 ? ' (scaled)' : '';
    if (asIs) tries.push({ how: kind + ' (original data)', pdf: function () { return imagePdf(L, bytes, kind, w, h, name); } });
    if (kind === 'png') {   // lossless candidates
      tries.push({ how: 'lossless flate' + sfx, pdf: function () { return rawImagePdf(L, c, name); } });
      if (!asIs) tries.push({ how: 'png' + sfx, pdf: function () { return canvasBytes(c, 'image/png').then(function (d) { return d && imagePdf(L, d, 'png', w, h, name); }); } });
    }
    if (kind === 'jpg' || photo) {   // JPEG re-encode: photos only; text/line-art PNGs stay lossless. Re-encoding an untouched JPEG must save >= 10%.
      var cj = kind === 'png' ? drawScaled(im, w, h, true) : c;   // PNG transparency goes on white for JPEG
      tries.push({ how: 'jpeg q' + UP_JPEG_Q + sfx, gain: asIs && kind === 'jpg' ? 0.9 : 1, pdf: function () { return canvasBytes(cj, 'image/jpeg', UP_JPEG_Q).then(function (d) { return d && imagePdf(L, d, 'jpg', w, h, name); }); } });
    }
    info.photo = photo;
    return tries.reduce(function (pr, t) {
      return pr.then(function (best) {
        return Promise.resolve().then(t.pdf).catch(function () { return null; }).then(function (pdf) {
          if (!pdf) return best; info.tried.push({ how: t.how, size: pdf.length });
          return !best || pdf.length < best.bytes.length * (t.gain || 1) ? { bytes: pdf, how: t.how } : best;
        });
      });
    }, Promise.resolve(null)).then(function (best) { if (!best) throw new Error('Could not convert that image to PDF.'); info.how = best.how; return { bytes: best.bytes, pages: 1, info: info }; });
  });
}
function pruneUnreachable(L, ctx) {
  var seen = {}, st = [ctx.trailerInfo.Root, ctx.trailerInfo.Info];
  while (st.length) {
    var o = st.pop(); if (!o) continue;
    if (o instanceof L.PDFRef) { if (!seen[o.tag]) { seen[o.tag] = 1; st.push(ctx.lookup(o)); } }
    else if (o instanceof L.PDFArray) st.push.apply(st, o.asArray());
    else if (o instanceof L.PDFDict) o.entries().forEach(function (e) { st.push(e[1]); });
    else if (o && o.dict instanceof L.PDFDict) st.push(o.dict);
  }
  var gone = 0; ctx.enumerateIndirectObjects().forEach(function (e) { if (!seen[e[0].tag]) { ctx.delete(e[0]); gone++; } });
  return gone;
}
function optimizePdf(L, bytes, junk) {
  var info = { how: 'original' };
  if (bytes.length > 8 * 1024 * 1024) { info.how = 'original (large file)'; return Promise.resolve({ bytes: bytes, pages: '', info: info }); }
  return L.PDFDocument.load(bytes, { updateMetadata: false }).then(function (doc) {   // encrypted PDFs throw here: kept as-is
    var cat = doc.catalog;
    if (doc.isEncrypted || cat.get(L.PDFName.of('AcroForm')) || cat.get(L.PDFName.of('Perms'))) { info.how = 'original (forms/signatures or encryption kept untouched)'; return { bytes: bytes, pages: doc.getPageCount(), info: info }; }
    var n = doc.getPageCount(); info.dropped = pruneUnreachable(L, doc.context);
    return doc.save({ useObjectStreams: true, addDefaultPage: false, updateFieldAppearances: false }).then(function (out) {
      info.tried = [{ how: 'object streams', size: out.length }];
      if (out.length >= bytes.length && !junk) return { bytes: bytes, pages: n, info: info };
      return L.PDFDocument.load(out, { updateMetadata: false }).then(function (chk) {
        if (chk.getPageCount() !== n) return { bytes: bytes, pages: n, info: info };
        info.how = 'object streams'; return { bytes: out, pages: n, info: info };
      });
    });
  }).catch(function () { info.how = 'original (not re-saved)'; return { bytes: bytes, pages: '', info: info }; });
}
function prepUpload(file) {   // -> { name, bytes (PDF), pages, before, info }
  var bad = upCheck(file); if (bad) return Promise.reject(new Error(bad));
  return file.arrayBuffer().then(function (ab) {
    var bytes = new Uint8Array(ab), kind = sniffKind(bytes);
    if (!kind) throw new Error(UP_ERR);
    return loadPdfLib().then(function (L) { return kind === 'jpg' || kind === 'png' ? imageToPdf(L, bytes, kind, file.name) : optimizePdf(L, bytes, kind === 'pdf+junk'); }).then(function (r) {
      if (sniffKind(r.bytes) !== 'pdf') throw new Error('That file is not a valid PDF. ' + UP_ERR);
      var base = String(file.name || 'upload').replace(/\.(pdf|jpe?g|png)$/i, '') || 'upload';
      if (r.bytes.length > upMax()) throw new Error(base + '.pdf is larger than ' + (S.largeUpload ? '150 MB' : '20 MB') + '.');
      return { name: base + '.pdf', bytes: r.bytes, pages: r.pages, before: bytes.length, info: r.info };
    });
  });
}
window.TCUpload = { prep: prepUpload, accept: UP_ACCEPT, cap: UP_CAP, send: sendDoc, max: upMax };   // used by the upload tests
var fileCache = {};
function b64ToBytes(b64) { var bin = atob(b64), u = new Uint8Array(bin.length); for (var i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); return u; }
function getFileChunked(docId) {
  var parts = [], offset = 0, meta = { name: '', mime: 'application/pdf', size: 0 };
  function next() {
    return upRetry(function () { return api('getFileChunk', { docId: docId, offset: offset, length: UP_CHUNK }); }, 3).then(function (f) {
      meta.name = f.name; meta.mime = f.mime || meta.mime; meta.size = Number(f.size) || meta.size;
      var piece = b64ToBytes(f.base64 || '');
      parts.push(piece); offset += piece.length;
      if (f.done || !piece.length) {
        var out = new Uint8Array(offset), at = 0;
        parts.forEach(function (p) { out.set(p, at); at += p.length; });
        fileCache[docId] = { name: meta.name, mime: meta.mime, bytes: out };
        return fileCache[docId];
      }
      return next();
    });
  }
  return next();
}
function getFileBytes(docId) {
  if (fileCache[docId]) return Promise.resolve(fileCache[docId]);
  var known = S.txn && S.txn.documents ? S.txn.documents.filter(function (x) { return x.id === docId; })[0] : null;
  if (S.largeUpload && known && Number(known.size) > MAX) return getFileChunked(docId);
  return api('getFile', { docId: docId }).then(function (f) {
    fileCache[docId] = { name: f.name, mime: f.mime, bytes: b64ToBytes(f.base64) }; return fileCache[docId];
  }).catch(function (e) {
    if (S.largeUpload) return getFileChunked(docId);
    throw e;
  });
}
function openDoc(docId, btn) {
  if (btn) btn.disabled = true;
  var m = modal('<h2>Loading…</h2><div class="loading"><span class="spin"></span></div>', true);
  getFileBytes(docId).then(function (f) {
    var url = URL.createObjectURL(new Blob([f.bytes], { type: f.mime }));
    var viewable = /^application\/pdf|^image\/(png|jpe?g|gif|webp)|^text\/plain/.test(f.mime);
    qs('.box', m).innerHTML = '<button class="close" aria-label="Close">×</button><h2 style="padding-right:30px;word-break:break-word">' + h(f.name) + '</h2>' +
      (viewable ? (/^image/.test(f.mime) ? '<img src="' + url + '" alt="" style="max-width:100%;border-radius:10px;margin-top:10px">' : (/^application\/pdf/.test(f.mime) ? '<div class="pdfv" style="margin-top:10px"></div>' : '<iframe src="' + url + '" title="Document" style="width:100%;height:70vh;border:1px solid rgba(0,0,7,.12);border-radius:10px;margin-top:10px;background:#FBFBFB"></iframe>')) : '<p class="sub">This file type cannot be previewed in the browser.</p>') +
      '<div class="actions"><a class="btn" href="' + url + '" download="' + h(f.name) + '">Download</a></div>';
    var pv = qs('.pdfv', m), stop = pv ? renderPdfPages(pv, f.bytes, f.name) : null;
    qs('.close', m).onclick = function () { if (stop) stop(); m.close(); URL.revokeObjectURL(url); };
  }).catch(function (e) { m.close(); toast(e.message, 1); }).then(function () { if (btn) btn.disabled = false; });
}
/* Full-document PDF viewer. iOS Safari shows only the first page of a PDF inside an <iframe>/<img>,
   so every page is rendered to its own <canvas> with PDF.js (main thread; CSP has worker-src 'none'). */
function loadPdfJs() {
  if (window.pdfjsLib && window.pdfjsWorker) return Promise.resolve(window.pdfjsLib);
  function load(src) { return new Promise(function (res, rej) { var s = document.createElement('script'); s.src = src; s.onload = res; s.onerror = function () { rej(new Error('Could not load the PDF viewer.')); }; document.head.appendChild(s); }); }
  return load('vendor/pdfjs.min.js?v=1').then(function () { return load('vendor/pdfjs.worker.min.js?v=1'); }).then(function () {
    window.pdfjsLib.GlobalWorkerOptions.workerSrc = 'vendor/pdfjs.worker.min.js?v=1'; return window.pdfjsLib;
  });
}
function renderPdfPages(host, bytes, name) {
  var cancelled = false, doc = null;
  host.innerHTML = '<div class="loading"><span class="spin"></span>Loading pages…</div>';
  loadPdfJs().then(function (lib) {
    return lib.getDocument({ data: bytes.slice(0), isEvalSupported: false, disableWorker: true }).promise;
  }).then(function (d) {
    doc = d; if (cancelled) return;
    host.innerHTML = '<p class="sub pdfcount" style="margin:0 0 8px">' + d.numPages + (d.numPages === 1 ? ' page' : ' pages') + '</p>';
    var w = Math.max(200, host.clientWidth || 320), dpr = Math.min(window.devicePixelRatio || 1, 2), chain = Promise.resolve();
    for (var i = 1; i <= d.numPages; i++) (function (n) {
      var wrap = document.createElement('div'); wrap.className = 'pdfpage'; wrap.setAttribute('data-page', n);
      wrap.style.cssText = 'background:#FBFBFB;border:1px solid rgba(0,0,7,.12);border-radius:8px;margin:0 0 12px;overflow:hidden;min-height:120px';
      host.appendChild(wrap);
      chain = chain.then(function () { if (cancelled) return; return d.getPage(n); }).then(function (pg) {
        if (!pg || cancelled) return;
        var vp1 = pg.getViewport({ scale: 1 }), sc = w / vp1.width, vp = pg.getViewport({ scale: sc * dpr });
        var c = document.createElement('canvas'); c.width = Math.floor(vp.width); c.height = Math.floor(vp.height);
        c.style.cssText = 'display:block;width:100%;height:auto'; c.setAttribute('aria-label', (name || 'Document') + ' page ' + n);
        wrap.style.minHeight = ''; wrap.appendChild(c);
        return pg.render({ canvasContext: c.getContext('2d'), viewport: vp }).promise.then(function () { pg.cleanup(); });
      });
    })(i);
    return chain;
  }).catch(function (e) {
    if (!cancelled) host.innerHTML = '<div class="err">Preview unavailable (' + h(e.message || 'error') + '). Use Download to open the full file.</div>';
  });
  return function () { cancelled = true; if (doc) doc.destroy(); };
}
window.TCPdf = { render: renderPdfPages, load: loadPdfJs };   // used by the viewer tests
function loadPdfLib() {
  if (window.PDFLib) return Promise.resolve(window.PDFLib);
  return new Promise(function (res, rej) { var s = document.createElement('script'); s.src = 'vendor/pdf-lib.min.js'; s.onload = function () { res(window.PDFLib); }; s.onerror = function () { rej(new Error('Could not load the PDF tools.')); }; document.head.appendChild(s); });
}

/* ---------------- modals ---------------- */
function modal(html, wide) {
  var m = document.createElement('div'); m.className = 'modal';
  m.innerHTML = '<div class="box' + (wide ? ' wide' : '') + '" role="dialog" aria-modal="true"><button class="close" aria-label="Close">×</button>' + html + '</div>';
  document.body.appendChild(m); document.body.style.overflow = 'hidden';
  var close = function () { m.remove(); if (!qs('.modal')) document.body.style.overflow = ''; };
  qs('.close', m).onclick = close; m.addEventListener('click', function (e) { if (e.target === m) close(); });
  m.close = close; return m;
}
function fitClientFormModal(m) {
  var box = qs('.box', m); if (!box) return;
  function apply() {
    var vv = window.visualViewport, h = Math.round(vv ? vv.height : window.innerHeight), top = Math.round(vv ? vv.offsetTop : 0);
    m.style.top = top + 'px'; m.style.left = '0'; m.style.right = '0'; m.style.bottom = 'auto'; m.style.height = h + 'px';
    if (window.matchMedia('(max-width:760px)').matches) {
      box.style.height = h + 'px'; box.style.maxHeight = h + 'px'; box.style.minHeight = '0';
    } else {
      box.style.maxHeight = Math.max(280, h - 32) + 'px';
    }
  }
  apply();
  window.addEventListener('resize', apply);
  if (window.visualViewport) { window.visualViewport.addEventListener('resize', apply); window.visualViewport.addEventListener('scroll', apply); }
  var prev = m.close;
  m.close = function () {
    window.removeEventListener('resize', apply);
    if (window.visualViewport) { window.visualViewport.removeEventListener('resize', apply); window.visualViewport.removeEventListener('scroll', apply); }
    prev();
  };
}
function afterChange() { if (S.txn && location.hash.indexOf('#/t/') === 0) refresh(); else route(); }
function promptModal(title, help, btn, fn, single, val) {
  var m = modal('<h2>' + h(title) + '</h2><p class="sub">' + h(help) + '</p><div id="me"></div>' + (single ? '<input type="text" id="mt" maxlength="80" value="' + h(val || '') + '">' : '<textarea id="mt"></textarea>') + '<div class="actions"><button class="btn" id="mb">' + h(btn) + '</button></div>');
  qs('#mt', m).focus();
  qs('#mb', m).onclick = function () {
    var v = qs('#mt', m).value.trim(); if (!v) { qs('#me', m).innerHTML = '<div class="err">This is required.</div>'; return; }
    this.disabled = true;
    fn(v).then(function () { m.close(); toast('Saved.'); afterChange(); })
      .catch(function (e) { qs('#mb', m).disabled = false; qs('#me', m).innerHTML = '<div class="err">' + h(e.message) + '</div>'; });
  };
}
function splitModal(existingDocId) {
  var items = S.txn.items.filter(function (x) { return x.active && !(window.TCCda && TCCda.isCdaItem(x)); });
  var opt = '<option value="">Not assigned (Documents)</option>' + items.map(function (x) { return '<option value="' + h(x.id) + '">' + h(x.title) + '</option>'; }).join('');
  var m = modal('<h2>Upload &amp; Split Packet</h2><p class="sub">Upload one signed PDF packet, then assign page ranges to checklist items. The full packet stays in Document Storage; nothing is deleted.</p><div id="se"></div>' +
    (existingDocId ? '' : '<label class="btn" id="spick">Choose PDF packet<input type="file" class="hidden" id="sfile" accept="' + UP_ACCEPT + '"></label>') + '<div id="sbody"></div>', true);
  var state = { bytes: null, name: '', pages: 0, srcId: existingDocId || '' };
  function showErr(msg) { qs('#se', m).innerHTML = msg ? '<div class="err">' + h(msg) + '</div>' : ''; }
  function addRange(a, b) { qs('#rngs', m).insertAdjacentHTML('beforeend', '<div class="rng"><input type="number" min="1" max="' + state.pages + '" value="' + a + '" aria-label="From page"><input type="number" min="1" max="' + state.pages + '" value="' + b + '" aria-label="To page"><select aria-label="Checklist item">' + opt + '</select><button class="rx link" title="Remove" style="text-decoration:none;font-size:20px">×</button><input type="text" class="rmt hidden" maxlength="80" placeholder="Title for this Misc document *" aria-label="Misc document title"></div>'); }
  function setup(bytes, name) {
    return loadPdfLib().then(function (L) { return L.PDFDocument.load(bytes, { ignoreEncryption: true }); }).then(function (doc) {
      state.bytes = bytes; state.name = name; state.pages = doc.getPageCount();
      var url = URL.createObjectURL(new Blob([bytes], { type: 'application/pdf' }));
      qs('#sbody', m).innerHTML = '<div class="split" style="margin-top:14px"><div><iframe src="' + url + '" title="Packet preview"></iframe><p class="sub" style="margin-top:6px">' + h(name) + ' · ' + state.pages + (state.pages === 1 ? ' page' : ' pages') + '</p></div><div><b class="gt">Assign Pages</b><p class="sub" style="margin:8px 0 12px">From page · To page · Checklist item</p><div id="rngs"></div><button class="link" id="addr">+ Add Range</button>' +
        '<div class="actions"><button class="btn" id="sgo">Split &amp; Upload</button></div></div></div>';
      addRange(1, state.pages);
      qs('#addr', m).onclick = function () { var last = qsa('.rng', m).pop(); var s = last ? Math.min(state.pages, Number(qsa('input', last)[1].value) + 1) : 1; addRange(s, state.pages); };
      qs('#rngs', m).addEventListener('change', function (e) { if (e.target.tagName === 'SELECT') { var it = items.filter(function (x) { return x.id === e.target.value; })[0]; qs('.rmt', e.target.closest('.rng')).classList.toggle('hidden', !needsMiscTitle(it)); } });
      qs('#rngs', m).addEventListener('click', function (e) { if (e.target.classList.contains('rx')) e.target.closest('.rng').remove(); });
      qs('#sgo', m).onclick = run;
    });
  }
  function run() {
    var ranges = qsa('.rng', m).map(function (r) { var ins = qsa('input[type=number]', r); return { a: Number(ins[0].value), b: Number(ins[1].value), item: qs('select', r).value, mt: qs('.rmt', r) ? qs('.rmt', r).value.trim() : '' }; });
    if (!ranges.length) return showErr('Add at least one range.');
    for (var q = 0; q < ranges.length; q++) { var ri = items.filter(function (x) { return x.id === ranges[q].item; })[0]; if (needsMiscTitle(ri) && !ranges[q].mt && !ranges.some(function (o, j) { return j < q && o.item === ranges[q].item && o.mt; })) return showErr('Enter a title for the Misc document in range ' + (q + 1) + '.'); }
    for (var k = 0; k < ranges.length; k++) { var r = ranges[k]; if (!(r.a >= 1 && r.b >= r.a && r.b <= state.pages)) return showErr('Check the page numbers in range ' + (k + 1) + ' (1–' + state.pages + ').'); if (r.item && !items.some(function (x) { return x.id === r.item; })) return showErr('The signed CDA is filed from E-Sign. Do not assign a packet to that checklist item.'); }
    showErr(''); var btn = qs('#sgo', m); btn.disabled = true; btn.innerHTML = '<span class="spin"></span>Working…';
    var L, txnId = S.txn.txn.id, base = state.name.replace(/\.pdf$/i, '');
    loadPdfLib().then(function (lib) {
      L = lib;
      if (state.srcId) return null;
      btn.innerHTML = '<span class="spin"></span>Saving packet…';
      upProgress(state.name, 0, state.bytes.length);
      return sendDoc({ txnId: txnId, itemId: '', name: state.name, kind: 'packet', pages: state.pages }, state.bytes, function (sent, total) { upProgress(state.name, sent, total); }).then(function (d) { state.srcId = d.doc.id; });
    }).then(function () { return L.PDFDocument.load(state.bytes, { ignoreEncryption: true }); }).then(function (src) {
      return ranges.reduce(function (pr, r, idx) {
        return pr.then(function () {
          btn.innerHTML = '<span class="spin"></span>Uploading part ' + (idx + 1) + ' of ' + ranges.length + '…';
          return L.PDFDocument.create().then(function (out) {
            var ix = []; for (var p = r.a - 1; p < r.b; p++) ix.push(p);
            return out.copyPages(src, ix).then(function (pages) { pages.forEach(function (pg) { out.addPage(pg); }); return out.save(); });
          }).then(function (bytes) {
            var it = items.filter(function (x) { return x.id === r.item; })[0];
            var nm = (r.mt || (it ? it.title : base)).replace(/[\\/:*?"<>|]+/g, '-') + ' (p' + r.a + (r.b > r.a ? '-' + r.b : '') + ').pdf';
            upProgress(nm, 0, bytes.length);
            return sendDoc({ txnId: txnId, itemId: r.item, name: nm, kind: 'split', sourceDocId: state.srcId, pageRange: r.a + '-' + r.b, pages: r.b - r.a + 1, miscTitle: r.mt || undefined }, bytes, function (sent, total) { upProgress(nm, sent, total); });
          });
        });
      }, Promise.resolve());
    }).then(function () { upProgressDone(); m.close(); toast('Packet split into ' + ranges.length + ' part(s). Assigned parts are sent for review.'); S.tab = 'checklist'; refresh(); })
      .catch(function (e) { upProgressDone(); btn.disabled = false; btn.textContent = 'Split & Upload'; showErr(e.message); });
  }
  if (existingDocId) {
    qs('#sbody', m).innerHTML = '<div class="loading"><span class="spin"></span>Loading packet…</div>';
    getFileBytes(existingDocId).then(function (f) { return setup(f.bytes, f.name); }).catch(function (e) { showErr(e.message); });
  } else {
    qs('#sfile', m).onchange = function () {
      var f = this.files[0]; if (!f) return;
      var bad = upCheck(f); if (bad) return showErr(bad);
      showErr(''); qs('#spick', m).classList.add('hidden');
      prepUpload(f).then(function (p) { return setup(p.bytes, p.name); }).catch(function (e) { showErr(/Only PDF|larger than/.test(e.message) ? e.message : 'Could not open that PDF: ' + e.message); qs('#spick', m).classList.remove('hidden'); });
    };
  }
}
function convertModal() {
  if (!convertModal.ready) {
    loadPreferredPartners().then(function () { convertModal.ready = true; convertModal(); convertModal.ready = false; });
    return;
  }
  var t = S.txn.txn, to = t.type === 'listing' ? 'purchase' : 'lease';
  var pre = withSideCommission(Object.assign({}, t.intake), to === 'purchase' ? 'seller' : 'landlord', t.type);
  pre.side = to === 'purchase' ? 'seller' : 'landlord';
  var sideField = { k: 'side', l: 'We represent', r: 1, w: 3, radio: to === 'purchase' ? [['seller', 'Seller Only'], ['both', 'Both Sides (We Also Have the Buyer)']] : [['landlord', 'Landlord Only'], ['both', 'Both Sides (We Also Have the Tenant)']] };
  var m = modal('<h2>' + (to === 'purchase' ? 'Accepted Contract' : 'Convert to Lease') + '</h2><p class="sub">' + (to === 'purchase' ? 'Offer accepted? Add the escrow details. The listing information is already filled in, and the purchase checklist items are added to this file.' : 'Tenant found? Add the lease details. The listing information is already filled in, and the lease checklist items are added to this file.') + '</p><div id="ce"></div><form id="cf" novalidate>' +
    '<div class="card gb"><h3>Who We Represent</h3><div class="fgrid">' + fieldHtml(sideField, pre.side, 'c') + '</div></div>' +
    formHtml(to, pre, 'c', { side: 1 }) + '<div class="actions"><button class="btn" id="cb">' + (to === 'purchase' ? 'Save Accepted Contract' : 'Convert') + '</button></div></form>', true);
  var f = qs('#cf', m); f.setAttribute('data-type', to); f.setAttribute('data-side', pre.side); wireForm(f);
  f.onsubmit = function (e) {
    e.preventDefault(); var r = readForm(f);
    if (r.missing.length) { qs('#ce', m).innerHTML = '<div class="err">Please complete: ' + h(r.missing.join(', ')) + '</div>'; m.scrollTop = 0; return; }
    qs('#cb', m).disabled = true;
    api('convert', { id: t.id, intake: r.intake, side: r.intake.side }).then(function (d) { m.close(); toast((to === 'purchase' ? 'Accepted Contract saved. ' + d.added + ' purchase checklist items added.' : 'Converted. ' + d.added + ' checklist items unlocked.')); txnView(t.id); })
      .catch(function (err) { qs('#cb', m).disabled = false; qs('#ce', m).innerHTML = '<div class="err">' + h(err.message) + '</div>'; m.scrollTop = 0; });
  };
}
function cancelModal() {
  var d = S.txn, t = d.txn;
  var ci = d.items.filter(function (x) { return x.cancel && x.active; })[0];
  var has = ci && docsOf(ci.id).length;
  if (!has) {
    var m0 = modal('<h2>Request Cancellation</h2><p class="sub">First upload the signed <b>' + h(ci ? ci.title : 'cancellation document') + '</b>' + (ci && ci.forms ? ' (' + h(ci.forms) + ')' : '') + '. Then you can send the request. An admin approves every cancellation.</p>' + (ci && canEdit() ? '<label class="btn">Upload ' + h(ci.title) + '<input type="file" class="hidden" id="xup" accept="' + UP_ACCEPT + '"></label>' : ''));
    var xu = qs('#xup', m0);
    if (xu) xu.onchange = function () { var f = xu.files[0]; if (!f) return; uploadFile(f, ci.id, true).then(function () { m0.close(); return api('getTransaction', { id: t.id }); }).then(function (dd) { if (dd) { S.txn = dd; page.keepScroll = true; drawTxn(); if (docsOf(ci.id).length) cancelModal(); } }); };
    return;
  }
  var html = '<h2>Request Cancellation</h2><div id="xe"></div><p class="sub">Signed ' + h(ci.title) + ' is on file. An admin reviews your request.</p>';
  if (t.relistQuestion) html += '<div class="card gb"><h3>Is the Property Going Back on the Market?</h3><div class="radios" id="rl"><label><input type="radio" name="rl" value="yes"> Yes, relist it</label><label><input type="radio" name="rl" value="no"> No</label></div><p class="sub" style="margin:10px 0 0">If yes, a new ' + (t.type === 'lease' ? 'lease listing' : 'listing') + ' is created automatically with the listing documents once the cancellation is approved.</p></div>';
  html += '<div class="f"><label>Reason</label><textarea id="xr" placeholder="Why is this file cancelling?"></textarea></div><div class="actions"><button class="btn red" id="xb">Send Cancellation Request</button></div>';
  var m = modal(html);
  qsa('#rl input', m).forEach(function (r) { r.onchange = function () { qsa('#rl label', m).forEach(function (l) { l.classList.toggle('on', l.contains(r)); }); }; });
  qs('#xb', m).onclick = function () {
    var p = { id: t.id, reason: qs('#xr', m).value.trim() };
    if (t.relistQuestion) { var c = qs('#rl input:checked', m); if (!c) { qs('#xe', m).innerHTML = '<div class="err">Answer whether the property is going back on the market.</div>'; return; } p.relist = c.value === 'yes'; }
    this.disabled = true;
    api('requestCancel', p).then(function () { m.close(); toast('Cancellation request sent to the office.'); refresh(); }).catch(function (e) { qs('#xb', m).disabled = false; qs('#xe', m).innerHTML = '<div class="err">' + h(e.message) + '</div>'; });
  };
}
function declineCloseModal(t) {
  var m = modal('<h2>Decline Close</h2><p class="sub">The file stays ' + h(t.status) + '. The agent and transaction coordinator receive this note.</p><div id="dce"></div><div class="f"><label for="dcn">Note</label><textarea id="dcn" maxlength="1000" required></textarea></div><div class="actions"><button type="button" class="ub" id="dcc">Cancel</button><button type="button" class="btn red" id="dcy">Decline Close</button></div>');
  qs('#dcc', m).onclick = m.close;
  qs('#dcn', m).focus();
  qs('#dcy', m).onclick = function () {
    var note = qs('#dcn', m).value.trim();
    if (!note) { qs('#dce', m).innerHTML = '<div class="err">A note is required.</div>'; return; }
    var b = this; b.disabled = true;
    api('declineClose', { id: t.id, note: note }).then(function () { m.close(); toast('Close declined.'); refresh(); })
      .catch(function (e) { b.disabled = false; qs('#dce', m).innerHTML = '<div class="err">' + h(e.message) + '</div>'; });
  };
}
function statusModal() {
  var t = S.txn.txn, i = (t.intake || {});
  var m = modal('<h2>Set Status</h2><p class="sub">Cancellations go through “Request Cancellation” so the signed document is on file.' + (isAdmin() ? '' : ' Choosing Closed sends the date to an admin. The file is archived only after that approval.') + '</p><div id="ze"></div><div class="radios" id="zs">' +
    ['Active', 'In Escrow', 'Closed', 'Expired Contract'].map(function (s) { return '<label class="' + (t.status === s ? 'on' : '') + '"><input type="radio" name="zs" value="' + s + '"' + (t.status === s ? ' checked' : '') + '> ' + s + '</label>'; }).join('') + '</div>' +
    '<div class="fgrid hidden" id="zc" style="margin-top:16px"><div class="f"><label for="zd">Actual escrow closing date</label><input type="date" id="zd" value="' + h(t.closedAt ? String(t.closedAt).slice(0, 10) : '') + '"><p class="sub">Type the date escrow actually closed. An estimated close is not filled in. An existing closing date stays as it was saved. Nothing is saved until you press Save status.</p></div>' + (t.type === 'purchase' ? '<div class="f"><label>Final Sales Price</label><input type="text" inputmode="decimal" id="zp" value="' + h(i.finalPrice || i.purchasePrice || '') + '"></div>' : '') + '</div>' +
    '<div class="actions"><button class="btn" id="zb">Save Status</button></div>');
  var sync = function () { var c = qs('#zs input:checked', m); qs('#zc', m).classList.toggle('hidden', !(c && c.value === 'Closed')); qsa('#zs label', m).forEach(function (l) { l.classList.toggle('on', !!c && l.contains(c)); }); };
  qsa('#zs input', m).forEach(function (r) { r.onchange = sync; }); sync();
  qs('#zb', m).onclick = function () {
    var c = qs('#zs input:checked', m); if (!c) return;
    if (c.value === 'Closed' && !/^\d{4}-\d{2}-\d{2}$/.test(qs('#zd', m).value)) { qs('#ze', m).innerHTML = '<div class="err">Enter the actual escrow closing date.</div>'; return; }
    api('setStatus', { id: t.id, status: c.value, closeDate: qs('#zd', m).value, finalPrice: qs('#zp', m) ? qs('#zp', m).value : '' }).then(function (d) { m.close(); toast(d && d.pendingClose ? 'Close sent for admin approval. The file is not archived yet.' : 'Status updated.'); refresh(); })
      .catch(function (e) { qs('#ze', m).innerHTML = '<div class="err">' + h(e.message) + '</div>'; });
  };
}

/* ---------------- admin: review ---------------- */
/* Street on line 1 (with the unit when the file has one). City, state, and ZIP on line 2.
   The review queue title is only "street, city", so the full lines come from the transaction. */
function reviewAddrHtml(t, tag) {
  var a = addrLines(t || {});
  tag = tag || 'span';
  var city = a[1] ? '<span class="rvcity">' + h(a[1]) + '</span>' : '';
  return '<' + tag + ' class="rvaddr">' + h(a[0] || '') + '</' + tag + '>' + city;
}
function reviewAddrSource(row, map) {
  var txn = row && map && map[row.txnId];
  if (txn) return txn;
  return { title: (row && (row.txnTitle || row.title)) || '' };
}
function reviewIds(rows, cancels) {
  var ids = {}, add = function (id) { if (id) ids[id] = 1; };
  (rows || []).forEach(function (r) { add(r.txnId); });
  (cancels || []).forEach(function (c) { add(c.txnId); });
  return Object.keys(ids);
}
function loadReviewTxns(ids) {
  if (!ids || !ids.length) return Promise.resolve({});
  return Promise.all(ids.map(function (id) {
    return api('getTransaction', { id: id }).then(function (pack) {
      return { id: id, txn: pack && pack.txn };
    }, function (e) {
      if (e && (e.code === 'AUTH' || e.code === 'MUST_CHANGE')) throw e;
      return { id: id, txn: null };
    });
  })).then(function (rows) {
    var map = {};
    rows.forEach(function (r) { if (r.txn) map[r.id] = r.txn; });
    return map;
  });
}
function isCloseReviewTxn(t, pendingIds) {
  if (!t) return false;
  if (t.closeRequest && t.closeRequest.state === 'pending') return true;
  var st = String(t.status || '');
  if (st === 'Close Requested' || st === 'Closing Requested') return true;
  if (st === 'Closed' && pendingIds && pendingIds[t.id]) return true;
  return false;
}
function pendingReviewIds(queue) {
  var ids = {};
  ((queue && queue.items) || []).forEach(function (it) { if (it && it.txnId) ids[it.txnId] = 1; });
  ((queue && queue.groups) || []).forEach(function (g) { if (g && g.txnId) ids[g.txnId] = 1; });
  return ids;
}
function closeReviewTxn(row, map) {
  if (!row) return null;
  if (row.intake || row.closeRequest || row.progress) return row;
  var id = row.txnId || row.id;
  return (map && id && map[id]) || row;
}
function loadCloseReviews(queue) {
  var pendingIds = pendingReviewIds(queue);
  if (queue && Array.isArray(queue.closeRequests) && queue.closeRequests.length) {
    return Promise.resolve(queue.closeRequests.map(function (r) { return closeReviewTxn(r); }).filter(function (t) {
      return isCloseReviewTxn(t, pendingIds);
    }));
  }
  return api('dashboard', { scope: 'company' }).then(function (dash) {
    var rows = (dash && dash.transactions) || [];
    return Promise.all(rows.map(function (row) {
      if (!row || row.status === 'Cancelled' || row.status === 'Expired Contract') return Promise.resolve(null);
      if (row.status === 'Closed' && !pendingIds[row.id]) return Promise.resolve(null);
      return api('getTransaction', { id: row.id }).then(function (pack) { return pack && pack.txn; }, function (e) {
        if (e && (e.code === 'AUTH' || e.code === 'MUST_CHANGE')) throw e;
        return null;
      });
    })).then(function (txns) {
      return txns.filter(function (t) { return isCloseReviewTxn(t, pendingIds); });
    });
  });
}
function closeReviewCards(closes, map) {
  if (!closes || !closes.length) return '';
  return '<h2>Close Requests</h2>' + closes.map(function (row) {
    var t = closeReviewTxn(row, map) || {};
    var id = t.id || row.txnId || row.id;
    var p = t.progress || row.progress || {};
    var pending = t.closeRequest && t.closeRequest.state === 'pending';
    var label = pending || (t.status !== 'Closed' && row.status !== 'Closed') ? 'Closing Requested' : 'Closed';
    var src = reviewAddrSource({ txnId: id, txnTitle: t.title || row.txnTitle || row.title }, map);
    if (t.intake || t.address) src = t;
    return '<div class="rb card clrev"><div class="top"><div>' + reviewAddrHtml(src, 'b') +
      '<div class="pills">' + statusPill(t.status || row.status) + '<span class="pill p-rej"><span class="rt">' + h(label) + '</span></span></div>' +
      '<div class="note">' + h((p.approved || 0) + ' of ' + (p.required || 0) + ' required approved') + '</div></div>' +
      '<div class="acts"><a class="btn" href="#/t/' + h(id) + '">Review Transaction</a></div></div></div>';
  }).join('');
}
function sortCloseFirst(rows, closes) {
  var pri = {};
  (closes || []).forEach(function (t) { var id = t && (t.id || t.txnId); if (id) pri[id] = 1; });
  return (rows || []).slice().sort(function (a, b) {
    return (pri[b.txnId] ? 1 : 0) - (pri[a.txnId] ? 1 : 0);
  });
}
function reviewView() {
  loading('review');
  var my = NAVSEQ;
  api('reviewQueue').then(function (d) {
    if (my !== NAVSEQ) return;
    return loadCloseReviews(d).then(function (closes) {
    if (my !== NAVSEQ) return;
    S.badges.review = d.items.length + d.cancellations.length + closes.length;
    var ids = (S.batchReview && d.groups) ? reviewIds(d.groups, d.cancellations) : reviewIds(d.items, d.cancellations);
    closes.forEach(function (t) { if (t && (t.id || t.txnId) && ids.indexOf(t.id || t.txnId) < 0) ids.push(t.id || t.txnId); });
    return loadReviewTxns(ids).then(function (map) {
    if (my !== NAVSEQ) return;
    closes.forEach(function (t) { if (t && t.id) map[t.id] = t; });
    if (S.batchReview && d.groups) return batchQueue(d, map, closes);
    d.items = sortCloseFirst(d.items, closes);
    var inner = '<h1>Review</h1><p class="sub">Admin only. Approve each submitted checklist item, or reject it with a note that goes back to the agent.</p>' +
      closeReviewCards(closes, map) +
      cancelCards(d.cancellations, map) +
      '<h2>Checklist Items Waiting (' + d.items.length + ')</h2>' +
      (d.items.length ? '<div class="gb" style="padding:4px 0">' + d.items.map(function (it) {
        return '<div class="row" style="align-items:flex-start"><div class="n"><b>' + h(it.itemTitle) + '</b><small>' + h(it.forms) + '</small><a class="rvfile" href="#/t/' + h(it.txnId) + '">' + reviewAddrHtml(reviewAddrSource(it, map), 'span') + '</a><div class="note">' + h(it.typeLabel) + ' · ' + h(it.agentName) + ' · ' + h(fmtTs(it.submittedAt)) + '</div>' +
          '<div class="docs">' + it.docs.map(function (x) { return '<button class="dl" data-doc="' + h(x.id) + '">' + h(x.name) + (x.pageRange ? ' (Pages ' + h(x.pageRange) + ')' : '') + '</button>'; }).join('') + '</div>' +
          (it.notes || []).map(function (n) { return '<div class="note">' + (n.kind === 'rejection' ? '<span class="rt">Earlier rejection</span> ' : n.kind === 'resubmit' ? '<span class="gt">Agent resubmitted</span> ' : '') + h(n.by) + ': ' + h(n.text) + '</div>'; }).join('') + '</div>' +
          '<div class="acts" style="flex-direction:column;align-items:stretch;min-width:240px"><textarea class="rn" placeholder="Note (required to reject)" style="min-height:60px;margin:0"></textarea><div style="display:flex;gap:8px"><button class="btn sm rv" data-item="' + h(it.itemId) + '" data-d="approve">Approve</button><button class="btn red sm rv" data-item="' + h(it.itemId) + '" data-d="reject">Reject</button></div></div></div>';
      }).join('') + '</div>' : '<div class="card gb">Nothing is waiting for review.</div>');
    page('review', inner, function () {
      qsa('.dl').forEach(function (b) { b.onclick = function () { openDoc(b.getAttribute('data-doc'), b); }; });
      qsa('.rv').forEach(function (b) {
        b.onclick = function () {
          var ta = qs('.rn', b.closest('.row')), note = ta.value.trim(), dec = b.getAttribute('data-d');
          if (dec === 'reject' && !note) { toast('Add a rejection note so the agent knows what to fix.', 1); ta.focus(); return; }
          b.disabled = true;
          api('reviewItem', { itemId: b.getAttribute('data-item'), decision: dec, note: note }).then(function () { toast(dec === 'approve' ? 'Approved.' : 'Rejected. The agent will see your note.'); reviewView(); }).catch(function (e) { b.disabled = false; toast(e.message, 1); });
        };
      });
      qsa('.cdec').forEach(function (b) {
        b.onclick = function () {
          var approve = !!b.getAttribute('data-a');
          promptModal(approve ? 'Approve Cancellation' : 'Deny Cancellation', approve ? 'The file becomes Cancelled and is kept 7 years. Add a note for the record.' : 'Tell the agent why.', approve ? 'Approve' : 'Deny', function (txt) {
            return api('decideCancel', { id: b.getAttribute('data-id'), approve: approve, note: txt }).then(function (r) { if (r && r.relistedId) setTimeout(function () { toast('Cancelled. A new listing was created.'); }, 400); });
          });
        };
      });
    });
    });
    });
  }).catch(function (e) { if (my !== NAVSEQ) return; failView('review', e); });
}

/* ---------------- admin: batch review (backend 1.4.4+) ----------------
   The queue lists transactions with uploads waiting. Opening one shows every waiting item with a preview; the admin marks
   each approve or reject (draft only), then one Submit Review applies them all and sends ONE update email to the file's
   agent and TC. Nothing is final until Submit Review. */
S.reviewDraft = S.reviewDraft || {};
function cancelCards(cs, map) {
  return cs.length ? '<h2>Cancellation Requests</h2>' + cs.map(function (c) {
    var r = c.request || {};
    return '<div class="rb card" style="padding:18px"><div class="top"><div>' + reviewAddrHtml(reviewAddrSource(c, map), 'b') + '<p class="sub" style="margin:2px 0 0">' + h(c.typeLabel) + ' · ' + h(c.agentName) + ' · Requested ' + h(fmtTs(r.requestedAt)) + '</p>' + (r.reason ? '<div class="note">Reason: ' + h(r.reason) + '</div>' : '') +
      (r.relist === true ? '<div class="note"><b class="gt">Back on market: Yes</b> · Approving creates a new listing with the listing documents.</div>' : r.relist === false ? '<div class="note">Back on market: No</div>' : '') + '</div>' +
      '<div style="display:flex;gap:8px;flex-wrap:wrap"><a class="ub" href="#/t/' + h(c.txnId) + '">Open File</a><button class="btn sm cdec" data-id="' + h(c.txnId) + '" data-a="1">Approve</button><button class="btn red sm cdec" data-id="' + h(c.txnId) + '" data-a="">Deny</button></div></div></div>';
  }).join('') : '';
}
function wireCancelCards() {
  qsa('.cdec').forEach(function (b) {
    b.onclick = function () {
      var approve = !!b.getAttribute('data-a');
      promptModal(approve ? 'Approve Cancellation' : 'Deny Cancellation', approve ? 'The file becomes Cancelled and is kept 7 years. Add a note for the record.' : 'Tell the agent why.', approve ? 'Approve' : 'Deny', function (txt) {
        return api('decideCancel', { id: b.getAttribute('data-id'), approve: approve, note: txt }).then(function (r) { if (r && r.relistedId) setTimeout(function () { toast('Cancelled. A new listing was created.'); }, 400); });
      });
    };
  });
}
function batchQueue(d, map, closes) {
  var groups = sortCloseFirst(d.groups, closes);
  var inner = '<h1>Review</h1><p class="sub">Admin only. New uploads are grouped by transaction. Open one to review everything waiting on it, then submit once. The agent and TC get one email with all your decisions.</p>' +
    closeReviewCards(closes, map) +
    cancelCards(d.cancellations, map) +
    '<h2>Transactions Waiting (' + groups.length + ')</h2>' +
    (groups.length ? '<div class="gb" style="padding:4px 0">' + groups.map(function (g) {
      var dr = S.reviewDraft[g.txnId] || {}, drafted = Object.keys(dr).filter(function (k) { return dr[k] && dr[k].decision; }).length;
      return '<a class="row" href="#/review/' + h(g.txnId) + '" style="text-decoration:none;color:inherit;align-items:flex-start"><div class="n">' + reviewAddrHtml(reviewAddrSource(g, map), 'b') + '<small>' + h(g.typeLabel) + ' · ' + h(g.agentName) + (g.tcName ? ' · TC ' + h(g.tcName) : '') + '</small>' +
        '<div class="note">' + g.items.length + ' item' + (g.items.length === 1 ? '' : 's') + ' waiting · Latest upload ' + h(fmtTs(g.newest)) + (drafted ? ' · <b>' + drafted + ' decision' + (drafted === 1 ? '' : 's') + ' drafted</b>' : '') + '</div></div>' +
        '<div class="acts"><span class="btn sm">Review ' + g.items.length + '</span></div></a>';
    }).join('') + '</div>' : '<div class="card gb">Nothing is waiting for review.</div>');
  page('review', inner, wireCancelCards);
}
function batchReviewView(txnId) {
  loading('review');
  var my = NAVSEQ;
  api('reviewQueue').then(function (d) {
    if (my !== NAVSEQ) return;
    S.badges.review = d.items.length + d.cancellations.length;
    var g = (d.groups || []).filter(function (x) { return x.txnId === txnId; })[0];
    if (!g) { page('review', '<p><a href="#/review">← Review</a></p><div class="card gb">Nothing is waiting for review on this transaction.</div>'); return; }
    return loadReviewTxns([txnId]).then(function (map) {
    if (my !== NAVSEQ) return;
    var dr = S.reviewDraft[txnId] = S.reviewDraft[txnId] || {};
    var live = {}; g.items.forEach(function (it) { live[it.itemId] = 1; });
    Object.keys(dr).forEach(function (k) { if (!live[k]) delete dr[k]; });
    var inner = '<p style="margin:0 0 8px"><a href="#/review">← Review</a></p><div class="top"><div>' + reviewAddrHtml(reviewAddrSource(g, map), 'h1') + '<p class="sub" style="margin:0">' + h(g.typeLabel) + ' · ' + h(g.agentName) + (g.tcName ? ' · TC ' + h(g.tcName) : '') + ' · <a href="#/t/' + h(txnId) + '">Open File</a></p></div></div>' +
      '<p class="sub">Mark each item Approve or Reject. These are drafts until you press <b>Submit Review</b>. Items you leave unmarked stay waiting.</p>' +
      g.items.map(function (it) {
        var x = dr[it.itemId] || {};
        return '<div class="card gb bri" data-item="' + h(it.itemId) + '" style="margin-bottom:14px"><div class="top" style="align-items:flex-start;gap:14px;flex-wrap:wrap"><div style="flex:1;min-width:240px"><h3 style="margin:0">' + h(it.itemTitle) + '</h3><small>' + h(it.forms) + ' · Submitted ' + h(fmtTs(it.submittedAt)) + '</small>' +
          '<div class="docs">' + it.docs.map(function (doc, i) { return '<button class="dl pv' + (i === it.docs.length - 1 ? ' on' : '') + '" data-doc="' + h(doc.id) + '">' + h(doc.name) + (doc.pageRange ? ' (Pages ' + h(doc.pageRange) + ')' : '') + '</button>'; }).join('') + '</div>' +
          (it.notes || []).map(function (n) { return '<div class="note">' + (n.kind === 'rejection' ? '<span class="rt">Earlier rejection</span> ' : n.kind === 'resubmit' ? '<span class="gt">Resubmitted</span> ' : '') + h(n.by) + ': ' + h(n.text) + '</div>'; }).join('') + '</div>' +
          '<div style="min-width:240px;display:flex;flex-direction:column;gap:8px"><div class="seg" role="radiogroup" aria-label="Decision"><button type="button" class="dec' + (x.decision === 'approve' ? ' on' : '') + '" data-d="approve">Approve</button><button type="button" class="dec' + (x.decision === 'reject' ? ' on' : '') + '" data-d="reject">Reject</button><button type="button" class="dec' + (!x.decision ? ' on' : '') + '" data-d="">Undecided</button></div>' +
          '<textarea class="rn" placeholder="Note (Optional; required to reject)" style="min-height:60px;margin:0">' + h(x.note || '') + '</textarea></div></div>' +
          '<div class="pvw" style="margin-top:12px"><div class="loading"><span class="spin"></span>Loading preview…</div></div></div>';
      }).join('') +
      '<div class="card gb" style="position:sticky;bottom:10px;display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap"><span id="bsum" class="sub" style="margin:0"></span><button class="btn" id="bsub">Submit Review</button></div>';
    page('review', inner, function () {
      wireCancelCards();
      var urls = [];
      function sum() {
        var a = 0, r = 0; Object.keys(dr).forEach(function (k) { if (dr[k].decision === 'approve') a++; else if (dr[k].decision === 'reject') r++; });
        qs('#bsum').textContent = a + ' approve · ' + r + ' reject · ' + (g.items.length - a - r) + ' undecided';
      }
      function preview(card, docId) {
        var box = qs('.pvw', card); box.innerHTML = '<div class="loading"><span class="spin"></span>Loading preview…</div>';
        return getFileBytes(docId).then(function (f) {
          var url = URL.createObjectURL(new Blob([f.bytes], { type: f.mime })); urls.push(url);
          box.innerHTML = /^image/.test(f.mime) ? '<img src="' + url + '" alt="' + h(f.name) + '" style="max-width:100%;max-height:70vh;border-radius:10px">'
            : /^application\/pdf/.test(f.mime) ? '<div class="pdfv" style="max-height:70vh;overflow:auto;-webkit-overflow-scrolling:touch"></div><div class="actions"><a class="btn" href="' + url + '" download="' + h(f.name) + '">Download</a></div>'
            : '<p class="sub">This file type can’t be previewed. <a href="' + url + '" download="' + h(f.name) + '">Download</a></p>';
          if (qs('.pdfv', box)) renderPdfPages(qs('.pdfv', box), f.bytes, f.name);
        }).catch(function (e) { box.innerHTML = '<div class="err">' + h(e.message) + '</div>'; });
      }
      var cards = qsa('.bri');
      cards.reduce(function (p, card) { var b = qs('.pv.on', card); return p.then(function () { if (b && document.body.contains(card)) return preview(card, b.getAttribute('data-doc')); }); }, Promise.resolve());
      cards.forEach(function (card) {
        var id = card.getAttribute('data-item');
        qsa('.pv', card).forEach(function (b) { b.onclick = function () { qsa('.pv', card).forEach(function (o) { o.classList.remove('on'); }); b.classList.add('on'); preview(card, b.getAttribute('data-doc')); }; });
        qsa('.dec', card).forEach(function (b) { b.onclick = function () { qsa('.dec', card).forEach(function (o) { o.classList.remove('on'); }); b.classList.add('on'); dr[id] = dr[id] || {}; dr[id].decision = b.getAttribute('data-d'); sum(); }; });
        qs('.rn', card).oninput = function () { dr[id] = dr[id] || {}; dr[id].note = this.value; };
      });
      sum();
      qs('#bsub').onclick = function () {
        var list = [], bad = null;
        g.items.forEach(function (it) { var x = dr[it.itemId]; if (x && x.decision) { var note = String(x.note || '').trim(); if (x.decision === 'reject' && !note && !bad) bad = it; list.push({ itemId: it.itemId, decision: x.decision, note: note }); } });
        if (!list.length) { toast('Mark at least one item Approve or Reject.', 1); return; }
        if (bad) { toast('Add a note for the rejection of ' + bad.itemTitle + ' so they know what to fix.', 1); var c = qs('.bri[data-item="' + bad.itemId + '"]'); if (c) { c.scrollIntoView({ block: 'center' }); qs('.rn', c).focus(); } return; }
        var a = list.filter(function (x) { return x.decision === 'approve'; }).length;
        if (!confirm('Submit ' + a + ' approval(s) and ' + (list.length - a) + ' rejection(s)? The agent' + (g.tcName ? ' and TC' : '') + ' get one email with all decisions.')) return;
        var b = qs('#bsub'); b.disabled = true; b.innerHTML = '<span class="spin"></span>Submitting…';
        api('submitReview', { txnId: txnId, decisions: list }).then(function (r) {
          delete S.reviewDraft[txnId]; urls.forEach(function (u) { URL.revokeObjectURL(u); });
          toast('Review submitted: ' + r.approved + ' approved, ' + r.rejected + ' rejected.' + (r.emailedTo && r.emailedTo.length ? ' Update emailed.' : r.emailError ? ' The email could not be sent.' : ''), !!r.emailError);
          location.hash = '#/review';
        }).catch(function (e) { b.disabled = false; b.textContent = 'Submit Review'; toast(e.message, 1); });
      };
    });
    });
  }).catch(function (e) { if (my !== NAVSEQ) return; failView('review', e); });
}

/* ---------------- admin: users ---------------- */
/* Role picker (admin only; backend 1.3.0+). One role or a combination. Only the owner can grant Admin. */
function rolePicker(sel, canAdmin) {
  var opts = [['agent', 'Agent'], ['tc', 'Transaction Coordinator'], ['team_leader', 'Team Leader']];
  if (canAdmin) opts.push(['admin', 'Admin']);
  return '<div class="f w3"><label>Roles *</label><div class="rpick">' + opts.map(function (o) { return '<label class="' + (sel.indexOf(o[0]) >= 0 ? 'on' : '') + '"><input type="checkbox" name="rl" value="' + o[0] + '"' + (sel.indexOf(o[0]) >= 0 ? ' checked' : '') + '><span><b>' + o[1] + '</b></span></label>'; }).join('') + '</div></div>';
}
function wireRolePicker(m) {
  var boxes = qsa('input[name=rl]', m);
  var sync = function () { boxes.forEach(function (x) { x.disabled = false; x.closest('label').classList.toggle('on', x.checked); }); };
  boxes.forEach(function (x) { x.onchange = sync; }); sync();
}
function pickedRoles(m) { return qsa('input[name=rl]:checked', m).map(function (x) { return x.value; }); }
function usersView() {
  loading('users');
  api('listUsers').then(function (users) {
    var row = function (u, sec) {
      var rs = rolesOf(u), pills = rs.map(function (r) { return '<span class="pill ' + (r === sec || (sec === 'agent' && r === 'team_leader') ? 'p-ok' : 'p-pend') + '">' + (r === 'tc' ? 'TC' : r === 'admin' ? 'Admin' : r === 'team_leader' ? 'Team Leader' : 'Agent') + '</span>'; }).join(' ');
      return '<tr><td class="unm"><b class="un">' + h(uName(u)) + '</b></td><td class="uem" data-l="Email">' + (hasName(u) ? h(u.email || u.username) : '') + '</td><td data-l="Phone">' + h(u.phone || '') + '</td><td data-l="Role">' + pills + (u.owner ? ' <small>Owner</small>' : '') + '</td>' +
        '<td data-l="Status">' + (u.active ? (u.locked ? '<span class="pill p-rej">Locked</span>' : u.mustChange ? '<span class="pill p-miss">Password Not Set</span>' : '<span class="pill p-ok">Active</span>') : '<span class="pill p-miss">Disabled</span>') + '</td><td data-l="Last Sign-In"><small>' + h(fmtTs(u.lastLogin)) + '</small></td>' +
        '<td class="uact">' + (u.owner && !S.user.owner ? '' : '<button class="link eu" data-id="' + h(u.id) + '">Edit</button> <button class="link rp" data-id="' + h(u.id) + '" data-n="' + h(uName(u)) + '">Reset Password</button> ') + (u.owner || u.id === S.user.id ? '' : '<button class="link act" data-id="' + h(u.id) + '" data-a="' + (u.active ? '' : '1') + '">' + (u.active ? 'Disable' : 'Enable') + '</button>') + '</td></tr>';
    };
    var section = function (key, title, list, empty) {
      return '<section class="usec" aria-labelledby="us_' + key + '"><div class="ush"><h2 id="us_' + key + '">' + title + '</h2><span class="ucount">' + list.length + '</span></div>' +
        (list.length ? '<div class="gb tbl"><table class="utbl"><thead><tr><th>Name</th><th>Email</th><th>Phone</th><th>Role</th><th>Status</th><th>Last Sign-In</th><th></th></tr></thead><tbody>' + list.map(function (u) { return row(u, key); }).join('') + '</tbody></table></div>'
          : '<div class="card gb uempty">' + empty + '</div>') + '</section>';
    };
    var admins = users.filter(function (u) { return rolesOf(u).indexOf('admin') >= 0; }), agents = users.filter(function (u) { return rolesOf(u).indexOf('agent') >= 0 || rolesOf(u).indexOf('team_leader') >= 0; }), tcs = users.filter(function (u) { return rolesOf(u).indexOf('tc') >= 0; });
    var inner = '<div class="top"><div><h1>Users</h1></div><button class="btn" id="nu">' + (S.tcApi ? '+ Add User' : '+ Add Agent') + '</button></div>' +
      section('admin', 'Admins', admins, 'No admins.') + section('agent', 'Agents', agents, 'No agents yet.') +
      section('tc', 'Transaction Coordinators', tcs, S.tcApi ? 'No transaction coordinators yet. Use <b>+ Add user</b> and tick Transaction Coordinator.' : 'Transaction coordinators arrive with the next backend update.') +
      (S.v150 ? '<section class="usec" id="teamsSec"><div class="loading"><span class="spin"></span>Loading teams…</div></section>' : '');
    page('users', inner, function () {
      qs('#nu').onclick = function () {
        var m = modal('<h2>' + (S.tcApi ? 'Add User' : 'Add Agent') + '</h2><div id="ae"></div><div class="fgrid"><div class="f"><label>First name *</label><input type="text" id="af" maxlength="50" required></div><div class="f w2"><label>Last name *</label><input type="text" id="al" maxlength="50" required></div>' +
          '<div class="f w2"><label>Email (their login) *</label><input type="email" id="am" autocapitalize="none" required></div><div class="f"><label>Phone *</label><input type="tel" id="ap" inputmode="tel" placeholder="000-000-0000" required></div>' +
          '<div class="f"><label>DRE # *</label><input id="aDre" inputmode="numeric" maxlength="10" placeholder="01234567"></div>' +
          '<div class="f"><label>Split % <small>Agent share of gross</small></label><input id="aSp" inputmode="decimal" value="90" placeholder="90"></div><div class="f"><label>Annual cap ($)</label><input id="aCap" inputmode="decimal" placeholder="Optional"></div><div class="f w3"><label>Cap note</label><input id="aCapN" maxlength="240" placeholder="Optional"></div>' +
          '<p class="sub" style="grid-column:1/-1;margin:0">90 means 90% agent / 10% brokerage, the Enrique Esparza example. Leave cap blank when there is no annual cap.</p>' +
          (S.tcApi ? rolePicker(['agent'], !!S.user.owner) : '') + '</div><div class="actions"><button class="btn" id="ab">Create User</button></div>');
        if (S.tcApi) wireRolePicker(m);
        qs('#ap', m).oninput = function () { this.value = fmtPhone(this.value); };
        qs('#ab', m).onclick = function () {
          var em = qs('#am', m).value.trim().toLowerCase(), fn = qs('#af', m).value.trim(), ln = qs('#al', m).value.trim(), ne = nameErr(fn, ln);
          // First name, last name, email and phone are all required for every new user.
          if (!ne && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(em)) ne = 'Enter a valid email address.';
          if (!ne && phoneDigits(qs('#ap', m).value).length !== 10) ne = 'Enter a 10-digit phone number (000-000-0000).';
          var roles = S.tcApi ? pickedRoles(m) : null;
          if (!ne && roles && !roles.length) ne = 'Choose at least one role.';
          var dre = dreDigits(qs('#aDre', m).value);
          if (!ne && needsDre(roles) && dre.length !== 8) ne = 'Enter the 8-digit DRE #.';
          if (!ne && dre && dre.length !== 8) ne = 'Enter the 8-digit DRE #.';
          var spRaw = qs('#aSp', m).value.trim(), capRaw = qs('#aCap', m).value.trim();
          if (!ne && spRaw !== '' && !(Number(spRaw) >= 0 && Number(spRaw) <= 100)) ne = 'Split % is from 0 to 100.';
          if (!ne && capRaw !== '' && !(Number(String(capRaw).replace(/[$,\s]/g, '')) >= 0)) ne = 'Cap is a dollar amount, or leave it blank.';
          if (ne) { qs('#ae', m).innerHTML = '<div class="err">' + h(ne) + '</div>'; return; }
          var body = { firstName: fn, lastName: ln, name: fn + ' ' + ln /* older backends */, username: em, email: em, phone: qs('#ap', m).value.trim(), splitPct: spRaw, capAmount: capRaw, capNote: qs('#aCapN', m).value.trim() };
          if (roles) body.roles = roles; else body.role = 'agent';
          api('createUser', body).then(function (r) { return dre ? saveDre(r.user.id, dre).then(function () { return r; }, function (e) { toast('User added, but the DRE # was not saved: ' + e.message, 1); return r; }) : r; }).then(function (r) {
            qs('.box', m).innerHTML = '<h2>' + (S.tcApi ? h(roleLabel(r.user)) + ' added' : 'Agent Added') + '</h2><p>Tell <b>' + h(uName(r.user)) + '</b> to open ' + h(location.origin + location.pathname) + ', tap <b>First Time or Forgot Password?</b> and enter <b>' + h(r.user.username) + '</b>. A code is emailed to them to set their own password.' + (S.tcApi ? ' Their roles are already set and they can’t change them.' : '') + '</p>' +
              (r.tempPassword /* older backend (before v1.2) */ ? '<div class="ok">Temporary password (shown once): <b style="font-family:monospace;font-size:16px">' + h(r.tempPassword) + '</b></div>' : '') + '<div class="actions"><button class="btn" id="dn">Done</button></div>';
            qs('#dn', m).onclick = function () { m.close(); usersView(); };
          }).catch(function (e) { qs('#ae', m).innerHTML = '<div class="err">' + h(e.message) + '</div>'; });
        };
      };
      qsa('.rp').forEach(function (b) { b.onclick = function () { if (!confirm('Reset the password for ' + b.getAttribute('data-n') + '? Their current password stops working, they are signed out everywhere, and they get an email with a code to choose a new one.')) return; api('resetPassword', { userId: b.getAttribute('data-id') }).then(function (r) { modal(r.tempPassword /* older backend (before v1.2) */ ? '<h2>Temporary Password</h2><div class="ok">' + h(b.getAttribute('data-n')) + ': <b style="font-family:monospace;font-size:16px">' + h(r.tempPassword) + '</b></div><p class="sub">Shown once. They must change it at sign-in.</p>'
          : '<h2>Password Reset</h2><div class="ok">' + h(b.getAttribute('data-n')) + ' was signed out and emailed a code to set a new password.</div><p class="sub">The code expires in 30 minutes and works once. Nobody else ever sees their password.</p>'); usersView(); }).catch(function (e) { toast(e.message, 1); }); }; });
      qsa('.eu').forEach(function (b) { b.onclick = function () {
        var u = users.filter(function (x) { return x.id === b.getAttribute('data-id'); })[0]; if (!u) return; var nm = splitNm(u);
        var split0 = u.splitPct != null && u.splitPct !== '' ? String(u.splitPct) : '';
        var cap0 = u.capAmount != null && u.capAmount !== '' ? String(u.capAmount) : '';
        var canRoles = S.tcApi && !u.owner && u.id !== S.user.id && (rolesOf(u).indexOf('admin') < 0 || S.user.owner);
        var m = modal('<h2>Edit User</h2><p class="sub">' + h(u.email || u.username) + '</p><div id="ee"></div><div class="fgrid"><div class="f"><label>First name *</label><input type="text" id="ef" maxlength="50" required></div><div class="f w2"><label>Last name *</label><input type="text" id="el" maxlength="50" required></div>' +
          '<div class="f"><label>Phone *</label><input type="tel" id="ep" inputmode="tel" placeholder="000-000-0000" required></div>' +
          '<div class="f"><label>DRE #</label><input id="eDre" inputmode="numeric" maxlength="10" placeholder="01234567"></div>' +
          '<div class="f"><label>Split %</label><input id="eSp" inputmode="decimal" placeholder="E.g. 90"></div><div class="f"><label>Annual cap ($)</label><input id="eCap" inputmode="decimal" placeholder="Optional"></div><div class="f w3"><label>Cap note</label><input id="eCapN" maxlength="240"></div>' +
          '<p class="sub" style="grid-column:1/-1;margin:0">Leave split blank to keep what is already saved. 90 / 10 is the Enrique Esparza example.</p>' +
          (canRoles ? rolePicker(rolesOf(u), !!S.user.owner) : '') + '</div><div class="actions"><button class="btn" id="eb">Save</button></div>');
        qs('#ef', m).value = nm.f; qs('#el', m).value = nm.l; qs('#ep', m).value = u.phone || '';
        if (split0) qs('#eSp', m).value = split0;
        if (cap0) qs('#eCap', m).value = cap0;
        var dre0 = null;   // null = this backend has no DRE yet (field stays optional)
        api('getUserDres', {}).then(function (r) { dre0 = (r && r.dres && r.dres[u.id]) || ''; if (!qs('#eDre', m).value) qs('#eDre', m).value = dre0; }).catch(function () {});
        if (canRoles) wireRolePicker(m);
        qs('#eb', m).onclick = function () {
          var fn = qs('#ef', m).value.trim(), ln = qs('#el', m).value.trim(), ne = nameErr(fn, ln), roles = canRoles ? pickedRoles(m) : null;
          if (!ne && phoneDigits(qs('#ep', m).value).length !== 10) ne = 'Enter a 10-digit phone number (000-000-0000).';
          if (!ne && roles && !roles.length) ne = 'Choose at least one role.';
          var spRaw = qs('#eSp', m).value.trim(), capRaw = qs('#eCap', m).value.trim();
          if (!ne && spRaw !== '' && !(Number(spRaw) >= 0 && Number(spRaw) <= 100)) ne = 'Split % is from 0 to 100.';
          if (!ne && capRaw !== '' && !(Number(String(capRaw).replace(/[$,\s]/g, '')) >= 0)) ne = 'Cap is a dollar amount, or leave it blank.';
          var dre = dreDigits(qs('#eDre', m).value);
          if (!ne && dre && dre.length !== 8) ne = 'Enter the 8-digit DRE #.';
          if (!ne && dre0 !== null && !dre && needsDre(roles || rolesOf(u))) ne = 'Enter the DRE #.';
          if (ne) { qs('#ee', m).innerHTML = '<div class="err">' + h(ne) + '</div>'; return; }
          var body = { userId: u.id, firstName: fn, lastName: ln, phone: qs('#ep', m).value.trim() };
          if (roles && roles.slice().sort().join() !== rolesOf(u).slice().sort().join()) body.roles = roles;
          api('updateUser', body).then(function (r) {
            return dre0 !== null && dre !== dre0 ? saveDre(u.id, dre).then(function () { return r; }) : r;
          }).then(function (r) {
            if (spRaw === '' || (spRaw === split0 && capRaw === cap0 && qs('#eCapN', m).value.trim() === '')) return r;
            return api('setAgentSplit', { userId: u.id, splitPct: spRaw, capAmount: capRaw, capNote: qs('#eCapN', m).value.trim() }).then(function () { return r; }, function (e) {
              if (/unknown action/i.test(e.message || '')) return r;
              throw e;
            });
          }).then(function (r) {
            if (u.id === S.user.id && r && r.user) { S.user.firstName = r.user.firstName; S.user.lastName = r.user.lastName; S.user.name = r.user.name; }
            m.close(); toast('Saved.'); usersView();
          }).catch(function (e) { qs('#ee', m).innerHTML = '<div class="err">' + h(/unknown action/i.test(e.message) ? 'Editing names needs the Transaction Center backend 1.2.1 or later.' : e.message) + '</div>'; });
        };
      }; });
      if (S.v150) teamsSection(users);
      qsa('.act').forEach(function (b) { b.onclick = function () { api('setUserActive', { userId: b.getAttribute('data-id'), active: !!b.getAttribute('data-a') }).then(usersView).catch(function (e) { toast(e.message, 1); }); }; });
    });
  }).catch(function (e) { failView('users', e); });
}

/* ---------------- admin: archive ---------------- */
function archiveView() {
  loading('archive');
  api('purgeQueue').then(function (d) {
    var inner = '<h1>Archive</h1><p class="sub">Every file is kept for 7 years after the transaction closes, expires or cancels. This app never deletes anything. Documents an admin removes from a checklist stay in the Drive archive, marked as removed and waiting for Enrique’s purge approval. Only Enrique decides on permanent deletion, after the keep-until date.</p>' +
      '<div class="gb tbl"><table><thead><tr><th>Document</th><th>Transaction</th><th>Removed</th><th>Reason</th><th>Keep Until</th><th></th></tr></thead><tbody>' +
      (d.docs.length ? d.docs.map(function (x) { return '<tr><td>' + h(x.name) + '</td><td><a href="#/t/' + h(x.txnId) + '">' + h(x.txnTitle || x.txnId) + '</a></td><td><small>' + h(fmtTs(x.removedAt)) + '<br>' + h(x.removedBy) + '</small></td><td>' + h(x.reason) + '</td><td>' + h(fmtDate(x.retentionUntil) || 'Open File') + '</td><td><button class="link rst" data-doc="' + h(x.id) + '">Restore</button></td></tr>'; }).join('') : '<tr><td colspan="6">No removed documents.</td></tr>') + '</tbody></table></div>';
    page('archive', inner, function () { qsa('.rst').forEach(function (b) { b.onclick = function () { api('restoreDocument', { docId: b.getAttribute('data-doc') }).then(function () { toast('Restored.'); archiveView(); }).catch(function (e) { toast(e.message, 1); }); }; }); });
  }).catch(function (e) { failView('archive', e); });
}

/* ---------------- CRM (backend 1.4.0+, detected from ping 'crm') ----------------
   Agents see their own clients; admins see everyone with an agent filter; TC view has no CRM (the server enforces all of it).
   Phone and email are plain text only: no texting or emailing from here. */
// CRM: admin, the agent role, and (backend 1.4.2+, feature crm_tc) an agent+TC user in TC View. Always their own clients.
function canCrm() { return !!S.crmApi && !!S.user && (isAdmin() || activeRole() === 'agent' || (S.crmTc && activeRole() === 'tc' && myRoles().indexOf('agent') >= 0)); }
// A linked transaction is the agent's own file: from TC View, open it in My Files (the TC role only sees assigned files).
document.addEventListener('click', function (e) {
  var a = e.target && e.target.closest ? e.target.closest('a[data-ownfile]') : null;
  if (a && activeRole() === 'tc' && myRoles().indexOf('agent') >= 0) { S.asRole = 'agent'; sessionStorage.setItem('tc_role', 'agent'); S.scope = 'personal'; S.filter = ''; S.dash = null; S.txn = null; }
});
// Every CRM (admins too) opens on the user's own clients; only admins can switch to another agent or All agents.
function crmAg() { if (CRM_UI.agentId === null) CRM_UI.agentId = S.user ? S.user.id : ''; return CRM_UI.agentId; }
var CRM_UI = { q: '', status: '', type: '', tag: '', group: '', campaign: '', source: '', hot: '', agentId: null, remTab: 'overdue', remPick: '', shown: 100, filOpen: false, open: {}, sel: {} };
function crmFilCount() { return ['q', 'status', 'type', 'tag', 'group', 'campaign', 'source', 'hot'].filter(function (k) { return String(CRM_UI[k] || '').trim(); }).length; }
function crmHotMark(c) { return c && c.hot ? '<span class="crm-hot" title="' + h(c.hotTip || 'Hot Buyer') + '" aria-label="' + h(c.hotTip || 'Hot Buyer') + '">🔥</span>' : ''; }
function crmDotPhone(v) {
  var d = String(v || '').replace(/\D/g, '');
  if (d.length === 11 && d.charAt(0) === '1') d = d.slice(1);
  if (d.length === 10) return d.slice(0, 3) + '.' + d.slice(3, 6) + '.' + d.slice(6);
  return String(v || '').trim();
}
function crmListContact(c) {
  var phone = c.phone ? crmDotPhone(c.phone) : '';
  var email = String(c.email || '').trim();
  var bad = email && (emailIsBounced(c) || !emailLooksValid(email));
  var why = bad ? (emailLooksValid(email) ? 'This email bounced' : 'This email address is not valid') : '';
  var bits = [];
  if (phone) bits.push('<span class="crline">' + h(phone) + '</span>');
  if (email) bits.push('<span class="cremail"><span class="crline' + (bad ? ' crm-email-bad' : '') + '"' + (bad ? ' title="' + why + '"' : '') + '>' + h(email) + '</span></span>');
  return bits.length ? bits.join('<span class="crm-contact-sep">|</span>') : '—';
}
function crmLangLabel(v) { return v === 'es' ? 'Spanish' : 'English'; }
function dayPT(d) { return new Date(d).toLocaleDateString('en-CA', { timeZone: 'America/Los_Angeles' }); }
function remBucket(r) { var now = Date.now(), t = new Date(r.dueAt).getTime(); if (t < now) return 'overdue'; return dayPT(t) === dayPT(now) ? 'due' : 'upcoming'; }
function cName(c) { return [c.firstName, c.lastName].filter(Boolean).join(' ') || '(no name)'; }
/* 1.4.3 (feature crm_lender): each agent's own Lender Roster. Shown only when the backend has it AND migrateV143 ran. */
function lendOn(d) { return !!S.crmLender && !!d && d.lendersReady === true && Array.isArray(d.lenders); }
function lenderLabel(name, company) { return h(name || '') + (company && company !== name ? ' <small class="lco">' + h(company) + '</small>' : ''); }
function crmStatusPill(s) { var c = { 'New Lead': 'p-pend', 'Active': 'p-ok', 'Under Contract': 'p-ok', 'Closed': 'p-dark', 'Past Client': 'p-dark', 'Inactive': 'p-miss' }[s] || 'p-miss'; return '<span class="pill ' + c + '">' + h(s) + '</span>'; }
function crmDownload(name, text, mime) {
  var url = URL.createObjectURL(new Blob([text], { type: mime }));
  var a = document.createElement('a'); a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(function () { URL.revokeObjectURL(url); }, 4000);
}
function icsStamp(d) { return new Date(d).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, ''); }
function icsEsc(s) { return String(s || '').replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n'); }
function remText(r, c) { return 'Follow up: ' + cName(c); }
/* Calendar text never includes a client phone number or a "Phone:" line. */
function remCalText(s, c) {
  var phones = [];
  if (c) ['phone', 'spousePhone'].forEach(function (k) {
    var d = String(c[k] || '').replace(/\D/g, '');
    if (d.length === 11 && d.charAt(0) === '1') d = d.slice(1);
    if (d.length === 10) phones.push(d);
  });
  var out = String(s || '').split('\n').filter(function (line) { return !/^\s*phone\s*:/i.test(line); }).join('\n');
  out = out.replace(/(?:\+?1[\s.\-]?)?\(?\d{3}\)?[\s.\-]\d{3}[\s.\-]\d{4}/g, '');
  phones.forEach(function (d) { out = out.split(d.slice(0, 3) + '-' + d.slice(3, 6) + '-' + d.slice(6)).join('').split(d).join(''); });
  return out.replace(/[ \t]{2,}/g, ' ').replace(/\n{3,}/g, '\n\n').trim();
}
function remDetails(r, c) { return [remCalText(r.note, c), 'Open in CRM: ' + location.origin + location.pathname + '#/crm/c/' + c.id].filter(Boolean).join('\n'); }
function gcalUrl(r, c) {
  var s = new Date(r.dueAt), e = new Date(s.getTime() + 30 * 60000);
  return 'https://calendar.google.com/calendar/render?action=TEMPLATE&text=' + encodeURIComponent(remText(r, c)) + '&dates=' + icsStamp(s) + '/' + icsStamp(e) + '&details=' + encodeURIComponent(remDetails(r, c));
}
function downloadIcs(r, c) {
  var s = new Date(r.dueAt), e = new Date(s.getTime() + 30 * 60000);
  var L = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//ENESMA REALTY//Transaction Center CRM//EN', 'METHOD:PUBLISH', 'BEGIN:VEVENT', 'UID:' + r.id + '@app.enesmarealty.com', 'DTSTAMP:' + icsStamp(new Date()), 'DTSTART:' + icsStamp(s), 'DTEND:' + icsStamp(e),
    'SUMMARY:' + icsEsc(remText(r, c)), 'DESCRIPTION:' + icsEsc(remDetails(r, c)), 'BEGIN:VALARM', 'ACTION:DISPLAY', 'DESCRIPTION:' + icsEsc(remText(r, c)), 'TRIGGER:-PT10M', 'END:VALARM', 'END:VEVENT', 'END:VCALENDAR'];
  crmDownload('follow-up-' + cName(c).replace(/[^A-Za-z0-9]+/g, '-') + '.ics', L.join('\r\n') + '\r\n', 'text/calendar');
}
function remRow(r, c, withClient) {
  var b = remBucket(r);
  return '<div class="row crem" data-rid="' + h(r.id) + '"><div class="n">' + (withClient ? '<b><a href="#/crm/c/' + h(c.id) + '">' + h(cName(c)) + '</a></b>' : '') +
    '<small class="' + (b === 'overdue' && !r.done ? 'rt' : '') + '">' + (r.done ? 'Done · ' : b === 'overdue' ? 'Overdue · ' : '') + h(fmtTs(r.dueAt)) + '</small>' + (r.note ? '<div class="note">' + h(r.note) + '</div>' : '') + '</div>' +
    /* Three actions only. Calendar sync (when connected) runs in the background, no button. */
    '<div class="acts">' + (r.done ? '<button class="ub" data-act="undone">Reopen</button>' : '<button class="btn sm" data-act="done">Mark Done</button>') +
    '<button class="ub" data-act="notes">Notes</button><button class="ub" data-act="next">New Follow Up</button>' +
    (withClient ? '' : '<button type="button" class="msg-del" data-act="del" title="Delete" aria-label="Delete follow-up"><svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true"><path fill="currentColor" d="M9 3h6l1 2h4v2H4V5h4l1-2zm-3 6h12l-1 12H7L6 9zm4 2v8h2v-8h-2zm4 0v8h2v-8h-2z"/></svg></button>') + '</div></div>';
}
/* Notes: the client's page, scrolled to the notes box with the cursor in it. */
function remNotes(c) {
  if (!c || !c.id) return;
  var focus = function () { var t = qs('#nt'); if (t) { t.scrollIntoView({ block: 'center' }); t.focus(); } };
  if (location.hash === '#/crm/c/' + c.id && qs('#nt')) return focus();
  S.crmFocus = 'notes'; location.hash = '#/crm/c/' + c.id;
}
/* Google Calendar (Agent Hub → Connections) writes follow-ups onto the primary calendar of the connected account.
   The private feed is a separate subscription and refreshes on that calendar app's own schedule. */
function calOn(d) { d = d || S.crm; return !!(d && d.googleCalendar && d.googleCalendar.connected); }
function calHint(d) {
  d = d || S.crm;
  var g = d && d.googleCalendar;
  if (g && g.connected) return '<small class="calh">Adds to your calendar automatically' + (g.email ? ' (' + h(g.email) + ')' : '') + '.</small>';
  if (d && d.feed && d.feed.active) return '<small class="calh">Your calendar feed is on. Subscribed calendars refresh on their own. Connect Google Calendar in Agent Hub to add follow-ups to that account.</small>';
  return '<small class="calh"><a class="cn-lock" href="https://agent.enesmarealty.com/?open=connections" target="_blank" rel="noopener">' + CN_LOCK_SVG + 'Calendar is off. Managed in Agent Hub, then Connections</a></small>';
}
var CN_LOCK_SVG = '<svg class="cn-lock-ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 11h12v9H6z M8 11V8a4 4 0 0 1 8 0v3" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>';
function remAdded(d) { toast(calOn(d) ? 'Follow-up added. It will appear on your calendar.' : 'Follow-up added.'); }
/* New Follow Up: on the client's page use its form; elsewhere a small pop-up for that client. */
function remNext(c, after) {
  if (!c || !c.id) return;
  if (location.hash === '#/crm/c/' + c.id && qs('#rd')) { var d0 = qs('#rd'); d0.scrollIntoView({ block: 'center' }); d0.focus(); return; }
  var m = modal('<h2>New Follow Up</h2><p class="sub">' + h(cName(c)) + '</p><div id="nfe"></div><form id="nff" novalidate><div class="f"><label for="nfd">Date &amp; time</label><input type="datetime-local" id="nfd" required></div><div class="f"><label for="nfn">Note</label><input type="text" id="nfn" maxlength="300" placeholder="Call about…"></div>' + calHint() + '<div class="actions"><button class="btn" id="nfb">Add Follow-Up</button></div></form>');
  qs('#nfd', m).focus();
  qs('#nff', m).onsubmit = function (e) {
    e.preventDefault(); var v = qs('#nfd', m).value, err = qs('#nfe', m);
    if (!v || isNaN(new Date(v))) { err.innerHTML = '<div class="err">Choose a date and time.</div>'; return; }
    qs('#nfb', m).disabled = true;
    api('crmAddReminder', { clientId: c.id, dueAt: new Date(v).toISOString(), note: qs('#nfn', m).value }).then(function () { m.close(); remAdded(); S.crm = null; after(); })
      .catch(function (x) { qs('#nfb', m).disabled = false; err.innerHTML = '<div class="err">' + h(x.message) + '</div>'; });
  };
}
function wireRems(root, rems, clientsById, after) {
  qsa('.crem', root).forEach(function (el) {
    var r = rems.filter(function (x) { return x.id === el.getAttribute('data-rid'); })[0]; if (!r) return;
    var c = clientsById[r.clientId] || {};
    qsa('[data-act]', el).forEach(function (b) {
      b.onclick = function () {
        var a = b.getAttribute('data-act');
        if (a === 'notes') return remNotes(c);
        if (a === 'next') return remNext(c, after);
        b.disabled = true;
        var p = a === 'del' ? (confirm('Delete this follow-up?') ? api('crmDeleteReminder', { id: r.id }) : Promise.reject(null)) : api('crmSetReminderDone', { id: r.id, done: a === 'done' });
        p.then(function () { toast(a === 'done' ? 'Marked done.' : a === 'del' ? 'Deleted.' : 'Reopened.'); after(); }).catch(function (e) { b.disabled = false; if (e) toast(e.message, 1); });
      };
    });
  });
}

function emailLooksValid(addr) { return /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(String(addr || '').trim()); }
function emailIsBounced(c, addr) {
  if (!c || !c.emailBad) return false;
  var cur = String(addr == null ? c.email : addr || '').trim().toLowerCase();
  if (!cur) return false;
  if (!c.emailBadAddress) return true;
  return String(c.emailBadAddress).trim().toLowerCase() === cur;
}
/* The mark sits in the same run of text as the address. Invalid format or a recorded bounce. */
function emailMarked(addr, bounced) {
  var s = String(addr || '').trim();
  if (!s) return '';
  var bad = !emailLooksValid(s) || !!bounced;
  var why = bad && emailLooksValid(s) ? 'This email bounced' : 'This email address is not valid';
  return '<span class="emade">' + h(s) + (bad ? '<span class="ebad" title="' + why + '" aria-label="Bad email address">!</span>' : '') + '</span>';
}
function stampBadEmails(clients) {
  var map = window.TCMsg && TCMsg.badEmails;
  if (!map || !clients) return false;
  var changed = false;
  clients.forEach(function (c) {
    var hit = map[c.id] && String(map[c.id]).trim().toLowerCase() === String(c.email || '').trim().toLowerCase();
    if (hit && !c.emailBad) { c.emailBad = true; c.emailBadAddress = c.email; changed = true; }
  });
  return changed;
}
function crmBootKey() { return 'crm:' + crmScope() + ':' + (isAdmin() ? crmAg() : ''); }
function crmWsBar() {
  if (!isAdmin() || !S.crmWsApi) return '';
  var side = crmSide(), bucket = crmScope();
  var top = '<div class="seg crmws" role="group" aria-label="CRM">' +
    [['personal', 'Personal'], ['brokerage', 'Brokerage']].map(function (x) { return '<button type="button" data-crmside="' + x[0] + '" class="' + (side === x[0] ? 'on' : '') + '" aria-pressed="' + (side === x[0]) + '">' + x[1] + '</button>'; }).join('') + '</div>';
  if (side !== 'brokerage') return top;
  return top + '<div class="seg crmbk" role="group" aria-label="Brokerage">' +
    [['office', 'Office Roster'], ['recruiting', 'Recruiting']].map(function (x) { return '<button type="button" data-crmbk="' + x[0] + '" class="' + (bucket === x[0] ? 'on' : '') + '" aria-pressed="' + (bucket === x[0]) + '">' + x[1] + '</button>'; }).join('') + '</div>';
}
function wireCrmWs(after) {
  var go = after || crmHome;
  qsa('[data-crmside]').forEach(function (b) { b.onclick = function () { setCrmSide(b.getAttribute('data-crmside')); go(); }; });
  qsa('[data-crmbk]').forEach(function (b) { b.onclick = function () { setCrmSide('brokerage', b.getAttribute('data-crmbk')); go(); }; });
}
function crmHome() {
  var ck = crmBootKey();
  swr({ active: 'crm', get: function () { return LC.get(ck); }, put: function (d, g) { LC.set(ck, d, g); },
    fetch: function () { return api('crmBoot', isAdmin() ? { agentId: crmAg() } : {}); }, draw: function (d, stale) {
    if (!stale) S.crm = d;   // only fresh data feeds client pages and pickers
    var byId = {}; d.clients.forEach(function (c) { byId[c.id] = c; c._s = [cName(c), c.phone, String(c.phone || '').replace(/\D/g, ''), c.email, c.address, c.source, (c.tags || []).join(' '), (c.campaignNames || []).join(' '), c.language || '', c.ownerName || '', c.lenderName || '', c.lenderCompany || '', c.spouseFirstName || '', c.spouseLastName || '', c.spousePhone || '', String(c.spousePhone || '').replace(/\D/g, ''), c.spouseEmail || ''].join(' ').toLowerCase(); });
    var LO = lendOn(d);
    var gName = {}; d.groups.forEach(function (g) { gName[g.id] = g.name; });
    var tags = {}; d.clients.forEach(function (c) { (c.tags || []).forEach(function (t) { tags[t.toLowerCase()] = tags[t.toLowerCase()] || t; }); });
    var tagList = Object.keys(tags).sort().map(function (k) { return tags[k]; });
    var buckets = { overdue: [], due: [], upcoming: [] };
    d.reminders.filter(function (r) { return byId[r.clientId]; }).sort(function (a, b) { return a.dueAt < b.dueAt ? -1 : 1; }).forEach(function (r) { buckets[remBucket(r)].push(r); });
    // The tab the agent picked sticks while they stay on the page; otherwise show the most urgent non-empty list.
    CRM_UI.remTab = CRM_UI.remPick || (buckets.overdue.length ? 'overdue' : buckets.due.length ? 'due' : 'upcoming');
    var opt = function (v, l, cur) { return '<option value="' + h(v) + '"' + (v === cur ? ' selected' : '') + '>' + h(l) + '</option>'; };
    var inner = '<div class="top"><div><h1 class="crmh">CRM</h1>' + crmWsBar() + '</div>' +
      '<div class="cbar"><div class="cact cact1"><button class="btn" id="cAdd">+ Add Client</button><a class="btn" href="#/crm/listing-alerts">Listing Alerts</a><a class="btn" href="#/crm/messages/campaigns">Messages</a><a class="btn" href="#/crm/campaigns">Campaigns</a><a class="btn" href="#/crm/messages/templates">Templates</a></div>' +
      '<div class="cact cact2"><button class="ub" id="cGrp">Groups</button>' + (LO ? '<a class="ub" id="cLen" href="#/crm/lenders">Lenders</a>' : '') + (crmScope() === 'office' ? '<button class="ub" id="cRoster">Import ENESMA Agents</button>' : '') + '<button class="ub" id="cImp">Import</button><button class="ub" id="cExp">Export</button></div></div></div>' +
      (d.admin && crmScope() === 'personal' ? '<div class="cagent f"><label for="cAg">Agent</label><select id="cAg">' + opt(d.me, 'My clients', CRM_UI.agentId) + opt('', 'All agents', CRM_UI.agentId) + (d.agents || []).filter(function (a) { return a.id !== d.me; }).map(function (a) { return opt(a.id, a.name, CRM_UI.agentId); }).join('') + '</select></div>' : '') +
      '<div class="card gb crems"><div class="ush"><h2>Follow-Ups</h2></div><div class="seg" role="group" aria-label="Follow-Ups">' +
      [['overdue', 'Overdue'], ['due', 'Due Today'], ['upcoming', 'Upcoming']].map(function (x) { return '<button type="button" data-rt="' + x[0] + '" class="' + (CRM_UI.remTab === x[0] ? 'on' : '') + '" aria-pressed="' + (CRM_UI.remTab === x[0]) + '">' + x[1] + ' <span class="ucount' + (x[0] === 'overdue' && buckets.overdue.length ? ' red' : '') + '">' + buckets[x[0]].length + '</span></button>'; }).join('') + '</div>' +
      '<div id="remList">' + (buckets[CRM_UI.remTab].length ? buckets[CRM_UI.remTab].slice(0, 50).map(function (r) { return remRow(r, byId[r.clientId], true); }).join('') : '<div class="uempty">' + { overdue: 'Nothing overdue.', due: 'Nothing due today.', upcoming: 'No upcoming follow-ups. Add one from a client’s page.' }[CRM_UI.remTab] + '</div>') + '</div></div>' +
      '<details class="cfd" id="cFd"' + (CRM_UI.filOpen ? ' open' : '') + '><summary><span>Filter</span><span class="ucount cfn" id="cFn"' + (crmFilCount() ? '' : ' hidden') + '>' + crmFilCount() + '</span></summary>' +
      '<div class="cfil"><div class="f cq"><label for="cQ">Search</label><input type="search" id="cQ" placeholder="Name, phone, tag, spouse…" value="' + h(CRM_UI.q) + '" autocomplete="off"></div>' +
      '<div class="f"><label for="cSt">Status</label><select id="cSt">' + opt('', 'All', CRM_UI.status) + d.statuses.map(function (s) { return opt(s, s, CRM_UI.status); }).join('') + '</select></div>' +
      '<div class="f"><label for="cTy">Type</label><select id="cTy">' + opt('', 'All', CRM_UI.type) + Object.keys(d.types).map(function (k) { return opt(k, d.types[k], CRM_UI.type); }).join('') + '</select></div>' +
      '<div class="f"><label for="cTg">Tag</label><select id="cTg">' + opt('', 'All', CRM_UI.tag) + tagList.map(function (t) { return opt(t.toLowerCase(), t, CRM_UI.tag); }).join('') + '</select></div>' +
      '<div class="f"><label for="cGr">Group</label><select id="cGr">' + opt('', 'All', CRM_UI.group) + d.groups.filter(function (g) { var who = d.admin ? CRM_UI.agentId : d.me || (S.user && S.user.id); return !who || !g.ownerId || g.ownerId === who; }).map(function (g) { return opt(g.id, g.name + (d.admin && !CRM_UI.agentId ? ' · ' + (g.ownerName || '') : '') + ' (' + g.count + ')', CRM_UI.group); }).join('') + '</select></div>' +
      '<div class="f ccamp"><label for="cCamp">Campaign</label><select id="cCamp">' + opt('', 'All', CRM_UI.campaign) + (d.emailCampaigns || []).filter(function (c) { var who = d.admin ? CRM_UI.agentId : (d.me || (S.user && S.user.id)); return !who || c.ownerId === who; }).map(function (c) { return opt(c.id, c.name, CRM_UI.campaign); }).join('') + '</select></div>' +
      '<div class="f"><label for="cSo">Source</label><select id="cSo">' + opt('', 'All', CRM_UI.source) + (d.sources || []).map(function (s) { return opt(s, s, CRM_UI.source); }).join('') + '</select></div>' +
      '<div class="f"><label for="cHot">Hot Buyers</label><select id="cHot">' + opt('', 'All', CRM_UI.hot) + opt('hot', 'Hot Buyers', CRM_UI.hot) + '</select></div></div>' +
      '<div class="cfa"><button type="button" class="link" id="cFc"' + (crmFilCount() ? '' : ' hidden') + '>Clear filters</button></div></details>' +
      '<div class="card gb clist' + (LO ? ' wl' : '') + (d.admin ? ' wa' : '') + '"><div id="cRows"></div></div>' +
      '<div class="cbulk" id="cBulk" hidden><span id="cBulkN"></span><button type="button" class="btn" id="cEmAll">Email All</button><button type="button" class="btn" id="cTxAll">Text All</button><button type="button" class="ub" id="cCampAdd">Add to campaign</button><button type="button" class="link" id="cBulkX">Clear</button></div>';
    page('crm', inner, function () {
      /* Bulk: checked clients (own only) → Email All / Text All (sticky on phones). */
      var bulkOk = !!(window.TCMsg && TCMsg.bulk) && S.msgApi !== false;
      var byIdAll = {}; d.clients.forEach(function (c) { byIdAll[c.id] = c; });
      Object.keys(CRM_UI.sel).forEach(function (id) { if (!byIdAll[id] || byIdAll[id].ownerId !== d.me) delete CRM_UI.sel[id]; });
      var bar = function () {
        var ids = Object.keys(CRM_UI.sel), el = qs('#cBulk');
        if (!el) return;
        el.hidden = !ids.length;
        if (!ids.length) return;
        qs('#cBulkN').textContent = ids.length + ' selected';
      };
      var draw = function () {
        var q = CRM_UI.q.toLowerCase().trim(), qd = q.replace(/\D/g, '');
        var list = d.clients.filter(function (c) {
          if (CRM_UI.status && c.status !== CRM_UI.status) return false;
          if (CRM_UI.type && c.type !== CRM_UI.type) return false;
          if (CRM_UI.tag && !(c.tags || []).some(function (t) { return t.toLowerCase() === CRM_UI.tag; })) return false;
          if (CRM_UI.group && (c.groups || []).indexOf(CRM_UI.group) < 0) return false;
          if (CRM_UI.campaign && (c.campaignIds || []).indexOf(CRM_UI.campaign) < 0) return false;
          if (CRM_UI.source && String(c.source || '') !== CRM_UI.source) return false;
          if (CRM_UI.hot === 'hot' && !c.hot) return false;
          return !q || q.split(/\s+/).every(function (w) { return c._s.indexOf(w) >= 0; }) || (qd.length >= 3 && c._s.indexOf(qd) >= 0);
        }).sort(function (a, b) { if (!!b.hot !== !!a.hot) return a.hot ? -1 : 1; return cName(a).localeCompare(cName(b)); });
        var shown = list.slice(0, CRM_UI.shown);
        var showAg = !!d.admin && CRM_UI.agentId !== d.me;   // Agent line only when an admin views all agents or another agent
        var kvr = function (l, v) { return v ? '<div><span>' + h(l) + '</span><b>' + v + '</b></div>' : ''; };
        var pickable = list.filter(function (c) { return c.ownerId === d.me; });
        var allOn = bulkOk && pickable.length && pickable.every(function (c) { return CRM_UI.sel[c.id]; });
        qs('#cRows').innerHTML = (list.length && bulkOk && pickable.length ? '<div class="cselall"><label><input type="checkbox" id="cAll"' + (allOn ? ' checked' : '') + '> Select all' + (list.length < d.clients.length ? ' (' + pickable.length + ' shown by the filter)' : '') + '</label></div>' : '') +
          (list.length ? '<div class="crhead" aria-hidden="true"><span></span><span>Client</span><span>Status</span><span>Source</span><span></span></div><ul class="crl' + (bulkOk ? ' wpick' : '') + '">' + shown.map(function (c) {
            var open = !!CRM_UI.open[c.id], late = c.nextDue && new Date(c.nextDue).getTime() < Date.now();
            var canPick = bulkOk && c.ownerId === d.me;
            return '<li class="crow' + (open ? ' open' : '') + (CRM_UI.sel[c.id] ? ' picked' : '') + '" data-cid="' + h(c.id) + '">' + (canPick ? '<label class="cpick"><input type="checkbox" data-pick="' + h(c.id) + '"' + (CRM_UI.sel[c.id] ? ' checked' : '') + ' aria-label="Select ' + h(cName(c)) + '"></label>' : '<span class="cpick"></span>') + '<button type="button" class="crh" aria-expanded="' + open + '" aria-controls="cb_' + h(c.id) + '">' +
              '<span class="crn"><b>' + h(cName(c)) + crmHotMark(c) + '</b><small class="crcontact">' + crmListContact(c) + '</small></span>' +
              '<span class="crst">' + crmStatusPill(c.status) + '</span>' +
              '<span class="crsrc">' + (c.source ? '<span class="ctag">' + h(c.source) + '</span>' : '<span class="crmuted">—</span>') + '</span>' +
              '<span class="crc" aria-hidden="true"></span></button>' +
              '<div class="crb" id="cb_' + h(c.id) + '"' + (open ? '' : ' hidden') + '><div class="kv">' +
              kvr('Status', crmStatusPill(c.status)) + kvr('Type', h(d.types[c.type] || c.type)) +
              kvr('Phone', c.phone ? '<a href="tel:' + h(String(c.phone).replace(/[^\d+]/g, '')) + '">' + h(c.phone) + '</a>' : '') + kvr('Email', c.email ? emailMarked(c.email, emailIsBounced(c)) : '') +
              (showAg ? kvr('Agent', h(c.ownerName)) : '') + (LO && c.lenderId ? kvr('Lender', lenderLabel(c.lenderName, c.lenderCompany)) : '') +
              kvr('Lead Source', c.source ? '<span class="ctag">' + h(c.source) + '</span>' : '') +
              kvr('Campaigns', (c.campaignNames || []).map(function (t) { return '<span class="ctag">' + h(t) + '</span>'; }).join('')) +
              kvr('Primary language', h(crmLangLabel(c.language))) +
              kvr('Tags', (c.tags || []).map(function (t) { return '<span class="ctag">' + h(t) + '</span>'; }).join('')) +
              kvr('Follow-Up', c.nextDue ? '<span class="' + (late ? 'rt' : '') + '">' + h(fmtTs(c.nextDue)) + '</span>' : '') +
              '</div><div class="cact"><a class="btn" href="#/crm/c/' + h(c.id) + '">Open client</a></div></div></li>';
          }).join('') + '</ul>' : '<div class="uempty">' + (d.clients.length ? 'No clients match these filters.' : 'No clients yet. Use <b>+ Add client</b> or <b>Import</b>.') + '</div>') +
          '<div class="cfoot">' + h(list.length) + ' of ' + h(d.clients.length) + ' clients' + (list.length > shown.length ? ' · <button class="link" id="cMore">Show More</button>' : '') + '</div>';
        var all = qs('#cAll'); if (all) all.onchange = function () { var on = all.checked; pickable.forEach(function (c) { if (on) CRM_UI.sel[c.id] = 1; else delete CRM_UI.sel[c.id]; }); draw(); };
        qsa('#cRows [data-pick]').forEach(function (x) { x.onchange = function () { var id = x.getAttribute('data-pick'); if (x.checked) CRM_UI.sel[id] = 1; else delete CRM_UI.sel[id]; x.closest('.crow').classList.toggle('picked', x.checked); var a2 = qs('#cAll'); if (a2) a2.checked = pickable.every(function (c) { return CRM_UI.sel[c.id]; }); bar(); }; });
        bar();
        qsa('#cRows .crh').forEach(function (b) {
          b.onclick = function () {
            var li = b.parentNode, id = li.getAttribute('data-cid'), on = !CRM_UI.open[id];
            if (on) CRM_UI.open[id] = 1; else delete CRM_UI.open[id];
            li.classList.toggle('open', on); b.setAttribute('aria-expanded', String(on)); qs('.crb', li).hidden = !on;
          };
        });
        var mo = qs('#cMore'); if (mo) mo.onclick = function () { CRM_UI.shown += 200; draw(); };
      };
      draw();
      var badge = function () { var n = crmFilCount(); qs('#cFn').textContent = n; qs('#cFn').hidden = !n; qs('#cFc').hidden = !n; };
      qs('#cFd').addEventListener('toggle', function () { CRM_UI.filOpen = this.open; });
      qs('#cQ').addEventListener('input', debounce(function () { CRM_UI.q = qs('#cQ').value; CRM_UI.shown = 100; badge(); draw(); }, 120));
      [['#cSt', 'status'], ['#cTy', 'type'], ['#cTg', 'tag'], ['#cGr', 'group'], ['#cCamp', 'campaign'], ['#cSo', 'source'], ['#cHot', 'hot']].forEach(function (x) { qs(x[0]).onchange = function () { CRM_UI[x[1]] = this.value; CRM_UI.shown = 100; badge(); draw(); }; });
      qs('#cFc').onclick = function () { CRM_UI.q = CRM_UI.status = CRM_UI.type = CRM_UI.tag = CRM_UI.group = CRM_UI.campaign = CRM_UI.source = CRM_UI.hot = ''; ['#cQ', '#cSt', '#cTy', '#cTg', '#cGr', '#cCamp', '#cSo', '#cHot'].forEach(function (k) { qs(k).value = ''; }); CRM_UI.shown = 100; badge(); draw(); };
      var ag = qs('#cAg'); if (ag) ag.onchange = function () { CRM_UI.agentId = this.value; CRM_UI.group = ''; CRM_UI.campaign = ''; crmHome(); };
      qsa('[data-rt]').forEach(function (b) { b.onclick = function () { CRM_UI.remPick = b.getAttribute('data-rt'); page.keepScroll = true; crmHome(); }; });
      wireRems(qs('#remList'), d.reminders, byId, function () { page.keepScroll = true; crmHome(); });
      wireCrmWs();
      qs('#cAdd').onclick = function () { clientForm(null, d); };
      var roster = qs('#cRoster'); if (roster) roster.onclick = function () { roster.disabled = true; api('crmImportAgents', {}).then(function (r) { toast((r.added || 0) + ' added.'); S.crm = null; crmHome(); }).catch(function (e) { roster.disabled = false; toast(e.message, 1); }); };
      var bulkGo = function (ch) { TCMsg.bulk({ channel: ch, ids: Object.keys(CRM_UI.sel), done: function () { CRM_UI.sel = {}; } }); };
      qs('#cEmAll').onclick = function () { bulkGo('email'); };
      var addCamp = qs('#cCampAdd'); if (addCamp) addCamp.onclick = function () { if (window.TCCamp) TCCamp.bulkAdd(Object.keys(CRM_UI.sel), function () { CRM_UI.sel = {}; page.keepScroll = true; crmHome(); }); };
      qs('#cTxAll').onclick = function () { bulkGo('sms'); };
      qs('#cBulkX').onclick = function () { CRM_UI.sel = {}; draw(); };
      qs('#cImp').onclick = function () { importModal(d); };
      qs('#cExp').onclick = function () { exportModal(d); };
      qs('#cGrp').onclick = function () { groupsModal(d); };
      if (window.TCMsg && TCMsg.prefetch) TCMsg.prefetch().then(function () { if (stampBadEmails(d.clients)) draw(); }).catch(function () {});

    });
  } });
}

function clientView(id) {
  var bk = crmBootKey(), ck = 'c:' + id;
  if (window.TCMsg && S.msgApi !== false) TCMsg.prefetch(id);
  swr({ active: 'crm',
    get: function () { var g = LC.get(ck), d = S.crm || LC.get(bk); return g && d ? [g, d] : null; },
    put: function (res, gen) { LC.set(ck, res[0], gen); },
    fetch: function () {
      var gen = LC.gen;
      var bootP = S.crm ? Promise.resolve(S.crm) : api('crmBoot', isAdmin() ? { agentId: crmAg() } : {}).then(function (d) { S.crm = d; LC.set(bk, d, gen); return d; });
      return Promise.all([api('crmGetClient', { id: id }), bootP]);
    },
    draw: function (res) {
    var g = res[0], d = res[1], c = g.client;
    var gName = {}; d.groups.forEach(function (x) { gName[x.id] = x.name; });
    var by = {}; by[c.id] = c;
    var kv = function (l, v) { return '<div><span>' + h(l) + '</span><b>' + (v || '—') + '</b></div>'; };
    var inner = '<a class="link cback" href="#/crm">← All Clients</a><div class="top"><div><div class="pills">' + crmStatusPill(c.status) + '<span class="pill p-pend">' + h(d.types[c.type] || c.type) + '</span></div><h1>' + h(cName(c)) + crmHotMark(c) + '</h1></div>' +
      '<div class="cact">' + (c.ownerId === S.user.id ? '<button class="btn" id="cText">Text</button><button class="ub" id="cEmail">Email</button>' : '') + '<button class="ub" id="cEdit">Edit</button><button class="ub red" id="cDel">Delete</button></div></div>' +
      '<div class="card gb"><div class="kv">' + kv('Phone', h(c.phone)) + kv('Email', c.email ? emailMarked(c.email, emailIsBounced(c)) : '') + kv('Address', h(c.address)) + kv('Primary language', h(crmLangLabel(c.language))) + kv('Campaigns', (c.campaignNames || []).map(function (t) { return '<span class="ctag">' + h(t) + '</span>'; }).join('') || '—') + (S.crmBday ? kv('Birthday', h(bdayLabel(c.birthday))) : '') + kv('Lead Source', h(c.source)) +
      kv('Groups', (c.groups || []).map(function (x) { return h(gName[x] || ''); }).filter(Boolean).join(', ')) + kv('Tags', (c.tags || []).map(function (t) { return '<span class="ctag">' + h(t) + '</span>'; }).join('')) +
      (c.ownerName !== undefined ? kv('Agent', h(c.ownerName)) : '') +
      (lendOn(d) ? kv('Lender', g.lender ? lenderLabel(g.lender.name, g.lender.company) + ([g.lender.phone, g.lender.email, g.lender.nmls ? 'NMLS #' + g.lender.nmls : ''].filter(Boolean).length ? '<small class="lco">' + h([g.lender.phone, g.lender.email, g.lender.nmls ? 'NMLS #' + g.lender.nmls : ''].filter(Boolean).join(' · ')) + '</small>' : '') : '') : '') +
      kv('Added', h(fmtTs(c.createdAt))) + kv('Updated', h(fmtTs(c.updatedAt))) + '</div>' +
      spouseSection(c) +
      (g.txns.length ? '<h3 class="csub">Linked Transactions</h3><div class="clinks">' + g.txns.map(function (t) { return '<a class="ub" data-ownfile="1" href="#/t/' + h(t.id) + '">' + h(t.title) + ' · ' + h(t.typeLabel) + ' · ' + h(t.status) + '</a>'; }).join('') + '</div>' : '') + '</div>' +
      '<div class="cgrid"><div class="card gb"><h3>Follow-Ups</h3><form id="rf" class="rform" novalidate><div class="f"><label for="rd">Date &amp; time</label><input type="datetime-local" id="rd" required></div><div class="f rnote"><label for="rn">Note</label><input type="text" id="rn" maxlength="300" placeholder="Call about…"></div><button class="btn" id="rb">Add Follow-Up</button></form>' + calHint(d) + '<div id="re"></div>' +
      '<div id="rl">' + (g.reminders.length ? g.reminders.map(function (r) { return remRow(r, c, false); }).join('') : '<div class="uempty">No follow-ups yet.</div>') + '</div></div>' +
      '<div class="card gb"><h3>Notes</h3><form id="nf" novalidate><textarea id="nt" maxlength="5000" placeholder="Add a note…" aria-label="New Note"></textarea><div class="actions"><button class="btn" id="nb">Add Note</button></div></form><div id="ne"></div>' +
      '<div class="feed" id="cnotes">' + (g.notes.length ? g.notes.map(function (n) {
        var mine = n.userId && S.user && n.userId === S.user.id;
        var allow = !!n.id && (isAdmin() || mine || (S.user && c.ownerId === S.user.id) || n.canDelete === true);
        return '<div class="ev" data-nid="' + h(n.id || '') + '"><small>' + h(fmtTs(n.createdAt)) + (n.by ? ' · ' + h(n.by) : '') + (allow ? ' <button type="button" class="crmnd msg-del" data-nid="' + h(n.id) + '" title="Delete" aria-label="Delete note"><svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true"><path fill="currentColor" d="M9 3h6l1 2h4v2H4V5h4l1-2zm-3 6h12l-1 12H7L6 9zm4 2v8h2v-8h-2zm4 0v8h2v-8h-2z"/></svg></button>' : '') + '</small><div class="ntext">' + h(String(n.text || '').replace(/^Sent from your phone/, 'Phone Text')) + '</div></div>';
      }).join('') : '<div class="uempty">No notes yet.</div>') + '</div></div></div><div id="msgMount"><div class="card gb msg-board"><div class="msg-head"><h3>Messages</h3></div><div class="msg-skel" aria-hidden="true"><i></i><i></i><i></i></div></div></div>';
    page('crm', inner, function () {
      var again = function () { page.keepScroll = true; clientView(id); };
      if (S.crmFocus === 'notes') { S.crmFocus = ''; setTimeout(function () { var t = qs('#nt'); if (t) { t.scrollIntoView({ block: 'center' }); t.focus(); } }, 60); }
      if (window.TCMsg) {
        var focus = function (ch) { var el = qs('#msgBody'); if (el) { var btn = qsa('#msgForm .seg button').filter(function (b) { return b.getAttribute('data-ch') === ch; })[0]; if (btn) btn.click(); el.focus(); } };
        var tbtn = qs('#cText'); if (tbtn) tbtn.onclick = function () { focus('sms'); };
        var ebtn = qs('#cEmail'); if (ebtn) ebtn.onclick = function () { focus('email'); };
        TCMsg.mountClient(c);
      }
      if (window.TCListingAlertsUi) TCListingAlertsUi.mountClient(c);
      qs('#cEdit').onclick = function () { clientForm(c, d, g.txns, g.lender); };
      qs('#cDel').onclick = function () { if (!confirm('Delete ' + cName(c) + ' from the CRM?')) return; api('crmDeleteClient', { id: c.id }).then(function () { toast('Client deleted.'); S.crm = null; location.hash = '#/crm'; }).catch(function (e) { toast(e.message, 1); }); };
      wireRems(qs('#rl'), g.reminders, by, function () { S.crm = null; again(); });
      qs('#rf').onsubmit = function (e) {
        e.preventDefault(); var v = qs('#rd').value, err = qs('#re');
        if (!v || isNaN(new Date(v))) { err.innerHTML = '<div class="err">Choose a date and time.</div>'; return; }
        qs('#rb').disabled = true;
        api('crmAddReminder', { clientId: c.id, dueAt: new Date(v).toISOString(), note: qs('#rn').value }).then(function () { remAdded(d); S.crm = null; again(); })
          .catch(function (x) { qs('#rb').disabled = false; err.innerHTML = '<div class="err">' + h(x.message) + '</div>'; });
      };
      qs('#nf').onsubmit = function (e) {
        e.preventDefault(); var v = qs('#nt').value.trim(); if (!v) { qs('#ne').innerHTML = '<div class="err">Write a note first.</div>'; return; }
        qs('#nb').disabled = true;
        api('crmAddNote', { clientId: c.id, text: v }).then(function () { toast('Note added.'); again(); }).catch(function (x) { qs('#nb').disabled = false; qs('#ne').innerHTML = '<div class="err">' + h(x.message) + '</div>'; });
      };
      qsa('.crmnd', qs('#cnotes')).forEach(function (b) {
        b.onclick = function () {
          var nid = b.getAttribute('data-nid');
          var note = (g.notes || []).filter(function (n) { return n.id === nid; })[0];
          if (!note) return;
          confirmModal('Delete?', 'This permanently removes this note: “' + h(String(note.text).slice(0, 140)) + (String(note.text).length > 140 ? '…' : '') + '”', 'Delete', function () {
            /* Messaging backend: own clients' notes (admin any), removed for good. Older backend: crmDeleteNote. */
            return api('msgDeleteItem', { kind: 'note', id: nid }).catch(function (e) { if (/Unknown action/i.test(e.message)) return api('crmDeleteNote', { id: nid }); throw e; })
              .then(function () { toast('Note deleted.'); S.crm = null; again(); });
          });
        };
      });
    });
  } });
}

/* 1.4.1: CRM phones are 000-000-0000 (the server normalizes and checks too). A leading 1 / +1 is dropped. */
var PHONE_ERR = 'Phone must be a 10-digit number (000-000-0000).';
function phoneDigits(v) { var d = String(v || '').replace(/\D/g, ''); return d.charAt(0) === '1' ? d.slice(1) : d; }
function fmtPhone(v) { var d = phoneDigits(v).slice(0, 10); return d.length > 6 ? d.slice(0, 3) + '-' + d.slice(3, 6) + '-' + d.slice(6) : d.length > 3 ? d.slice(0, 3) + '-' + d.slice(3) : d; }
function phoneOk(v) { return !v || /^\d{3}-\d{3}-\d{4}$/.test(v); }
function wirePhone(el) {
  if (!el) return;
  var cur = el.value; if (phoneDigits(cur).length === 10 || !cur) el.value = fmtPhone(cur);   // a legacy number that can't be formatted stays visible to fix
  function put(raw, caretDigits) {
    el.value = fmtPhone(raw);
    if (caretDigits === undefined) return;
    var i = 0, n = 0; while (i < el.value.length && n < caretDigits) { if (/\d/.test(el.value.charAt(i))) n++; i++; }
    try { el.setSelectionRange(i, i); } catch (e) { }
  }
  el.addEventListener('input', function () {
    var pos = el.selectionStart == null ? el.value.length : el.selectionStart, before = el.value.slice(0, pos);
    var lead = String(el.value).replace(/\D/g, '').charAt(0) === '1' ? 1 : 0;
    put(el.value, Math.max(0, before.replace(/\D/g, '').length - lead));
  });
  // Pasting "+1 (951) 555-0101" would be cut by maxlength before formatting, so format the pasted text ourselves.
  el.addEventListener('paste', function (e) {
    var t = (e.clipboardData || window.clipboardData); if (!t) return; e.preventDefault();
    var a = el.selectionStart || 0, b = el.selectionEnd || 0;
    put(el.value.slice(0, a) + t.getData('text') + el.value.slice(b));
  });
}

/* 1.4.5 (feature crm_birthday): optional client birthday, stored 'MM-DD' or 'YYYY-MM-DD'. */
var BD_MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
function bdayLabel(b) {
  var m = String(b || '').match(/^(?:(\d{4})-)?(\d{2})-(\d{2})$/); if (!m) return '';
  return BD_MONTHS[parseInt(m[2], 10) - 1] + ' ' + parseInt(m[3], 10) + (m[1] ? ', ' + m[1] : '');
}
function bdayFields(b) {
  var m = String(b || '').match(/^(?:(\d{4})-)?(\d{2})-(\d{2})$/) || [], cm = m[2] ? parseInt(m[2], 10) : 0, cd = m[3] ? parseInt(m[3], 10) : 0, i, o = '';
  o += '<div class="f w3"><label for="cfBm">Birthday</label><div class="bday"><select id="cfBm" aria-label="Birthday Month"><option value="">Month</option>';
  for (i = 1; i <= 12; i++) o += '<option value="' + i + '"' + (i === cm ? ' selected' : '') + '>' + BD_MONTHS[i - 1] + '</option>';
  o += '</select><select id="cfBd" aria-label="Birthday Day"><option value="">Day</option>';
  for (i = 1; i <= 31; i++) o += '<option value="' + i + '"' + (i === cd ? ' selected' : '') + '>' + i + '</option>';
  o += '</select><input type="text" id="cfBy" inputmode="numeric" maxlength="4" placeholder="Year" aria-label="Birthday Year" value="' + h(m[1] || '') + '"></div></div>';
  return o;
}
function bdayValue(m) {
  var mo = qs('#cfBm', m).value, d = qs('#cfBd', m).value, y = qs('#cfBy', m).value.trim(), p2 = function (n) { n = parseInt(n, 10); return (n < 10 ? '0' : '') + n; };
  if (!mo && !d && !y) return { v: '' };
  if (!mo || !d) return { err: 'Choose both a month and a day for the birthday (or clear it).' };
  if (y && !/^\d{4}$/.test(y)) return { err: 'Birthday year must be 4 digits, or leave it blank.' };
  var max = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][parseInt(mo, 10) - 1];
  if (parseInt(d, 10) > max) return { err: 'That birthday date does not exist.' };
  return { v: (y ? y + '-' : '') + p2(mo) + '-' + p2(d) };
}
function spouseSection(c) {
  var bits = [['Spouse/Partner First Name', c.spouseFirstName], ['Spouse/Partner Last Name', c.spouseLastName], ['Spouse/Partner Phone', c.spousePhone], ['Spouse/Partner Email', c.spouseEmail]].filter(function (x) { return String(x[1] || '').trim(); });
  if (!bits.length) return '';
  return '<div class="spouse"><h3 class="csub">Spouse/Partner</h3><div class="kv">' + bits.map(function (x) { var v = x[0].indexOf('Email') >= 0 ? emailMarked(x[1], false) : h(x[1]); return '<div><span>' + h(x[0]) + '</span><b>' + v + '</b></div>'; }).join('') + '</div></div>';
}
function clientForm(c, d, linked, curLender) {
  var isNew = !c; c = c || { type: '', status: 'New Lead', tags: [], groups: [], txnIds: [] };
  var ownerId = c.ownerId || (d.admin ? (CRM_UI.agentId || S.user.id) : S.user.id);
  var opt = function (v, l, cur) { return '<option value="' + h(v) + '"' + (v === cur ? ' selected' : '') + '>' + h(l) + '</option>'; };
  var inp = function (id, l, v, type, extra) { return '<div class="f' + (extra || '') + '"><label for="' + id + '">' + l + '</label><input type="' + (type || 'text') + '" id="' + id + '" value="' + h(v || '') + '"' + (type === 'email' ? ' autocapitalize="none" spellcheck="false"' : '') + '></div>'; };
  var hasText = function (v) { return !!String(v || '').trim(); };
  var cfSec = function (id, title, open, body) { return '<details class="cfsec" id="' + id + '"' + (open ? ' open' : '') + '><summary>' + title + '</summary><div class="fgrid">' + body + '</div></details>'; };
  var openAddr = !isNew && (hasText(c.address) || hasText(c.birthday));
  var addrTitle = S.crmBday ? 'Address & Birthday' : 'Address';
  var openSpouse = !isNew && (hasText(c.spouseFirstName) || hasText(c.spouseLastName) || hasText(c.spousePhone) || hasText(c.spouseEmail));
  var openLead = !isNew && ((c.status && c.status !== 'New Lead') || hasText(c.source) || (c.groups && c.groups.length) || (c.tags && c.tags.length));
  var openCamp = !isNew && (c.language === 'es' || (c.campaignIds && c.campaignIds.length));
  var openLinks = !isNew && ((c.txnIds && c.txnIds.length) || !!c.lenderId);
  var m = modal('<h2>' + (isNew ? 'Add Client' : 'Edit Client') + '</h2><div id="ce"></div><form id="cf" class="cform" novalidate><div class="cfscroll">' +
    '<section class="cfsec cfsec-req"><h3 class="cfsec-h">Client</h3><div class="fgrid">' +
    '<div class="f w3"><label for="cfT">Client Type <span class="req">*</span></label><select id="cfT">' + opt('', 'Choose…', c.type) + Object.keys(d.types).map(function (k) { return opt(k, d.types[k], c.type); }).join('') + '</select></div>' +
    inp('cfF', 'First Name', c.firstName) + inp('cfL', 'Last Name', c.lastName) +
    '<div class="f"><label for="cfP">Phone</label><input type="tel" id="cfP" inputmode="tel" autocomplete="tel-national" placeholder="000-000-0000" maxlength="12" value="' + h(c.phone || '') + '"></div>' +
    '<div class="f w2"><label for="cfE">Email</label><div class="emailine"><input type="email" id="cfE" autocapitalize="none" spellcheck="false" value="' + h(c.email || '') + '"><span class="ebad" id="cfEbad" hidden aria-label="Bad email address">!</span></div></div>' +
    '</div></section>' +
    cfSec('cfSecAddr', addrTitle, openAddr,
      inp('cfA', 'Address', c.address, 'text', ' w3') + (S.crmBday ? bdayFields(c.birthday) : '')) +
    cfSec('cfSecSpouse', 'Spouse/Partner', openSpouse,
      inp('cfSF', 'Spouse/Partner First Name', c.spouseFirstName) + inp('cfSL', 'Spouse/Partner Last Name', c.spouseLastName) +
      '<div class="f"><label for="cfSP">Spouse/Partner Phone</label><input type="tel" id="cfSP" inputmode="tel" autocomplete="tel" placeholder="000-000-0000" maxlength="12" value="' + h(c.spousePhone || '') + '"></div>' +
      '<div class="f w2"><label for="cfSE">Spouse/Partner Email</label><div class="emailine"><input type="email" id="cfSE" autocapitalize="none" spellcheck="false" value="' + h(c.spouseEmail || '') + '"><span class="ebad" id="cfSEbad" hidden aria-label="Bad email address">!</span></div></div>') +
    cfSec('cfSecLead', 'Lead', openLead,
      '<div class="f"><label for="cfS">Status</label><select id="cfS">' + d.statuses.map(function (s) { return opt(s, s, c.status); }).join('') + '</select></div>' +
      '<div class="f"><label for="cfSo">Lead Source</label><input type="text" id="cfSo" list="cfSoL" maxlength="60" value="' + h(c.source || '') + '"><datalist id="cfSoL">' + (d.sources || []).map(function (s) { return '<option value="' + h(s) + '">'; }).join('') + '</datalist></div>' +
      '<div class="f w3"><label for="cfGq">Groups</label><div class="chips gchips" id="cfG"></div><div class="xpick"><input type="search" id="cfGq" placeholder="Type a group name" autocomplete="off" maxlength="40" aria-autocomplete="list" aria-controls="cfGr"><div class="xres" id="cfGr" role="listbox" hidden></div></div></div>' +
      '<div class="f w3"><label for="cfTg">Tags (Comma Separated)</label><input type="text" id="cfTg" value="' + h((c.tags || []).join(', ')) + '" placeholder="VIP, first-time buyer"></div>') +
    cfSec('cfSecCamp', 'Campaigns', openCamp,
      '<div class="f"><label for="cfLang">Primary Language</label><select id="cfLang">' + opt('en', 'English', c.language === 'es' ? 'es' : 'en') + opt('es', 'Spanish', c.language === 'es' ? 'es' : 'en') + '</select></div>' +
      '<div class="f w3"><label id="cfCampL">Campaigns</label><div class="campicks" id="cfCamps"></div></div>') +
    cfSec('cfSecLinks', 'Links', openLinks,
      (d.admin && isNew ? '<div class="f w3"><label for="cfO">Agent</label><select id="cfO">' + opt(S.user.id, uName(S.user) + ' (me)', ownerId) + (d.agents || []).filter(function (a) { return a.id !== S.user.id; }).map(function (a) { return opt(a.id, a.name, ownerId); }).join('') + '</select></div>' : '') +
      (lendOn(d) ? '<div class="f w3"><label for="cfLq">Lender</label><div class="lpick" id="cfLp"><input type="search" id="cfLq" placeholder="Search this roster…" autocomplete="off" aria-label="Search Lenders"><select id="cfLn" aria-label="Lender"></select>' +
        '<div class="lbtns"><button type="button" class="ub" id="cfLa">+ Add New Lender</button><button type="button" class="link" id="cfLx">Clear</button></div></div><div id="cfLnew"></div></div>' : '') +
      '<div class="f w3"><label for="cfXq">Linked Transactions</label><div class="chips gchips" id="cfX"></div><div class="xpick"><input type="search" id="cfXq" placeholder="Search address or escrow #" autocomplete="off" aria-autocomplete="list" aria-controls="cfXr"><div class="xres" id="cfXr" role="listbox" hidden></div></div></div>') +
    (isNew ? cfSec('cfSecNote', 'Note', false, '<div class="f w3"><label for="cfN">First Note</label><textarea id="cfN" maxlength="5000"></textarea></div>') : '') +
    '</div><div class="actions cfact"><button class="btn" id="cfB">' + (isNew ? 'Add Client' : 'Save') + '</button></div></form>', true);
  var sel = { g: (c.groups || []).slice(), x: (c.txnIds || []).slice(), l: c.lenderId || '', camps: (c.campaignIds || []).slice() };
  var LO = lendOn(d);
  // The client's current lender is always pickable, even if this boot's roster view was narrowed to another agent.
  if (LO && curLender && curLender.id && !d.lenders.some(function (l) { return l.id === curLender.id; })) d.lenders.push(curLender);
  function drawLenders() {   // only the client owner's roster (an agent's d.lenders is already just their own)
    if (!LO) return;
    var o = qs('#cfO', m) ? qs('#cfO', m).value : ownerId, q = qs('#cfLq', m).value.toLowerCase().trim();
    var ros = d.lenders.filter(function (l) { return l.ownerId === o; }).sort(function (x, y) { return (isCoLender(y) ? 1 : 0) - (isCoLender(x) ? 1 : 0); });   // company lenders first
    if (sel.l && d.lenders.some(function (l) { return l.id === sel.l && l.ownerId !== o; })) sel.l = '';   // owner changed: other roster
    var shown = ros.filter(function (l) { return l.id === sel.l || !q || (l.name + ' ' + l.company + ' ' + l.phone + ' ' + l.email + ' ' + l.nmls).toLowerCase().indexOf(q) >= 0; });
    qs('#cfLn', m).innerHTML = '<option value="">' + (ros.length ? '— No lender —' : '— No lenders in this roster yet —') + '</option>' +
      shown.map(function (l) { return '<option value="' + h(l.id) + '"' + (l.id === sel.l ? ' selected' : '') + '>' + h(l.name + (l.company && l.company !== l.name ? ' · ' + l.company : '') + (isCoLender(l) ? ' (Company)' : '')) + '</option>'; }).join('') +
      (q && shown.length === (sel.l ? 1 : 0) ? '<option value="" disabled>No match for “' + h(q) + '”</option>' : '');
    qs('#cfLx', m).classList.toggle('hidden', !sel.l);
  }
  function newLenderForm() {
    var box = qs('#cfLnew', m), o = qs('#cfO', m) ? qs('#cfO', m).value : ownerId;
    box.innerHTML = '<div class="lnew"><div class="lnh"><b>New lender</b><small class="cmuted">' + (o === S.user.id ? 'Added to your roster.' : 'Added to this agent’s roster.') + '</small></div><div id="lne"></div><div class="fgrid">' +
      '<div class="f"><label for="lnN">Name <span class="req">*</span></label><input type="text" id="lnN" maxlength="80"></div><div class="f"><label for="lnC">Company</label><input type="text" id="lnC" maxlength="100"></div>' +
      '<div class="f"><label for="lnP">Phone</label><input type="tel" id="lnP" inputmode="tel" placeholder="000-000-0000" maxlength="12"></div><div class="f w2"><label for="lnE">Email</label><input type="email" id="lnE" maxlength="120" autocapitalize="none" spellcheck="false"></div>' +
      '<div class="f"><label for="lnM">NMLS #</label><input type="text" id="lnM" inputmode="numeric" maxlength="12"></div></div>' +
      '<div class="actions"><button type="button" class="link" id="lnX">Cancel</button><button type="button" class="btn" id="lnB">Add Lender</button></div></div>';
    wirePhone(qs('#lnP', box)); qs('#lnN', box).focus();
    qs('#lnX', box).onclick = function () { box.innerHTML = ''; };
    qs('#lnB', box).onclick = function () {
      var v = function (id) { return qs(id, box).value.trim(); }, L = { name: v('#lnN'), company: v('#lnC'), phone: v('#lnP'), email: v('#lnE'), nmls: v('#lnM') };
      var er = lenderErr(L); if (er) { qs('#lne', box).innerHTML = '<div class="err">' + h(er) + '</div>'; return; }
      var b = this; b.disabled = true;
      api('crmSaveLender', { lender: L, ownerId: o }).then(function (r) { d.lenders.push(r.lender); sel.l = r.lender.id; qs('#cfLq', m).value = ''; box.innerHTML = ''; drawLenders(); toast('Lender added.'); })
        .catch(function (e) {
          b.disabled = false;
          var ex = e.code === 'DUPLICATE' ? d.lenders.filter(function (l) { return l.ownerId === o && (l.name + '|' + l.company).toLowerCase() === (L.name + '|' + L.company).toLowerCase(); })[0] : null;
          if (ex) { sel.l = ex.id; box.innerHTML = ''; drawLenders(); toast('Already in the roster: selected.'); return; }
          qs('#lne', box).innerHTML = '<div class="err">' + h(e.message) + '</div>';
        });
    };
  }
  function drawPicks() {
    drawLenders();
    var o = qs('#cfO', m) ? qs('#cfO', m).value : ownerId;
    var gs = d.groups.filter(function (g) { return g.ownerId === o; });
    sel.g = sel.g.filter(function (id) { return gs.some(function (g) { return g.id === id; }); });
    /* Groups belong to the client's owner. Chips = this client's groups (× takes the client out; saved with Save). */
    var gById = {}; gs.forEach(function (g) { gById[g.id] = g; });
    qs('#cfG', m).innerHTML = sel.g.length ? sel.g.map(function (id) { var g = gById[id]; return '<span class="gchip on"><span class="chip on">' + h(g ? g.name : id) + '</span><button type="button" class="gx" data-gr="' + h(id) + '" aria-label="Remove from ' + h(g ? g.name : '') + '" title="Remove">×</button></span>'; }).join('') : '';
    qsa('#cfG [data-gr]', m).forEach(function (b) { b.onclick = function () { var id = b.getAttribute('data-gr'); sel.g = sel.g.filter(function (x) { return x !== id; }); drawPicks(); }; });
    m._gs = gs;
    var tx = d.txns.filter(function (t) { return t.agentId === o; });
    (linked || []).forEach(function (t) { if (!tx.some(function (x) { return x.id === t.id; })) tx.push(t); });
    sel.x = sel.x.filter(function (id) { return tx.some(function (t) { return t.id === id; }); });
    /* Linked transactions: chips for what is linked (× unlinks); the search box finds more. Nothing is listed until you type. */
    var txById = {}; tx.forEach(function (t) { txById[t.id] = t; });
    qs('#cfX', m).innerHTML = sel.x.length ? sel.x.map(function (id) { var t = txById[id]; return '<span class="gchip on"><span class="chip on">' + h(t ? t.title : id) + (t && t.status ? ' <small>' + h(t.status) + '</small>' : '') + '</span><button type="button" class="gx" data-xx="' + h(id) + '" aria-label="Unlink ' + h(t ? t.title : '') + '" title="Unlink">×</button></span>'; }).join('') : '<span class="cmuted">None linked.</span>';
    qsa('#cfX [data-xx]', m).forEach(function (b) { b.onclick = function () { var id = b.getAttribute('data-xx'); sel.x = sel.x.filter(function (x) { return x !== id; }); drawPicks(); }; });
    m._tx = tx;
    qsa('#cfG [data-g]', m).forEach(function (b) { b.onclick = function () { var id = b.getAttribute('data-g'), i = sel.g.indexOf(id); if (i >= 0) sel.g.splice(i, 1); else sel.g.push(id); drawPicks(); }; });
    drawCamps();
    if (typeof markCfSecs === 'function') markCfSecs();
  }
  function campsFor(owner) { return (d.emailCampaigns || []).filter(function (x) { return x.ownerId === owner; }); }
  function holidayKey(lang) { return lang === 'es' ? 'holidays_es' : 'holidays_en'; }
  function drawCamps() {
    var box = qs('#cfCamps', m); if (!box) return;
    var o = qs('#cfO', m) ? qs('#cfO', m).value : ownerId;
    var list = campsFor(o);
    if (!d.emailCampaigns) { box.innerHTML = '<p class="cmuted">Campaigns save after the script update.</p>'; return; }
    var known = {}; list.forEach(function (x) { known[x.id] = 1; });
    sel.camps = sel.camps.filter(function (id) { return known[id] || list.some(function (x) { return x.id === id; }); });
    if (isNew && !m._campInit) {
      m._campInit = 1;
      var key = holidayKey(qs('#cfLang', m).value === 'es' ? 'es' : 'en');
      sel.camps = list.filter(function (x) { return x.templateKey === key; }).map(function (x) { return x.id; });
    }
    box.innerHTML = list.length ? list.map(function (x) {
      var on = sel.camps.indexOf(x.id) >= 0;
      return '<label class="' + (on ? 'on' : '') + '"><input type="checkbox" data-camp="' + h(x.id) + '"' + (on ? ' checked' : '') + '> <span>' + h(x.name) + '</span></label>';
    }).join('') : '<p class="cmuted">No campaigns for this agent yet.</p>';
    qsa('[data-camp]', box).forEach(function (b) {
      b.onchange = function () {
        var id = b.getAttribute('data-camp'), i = sel.camps.indexOf(id);
        if (b.checked && i < 0) sel.camps.push(id); else if (!b.checked && i >= 0) sel.camps.splice(i, 1);
        drawCamps();
      };
    });
    if (typeof markCfSecs === 'function') markCfSecs();
  }
  function syncHolidayChecks() {
    var lang = qs('#cfLang', m).value === 'es' ? 'es' : 'en';
    var list = campsFor(qs('#cfO', m) ? qs('#cfO', m).value : ownerId);
    list.forEach(function (x) {
      if (x.templateKey !== 'holidays_en' && x.templateKey !== 'holidays_es') return;
      var on = x.templateKey === holidayKey(lang), i = sel.camps.indexOf(x.id);
      if (on && i < 0) sel.camps.push(x.id);
      if (!on && i >= 0) sel.camps.splice(i, 1);
    });
    drawCamps();
  }
  drawPicks();
  /* Groups type-ahead: own groups that match; no exact match offers + Add "<text>" (creates it and adds it).
     Each result also has a trash icon to delete the group itself, after a confirm. */
  (function () {
    var q = qs('#cfGq', m), res = qs('#cfGr', m);
    function find() {
      var v = q.value.trim(), lv = v.toLowerCase(), gs = m._gs || [];
      var hits = gs.filter(function (g) { return sel.g.indexOf(g.id) < 0 && (!lv || g.name.toLowerCase().indexOf(lv) >= 0); }).slice(0, 8);
      var exact = gs.some(function (g) { return g.name.toLowerCase() === lv; });
      var html = hits.map(function (g) { return '<div class="xrow"><button type="button" role="option" data-ga="' + h(g.id) + '"><b>' + h(g.name) + '</b></button><button type="button" class="msg-del" data-gd="' + h(g.id) + '" aria-label="Delete group ' + h(g.name) + '" title="Delete group"><svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true"><path fill="currentColor" d="M9 3h6l1 2h4v2H4V5h4l1-2zm-3 6h12l-1 12H7L6 9zm4 2v8h2v-8h-2zm4 0v8h2v-8h-2z"/></svg></button></div>'; }).join('');
      if (v && !exact) html += '<button type="button" role="option" class="xadd" data-gn="1"><b>+ Add “' + h(v) + '”</b></button>';
      if (!html) { res.hidden = true; res.innerHTML = ''; return; }
      res.innerHTML = html; res.hidden = false;
      qsa('[data-ga]', res).forEach(function (b) { b.onclick = function () { sel.g.push(b.getAttribute('data-ga')); q.value = ''; res.hidden = true; drawPicks(); q.focus(); }; });
      qsa('[data-gd]', res).forEach(function (b) {
        b.onclick = function () {
          var id = b.getAttribute('data-gd'), g = d.groups.filter(function (x) { return x.id === id; })[0]; if (!g) return;
          res.hidden = true;
          confirmModal('Delete?', 'Delete the group “' + h(g.name) + '”? Clients stay; they just leave the group.', 'Delete', function () {
            return api('crmDeleteGroup', { id: id }).then(function () { d.groups = d.groups.filter(function (x) { return x.id !== id; }); sel.g = sel.g.filter(function (x) { return x !== id; }); S.crm = null; toast('Group deleted.'); drawPicks(); });
          });
        };
      });
      var add = qs('[data-gn]', res); if (add) add.onclick = function () {
        var o = qs('#cfO', m) ? qs('#cfO', m).value : ownerId; add.disabled = true;
        api('crmSaveGroup', { name: v, ownerId: o }).then(function (r) {
          d.groups.push({ id: r.id, name: r.name || v, ownerId: r.ownerId || o, count: 0 }); sel.g.push(r.id);
          S.crm = null; q.value = ''; res.hidden = true; drawPicks(); q.focus();
        }).catch(function (e) { add.disabled = false; qs('#ce', m).innerHTML = '<div class="err">' + h(e.message) + '</div>'; });
      };
    }
    q.addEventListener('input', find);
    q.addEventListener('focus', find);
    q.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); var f = qs('[data-ga], [data-gn]', res); if (f) f.click(); } if (e.key === 'Escape') res.hidden = true; });
    m.addEventListener('click', function (e) { if (!(e.target.closest && e.target.closest('.xpick'))) { res.hidden = true; var xr = qs('#cfXr', m); if (xr) xr.hidden = true; } });
  })();
  /* Transaction type-ahead: address / title / escrow # words, up to 8 matches. */
  (function () {
    var q = qs('#cfXq', m), res = qs('#cfXr', m);
    var dash = {}; ((S.dash && S.dash.transactions) || []).forEach(function (t) { dash[t.id] = t; });   // escrow # when the dashboard list is loaded
    function hay(t) { var x = dash[t.id] || {}; return [t.title, t.address, t.escrowNumber, x.escrowNumber, x.intake && x.intake.escrowNumber, t.typeLabel, t.status].filter(Boolean).join(' ').toLowerCase(); }
    function find() {
      var v = q.value.toLowerCase().trim();
      if (v.length < 2) { res.hidden = true; res.innerHTML = ''; return; }
      var words = v.split(/\s+/), hits = (m._tx || []).filter(function (t) { return sel.x.indexOf(t.id) < 0 && words.every(function (w) { return hay(t).indexOf(w) >= 0; }); }).slice(0, 8);
      res.innerHTML = hits.length ? hits.map(function (t) { return '<button type="button" role="option" data-xa="' + h(t.id) + '"><b>' + h(t.title) + '</b><small>' + h([t.typeLabel, t.status].filter(Boolean).join(' · ')) + '</small></button>'; }).join('') : '<div class="cmuted xnone">No match.</div>';
      res.hidden = false;
      qsa('[data-xa]', res).forEach(function (b) { b.onclick = function () { sel.x.push(b.getAttribute('data-xa')); q.value = ''; res.hidden = true; drawPicks(); q.focus(); }; });
    }
    q.addEventListener('input', find);
    q.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); var f = qs('[data-xa]', res); if (f) f.click(); } if (e.key === 'Escape') { res.hidden = true; } });
  })();
  wirePhone(qs('#cfP', m));
  wirePhone(qs('#cfSP', m));
  function syncEmailMark(input, mark, bouncedAddr) {
    if (!input || !mark) return;
    var v = input.value.trim();
    var bounced = bouncedAddr && v.toLowerCase() === String(bouncedAddr).trim().toLowerCase();
    var bad = v && (!emailLooksValid(v) || bounced);
    mark.hidden = !bad;
    mark.title = bounced && emailLooksValid(v) ? 'This email bounced' : 'This email address is not valid';
  }
  syncEmailMark(qs('#cfE', m), qs('#cfEbad', m), c.emailBad ? (c.emailBadAddress || c.email) : '');
  syncEmailMark(qs('#cfSE', m), qs('#cfSEbad', m), '');
  if (qs('#cfE', m)) qs('#cfE', m).addEventListener('input', function () { syncEmailMark(qs('#cfE', m), qs('#cfEbad', m), c.emailBad ? (c.emailBadAddress || c.email) : ''); });
  if (qs('#cfSE', m)) qs('#cfSE', m).addEventListener('input', function () { syncEmailMark(qs('#cfSE', m), qs('#cfSEbad', m), ''); });
  if (qs('#cfO', m)) qs('#cfO', m).onchange = function () { if (qs('#cfLnew', m)) qs('#cfLnew', m).innerHTML = ''; m._campInit = 0; sel.camps = []; drawPicks(); syncHolidayChecks(); };
  if (qs('#cfLang', m)) qs('#cfLang', m).onchange = syncHolidayChecks;
  if (LO) {
    qs('#cfLq', m).addEventListener('input', drawLenders);
    qs('#cfLq', m).addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); var o = qsa('#cfLn option', m).filter(function (x) { return x.value && !x.disabled; }); if (o.length === 1) { sel.l = o[0].value; drawLenders(); } } });
    qs('#cfLn', m).onchange = function () { sel.l = this.value; drawLenders(); };
    qs('#cfLx', m).onclick = function () { sel.l = ''; qs('#cfLq', m).value = ''; drawLenders(); };
    qs('#cfLa', m).onclick = newLenderForm;
  }
  function revealEl(el) {
    if (!el) return;
    var sec = el.closest('details'); if (sec) sec.open = true;
    var sc = qs('.cfscroll', m);
    if (sc) {
      var er = el.getBoundingClientRect(), sr = sc.getBoundingClientRect();
      if (er.top < sr.top + 8 || er.bottom > sr.bottom - 8) sc.scrollTop += er.top - sr.top - Math.max(8, (sr.height - er.height) / 2);
    } else el.scrollIntoView({ block: 'center', inline: 'nearest' });
    try { el.focus(); } catch (e) { }
  }
  function revealCf(sel) { if (sel) revealEl(qs(sel, m)); }
  function cfFilled(id) { var el = qs(id, m); return !!(el && String(el.value || '').trim()); }
  function markCfSecs() {
    var contact = qs('#cfSecAddr', m), spouse = qs('#cfSecSpouse', m), lead = qs('#cfSecLead', m), camp = qs('#cfSecCamp', m), links = qs('#cfSecLinks', m), note = qs('#cfSecNote', m);
    var lang = qs('#cfLang', m) ? qs('#cfLang', m).value : 'en';
    var status = qs('#cfS', m) ? qs('#cfS', m).value : '';
    var bday = S.crmBday && (cfFilled('#cfBm') || cfFilled('#cfBd') || cfFilled('#cfBy'));
    if (contact) contact.classList.toggle('has', cfFilled('#cfA') || bday);
    if (spouse) spouse.classList.toggle('has', cfFilled('#cfSF') || cfFilled('#cfSL') || cfFilled('#cfSP') || cfFilled('#cfSE'));
    if (lead) lead.classList.toggle('has', (status && status !== 'New Lead') || cfFilled('#cfSo') || cfFilled('#cfTg') || sel.g.length > 0);
    if (camp) {
      var holidayOnly = isNew && lang !== 'es' && sel.camps.length && sel.camps.every(function (id) {
        return (d.emailCampaigns || []).some(function (x) { return x.id === id && x.templateKey === 'holidays_en'; });
      });
      var holidayEs = isNew && lang === 'es' && sel.camps.length && sel.camps.every(function (id) {
        return (d.emailCampaigns || []).some(function (x) { return x.id === id && x.templateKey === 'holidays_es'; });
      });
      camp.classList.toggle('has', lang === 'es' || (!holidayOnly && !holidayEs && sel.camps.length > 0) || (!isNew && sel.camps.length > 0));
    }
    if (links) links.classList.toggle('has', sel.x.length > 0 || !!sel.l || (qs('#cfO', m) && qs('#cfO', m).value !== ownerId));
    if (note) note.classList.toggle('has', cfFilled('#cfN'));
  }
  qs('#cf', m).addEventListener('input', markCfSecs);
  qs('#cf', m).addEventListener('change', markCfSecs);
  function save(allowDup) {
    var v = function (id) { return qs(id, m) ? qs(id, m).value.trim() : ''; };
    var client = { firstName: v('#cfF'), lastName: v('#cfL'), phone: v('#cfP'), email: v('#cfE'), address: v('#cfA'), spouseFirstName: v('#cfSF'), spouseLastName: v('#cfSL'), spousePhone: v('#cfSP'), spouseEmail: v('#cfSE'), type: v('#cfT'), status: v('#cfS'), source: v('#cfSo'), language: v('#cfLang') || 'en', campaigns: sel.camps.slice(), tags: v('#cfTg'), groups: sel.g, txnIds: sel.x };
    if (LO) client.lenderId = sel.l;   // only sent when lenders are on, so older backends never see it
    var bdv = S.crmBday ? bdayValue(m) : null; if (bdv) client.birthday = bdv.v;
    var err = bdv && bdv.err ? bdv.err : !client.firstName && !client.lastName ? 'Enter a first or last name.' : !client.type ? 'Choose a client type.' : !phoneOk(client.phone) || !phoneOk(client.spousePhone) ? PHONE_ERR : (client.email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(client.email)) || (client.spouseEmail && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(client.spouseEmail)) ? 'Email address is not valid.' : '';
    if (err) {
      qs('#ce', m).innerHTML = '<div class="err">' + h(err) + '</div>';
      if (bdv && bdv.err) revealCf(!qs('#cfBm', m).value ? '#cfBm' : !qs('#cfBd', m).value ? '#cfBd' : '#cfBy');
      else if (!client.firstName && !client.lastName) revealCf('#cfF');
      else if (!client.type) revealCf('#cfT');
      else if (!phoneOk(client.phone)) revealCf('#cfP');
      else if (!phoneOk(client.spousePhone)) revealCf('#cfSP');
      else if (client.email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(client.email)) revealCf('#cfE');
      else revealCf('#cfSE');
      return;
    }
    if (isNew) client.note = v('#cfN');
    var b = qs('#cfB', m); b.disabled = true;
    var p = { client: client, allowDuplicate: !!allowDup }; if (!isNew) p.id = c.id; if (qs('#cfO', m)) p.ownerId = qs('#cfO', m).value;
    api('crmSaveClient', p).then(function (r) { m.close(); var le = r && r.lenderEmail; toast((isNew ? 'Client added.' : 'Saved.') + (le ? ' ' + (le.sent ? 'Lender emailed.' : (le.message || 'Lender not emailed.')) : '')); S.crm = null; if (isNew) location.hash = '#/crm/c/' + r.id; else { page.keepScroll = true; clientView(c.id); } })
      .catch(function (e) {
        b.disabled = false;
        qs('#ce', m).innerHTML = '<div class="err">' + h(e.message) + (e.code === 'DUPLICATE' ? ' <button type="button" class="link" id="cfDup">Save Anyway</button>' : '') + '</div>';
        var dup = qs('#cfDup', m); if (dup) dup.onclick = function () { save(true); };
        qs('.box', m).scrollTop = 0; m.scrollTop = 0;
        var msg = String(e.message || '');
        if (/spouse|partner/i.test(msg) && /phone/i.test(msg)) revealCf('#cfSP');
        else if (/spouse|partner/i.test(msg) && /email/i.test(msg)) revealCf('#cfSE');
        else if (/phone/i.test(msg)) revealCf('#cfP');
        else if (/email/i.test(msg)) revealCf('#cfE');
        else if (/birthday/i.test(msg)) revealCf('#cfBm');
      });
  }
  qs('#cf', m).onsubmit = function (e) { e.preventDefault(); save(false); };
  m.addEventListener('focusin', function (e) {
    var t = e.target; if (!t || !t.closest || !t.closest('.cfscroll')) return;
    setTimeout(function () { if (document.activeElement === t) revealEl(t); }, 280);
  });
  fitClientFormModal(m);
  markCfSecs();
}

function exportModal(d) {
  var scope = d.admin ? (CRM_UI.agentId ? ((d.agents || []).filter(function (a) { return a.id === CRM_UI.agentId; })[0] || {}).name || 'this agent' : 'all agents') : 'your clients';
  var m = modal('<h2>Export Clients</h2><p class="sub">Downloads a CSV of ' + h(scope) + '. A private copy is also saved in Drive' + (d.admin ? ' (your CRM folder)' : ' (your CRM folder)') + '. Cells that start with = + - @ get a leading apostrophe so spreadsheets never run them as formulas.</p><div id="xe"></div><div class="actions"><button class="btn" id="xb">Download CSV</button></div>');
  qs('#xb', m).onclick = function () {
    var b = this; b.disabled = true;
    api('crmExport', d.admin ? { agentId: crmAg() } : {}).then(function (r) { crmDownload(r.fileName, r.csv, 'text/csv;charset=utf-8'); m.close(); toast(r.count + ' clients exported.'); })
      .catch(function (e) { b.disabled = false; qs('#xe', m).innerHTML = '<div class="err">' + h(e.message) + '</div>'; });
  };
}

var CRM_TEMPLATE_L = 'First Name,Last Name,Phone,Email,Address,City,State,Zip,Client Type,Source,Status,Tags,Groups,Note,Primary Language,Spouse/Partner First Name,Spouse/Partner Last Name,Spouse/Partner Phone,Spouse/Partner Email,Lender,Lender Company,Lender Phone,Lender Email,Lender NMLS #\r\nJane,Sample,(951) 555-0100,jane@example.com,123 Main St,Riverside,CA,92501,Buyer,Referral,New Lead,"first-time, vip",Open House Oct,Pre-approved up to 600k,English,Sam,Sample,951-555-0102,sam@example.com,Lisa Lender,Sample Mortgage Co,951-555-0199,lisa@example.com,123456\r\n';
var CRM_TEMPLATE = 'First Name,Last Name,Phone,Email,Address,City,State,Zip,Client Type,Source,Status,Tags,Groups,Note,Primary Language,Spouse/Partner First Name,Spouse/Partner Last Name,Spouse/Partner Phone,Spouse/Partner Email\r\nJane,Sample,(951) 555-0100,jane@example.com,123 Main St,Riverside,CA,92501,Buyer,Referral,New Lead,"first-time, vip",Open House Oct,Pre-approved up to 600k,English,Sam,Sample,951-555-0102,sam@example.com\r\n';
function importModal(d) {
  var st = { csv: '', name: '', mapping: null, owner: d.admin ? (CRM_UI.agentId || S.user.id) : '' };
  var opt = function (v, l, cur) { return '<option value="' + h(v) + '"' + (String(v) === String(cur) ? ' selected' : '') + '>' + h(l) + '</option>'; };
  var m = modal('<h2>Import Clients</h2><p class="sub">Upload a CSV. You’ll match its columns, see every row, and confirm before anything is saved. Duplicates are found by email or phone.</p><div id="ie"></div>' +
    '<div class="cact"><label class="btn" id="ipick">Choose CSV file<input type="file" class="hidden" id="ifile" accept=".csv,text/csv"></label><button type="button" class="ub" id="itpl">Download Template</button></div>' +
    (d.admin ? '<div class="f cagent"><label for="iown">Import into</label><select id="iown">' + opt(S.user.id, uName(S.user) + ' (me)', st.owner) + (d.agents || []).filter(function (a) { return a.id !== S.user.id; }).map(function (a) { return opt(a.id, a.name, st.owner); }).join('') + '</select></div>' : '') +
    '<div id="ibody"></div>', true);
  var err = function (msg) { qs('#ie', m).innerHTML = msg ? '<div class="err">' + h(msg) + '</div>' : ''; };
  qs('#itpl', m).onclick = function () { crmDownload('crm-import-template.csv', '\uFEFF' + (lendOn(d) ? CRM_TEMPLATE_L : CRM_TEMPLATE), 'text/csv;charset=utf-8'); };
  if (qs('#iown', m)) qs('#iown', m).onchange = function () { st.owner = this.value; if (st.csv) preview(); };
  qs('#ifile', m).onchange = function () {
    var f = this.files[0]; if (!f) return; err('');
    if (f.size > 2 * 1024 * 1024) return err('That file is too large (max 2 MB).');
    var rd = new FileReader();
    rd.onload = function () { st.csv = String(rd.result || '').replace(/^\uFEFF/, ''); st.name = f.name; st.mapping = null; preview(); };
    rd.onerror = function () { err('Could not read that file.'); };
    rd.readAsText(f);
  };
  function body() { var p = { csv: st.csv }; if (st.mapping) p.mapping = st.mapping; if (d.admin) p.ownerId = st.owner; return p; }
  function preview() {
    qs('#ibody', m).innerHTML = '<div class="loading"><span class="spin"></span>Reading ' + h(st.name) + '…</div>';
    api('crmImportPreview', body()).then(function (p) {
      st.mapping = p.mapping;
      var colOpts = function (f) { return opt('', '— Not imported —', p.mapping[f] === undefined ? '' : p.mapping[f]) + p.headers.map(function (hd, i) { return opt(i, hd || ('Column ' + (i + 1)), p.mapping[f]); }).join(''); };
      var stPill = { 'new': '<span class="pill p-ok">New</span>', duplicate: '<span class="pill p-pend">Duplicate</span>', invalid: '<span class="pill p-rej">Invalid</span>' };
      qs('#ibody', m).innerHTML = '<h3 class="csub">1 · Match columns <small>(' + h(st.name) + ', ' + p.total + ' rows)</small></h3><div class="imap">' +
        p.fields.map(function (f) { return '<div class="f"><label for="im_' + f + '">' + h(p.labels[f]) + '</label><select id="im_' + f + '" data-f="' + f + '">' + colOpts(f) + '</select></div>'; }).join('') + '</div>' +
        (p.named ? '' : '<div class="err">Match a name column (First Name, Last Name or Full Name).</div>') +
        '<h3 class="csub">2 · Check the rows</h3><div class="icounts"><span class="pill p-ok">' + p.counts['new'] + ' new</span><span class="pill p-pend">' + p.counts.duplicate + ' duplicates</span><span class="pill p-rej">' + p.counts.invalid + ' invalid (Skipped)</span></div>' +
        '<div class="tbl iprev"><table class="ctbl"><thead><tr><th>Row</th><th>Name</th><th>Result</th><th>Phone</th><th>Email</th><th>Status</th><th>Notes</th></tr></thead><tbody>' +
        p.rows.slice(0, 200).map(function (r) {
          var msg = (r.errors || []).concat(r.warnings || []).concat(r.dupOf ? [r.dupOf.name ? 'Matches ' + r.dupOf.name : 'Same as row ' + r.dupOf.row] : [])
            .concat(r.lender && r.state !== 'invalid' ? ['Lender: ' + r.lender.name + (r.lender.company && r.lender.company !== r.lender.name ? ' · ' + r.lender.company : '') + (r.lender.isNew ? ' (New: will be added to the roster)' : ' (In the roster)')] : []);
          return '<tr><td data-l="Row">' + r.n + '</td><td class="cnm"><b>' + h(r.name || '—') + '</b></td><td data-l="Result">' + stPill[r.state] + '</td><td data-l="Phone">' + h(r.phone) + '</td><td data-l="Email">' + h(r.email) + '</td><td data-l="Status">' + h(r.status) + '</td><td data-l="Notes">' + h(msg.join(' · ')) + '</td></tr>';
        }).join('') + '</tbody></table></div>' + (p.rows.length > 200 ? '<p class="cmuted">Showing the first 200 rows.</p>' : '') +
        '<h3 class="csub">3 · Duplicates</h3><div class="radios" id="idm"><label class="on"><input type="radio" name="idm" value="skip" checked>Skip them</label><label><input type="radio" name="idm" value="merge">Fill empty fields of the existing client (never overwrites)</label></div>' +
        '<div class="actions"><button class="btn" id="igo"' + (p.named && (p.counts['new'] + p.counts.duplicate) ? '' : ' disabled') + '>Import ' + p.counts['new'] + ' new client' + (p.counts['new'] === 1 ? '' : 's') + '</button></div>';
      qsa('[data-f]', m).forEach(function (s) { s.onchange = function () { var mp = {}; qsa('[data-f]', m).forEach(function (x) { if (x.value !== '') mp[x.getAttribute('data-f')] = Number(x.value); }); st.mapping = mp; preview(); }; });
      qsa('#idm input', m).forEach(function (x) { x.onchange = function () { qsa('#idm label', m).forEach(function (l) { l.classList.toggle('on', l.contains(qs('#idm input:checked', m))); }); var go = qs('#igo', m); go.textContent = qs('#idm input:checked', m).value === 'merge' ? 'Import ' + p.counts['new'] + ' new, update ' + p.counts.duplicate : 'Import ' + p.counts['new'] + ' new client' + (p.counts['new'] === 1 ? '' : 's'); }; });
      qs('#igo', m).onclick = function () {
        var b = this; b.disabled = true; b.innerHTML = '<span class="spin"></span>Importing…';
        var q = body(); q.dupMode = qs('#idm input:checked', m).value; q.fileName = st.name; q.mapping = st.mapping;
        api('crmImportCommit', q).then(function (r) { m.close(); toast(r.created + ' added' + (r.merged ? ', ' + r.merged + ' updated' : '') + (r.skipped ? ', ' + r.skipped + ' skipped' : '') + (r.invalid ? ', ' + r.invalid + ' invalid' : '') + (r.lendersAdded ? ', ' + r.lendersAdded + ' lender' + (r.lendersAdded === 1 ? '' : 's') + ' added to the roster' : '') + '.'); S.crm = null; crmHome(); })
          .catch(function (e) { b.disabled = false; b.textContent = 'Try again'; err(e.message); });
      };
    }).catch(function (e) { qs('#ibody', m).innerHTML = ''; err(e.message); });
  }
}

function groupsModal(d) {
  var owner = d.admin ? (CRM_UI.agentId || S.user.id) : S.user.id;
  var mine = d.groups.filter(function (g) { return g.ownerId === owner; });
  var m = modal('<h2>Groups</h2><p class="sub">Your own lists, like “Open House Oct” or “Investors”.' + (d.admin && owner !== S.user.id ? ' Showing this agent’s groups.' : '') + '</p><div id="ge"></div>' +
    '<form id="gf" class="rform" novalidate><div class="f rnote"><label for="gn">New group</label><input type="text" id="gn" maxlength="40"></div><button class="btn" id="gb">Add Group</button></form>' +
    '<div class="glist">' + (mine.length ? mine.map(function (g) { return '<div class="row" data-g="' + h(g.id) + '"><div class="n"><b>' + h(g.name) + '</b><small>' + g.count + ' client' + (g.count === 1 ? '' : 's') + '</small></div><div class="acts"><button class="ub" data-a="ren">Rename</button><button class="link" data-a="del">Delete</button></div></div>'; }).join('') : '<div class="uempty">No groups yet.</div>') + '</div>');
  var done = function (msg) { m.close(); toast(msg); S.crm = null; crmHome(); };
  var err = function (e) { qs('#ge', m).innerHTML = '<div class="err">' + h(e.message) + '</div>'; };
  qs('#gf', m).onsubmit = function (e) { e.preventDefault(); var v = qs('#gn', m).value.trim(); if (!v) return; api('crmSaveGroup', { name: v, ownerId: owner }).then(function () { done('Group added.'); }).catch(err); };
  qsa('[data-g]', m).forEach(function (row) {
    var id = row.getAttribute('data-g'), g = mine.filter(function (x) { return x.id === id; })[0];
    qs('[data-a=ren]', row).onclick = function () { var v = prompt('Rename group', g.name); if (v && v.trim() && v.trim() !== g.name) api('crmSaveGroup', { id: id, name: v.trim() }).then(function () { done('Renamed.'); }).catch(err); };
    qs('[data-a=del]', row).onclick = function () { confirmModal('Delete?', 'Delete the group “' + h(g.name) + '”? Clients stay; they just leave the group.', 'Delete', function () { return api('crmDeleteGroup', { id: id }).then(function () { done('Group deleted.'); }); }); };
  });
}

/* ---- 1.4.3 Lender Roster ("My Lenders"; admin: every agent's roster, grouped by agent). Lenders get no login; Messaging.gs emails a
   lender when a client is assigned to them. Admin "All agents" (backend feature crm_lender_all) adds a company lender to every roster. ---- */
function lenderErr(L) {
  return !L.name ? 'Enter the lender’s name.' : !phoneOk(L.phone) ? 'Lender phone must be a 10-digit number (000-000-0000).' : (L.email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(L.email)) ? 'Lender email address is not valid.' : (L.nmls && !/^(nmls\s*(id|#|no\.?|number)?\s*[:#]?\s*)?[\d\s#-]{1,16}$/i.test(L.nmls)) ? 'NMLS # must be digits only.' : '';
}
function isCoLender(l) { return !!l && /^LCO_/.test(String(l.id || '')); }
/* Company lender an admin added for "All agents" (LCO_all-<key>_<user>): the admin can edit or remove it; Partners ones stay read-only. */
function isAllLender(l) { return !!l && /^LCO_all-/.test(String(l.id || '')); }
function lendersView() {
  loading('crm');
  api('crmBoot', isAdmin() ? { agentId: crmAg() } : {}).then(function (d) {
    S.crm = d;
    if (!lendOn(d)) { location.hash = '#/crm'; return; }
    var opt = function (v, l, cur) { return '<option value="' + h(v) + '"' + (v === cur ? ' selected' : '') + '>' + h(l) + '</option>'; };
    var row = function (l) {
      return '<tr data-lid="' + h(l.id) + '"><td class="cnm"><b>' + h(l.name) + '</b></td><td data-l="Company">' + h(l.company) + '</td><td data-l="Phone">' + h(l.phone) + '</td><td data-l="Email">' + h(l.email) + '</td><td data-l="NMLS #">' + h(l.nmls) + '</td>' +
        '<td data-l="Clients">' + h(l.count || 0) + '</td><td class="lact">' + (isCoLender(l) ? '<span class="msg-b msg-bco" title="' + (isAllLender(l) ? 'Company lender, added for all agents by an admin' : 'Company lender, kept up to date from the Partners page') + '">Company</span>' +
          (d.admin && S.crmLenderAll && isAllLender(l) ? '<button class="ub sm" data-a="edit">Edit</button><button class="link" data-a="del">Remove</button>' : '') : '<button class="ub sm" data-a="edit">Edit</button><button class="link" data-a="del">Remove</button>') + '</td></tr>';
    };
    /* Company lenders (from the Agent Hub Partners page) sit in every roster as LCO_ rows: shown once, read-only. */
    var coSeen = {}, co = [];
    d.lenders.filter(isCoLender).forEach(function (l) { var k = l.id.replace(/_[^_]+$/, ''); if (!coSeen[k]) { coSeen[k] = Object.assign({}, l, { count: 0 }); co.push(coSeen[k]); } coSeen[k].count += l.count || 0; });
    d = Object.assign({}, d, { lenders: d.lenders.filter(function (l) { return !isCoLender(l); }), allLenders: d.lenders });
    var table = function (ls) { return '<div class="tbl"><table class="ctbl ltbl"><thead><tr><th>Name</th><th>Company</th><th>Phone</th><th>Email</th><th>NMLS #</th><th>Clients</th><th><span class="sr">Actions</span></th></tr></thead><tbody>' + ls.map(row).join('') + '</tbody></table></div>'; };
    var groups = [];
    if (d.admin) {
      var by = {}; d.lenders.forEach(function (l) { var k = l.ownerId; if (!by[k]) { by[k] = { name: l.ownerName || 'Agent', ls: [] }; groups.push(by[k]); } by[k].ls.push(l); });
      groups.sort(function (a, b) { return a.name.localeCompare(b.name); });
    }
    var coCard = co.length ? '<div class="card gb clist lroster"><h2 class="lrh">Company lenders <small>In every agent’s roster</small></h2>' + table(co) + '</div>' : '';
    var inner = '<a class="link cback" href="#/crm">← All Clients</a><div class="top"><div><h1>' + 'Lenders' + '</h1><p class="sub">' +
      (d.admin ? 'Each agent keeps their own roster. Pick an agent to narrow it.' : 'Your own lenders, to pick on your clients. Other agents don’t see this roster.') + '</p></div>' +
      '<div class="cact"><button class="btn" id="lAdd">+ Add lender</button></div></div>' +
      (d.admin ? '<div class="cagent f"><label for="lAg">Agent</label><select id="lAg">' + opt(d.me, 'My clients', CRM_UI.agentId) + opt('', 'All agents', CRM_UI.agentId) + (d.agents || []).filter(function (a) { return a.id !== d.me; }).map(function (a) { return opt(a.id, a.name, CRM_UI.agentId); }).join('') + '</select></div>' : '') +
      coCard + (!d.lenders.length ? '<div class="card gb"><div class="uempty">No lenders of your own yet. Use <b>+ Add lender</b>, add one while editing a client, or import a CSV with lender columns.</div></div>'
        : d.admin ? groups.map(function (g) { return '<div class="card gb clist lroster"><h2 class="lrh">' + h(g.name) + ' <small>' + g.ls.length + ' lender' + (g.ls.length === 1 ? '' : 's') + '</small></h2>' + table(g.ls) + '</div>'; }).join('')
          : '<div class="card gb clist lroster">' + table(d.lenders) + '<div class="cfoot">' + d.lenders.length + ' lender' + (d.lenders.length === 1 ? '' : 's') + '</div></div>');
    page('crm', inner, function () {
      var ag = qs('#lAg'); if (ag) ag.onchange = function () { CRM_UI.agentId = this.value; CRM_UI.group = ''; lendersView(); };
      qs('#lAdd').onclick = function () { lenderForm(null, d); };
      qsa('tr[data-lid]').forEach(function (tr) {
        var l = d.lenders.concat(co).filter(function (x) { return x.id === tr.getAttribute('data-lid'); })[0];
        if (!l || !qs('[data-a=edit]', tr)) return;   // company rows are read-only (admin: "All agents" ones are editable)
        var all = isCoLender(l);
        qs('[data-a=edit]', tr).onclick = function () { lenderForm(l, d); };
        qs('[data-a=del]', tr).onclick = function () {
          if (!confirm('Remove ' + l.name + (all ? ' from every agent’s roster?' : ' from the roster?') + (l.count ? ' ' + l.count + ' client' + (l.count === 1 ? '' : 's') + ' will show no lender.' : ''))) return;
          api('crmDeleteLender', { id: l.id }).then(function () { toast('Lender removed.'); S.crm = null; page.keepScroll = true; lendersView(); }).catch(function (e) { toast(e.message, 1); });
        };
      });
    });
  }).catch(function (e) { failView('crm', e); });
}
function lenderForm(l, d) {
  var isNew = !l; l = l || {};
  var owner = l.ownerId || (d.admin ? (CRM_UI.agentId || S.user.id) : S.user.id);
  var opt = function (v, t, cur) { return '<option value="' + h(v) + '"' + (v === cur ? ' selected' : '') + '>' + h(t) + '</option>'; };
  var inp = function (id, lab, v, extra, attrs) { return '<div class="f' + (extra || '') + '"><label for="' + id + '">' + lab + '</label><input id="' + id + '" value="' + h(v || '') + '" ' + (attrs || 'type="text"') + '></div>'; };
  var m = modal('<h2>' + (isNew ? 'Add Lender' : 'Edit Lender') + '</h2><div id="le"></div><form id="lf" novalidate><div class="fgrid">' +
    inp('lfN', 'Name <span class="req">*</span>', l.name, '', 'type="text" maxlength="80"') + inp('lfC', 'Company', l.company, '', 'type="text" maxlength="100"') +
    inp('lfP', 'Phone', l.phone, '', 'type="tel" inputmode="tel" placeholder="000-000-0000" maxlength="12"') + inp('lfE', 'Email', l.email, ' w2', 'type="email" maxlength="120" autocapitalize="none" spellcheck="false"') +
    inp('lfM', 'NMLS #', l.nmls, '', 'type="text" inputmode="numeric" maxlength="12"') +
    (d.admin && isNew ? '<div class="f w2"><label for="lfO">Agent’s roster</label><select id="lfO">' + opt(S.user.id, uName(S.user) + ' (me)', owner) + (S.crmLenderAll ? opt('*', 'All agents', owner) : '') + (d.agents || []).filter(function (a) { return a.id !== S.user.id; }).map(function (a) { return opt(a.id, a.name, owner); }).join('') + '</select></div>' : '') +
    '<div class="f w3"><label for="lfT">Notes</label><textarea id="lfT" maxlength="1000">' + h(l.notes || '') + '</textarea></div>' +
    '</div><div class="actions"><button class="btn" id="lfB">' + (isNew ? 'Add Lender' : 'Save') + '</button></div></form>', true);
  wirePhone(qs('#lfP', m));
  qs('#lf', m).onsubmit = function (e) {
    e.preventDefault();
    var v = function (id) { return qs(id, m).value.trim(); }, L = { name: v('#lfN'), company: v('#lfC'), phone: v('#lfP'), email: v('#lfE'), nmls: v('#lfM'), notes: v('#lfT') };
    var er = lenderErr(L); if (er) { qs('#le', m).innerHTML = '<div class="err">' + h(er) + '</div>'; return; }
    var b = qs('#lfB', m); b.disabled = true;
    var p = { lender: L }; if (!isNew) p.id = l.id; else if (qs('#lfO', m)) p.ownerId = qs('#lfO', m).value;
    if (p.ownerId === '*' && !S.crmLenderAll) { b.disabled = false; qs('#le', m).innerHTML = '<div class="err">Adding a lender for all agents isn’t available yet. Pick one agent’s roster.</div>'; return; }
    api('crmSaveLender', p).then(function (r) { m.close(); toast(r && r.allAgents ? (isNew ? 'Lender added to every agent’s roster.' : 'Saved for every agent.') : (isNew ? 'Lender added.' : 'Saved.')); S.crm = null; page.keepScroll = true; lendersView(); })
      .catch(function (x) { b.disabled = false; qs('#le', m).innerHTML = '<div class="err">' + h(x.message) + '</div>'; });
  };
}

/* Calendar feed is managed in the Agent Hub (My Profile → Connections). Read-only here: state, a lock, and a link. */
function feedModal(d) {
  var on = !!(d.feed && d.feed.active);
  modal('<h2>Calendar Feed</h2><p class="sub">' + (on ? 'Your private calendar feed is <b>on</b>' + (d.feed.createdAt ? ' (since ' + h(fmtTs(d.feed.createdAt)) + ')' : '') + '. Your open follow-ups appear in the calendar you subscribed it to.' : 'Your calendar feed is <b>off</b>.') + '</p>' +
    '<p><a class="cn-lock" href="https://agent.enesmarealty.com/?open=connections" target="_blank" rel="noopener">' + CN_LOCK_SVG + 'Managed in Agent Hub, then Connections</a></p>');
}

/* ---------------- 1.5.0: categories, misc titles, deletes, notes popup, goals, teams ---------------- */
var CL_CATS = ['Listing Documents', 'Buyer Representation', 'Sales Documentation', 'Escrow Documentation', 'Disclosures', 'Misc', 'Reports and Invoices', 'Closing Documents'];
function isLeader() { return !!(S.v150 && S.user && S.user.team && S.user.team.leader); }
function canGoals() { return !!(S.v150 && S.user && !isTC() && (isAdmin() || rolesOf(S.user).indexOf('agent') >= 0)); }
function canDelNotes() { return !!(S.v150 && isAdmin()); }
function itemOwnCat(it) {
  if (!it) return '';
  if (it.cancel) return 'Cancellation';
  var raw = String(it.category || '').trim();
  if (raw && raw !== 'Misc') return raw;
  if (it.misc) return '';
  var c = String(it.forms || '').split(' · ')[0].trim();
  return CL_CATS.indexOf(c) >= 0 && c !== 'Misc' ? c : '';
}
function itemCat(it, parentCat) {
  var own = itemOwnCat(it);
  if (it && !it.cancel && (it.misc || String(it.category || '').trim() === 'Misc')) return own || parentCat || '';
  return own;
}
function checklistCats(items) {
  var list = items || [], out = [], lastPhase = null, last = '', i, next, ph;
  for (i = 0; i < list.length; i++) {
    var it = list[i];
    ph = it.cancel && lastPhase ? lastPhase : String(it.phase || '');
    if (ph !== lastPhase) { lastPhase = ph; last = ''; }
    if (it.cancel) { out[i] = 'Cancellation'; continue; }
    var own = itemOwnCat(it);
    if (it.misc || String(it.category || '').trim() === 'Misc') out[i] = last;
    else { out[i] = own; if (own) last = own; }
  }
  next = ''; lastPhase = null;
  for (i = list.length - 1; i >= 0; i--) {
    var it2 = list[i];
    if (it2.cancel) { next = ''; continue; }
    ph = String(it2.phase || '');
    if (lastPhase !== null && ph !== lastPhase) next = '';
    lastPhase = ph;
    if (out[i]) next = out[i];
    else if (it2.misc || String(it2.category || '').trim() === 'Misc') out[i] = next;
  }
  return out;
}
function formsRest(it) {   // the forms text minus the category (now a subtitle) and the misc hint
  if (it.misc) return '';
  var f = String(it.forms || ''), c = itemCat(it), parts = f.split(' · ');
  if (c && parts[0].trim() === c) parts.shift();
  parts = parts.filter(function (x) { return x.trim().toLowerCase() !== 'optional'; });   // no gray 'optional' label; required items show the gold dot
  return parts.join(' · ').trim();
}
function needsMiscTitle(it) { return !!(it && it.misc && !it.customTitle); }
function titleModal(it, fn) {
  var m = modal('<h2>Title This Misc Document</h2><p class="sub">' + h(it.title) + ' needs a title before a document goes in it. Name it after the document, for example “HOA Approval Letter”.</p><div id="me"></div><input type="text" id="mt" maxlength="80"><div class="actions"><button class="btn" id="mb">Continue</button></div>');
  qs('#mt', m).focus();
  qs('#mt', m).onkeydown = function (e) { if (e.key === 'Enter') qs('#mb', m).click(); };
  qs('#mb', m).onclick = function () {
    var v = qs('#mt', m).value.trim(); if (!v) { qs('#me', m).innerHTML = '<div class="err">A title is required for Misc documents.</div>'; return; }
    m.close(); fn(v);
  };
  return m;
}
function withMiscTitle(itemId, fn, cancel) {   // resolves after fn(title) when the target is an untitled Misc slot
  var it = S.txn.items.filter(function (x) { return x.id === itemId; })[0];
  if (!S.v150 || !needsMiscTitle(it)) return fn('');
  return new Promise(function (res, rej) { var m = titleModal(it, function (v) { fn(v).then(res, rej); }); var cl = m.close; m.close = function () { cl(); }; qs('.close', m).onclick = function () { cl(); if (cancel) cancel(); }; });
}
function confirmModal(title, body, btn, fn) {
  var m = modal('<h2>' + h(title) + '</h2><p class="sub">' + body + '</p><div id="ce"></div><div class="actions"><button class="ub" id="cn">Cancel</button><button class="btn red" id="cy">' + h(btn) + '</button></div>');
  qs('#cn', m).onclick = m.close;
  qs('#cy', m).onclick = function () { var b = this; b.disabled = true; fn().then(function () { m.close(); }).catch(function (e) { b.disabled = false; qs('#ce', m).innerHTML = '<div class="err">' + h(e.message) + '</div>'; }); };
  return m;
}
function delDocModal(docId) {
  var x = S.txn.documents.filter(function (y) { return y.id === docId; })[0]; if (!x) return;
  confirmModal('Delete Attachment?', 'Delete <b>' + h(x.name) + '</b> from this file? It leaves the checklist and Document Storage. A copy stays in the Drive archive for records retention, and an admin can restore it.', 'Delete', function () {
    return api('removeDocument', { docId: docId }).then(function () { toast('Attachment deleted.'); refresh(); });
  });
}
function delNoteModal(noteId, after) {
  var n = S.txn.notes.filter(function (y) { return y.id === noteId; })[0]; if (!n) return;
  confirmModal('Delete Note?', 'Delete this note by <b>' + h(n.by) + '</b>? “' + h(String(n.text).slice(0, 140)) + (String(n.text).length > 140 ? '…' : '') + '”', 'Delete Note', function () {
    return api('deleteNote', { noteId: noteId }).then(function () { toast('Note deleted.'); if (after) after(); refresh(); });
  });
}
function itemDocsModal(itemId) {   // checklist item attachments popup (replaces the inline list under the title)
  var d = S.txn, it = d.items.filter(function (x) { return x.id === itemId; })[0]; if (!it) return;
  var docs = docsOf(itemId), adm = !!S.v150 && isAdmin();
  var m = modal('<h2>Attachments · ' + h(it.title) + '</h2><p class="sub">' + docs.length + (docs.length === 1 ? ' attachment' : ' attachments') + '. Tap one to preview.</p><div class="docs adocs">' + docs.map(function (x) {
    return '<span class="dwrap"><button class="dl" data-doc="' + h(x.id) + '">' + h(x.name) + (x.pageRange ? ' (Pages ' + h(x.pageRange) + ')' : '') + '</button>' + (adm ? '<button class="dx" data-doc="' + h(x.id) + '" data-n="' + h(x.name) + '" title="Delete Attachment" aria-label="Delete ' + h(x.name) + '">×</button>' : '') + '</span>';
  }).join('') + '</div>');
  var esc = function (e) { if (e.key === 'Escape' && document.body.contains(m) && !qs('.modal ~ .modal')) m.close(); };
  var close0 = m.close; m.close = function () { document.removeEventListener('keydown', esc); close0(); };
  qs('.close', m).onclick = m.close; m.addEventListener('click', function (e) { if (e.target === m) m.close(); }, true);
  document.addEventListener('keydown', esc);
  qsa('.dl', m).forEach(function (b) { b.onclick = function () { openDoc(b.getAttribute('data-doc'), b); }; });
  qsa('.dx', m).forEach(function (b) { b.onclick = function () { m.close(); delDocModal(b.getAttribute('data-doc')); }; });
}
function txnNoteList(d) {
  var ns = (d.notes || []).slice();
  (d.items || []).forEach(function (it) {
    var note = String(it.reviewNote || '').trim();
    if (it.status === 'Rejected' && note && !ns.some(function (n) { return n.itemId === it.id && n.kind === 'rejection' && String(n.text || '') === note; })) {
      ns.push({ id: '', itemId: it.id, kind: 'rejection', text: note, createdAt: it.reviewedAt || '', by: 'Admin' });
    }
  });
  return ns;
}
function itemNoteList(d, it) { return txnNoteList(d).filter(function (n) { return n.itemId === it.id; }); }
function itemNotesModal(itemId) {
  var d = S.txn, it = d.items.filter(function (x) { return x.id === itemId; })[0]; if (!it) return;
  var ns = itemNoteList(d, it).slice().reverse();
  var m = modal('<h2>Notes · ' + h(it.title) + '</h2><p class="sub">' + (ns.length ? ns.length + (ns.length === 1 ? ' note' : ' notes') + ', newest first.' : 'No notes on this item yet.') + '</p><div class="feed nfeed">' + ns.map(function (n) {
    return '<div class="ev"><b>' + h(n.by) + '</b> ' + (n.kind === 'rejection' ? '<span class="rt">Rejection Note</span> ' : n.kind === 'resubmit' ? '<span class="gt">Resubmitted</span> ' : n.kind === 'review' ? '<span class="gt">Approved</span> ' : '') + (canDelNotes() && n.id ? '<button class="nx" data-note="' + h(n.id) + '" title="Delete Note" aria-label="Delete Note">×</button>' : '') + '<br>' + h(n.text).replace(/\n/g, '<br>') + '<small>' + h(fmtTs(n.createdAt)) + '</small></div>';
  }).join('') + '</div>' + (d.txn.readOnly ? '' : '<div id="me"></div><textarea id="mt" placeholder="Add a note for this item"></textarea><div class="actions"><button class="btn" id="mb">Add Note</button></div>'));
  qsa('.nx', m).forEach(function (b) { b.onclick = function () { m.close(); delNoteModal(b.getAttribute('data-note')); }; });
  if (qs('#mb', m)) qs('#mb', m).onclick = function () {
    var v = qs('#mt', m).value.trim(); if (!v) { qs('#me', m).innerHTML = '<div class="err">Write the note first.</div>'; return; }
    this.disabled = true;
    api('addNote', { txnId: d.txn.id, itemId: itemId, text: v }).then(function () { m.close(); toast('Note added.'); refresh(); }).catch(function (e) { qs('#mb', m).disabled = false; qs('#me', m).innerHTML = '<div class="err">' + h(e.message) + '</div>'; });
  };
}
function goalsYear(g) { return String((window.TC_CONFIG || {}).GOALS_YEAR || (g && g.year) || new Date().getFullYear()); }
function goalBars(g) {
  var row = function (lbl, have, goal, pct) { return '<div class="gl"><div class="glh"><span>' + lbl + '</span><b>' + have + (goal ? ' <small>/ ' + goal + ' · ' + pct + '%</small>' : ' <small>· No goal</small>') + '</b></div><div class="bar"><i style="width:' + pct + '%"></i></div></div>'; };
  return '<div class="goals gb"><div class="ttl">' + h(goalsYear(g)) + ' Goals<span class="rank">Rank <b class="gt">#' + h(g.rank) + '</b></span></div>' +
    row('Units closed', g.closedUnits, g.units ? String(g.units) : '', g.unitsPct) + row('Volume closed', moneyShort(g.closedVolume), g.volume ? moneyShort(g.volume) : '', g.volumePct) + '</div>';
}
function teamTable(tm) {
  return '<div class="gb tbl tprod"><div class="ttl">' + h(tm.name) + ' · ' + h(tm.year) + ' production</div><table><thead><tr><th>Agent</th><th>Open</th><th>Units</th><th>Volume</th><th>Units Goal</th><th>Volume Goal</th><th>Rank</th></tr></thead><tbody>' +
    tm.agents.map(function (a) { return '<tr><td>' + h(a.name) + (a.leader ? ' <span class="pill p-pend">Team Leader</span>' : '') + '</td><td>' + a.open + '</td><td>' + a.closedUnits + '</td><td>' + moneyShort(a.closedVolume) + '</td><td>' + (a.goalUnits ? a.unitsPct + '% of ' + a.goalUnits : '—') + '</td><td>' + (a.goalVolume ? a.volumePct + '% of ' + moneyShort(a.goalVolume) : '—') + '</td><td>#' + a.rank + '</td></tr>'; }).join('') +
    '<tr class="tot"><td>Team total</td><td>' + tm.totals.open + '</td><td>' + tm.totals.closedUnits + '</td><td>' + moneyShort(tm.totals.closedVolume) + '</td><td></td><td></td><td></td></tr></tbody></table></div>';
}
function goalsModal() {
  var m = modal('<h2>Goals</h2><div id="ge"><div class="loading"><span class="spin"></span>Loading…</div></div>');
  api('getGoals').then(function (r) {
    var g = r.goals || {};
    qs('#ge', m).innerHTML = '<p class="sub">Your ' + h(goalsYear(g)) + ' goals. Closed units count each side you represent; volume is the sales price per side.</p><div id="gx"></div><div class="fgrid"><div class="f"><label for="gu">Units (closed sides)</label><input type="text" inputmode="numeric" id="gu" value="' + (g.units || '') + '" placeholder="E.g. 12"></div><div class="f w2"><label for="gv">Volume ($)</label><input type="text" inputmode="numeric" id="gv" value="' + (g.volume ? money(g.volume) : '') + '" placeholder="E.g. $10,000,000"></div></div><div class="actions"><button class="btn" id="gb">Save Goals</button></div>';
    qs('#gv', m).onblur = function () { var n = Number(this.value.replace(/[$,\s]/g, '')); if (n) this.value = money(n); };
    qs('#gb', m).onclick = function () {
      var u = qs('#gu', m).value.replace(/[,\s]/g, ''), v = qs('#gv', m).value.replace(/[$,\s]/g, '');
      if ((u && !/^\d+$/.test(u)) || (v && !/^\d+(\.\d+)?$/.test(v))) { qs('#gx', m).innerHTML = '<div class="err">Enter whole numbers, like 12 units and $10,000,000.</div>'; return; }
      this.disabled = true;
      api('setGoals', { units: Number(u || 0), volume: Number(v || 0) }).then(function () { m.close(); toast('Goals saved.'); if (!location.hash || location.hash === '#/' ) dashView(); }).catch(function (e) { qs('#gb', m).disabled = false; qs('#gx', m).innerHTML = '<div class="err">' + h(e.message) + '</div>'; });
    };
  }).catch(function (e) { qs('#ge', m).innerHTML = '<div class="err">' + h(e.message) + '</div>'; });
}
function teamsSection(users) {
  var sec = qs('#teamsSec'); if (!sec) return;
  var agents = users.filter(function (u) { return rolesOf(u).indexOf('agent') >= 0 && u.active !== false; });
  api('listTeams').then(function (r) {
    var teams = r.teams || [];
    sec.innerHTML = '<div class="ush"><h2 id="us_team">Teams</h2><span class="ucount">' + teams.length + '</span><button class="ub" id="nt" style="margin-left:auto">+ New team</button></div>' +
      (teams.length ? '<div class="gb tbl"><table class="ttbl"><thead><tr><th>Team</th><th>Team Leader</th><th>Agents</th><th></th></tr></thead><tbody>' + teams.map(function (x) {
        return '<tr><td><b>' + h(x.name) + '</b></td><td>' + h(x.leaderName) + '</td><td>' + h(x.members.filter(function (p) { return p.id !== x.leaderId; }).map(function (p) { return p.name; }).join(', ') || '—') + '</td><td style="white-space:nowrap"><button class="link et" data-id="' + h(x.id) + '">Edit</button> <button class="link dt" data-id="' + h(x.id) + '">Delete</button></td></tr>';
      }).join('') + '</tbody></table></div>' : '<div class="card gb uempty">No teams yet. A Team Leader sees only their own team’s files and production, with no admin powers.</div>');
    var edit = function (x) {
      x = x || { name: '', leaderId: '', memberIds: [] };
      var other = {}; teams.forEach(function (o) { if (o.id !== x.id) o.memberIds.forEach(function (id) { other[id] = o.name; }); });
      var m = modal('<h2>' + (x.id ? 'Edit Team' : 'New Team') + '</h2><div id="te"></div><div class="fgrid"><div class="f w3"><label for="tn">Team name *</label><input type="text" id="tn" maxlength="60" value="' + h(x.name) + '"></div>' +
        '<div class="f w3"><label for="tl">Team Leader *</label><select id="tl"><option value="">Choose an agent</option>' + agents.map(function (u) { return '<option value="' + h(u.id) + '"' + (u.id === x.leaderId ? ' selected' : '') + '>' + h(uName(u)) + (other[u.id] ? ' (on ' + h(other[u.id]) + ')' : '') + '</option>'; }).join('') + '</select></div>' +
        '<div class="f w3"><label>Agents on the team</label><div class="tpick">' + agents.map(function (u) { return '<label><input type="checkbox" value="' + h(u.id) + '"' + (x.memberIds.indexOf(u.id) >= 0 && u.id !== x.leaderId ? ' checked' : '') + '> ' + h(uName(u)) + (other[u.id] ? ' <small>(moves from ' + h(other[u.id]) + ')</small>' : '') + '</label>'; }).join('') + '</div></div></div>' +
        '<div class="actions"><button class="btn" id="ts">Save Team</button></div>', true);
      var sync = function () { var l = qs('#tl', m).value; qsa('.tpick input', m).forEach(function (c) { c.disabled = c.value === l; if (c.value === l) c.checked = false; }); };
      qs('#tl', m).onchange = sync; sync();
      qs('#ts', m).onclick = function () {
        var nm = qs('#tn', m).value.trim(), l = qs('#tl', m).value, ids = qsa('.tpick input:checked', m).map(function (c) { return c.value; });
        if (!nm || !l) { qs('#te', m).innerHTML = '<div class="err">Enter a team name and choose the Team Leader.</div>'; return; }
        this.disabled = true;
        api('saveTeam', { id: x.id || undefined, name: nm, leaderId: l, memberIds: ids }).then(function () { m.close(); toast('Team saved.'); usersView(); }).catch(function (e) { qs('#ts', m).disabled = false; qs('#te', m).innerHTML = '<div class="err">' + h(e.message) + '</div>'; });
      };
    };
    qs('#nt', sec).onclick = function () { edit(); };
    qsa('.et', sec).forEach(function (b) { b.onclick = function () { edit(teams.filter(function (x) { return x.id === b.getAttribute('data-id'); })[0]); }; });
    qsa('.dt', sec).forEach(function (b) { b.onclick = function () { var x = teams.filter(function (y) { return y.id === b.getAttribute('data-id'); })[0];
      confirmModal('Delete team?', 'Delete <b>' + h(x.name) + '</b>? The agents and their files are not changed; ' + h(x.leaderName) + ' stops being a Team Leader.', 'Delete team', function () { return api('deleteTeam', { id: x.id }).then(function () { toast('Team deleted.'); usersView(); }); }); }; });
  }).catch(function (e) { sec.innerHTML = '<div class="err">' + h(e.message) + '</div>'; });
}

/* ---------------- router ---------------- */
function route() {
  NAVSEQ++; STALE.off();
  qsa('.modal').forEach(function (m) { m.remove(); }); document.body.style.overflow = '';
  var hs = location.hash.replace(/^#/, '') || '/';
  var mm = hs.match(/^\/t\/([A-Za-z0-9_-]+)/);
  if (mm) return txnView(mm[1], false);
  S.txn = null;
  if (hs === '/new') { if (canCreate()) return newView(''); toast('Creating transaction files is switched off for your account.', 1); location.hash = '#/'; return; }
  if (hs === '/account') return passwordView(false);
  if (hs === '/connections' && canCrm()) return window.TCMsg ? TCMsg.connectionsPage() : crmHome();
  if (hs === '/signatures' && canCrm()) return window.TCMsg && TCMsg.signaturesPage ? TCMsg.signaturesPage() : crmHome();
  var me = hs.match(/^\/ebooks(?:\/([a-z0-9]+))?\/?$/);
  if (!me) EB.data = null;   // fresh numbers every time the owner opens E-Books
  if ((me || /^\/mybooks\/?$/.test(hs)) && (canEbooks() || canMyEbooks())) { if (!canEbooks()) EB.mode = 'agent'; return ebView(me && me[1] || 'ledger'); }
  if (me || /^\/mybooks\/?$/.test(hs)) { location.hash = '#/'; return; }
  if (hs.indexOf('/crm/messages') === 0 && canCrm()) return window.TCMsg ? TCMsg.route(hs) : crmHome();
  if (hs.indexOf('/crm/campaigns') === 0 && canCrm()) return window.TCCamp ? TCCamp.route(hs) : crmHome();
  if (hs.indexOf('/crm/listing-alerts') === 0 && canCrm()) return window.TCListingAlertsUi ? TCListingAlertsUi.route(hs) : crmHome();
  var mc = hs.match(/^\/crm\/c\/([A-Za-z0-9_-]+)$/);
  if (mc && canCrm()) return clientView(mc[1]);
  if (/^\/crm\/?$/.test(hs) && canCrm()) { CRM_UI.remPick = ''; return crmHome(); }
  if (hs === '/crm/lenders' && canCrm() && S.crmLender) return lendersView();
  if (hs === '/review' && isAdmin()) return reviewView();
  var mr = hs.match(/^\/review\/([A-Za-z0-9_-]+)$/);
  if (mr && isAdmin() && S.batchReview) return batchReviewView(mr[1]);
  if (hs === '/users' && isAdmin()) return usersView();
  if (hs === '/archive' && isAdmin()) return archiveView();
  if (window.TCResources) { var routed = TCResources.route(hs); if (routed !== false) return routed; }
  return dashView();
}
function applyFeatures(d) { S.pingData = d || null; S.tcApi = !!(d && d.features && d.features.indexOf('tc') >= 0); S.crmApi = !!(d && d.features && d.features.indexOf('crm') >= 0); S.crmWsApi = !!(d && d.features && d.features.indexOf('crm_workspace') >= 0); S.crmTc = !!(d && d.features && d.features.indexOf('crm_tc') >= 0); S.crmLender = !!(d && d.features && d.features.indexOf('crm_lender') >= 0); S.crmLenderAll = !!(d && d.features && d.features.indexOf('crm_lender_all') >= 0); S.crmBday = !!(d && d.features && d.features.indexOf('crm_birthday') >= 0); S.batchReview = !!(d && d.features && d.features.indexOf('batch_review') >= 0); S.v150 = !!(d && d.features && d.features.indexOf('v150') >= 0); S.ebooks = !!(d && d.features && d.features.indexOf('ebooks') >= 0); S.myEbooks = !!(d && d.features && d.features.indexOf('my_ebooks') >= 0); S.msgApi = !!(d && d.features && d.features.indexOf('messaging') >= 0); S.largeUpload = !!(d && d.features && d.features.indexOf('large_upload') >= 0); }
/* Start-up with a session: ping and me go out together (one round trip instead of two). If this browser has the last
   user + features for this same session, the page draws at once from cached data (locked) while both are confirmed.
   An expired or disabled account gets AUTH back from the server and is signed out (that also clears the cache). */
function bootSignedIn(pingP) {
  var boot = BOOT.get(), meP = api('me');
  if (boot && !boot.user.mustChange) {
    applyFeatures(boot.feat); S.user = boot.user;
    route();
    Promise.all([pingP, meP]).then(function (r) {
      var feat = r[0] || boot.feat, u = r[1].user;
      var changed = JSON.stringify(u) !== JSON.stringify(boot.user) || JSON.stringify(feat) !== JSON.stringify(boot.feat);
      applyFeatures(feat); S.user = u; BOOT.set(u, feat);
      if (u.id !== boot.user.id) { LC.clear(); S.dash = null; S.txn = null; S.crm = null; }
      if (changed || u.mustChange) render();
    }).catch(function (e) { if (e.code !== 'AUTH') { signOutLocal(); loginView(e.message); } });
    return;
  }
  $app.innerHTML = '<div class="loading"><span class="spin"></span>Loading…</div>';
  return Promise.all([pingP, meP]).then(function (r) {
    applyFeatures(r[0]); S.user = r[1].user; BOOT.set(r[1].user, r[0]); render();
  }).catch(function (e) { if (e.code !== 'AUTH') { signOutLocal(); loginView(e.message); } });
}
function render() {
  if (window.TCMsg && TCMsg.publicHash()) return TCMsg.publicRoute();
  if (S.tcApi === undefined) {   // feature detection: TC (1.3.0+) and CRM (1.4.0+) only when the backend says it has them
    S.tcApi = false;
    var pingP = api('ping').then(function (d) { return d; }, function () { return null; });
    if (S.token && !S.user) return bootSignedIn(pingP);
    return pingP.then(function (d) { applyFeatures(d); }).then(render);
  }
  if (!S.token) return loginView();
  if (!S.user) {
    $app.innerHTML = '<div class="loading"><span class="spin"></span>Loading…</div>';
    return api('me').then(function (d) { S.user = d.user; BOOT.set(d.user, S.pingData); render(); }).catch(function (e) { if (e.code !== 'AUTH') { signOutLocal(); loginView(e.message); } });
  }
  if (S.user.mustChange) return passwordView(true);
  route();
}
window.addEventListener('hashchange', function () { if (S.user && !S.user.mustChange) route(); });
if (DEMO) sessionStorage.setItem('tc_demo', '1');
S.token = sessionStorage.getItem('tc_t') || getCookie('enesma_sso') || (function () { try { return localStorage.getItem('enesma_sso') || ''; } catch (e) { return ''; } })() || '';
if (S.token) storeToken(S.token);
try { localStorage.removeItem('tc_t'); } catch (e) { }
refreshDeviceToken();
window.TCApp = { api: api, modal: modal, h: h, qs: qs, qsa: qsa, toast: toast, uName: uName, bytesToB64: bytesToB64, loadPdfLib: loadPdfLib, isAdmin: isAdmin, refresh: refresh, ebAfter: ebAfter, S: S, page: page, loading: loading, failView: failView, confirmModal: confirmModal, cName: cName, fmtTs: fmtTs, canCrm: canCrm, feedModal: feedModal, crmScope: crmScope, crmWsBar: crmWsBar, wireCrmWs: wireCrmWs, get DEMO() { return DEMO; } };
render();
})();

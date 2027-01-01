/* Trusted-device token: cookie first, localStorage fallback, cookie re-sync. */
'use strict';
const fs = require('fs');
const path = require('path');
const assert = require('assert');
const vm = require('vm');

const ROOT = path.join(__dirname, '..');
const FILES = [
  'transactions/app.js',
  'openhouse/app.js',
  'esign/app.js',
  'hub/auth.js'
];

function extractFunction(src, name) {
  const re = new RegExp('function ' + name + '\\s*\\(');
  const m = re.exec(src);
  assert.ok(m, 'missing function ' + name);
  const start = m.index;
  const brace = src.indexOf('{', start);
  let depth = 0;
  for (let i = brace; i < src.length; i++) {
    if (src[i] === '{') depth++;
    else if (src[i] === '}') {
      depth--;
      if (depth === 0) return src.slice(start, i + 1);
    }
  }
  throw new Error('unclosed function ' + name);
}

function makeEnv(opts) {
  opts = opts || {};
  const jar = Object.assign({}, opts.cookies || {});
  const store = Object.assign({}, opts.store || {});
  const writes = [];
  const document = {};
  Object.defineProperty(document, 'cookie', {
    get: function () {
      return Object.keys(jar).map(function (k) { return k + '=' + jar[k]; }).join('; ');
    },
    set: function (raw) {
      writes.push(String(raw));
      const first = String(raw).split(';')[0];
      const eq = first.indexOf('=');
      const name = first.slice(0, eq).trim();
      const value = first.slice(eq + 1);
      const maxAge = /(?:^|;)\s*Max-Age=(\d+)/i.exec(String(raw));
      if (maxAge && maxAge[1] === '0') delete jar[name];
      else jar[name] = value;
    }
  });
  const localStorage = {
    getItem: function (k) {
      if (opts.throwRead) throw new Error('blocked');
      return Object.prototype.hasOwnProperty.call(store, k) ? store[k] : null;
    },
    setItem: function (k, v) {
      if (opts.throwWrite) throw new Error('blocked');
      store[k] = String(v);
    },
    removeItem: function (k) { delete store[k]; }
  };
  return {
    jar: jar,
    store: store,
    writes: writes,
    sandbox: {
      document: document,
      localStorage: localStorage,
      location: { hostname: 'localhost', protocol: 'http:' },
      encodeURIComponent: encodeURIComponent,
      decodeURIComponent: decodeURIComponent
    }
  };
}

function loadHelpers(file, env) {
  const src = fs.readFileSync(path.join(ROOT, file), 'utf8');
  const ttl = src.match(/var DEVICE_TOKEN_TTL = [^;]+;/);
  assert.ok(ttl, file + ' missing DEVICE_TOKEN_TTL');
  const code = [
    ttl[0],
    extractFunction(src, 'cookieDomain'),
    extractFunction(src, 'getCookie'),
    extractFunction(src, 'setCookie'),
    extractFunction(src, 'getDeviceToken'),
    extractFunction(src, 'saveDeviceToken'),
    extractFunction(src, 'refreshDeviceToken'),
    'this.getDeviceToken = getDeviceToken;',
    'this.saveDeviceToken = saveDeviceToken;',
    'this.refreshDeviceToken = refreshDeviceToken;',
    'this.getCookie = getCookie;'
  ].join('\n');
  vm.runInNewContext(code, env.sandbox);
  return env.sandbox;
}

FILES.forEach(function (file) {
  const src = fs.readFileSync(path.join(ROOT, file), 'utf8');
  assert.ok(src.indexOf('function getDeviceToken()') >= 0, file + ' missing getDeviceToken');
  assert.ok(src.indexOf('function saveDeviceToken(tok)') >= 0, file + ' missing saveDeviceToken');
  assert.ok(src.indexOf("localStorage.getItem('enesma_dt')") >= 0, file + ' missing localStorage fallback');
  assert.ok(src.indexOf("localStorage.setItem('enesma_dt', tok)") >= 0, file + ' missing localStorage save');
  assert.ok(src.indexOf("getCookie('enesma_dt')") >= 0, file + ' getDeviceToken should read the cookie first');
  assert.ok(!/deviceToken:\s*getCookie\('enesma_dt'\)/.test(src), file + ' login still reads only the cookie');
  if (file !== 'hub/auth.js') {
    assert.ok(src.indexOf('deviceToken: getDeviceToken()') >= 0, file + ' login should send getDeviceToken()');
  }
  assert.ok(src.indexOf('saveDeviceToken(d.deviceToken)') >= 0, file + ' finishLogin should save d.deviceToken');
});

const tc = fs.readFileSync(path.join(ROOT, 'transactions/app.js'), 'utf8');
const oh = fs.readFileSync(path.join(ROOT, 'openhouse/app.js'), 'utf8');
const hub = fs.readFileSync(path.join(ROOT, 'hub/auth.js'), 'utf8');
assert.ok(/function signOutLocal\(\) \{[^}]*\}/.test(tc) && tc.slice(tc.indexOf('function signOutLocal'), tc.indexOf('function signOutLocal') + 220).indexOf('enesma_dt') < 0, 'TC signOutLocal must keep enesma_dt');
assert.ok(oh.slice(oh.indexOf('function signOutLocal'), oh.indexOf('function signOutLocal') + 180).indexOf('enesma_dt') < 0, 'Open House signOutLocal must keep enesma_dt');
assert.ok(hub.slice(hub.indexOf('function signOut'), hub.indexOf('function signOut') + 420).indexOf('enesma_dt') < 0, 'Hub signOut must keep enesma_dt');
assert.ok(tc.indexOf('refreshDeviceToken();') >= 0, 'TC boot should refresh the device token');

FILES.forEach(function (file) {
  const saved = makeEnv();
  const api = loadHelpers(file, saved);
  api.saveDeviceToken('trust-iphone-1');
  assert.strictEqual(saved.store.enesma_dt, 'trust-iphone-1', file + ' saveDeviceToken writes localStorage');
  assert.strictEqual(api.getCookie('enesma_dt'), 'trust-iphone-1', file + ' saveDeviceToken writes the cookie');
  assert.ok(saved.writes.some(function (w) { return /enesma_dt=trust-iphone-1/.test(w) && /Max-Age=7776000/.test(w); }), file + ' cookie TTL is 90 days');

  const missingCookie = makeEnv({ store: { enesma_dt: 'trust-iphone-2' } });
  const fallback = loadHelpers(file, missingCookie);
  assert.strictEqual(fallback.getCookie('enesma_dt'), '', file + ' starts with no cookie');
  assert.strictEqual(fallback.getDeviceToken(), 'trust-iphone-2', file + ' falls back to localStorage');
  assert.strictEqual(fallback.getCookie('enesma_dt'), 'trust-iphone-2', file + ' re-syncs the cookie from localStorage');

  const cookieOnly = makeEnv({ cookies: { enesma_dt: 'trust-cookie' } });
  const fromCookie = loadHelpers(file, cookieOnly);
  assert.strictEqual(fromCookie.getDeviceToken(), 'trust-cookie', file + ' prefers the cookie');
  fromCookie.refreshDeviceToken();
  assert.strictEqual(cookieOnly.store.enesma_dt, 'trust-cookie', file + ' refresh copies the cookie into localStorage');

  const blocked = makeEnv({ cookies: { enesma_dt: 'trust-cookie' }, throwRead: true, throwWrite: true });
  const safe = loadHelpers(file, blocked);
  assert.strictEqual(safe.getDeviceToken(), 'trust-cookie', file + ' still reads the cookie when localStorage throws');
  safe.saveDeviceToken('trust-cookie');
  assert.strictEqual(safe.getCookie('enesma_dt'), 'trust-cookie', file + ' still writes the cookie when localStorage throws');
});

FILES.forEach(function (file) {
  const src = fs.readFileSync(path.join(ROOT, file), 'utf8');
  assert.ok(src.indexOf('SESSION_TOKEN_TTL = 30 * 24 * 60 * 60') >= 0, file + ' should define 30-day SESSION_TOKEN_TTL');
  assert.ok(src.indexOf("localStorage.getItem('enesma_sso')") >= 0, file + ' should fall back to localStorage enesma_sso');
  assert.ok(src.indexOf("localStorage.setItem('enesma_sso'") >= 0, file + ' should back up enesma_sso in localStorage');
});
console.log('transactions/device-token.test.js: all checks passed');

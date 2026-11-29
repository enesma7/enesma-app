/**
 * ENESMA Transaction Center: speed layer (perf 1.0). NEW FILE. It must be the LAST file in the project (below Code.gs,
 * Crm.gs, Cda.gs, Messaging.gs and every other file). It edits no other file. It wraps a few Code.gs / Crm.gs / Messaging.gs
 * functions when the project loads. If it ever loads before them it does nothing (ping then lacks 'perf_cache').
 *
 * What it does:
 *  1. One-time setup checks: msgReady_ (9 Messaging sheet header checks) and crmEnsureSpouseCols_ run once per schema,
 *     with a CacheService flag (6 h), instead of on every request. sheet_() skips its per-read column-count check once a
 *     tab is known to be wide enough, and reuses the Sheet object within one request.
 *  2. Read cache: for a short allowlist of read-only actions (dashboard, getTransaction, crmBoot ...), whole-table reads of
 *     non-secret tables come from CacheService (60 s) instead of the sheet.
 *     Data-safety rules:
 *     - Every table has a generation key. A write action (anything that is not a read action) flushes the sheet and
 *       bumps every generation when it finishes, so the next read is fresh. update_ / insert_ also mark their table.
 *     - A row that came from the cache is never written. update_ on a cached row re-reads the table from the sheet,
 *       applies the patch to the fresh row and writes that. autoExpire_ re-reads and re-checks the fresh row first.
 *       The Company Lenders sync inside msgBoot always reads the sheet.
 *     - Write actions never use the cache at all (they read the sheet, under the script lock, as before).
 *     - Users.passHash is never put in the cache. Sessions, MsgConnectors (secrets), CRM_Feeds, TrustedDevices,
 *       E-Books, CDA and Audit are never cached.
 *  3. Session lookup: for those read actions, the token-to-session lookup is cached for at most 60 s. Logout, password
 *     changes, sign-in and every other write bump the Sessions generation, which ends every cached lookup at once.
 *     The user's row (active / roles) is still checked on every call, and disabling a user is a write that refreshes it,
 *     so a disabled user is refused on the very next call.
 *     Edits typed straight into the spreadsheet show up within 60 s.
 */
var PERF_ = (function () {
  var G = (typeof globalThis !== 'undefined') ? globalThis : this;
  var need = ['handle_', 'table_', 'sheet_', 'update_', 'insert_', 'authenticate_', 'get_', 'tokenHash_', 'fail_'];
  for (var i = 0; i < need.length; i++) if (typeof G[need[i]] !== 'function') return { active: false };
  if (typeof TABLES === 'undefined' || typeof ACTIONS === 'undefined') return { active: false };

  var P = {
    active: true, version: '1.0', req: null,
    TTL: 60, SESS_TTL: 60, FLAG_TTL: 21600, CHUNK: 45000, MAX_JSON: 1800000,
    orig: { handle_: handle_, table_: table_, sheet_: sheet_, update_: update_, insert_: insert_, authenticate_: authenticate_ },
    // Read-only actions whose table reads may come from the cache. Everything else reads the sheet.
    CACHE_ACTIONS: { me: 1, dashboard: 1, getTransaction: 1, cdaGet: 1, search: 1, listPeople: 1, crmBoot: 1, crmGetClient: 1, msgBoot: 1, msgClient: 1 },
    // Actions after which nothing needs invalidating (pure reads). Any other action bumps every generation when it ends.
    NO_BUMP: { ping: 1, publicAgents: 1 },
    CACHE_TABLES: { Users: 1, Transactions: 1, Items: 1, Documents: 1, Notes: 1, Teams: 1, Goals: 1, CRM_Clients: 1, CRM_Reminders: 1, CRM_Groups: 1, CRM_Lenders: 1, CRM_Notes: 1, MsgTemplates: 1, MsgBlueprints: 1, MsgSignatures: 1, MsgClients: 1, MsgLogs: 1 },
    STRIP: { Users: { passHash: 1 } }
  };
  var GEN_TABLES = Object.keys(P.CACHE_TABLES).concat(['Sessions']);

  function cache() { try { return CacheService.getScriptCache(); } catch (e) { return null; } }
  function gk(n) { return 'tcp:g:' + n; }
  function newGen() { return Date.now().toString(36) + Utilities.getUuid().replace(/-/g, '').slice(0, 10); }
  function strHash(s) { var h = 5381, j; for (j = 0; j < s.length; j++) h = ((h << 5) + h + s.charCodeAt(j)) | 0; return (h >>> 0).toString(36) + '.' + s.length; }
  function isRead(action) {
    return !!(P.NO_BUMP[action] || (typeof READ_ACTIONS !== 'undefined' && READ_ACTIONS[action]) ||
      (typeof CRM_READ_ACTIONS !== 'undefined' && CRM_READ_ACTIONS[action]) || (typeof MSG_READ_ACTIONS !== 'undefined' && MSG_READ_ACTIONS[action]));
  }
  function flush() { try { SpreadsheetApp.flush(); } catch (e) { } }

  /* ---------- generations ---------- */
  P.gens = function () {
    var r = P.req;
    if (r && r.gens) return r.gens;
    var c = cache(), got = {}, out = {}, miss = {}, any = false;
    if (c) try { got = c.getAll(GEN_TABLES.map(gk)) || {}; } catch (e) { got = {}; }
    GEN_TABLES.forEach(function (n) { var g = got[gk(n)]; if (!g) { g = newGen(); miss[gk(n)] = g; any = true; } out[n] = g; });
    if (c && any) try { c.putAll(miss, P.FLAG_TTL); } catch (e) { }
    if (r) r.gens = out;
    return out;
  };
  P.bump = function (names) {
    names = names.filter(function (n) { return GEN_TABLES.indexOf(n) >= 0; });
    if (!names.length) return;
    var c = cache(), m = {};
    names.forEach(function (n) { m[gk(n)] = newGen(); });
    if (c) {
      try { c.putAll(m, P.FLAG_TTL); }
      catch (e) { try { c.removeAll(Object.keys(m)); } catch (e2) { } }
    }
    if (P.req && P.req.gens) names.forEach(function (n) { P.req.gens[n] = m[gk(n)]; });
  };
  P.bumpAll = function () { P.bump(GEN_TABLES.slice()); };
  P.dirty = function (name) {
    if (GEN_TABLES.indexOf(name) < 0) return;
    if (P.req) { P.req.dirty[name] = 1; return; }
    flush(); P.bump([name]);   // trigger / editor run: no request end to wait for
  };

  /* ---------- table snapshots ---------- */
  function tk(n, g) { return 'tcp:t:' + n + ':' + g; }
  function mark(rows) { rows.forEach(function (o) { Object.defineProperty(o, '_pc', { value: true, enumerable: false, configurable: true, writable: true }); }); }
  P.getTbl = function (n) {
    var c = cache(); if (!c) return null;
    var k = tk(n, P.gens()[n]), head, json, j;
    try { head = c.get(k); } catch (e) { return null; }
    if (!head) return null;
    if (head.indexOf('#chunks:') === 0) {
      var cnt = Number(head.slice(8)), keys = [], got, parts = [];
      for (j = 0; j < cnt; j++) keys.push(k + ':' + j);
      try { got = c.getAll(keys) || {}; } catch (e) { return null; }
      for (j = 0; j < cnt; j++) { if (typeof got[keys[j]] !== 'string') return null; parts.push(got[keys[j]]); }
      json = parts.join('');
    } else json = head;
    var rows;
    try { rows = JSON.parse(json); } catch (e) { return null; }
    if (!Array.isArray(rows)) return null;
    var index = {};
    rows.forEach(function (o, idx) { if (o && o.id) index[o.id] = idx; });
    mark(rows);
    return { rows: rows, index: index, fromCache: true };
  };
  P.putTbl = function (n, t, g) {
    var c = cache(); if (!c || !t || !t.rows) return;
    var strip = P.STRIP[n] || {};
    var rows = t.rows.map(function (o) { var x = {}, key; for (key in o) if (Object.prototype.hasOwnProperty.call(o, key) && !strip[key]) x[key] = o[key]; return x; });
    var json = JSON.stringify(rows);
    if (json.length > P.MAX_JSON) return;
    var k = tk(n, g), m = {}, j;
    if (json.length <= P.CHUNK) m[k] = json;
    else {
      var cnt = Math.ceil(json.length / P.CHUNK);
      for (j = 0; j < cnt; j++) m[k + ':' + j] = json.substr(j * P.CHUNK, P.CHUNK);
      m[k] = '#chunks:' + cnt;
    }
    try { c.putAll(m, P.TTL); } catch (e) { }
  };
  /** From here on this request reads the sheet only, and drops what it took from the cache. */
  P.dropCached = function () {
    if (P.req) P.req.read = false;
    var cc = (typeof CTX !== 'undefined' && CTX && CTX.cache) || {};
    Object.keys(cc).forEach(function (n) { if (cc[n] && cc[n].fromCache) delete cc[n]; });
  };

  /* ---------- flags (one-time checks) ---------- */
  function flags() {
    var r = P.req || {};
    if (r.flags) return r.flags;
    var c = cache(), v = null;
    if (c) try { v = JSON.parse(c.get('tcp:flags') || 'null'); } catch (e) { v = null; }
    r.flags = (v && typeof v === 'object') ? v : {};
    return r.flags;
  }
  function hasFlag(k) { return !!flags()[k]; }
  function setFlag(k) {
    var f = flags(); f[k] = 1;
    var c = cache(); if (c) try { c.put('tcp:flags', JSON.stringify(f), P.FLAG_TTL); } catch (e) { }
  }

  /* ---------- wrappers ---------- */
  handle_ = function (body) {
    var action = String((body && body.action) || '');
    var prev = P.req;
    P.req = { action: action, read: !!P.CACHE_ACTIONS[action], dirty: {}, gens: null, flags: null };
    try { return P.orig.handle_(body); }
    finally {
      try {
        var d = Object.keys(P.req.dirty);
        if (!isRead(action)) { flush(); P.bumpAll(); }
        else if (d.length) { flush(); P.bump(d); }
      } catch (e) { console.warn('perf bump: ' + (e && e.message)); }
      P.req = prev;
    }
  };

  table_ = function (name) {
    var cc = (typeof CTX !== 'undefined' && CTX && CTX.cache) || null;
    if (cc && cc[name]) return cc[name];
    var r = P.req, use = !!(r && r.read && cc && P.CACHE_TABLES[name]);
    var g = null;
    if (use) {
      g = P.gens()[name];   // read the generation BEFORE the sheet
      var hit = P.getTbl(name);
      if (hit) { cc[name] = hit; return hit; }
    }
    var t = P.orig.table_(name);
    if (use && t && !t.fromCache) P.putTbl(name, t, g);
    return t;
  };

  sheet_ = function (name) {
    var memo = (typeof CTX !== 'undefined' && CTX) ? (CTX._perfSheets = CTX._perfSheets || {}) : null;
    if (memo && memo[name]) return memo[name];
    var cols = TABLES[name], fk = 'cols:' + name + ':' + (cols ? cols.length : 0), sh = null;
    if (cols && hasFlag(fk)) sh = ss_().getSheetByName(name);
    if (!sh) {
      sh = P.orig.sheet_(name);   // creates the tab / adds columns when needed, as before
      if (cols) setFlag(fk);
    }
    if (memo) memo[name] = sh;
    return sh;
  };

  update_ = function (name, o, patch) {
    if (o && o._pc) {
      // Never write a cached row: re-read the table from the sheet and patch the fresh row.
      P.dropCached();
      if (!o.id) fail_('Please refresh and try again.', 'CONFLICT');
      var fresh = get_(name, o.id);
      if (!fresh) fail_('That record changed. Please refresh and try again.', 'CONFLICT');
      P.orig.update_(name, fresh, patch);
      var key; for (key in fresh) if (Object.prototype.hasOwnProperty.call(fresh, key)) o[key] = fresh[key];
      delete o._pc;
      P.dirty(name);
      return o;
    }
    var out = P.orig.update_(name, o, patch);
    P.dirty(name);
    return out;
  };

  insert_ = function (name, o) {
    var cc = (typeof CTX !== 'undefined' && CTX && CTX.cache) || {};
    if (cc[name] && cc[name].fromCache) delete cc[name];   // append to the fresh table, never a cached copy
    var out = P.orig.insert_(name, o);
    P.dirty(name);
    return out;
  };

  authenticate_ = function (token) {
    var r = P.req, c = (r && r.read) ? cache() : null;
    if (!c || !token || typeof token !== 'string' || token.length < 40) return P.orig.authenticate_(token);
    var k = 'tcp:s:' + P.gens().Sessions + ':' + tokenHash_(token), s = null;
    try { var v = c.get(k); if (v) s = JSON.parse(v); } catch (e) { s = null; }
    if (s && s.userId) {
      var now = Date.now(), idle = (typeof TC !== 'undefined' && TC.SESSION_IDLE_MS) || 8 * 3600000;
      // Anything that needs a decision or a write (expiry, idle, the 10-minute lastSeen refresh) goes to the sheet.
      if (Number(s.expiresAt) >= now && now - Number(s.lastSeen) <= 10 * 60 * 1000 && now - Number(s.lastSeen) <= idle) {
        var u = get_('Users', s.userId);
        if (!u || u.active !== '1') fail_('Account disabled.', 'AUTH');
        if (typeof CTX !== 'undefined' && CTX) CTX.session = null;   // only logout uses it, and logout is a write action (no cache)
        return u;
      }
    }
    var user = P.orig.authenticate_(token);
    var ses = (typeof CTX !== 'undefined' && CTX) ? CTX.session : null;
    if (ses && !(r.dirty && r.dirty.Sessions)) {
      try { c.put(k, JSON.stringify({ userId: ses.userId, expiresAt: ses.expiresAt, lastSeen: ses.lastSeen }), P.SESS_TTL); } catch (e) { }
    }
    return user;
  };

  if (typeof autoExpire_ === 'function') {
    P.orig.autoExpire_ = autoExpire_;
    autoExpire_ = function (t) {
      if (!t || !t._pc) return P.orig.autoExpire_(t);
      P.dropCached();
      var f = get_('Transactions', t.id);   // fresh row; autoExpire_ re-checks status and date on it
      if (!f) return;
      P.orig.autoExpire_(f);
      var key; for (key in f) if (Object.prototype.hasOwnProperty.call(f, key)) t[key] = f[key];
    };
  }

  if (typeof msgSyncCompanyLenders_ === 'function') {
    P.orig.msgSyncCompanyLenders_ = msgSyncCompanyLenders_;
    msgSyncCompanyLenders_ = function () {
      var r = P.req, before = r ? r.read : false;
      if (r) P.dropCached();   // the sync decides inserts from what it reads: sheet only
      try { return P.orig.msgSyncCompanyLenders_.apply(this, arguments); }
      finally { if (r) r.read = before; }
    };
  }

  if (typeof msgReady_ === 'function') {
    P.orig.msgReady_ = msgReady_;
    msgReady_ = function () {
      var r = P.req || {};
      if (r.msgReady) return;
      var sig = {};
      if (typeof MSG_TABLES_ !== 'undefined') Object.keys(MSG_TABLES_).forEach(function (n) { sig[n] = TABLES[n] || MSG_TABLES_[n]; });
      var fk = 'msgready:' + strHash(JSON.stringify(sig));
      if (!hasFlag(fk)) { P.orig.msgReady_.apply(this, arguments); setFlag(fk); }
      r.msgReady = true;
    };
  }

  if (typeof crmEnsureSpouseCols_ === 'function') {
    P.orig.crmEnsureSpouseCols_ = crmEnsureSpouseCols_;
    crmEnsureSpouseCols_ = function () {
      if (!TABLES.CRM_Clients) return P.orig.crmEnsureSpouseCols_.apply(this, arguments);
      if (typeof CRM_SPOUSE_COLS_ !== 'undefined') CRM_SPOUSE_COLS_.forEach(function (c) { if (TABLES.CRM_Clients.indexOf(c) < 0) TABLES.CRM_Clients.push(c); });
      var fk = 'spouse:' + TABLES.CRM_Clients.length;
      if (hasFlag(fk)) return;
      P.orig.crmEnsureSpouseCols_.apply(this, arguments);
      setFlag(fk);
    };
  }

  if (typeof ACTIONS.ping === 'function') {
    P.orig.ping = ACTIONS.ping;
    ACTIONS.ping = function (ctx) {
      var d = P.orig.ping(ctx);
      if (d && Array.isArray(d.features) && d.features.indexOf('perf_cache') < 0) d.features.push('perf_cache');
      return d;
    };
  }
  return P;
}).call(this);

/** Editor helper: forget every cached table, session lookup and setup flag (safe to run any time). */
function perfFlushCache() {
  if (!PERF_ || !PERF_.active) return 'Perf.gs is not active (is it the last file?)';
  PERF_.bumpAll();
  try { CacheService.getScriptCache().remove('tcp:flags'); } catch (e) { }
  return 'Cache cleared.';
}

/* CRM follow-ups sync to the connected Google account's primary calendar.
 * Run: node transactions/connections-backend/calendar-sync.test.js
 * Covers create, update, done, reopen, delete, existing follow-ups, no duplicates, and no client phone numbers.
 * A create after a missing event fails when the insert body has both id and iCalUID, and succeeds with the custom id and no iCalUID.
 */
'use strict';
var assert = require('assert');
var fs = require('fs');
var path = require('path');
var vm = require('vm');
var crypto = require('crypto');

var SECRET = 'test-hook-secret';
var SCOPE = 'openid email https://www.googleapis.com/auth/gmail.send https://www.googleapis.com/auth/calendar.events';
var RALPH_DUE = '2027-01-15T18:00:00.000Z'; // Friday Jan 15, 2027, 10:00 AM Pacific (PST)

function signed(buf) { return Array.from(buf, function (b) { return b > 127 ? b - 256 : b; }); }
function toBuf(v) {
  if (typeof v === 'string') return Buffer.from(v, 'utf8');
  return Buffer.from(Array.from(v, function (b) { return b & 255; }));
}
function makeUtilities() {
  function formatDate(date, zone, pattern) {
    var d = date instanceof Date ? date : new Date(date);
    var parts = {};
    new Intl.DateTimeFormat('en-US', { timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' }).formatToParts(d).forEach(function (p) { parts[p.type] = p.value; });
    if (parts.hour === '24') parts.hour = '00';
    var map = { yyyy: parts.year, MM: parts.month, dd: parts.day, HH: parts.hour, mm: parts.minute, ss: parts.second };
    var out = '', i = 0;
    while (i < pattern.length) {
      if (pattern.charAt(i) === "'") {
        i++;
        if (pattern.charAt(i) === "'") { out += "'"; i++; continue; }
        while (i < pattern.length && pattern.charAt(i) !== "'") out += pattern.charAt(i++);
        i++;
        continue;
      }
      var tok, matched = false;
      for (var t = 0; t < 6; t++) {
        tok = ['yyyy', 'MM', 'dd', 'HH', 'mm', 'ss'][t];
        if (pattern.substr(i, tok.length) === tok) { out += map[tok]; i += tok.length; matched = true; break; }
      }
      if (!matched) out += pattern.charAt(i++);
    }
    return out;
  }
  return {
    Charset: { UTF_8: 'UTF_8' },
    DigestAlgorithm: { SHA_256: 'SHA_256' },
    computeDigest: function (alg, value) { return signed(crypto.createHash('sha256').update(String(value), 'utf8').digest()); },
    computeHmacSha256Signature: function (value, key) { return signed(crypto.createHmac('sha256', String(key)).update(String(value), 'utf8').digest()); },
    base64EncodeWebSafe: function (bytes) { return toBuf(bytes).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); },
    formatDate: formatDate
  };
}
function makeProps(seed) {
  var store = Object.assign({}, seed || {});
  return {
    getProperty: function (k) { return store[k] == null ? null : String(store[k]); },
    setProperty: function (k, v) { store[k] = String(v); },
    deleteProperty: function (k) { delete store[k]; },
    getProperties: function () { var o = {}, k; for (k in store) if (Object.prototype.hasOwnProperty.call(store, k)) o[k] = String(store[k]); return o; }
  };
}
function makeCache() {
  var box = {};
  return { get: function (k) { return box[k] == null ? null : box[k]; }, put: function (k, v) { box[k] = String(v); }, remove: function (k) { delete box[k]; } };
}

var bridge = { tc: null };
var E = {
  console: console, bridge: bridge, calendars: {}, bearers: [], urls: [], inserts: [], failPatch: 0, revoked: [],
  ACTIONS: {}, PUBLIC_ACTIONS: {}, READ_ACTIONS: {},
  Utilities: makeUtilities(),
  CacheService: { getScriptCache: function () { return E.cache; } }
};
E.cache = makeCache();
E.props = makeProps({ CDA_HOOK_SECRET: SECRET, GOOGLE_CLIENT_ID: 'demo-client', GOOGLE_CLIENT_SECRET: 'demo-secret' });
vm.createContext(E);
vm.runInContext([
  'function fail_(msg, code) { var e = new Error(msg); e.code = code || ""; throw e; }',
  'function props_() { return Eprops; }',
  'function prop_(k) { if (k === "GOOGLE_CLIENT_ID") return "demo-client"; if (k === "GOOGLE_CLIENT_SECRET") return "demo-secret"; return props_().getProperty(k); }',
  'function email_(v) { return String(v || "").trim().toLowerCase(); }',
  'function gmailRec_(id) {',
  '  if (id === "U1") return { email: "enrique@enesmabroker.com", rt: "rt-enrique", scope: ESCOPE, error: "" };',
  '  if (id === "U2") return { email: "agent@enesmarealty.com", rt: "rt-agent", scope: ESCOPE, error: "" };',
  '  return null;',
  '}',
  'function gmailSave_() {}',
  'function postForm_(url, payload) {',
  '  if (String(url).indexOf("oauth2.googleapis.com/token") >= 0) return { code: 200, json: { access_token: "at-" + payload.refresh_token, expires_in: 3600 } };',
  '  return { code: 404, json: {} };',
  '}',
  'function oauthRedirect_() { return "https://app.enesmarealty.com/esign/"; }',
  'function nowIso_() { return new Date().toISOString(); }',
  'function audit_() {}',
  'function randomToken_() { return "state"; }',
  'function tcCall_(payload) { return bridge.tc(payload); }',
  'function obRevokeEsign_(id) { revoked.push(id); return { ok: true }; }',
  'var UrlFetchApp = { fetch: function (url, opt) {',
  '  opt = opt || {};',
  '  var method = String(opt.method || "get").toLowerCase();',
  '  var auth = (opt.headers && opt.headers.Authorization) || "";',
  '  bearers.push(auth); urls.push(String(url));',
  '  var token = auth.replace(/^Bearer /, "");',
  '  if (!calendars[token]) calendars[token] = {};',
  '  var bucket = calendars[token];',
  '  if (failPatch > 0 && method === "patch") { failPatch--; return { getResponseCode: function () { return 500; }, getContentText: function () { return "{\\"error\\":\\"no\\"}"; } }; }',
  '  if (method === "get" && url.indexOf("privateExtendedProperty") >= 0) {',
  '    var items = []; Object.keys(bucket).forEach(function (id) { items.push(bucket[id]); });',
  '    return { getResponseCode: function () { return 200; }, getContentText: function () { return JSON.stringify({ items: items }); } };',
  '  }',
  '  var m = /\\/events\\/([^?]+)/.exec(url);',
  '  if (m && method === "patch") {',
  '    var id = decodeURIComponent(m[1]);',
  '    if (!bucket[id]) return { getResponseCode: function () { return 404; }, getContentText: function () { return "{}"; } };',
  '    var body = JSON.parse(opt.payload); bucket[id] = Object.assign({}, bucket[id], body, { id: id });',
  '    return { getResponseCode: function () { return 200; }, getContentText: function () { return JSON.stringify(bucket[id]); } };',
  '  }',
  '  if (m && method === "delete") {',
  '    var idd = decodeURIComponent(m[1]), existed = !!bucket[idd]; delete bucket[idd];',
  '    return { getResponseCode: function () { return existed ? 204 : 404; }, getContentText: function () { return ""; } };',
  '  }',
  '  if (method === "post" && /\\/events\\?/.test(url)) {',
  '    var created = JSON.parse(opt.payload);',
  '    inserts.push(created);',
  '    var hasUid = Object.prototype.hasOwnProperty.call(created, "iCalUID");',
  '    if (!created.id || hasUid) return { getResponseCode: function () { return 400; }, getContentText: function () { return "{\\"error\\":{\\"message\\":\\"Invalid resource id value.\\"}}"; } };',
  '    if (bucket[created.id]) return { getResponseCode: function () { return 409; }, getContentText: function () { return "{\\"error\\":\\"duplicate\\"}"; } };',
  '    bucket[created.id] = created;',
  '    return { getResponseCode: function () { return 200; }, getContentText: function () { return JSON.stringify(created); } };',
  '  }',
  '  return { getResponseCode: function () { return 404; }, getContentText: function () { return "{}"; } };',
  '} };'
].join('\n'), E, { filename: 'esign-prelude.js' });
E.Eprops = E.props;
E.ESCOPE = SCOPE;
E.revoked = E.revoked;
vm.runInContext(fs.readFileSync(path.join(__dirname, '../../esign/connections-backend/GoogleConnect.gs'), 'utf8'), E, { filename: 'GoogleConnect.gs' });

var triggers = [];
var T = {
  console: console, ACTIONS: {}, PUBLIC_ACTIONS: {}, READ_ACTIONS: {}, CRM_ACTIONS: {},
  Utilities: makeUtilities(), tables: { CRM_Reminders: [], CRM_Clients: [], AgentConn: [] }, triggers: triggers,
  CacheService: { getScriptCache: function () { return makeCache(); } }
};
T.props = makeProps({ CDA_HOOK_SECRET: SECRET, ESIGN_API_URL: 'https://esign.test/exec' });
vm.createContext(T);
vm.runInContext([
  'function fail_(msg, code) { var e = new Error(msg); e.code = code || ""; throw e; }',
  'function props_() { return Tprops; }',
  'function all_(name) { return (tables[name] || []).slice(); }',
  'function get_(name, id) { var rows = tables[name] || [], i; for (i = 0; i < rows.length; i++) if (rows[i].id === id) return rows[i]; return null; }',
  'function insert_(name, row) { var copy = {}; Object.keys(row || {}).forEach(function (k) { copy[k] = row[k]; }); if (!copy.id) copy.id = "N" + (tables[name].length + 1); (tables[name] = tables[name] || []).push(copy); return copy; }',
  'function update_(name, row, patch) { var cur = get_(name, row.id); if (!cur) return null; Object.keys(patch || {}).forEach(function (k) { cur[k] = patch[k]; }); return cur; }',
  'CRM_ACTIONS.crmBoot = function () { return { clients: [], reminders: [], feed: { active: false } }; };',
  'ACTIONS.connList = function () { return { calendarFeed: { connected: false } }; };',
  'ACTIONS.ping = function () { return { features: ["crm"] }; };',
  'function doGet() { return { getContent: function () { return "BEGIN:VCALENDAR\\r\\nVERSION:2.0\\r\\nX-WR-CALNAME:CRM follow-ups · Enrique Esparza\\r\\nBEGIN:VEVENT\\r\\nSUMMARY:Follow up: Ralph Llagas\\r\\nDESCRIPTION:Call Ralph Llagas\\\\nPhone: 951-555-0142\\\\nOpen in CRM: https://app.enesmarealty.com/transactions/#/crm/c/C9\\r\\nEND:VEVENT\\r\\nEND:VCALENDAR"; } }; }',
  'var ContentService = { MimeType: { ICAL: "text/calendar" }, createTextOutput: function (s) { return { getContent: function () { return s; }, setMimeType: function () { return this; } }; } };',
  'var ScriptApp = { newTrigger: function (fn) { var b = { timeBased: function () { return b; }, after: function () { return b; }, create: function () { triggers.push(fn); return { fn: fn }; } }; return b; } };',
  'var UrlFetchApp = { fetch: function () { return { getResponseCode: function () { return 404; }, getContentText: function () { return "{}"; } }; } };',
  'tables.CRM_Clients.push({ id: "C9", ownerId: "U1", firstName: "Ralph", lastName: "Llagas", phone: "951-555-0142", spousePhone: "951-555-0199" });',
  'tables.CRM_Clients.push({ id: "C2", ownerId: "U2", firstName: "Mina", lastName: "Cole", phone: "909-555-0100", spousePhone: "" });'
].join('\n'), T, { filename: 'tc-prelude.js' });
T.Tprops = T.props;
vm.runInContext(fs.readFileSync(path.join(__dirname, 'CalendarSync.gs'), 'utf8'), T, { filename: 'CalendarSync.gs' });

bridge.tc = function (payload) {
  var fn = T.ACTIONS[payload.action];
  if (typeof fn !== 'function') return { ok: false, error: 'missing ' + payload.action };
  try { return { ok: true, data: fn({ body: payload, user: null }) }; }
  catch (e) { return { ok: false, error: e.message, code: e.code }; }
};
T.UrlFetchApp.fetch = function (url, opt) {
  var body = JSON.parse(opt.payload);
  try {
    var data = E.ACTIONS.calSyncHook({ body: body });
    return { getResponseCode: function () { return 200; }, getContentText: function () { return JSON.stringify({ ok: true, data: data }); } };
  } catch (e) {
    return { getResponseCode: function () { return 200; }, getContentText: function () { return JSON.stringify({ ok: false, error: e.message, code: e.code }); } };
  }
};

function bucket(token) { return E.calendars[token] || {}; }
function eventBlob(token) { return JSON.stringify(bucket(token)); }
function assertNoPhone(blob, label) {
  assert.ok(!/Phone\s*:/i.test(blob), label + ' still has a Phone: line: ' + blob);
  ['951-555-0142', '9515550142', '951-555-0199', '9515550199', '909-555-0100', '9095550100'].forEach(function (p) {
    assert.ok(blob.indexOf(p) < 0, label + ' includes phone ' + p);
  });
}

/* Existing follow-up, saved before Google was connected: Ralph Llagas, Fri Jan 15, 2027, 10:00 AM Pacific. */
T.tables.CRM_Reminders.push({ id: 'RLLAGAS', ownerId: 'U1', clientId: 'C9', dueAt: RALPH_DUE, note: 'Call Ralph Llagas', done: '', deleted: '' });
var boot = T.CRM_ACTIONS.crmBoot({ user: { id: 'U1' }, body: {} });
assert.strictEqual(boot.googleCalendar.connected, false);
assert.ok(T.triggers.length >= 1, 'opening the CRM schedules a sync of existing follow-ups');
T.calSyncTick_();
var enrique = bucket('at-rt-enrique');
var ralphId = T.calEventId_('RLLAGAS');
assert.ok(enrique[ralphId], 'existing follow-up is created on the connected primary calendar');
assert.strictEqual(enrique[ralphId].id, ralphId);
assert.strictEqual(Object.prototype.hasOwnProperty.call(enrique[ralphId], 'iCalUID'), false, 'create after a missing event sends the custom id and no iCalUID');
assert.ok(E.inserts.some(function (body) { return body.id === ralphId && !Object.prototype.hasOwnProperty.call(body, 'iCalUID'); }), 'insert body has the custom id and no iCalUID');
assert.strictEqual(Object.keys(enrique).length, 1);
assert.strictEqual(enrique[ralphId].summary, 'Follow up: Ralph Llagas');
assert.strictEqual(enrique[ralphId].start.dateTime, '2027-01-15T10:00:00-08:00');
assert.strictEqual(enrique[ralphId].end.dateTime, '2027-01-15T10:30:00-08:00');
assert.ok(enrique[ralphId].description.indexOf('Call Ralph Llagas') >= 0);
assert.ok(enrique[ralphId].description.indexOf('https://app.enesmarealty.com/transactions/#/crm/c/C9') >= 0);
assertNoPhone(eventBlob('at-rt-enrique'), 'Ralph event');
assert.ok(E.urls.every(function (u) { return u.indexOf('/calendars/primary/') >= 0; }), 'writes go to the primary calendar only');
assert.ok(E.urls.join('\n').indexOf('enesma7@gmail.com') < 0);
assert.ok(E.bearers.every(function (b) { return b === 'Bearer at-rt-enrique'; }));
var after = T.CRM_ACTIONS.crmBoot({ user: { id: 'U1' }, body: {} });
assert.strictEqual(after.googleCalendar.connected, true);
assert.strictEqual(after.googleCalendar.email, 'enrique@enesmabroker.com');

/* Update keeps the same event. */
T.update_('CRM_Reminders', T.get_('CRM_Reminders', 'RLLAGAS'), { note: 'Call Ralph Llagas about the listing\nPhone: 951-555-0142', dueAt: '2027-01-15T19:00:00.000Z' });
assert.strictEqual(Object.keys(bucket('at-rt-enrique')).length, 1, 'update does not create a second event');
assert.strictEqual(enrique[ralphId].start.dateTime, '2027-01-15T11:00:00-08:00');
assert.ok(enrique[ralphId].description.indexOf('about the listing') >= 0);
assertNoPhone(eventBlob('at-rt-enrique'), 'updated Ralph event');

/* Saving the same follow-up again is still one event. */
T.update_('CRM_Reminders', T.get_('CRM_Reminders', 'RLLAGAS'), { note: 'Call Ralph Llagas about the listing' });
T.insert_('CRM_Reminders', { id: 'RLLAGAS', ownerId: 'U1', clientId: 'C9', dueAt: '2027-01-15T19:00:00.000Z', note: 'Call Ralph Llagas about the listing', done: '', deleted: '' });
assert.strictEqual(Object.keys(bucket('at-rt-enrique')).length, 1, 'saving the same follow-up twice does not duplicate the event');
assert.strictEqual(enrique[ralphId].id, ralphId);

/* Done removes it. Reopen puts the same event back. Delete removes it. */
T.update_('CRM_Reminders', T.get_('CRM_Reminders', 'RLLAGAS'), { done: '1' });
assert.ok(!enrique[ralphId], 'mark done removes the event');
T.update_('CRM_Reminders', T.get_('CRM_Reminders', 'RLLAGAS'), { done: '' });
assert.ok(enrique[ralphId], 'reopen restores the same event');
assert.strictEqual(enrique[ralphId].id, ralphId);
T.update_('CRM_Reminders', T.get_('CRM_Reminders', 'RLLAGAS'), { deleted: '1' });
assert.ok(!enrique[ralphId], 'delete removes the event');
assert.strictEqual(Object.keys(bucket('at-rt-enrique')).length, 0);

/* A failed Google write does not lose the CRM row, and the next sync does not duplicate. */
E.failPatch = 1;
var failed = T.insert_('CRM_Reminders', { id: 'RFAIL', ownerId: 'U1', clientId: 'C9', dueAt: RALPH_DUE, note: 'Try again', done: '', deleted: '' });
assert.strictEqual(failed.id, 'RFAIL');
assert.ok(T.get_('CRM_Reminders', 'RFAIL'), 'the follow-up is saved in the CRM');
assert.ok(!bucket('at-rt-enrique')[T.calEventId_('RFAIL')]);
assert.ok(JSON.parse(T.props.getProperty('CAL_PENDING_U1')).indexOf('RFAIL') >= 0);
T.calSyncTick_();
assert.ok(bucket('at-rt-enrique')[T.calEventId_('RFAIL')], 'pending follow-up is written once the calendar accepts it');
assert.strictEqual(T.props.getProperty('CAL_PENDING_U1'), null);
assertNoPhone(eventBlob('at-rt-enrique'), 'retried event');

/* Another agent syncs only to the calendar they connected. */
T.insert_('CRM_Reminders', { id: 'RMINA', ownerId: 'U2', clientId: 'C2', dueAt: RALPH_DUE, note: 'Check in', done: '', deleted: '' });
assert.ok(bucket('at-rt-agent')[T.calEventId_('RMINA')]);
assert.ok(!bucket('at-rt-enrique')[T.calEventId_('RMINA')], 'another agent’s follow-up is not written to Enrique’s calendar');
assertNoPhone(eventBlob('at-rt-agent'), 'Mina event');
assert.strictEqual(bucket('at-rt-agent')[T.calEventId_('RMINA')].summary, 'Follow up: Mina Cole');

/* Backfill for Enrique does not include Mina, and a second backfill does not add events. */
var before = Object.keys(bucket('at-rt-enrique')).length;
var again = E.gcBackfill_('U1', false);
assert.strictEqual(again.already, true);
assert.strictEqual(Object.keys(bucket('at-rt-enrique')).length, before);
var ts = String(Date.now());
var listed = T.ACTIONS.connCalendarBackfill({ body: { userId: 'U1', op: 'backfill', ts: ts, sig: T.calSig_(SECRET, 'U1', 'backfill', '', ts) } });
assert.ok(listed.events.every(function (ev) { return ev.extendedProperties.private.reminderId !== 'RMINA'; }));
assert.ok(listed.events.some(function (ev) { return ev.extendedProperties.private.reminderId === 'RFAIL'; }));
assert.throws(function () { T.ACTIONS.connCalendarBackfill({ body: { userId: 'U1', op: 'backfill', ts: ts, sig: 'nope' } }); });

/* No Google connection: the CRM row is kept and nothing is written for a personal Gmail account. */
var unconnected = T.insert_('CRM_Reminders', { id: 'RNONE', ownerId: 'U3', clientId: 'C9', dueAt: RALPH_DUE, note: 'Call Ralph Llagas', done: '', deleted: '' });
assert.strictEqual(unconnected.id, 'RNONE');
assert.strictEqual(T.props.getProperty('CAL_IDLE_U3'), '1');
assert.ok(Object.keys(E.calendars).indexOf('at-rt-personal') < 0);
assert.ok(JSON.stringify(E.calendars).indexOf('enesma7@gmail.com') < 0);

/* Disconnect removes that account's CRM events and forgets the connection. U2's calendar stays. */
assert.strictEqual(T.props.getProperty('CAL_EMAIL_U1'), 'enrique@enesmabroker.com');
E.obRevokeEsign_('U1');
assert.deepStrictEqual(E.revoked, ['U1']);
assert.deepStrictEqual(Object.keys(bucket('at-rt-enrique')), []);
assert.ok(bucket('at-rt-agent')[T.calEventId_('RMINA')], 'disconnecting Enrique does not remove another agent’s event');
assert.strictEqual(T.props.getProperty('CAL_EMAIL_U1'), null);

/* Summer time is Pacific daylight, still 10:00 on the connected calendar. */
var summer = T.calBuildEvent_({ id: 'RSUM', ownerId: 'U1', clientId: 'C9', dueAt: '2027-07-15T17:00:00.000Z', note: 'Call Ralph Llagas', done: '', deleted: '' });
assert.strictEqual(summer.start.dateTime, '2027-07-15T10:00:00-07:00');
assertNoPhone(JSON.stringify(summer), 'summer event');

/* The private ICS feed no longer carries a phone number. */
var ics = T.doGet({ parameter: { feed: 'token' } }).getContent();
assert.ok(ics.indexOf('BEGIN:VCALENDAR') >= 0);
assert.ok(ics.indexOf('X-WR-CALNAME:CRM follow-ups · Enrique Esparza') >= 0);
assert.ok(ics.indexOf('Call Ralph Llagas') >= 0);
assert.ok(!/Phone\s*:/i.test(ics), ics);
assert.ok(ics.indexOf('951-555-0142') < 0, ics);
var folded = T.calScrubIcs_('BEGIN:VCALENDAR\nDESCRIPTION:Call Ralph Llagas\\nPhone: 951-5\n 55-0142\\nOpen in CRM: https://app.enesmarealty.com/transactions/#/crm/c/C9\nEND:VCALENDAR');
assert.ok(folded.indexOf('951-555-0142') < 0 && folded.indexOf('951-5') < 0, folded);
assert.ok(folded.indexOf('Call Ralph Llagas') >= 0);

/* Browser download / Google template text uses the same rule. */
var app = fs.readFileSync(path.join(__dirname, '../app.js'), 'utf8');
function extractFn(src, name) {
  var start = src.indexOf('function ' + name + '(');
  if (start < 0) throw new Error('missing ' + name);
  var i = src.indexOf('{', start), depth = 0, j;
  for (j = i; j < src.length; j++) {
    var ch = src.charAt(j);
    if (ch === '{') depth++;
    else if (ch === '}') { depth--; if (!depth) return src.slice(start, j + 1); }
  }
  throw new Error('unclosed ' + name);
}
var front = {};
vm.createContext(front);
vm.runInContext(extractFn(app, 'remCalText'), front);
assert.strictEqual(front.remCalText('Call Ralph Llagas', { phone: '951-555-0142', spousePhone: '951-555-0199' }), 'Call Ralph Llagas');
assert.ok(front.remCalText('Call Ralph Llagas\nPhone: 951-555-0142', { phone: '951-555-0142' }).indexOf('951') < 0);
assert.ok(extractFn(app, 'remDetails').indexOf('Phone:') < 0);
assert.ok(app.indexOf('googleCalendar') >= 0);
assert.ok(app.indexOf('Adds to your calendar automatically') >= 0);

/* Create after a missing event: both id and iCalUID is rejected; the custom id alone is accepted. */
function calendarFetch(token, method, url, body) {
  return E.UrlFetchApp.fetch(url, {
    method: method,
    headers: { Authorization: 'Bearer ' + token },
    payload: body ? JSON.stringify(body) : undefined
  });
}
var probeTok = 'at-probe-missing';
var probeId = 'crmabcdef0123456789';
var missing = calendarFetch(probeTok, 'patch', 'https://www.googleapis.com/calendar/v3/calendars/primary/events/' + probeId + '?sendUpdates=none', { summary: 'Follow up: probe' });
assert.strictEqual(missing.getResponseCode(), 404, 'probe event is missing before create');
var rejected = calendarFetch(probeTok, 'post', 'https://www.googleapis.com/calendar/v3/calendars/primary/events?sendUpdates=none', {
  id: probeId, iCalUID: 'probe@app.enesmarealty.com', summary: 'Follow up: probe'
});
assert.strictEqual(rejected.getResponseCode(), 400);
assert.ok(rejected.getContentText().indexOf('Invalid resource id value') >= 0);
assert.ok(!bucket(probeTok)[probeId], 'create after a missing event fails when the insert body contains both id and iCalUID');
var accepted = calendarFetch(probeTok, 'post', 'https://www.googleapis.com/calendar/v3/calendars/primary/events?sendUpdates=none', {
  id: probeId, summary: 'Follow up: probe'
});
assert.strictEqual(accepted.getResponseCode(), 200);
assert.strictEqual(bucket(probeTok)[probeId].id, probeId);
assert.strictEqual(Object.prototype.hasOwnProperty.call(bucket(probeTok)[probeId], 'iCalUID'), false, 'create after a missing event succeeds with the custom id and no iCalUID');

console.log('calendar sync tests passed');

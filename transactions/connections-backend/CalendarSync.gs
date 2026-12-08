/**
 * ENESMA Realty · CRM follow-ups on the Google Calendar the agent connected.
 *
 * ADD as a NEW script file named "CalendarSync" in the Transaction Center Apps Script project,
 * AFTER GrokBotConnector and BEFORE Perf. Crm.gs is already in that project and is not edited.
 * Deploy a new version of the existing web app. Also update and deploy E-Sign GoogleConnect.gs
 * (the refresh token stays there). No new OAuth scope: calendar.events is already requested.
 *
 * What was going wrong: saving a follow-up only writes a CRM_Reminders row. "Adds to your calendar
 * automatically" meant the private ICS feed (CRM_Feeds). Google refreshes that feed on its own
 * schedule, and the events land on a calendar the agent subscribed, not on the primary calendar
 * of Calendar (Google). Nothing called the Calendar API.
 *
 * What this does: when Calendar (Google) is connected, every open follow-up for that agent is
 * created, updated, marked done, or deleted on the primary calendar of the connected account.
 * The connected account is the Google account that matches the agent's ENESMA login (there is
 * no calendar picker). Existing open follow-ups are pushed the next time that agent opens the
 * CRM or Connections, and again when they connect or reconnect Google. Saving the same
 * follow-up again updates the same event. Event text never includes a client phone number.
 * The ICS feed is still there for Apple and Outlook; its event text is scrubbed the same way.
 */
var CAL = {
  TZ: 'America/Los_Angeles',
  CRM_BASE: 'https://app.enesmarealty.com/transactions/#/crm/c/',
  ESIGN_API_URL: 'https://script.google.com/macros/s/AKfycbz9yr9pL_glGeRq_a1t3q43FObdARB_LPidFTnePscNbMer1rPdGTocmFHqkVvTWLSc/exec'
};

function calUserId_(id) { id = String(id || ''); return /^[A-Za-z0-9_-]{1,80}$/.test(id) ? id : ''; }
function calEmail_(v) { v = String(v || '').trim().toLowerCase().slice(0, 120); return /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v) ? v : ''; }
function calPhoneDigits_(v) {
  var d = String(v || '').replace(/\D/g, '');
  if (d.length === 11 && d.charAt(0) === '1') d = d.slice(1);
  return d.length === 10 ? d : '';
}
/** Calendar text never includes "Phone:" or a client phone number. */
function calStripPhoneText_(text, phones) {
  var known = (phones || []).map(calPhoneDigits_).filter(Boolean);
  var out = String(text || '').split(/\n/).filter(function (line) { return !/^\s*phone\s*:/i.test(line); }).join('\n');
  out = out.replace(/(?:\+?1[\s.\-]?)?\(?\d{3}\)?[\s.\-]\d{3}[\s.\-]\d{4}/g, '');
  known.forEach(function (d) {
    var pretty = d.slice(0, 3) + '-' + d.slice(3, 6) + '-' + d.slice(6);
    out = out.split(pretty).join('').split('(' + d.slice(0, 3) + ') ' + d.slice(3, 6) + '-' + d.slice(6)).join('').split(d).join('');
  });
  return out.replace(/[ \t]+\n/g, '\n').replace(/[ \t]{2,}/g, ' ').replace(/\n{3,}/g, '\n\n').trim();
}
function calEventId_(reminderId) {
  var bytes = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, 'enesma-followup:' + String(reminderId), Utilities.Charset.UTF_8);
  var hex = '', i, n;
  for (i = 0; i < bytes.length; i++) { n = bytes[i] & 255; hex += (n < 16 ? '0' : '') + n.toString(16); }
  return ('crm' + hex).slice(0, 48);
}
function calRfc_(d) {
  if (!(d instanceof Date) || isNaN(d.getTime())) return '';
  var fmt = Utilities.formatDate(d, CAL.TZ, "yyyy-MM-dd'T'HH:mm:ss");
  var uDay = Number(Utilities.formatDate(d, 'UTC', 'dd')), lDay = Number(Utilities.formatDate(d, CAL.TZ, 'dd'));
  var uHour = Number(Utilities.formatDate(d, 'UTC', 'HH')), lHour = Number(Utilities.formatDate(d, CAL.TZ, 'HH'));
  var diff = lHour - uHour;
  if (lDay !== uDay) diff += (lDay === uDay + 1 || (lDay === 1 && uDay >= 28)) ? 24 : -24;
  var ad = Math.abs(diff);
  return fmt + (diff < 0 ? '-' : '+') + (ad < 10 ? '0' : '') + ad + ':00';
}
function calClient_(id) {
  if (!id || typeof get_ !== 'function') return {};
  try { var c = get_('CRM_Clients', id); return c && typeof c === 'object' ? c : {}; } catch (e) { return {}; }
}
function calOpen_(row) {
  if (!row || !calUserId_(row.ownerId) || !row.id || !row.dueAt) return false;
  var done = row.done, del = row.deleted;
  if (done === true || done === 1 || done === '1' || String(done).toLowerCase() === 'true') return false;
  if (del === true || del === 1 || del === '1' || String(del).toLowerCase() === 'true') return false;
  return !isNaN(new Date(row.dueAt).getTime());
}
function calBuildEvent_(row) {
  var c = calClient_(row.clientId);
  var phones = [c.phone, c.spousePhone, c.mobile];
  var name = (String(c.firstName || '') + ' ' + String(c.lastName || '')).replace(/\s+/g, ' ').trim();
  var note = calStripPhoneText_(row.note, phones);
  var link = CAL.CRM_BASE + String(row.clientId || '');
  var start = new Date(row.dueAt), end = new Date(start.getTime() + 30 * 60000);
  var summary = calStripPhoneText_('Follow up: ' + (name || 'client'), phones).slice(0, 300);
  var description = calStripPhoneText_([note, 'Open in CRM: ' + link].filter(Boolean).join('\n'), phones).slice(0, 1800);
  return {
    id: calEventId_(row.id),
    iCalUID: String(row.id).replace(/[\r\n]/g, '') + '@app.enesmarealty.com',
    summary: summary,
    description: description,
    start: { dateTime: calRfc_(start), timeZone: CAL.TZ },
    end: { dateTime: calRfc_(end), timeZone: CAL.TZ },
    reminders: { useDefault: false, overrides: [{ method: 'popup', minutes: 10 }] },
    extendedProperties: { private: { enesma: 'followup', reminderId: String(row.id) } }
  };
}
function calSig_(secret, userId, op, uid, ts) {
  var mac = Utilities.computeHmacSha256Signature([userId, op, uid || '', ts].join('|'), secret, Utilities.Charset.UTF_8);
  return Utilities.base64EncodeWebSafe(mac).replace(/=+$/, '');
}
function calEq_(a, b) {
  a = String(a || ''); b = String(b || '');
  if (a.length !== b.length) return false;
  var x = 0, i;
  for (i = 0; i < a.length; i++) x |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return x === 0;
}
function calVerify_(b) {
  b = b || {};
  var sec = props_().getProperty('CDA_HOOK_SECRET') || '';
  var op = String(b.op || '');
  var uid = (op === 'upsert' || op === 'delete') && b.event && b.event.iCalUID ? String(b.event.iCalUID) : '';
  var ts = Number(b.ts || 0);
  var want = sec ? calSig_(sec, String(b.userId || ''), op, uid, String(b.ts || '')) : '';
  if (!want || !calEq_(want, String(b.sig || '')) || !ts || Math.abs(Date.now() - ts) > 10 * 60 * 1000) fail_('Forbidden', 'FORBIDDEN');
}
function calEsignUrl_() {
  var p = props_().getProperty('ESIGN_API_URL');
  return p || CAL.ESIGN_API_URL;
}
function calPost_(userId, op, event) {
  try {
    var url = calEsignUrl_(), secret = props_().getProperty('CDA_HOOK_SECRET') || '';
    if (!url || !secret || typeof UrlFetchApp === 'undefined') return null;
    var ev = event || {};
    var uid = (op === 'upsert' || op === 'delete') ? String(ev.iCalUID || '') : '';
    var ts = String(Date.now());
    var body = { action: 'calSyncHook', userId: String(userId), op: op, event: ev, ts: ts, sig: calSig_(secret, String(userId), op, uid, ts) };
    var res = UrlFetchApp.fetch(url, { method: 'post', contentType: 'text/plain;charset=utf-8', payload: JSON.stringify(body), muteHttpExceptions: true });
    var code = res.getResponseCode(), json = {};
    try { json = JSON.parse(res.getContentText() || '{}'); } catch (e1) { return { ok: false }; }
    if (code >= 300 || !json || json.ok === false) return { ok: false, error: json && json.error };
    return Object.assign({ ok: true }, json.data || {});
  } catch (e2) { return null; }
}
function calAccountSet_(userId, email) {
  userId = calUserId_(userId); email = calEmail_(email);
  if (!userId || !email) return;
  if (typeof connUpsert_ === 'function') { try { connUpsert_(userId, 'gcal', { status: 'on', data: { email: email } }); } catch (e) { } }
  props_().setProperty('CAL_EMAIL_' + userId, email);
  props_().deleteProperty('CAL_IDLE_' + userId);
}
function calAccountClear_(userId) {
  userId = calUserId_(userId);
  if (!userId) return;
  if (typeof connUpsert_ === 'function') { try { connUpsert_(userId, 'gcal', { status: 'off', data: {} }); } catch (e) { } }
  var p = props_();
  ['CAL_EMAIL_', 'CAL_READY_', 'CAL_IDLE_', 'CAL_NEED_', 'CAL_PENDING_'].forEach(function (k) { p.deleteProperty(k + userId); });
}
function calAccountGet_(userId) {
  userId = calUserId_(userId);
  if (!userId) return { connected: false, email: '' };
  if (typeof connRow_ === 'function') {
    var row = connRow_(userId, 'gcal'), d = typeof connData_ === 'function' ? connData_(row) : ((row && row.data) || {});
    if (row && row.status === 'on' && d.email) return { connected: true, email: d.email };
  }
  var email = calEmail_(props_().getProperty('CAL_EMAIL_' + userId) || '');
  return { connected: !!email, email: email };
}
function calPendingGet_(userId) {
  try { var a = JSON.parse(props_().getProperty('CAL_PENDING_' + userId) || '[]'); return Array.isArray(a) ? a : []; } catch (e) { return []; }
}
function calPendingSet_(userId, ids) {
  ids = (ids || []).filter(function (id, i, all) { return id && all.indexOf(id) === i; }).slice(0, 100);
  if (!ids.length) props_().deleteProperty('CAL_PENDING_' + userId);
  else props_().setProperty('CAL_PENDING_' + userId, JSON.stringify(ids));
}
function calPendingAdd_(userId, id) {
  userId = calUserId_(userId);
  if (!userId || !id) return;
  var ids = calPendingGet_(userId);
  if (ids.indexOf(id) < 0) ids.push(id);
  calPendingSet_(userId, ids);
}
function calPendingDrop_(userId, id) { calPendingSet_(userId, calPendingGet_(userId).filter(function (x) { return x !== id; })); }
function calDeliver_(row) {
  if (!row || !row.id || !calUserId_(row.ownerId)) return { ok: false };
  if (!row.dueAt) return { ok: true, ignored: true };
  var ev = calBuildEvent_(row), op = calOpen_(row) ? 'upsert' : 'delete';
  var res = calPost_(row.ownerId, op, ev);
  if (!res) { calPendingAdd_(row.ownerId, row.id); return { ok: false }; }
  if (res.skipped) { props_().setProperty('CAL_IDLE_' + calUserId_(row.ownerId), '1'); return res; }
  if (!res.ok) { calPendingAdd_(row.ownerId, row.id); return res; }
  calPendingDrop_(row.ownerId, row.id);
  if (res.email) calAccountSet_(row.ownerId, res.email);
  return res;
}
function calMerged_(row, patch, res) {
  var out = {};
  function copy(o) { if (!o || typeof o !== 'object' || Array.isArray(o)) return; Object.keys(o).forEach(function (k) { if (o[k] !== undefined) out[k] = o[k]; }); }
  copy(row); copy(patch); copy(res);
  return out;
}
(function () {
  if (typeof insert_ !== 'function' || typeof update_ !== 'function') return;
  var baseInsert = insert_, baseUpdate = update_;
  insert_ = function (name, row) {
    var res = baseInsert.apply(this, arguments);
    if (name === 'CRM_Reminders') { try { calDeliver_(calMerged_(row, null, res)); } catch (e1) { } }
    return res;
  };
  update_ = function (name, row, patch) {
    var res = baseUpdate.apply(this, arguments);
    if (name === 'CRM_Reminders') { try { calDeliver_(calMerged_(row, patch, res)); } catch (e2) { } }
    return res;
  };
  if (typeof delete_ === 'function') {
    var baseDelete = delete_;
    delete_ = function (name, id) {
      var row = name === 'CRM_Reminders' && typeof get_ === 'function' ? get_(name, id) : null;
      var res = baseDelete.apply(this, arguments);
      if (row) { try { row.deleted = '1'; calDeliver_(row); } catch (e3) { } }
      return res;
    };
  }
})();

function calScheduleTick_() {
  var p = props_();
  if (p.getProperty('CAL_TICK')) return;
  p.setProperty('CAL_TICK', '1');
  try { ScriptApp.newTrigger('calSyncTick_').timeBased().after(10000).create(); }
  catch (e) { p.deleteProperty('CAL_TICK'); }
}
function calSchedule_(userId) {
  userId = calUserId_(userId);
  if (!userId) return;
  var p = props_();
  if (p.getProperty('CAL_READY_' + userId) || p.getProperty('CAL_IDLE_' + userId)) return;
  p.setProperty('CAL_NEED_' + userId, '1');
  calScheduleTick_();
}
function calRetry_(userId) {
  var ids = calPendingGet_(userId), left = [], i, row, res;
  for (i = 0; i < ids.length && i < 20; i++) {
    try { row = get_('CRM_Reminders', ids[i]); } catch (e) { row = null; }
    if (!row) continue;
    res = calPost_(userId, calOpen_(row) ? 'upsert' : 'delete', calBuildEvent_(row));
    if (!res || (res.ok === false && !res.skipped)) left.push(ids[i]);
    else if (res.email) calAccountSet_(userId, res.email);
  }
  for (; i < ids.length; i++) left.push(ids[i]);
  calPendingSet_(userId, left);
  return left.length > 0;
}
function calSyncTick_() {
  var p = props_(), again = false;
  p.deleteProperty('CAL_TICK');
  var all = p.getProperties(), k, userId, res;
  for (k in all) {
    if (!Object.prototype.hasOwnProperty.call(all, k) || k.indexOf('CAL_NEED_') !== 0) continue;
    userId = calUserId_(k.slice('CAL_NEED_'.length));
    if (!userId) { p.deleteProperty(k); continue; }
    try { res = calPost_(userId, 'ensure', {}); } catch (e) { res = null; }
    if (!res) { again = true; continue; }
    if (res.skipped) { p.setProperty('CAL_IDLE_' + userId, '1'); p.deleteProperty(k); continue; }
    if ((res.ok || res.already) && res.connected) {
      if (res.email) calAccountSet_(userId, res.email);
      p.setProperty('CAL_READY_' + userId, '1');
      p.deleteProperty(k);
      continue;
    }
    again = true;
  }
  var props2 = p.getProperties();
  for (k in props2) {
    if (!Object.prototype.hasOwnProperty.call(props2, k) || k.indexOf('CAL_PENDING_') !== 0) continue;
    userId = calUserId_(k.slice('CAL_PENDING_'.length));
    if (userId && calRetry_(userId)) again = true;
  }
  if (again) calScheduleTick_();
}

if (typeof PUBLIC_ACTIONS !== 'undefined') { PUBLIC_ACTIONS.connCalendarBackfill = true; PUBLIC_ACTIONS.connCalendarAccount = true; }
if (typeof READ_ACTIONS !== 'undefined') READ_ACTIONS.connCalendarBackfill = true;
ACTIONS.connCalendarBackfill = function (ctx) {
  var b = ctx.body || {};
  calVerify_(b);
  if (b.op !== 'backfill') fail_('Forbidden', 'FORBIDDEN');
  var userId = calUserId_(b.userId);
  if (!userId) fail_('Forbidden', 'FORBIDDEN');
  var events = [];
  all_('CRM_Reminders').forEach(function (row) {
    if (row.ownerId === userId && calOpen_(row)) events.push(calBuildEvent_(row));
  });
  return { events: events };
};
ACTIONS.connCalendarAccount = function (ctx) {
  var b = ctx.body || {};
  calVerify_(b);
  if (b.op !== 'account') fail_('Forbidden', 'FORBIDDEN');
  var userId = calUserId_(b.userId);
  if (!userId) fail_('Forbidden', 'FORBIDDEN');
  if (b.on && b.email) calAccountSet_(userId, b.email);
  else calAccountClear_(userId);
  return { saved: true, googleCalendar: calAccountGet_(userId) };
};

(function () {
  if (typeof CRM_ACTIONS === 'undefined' || typeof CRM_ACTIONS.crmBoot !== 'function') return;
  var base = CRM_ACTIONS.crmBoot;
  CRM_ACTIONS.crmBoot = function (ctx) {
    try { if (ctx && ctx.user) calSchedule_(ctx.user.id); } catch (e) { }
    var r = base(ctx) || {};
    r.googleCalendar = calAccountGet_(ctx && ctx.user ? ctx.user.id : '');
    return r;
  };
})();
(function () {
  if (typeof ACTIONS === 'undefined' || typeof ACTIONS.connList !== 'function') return;
  var base = ACTIONS.connList;
  ACTIONS.connList = function (ctx) {
    try { if (ctx && ctx.user) calSchedule_(ctx.user.id); } catch (e) { }
    return base(ctx);
  };
})();
(function () {
  if (typeof ACTIONS === 'undefined' || typeof ACTIONS.ping !== 'function') return;
  var base = ACTIONS.ping;
  ACTIONS.ping = function (ctx) {
    var r = base(ctx);
    r.features = (r.features || []).concat(['calendar_sync']);
    return r;
  };
})();

function calUnescapeIcs_(s) {
  var out = '', i, n;
  s = String(s || '');
  for (i = 0; i < s.length; i++) {
    if (s.charAt(i) === '\\' && i + 1 < s.length) {
      n = s.charAt(++i);
      out += (n === 'n' || n === 'N') ? '\n' : n;
    } else out += s.charAt(i);
  }
  return out;
}
function calEscapeIcs_(s) { return String(s || '').replace(/\\/g, '\\\\').replace(/\n/g, '\\n').replace(/,/g, '\\,').replace(/;/g, '\\;'); }
function calFoldIcs_(line) {
  if (line.length <= 73) return line;
  var out = line.slice(0, 73), i = 73;
  while (i < line.length) { out += '\r\n ' + line.slice(i, i + 72); i += 72; }
  return out;
}
function calScrubIcs_(ics) {
  var text = String(ics || '').replace(/\r\n/g, '\n').replace(/\r/g, '\n').replace(/\n[ \t]/g, '');
  return text.split('\n').map(function (line) {
    var idx = line.indexOf(':');
    if (idx < 0) return line;
    var name = line.slice(0, idx).split(';')[0].toUpperCase();
    if (name !== 'DESCRIPTION' && name !== 'SUMMARY') return calFoldIcs_(line);
    var clean = calStripPhoneText_(calUnescapeIcs_(line.slice(idx + 1)), []);
    return calFoldIcs_(line.slice(0, idx) + ':' + calEscapeIcs_(clean));
  }).join('\r\n');
}
(function () {
  if (typeof doGet !== 'function') return;
  var base = doGet;
  doGet = function (e) {
    var res = base(e);
    try {
      var text = '';
      if (res && typeof res.getContent === 'function') text = String(res.getContent() || '');
      if (!text || text.indexOf('BEGIN:VCALENDAR') < 0) return res;
      var clean = calScrubIcs_(text);
      if (typeof ContentService === 'undefined') return res;
      var out = ContentService.createTextOutput(clean);
      if (ContentService.MimeType && ContentService.MimeType.ICAL && out.setMimeType) out.setMimeType(ContentService.MimeType.ICAL);
      return out;
    } catch (err) { return res; }
  };
})();

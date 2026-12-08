/**
 * ENESMA Realty · E-Sign add-on for the Agent Hub "Connections" tab: ONE Google connection (email + calendar) per agent.
 *
 * ADD as a NEW script file named "GoogleConnect" in the existing E-Sign Apps Script project, AFTER Code.gs, Seal.gs, Forge.gs and Onboarding
 * (it redefines a few functions from Code.gs, so it must load later). Nothing else is edited. Same Google OAuth client the E-Sign project already uses
 * (Script Properties GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET). The refresh token stays in Script Properties (GMAIL_<userId>), never in a sheet, never in a browser.
 *
 * What changes vs 1.3.x:
 *  - Scopes: gmail.send (unchanged; E-Sign keeps reading the same token) + calendar.events (new; the one Connect Google consent covers both).
 *    Agents who connected before this change keep working for email; the Hub shows Calendar as "Reconnect to add calendar".
 *  - The OAuth return can land on the Agent Hub (https://agent.enesmarealty.com/) as well as E-Sign. Allowed redirect URIs are a fixed allow-list.
 *  - Status carries the granted scopes (email/calendar) so the Hub can show each row on its own.
 *  - Offboarding: the Google token is revoked AT GOOGLE (not only deleted here).
 *  - When an envelope completes, the owner's Hub webhook (if any) gets a signed "document.signed" event through the Transaction Center.
 */
GMAIL_SCOPES = 'openid email https://www.googleapis.com/auth/gmail.send https://www.googleapis.com/auth/calendar.events';
var GC = { HUB_REDIRECT: 'https://agent.enesmarealty.com/', CAL_SCOPE: 'https://www.googleapis.com/auth/calendar.events', MAIL_SCOPE: 'https://www.googleapis.com/auth/gmail.send' };

function gcRedirect_(via) {
  if (via === 'hub') return prop_('GOOGLE_HUB_REDIRECT_URI', GC.HUB_REDIRECT);
  return oauthRedirect_();
}
gmailStatus_ = function (user) {
  var r = gmailRec_(user.id), sc = r && r.scope ? String(r.scope) : '';
  var emailOk = !!(r && r.rt && !r.error && r.email === email_(user.email));
  var status = { connected: emailOk, email: r ? r.email : '', connectedAt: r ? r.connectedAt : '', error: r ? (r.error || '') : '',
    configured: !!(prop_('GOOGLE_CLIENT_ID') && prop_('GOOGLE_CLIENT_SECRET')),
    email_ok: emailOk, calendar: emailOk && sc.indexOf(GC.CAL_SCOPE) >= 0, calendarNeedsReconnect: emailOk && !!r && sc.indexOf(GC.CAL_SCOPE) < 0 };
  try { if (status.calendar) gcBackfillOnce_(user.id); } catch (eCal) { }
  return status;
};
ACTIONS.gmailStart = function (ctx) {
  var cid = prop_('GOOGLE_CLIENT_ID'); if (!cid || !prop_('GOOGLE_CLIENT_SECRET')) fail_('Google sign-in is not configured yet. Ask the admin to finish the OAuth setup.', 'SETUP');
  var via = ctx.body && ctx.body.via === 'hub' ? 'hub' : 'esign', state = randomToken_(), cache = CacheService.getScriptCache();
  cache.put('OST_' + state, ctx.user.id, 900); cache.put('OSV_' + state, via, 900);
  var q = { client_id: cid, redirect_uri: gcRedirect_(via), response_type: 'code', scope: GMAIL_SCOPES, access_type: 'offline', prompt: 'consent', include_granted_scopes: 'false', login_hint: ctx.user.email, state: state };
  return { url: 'https://accounts.google.com/o/oauth2/v2/auth?' + Object.keys(q).map(function (k) { return k + '=' + encodeURIComponent(q[k]); }).join('&') };
};
ACTIONS.gmailConnect = function (ctx) {
  var b = ctx.body, cache = CacheService.getScriptCache(), key = 'OST_' + String(b.state || '');
  if (!b.state || cache.get(key) !== ctx.user.id) fail_('This Google sign-in link expired. Please choose Connect again.', 'GMAIL');
  var via = cache.get('OSV_' + b.state) || 'esign'; cache.remove(key); cache.remove('OSV_' + b.state);
  var t = postForm_('https://oauth2.googleapis.com/token', { code: String(b.code || ''), client_id: prop_('GOOGLE_CLIENT_ID'), client_secret: prop_('GOOGLE_CLIENT_SECRET'), redirect_uri: gcRedirect_(via), grant_type: 'authorization_code' });
  if (t.code !== 200 || !t.json.access_token) fail_('Google did not accept the sign-in (' + (t.json.error_description || t.json.error || t.code) + '). Please try again.', 'GMAIL');
  var scope = String(t.json.scope || '');
  if (scope.indexOf('gmail.send') < 0) fail_('Please allow “Send email on your behalf” on the Google screen. It is how your invitations go out.', 'GMAIL');
  var info = JSON.parse(UrlFetchApp.fetch('https://openidconnect.googleapis.com/v1/userinfo', { headers: { Authorization: 'Bearer ' + t.json.access_token }, muteHttpExceptions: true }).getContentText() || '{}');
  var em = email_(info.email), want = email_(ctx.user.email);
  if (!em || em !== want) fail_('You signed in to Google as ' + (em || 'an unknown account') + '. Please choose ' + want + ' — your ENESMA login email.', 'GMAIL');
  var old = gmailRec_(ctx.user.id), rt = t.json.refresh_token || (old && old.email === em ? old.rt : '');
  if (!rt) fail_('Google did not return a long-term permission. Remove ENESMA at myaccount.google.com/permissions, then Connect again.', 'GMAIL');
  gmailSave_(ctx.user.id, { email: em, rt: rt, connectedAt: nowIso_(), error: '', scope: scope });
  cache.put('GAT_' + ctx.user.id, t.json.access_token, Math.max(60, Math.min(3000, (t.json.expires_in || 3600) - 300)));
  try { if (scope.indexOf(GC.CAL_SCOPE) >= 0) gcOnConnected_(ctx.user.id); } catch (eCal) { }
  audit_('gmail_connected', '', { email: em, via: via, calendar: scope.indexOf(GC.CAL_SCOPE) >= 0 });
  return gmailStatus_(ctx.user);
};
/** Offboarding: remove CRM events from the connected calendar, revoke at Google, then the original step. */
(function () {
  var base = typeof obRevokeEsign_ === 'function' ? obRevokeEsign_ : null;
  if (!base) return;
  obRevokeEsign_ = function (userId) {
    try { gcOnDisconnected_(String(userId || '')); } catch (eCal) { }
    var r = gmailRec_(String(userId || ''));
    if (r && r.rt) { try { UrlFetchApp.fetch('https://oauth2.googleapis.com/revoke', { method: 'post', payload: { token: r.rt }, muteHttpExceptions: true }); } catch (e) { } }
    CacheService.getScriptCache().remove('GAT_' + userId);
    return base(userId);
  };
})();
/** Tell the Transaction Center an envelope finished, so the owner's Hub webhook can fire "document.signed". Never blocks completion. */
function gcNotifyTc_(e) {
  try {
    if (!e || !e.ownerId || prop_('OB_ENV_' + e.id)) return;
    var sec = props_().getProperty('CDA_HOOK_SECRET'); if (!sec) return;
    var ts = String(Date.now()), sig = Utilities.base64EncodeWebSafe(Utilities.computeHmacSha256Signature(String(e.ownerId) + '|' + String(e.id) + '|' + ts, sec, Utilities.Charset.UTF_8)).replace(/=+$/, '');
    tcCall_({ action: 'connDocSignedHook', ownerId: e.ownerId, envelopeId: e.id, ts: ts, sig: sig, name: typeof docTitle_ === 'function' ? docTitle_(e.name) : e.name });
  } catch (err) { console.error('gcNotifyTc_: ' + (err && err.message)); }
}
(function () {
  var base = typeof finishFiledEnvelope_ === 'function' ? finishFiledEnvelope_ : null;
  if (!base) return;
  finishFiledEnvelope_ = function (e) { var r = base.apply(this, arguments); gcNotifyTc_(e); return r; };
})();

/* Every agent connects their OWN Google account. The old emergency switch (GMAIL_REQUIRED = '0') made E-Sign fall back to sending
   from the script owner's mailbox; that fallback is closed, whatever the Script Property says. */
(function () {
  var baseProp = prop_;
  prop_ = function (key) { return key === 'GMAIL_REQUIRED' ? '1' : baseProp.apply(this, arguments); };
})();

/**
 * CRM follow-ups on the primary calendar of the Google account this agent connected.
 * Transaction Center calls calSyncHook (signed with CDA_HOOK_SECRET). The refresh token never leaves this project.
 * There is no calendar picker: events go to "primary" of that account, which must match the agent's ENESMA login.
 * Event text is stripped of "Phone:" lines and phone numbers before it is sent to Google.
 */
function gcUserId_(id) { id = String(id || ''); return /^[A-Za-z0-9_-]{1,80}$/.test(id) ? id : ''; }
function gcStrip_(text) {
  var out = String(text || '').split(/\n/).filter(function (line) { return !/^\s*phone\s*:/i.test(line); }).join('\n');
  out = out.replace(/(?:\+?1[\s.\-]?)?\(?\d{3}\)?[\s.\-]\d{3}[\s.\-]\d{4}/g, '');
  return out.replace(/[ \t]+\n/g, '\n').replace(/[ \t]{2,}/g, ' ').replace(/\n{3,}/g, '\n\n').trim();
}
function gcSig_(secret, userId, op, uid, ts) {
  var mac = Utilities.computeHmacSha256Signature([userId, op, uid || '', ts].join('|'), secret, Utilities.Charset.UTF_8);
  return Utilities.base64EncodeWebSafe(mac).replace(/=+$/, '');
}
function gcEq_(a, b) {
  a = String(a || ''); b = String(b || '');
  if (a.length !== b.length) return false;
  var x = 0, i;
  for (i = 0; i < a.length; i++) x |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return x === 0;
}
function gcVerify_(b) {
  b = b || {};
  var sec = props_().getProperty('CDA_HOOK_SECRET') || '', op = String(b.op || '');
  var uid = (op === 'upsert' || op === 'delete') && b.event && b.event.iCalUID ? String(b.event.iCalUID) : '';
  var ts = Number(b.ts || 0);
  var want = sec ? gcSig_(sec, String(b.userId || ''), op, uid, String(b.ts || '')) : '';
  if (!want || !gcEq_(want, String(b.sig || '')) || !ts || Math.abs(Date.now() - ts) > 10 * 60 * 1000) fail_('Forbidden', 'FORBIDDEN');
}
function gcCalRec_(userId) {
  if (typeof gmailRec_ !== 'function') return null;
  var r = gmailRec_(userId);
  if (!r || !r.rt || r.error) return null;
  if (String(r.scope || '').indexOf(GC.CAL_SCOPE) < 0) return null;
  return r;
}
function gcAccess_(userId) {
  var cache = CacheService.getScriptCache(), hit = cache.get('GAT_' + userId);
  if (hit) return hit;
  var r = gmailRec_(userId);
  if (!r || !r.rt) return '';
  var t = postForm_('https://oauth2.googleapis.com/token', { client_id: prop_('GOOGLE_CLIENT_ID'), client_secret: prop_('GOOGLE_CLIENT_SECRET'), refresh_token: r.rt, grant_type: 'refresh_token' });
  if (!t || t.code !== 200 || !t.json || !t.json.access_token) return '';
  cache.put('GAT_' + userId, t.json.access_token, Math.max(60, Math.min(3000, (t.json.expires_in || 3600) - 120)));
  return t.json.access_token;
}
function gcFetch_(url, method, token, body) {
  var opt = { method: method, muteHttpExceptions: true, headers: { Authorization: 'Bearer ' + token } };
  if (body) { opt.contentType = 'application/json'; opt.payload = JSON.stringify(body); }
  var res = UrlFetchApp.fetch(url, opt), json = {};
  try { json = JSON.parse(res.getContentText() || '{}'); } catch (e) { json = {}; }
  return { code: res.getResponseCode(), json: json };
}
function gcCleanEvent_(ev) {
  ev = ev || {};
  var id = String(ev.id || '').toLowerCase();
  if (!/^crm[0-9a-v]{8,60}$/.test(id)) id = '';
  var when = function (v) {
    if (!v || typeof v !== 'object' || !v.dateTime) return null;
    return { dateTime: String(v.dateTime).slice(0, 40), timeZone: 'America/Los_Angeles' };
  };
  var reminderId = '';
  if (ev.extendedProperties && ev.extendedProperties.private) reminderId = String(ev.extendedProperties.private.reminderId || '').slice(0, 80);
  return {
    id: id,
    iCalUID: String(ev.iCalUID || '').replace(/[\r\n]/g, '').slice(0, 200),
    summary: (gcStrip_(ev.summary) || 'Follow up').slice(0, 300),
    description: gcStrip_(ev.description).slice(0, 1800),
    start: when(ev.start),
    end: when(ev.end),
    reminderId: reminderId
  };
}
function gcEventBody_(ev, withUid) {
  var body = {
    summary: ev.summary, description: ev.description, start: ev.start, end: ev.end, visibility: 'private',
    reminders: { useDefault: false, overrides: [{ method: 'popup', minutes: 10 }] },
    extendedProperties: { private: { enesma: 'followup', reminderId: ev.reminderId || '' } }
  };
  if (withUid && ev.iCalUID) body.iCalUID = ev.iCalUID;
  return body;
}
function gcUpsert_(userId, raw) {
  var rec = gcCalRec_(userId);
  if (!rec) return { skipped: true };
  var ev = gcCleanEvent_(raw);
  if (!ev.id || !ev.start || !ev.end) return { ok: false, error: 'incomplete' };
  if (/phone\s*:/i.test(ev.summary + '\n' + ev.description)) return { ok: false, error: 'phone' };
  var token = gcAccess_(userId);
  if (!token) return { ok: false, error: 'token' };
  var url = 'https://www.googleapis.com/calendar/v3/calendars/primary/events/' + encodeURIComponent(ev.id) + '?sendUpdates=none';
  var patch = gcFetch_(url, 'patch', token, gcEventBody_(ev, false));
  if (patch.code === 404 || patch.code === 410) {
    // events.insert rejects a body that sets both id and iCalUID. Keep the custom id so later patch and delete find this event.
    var created = gcEventBody_(ev, false); created.id = ev.id;
    var ins = gcFetch_('https://www.googleapis.com/calendar/v3/calendars/primary/events?sendUpdates=none', 'post', token, created);
    if (ins.code === 409) patch = gcFetch_(url, 'patch', token, gcEventBody_(ev, false));
    else return { ok: ins.code >= 200 && ins.code < 300, email: rec.email || '', id: ev.id };
  }
  return { ok: patch.code >= 200 && patch.code < 300, email: rec.email || '', id: ev.id };
}
function gcDelete_(userId, raw) {
  var rec = gcCalRec_(userId);
  if (!rec) return { skipped: true };
  var ev = gcCleanEvent_(raw);
  if (!ev.id) return { ok: false };
  var token = gcAccess_(userId);
  if (!token) return { ok: false, error: 'token' };
  var res = gcFetch_('https://www.googleapis.com/calendar/v3/calendars/primary/events/' + encodeURIComponent(ev.id) + '?sendUpdates=none', 'delete', token, null);
  return { ok: res.code === 204 || res.code === 200 || res.code === 404 || res.code === 410, email: rec.email || '', id: ev.id };
}
function gcDeleteFollowups_(userId) {
  var rec = gcCalRec_(userId);
  if (!rec) return { skipped: true };
  var token = gcAccess_(userId);
  if (!token) return { ok: false };
  var page = '', guard = 0, n = 0;
  do {
    var url = 'https://www.googleapis.com/calendar/v3/calendars/primary/events?privateExtendedProperty=' + encodeURIComponent('enesma=followup') + '&maxResults=50&showDeleted=false&singleEvents=true' + (page ? '&pageToken=' + encodeURIComponent(page) : '');
    var res = gcFetch_(url, 'get', token, null);
    if (res.code >= 300) break;
    ((res.json && res.json.items) || []).forEach(function (it) {
      if (!it || !it.id) return;
      gcFetch_('https://www.googleapis.com/calendar/v3/calendars/primary/events/' + encodeURIComponent(it.id) + '?sendUpdates=none', 'delete', token, null);
      n++;
    });
    page = res.json && res.json.nextPageToken || '';
    guard++;
  } while (page && guard < 20);
  return { ok: true, removed: n, email: rec.email || '' };
}
function gcTc_(action, extra) {
  if (typeof tcCall_ !== 'function') return null;
  var sec = props_().getProperty('CDA_HOOK_SECRET');
  if (!sec) return null;
  extra = extra || {};
  var userId = String(extra.userId || ''), op = String(extra.op || ''), ts = String(Date.now());
  var payload = { action: action, userId: userId, op: op, email: extra.email || '', on: extra.on === true, ts: ts, sig: gcSig_(sec, userId, op, '', ts) };
  try { return tcCall_(payload); } catch (e) { return null; }
}
function gcData_(res) {
  if (!res || res.ok === false) return null;
  return res.data || res;
}
function gcBackfill_(userId, force) {
  var rec = gcCalRec_(userId);
  if (!rec) return { skipped: true };
  if (!force && props_().getProperty('GCAL_BACKFILL_' + userId)) return { ok: true, already: true, connected: true, email: rec.email || '' };
  var data = gcData_(gcTc_('connCalendarBackfill', { userId: userId, op: 'backfill', email: rec.email || '' }));
  if (!data || !Array.isArray(data.events)) return { ok: false, connected: true, email: rec.email || '' };
  var failed = 0, i, w;
  for (i = 0; i < data.events.length; i++) {
    w = gcUpsert_(userId, data.events[i]);
    if (!w || w.ok === false) failed++;
  }
  if (failed) return { ok: false, connected: true, email: rec.email || '', failed: failed };
  props_().setProperty('GCAL_BACKFILL_' + userId, String(Date.now()));
  gcTc_('connCalendarAccount', { userId: userId, op: 'account', email: rec.email || '', on: true });
  return { ok: true, connected: true, email: rec.email || '', synced: data.events.length };
}
function gcBackfillOnce_(userId) {
  if (!gcUserId_(userId) || !gcCalRec_(userId)) return;
  if (props_().getProperty('GCAL_BACKFILL_' + userId)) return;
  var cache = CacheService.getScriptCache();
  if (cache.get('GCAL_WAIT_' + userId)) return;
  var res = gcBackfill_(userId, false);
  if (!res || res.ok === false) cache.put('GCAL_WAIT_' + userId, '1', 600);
}
function gcOnConnected_(userId) {
  if (!gcUserId_(userId)) return;
  try { props_().deleteProperty('GCAL_BACKFILL_' + userId); } catch (e) { }
  gcBackfill_(userId, true);
}
function gcOnDisconnected_(userId) {
  if (!gcUserId_(userId)) return;
  try { gcDeleteFollowups_(userId); } catch (e1) { }
  try { props_().deleteProperty('GCAL_BACKFILL_' + userId); } catch (e2) { }
  try { gcTc_('connCalendarAccount', { userId: userId, op: 'account', email: '', on: false }); } catch (e3) { }
}
if (typeof PUBLIC_ACTIONS !== 'undefined') PUBLIC_ACTIONS.calSyncHook = true;
if (typeof READ_ACTIONS !== 'undefined') READ_ACTIONS.calSyncHook = true;
ACTIONS.calSyncHook = function (ctx) {
  var b = ctx.body || {};
  gcVerify_(b);
  var userId = gcUserId_(b.userId);
  if (!userId) fail_('Forbidden', 'FORBIDDEN');
  if (b.op === 'ensure' || b.op === 'backfill') return gcBackfill_(userId, false);
  if (b.op === 'upsert') return gcUpsert_(userId, b.event || {});
  if (b.op === 'delete') return gcDelete_(userId, b.event || {});
  fail_('Unknown calendar operation.', 'BAD_REQUEST');
};
(function () {
  if (typeof ACTIONS === 'undefined' || typeof ACTIONS.gmailDisconnect !== 'function') return;
  var base = ACTIONS.gmailDisconnect;
  ACTIONS.gmailDisconnect = function (ctx) {
    try { gcOnDisconnected_(ctx.user && ctx.user.id); } catch (eCal) { }
    return base(ctx);
  };
})();

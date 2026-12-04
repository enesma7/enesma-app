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
  return { connected: emailOk, email: r ? r.email : '', connectedAt: r ? r.connectedAt : '', error: r ? (r.error || '') : '',
    configured: !!(prop_('GOOGLE_CLIENT_ID') && prop_('GOOGLE_CLIENT_SECRET')),
    email_ok: emailOk, calendar: emailOk && sc.indexOf(GC.CAL_SCOPE) >= 0, calendarNeedsReconnect: emailOk && !!r && sc.indexOf(GC.CAL_SCOPE) < 0 };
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
  audit_('gmail_connected', '', { email: em, via: via, calendar: scope.indexOf(GC.CAL_SCOPE) >= 0 });
  return gmailStatus_(ctx.user);
};
/** Offboarding: revoke at Google first, then the original step (token + sessions). */
(function () {
  var base = typeof obRevokeEsign_ === 'function' ? obRevokeEsign_ : null;
  if (!base) return;
  obRevokeEsign_ = function (userId) {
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

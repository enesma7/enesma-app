/**
 * ENESMA E-Sign 1.6.0 · Agent onboarding glue. REPLACES the script file named "Onboarding" (LAST in the file list,
 * after Code, Seal, Forge). Code.gs is not edited: this file bumps ES.VERSION and wraps createEnvelope, voidEnvelope,
 * signSubmit, finishFiledEnvelope_, finalizeSafety and signLoad.
 *
 * 1.5.0 · one packet, built on the server, sent the moment the agent submits the intake:
 *  - obPacketPrepare / obPacketQueue / obPacketStatus  (signed-in agent or admin) → the one-off trigger obPacketRun builds
 *    ONE envelope: C.A.R. ICA (Onboarding template) + Exhibit B (filled by the TC) + P&P acknowledgment + IRS W-9, with
 *    every signature / initials / date / fill tab. Agent signs first (order 1), the broker countersigns (order 2).
 *    The browser only supplies where the Exhibit B labels sit (pdf.js text positions); all content comes from the server.
 *  - A broker edit before the agent signs rebuilds the packet; the old unsigned envelope is deleted (see below).
 *  - Auto-delete: a canceled / voided / replaced onboarding packet that NOBODY signed is deleted — envelope + recipient
 *    rows, original PDF, signature images and its Drive packet folder. One audit line is kept (ob_packet_deleted:
 *    envelope id, agent, canceled date, reason). Signed or completed packets are never deleted.
 *  - obCanceledCount (admin, read-only) counts the canceled packets that already exist; nothing is deleted.
 * *
 * 1.6.0 · Agent Records (onboarding / offboarding envelopes are agent records, kept 3 years after the agent leaves):
 *  - An envelope is an agent record when it has the script property OB_ENV_<envelopeId> (already set for every packet).
 *  - listEnvelopes and listDocuments no longer return agent records (so the regular Envelopes / Documents lists, tabs
 *    and counts exclude them). getEnvelope flags them (agentRecord) so the page links back to Agent Records.
 *  - agentRecords (admin, read-only): per agent (name, DRE#, Active / Offboarding / Left / Canceled, date left, keep-until
 *    date, eligible flag, role) with each envelope, its status, dates and signer progress. Signed PDFs open through getEnvelopePdf.
 *  - Retention guard: a signed / completed agent record cannot be deleted (deleteDocument is refused while the agent is
 *    active, offboarding, unknown, or left less than 3 years ago) and the 7-year dailyRetention purge never touches it.
 *    Nothing is deleted automatically after 3 years: the record is only flagged "eligible" for the broker to decide.
 *    Offboarding deletes nothing here. Never-signed replaced / canceled drafts are still removed as in 1.5.0.
 *
 *  - ACTIONS.ob        signed-in proxy to the Transaction Center onboarding API (ob* / profile* actions). The TC checks
 *                      the role on every call (admin for ob admin actions; the agent only sees their own file).
 *  - createEnvelope    with body.obFileId (admins only): remembers OB_ENV_<envelopeId> = fileId and marks the TC file
 *                      "Out for signature".
 *  - finishFiledEnvelope_  after a completed onboarding packet, posts the signed PDF to TC obSignedHook (HMAC with the
 *                      same CDA_HOOK_SECRET). A failure never blocks completion; it is kept for obRetryHook.
 *  - signLoad          adds { onboarding, welcome } so the signing page shows the "Congratulations & Welcome" screen
 *                      to the Associate-Licensee.
 *  - obRevokeGmail     (admin) offboarding: deletes the agent's stored Gmail token and ends their E-Sign sessions.
 *
 * 1.7.7 · Same E-Sign web app (deployment AKfycbz9yr9pL…, the deployment that published version 22).
 *         User Records lists a person under every role. An admin who was not onboarded still appears under Admin.
 * 1.7.6 · Fast sign open. Publish this file as E-Sign deployment version 22.
 *         Rollback is deployment version 21 (this file at 1.7.5). Code.gs is not edited.
 *         Building a packet POSTs only the signer whose turn it is, with the signLoad payload
 *         (finished PDF included) and a KV lifetime of tokenExpires. The next signer is posted
 *         from signSubmit. Void, replace, and resend DELETE that token in the same action.
 *         The sign page reads the Worker, then signView records the view (no PDF in that response).
 *         A signed signer and the completed-email link are stored without a PDF (the done screen
 *         downloads through signDownload) for at most 30 days. completedLink_ deletes the token it replaces.
 *         signSubmit, signConsent, signDecline, and signDownload stay here.
 */
ES.VERSION = '1.7.7';   // user records list every role; an existing admin login can complete the agent packet
ES.OB_RETAIN_YEARS = 3;   // agent records are kept at least this many years after the agent leaves
ES.OB_AGENT_ROLE = 'Associate-Licensee';
ES.OB_BROKER_ROLE = 'Broker';

(function () {
  var basePing = ACTIONS.ping;
  ACTIONS.ping = function (ctx) { var r = basePing(ctx); r.version = ES.VERSION; r.features = (r.features || []).concat(['onboarding']); return r; };
})();

var OB_PROXY_ALLOWED = { obList: 1, obGet: 1, obStart: 1, obSaveAdmin: 1, obSaveIntake: 1, obUploadInsurance: 1, obExhibitB: 1, obPacketData: 1,
  obVerifyLicense: 1, obConfirmDre: 1, obOffboard: 1, obChecklist: 1, obCancel: 1, obReferrals: 1, obPurgeTest: 1, obDeleteRecord: 1, obResendInvite: 1, obMine: 1, obTeams: 1, obTeamAdd: 1, obSetRole: 1 };
WRITE_ACTIONS.obRevokeGmail = true; WRITE_ACTIONS.obRetryHook = true; WRITE_ACTIONS.obPacketPrepare = true; WRITE_ACTIONS.obPacketQueue = true;
PUBLIC_ACTIONS.obIntakeGet = true; PUBLIC_ACTIONS.obIntakeSave = true; PUBLIC_ACTIONS.obIntakeUpload = true;
PUBLIC_ACTIONS.obIntakePrepare = true; PUBLIC_ACTIONS.obIntakeQueue = true; PUBLIC_ACTIONS.obIntakeStatus = true;
PUBLIC_ACTIONS.obIntakeWarm = true; PUBLIC_ACTIONS.obIntakeOpen = true;
PUBLIC_ACTIONS.signView = true;
WRITE_ACTIONS.obIntakeSave = true; WRITE_ACTIONS.obIntakeUpload = true; WRITE_ACTIONS.obIntakePrepare = true; WRITE_ACTIONS.obIntakeQueue = true;
WRITE_ACTIONS.obIntakeWarm = true; WRITE_ACTIONS.obIntakeOpen = true;
ADMIN_ACTIONS.agentRecords = true; ADMIN_ACTIONS.obRevokeGmail = true; ADMIN_ACTIONS.obRetryHook = true; ADMIN_ACTIONS.obCanceledCount = true; ADMIN_ACTIONS.obPacketPreview = true;
var OB_TERM_KEYS = ['dre', 'splitPct', 'capBase', 'planMode', 'referredById', 'referralTier', 'teamId', 'effectiveDate'];

function obStartNeedsLicensee_(payload) {
  var raw = payload.roles != null && payload.roles !== '' ? payload.roles : (payload.role || 'agent');
  var parts = (Array.isArray(raw) ? raw : String(raw).split(',')).map(function (s) { return String(s || '').trim().toLowerCase().replace(/[\s-]+/g, '_'); });
  if (parts.indexOf('team') >= 0) parts.push('team_leader');
  if (parts.indexOf('agent') >= 0 || parts.indexOf('team_leader') >= 0) return true;
  if (parts.indexOf('tc') >= 0 || parts.indexOf('admin') >= 0) return false;
  return true;
}
ACTIONS.ob = function (ctx) {
  var b = ctx.body || {}, op = String(b.op || '');
  if (!OB_PROXY_ALLOWED[op]) fail_('Unknown onboarding action.', 'BAD_REQUEST');
  var payload = {}; Object.keys(b.data || {}).forEach(function (k) { if (k !== 'action' && k !== 'token' && k !== 'asRole') payload[k] = b.data[k]; });
  payload.action = op; payload.token = CTX.tcToken;
  if (ctx.user.role === 'admin') payload.asRole = 'admin';
  // The signed-in admin's own email is a real onboarding on that same login. isTest is honored only when the caller sends it.
  // A real licensee onboarding sends the packet after the intake, so the ICA template must exist before we invite.
  if (op === 'obStart' && !payload.isTest && obStartNeedsLicensee_(payload) && !obIcaTemplate_()) fail_('Add the C.A.R. Independent Contractor Agreement as an Onboarding template first (E-Sign → Templates → New Onboarding Template, name it “ICA …”, roles “Broker” and “Associate-Licensee”). Test onboardings work without it.', 'NO_ICA');
  // Belt and braces: once the agent's signature is on the packet, the terms are locked (the TC enforces it too).
  if (op === 'obSaveAdmin' && OB_TERM_KEYS.some(function (k) { return payload[k] !== undefined; })) {
    var live = prop_('OB_FILEENV_' + line_(payload.id, 40));
    if (live && obAgentHasSigned_(live)) { obNotifyAgentSigned_(line_(payload.id, 40), live); fail_('The agent already signed. Split, cap, referral, team and effective date are locked.', 'LOCKED'); }
  }
  if (op === 'obDeleteRecord') {   // void the packet first so no signing link stays live, then the TC deletes the record + folder
    var pre = tcCall_({ action: 'obGet', token: CTX.tcToken, asRole: 'admin', id: payload.id });
    if (!pre.ok) { var pe = new Error(pre.error || 'Transaction Center error.'); pe.code = pre.code || 'TC'; throw pe; }
    var pf = (pre.data || {}).file || {};
    if (!pf.isTest && pf.status !== 'canceled') fail_('Only a test or a canceled onboarding can be deleted.', 'FORBIDDEN');
    if (!pf.isTest && pf.agentSignedAt) fail_('This record is kept: the agent signed.', 'RETENTION');
    if (pf.packetEnvelopeId) obDeletePacketForce_(pf.packetEnvelopeId, 'Onboarding record deleted', ctx.user);
    obClearPrep_(line_(payload.id, 40));
    CTX._obDelUserId = (!pf.isTest && pf.userId && !pf.owner) ? pf.userId : '';
  }
  var res = tcCall_(payload);
  if (!res.ok) { var e = new Error(res.error || 'Transaction Center error.'); e.code = res.code || 'TC'; if (res.fields) e.fields = res.fields; throw e; }
  var data = res.data || {};
  // Offboarding also removes E-Sign access: Gmail token + sessions (the TC user is already disabled).
  if (op === 'obOffboard' && data.esignUserId && !(data.file && data.file.isTest)) data.esign = obRevokeEsign_(data.esignUserId);
  else if (op === 'obOffboard') data.esign = { dryRun: true, text: 'Would delete the E-Sign Gmail token and end E-Sign sessions.' };
  if (op === 'obCancel' && data.esignEnvelopeId) {
    try { data.packet = obCancelPacket_(data.esignEnvelopeId, 'Onboarding canceled', ctx.user); } catch (e2) { data.packet = { error: String(e2.message || e2) }; }
  }
  if (op === 'obCancel') { obClearPrep_(line_(payload.id, 40)); }
  if (op === 'obDeleteRecord' && CTX._obDelUserId) { try { data.esign = obRevokeEsign_(CTX._obDelUserId); } catch (e3) { data.esign = { error: String(e3.message || e3) }; } CTX._obDelUserId = ''; }
  return data;
};

function obRevokeEsign_(userId) {
  userId = String(userId || ''); if (!userId) return { text: 'No E-Sign user.' };
  var had = !!props_().getProperty('GMAIL_' + userId);
  gmailSave_(userId, null);
  var n = 0;
  all_('Sessions').forEach(function (s) { if (s.userId === userId && s.tokenHash) { update_('Sessions', s, { tokenHash: '', tcToken: '', expiresAt: '0' }); n++; } });
  audit_('ob_esign_revoked', '', { userId: userId, gmailToken: had, sessions: n });
  return { text: (had ? 'E-Sign Gmail token deleted; ' : 'No E-Sign Gmail token stored; ') + n + ' E-Sign session(s) ended.' };
}
ACTIONS.obRevokeGmail = function (ctx) { return obRevokeEsign_(ctx.body.userId); };

/* createEnvelope: tie an onboarding packet to its TC file. */
(function () {
  var base = ACTIONS.createEnvelope;
  OB_BASE_CREATE_ = base;
  ACTIONS.createEnvelope = function (ctx) {
    var fid = line_(ctx.body.obFileId, 40);
    if (fid && (ctx.user.role !== 'admin' || !/^OBT?[A-Z0-9]+$/.test(fid))) fail_('Only an admin can send an onboarding packet.', 'FORBIDDEN');
    var origToken = randomToken_, captured = [];
    randomToken_ = function () { var t = origToken(); captured.push(t); return t; };
    var out;
    try { out = base(ctx); }
    finally { randomToken_ = origToken; }
    if (fid && out && out.envelope) {
      props_().setProperty('OB_ENV_' + out.envelope.id, fid); props_().setProperty('OB_FILEENV_' + fid, out.envelope.id);
      try {
        var r = tcCall_({ action: 'obPacketSent', token: CTX.tcToken, asRole: 'admin', id: fid, envelopeId: out.envelope.id });
        if (!r.ok) audit_('ob_packet_link_failed', out.envelope.id, { file: fid, error: r.error });
      } catch (e) { audit_('ob_packet_link_failed', out.envelope.id, { file: fid, error: String(e.message || e) }); }
      out.obFileId = fid;
    }
    if (captured.length) obSignStorePublishCaptured_(captured, out && out.envelope && out.envelope.id);
    return out;
  };
})();

/* finishFiledEnvelope_: file the signed packet on the TC onboarding record. */
function obPostSigned_(e) {
  var fid = prop_('OB_ENV_' + e.id); if (!fid) return { skipped: true };
  if (prop_('OB_DONE_' + e.id) === '1') return { already: true };
  if (!e.finalFileId) fail_('The signed PDF is not saved yet.');
  var bytes = DriveApp.getFileById(e.finalFileId).getBlob().getBytes(), ts = String(Date.now()), pdfHash = sha256Hex_(bytes);
  var res = tcCall_({ action: 'obSignedHook', fileId: fid, envelopeId: e.id, ts: ts, sig: cdaHookSig_('OB:' + fid, e.id, ts, pdfHash), base64: Utilities.base64Encode(bytes) });
  if (!res.ok) fail_(res.error || 'Transaction Center did not file the onboarding packet.', res.code || 'TC');
  props_().setProperty('OB_DONE_' + e.id, '1'); props_().deleteProperty('OB_ERR_' + e.id);
  audit_('ob_packet_filed', e.id, { file: fid });
  return res.data || {};
}
(function () {
  var base = finishFiledEnvelope_;
  finishFiledEnvelope_ = function (e) {
    var out = base.apply(this, arguments);
    if (prop_('OB_ENV_' + e.id)) {
      try { obPostSigned_(e); } catch (err) { props_().setProperty('OB_ERR_' + e.id, String(err.message || err).slice(0, 300)); audit_('ob_packet_file_failed', e.id, { error: String(err.message || err) }); }
    }
    return out;
  };
})();
ACTIONS.obRetryHook = function (ctx) {
  var e = all_('Envelopes').filter(function (x) { return x.id === String(ctx.body.envelopeId || ''); })[0];
  if (!e || e.status !== 'completed') fail_('That envelope is not completed yet.');
  return obPostSigned_(e);
};

/* signLoad: welcome-screen flags. */
(function () {
  var base = ACTIONS.signLoad;
  ACTIONS.signLoad = function (ctx) {
    var out = base(ctx);
    try {
      var envId = out && out.envelope && out.envelope.id;
      if (envId && prop_('OB_ENV_' + envId)) { out.onboarding = true; out.welcome = String(out.signer.roleLabel || '') === ES.OB_AGENT_ROLE; }
    } catch (e) { }
    return out;
  };
})();

/* =====================================================================================================================
 * 1.5.0 · ONE onboarding packet, built on the server and sent right after the intake.
 * ===================================================================================================================== */
var OB_NEEDLES = ['Agent Name', 'Enrique Esparza', 'Initials', 'Staff Member Signature', 'Contractor Signature', 'Brokerage Signature', 'ENESMA Signature'];
var OB_STAFF_NEEDLES = { admin: ['Initials', 'Staff Member Signature', 'Brokerage Signature'], tc: ['Initials', 'Contractor Signature', 'ENESMA Signature'] };

/** HMAC for the TC onboarding hooks: purpose|fileId|envelopeId|ts|callerId (same CDA_HOOK_SECRET). */
function obHookCall_(action, purpose, fileId, envelopeId, callerId, extra) {
  var sec = props_().getProperty('CDA_HOOK_SECRET');
  if (!sec) fail_('Onboarding hooks are not configured (CDA_HOOK_SECRET).', 'SETUP');
  var ts = String(Date.now());
  var msg = [purpose, String(fileId || ''), String(envelopeId || ''), ts, String(callerId || '')].join('|');
  var sig = Utilities.base64EncodeWebSafe(Utilities.computeHmacSha256Signature(msg, sec, Utilities.Charset.UTF_8)).replace(/=+$/, '');
  var body = { action: action, fileId: fileId, envelopeId: envelopeId || '', callerId: callerId || '', ts: ts, sig: sig };
  Object.keys(extra || {}).forEach(function (k) { body[k] = extra[k]; });
  var res = tcCall_(body);
  if (!res.ok) { var e = new Error(res.error || 'Transaction Center error.'); e.code = res.code || 'TC'; throw e; }
  return res.data || {};
}
function obJsonProp_(k) { return json_(prop_(k), null); }
function obSetJson_(k, v) { props_().setProperty(k, JSON.stringify(v)); }
function obFid_(v) { var f = line_(v, 40); if (!/^OBT?[A-Z0-9]+$/.test(f)) fail_('Onboarding file not found.', 'NOT_FOUND'); return f; }
function obClearPrep_(fid) {
  var p = obJsonProp_('OBP_' + fid);
  if (p && p.exFileId) { try { DriveApp.getFileById(p.exFileId).setTrashed(true); } catch (e) { } }
  ['OBP_', 'OBQ_'].forEach(function (k) { props_().deleteProperty(k + fid); });
}


/* ---------- no-login intake (invite token) ---------- */
function obIntakeTc_(action, body) {
  var payload = {}; Object.keys(body || {}).forEach(function (k) { payload[k] = body[k]; });
  payload.action = action;
  var res = tcCall_(payload);
  if (!res.ok) { var e = new Error(res.error || 'Transaction Center error.'); e.code = res.code || 'TC'; if (res.fields) e.fields = res.fields; throw e; }
  return res.data || {};
}
ACTIONS.obIntakeGet = function (ctx) { return obIntakeTc_('obIntakeGet', { intakeToken: ctx.body.intakeToken }); };
ACTIONS.obIntakeSave = function (ctx) { return obIntakeTc_('obIntakeSave', { intakeToken: ctx.body.intakeToken, values: ctx.body.values, submit: ctx.body.submit }); };
ACTIONS.obIntakeUpload = function (ctx) { return obIntakeTc_('obIntakeUpload', { intakeToken: ctx.body.intakeToken, mime: ctx.body.mime, base64: ctx.body.base64 }); };
ACTIONS.obIntakePrepare = function (ctx) {
  var src = obIntakeTc_('obIntakePacketSource', { intakeToken: ctx.body.intakeToken });
  var f = src.file || {}, fid = f.id;
  if (!fid || !/^OBT?[A-Z0-9]+$/.test(fid)) fail_('Onboarding file not found.', 'NOT_FOUND');
  var bytes = Utilities.base64Decode(src.exhibitPdf || '');
  if (!bytes.length) fail_(src.staff ? 'The disclosure could not be generated.' : 'Exhibit B could not be generated.', 'TC');
  obClearPrep_(fid);
  var exFileId = saveFile_('System', 'Onboarding prep – Exhibit B (' + fid + ').pdf', bytes);
  obSetJson_('OBP_' + fid, { exFileId: exFileId, by: 'intake:' + fid, at: Date.now(), stamp: src.stamp || {}, broker: src.broker || {}, test: !!src.test,
    prev: src.previousEnvelopeId || '', staff: !!src.staff, role: src.role || '', agent: { name: f.name, email: f.email, firstName: f.firstName }, notes: f.brokerNotes || '' });
  obArmPacket_(fid, 'intake:' + fid);
  return { pdf: src.exhibitPdf, needles: src.staff ? (OB_STAFF_NEEDLES[src.role] || OB_STAFF_NEEDLES.admin) : ['Agent Name', 'Enrique Esparza', 'Initials'], id: fid };
};
ACTIONS.obIntakeQueue = function (ctx) {
  var got = obIntakeTc_('obIntakeGet', { intakeToken: ctx.body.intakeToken });
  var fid = (got.file || {}).id;
  if (!fid) fail_('Onboarding file not found.', 'NOT_FOUND');
  var prep = obJsonProp_('OBP_' + fid);
  if (!prep || prep.by !== ('intake:' + fid) || Date.now() - Number(prep.at) > 6 * 60 * 60 * 1000) fail_('Start again: the packet data expired.', 'EXPIRED');
  var stNow = obJsonProp_('OBS_' + fid) || {};
  if (stNow.state === 'building' || stNow.state === 'ready') return { state: stNow.state, envelopeId: stNow.envelopeId || '' };
  var had = !!obJsonProp_('OBQ_' + fid);
  obSetJson_('OBQ_' + fid, { hits: obCleanHits_(ctx.body.hits), at: Date.now(), by: 'intake:' + fid, embedded: ctx.body.embedded === true });
  obSetJson_('OBS_' + fid, { state: 'queued', at: Date.now(), agentEmail: String(prep.agent.email || '').toLowerCase(), by: 'intake:' + fid });
  if (!had) obScheduleRun_();
  return { state: 'queued' };
};
ACTIONS.obIntakeStatus = function (ctx) {
  var got = obIntakeTc_('obIntakeGet', { intakeToken: ctx.body.intakeToken });
  var fid = (got.file || {}).id;
  if (!fid) fail_('Onboarding file not found.', 'NOT_FOUND');
  var st = obJsonProp_('OBS_' + fid);
  if (!st) return { state: 'none' };
  if (st.state === 'queued' && Date.now() - Number(st.at) > 90 * 1000) obScheduleRun_();
  var out = { state: st.state, envelopeId: st.envelopeId || '', error: st.error || '', replaced: st.replaced || '', parts: st.parts || [], warn: st.warn || [] };
  if (st.state === 'ready') out.signUrl = obSignUrl_(fid);
  return out;
};

/** The signer token lives on the recipient row. This copy only hands the URL to the browser, so it is kept for the CacheService maximum and also in script properties (no TTL). */
function obRememberSign_(fid, tok) {
  if (!tok) return;
  props_().setProperty('OBSIGN_' + fid, tok);
  try { CacheService.getScriptCache().put('obsign_' + fid, tok, 21600); } catch (e) { }
}
function obSignUrl_(fid) {
  var tok = '';
  try { tok = CacheService.getScriptCache().get('obsign_' + fid) || ''; } catch (e) { tok = ''; }
  if (!tok) tok = prop_('OBSIGN_' + fid) || '';
  if (!tok) return '';
  obRememberSign_(fid, tok);
  return ES.APP_URL + '#/sign/' + tok;
}

/* ---------- fast sign store (Worker + KV). The open path never calls this web app. ----------
 * Confirm OB_SIGN_STORE_URL against the URL `npx wrangler deploy` prints.
 * Script property SIGN_STORE_URL overrides it. Script property SIGN_WRITE_KEY must match the Worker secret.
 * Neither value is written in the repo. */
var OB_SIGN_STORE_URL = 'https://enesma-esign-sign.enesma.workers.dev';
function obSignTokOk_(t) { return /^[A-Za-z0-9_-]{16,200}$/.test(String(t || '')); }
function obSignStoreUrl_() { return String(prop_('SIGN_STORE_URL') || OB_SIGN_STORE_URL || '').replace(/\/$/, ''); }
function obSignStoreKey_() { return prop_('SIGN_WRITE_KEY') || ''; }
function obSignRaw_(envId) { return String(prop_('OBSIGNRAW_' + envId) || '').split(',').filter(obSignTokOk_); }
function obSignRememberRaw_(envId, tokens) {
  if (!envId) return;
  var cur = obSignRaw_(envId);
  (tokens || []).forEach(function (t) { if (obSignTokOk_(t) && cur.indexOf(t) < 0) cur.push(t); });
  if (cur.length) props_().setProperty('OBSIGNRAW_' + envId, cur.join(',').slice(0, 9000));
}
function obSignStoreIndex_(envId, rid) {
  if (!envId || !rid) return;
  rid = String(rid);
  var ids = String(prop_('OBSIGNE_' + envId) || '').split(',').filter(Boolean);
  if (ids.indexOf(rid) < 0) ids.push(rid);
  props_().setProperty('OBSIGNE_' + envId, ids.join(',').slice(0, 500));
}
/** The payload the page renders. peek: true asks signLoad not to record a view. The update filter always drops a viewed write anyway, including when this signer was already viewed. */
function obSignLoadQuiet_(tok) {
  var pre = null;
  try { pre = signerByToken_(tok); } catch (e) { pre = null; }
  var origUpdate = update_, origAudit = audit_;
  if (pre && pre.r) {
    update_ = function (table, row, patch) {
      if (table === 'Recipients' && row && String(row.id || '') === String(pre.r.id) && patch) {
        var p = {}, k;
        for (k in patch) if (Object.prototype.hasOwnProperty.call(patch, k)) p[k] = patch[k];
        if (p.status === 'viewed') delete p.status;
        if (p.viewedAt && !pre.r.viewedAt) delete p.viewedAt;
        if (p.events && json_(p.events, []).length > json_(pre.r.events, []).length) delete p.events;
        ['viewIp', 'viewUa', 'viewedIp', 'viewerIp', 'ip', 'userAgent', 'ua', 'browser'].forEach(function (name) {
          if (p[name] && !pre.r[name]) delete p[name];
        });
        if (!Object.keys(p).length) return row;
        return origUpdate(table, row, p);
      }
      return origUpdate.apply(null, arguments);
    };
    audit_ = function (action) {
      if (action === 'envelope_viewed') return;
      return origAudit.apply(null, arguments);
    };
  }
  try {
    var data = ACTIONS.signLoad({ body: { token: tok, ip: '', userAgent: 'sign-store', peek: true } });
    if (data && data.signer && String(data.signer.status || '') === 'viewed') {
      var prior = pre && pre.r ? String(pre.r.status || '') : '';
      if (prior && prior !== 'viewed') data.signer.status = prior;
    }
    return data;
  } finally {
    update_ = origUpdate;
    audit_ = origAudit;
  }
}
var OB_SIGN_DONE_SECS = 30 * 24 * 60 * 60;   // a signed or completed link stays at most 30 days
function obSignExpiryMs_(v) {
  if (v == null || v === '') return 0;
  var n = Number(v);
  if (!isNaN(n) && n > 1000000000) return n < 100000000000 ? n * 1000 : n;
  var ms = Date.parse(String(v));
  return isNaN(ms) ? 0 : ms;
}
/** Seconds until tokenExpires. 0 means already expired (do not store). null means the row has no tokenExpires. */
function obSignTtlSecs_(pre, data) {
  var ms = [];
  function add(v) { var t = obSignExpiryMs_(v); if (t) ms.push(t); }
  if (pre) {
    add(pre.tokenExpires);
    if (pre.r) { add(pre.r.tokenExpires); add(pre.r.expiresAt); }
    if (pre.e) { add(pre.e.tokenExpires); add(pre.e.expiresAt); }
  }
  if (data) {
    add(data.tokenExpires);
    if (data.signer) add(data.signer.tokenExpires);
    if (data.envelope) { add(data.envelope.tokenExpires); add(data.envelope.expiresAt); }
  }
  var ttl = ms.length ? Math.floor((Math.min.apply(null, ms) - Date.now()) / 1000) : null;
  var done = !!(data && (data.completed || (data.signer && (data.signer.status === 'signed' || data.signer.status === 'declined'))));
  if (ttl !== null && ttl <= 0) return 0;
  if (done) return Math.min(ttl == null ? OB_SIGN_DONE_SECS : ttl, OB_SIGN_DONE_SECS);
  return ttl;
}
function obSignStorePut_(tok, data, ttl) {
  if (!obSignTokOk_(tok)) fail_('This signing link is no longer valid. Ask the sender for a new one.', 'INVALID');
  var key = obSignStoreKey_();
  if (!key) fail_('Set Script Property SIGN_WRITE_KEY (same value as the Worker secret) before sending a packet.', 'SETUP');
  var url = obSignStoreUrl_();
  if (!url) fail_('Set Script Property SIGN_STORE_URL to the enesma-esign-sign Worker URL.', 'SETUP');
  var headers = { 'X-Sign-Key': key };
  if (typeof ttl === 'number' && ttl > 0) headers['X-Sign-Ttl'] = String(Math.floor(ttl));
  var res = UrlFetchApp.fetch(url + '/v1/sign/' + encodeURIComponent(tok), {
    method: 'post', contentType: 'application/json', muteHttpExceptions: true,
    headers: headers, payload: JSON.stringify({ ok: true, data: data })
  });
  var code = res.getResponseCode();
  if (code !== 200 && code !== 204) fail_('The signing packet could not be stored for opening (' + code + ').', 'SIGN_STORE');
  var rid = data && data.signer && data.signer.id, eid = data && data.envelope && data.envelope.id;
  if (rid) props_().setProperty('OBSIGNT_' + rid, tok);
  if (eid && rid) obSignStoreIndex_(eid, rid);
}
/** Records the open on the Certificate of Completion. Same signLoad side effects (viewedAt, IP, browser, viewed event, envelope_viewed). The PDF is not returned. */
ACTIONS.signView = function (ctx) {
  var data = ACTIONS.signLoad(ctx);
  return { viewed: true, status: data && data.signer ? data.signer.status : '' };
};
function obSignStoreDelete_(tok) {
  if (!obSignTokOk_(tok)) return;
  var key = obSignStoreKey_(), url = obSignStoreUrl_();
  if (!key || !url) return;
  try {
    UrlFetchApp.fetch(url + '/v1/sign/' + encodeURIComponent(tok), { method: 'delete', muteHttpExceptions: true, headers: { 'X-Sign-Key': key } });
  } catch (e) { audit_('ob_sign_store_failed', '', { error: String(e.message || e).slice(0, 200) }); }
}
function obSignStoreDropEnvelope_(envId) {
  envId = String(envId || '');
  if (!envId) return;
  String(prop_('OBSIGNE_' + envId) || '').split(',').filter(Boolean).forEach(function (rid) {
    var tok = prop_('OBSIGNT_' + rid);
    if (tok) obSignStoreDelete_(tok);
    props_().deleteProperty('OBSIGNT_' + rid);
  });
  obSignRaw_(envId).forEach(function (tok) { obSignStoreDelete_(tok); });
  props_().deleteProperty('OBSIGNE_' + envId);
  props_().deleteProperty('OBSIGNRAW_' + envId);
}
/** Stores a token only when signLoad accepts it: not expired, and it is that signer's turn. Others stay remembered and are tried again from signSubmit. */
function obSignStorePublishCaptured_(tokens, envId) {
  tokens = (tokens || []).filter(function (t, i, a) { return obSignTokOk_(t) && a.indexOf(t) === i; });
  if (envId) obSignRememberRaw_(envId, tokens);
  if (!tokens.length) return;
  tokens.forEach(function (tok) {
    var pre = null, data = null;
    try { pre = signerByToken_(tok); } catch (e) { pre = null; }
    if (!pre || !pre.r) return;
    try { data = obSignLoadQuiet_(tok); } catch (e2) {
      audit_('ob_sign_store_failed', envId || (pre.e && pre.e.id) || '', { error: 'signer is not openable yet' });
      return;
    }
    var st = data && data.signer ? String(data.signer.status || '') : '';
    var done = !!(data && (data.completed || st === 'signed'));
    var canSign = !!(data && data.pdf && data.disclosure && data.disclosure.text);
    if (!data || st === 'waiting' || st === 'created' || (!done && !canSign)) {
      audit_('ob_sign_store_failed', envId || '', { error: 'signer is not openable yet' });
      return;
    }
    var ttl = obSignTtlSecs_(pre, data);
    if (ttl === 0) return;
    obSignStorePut_(tok, data, ttl);
    if (!envId && data.envelope && data.envelope.id) envId = data.envelope.id;
  });
  if (envId) obSignRememberRaw_(envId, tokens);
}
function obSignStorePublishKnown_(envId, extra) {
  obSignStorePublishCaptured_(obSignRaw_(envId).concat(extra || []), envId);
}
function obSignStoreWrapMint_(actionName) {
  var base = ACTIONS[actionName];
  if (typeof base !== 'function') return;
  ACTIONS[actionName] = function (ctx) {
    var rid = String((ctx.body && ctx.body.recipientId) || '');
    var old = rid ? (prop_('OBSIGNT_' + rid) || '') : '';
    var orig = randomToken_, captured = [];
    randomToken_ = function () { var t = orig(); captured.push(t); return t; };
    var out;
    try { out = base(ctx); }
    finally { randomToken_ = orig; }
    if (captured.length) {
      obSignStorePublishCaptured_(captured, String((ctx.body && ctx.body.id) || ''));
      if (old && captured.indexOf(old) < 0) obSignStoreDelete_(old);
    }
    return out;
  };
}
/** Completion email "Download signed copy". completedLink_ mints a fresh token outside signSubmit. Store it (no PDF; the done screen uses signDownload) for at most 30 days, and drop the token it replaced. */
function obSignStorePublishCompleted_(tokens) {
  (tokens || []).forEach(function (tok) {
    if (!obSignTokOk_(tok)) return;
    var pre = null;
    try { pre = signerByToken_(tok); } catch (e) { pre = null; }
    var rid = pre && pre.r && pre.r.id, old = rid ? (prop_('OBSIGNT_' + rid) || '') : '';
    obSignStorePublishCaptured_([tok], (pre && pre.e && pre.e.id) || '');
    if (old && old !== tok && rid && prop_('OBSIGNT_' + rid) === tok) obSignStoreDelete_(old);
  });
}
(function () {
  if (typeof completedLink_ !== 'function') return;
  var base = completedLink_;
  completedLink_ = function () {
    var orig = randomToken_, captured = [];
    randomToken_ = function () { var t = orig(); captured.push(t); return t; };
    var out;
    try { out = base.apply(this, arguments); }
    finally { randomToken_ = orig; }
    try { obSignStorePublishCompleted_(captured); }
    catch (e) { audit_('ob_sign_store_failed', '', { error: String(e.message || e).slice(0, 200) }); }
    return out;
  };
})();
/** pdf-lib is async. The web app handler is sync, so yield with sleep: V8 runs the promise microtasks once the stack is in native code. */
function obAwait_(p) {
  var state = { done: false };
  Promise.resolve(p).then(function (v) { state.v = v; state.done = true; }, function (e) { state.e = e; state.done = true; });
  var n = 0;
  while (!state.done && n < 400) { Utilities.sleep(50); n++; }
  if (state.e) throw state.e;
  if (!state.done) { var e = new Error('The packet could not be built in time.'); e.code = 'TIMEOUT'; throw e; }
  return state.v;
}
function obHexText_(h) {
  var bytes = '', uni = '', zeros = 0, i, cu;
  for (i = 0; i + 1 < h.length; i += 2) { var c = parseInt(h.substr(i, 2), 16); if (!isNaN(c)) bytes += String.fromCharCode(c); }
  if (h.length >= 8 && h.length % 4 === 0) {
    for (i = 0; i < h.length; i += 4) { cu = parseInt(h.substr(i, 4), 16); if (cu) uni += String.fromCharCode(cu); else zeros++; }
    if (zeros > h.length / 16) return uni;
  }
  return bytes;
}
/** Text shows in one content stream. y is PDF points from the bottom. */
function obParseShows_(text) {
  var items = [], i = 0, x = 0, y = 0, n = text.length;
  while (i < n) {
    var rest = text.slice(i), tm = rest.match(/^(-?\d*\.?\d+)\s+(-?\d*\.?\d+)\s+(-?\d*\.?\d+)\s+(-?\d*\.?\d+)\s+(-?\d*\.?\d+)\s+(-?\d*\.?\d+)\s+Tm\b/);
    if (tm) { x = Number(tm[5]); y = Number(tm[6]); i += tm[0].length; continue; }
    if (rest.charAt(0) === '(') {
      var s = '', j = 1, esc = false;
      while (j < rest.length) { var ch = rest.charAt(j); if (esc) { s += ch; esc = false; } else if (ch === '\\') esc = true; else if (ch === ')') break; else s += ch; j++; }
      if (s) items.push({ str: s, x: x, y: y });
      i += j + 1; continue;
    }
    if (rest.charAt(0) === '<') {
      var end = rest.indexOf('>');
      if (end > 1) { var hx = obHexText_(rest.slice(1, end).replace(/\s+/g, '')); if (hx) items.push({ str: hx, x: x, y: y }); i += end + 1; continue; }
    }
    var act = rest.match(/^\/ActualText\s*\(([^)]*)\)/);
    if (act) { if (act[1]) items.push({ str: act[1], x: x, y: y }); i += act[0].length; continue; }
    i++;
  }
  return items;
}
function obPagePlain_(L, doc, page) {
  var node = page.node.Contents(), refs = [], out = '', k;
  if (!node) return '';
  if (node.array) refs = node.array; else refs = [node];
  for (k = 0; k < refs.length; k++) {
    var stream = doc.context.lookup(refs[k]);
    if (!stream || typeof L.decodePDFRawStream !== 'function') continue;
    var dec = L.decodePDFRawStream(stream), parts = [], guard = 0, before;
    while (dec && !dec.eof && guard < 10000) {
      guard++; before = dec.pos;
      dec.decode();
      if (dec.bufferLength) { var slice = dec.buffer.subarray(0, dec.bufferLength), c; for (c = 0; c < slice.length; c++) parts.push(String.fromCharCode(slice[c])); dec.bufferLength = 0; }
      else if (dec.pos === before) break;
      if (dec.eof) break;
    }
    out += parts.join('');
  }
  return out;
}
async function obPdfFind_(L, bytes, needles) {
  var doc = await L.PDFDocument.load(toU8_(bytes), { ignoreEncryption: true }), pages = doc.getPages(), found = {}, p, t, items, n, it;
  for (p = 0; p < pages.length; p++) {
    var W = pages[p].getWidth(), H = pages[p].getHeight(), plain = obPagePlain_(L, doc, pages[p]);
    items = obParseShows_(plain);
    for (t = 0; t < items.length; t++) {
      it = items[t];
      for (n = 0; n < needles.length; n++) {
        if (it.str.indexOf(needles[n]) < 0) continue;
        (found[needles[n]] = found[needles[n]] || []).push({ page: p + 1, x: it.x / W, y: 1 - it.y / H, W: W, H: H });
      }
    }
  }
  return found;
}
var OB_MARK_LIST = ['ZQAN', 'ZQTM', 'ZQNT', 'ZQFN', 'ZQMN', 'ZQLN', 'ZQXS', 'ZQPH', 'ZQEM', 'ZQBD', 'ZQSH', 'ZQAD', 'ZQIG', 'ZQTT', 'ZQFB', 'ZQXH', 'ZQDRE', 'ZQMLS', 'ZQBRD', 'ZQEFN', 'ZQELN', 'ZQEPH', 'ZQEEM', 'ZQSP', 'ZQCAP'];
function obReadExhibitPos_() {
  var raw = props_().getProperty('OB_EXHIBIT_POS');
  if (!raw) return null;
  try { var p = JSON.parse(raw); if (p && p.marks && p.marks.ZQAN && p.marks.ZQSP) return p; } catch (e) { }
  return null;
}
/** First successful server measurement wins. An intake token cannot replace it. */
async function obEnsureExhibitPos_(intakeToken) {
  var have = obReadExhibitPos_();
  if (have) return have;
  var kit = obIntakeTc_('obIntakeExhibitKit', { intakeToken: intakeToken });
  var L = loadPdfLib_();
  var marksFound = await obPdfFind_(L, Utilities.base64Decode(kit.markerPdf || ''), OB_MARK_LIST);
  var marks = {}, i;
  OB_MARK_LIST.forEach(function (tok) { if (marksFound[tok] && marksFound[tok][0]) marks[tok] = { page: marksFound[tok][0].page, x: marksFound[tok][0].x, y: marksFound[tok][0].y }; });
  if (!marks.ZQAN || !marks.ZQSP) fail_('Could not read the Exhibit B layout.', 'SETUP');
  var cleanFound = kit.cleanPdf ? await obPdfFind_(L, Utilities.base64Decode(kit.cleanPdf), ['Enrique Esparza', 'Initials']) : {};
  var pos = { marks: marks, broker: (cleanFound['Enrique Esparza'] || [])[0] || null, initials: cleanFound['Initials'] || [] };
  if (obReadExhibitPos_()) return obReadExhibitPos_();
  props_().setProperty('OB_EXHIBIT_POS', JSON.stringify(pos));
  return pos;
}
async function obStampExhibit_(L, stamp, pos) {
  var bytes = Utilities.base64Decode(pos._cleanPdf || '');
  if (!bytes || !bytes.length) fail_('Exhibit B template is not cached.', 'SETUP');
  var doc = await L.PDFDocument.load(toU8_(bytes), { ignoreEncryption: true });
  var font = await doc.embedFont(L.StandardFonts.Helvetica), pages = doc.getPages();
  function put(token, text, cover) {
    var h = pos.marks[token]; if (!h || !text) return;
    var page = pages[h.page - 1]; if (!page) return;
    text = obWinAnsi_(text);
    var W = page.getWidth(), H = page.getHeight(), x = h.x * W, base = (1 - h.y) * H, size = 9, maxW = Math.min(cover ? 340 : 240, W - x - 36);
    var first = text.split('\n')[0];
    while (size > 6 && font.widthOfTextAtSize(first, size) > maxW) size -= 0.5;
    if (cover) page.drawRectangle({ x: Math.max(0, x - 1), y: base - 3, width: maxW, height: size + 5, color: L.rgb(1, 1, 1) });
    var words = text.split(/\s+/), line = '', y = base;
    words.forEach(function (w) {
      var t = line ? line + ' ' + w : w;
      if (line && font.widthOfTextAtSize(t, size) > maxW) { page.drawText(line, { x: x, y: y, size: size, font: font, color: L.rgb(0, 0, 0.03) }); y -= size + 3; line = w; }
      else line = t;
    });
    if (line) page.drawText(line, { x: x, y: y, size: size, font: font, color: L.rgb(0, 0, 0.03) });
  }
  put('ZQAN', 'Agent Name: ' + (stamp['agent.fullName'] || ''), true);
  put('ZQTM', stamp['team.name'], true);
  put('ZQNT', stamp['broker.notes'], false);
  put('ZQFN', stamp['agent.firstName'], false); put('ZQMN', stamp['exhibit.middle'], false); put('ZQLN', stamp['agent.lastName'], false); put('ZQXS', stamp['exhibit.suffix'], false);
  put('ZQPH', stamp['agent.phone'], false); put('ZQEM', stamp['agent.email'], false); put('ZQBD', stamp['exhibit.birth'], false); put('ZQSH', stamp['exhibit.shirt'], false); put('ZQAD', stamp['agent.addressFull'], true);
  put('ZQIG', stamp['exhibit.ig'], false); put('ZQTT', stamp['exhibit.tt'], false); put('ZQFB', stamp['exhibit.fb'], false); put('ZQXH', stamp['exhibit.x'], false);
  put('ZQDRE', stamp['agent.dre'], true); put('ZQMLS', stamp['agent.mlsId'], false); put('ZQBRD', stamp['broker.association'], false);
  put('ZQEFN', stamp['exhibit.emFirst'], false); put('ZQELN', stamp['exhibit.emLast'], false); put('ZQEPH', stamp['exhibit.emPhone'], false); put('ZQEEM', stamp['exhibit.emEmail'], false);
  put('ZQSP', stamp['plan.split'], true); put('ZQCAP', stamp['plan.cap'], true);
  var saved = await doc.save();
  var agentHit = pos.marks.ZQAN;
  var hits = [{ needle: 'Agent Name', page: agentHit.page, x: agentHit.x, y: agentHit.y, W: pages[agentHit.page - 1].getWidth(), H: pages[agentHit.page - 1].getHeight() }];
  if (pos.broker) hits.push({ needle: 'Enrique Esparza', page: pos.broker.page, x: pos.broker.x, y: pos.broker.y, W: pos.broker.W, H: pos.broker.H });
  (pos.initials || []).forEach(function (h) { hits.push({ needle: 'Initials', page: h.page, x: h.x, y: h.y, W: h.W, H: h.H }); });
  return { bytes: saved, hits: hits };
}
async function obBuildOfficial_(meta, intakeToken) {
  var pos = await obEnsureExhibitPos_(intakeToken);
  var kit = obIntakeTc_('obIntakeExhibitKit', { intakeToken: intakeToken });
  pos = obReadExhibitPos_() || pos;
  pos._cleanPdf = kit.cleanPdf || '';
  var L = loadPdfLib_();
  var exhibit = await obStampExhibit_(L, meta.stamp || {}, pos);
  var exFileId = saveFile_('System', 'Exhibit B official (' + meta.id + ').pdf', fromU8_(exhibit.bytes));
  var prep = { exFileId: exFileId, stamp: meta.stamp || {}, test: !!meta.test, staff: false, agent: meta.agent || {}, broker: meta.broker || {}, role: meta.role || '' };
  try { return await obBuildPacket_(prep, { hits: exhibit.hits }); }
  finally { try { DriveApp.getFileById(exFileId).setTrashed(true); } catch (e) { } }
}
function obSlimOfficialFields_(fields) {
  return (fields || []).slice(0, 80).map(function (f) {
    var o = { recipient: f.recipient, type: f.type, page: f.page, x: f.x, y: f.y, w: f.w, h: f.h };
    if (f.required === false || f.required === true) o.required = f.required;
    if (f.label) o.label = String(f.label).slice(0, 80);
    return o;
  });
}
function obSaveOfficial_(fid, hash, pk) {
  var fields = obSlimOfficialFields_(pk.fields);
  var fileId = saveFile_('System', 'Onboarding official (' + fid + ').pdf', fromU8_(pk.bytes));
  var prev = obJsonProp_('OBPK_' + fid);
  var packed = { fileId: fileId, hash: hash, fields: fields, pages: pk.pages || 0, at: Date.now() };
  if (JSON.stringify(packed).length > 8000) packed.fields = fields.map(function (f) { var o = { recipient: f.recipient, type: f.type, page: f.page, x: f.x, y: f.y, w: f.w, h: f.h }; if (f.required === false) o.required = false; return o; });
  obSetJson_('OBPK_' + fid, packed);
  if (prev && prev.fileId && prev.fileId !== fileId) { try { DriveApp.getFileById(prev.fileId).setTrashed(true); } catch (e) { } }
  return packed;
}
function obOfficialNow_(intakeToken, allowIncomplete) {
  var meta = obIntakeTc_('obIntakeStamp', { intakeToken: intakeToken });
  if (!allowIncomplete && !meta.intakeSubmitted && !meta.test && !meta.staff) fail_('Submit the intake first.', 'INCOMPLETE');
  return meta;
}
function obStoreIfCurrent_(intakeToken, builtHash, fid, pk) {
  var now = obIntakeTc_('obIntakeStamp', { intakeToken: intakeToken });
  if (now.hash !== builtHash) return null;
  return obSaveOfficial_(fid, builtHash, pk);
}
/** Build the official packet from the saved intake. No client bytes. */
ACTIONS.obIntakeWarm = function (ctx) {
  var token = ctx.body.intakeToken;
  var meta = obOfficialNow_(token, true);
  if (meta.staff) return { ready: false, staff: true };
  var lock = LockService.getScriptLock(); lock.waitLock(30000);
  try {
    meta = obOfficialNow_(token, true);
    var have = obJsonProp_('OBPK_' + meta.id);
    if (have && have.hash === meta.hash && have.fileId) return { ready: true };
    var pk = obAwait_(obBuildOfficial_(meta, token));
    if (!obStoreIfCurrent_(token, meta.hash, meta.id, pk)) return { ready: false, stale: true };
    return { ready: true };
  } finally { try { lock.releaseLock(); } catch (e) { } }
};
/** One call after submit: use the server-built packet (rebuild it if the form changed) and return the sign link. */
ACTIONS.obIntakeOpen = function (ctx) {
  var token = ctx.body.intakeToken;
  var meta = obOfficialNow_(token, false);
  if (meta.staff) fail_('Staff packets are sent from the onboarding page.', 'BAD_REQUEST');
  var fid = meta.id;
  if (!fid || !/^OBT?[A-Z0-9]+$/.test(fid)) fail_('Onboarding file not found.', 'NOT_FOUND');
  var lock = LockService.getScriptLock(); lock.waitLock(30000);
  var packed, broker, agent;
  try {
    meta = obOfficialNow_(token, false);
    broker = meta.broker || {}; agent = meta.agent || {};
    if (!broker.userId || !broker.email) fail_('The broker account is not set up in the Transaction Center.', 'SETUP');
    packed = obJsonProp_('OBPK_' + fid);
    if (!packed || packed.hash !== meta.hash || !packed.fileId) {
      var pk = obAwait_(obBuildOfficial_(meta, token));
      packed = obStoreIfCurrent_(token, meta.hash, fid, pk) || obSaveOfficial_(fid, meta.hash, pk);
    }
    var bytes = DriveApp.getFileById(packed.fileId).getBlob().getBytes();
    var prev = prop_('OB_FILEENV_' + fid) || meta.previousEnvelopeId || '';
    if (prev && obAgentHasSigned_(prev)) fail_('The agent already signed the current packet; it can’t be replaced.', 'LOCKED');
    var replacing = !!prev && !!find_('Envelopes', prev);
    var msg = 'One envelope, four documents: Independent Contractor Agreement, Exhibit B (commission terms), Policies & Procedures acknowledgment and IRS W-9. You sign first; the broker countersigns.' +
      (replacing ? '\n\nThis UPDATED packet replaces the one we sent earlier (the earlier link no longer works). Please review and sign this version.' : '');
    CTX.user = { id: broker.userId, email: String(broker.email).toLowerCase(), name: broker.name || ES.BRAND, role: 'admin' };
    var origToken = randomToken_, captured = [];
    randomToken_ = function () { var t = origToken(); captured.push(t); return t; };
    var out;
    try {
      out = obCreateEmbedded_({ body: {
        name: 'ENESMA Realty Onboarding Packet – ' + (agent.name || '') + (meta.test && String(agent.name || '').indexOf('(TEST)') < 0 ? ' (TEST)' : ''),
        subject: (replacing ? 'Updated: ' : '') + 'Your ENESMA Realty agreement packet – review & sign',
        message: msg, orderMode: 'sequential', pages: packed.pages || 1, pdf: Utilities.base64Encode(bytes), embedded: true,
        recipients: [{ key: 'A', name: agent.name, email: agent.email, roleLabel: ES.OB_AGENT_ROLE, order: 1 }, { key: 'B', name: broker.name, email: broker.email, roleLabel: ES.OB_BROKER_ROLE, order: 2 }],
        fields: packed.fields || []
      }, user: CTX.user });
    } finally { randomToken_ = origToken; }
    var envId = out.envelope.id, tok = captured.length ? captured[captured.length - 1] : '';
    props_().setProperty('OB_ENV_' + envId, fid);
    props_().setProperty('OB_FILEENV_' + fid, envId);
    obRememberSign_(fid, tok);
    var linked = obHookCall_('obPacketLinked', 'OBLNK', fid, envId, '', {});
    var oldIds = [prev, linked.previousEnvelopeId].filter(function (x, i, a) { return x && x !== envId && a.indexOf(x) === i; });
    audit_('ob_packet_built', envId, { file: fid, pages: packed.pages || 0, fields: (packed.fields || []).length, official: true, replaced: oldIds.join(',') });
    obSetJson_('OBS_' + fid, { state: 'ready', at: Date.now(), agentEmail: String(agent.email || '').toLowerCase(), by: 'intake:' + fid, test: !!meta.test, envelopeId: envId });
  } finally { try { lock.releaseLock(); } catch (e2) { } }
  // After the script lock: signLoad can take that lock, and this must not deadlock the build.
  obSignStorePublishCaptured_(captured, envId);
  oldIds.forEach(function (id) { try { obPurgePacket_(id, 'Replaced by updated packet ' + envId, { silent: true }); } catch (e) { audit_('ob_packet_delete_failed', id, { error: String(e.message || e) }); } });
  return { signUrl: tok ? (ES.APP_URL + '#/sign/' + tok) : '', envelopeId: envId };
};

/** Step 1 (browser of the agent who just submitted, or the broker): TC fills Exhibit B; we keep it + the stamp values. */
ACTIONS.obPacketPrepare = function (ctx) {
  var fid = obFid_(ctx.body.id);
  var src = obHookCall_('obPacketSource', 'OBSRC', fid, '', ctx.user.id);
  var bytes = Utilities.base64Decode(src.exhibitPdf || '');
  if (!bytes.length) fail_(src.staff ? 'The disclosure could not be generated.' : 'Exhibit B could not be generated.', 'TC');
  obClearPrep_(fid);
  var exFileId = saveFile_('System', 'Onboarding prep – Exhibit B (' + fid + ').pdf', bytes);
  var f = src.file || {};
  obSetJson_('OBP_' + fid, { exFileId: exFileId, by: ctx.user.id, at: Date.now(), stamp: src.stamp || {}, broker: src.broker || {}, test: !!src.test,
    prev: src.previousEnvelopeId || '', staff: !!src.staff, role: src.role || '', agent: { name: f.name, email: f.email, firstName: f.firstName }, notes: f.brokerNotes || '' });
  obArmPacket_(fid, ctx.user.id);
  return { pdf: src.exhibitPdf, needles: src.staff ? (OB_STAFF_NEEDLES[src.role] || OB_STAFF_NEEDLES.admin) : ['Agent Name', 'Enrique Esparza', 'Initials'] };
};

function obCleanHits_(hits) {
  if (!Array.isArray(hits)) return [];
  return hits.slice(0, 60).map(function (h) {
    var n = OB_NEEDLES.indexOf(String(h.needle)), p = parseInt(h.page, 10), x = Number(h.x), y = Number(h.y), W = Number(h.W), H = Number(h.H);
    if (n < 0 || !(p >= 1 && p <= 12) || !(x >= 0 && x <= 1) || !(y >= 0 && y <= 1) || !(W >= 100 && W <= 2000) || !(H >= 100 && H <= 2000)) return null;
    return { needle: OB_NEEDLES[n], page: p, x: x, y: y, W: W, H: H };
  }).filter(Boolean);
}
/** Step 2: label positions in Exhibit B → queue the build (one-off trigger, pdf-lib needs async). */
ACTIONS.obPacketQueue = function (ctx) {
  var fid = obFid_(ctx.body.id), prep = obJsonProp_('OBP_' + fid);
  if (!prep || prep.by !== ctx.user.id || Date.now() - Number(prep.at) > 6 * 60 * 60 * 1000) fail_('Start again: the packet data expired.', 'EXPIRED');
  var stNow = obJsonProp_('OBS_' + fid) || {};
  if (stNow.state === 'building' || stNow.state === 'ready') return { state: stNow.state, envelopeId: stNow.envelopeId || '' };
  var hadQ = !!obJsonProp_('OBQ_' + fid);
  obSetJson_('OBQ_' + fid, { hits: obCleanHits_(ctx.body.hits), at: Date.now(), by: ctx.user.id, embedded: ctx.body.embedded === true });
  obSetJson_('OBS_' + fid, { state: 'queued', at: Date.now(), agentEmail: String(prep.agent.email || '').toLowerCase(), by: ctx.user.id });
  if (!hadQ) obScheduleRun_();
  return { state: 'queued' };
};
function obScheduleRun_() {
  try {
    if (!ScriptApp.getProjectTriggers().some(function (t) { return t.getHandlerFunction() === 'obPacketRun'; })) ScriptApp.newTrigger('obPacketRun').timeBased().after(1000).create();
  } catch (e) { console.warn('obPacketRun trigger: ' + e); }
}
/** Arm the build as soon as Exhibit B exists, before the browser finishes finding tabs. */
function obHasHits_(q) { return !!(q && q.hits && q.hits.length); }
function obArmPacket_(fid, by) {
  var st = obJsonProp_('OBS_' + fid) || {};
  if (st.state === 'building' && Date.now() - Number(st.at) < 3 * 60 * 1000) return;
  if (!obHasHits_(obJsonProp_('OBQ_' + fid))) obSetJson_('OBQ_' + fid, { hits: [], at: Date.now(), by: by || '' });
  obSetJson_('OBS_' + fid, { state: 'queued', at: Date.now(), agentEmail: st.agentEmail || '', by: by || st.by || '', test: !!st.test });
  obScheduleRun_();
}
/** Step 3 (polled, admin rebuilds): queued → ready. The sign link stays available for six hours and is also kept in script properties. */
ACTIONS.obPacketStatus = function (ctx) {
  var fid = obFid_(ctx.body.id), st = obJsonProp_('OBS_' + fid);
  if (!st) return { state: 'none' };
  var me = String(ctx.user.email || '').toLowerCase();
  if (ctx.user.role !== 'admin' && me !== st.agentEmail && ctx.user.id !== st.by) fail_('Onboarding file not found.', 'NOT_FOUND');
  if (st.state === 'queued' && Date.now() - Number(st.at) > 90 * 1000) obScheduleRun_();   // a lost one-off trigger
  var out = { state: st.state, envelopeId: st.envelopeId || '', error: st.error || '', replaced: st.replaced || '', parts: st.parts || [], warn: st.warn || [] };
  if (st.state === 'ready' && (me === st.agentEmail || (st.test && ctx.user.role === 'admin'))) out.signUrl = obSignUrl_(fid);
  return out;
};

/** Trigger handler (also run by the 15-minute safety trigger). Builds and sends every queued packet. */
async function obPacketRun() {
  CTX = { body: {}, user: null, cache: {} };
  ensureSchema_();
  ScriptApp.getProjectTriggers().forEach(function (t) { if (t.getHandlerFunction() === 'obPacketRun') { try { ScriptApp.deleteTrigger(t); } catch (e) { } } });
  obHardDeletePending_();
  var keys = props_().getKeys().filter(function (k) { return /^OBQ_/.test(k); }), n = 0;
  for (var i = 0; i < keys.length; i++) {
    var fid = keys[i].slice(4), prep = obJsonProp_('OBP_' + fid), st = obJsonProp_('OBS_' + fid) || {}, waited = 0, q = obJsonProp_(keys[i]);
    while (prep && !obHasHits_(q) && waited < 20000) { Utilities.sleep(500); waited += 500; q = obJsonProp_(keys[i]); }
    q = obJsonProp_(keys[i]);
    if (!obHasHits_(q)) {
      var cur = obJsonProp_(keys[i]);
      if (obHasHits_(cur)) q = cur;
      else if (cur && prep) {
        var live = obJsonProp_(keys[i]);
        if (obHasHits_(live)) q = live;
        else {
          cur.waits = (cur.waits || 0) + 1;
          live = obJsonProp_(keys[i]);
          if (obHasHits_(live)) q = live;
          else if (cur.waits < 5) {
            if (obHasHits_(obJsonProp_(keys[i]))) q = obJsonProp_(keys[i]);
            else { obSetJson_(keys[i], cur); obScheduleRun_(); continue; }
          } else { if (!obHasHits_(obJsonProp_(keys[i]))) props_().deleteProperty(keys[i]); continue; }
        }
      } else { if (cur && !obHasHits_(cur)) props_().deleteProperty(keys[i]); continue; }
    }
    if (!prep || !obHasHits_(q)) continue;
    props_().deleteProperty(keys[i]);
    obSetJson_('OBS_' + fid, { state: 'building', at: Date.now(), agentEmail: st.agentEmail || '', by: st.by || '', test: !!prep.test });
    try {
      var r = await obBuildAndSend_(fid, prep, q);
      obSetJson_('OBS_' + fid, { state: 'ready', at: Date.now(), agentEmail: st.agentEmail, by: st.by, test: prep.test, envelopeId: r.envelopeId, replaced: r.replaced || '', parts: r.parts, warn: r.warn });
      n++;
    } catch (err) {
      console.error(err && err.stack || err);
      obSetJson_('OBS_' + fid, { state: 'error', at: Date.now(), agentEmail: st.agentEmail, by: st.by, error: String(err && err.message || err).slice(0, 300) });
      audit_('ob_packet_failed', '', { file: fid, error: String(err && err.message || err).slice(0, 300) });
    }
    obClearPrep_(fid);
  }
  return n;
}
(function () {   // the existing 15-minute safety trigger also picks up a queued packet whose one-off trigger was lost
  var base = finalizeSafety;
  finalizeSafety = async function () { var n = await base(); try { await obPacketRun(); } catch (e) { console.warn('obPacketRun (safety): ' + e); } return n; };
})();

/* ---------- packet parts (server copy of the 1.4.0 browser builder; same documents, same tabs) ---------- */
function obStampValue_(stamp, key) { key = String(key || '').replace(/^@/, '').trim(); return Object.prototype.hasOwnProperty.call(stamp, key) ? String(stamp[key] || '') : null; }
function obWinAnsi_(s) { return String(s).replace(/[\u2018\u2019]/g, "'").replace(/[\u201c\u201d]/g, '"').replace(/[\u2013\u2014]/g, '-').replace(/[^\x20-\x7e\u00a0-\u00ff]/g, ''); }
function obDrawFit_(L, page, font, text, box, maxSize) {
  text = obWinAnsi_(text); var size = Math.min(maxSize || 10, box.h * 0.8);
  while (size > 5 && font.widthOfTextAtSize(text, size) > box.w - 2) size -= 0.5;
  page.drawText(text, { x: box.x + 1, y: box.y + (box.h - size) / 2 + size * 0.2, size: size, font: font, color: L.rgb(0, 0, 0.03) });
}
function obFracBox_(page, f) { var W = page.getWidth(), H = page.getHeight(); return { x: f.x * W, y: H - (f.y + f.h) * H, w: f.w * W, h: f.h * H }; }
function obIcaTemplate_() {
  return all_('Templates').filter(function (t) { return t.deleted !== '1' && t.category === 'onboarding' && /\b(ICA|independent contractor)\b/i.test(t.name) && t.pdfFileId; })
    .sort(function (a, b) { return a.updatedAt < b.updatedAt ? 1 : -1; })[0] || null;
}
async function obIcaPart_(L, data) {
  var t = obIcaTemplate_(), st = data.stamp;
  if (!t) {
    if (!data.test) fail_('Add the C.A.R. Independent Contractor Agreement as an Onboarding template first (E-Sign → Templates → New Onboarding Template, name it “ICA …”, signer roles “Broker” and “Associate-Licensee”).', 'NO_ICA');
    var doc = await L.PDFDocument.create(), pg = doc.addPage([612, 792]), y = 720, sf = await doc.embedFont(L.StandardFonts.Helvetica), bf = await doc.embedFont(L.StandardFonts.HelveticaBold);
    pg.drawText('INDEPENDENT CONTRACTOR AGREEMENT – TEST PLACEHOLDER'.replace('–', '-'), { x: 54, y: y, size: 14, font: bf, color: L.rgb(0.6, 0, 0.03) }); y -= 24;
    ['This page stands in for the C.A.R. ICA (form ICA) in TEST onboardings only.', 'The real packet uses the ICA from your Onboarding templates.', '',
      'Broker: ' + st['broker.name'] + ', ' + st['broker.address'] + ', ' + st['broker.cityStateZip'] + ' · ' + st['broker.phone'],
      'Associate-Licensee: ' + st['agent.fullName'] + ' · DRE# ' + st['agent.dre'] + ' · ' + st['agent.licenseType'],
      'Address: ' + st['agent.addressFull'], 'Association: ' + st['broker.association'] + '   Effective: ' + st['agreement.date'],
      'Compensation (Exhibit B): ' + st['plan.split'] + ' · cap ' + st['plan.cap'] + (st['team.name'] ? ' · Team: ' + st['team.name'] : ''),
      '¶10 Auto insurance: ' + st['ins.baseline'] + ' / ' + st['ins.propertyDamage'] + ', broker as additional insured (agents who drive clients or display branding).',
      '¶16 Binding arbitration: Broker and Associate-Licensee initial below.'].forEach(function (s) { pg.drawText(obWinAnsi_(s), { x: 54, y: y, size: 10, font: sf }); y -= 16; });
    pg.drawText('Broker initials', { x: 54, y: 470, size: 9, font: sf }); pg.drawText('Associate-Licensee initials', { x: 300, y: 470, size: 9, font: sf });
    pg.drawText('Broker signature', { x: 54, y: 380, size: 9, font: sf }); pg.drawText('Associate-Licensee signature', { x: 300, y: 380, size: 9, font: sf });
    return { name: 'ICA (TEST placeholder)', note: 'no ICA template yet', bytes: await doc.save(), fields: [
      { recipient: 'B', type: 'initials', page: 1, x: 54 / 612, y: (792 - 505) / 792, w: 0.12, h: 0.035 }, { recipient: 'A', type: 'initials', page: 1, x: 300 / 612, y: (792 - 505) / 792, w: 0.12, h: 0.035 },
      { recipient: 'B', type: 'signature', page: 1, x: 54 / 612, y: (792 - 425) / 792, w: 0.35, h: 0.05 }, { recipient: 'A', type: 'signature', page: 1, x: 300 / 612, y: (792 - 425) / 792, w: 0.35, h: 0.05 },
      { recipient: 'A', type: 'date', page: 1, x: 300 / 612, y: (792 - 440) / 792, w: 0.2, h: 0.022 }, { recipient: 'B', type: 'date', page: 1, x: 54 / 612, y: (792 - 440) / 792, w: 0.2, h: 0.022 }] };
  }
  var doc2 = await L.PDFDocument.load(toU8_(DriveApp.getFileById(t.pdfFileId).getBlob().getBytes()), { ignoreEncryption: true }), helv = await doc2.embedFont(L.StandardFonts.Helvetica);
  try { var form = doc2.getForm(); form.getFields().forEach(function (fl) { var v = obStampValue_(st, fl.getName()); if (v !== null && fl.setText) fl.setText(obWinAnsi_(v)); }); form.updateFieldAppearances(helv); form.flatten(); } catch (e) { }
  var roleMap = {};
  json_(t.roles, []).forEach(function (r) { roleMap[r.key] = /broker/i.test(r.label) && !/associate/i.test(r.label) ? 'B' : 'A'; });
  var pages = doc2.getPages(), out = [];
  json_(t.fields, []).forEach(function (fl) {
    var v = /^@/.test(fl.label || '') ? obStampValue_(st, fl.label) : null;
    if (v !== null) { obDrawFit_(L, pages[fl.page - 1], helv, v, obFracBox_(pages[fl.page - 1], fl), 10); return; }
    out.push({ recipient: roleMap[fl.recipient] || 'A', type: fl.type, page: fl.page, x: fl.x, y: fl.y, w: fl.w, h: fl.h, required: fl.required, label: fl.label || '' });
  });
  return { name: 'Independent Contractor Agreement (C.A.R. ICA)', note: t.name, bytes: await doc2.save(), fields: out };
}
async function obExhibitPart_(L, prep, q) {
  var bytes = toU8_(DriveApp.getFileById(prep.exFileId).getBlob().getBytes());
  var src = await L.PDFDocument.load(bytes, { ignoreEncryption: true }), pages = src.getPageCount(), fields = [], warn = [];
  var hits = (q.hits || []).filter(function (h) { return h.page <= pages; });
  function sigAbove(hit, who) {
    var lineY = hit.y - 34 / hit.H;   // the signature lines sit ~24 pt above the label row
    fields.push({ recipient: who, type: 'signature', page: hit.page, x: 0.14, y: Math.max(0, lineY - 6 / hit.H), w: 0.38, h: 30 / hit.H });
    fields.push({ recipient: who, type: 'date', page: hit.page, x: 0.6, y: Math.max(0, lineY + 6 / hit.H), w: 0.25, h: 18 / hit.H });
  }
  var ag = hits.filter(function (x) { return x.needle === 'Agent Name'; }).pop(), br = hits.filter(function (x) { return x.needle === 'Enrique Esparza'; }).pop();
  if (ag) sigAbove(ag, 'A'); else { warn.push('Exhibit B: “Agent Name” line not found; agent signature placed at the end.'); fields.push({ recipient: 'A', type: 'signature', page: pages, x: 0.14, y: 0.8, w: 0.38, h: 0.04 }); }
  if (br) sigAbove(br, 'B'); else { warn.push('Exhibit B: broker signature line not found; placed at the end.'); fields.push({ recipient: 'B', type: 'signature', page: pages, x: 0.14, y: 0.88, w: 0.38, h: 0.04 }); }
  hits.filter(function (x) { return x.needle === 'Initials'; }).forEach(function (x) { fields.push({ recipient: 'A', type: 'initials', page: x.page, x: Math.min(0.9, x.x + 48 / x.W), y: Math.max(0, x.y - 16 / x.H), w: 0.09, h: 20 / x.H, required: true }); });
  return { name: 'Exhibit B', bytes: bytes, fields: fields, warn: warn };
}
async function obStaffDisclosurePart_(L, prep, q) {
  var bytes = toU8_(DriveApp.getFileById(prep.exFileId).getBlob().getBytes());
  var src = await L.PDFDocument.load(bytes, { ignoreEncryption: true }), pages = src.getPageCount(), fields = [], warn = [];
  var hits = (q.hits || []).filter(function (h) { return h.page <= pages; });
  var agentNeedle = prep.role === 'tc' ? 'Contractor Signature' : 'Staff Member Signature', brokerNeedle = prep.role === 'tc' ? 'ENESMA Signature' : 'Brokerage Signature';
  function signAt(hit, who) {   // signature + date go in the blank space just under the label
    var top = Math.min(hit.y + 10 / hit.H, 1 - 44 / hit.H);
    fields.push({ recipient: who, type: 'signature', page: hit.page, x: 0.1, y: top, w: 0.4, h: 30 / hit.H });
    fields.push({ recipient: who, type: 'date', page: hit.page, x: 0.58, y: top + 6 / hit.H, w: 0.25, h: 18 / hit.H });
  }
  var ag = hits.filter(function (x) { return x.needle === agentNeedle; }).pop(), br = hits.filter(function (x) { return x.needle === brokerNeedle; }).pop();
  if (ag) signAt(ag, 'A'); else { warn.push('Disclosure: signature line not found; placed at the end.'); fields.push({ recipient: 'A', type: 'signature', page: pages, x: 0.1, y: 0.75, w: 0.4, h: 0.04 }); }
  if (br) signAt(br, 'B'); else { warn.push('Disclosure: ENESMA signature line not found; placed at the end.'); fields.push({ recipient: 'B', type: 'signature', page: pages, x: 0.1, y: 0.88, w: 0.4, h: 0.04 }); }
  hits.filter(function (x) { return x.needle === 'Initials'; }).forEach(function (x) { fields.push({ recipient: 'A', type: 'initials', page: x.page, x: Math.min(0.9, x.x + 48 / x.W), y: Math.max(0, x.y - 16 / x.H), w: 0.09, h: 20 / x.H, required: true }); });
  return { name: prep.role === 'tc' ? 'TC Confidentiality, IP & Client Data Disclosure' : 'Staff Confidentiality, IP & Client Data Disclosure', bytes: bytes, fields: fields, warn: warn };
}
async function obAckPart_(L, data) {
  var st = data.stamp, doc = await L.PDFDocument.create(), pg = doc.addPage([612, 792]), sf = await doc.embedFont(L.StandardFonts.Helvetica), bf = await doc.embedFont(L.StandardFonts.HelveticaBold);
  var y = 724, gold = L.rgb(0.835, 0.745, 0.53);
  pg.drawRectangle({ x: 0, y: 770, width: 612, height: 22, color: L.rgb(0, 0, 0.03) }); pg.drawRectangle({ x: 0, y: 767, width: 612, height: 3, color: gold });
  pg.drawText('ENESMA REALTY', { x: 54, y: 776, size: 10, font: bf, color: L.rgb(0.98, 0.98, 0.98) });
  pg.drawText(obWinAnsi_('Policies & Procedures Manual – Acknowledgment of Receipt'), { x: 54, y: y, size: 15, font: bf }); y -= 30;
  function para(s, size) {
    var words = obWinAnsi_(s).split(' '), line = ''; size = size || 10.5;
    words.forEach(function (w) { var t = line ? line + ' ' + w : w; if (sf.widthOfTextAtSize(t, size) > 504) { pg.drawText(line, { x: 54, y: y, size: size, font: sf }); y -= size + 5; line = w; } else line = t; });
    if (line) { pg.drawText(line, { x: 54, y: y, size: size, font: sf }); y -= size + 5; } y -= 6;
  }
  if (data.staff) {
    para('I, ' + st['agent.fullName'] + ', acknowledge that I received access to the ENESMA Realty Policies & Procedures Manual (2026 edition) and its updates, that I have read it or will read it, and that I will follow it as a condition of my access to ENESMA systems. I am an independent contractor and not an employee of ENESMA Realty.');
    para('I understand that the Manual may be updated, that updates are announced in the Agent Hub, and that my access ends when my engagement ends.');
    y = Math.min(y, 300);
    pg.drawLine({ start: { x: 54, y: y - 40 }, end: { x: 330, y: y - 40 }, thickness: 0.7 }); pg.drawLine({ start: { x: 380, y: y - 40 }, end: { x: 558, y: y - 40 }, thickness: 0.7 });
    pg.drawText('Signature', { x: 54, y: y - 52, size: 9, font: sf }); pg.drawText('Date', { x: 380, y: y - 52, size: 9, font: sf });
    pg.drawText(obWinAnsi_(st['agent.fullName']), { x: 54, y: y - 66, size: 10, font: bf });
    return { name: 'Policies & Procedures acknowledgment', bytes: await doc.save(), fields: [
      { recipient: 'A', type: 'signature', page: 1, x: 54 / 612, y: (792 - (y - 40) - 30) / 792, w: 270 / 612, h: 30 / 792 },
      { recipient: 'A', type: 'date', page: 1, x: 380 / 612, y: (792 - (y - 40) - 18) / 792, w: 170 / 612, h: 18 / 792 }] };
  }
  para('I, ' + st['agent.fullName'] + ' (DRE# ' + st['agent.dre'] + '), acknowledge that I received access to the ENESMA Realty Policies & Procedures Manual (2026 edition) and its updates in the Agent Hub, that I have read it or will read it before conducting any licensed activity, and that I agree to follow it as a condition of my Independent Contractor Agreement with ' + st['broker.name'] + '.');
  para('In particular I understand that:');
  ['I submit every transaction document to the Transaction Center within 48 hours (Manual §4).', 'I do not perform property management or business opportunity brokerage through ENESMA Realty (§4.5).',
    'If I drive clients or display branded material on a vehicle, I carry at least ' + st['ins.baseline'] + ' / ' + st['ins.propertyDamage'] + ' auto liability with ENESMA Realty as additional insured, give proof before doing so and at every renewal; all other business driving meets the California minimum (§9.6).',
    'I complete broker orientation within 30 days of my effective date; ENESMA Realty provides E&O coverage (§2).', 'Either party may end the affiliation at any time in writing; my access ends and the DRE is notified (§6.8).',
    'The Manual may be updated; updates are announced in the Agent Hub and bind me from their effective date.'].forEach(function (s) { para('-  ' + s, 10); });
  y = Math.min(y, 300);
  pg.drawLine({ start: { x: 54, y: y - 40 }, end: { x: 330, y: y - 40 }, thickness: 0.7 }); pg.drawLine({ start: { x: 380, y: y - 40 }, end: { x: 558, y: y - 40 }, thickness: 0.7 });
  pg.drawText('Associate-Licensee signature', { x: 54, y: y - 52, size: 9, font: sf }); pg.drawText('Date', { x: 380, y: y - 52, size: 9, font: sf });
  pg.drawText(obWinAnsi_(st['agent.fullName']), { x: 54, y: y - 66, size: 10, font: bf });
  return { name: 'Policies & Procedures acknowledgment', bytes: await doc.save(), fields: [
    { recipient: 'A', type: 'signature', page: 1, x: 54 / 612, y: (792 - (y - 40) - 30) / 792, w: 270 / 612, h: 30 / 792 },
    { recipient: 'A', type: 'date', page: 1, x: 380 / 612, y: (792 - (y - 40) - 18) / 792, w: 170 / 612, h: 18 / 792 }] };
}
function obW9Bytes_() {
  var id = prop_('OB_W9_FILE_ID');
  if (id) { try { var f = DriveApp.getFileById(id); if (!f.isTrashed()) return f.getBlob().getBytes(); } catch (e) { } }
  var r = UrlFetchApp.fetch(ES.APP_URL + 'assets/onboarding/fw9.pdf', { muteHttpExceptions: true });
  if (r.getResponseCode() !== 200) fail_('Could not load the IRS W-9 (assets/onboarding/fw9.pdf).');
  var bytes = r.getContent();
  props_().setProperty('OB_W9_FILE_ID', saveFile_('System', 'IRS fw9 (Rev. March 2024).pdf', bytes));
  return bytes;
}
async function obW9Part_(L, data) {
  var st = data.stamp, full = await L.PDFDocument.load(toU8_(obW9Bytes_())), doc = await L.PDFDocument.create(), helv = await full.embedFont(L.StandardFonts.Helvetica);
  var form = full.getForm();
  function set(name, v) { try { form.getTextField(name).setText(obWinAnsi_(v || '')); } catch (e) { } }
  set('topmostSubform[0].Page1[0].f1_01[0]', st['agent.fullName']);
  set('topmostSubform[0].Page1[0].Address_ReadOrder[0].f1_07[0]', st['agent.address']);
  set('topmostSubform[0].Page1[0].Address_ReadOrder[0].f1_08[0]', st['agent.cityStateZip']);
  try { form.updateFieldAppearances(helv); } catch (e) { }
  form.flatten();
  var copied = await doc.copyPages(full, [0]); doc.addPage(copied[0]);
  function R(x1, y1, x2, y2) { return { x: x1 / 612, y: (792 - y2) / 792, w: (x2 - x1) / 612, h: (y2 - y1) / 792 }; }
  function F(o, r) { Object.keys(r).forEach(function (k) { o[k] = r[k]; }); return o; }
  return { name: 'IRS Form W-9 (Rev. March 2024)', bytes: await doc.save(), fields: [
    F({ recipient: 'A', type: 'text', page: 1, required: false, label: 'Business name (optional)' }, R(59, 636, 576, 650)),
    F({ recipient: 'A', type: 'checkbox', page: 1, required: false, label: 'Individual/sole proprietor' }, R(72, 603, 82, 613)),
    F({ recipient: 'A', type: 'checkbox', page: 1, required: false, label: 'LLC' }, R(72, 589, 82, 599)),
    F({ recipient: 'A', type: 'text', page: 1, required: false, label: 'LLC tax class (C, S or P)' }, R(418, 589, 446, 600)),
    F({ recipient: 'A', type: 'checkbox', page: 1, required: false, label: 'S corporation' }, R(251, 603, 261, 613)),
    F({ recipient: 'A', type: 'checkbox', page: 1, required: false, label: 'C corporation' }, R(179, 603, 189, 613)),
    F({ recipient: 'A', type: 'text', page: 1, required: false, label: 'SSN (or leave blank and give EIN)' }, R(418, 398, 576, 418)),
    F({ recipient: 'A', type: 'text', page: 1, required: false, label: 'EIN' }, R(418, 350, 576, 370)),
    F({ recipient: 'A', type: 'signature', page: 1 }, R(112, 192, 370, 214)),
    F({ recipient: 'A', type: 'date', page: 1 }, R(410, 194, 560, 208))] };
}
/** Builds the one packet. Returns { bytes, pages, fields, parts, warn }. */
async function obBuildPacket_(prep, q) {
  var L = loadPdfLib_(), data = { stamp: prep.stamp, test: prep.test, staff: !!prep.staff };
  var doc = await L.PDFDocument.create();
  var parts = prep.staff ? [await obStaffDisclosurePart_(L, prep, q), await obAckPart_(L, data), await obW9Part_(L, data)]
    : [await obIcaPart_(L, data), await obExhibitPart_(L, prep, q), await obAckPart_(L, data), await obW9Part_(L, data)];
  var fields = [], warn = [], offset = 0;
  for (var i = 0; i < parts.length; i++) {
    var src = await L.PDFDocument.load(parts[i].bytes, { ignoreEncryption: true }), idx = src.getPageIndices(), cp = await doc.copyPages(src, idx);
    cp.forEach(function (p) { doc.addPage(p); });
    parts[i].fields.forEach(function (x) { var c = {}; Object.keys(x).forEach(function (k) { c[k] = x[k]; }); c.page = x.page + offset; fields.push(c); });
    parts[i].firstPage = offset + 1; parts[i].pages = idx.length; offset += idx.length; (parts[i].warn || []).forEach(function (w) { warn.push(w); });
  }
  if (!fields.some(function (x) { return x.recipient === 'B' && x.type === 'signature'; })) fail_('The packet has no broker signature field.');
  doc.setTitle('ENESMA Realty Onboarding Packet – ' + (prep.agent.name || ''));
  return { bytes: await doc.save(), pages: offset, fields: fields, parts: parts.map(function (p) { return { name: p.name, firstPage: p.firstPage, pages: p.pages, note: p.note || '' }; }), warn: warn };
}

/** Onboarding sign-in-place: create the envelope without the signer invitation. Completion mail and the broker's later turn mail are outside this call. */
function obCreateEmbedded_(ctx) {
  var fetch = UrlFetchApp.fetch, fetchAll = UrlFetchApp.fetchAll, mail = MailApp.sendEmail;
  var gmail = (typeof GmailApp !== 'undefined') ? GmailApp.sendEmail : null;
  function quiet(url) { return /gmail\.googleapis\.com\/.*messages\/send/.test(String(url || '')); }
  function fake() { return { getResponseCode: function () { return 200; }, getContentText: function () { return '{"id":"embedded"}'; }, getHeaders: function () { return {}; }, getAllHeaders: function () { return {}; } }; }
  UrlFetchApp.fetch = function (url) { if (quiet(url)) return fake(); return fetch.apply(UrlFetchApp, arguments); };
  if (fetchAll) UrlFetchApp.fetchAll = function (reqs) {
    return (reqs || []).map(function (r) { return quiet(r && r.url) ? fake() : fetchAll.call(UrlFetchApp, [r])[0]; });
  };
  MailApp.sendEmail = function () { return; };
  if (gmail) GmailApp.sendEmail = function () { return; };
  try { return OB_BASE_CREATE_(ctx); }
  finally { UrlFetchApp.fetch = fetch; UrlFetchApp.fetchAll = fetchAll; MailApp.sendEmail = mail; if (gmail) GmailApp.sendEmail = gmail; }
}
/** Builds, sends (agent first, broker countersigns), links it on the TC file and deletes the packet it replaces. */
async function obBuildAndSend_(fid, prep, q) {
  var pk = await obBuildPacket_(prep, q);
  var broker = prep.broker || {}, agent = prep.agent || {};
  if (!broker.userId || !broker.email) fail_('The broker account is not set up in the Transaction Center.', 'SETUP');
  var prev = prop_('OB_FILEENV_' + fid) || prep.prev || '';
  if (prev && obAgentHasSigned_(prev)) fail_('The agent already signed the current packet; it can’t be replaced.', 'LOCKED');
  var replacing = !!prev && !!find_('Envelopes', prev);
  var msg = (prep.staff ? 'One envelope, three documents: the ' + (prep.role === 'tc' ? 'TC' : 'Staff') + ' Confidentiality, IP & Client Data Disclosure, the Policies & Procedures acknowledgment and an IRS W-9. You sign first; the broker countersigns.' : 'One envelope, four documents: Independent Contractor Agreement, Exhibit B (commission terms), Policies & Procedures acknowledgment and IRS W-9. You sign first; the broker countersigns.') +
    (replacing ? '\n\nThis UPDATED packet replaces the one we sent earlier (the earlier link no longer works). Please review and sign this version.' : '');
  CTX.user = { id: broker.userId, email: String(broker.email).toLowerCase(), name: broker.name || ES.BRAND, role: 'admin' };
  var origToken = randomToken_, captured = [];
  randomToken_ = function () { var t = origToken(); captured.push(t); return t; };
  var out, packetBody = {
    name: 'ENESMA Realty Onboarding Packet – ' + (agent.name || '') + (prep.test && String(agent.name || '').indexOf('(TEST)') < 0 ? ' (TEST)' : ''),
    subject: (replacing ? 'Updated: ' : '') + 'Your ENESMA Realty agreement packet – review & sign',
    message: msg, orderMode: 'sequential', pages: pk.pages, pdf: Utilities.base64Encode(fromU8_(pk.bytes)),
    recipients: [{ key: 'A', name: agent.name, email: agent.email, roleLabel: ES.OB_AGENT_ROLE, order: 1 }, { key: 'B', name: broker.name, email: broker.email, roleLabel: ES.OB_BROKER_ROLE, order: 2 }],
    fields: pk.fields };
  if (q.embedded === true) packetBody.embedded = true;
  try {
    out = (q.embedded === true ? obCreateEmbedded_ : OB_BASE_CREATE_)({ body: packetBody, user: CTX.user });
  } finally { randomToken_ = origToken; }
  var envId = out.envelope.id;
  props_().setProperty('OB_ENV_' + envId, fid);
  props_().setProperty('OB_FILEENV_' + fid, envId);
  if (captured.length) obRememberSign_(fid, captured[captured.length - 1]);
  obSignStorePublishCaptured_(captured, envId);
  var linked = obHookCall_('obPacketLinked', 'OBLNK', fid, envId, '', {});
  var old = [prev, linked.previousEnvelopeId].filter(function (x, i, a) { return x && x !== envId && a.indexOf(x) === i; });
  old.forEach(function (id) { try { obPurgePacket_(id, 'Replaced by updated packet ' + envId, { silent: true }); } catch (e) { audit_('ob_packet_delete_failed', id, { error: String(e.message || e) }); } });
  audit_('ob_packet_built', envId, { file: fid, pages: pk.pages, fields: pk.fields.length, parts: pk.parts.map(function (p) { return p.name; }), replaced: old.join(',') });
  return { envelopeId: envId, replaced: old.join(','), parts: pk.parts, warn: pk.warn };
}
var OB_BASE_CREATE_;   // the core createEnvelope (captured above, before the 1.4.0 wrapper replaced it; no initializer on purpose)

/* ---------- broker preview: the envelope's PDF + every tab ---------- */
ACTIONS.obPacketPreview = function (ctx) {
  var fid = obFid_(ctx.body.id), envId = prop_('OB_FILEENV_' + fid), e = envId ? find_('Envelopes', envId) : null;
  if (!e || e.deletedAt) return { none: true };
  var recs = recipientsOf_(e.id), who = {};
  recs.forEach(function (r) { who[r.id] = r.roleLabel === ES.OB_BROKER_ROLE ? 'B' : 'A'; });
  return { envelope: envelopeOut_(e, false), pdf: Utilities.base64Encode(DriveApp.getFileById(e.pdfFileId).getBlob().getBytes()),
    fields: json_(e.fields, []).map(function (f) { return { who: who[f.recipient] || '?', type: f.type, page: f.page, x: f.x, y: f.y, w: f.w, h: f.h, label: f.label || '' }; }) };
};

/* ---------- the agent signed → lock the terms on the TC ---------- */
function obAgentHasSigned_(envId) {
  return recipientsOf_(envId).some(function (r) { return r.roleLabel === ES.OB_AGENT_ROLE && r.status === 'signed'; });
}
function obNotifyAgentSigned_(fid, envId) {
  try { obHookCall_('obAgentSigned', 'OBSIG', fid, envId, '', {}); props_().deleteProperty('OB_SIGERR_' + envId); }
  catch (e) { props_().setProperty('OB_SIGERR_' + envId, String(e.message || e).slice(0, 200)); audit_('ob_agent_signed_hook_failed', envId, { error: String(e.message || e) }); }
}
(function () {
  var base = ACTIONS.signSubmit;
  ACTIONS.signSubmit = function (ctx) {
    var pre = null; try { pre = signerByToken_(ctx.body.token); } catch (e) { pre = null; }
    var origToken = randomToken_, captured = [];
    randomToken_ = function () { var t = origToken(); captured.push(t); return t; };
    var out;
    try { out = base(ctx); }
    finally { randomToken_ = origToken; }
    try {
      var fid = pre && prop_('OB_ENV_' + pre.e.id);
      if (fid && pre.r.roleLabel === ES.OB_AGENT_ROLE) obNotifyAgentSigned_(fid, pre.e.id);
    } catch (e) { }
    try {
      var envId = pre && pre.e ? pre.e.id : '';
      obSignStorePublishKnown_(envId, [ctx.body.token].concat(captured));
    } catch (e3) { audit_('ob_sign_store_failed', pre && pre.e ? pre.e.id : '', { error: String(e3.message || e3).slice(0, 200) }); }
    return out;
  };
})();

/* ---------- auto-delete of canceled / voided / replaced packets (unsigned only) ---------- */
function obPacketSigned_(e) {
  return e.status === 'completed' || e.status === 'finalizing' || !!e.finalFileId || recipientsOf_(e.id).some(function (r) { return r.status === 'signed'; });
}
/** Deletes an UNSIGNED onboarding packet: Drive files + packet folder, recipient and envelope rows, its properties.
 *  Leaves exactly one audit line. A packet with any signature (or completed) is never deleted: { kept: true }. */
function obPurgePacket_(envId, reason, opt) {
  opt = opt || {};
  try { obSignStoreDropEnvelope_(String(envId || '')); } catch (err) { }
  var e = find_('Envelopes', String(envId || ''));
  if (!e) return { gone: true };
  if (!prop_('OB_ENV_' + e.id)) return { skipped: 'not an onboarding packet' };
  if (obPacketSigned_(e) && !opt.force) return { kept: true, status: e.status };
  var fid = prop_('OB_ENV_' + e.id), recs = recipientsOf_(e.id);
  var agent = recs.filter(function (r) { return r.roleLabel === ES.OB_AGENT_ROLE; })[0] || recs[0] || {};
  // 1) links stop working at once
  recs.forEach(function (r) { if (r.tokenHash) update_('Recipients', r, { tokenHash: '' }); });
  // 2) Drive: original PDF, any signature images, the packet folder
  var ids = [e.pdfFileId, e.certFileId].concat(opt.force ? [e.finalFileId] : []);
  recs.forEach(function (r) { var s = json_(r.sigFileIds, {}); Object.keys(s).forEach(function (k) { ids.push(s[k]); }); });
  ids.filter(Boolean).forEach(function (id) { try { DriveApp.getFileById(id).setTrashed(true); } catch (err) { } });
  try { var pf = findPacketFolder_(e); if (pf) pf.setTrashed(true); } catch (err) { }
  // 3) rows: hard delete (bottom-up). If the finalizer is running it may hold row numbers, so blank the rows instead and
  //    finish the delete on the next run.
  var busy = Number(prop_('FINALIZING_UNTIL', '0')) > Date.now();
  if (busy) {
    obBlankRow_('Recipients', recs); obBlankRow_('Envelopes', [e]);
    props_().setProperty('OB_HARDDEL_' + e.id, '1');
  } else obDeleteRows_(e.id);
  ['OB_ENV_', 'OB_ERR_', 'OB_DONE_', 'OB_SIGERR_', 'CDA_TXN_'].forEach(function (k) { props_().deleteProperty(k + e.id); });
  if (fid && prop_('OB_FILEENV_' + fid) === e.id) props_().deleteProperty('OB_FILEENV_' + fid);
  audit_('ob_packet_deleted', e.id, { agent: agent.name ? agent.name + ' <' + agent.email + '>' : '', canceledAt: nowIso_(), reason: line_(reason, 160) });
  return { deleted: true, envelopeId: e.id };
}
function obBlankRow_(table, rows) {
  var cols = TABLES[table];
  rows.forEach(function (r) { var p = {}; cols.forEach(function (c) { if (c !== 'id') p[c] = ''; }); if (table === 'Envelopes') { p.status = 'deleted'; p.deletedAt = nowIso_(); } update_(table, r, p); });
}
function obDeleteRows_(envId) {
  var lock = LockService.getScriptLock(), mine = false;
  try { if (!lock.hasLock || !lock.hasLock()) { lock.waitLock(20000); mine = true; } } catch (e) { }
  try {
    CTX.cache = {};
    var recRows = all_('Recipients').filter(function (r) { return r.envelopeId === envId; }).map(function (r) { return r._row; }).sort(function (a, b) { return b - a; });
    recRows.forEach(function (n) { sheet_('Recipients').deleteRow(n); });
    var env = find_('Envelopes', envId);
    if (env) sheet_('Envelopes').deleteRow(env._row);
    CTX.cache = {};
    props_().deleteProperty('OB_HARDDEL_' + envId);
  } finally { if (mine) { try { lock.releaseLock(); } catch (e) { } } }
}
function obHardDeletePending_() {
  if (Number(prop_('FINALIZING_UNTIL', '0')) > Date.now()) return;
  props_().getKeys().filter(function (k) { return /^OB_HARDDEL_/.test(k); }).forEach(function (k) { try { obDeleteRows_(k.slice(11)); } catch (e) { } });
}
/** Delete-record path (test or canceled-unsigned only; the caller checked): void if live, then remove the packet outright. */
function obDeletePacketForce_(envId, reason, user) {
  var e = find_('Envelopes', String(envId || ''));
  if (!e) return { gone: true };
  if (e.status === 'sent') OB_BASE_VOID_({ body: { id: e.id, reason: reason }, user: user });
  CTX.cache = {};
  var r = obPurgePacket_(e.id, reason, { force: true });
  audit_('ob_packet_force_deleted', e.id, { reason: line_(reason, 160) });
  return r;
}
/** Cancel from the onboarding page: void (the agent gets the core "voided" email) and delete when nobody signed. */
function obCancelPacket_(envId, reason, user) {
  var e = find_('Envelopes', String(envId || ''));
  if (!e) return { gone: true };
  if (e.status === 'sent') OB_BASE_VOID_({ body: { id: e.id, reason: reason }, user: user });
  CTX.cache = {};
  var r = obPurgePacket_(e.id, reason);
  return r.kept ? { kept: true, text: 'Voided. Kept because someone already signed it.' } : r;
}
var OB_BASE_VOID_ = ACTIONS.voidEnvelope;
(function () {   // voiding an onboarding packet anywhere in E-Sign (e.g. the envelope page) deletes it when unsigned
  ACTIONS.voidEnvelope = function (ctx) {
    var id = String(ctx.body.id || '');
    try { obSignStoreDropEnvelope_(id); } catch (e) { }
    var out = OB_BASE_VOID_(ctx);
    if (prop_('OB_ENV_' + id)) {
      CTX.cache = {};
      var r = obPurgePacket_(id, line_(ctx.body.reason, 160) || 'Voided by sender');
      if (r.deleted) { out.deleted = true; out.text = 'Voided and deleted (nobody had signed). The onboarding page can send a fresh packet.'; }
    }
    return out;
  };
})();

/** Admin, read-only: how many canceled (voided / declined) packets exist today. Deletes nothing. */
ACTIONS.obCanceledCount = function () {
  var rows = all_('Envelopes').filter(function (e) { return !e.deletedAt && (e.status === 'voided' || e.status === 'declined'); });
  var ob = rows.filter(function (e) { return !!prop_('OB_ENV_' + e.id) || /onboarding/i.test(e.name); });
  return { onboarding: ob.length, onboardingUnsigned: ob.filter(function (e) { return !obPacketSigned_(e); }).length, allCanceled: rows.length,
    list: ob.map(function (e) { return { id: e.id, name: e.name, status: e.status, voidedAt: e.voidedAt, reason: e.voidReason, signed: obPacketSigned_(e) }; }) };
};
/** Same count from the Apps Script editor (Run → obCountCanceledPackets, then View → Logs). Read-only. */
function obCountCanceledPackets() {
  CTX = { body: {}, user: null, cache: {} };
  var r = ACTIONS.obCanceledCount();
  console.log(JSON.stringify(r, null, 2));
  return r;
}

/* =============================== 1.6.0 · Agent Records (retention) =============================== */
function obRecordIds_() {   // envelope ids that are agent records (onboarding / offboarding), from the existing OB_ENV_ marker
  var out = {};
  props_().getKeys().forEach(function (k) { if (/^OB_ENV_/.test(k)) out[k.slice(7)] = prop_(k); });
  return out;
}
function obYmd_(d) { return Utilities.formatDate(d, 'America/Los_Angeles', 'yyyy-MM-dd'); }
/** left date + 3 years, as a Pacific yyyy-mm-dd. Blank when the date is blank or bad. */
function obKeepUntil_(leftIso) {
  if (!leftIso) return '';
  var d = new Date(leftIso); if (isNaN(d.getTime())) return '';
  d.setUTCFullYear(d.getUTCFullYear() + ES.OB_RETAIN_YEARS);
  return obYmd_(d);
}
/** Retention for one agent file (summary from the TC obList, or null when unknown) and its envelope row.
 *  locked = within retention (active, offboarding, unknown, or left < 3 years ago). eligible = past keep-until (a flag only). */
function obRetention_(file, env, todayYmd) {
  todayYmd = todayYmd || obYmd_(new Date());
  var st = file ? String(file.status || '') : '', left = '', agentStatus = 'Unknown', label = 'Unknown';
  if (!file) { agentStatus = 'Unknown'; }
  else if (st === 'terminated') { agentStatus = 'Left'; left = file.terminatedAt || ''; }
  else if (st === 'canceled') { agentStatus = 'Canceled'; left = (env && env.voidedAt) || file.updatedAt || ''; }
  else if (st === 'offboarding') { agentStatus = 'Offboarding'; }
  else if (st === 'active') { agentStatus = 'Active'; }
  else { agentStatus = 'Onboarding'; }
  var keepUntil = obKeepUntil_(left);
  var ended = agentStatus === 'Left' || agentStatus === 'Canceled';
  var locked = !(ended && keepUntil && todayYmd >= keepUntil);
  return { agentStatus: agentStatus, leftAt: left, keepUntil: keepUntil, locked: locked, eligible: ended && !!keepUntil && !locked };
}
function obTcFiles_() {   // admin only; one Transaction Center call per request. null when the TC can't be reached (guards then fail closed)
  if (CTX && CTX.obFiles !== undefined) return CTX.obFiles;
  var files = null, directory = [];
  try {
    var res = tcCall_({ action: 'obList', token: CTX.tcToken, asRole: 'admin' });
    if (res && res.ok && res.data && res.data.files) {
      files = {};
      res.data.files.forEach(function (f) { files[f.id] = f; });
      directory = res.data.directory || [];
    }
  } catch (e) { files = null; }
  if (CTX) { CTX.obFiles = files; CTX.obDirectory = directory; }
  return files;
}
function obJoinRoles_(roles) {
  var names = { agent: 'Agent', team_leader: 'Team Leader', team: 'Team Leader', tc: 'TC', admin: 'Admin' };
  var order = ['agent', 'team_leader', 'tc', 'admin'], have = {}, list = [];
  (roles || []).forEach(function (r) {
    r = String(r || '').trim().toLowerCase();
    if (r === 'team') r = 'team_leader';
    if (names[r]) have[r] = 1;
  });
  order.forEach(function (r) { if (have[r]) list.push(names[r]); });
  return list.join(' · ') || 'Agent';
}
function obRecordRoles_(f) {
  var roles = f && f.roles && f.roles.length ? f.roles.slice() : [f ? (f.role || 'agent') : 'agent'];
  if (f && f.accountRoles && f.accountRoles.length) {
    f.accountRoles.forEach(function (r) {
      if (r === 'admin' && roles.indexOf('admin') < 0) return;
      if (roles.indexOf(r) < 0) roles.push(r);
    });
  }
  return roles;
}
function obPersonRoles_(fileRoles, dirHit) {
  var out = [], src = (fileRoles && fileRoles.length) ? fileRoles : [];
  src.forEach(function (r) {
    r = String(r || '').trim().toLowerCase();
    if (r === 'team') r = 'team_leader';
    if (r && out.indexOf(r) < 0) out.push(r);
  });
  if (!out.length) out.push('agent');
  return out;
}
function obRecordInfo_(envId, env) {
  var fid = prop_('OB_ENV_' + envId), files = obTcFiles_(), f = files && fid ? files[fid] : null;
  var r = obRetention_(f || null, env || find_('Envelopes', envId));
  if (f && f.isTest) r.locked = false;   // test records are exempt from the retention guard
  r.fileId = fid || ''; r.file = f || null;
  return r;
}
function obRecordBlock_(envId, how) {
  var e = find_('Envelopes', String(envId || ''));
  if (!e || !prop_('OB_ENV_' + e.id) || !obPacketSigned_(e)) return;
  var r = obRecordInfo_(e.id, e);
  if (!r.locked) return;
  audit_('ob_record_delete_blocked', e.id, { how: how || '', keepUntil: r.keepUntil, status: r.agentStatus });
  fail_('This is an agent record. It is kept ' + (r.keepUntil ? 'until ' + r.keepUntil : 'while the agent is with ENESMA and for ' + ES.OB_RETAIN_YEARS + ' years after they leave') + ' and cannot be deleted.', 'RETENTION');
}

(function () {   // regular lists never show agent records
  var baseList = ACTIONS.listEnvelopes, baseDocs = ACTIONS.listDocuments, baseGet = ACTIONS.getEnvelope, baseDel = ACTIONS.deleteDocument;
  ACTIONS.listEnvelopes = function (ctx) {
    var out = baseList(ctx), ids = obRecordIds_();
    out.envelopes = (out.envelopes || []).filter(function (e) { return !Object.prototype.hasOwnProperty.call(ids, e.id); });
    return out;
  };
  ACTIONS.listDocuments = function (ctx) {
    var out = baseDocs(ctx), ids = obRecordIds_();
    out.documents = (out.documents || []).filter(function (d) { return !Object.prototype.hasOwnProperty.call(ids, d.envelopeId); });
    return out;
  };
  ACTIONS.getEnvelope = function (ctx) {
    var out = baseGet(ctx), id = out && out.envelope && out.envelope.id;
    if (id && prop_('OB_ENV_' + id)) {
      out.envelope.agentRecord = true;
      if (ctx.user.role === 'admin') { var r = obRecordInfo_(id); out.envelope.keepUntil = r.keepUntil; out.envelope.recordLocked = r.locked; out.envelope.agentStatus = r.agentStatus; }
    }
    return out;
  };
  ACTIONS.deleteDocument = function (ctx) {
    var d = find_('Documents', String(ctx.body.id || ''));
    if (d) obRecordBlock_(d.envelopeId, 'deleteDocument');
    return baseDel(ctx);
  };
})();
var OB_BASE_PURGE_DOC_ = purgeDocument_;
purgeDocument_ = function (d, by) {   // the daily 7-year purge (by = 'retention') never removes a signed agent record
  var e = d && find_('Envelopes', d.envelopeId);
  if (e && prop_('OB_ENV_' + e.id) && obPacketSigned_(e) && (!by || by === 'retention')) return;
  return OB_BASE_PURGE_DOC_(d, by);
};

/** Admin, read-only. One entry per agent that has onboarding / offboarding envelopes. */
ACTIONS.agentRecords = function (ctx) {
  var ids = obRecordIds_(), files = obTcFiles_(), today = obYmd_(new Date()), groups = {}, order = [];
  all_('Envelopes').forEach(function (e) {
    if (e.deletedAt || !Object.prototype.hasOwnProperty.call(ids, e.id)) return;
    var fid = ids[e.id] || '', f = files && files[fid] ? files[fid] : null, key = fid || e.id;
    var recs = recipientsOf_(e.id), who = recs.filter(function (r) { return r.roleLabel === ES.OB_AGENT_ROLE; })[0] || recs[0] || {};
    var signed = obPacketSigned_(e);
    if (!groups[key]) {
      var rt = obRetention_(f, e, today);
      var fileRoles = obRecordRoles_(f);
      groups[key] = { fileId: fid, userId: f ? (f.userId || '') : '', role: f ? (f.role || 'agent') : 'agent', roles: obPersonRoles_(fileRoles), roleLabel: obJoinRoles_(fileRoles), name: f ? f.name : (who.name || 'Unknown agent'), email: f ? f.email : (who.email || ''), dre: f ? (f.dre || '') : '', isTest: !!(f && f.isTest),
        agentStatus: rt.agentStatus, leftAt: rt.leftAt, keepUntil: rt.keepUntil, locked: rt.locked, eligible: rt.eligible, envelopes: [] };
      order.push(key);
    }
    var g = groups[key];
    var kind = /offboard/i.test(e.name) ? 'Offboarding' : 'Onboarding';
    g.envelopes.push({ id: e.id, name: e.name, kind: kind, status: e.status, createdAt: e.createdAt, sentAt: e.sentAt, completedAt: e.completedAt, voidedAt: e.voidedAt,
      signed: signed, hasSignedPdf: !!e.finalFileId, protected: signed && g.locked,
      recipients: recs.map(function (r) { return { name: r.name, roleLabel: r.roleLabel, status: r.status }; }) });
    if (g.agentStatus === 'Canceled' && !g.leftAt && e.voidedAt) { g.leftAt = e.voidedAt; g.keepUntil = obKeepUntil_(e.voidedAt); g.locked = !(g.keepUntil && today >= g.keepUntil); g.eligible = !g.locked; }
  });
  // TC / Admin have no packet but are still agent records (kept 3 years after they leave)
  if (files) Object.keys(files).forEach(function (k) {
    var f = files[k]; if (!f.staff || groups[k]) return;
    var rt = obRetention_(f, null, today);
    var fileRoles = obRecordRoles_(f);
    groups[k] = { fileId: k, userId: f.userId || '', role: f.role, roles: obPersonRoles_(fileRoles), roleLabel: obJoinRoles_(fileRoles), name: f.name, email: f.email, dre: f.dre || '', isTest: !!f.isTest, agentStatus: rt.agentStatus, leftAt: rt.leftAt, keepUntil: rt.keepUntil, locked: rt.locked, eligible: rt.eligible, envelopes: [] };
    order.push(k);
  });
  var directory = (CTX && CTX.obDirectory) || [];
  var usedAdmin = {};
  order.forEach(function (k) {
    var g = groups[k];
    if ((g.roles || []).indexOf('admin') < 0) return;
    if (g.userId) usedAdmin['id:' + g.userId] = 1;
    if (g.email) usedAdmin['em:' + String(g.email).toLowerCase()] = 1;
  });
  directory.forEach(function (d) {
    var id = d.id || '', em = String(d.email || '').toLowerCase();
    var roles = (d.roles && d.roles.length) ? d.roles.slice() : ['admin'];
    if (d.owner && roles.indexOf('admin') < 0) roles.unshift('admin');
    if (roles.indexOf('admin') < 0) return;
    if ((id && usedAdmin['id:' + id]) || (em && usedAdmin['em:' + em])) return;
    var key = 'user:' + (id || em);
    if (groups[key]) return;
    groups[key] = { fileId: '', userId: id, role: 'admin', roles: ['admin'], roleLabel: 'Admin', name: d.name || em, email: em, dre: '', isTest: false, agentStatus: 'Active', leftAt: '', keepUntil: '', locked: true, eligible: false, envelopes: [] };
    order.push(key);
    if (id) usedAdmin['id:' + id] = 1;
    if (em) usedAdmin['em:' + em] = 1;
  });
  var rank = { Onboarding: 0, Active: 0, Offboarding: 1, Left: 2, Canceled: 3, Unknown: 4 };
  var list = order.map(function (k) { var g = groups[k]; g.envelopes.sort(function (a, b) { return String(b.createdAt) < String(a.createdAt) ? -1 : 1; }); return g; })
    .sort(function (a, b) { return (rank[a.agentStatus] - rank[b.agentStatus]) || a.name.localeCompare(b.name); });
  return { retentionYears: ES.OB_RETAIN_YEARS, today: today, tcReachable: !!files, agents: list };
};

/* Resend and "fix signer" mint a new token and kill the old one. Decline cancels the envelope. */
obSignStoreWrapMint_('resendInvite');
obSignStoreWrapMint_('updateRecipient');
(function () {
  var base = ACTIONS.signDecline;
  if (typeof base !== 'function') return;
  ACTIONS.signDecline = function (ctx) {
    var envId = '';
    try { var pre = signerByToken_(ctx.body.token); envId = pre && pre.e ? pre.e.id : ''; } catch (e) { }
    var out = base(ctx);
    if (envId) { try { obSignStoreDropEnvelope_(envId); } catch (e2) { } }
    return out;
  };
})();

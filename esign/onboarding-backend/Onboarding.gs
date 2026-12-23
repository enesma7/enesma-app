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
 * 1.7.8 · The agent's signing link is the order-1 recipient token, and only after it is stored in the Worker.
 *         Publish this file as E-Sign deployment version 24.
 *         Rollback is deployment version 23 (this file at 1.7.7). Code.gs is not edited.
 * 1.7.7 · Intake submit no longer waits on the script lock held by packet warm/build.
 *         Publish this file as E-Sign deployment version 23.
 *         Rollback is deployment version 22 (this file at 1.7.6). Code.gs is not edited.
 * 1.7.6 · Fast sign open.
 *         Building a packet POSTs only the signer whose turn it is, with the signLoad payload
 *         (finished PDF included) and a KV lifetime of tokenExpires. The next signer is posted
 *         from signSubmit. Void, replace, and resend DELETE that token in the same action.
 *         The sign page reads the Worker, then signView records the view (no PDF in that response).
 *         A signed signer and the completed-email link are stored without a PDF (the done screen
 *         downloads through signDownload) for at most 30 days. completedLink_ deletes the token it replaces.
 *         signSubmit, signConsent, signDecline, and signDownload stay here.
 */
ES.VERSION = '1.7.32';   // 1.7.32: agent headshot uploads are PNG only. 1.7.31: sequential Broker countersign links publish once it is their turn; a signing email is stored before it is sent (no dead link); a 15-minute sweep republishes a missing current signer with no email. 1.7.30: one user-record card per person on top of 1.7.24 (deployment version 41). invite-link Submit arms the server send through E-Sign (obIntakeArm, sent with keepalive at the Submit tap; the save itself goes straight to the TC) and one capped every-minute worker (obTick) turns it into the queued send; finalize of a fully signed packet runs only in a trigger (re-armed at the last signature), never inside a web request. 1.7.23: packet send queued on the server at intake Submit (a closed tab no longer loses it; 1 s + 2 min triggers, 15-min safety); obSignAfter finalizes a fully signed onboarding packet at once (the one-off trigger stays as fallback). 1.7.22: certificate Sender row / signer-page sender / void email say ENESMA Realty for onboarding packets; every required signature/initials field must carry its own tap time (not only a value). 1.7.21: packet emails: recognize the packet before OB_ENV_ is written; completion heading set before the email body is built;   // ICA ¶16F initials required; completion email heading "Completed"; signatures/initials only where the signer tapped (server checks every required one; per-field apply times audited); completion emails sent as ENESMA Realty. 1.7.19: Signer-page ERSD simplified to four sentences (ERSD-1.1; no phone/email, no paper-copy/withdrawal/hardware sections). Code.gs is not edited: this file reassigns disclosureText_ and ES.DISCLOSURE_VERSION.
// 1.7.18: W-9 SSN = three fields on the printed box groups; Exhibit B Sign here/date end 1 pt above the signature line. 1.7.17: Referral Addendum stamps anchored to the clean PDF; W-9 EIN fields fit the printed boxes. 1.7.16: agent signUrl is the order-1 recipient token, stored in the Worker before it is returned
// 1.7.13 · Warm race fix: an edit made while an older warm build is running starts its own build (it used to get
//          'building' and nothing ever built the final intake, so Submit rebuilt everything: ~58 s on t5).
//          OBLATEST_<fid> (newest hash seen by warm/open) replaces the two TC stamp re-reads in warm; the clean Exhibit B
//          PDF is cached for 10 min; the pre-created envelope's raw tokens are remembered inside the lock.
//          Exhibit B: DRE / MLS / Board and emergency cells centered; emergency 'Relationship' shown; a trailing
//          page with only 'Initials' is dropped. Finish: with {after:true} the broker invite, TC notify and Worker
//          republish run in obSignAfter (called by the page right after Finish; the 15-min safety trigger sweeps leftovers).
// 1.7.15 · No prebuild for agent packets: obIntakeWarm does nothing for agents (staff already skipped), and the async send
//          (obSendRun / obIntakeSend / obPacketSend) never adopts a pre-created envelope. It builds the packet from the latest
//          saved intake, creates ONE parallel envelope (core emails agent + broker), stores both tokens in OBTOK_ and the
//          Worker, and deletes every older / pre-created envelope of the record. OBMAILED_ is written the moment the
//          envelope exists, so no retry, sweep or double submit can email a second set.
// 1.7.15 · Parallel packets: the broker's emailed link is stored in the Worker too (the page opens links from the Worker;
//          1.7.14 kept the 1.7.12 rule 'never publish the broker', so both broker links were 404 INVALID).
// 1.7.31 · That refusal stays only while a sequential Broker is not up yet (waiting, or order later than currentOrder).
//          Once it is their turn the token is stored like any other signer. A signing email is stored before it is sent.
// 1.7.14 · Every non-staff intake Submit is async: obPacketSend (signed-in admin on the record link #/intake/<id>, or the
//          signed-in agent) gets the intake token from the TC (HMAC hook obIntakeTokenHook, TC 1.13.9) and queues the same
//          OBSEND_ job as obIntakeSend. The legacy queue (obPacketPrepare/Queue → obPacketRun) emails both signers in
//          parallel for agent packets (old cached pages). Parallel invite text: 'The agent and the broker can sign in any order.'
// 1.7.13 · ASYNC SEND: Submit shows a thank-you screen at once. obIntakeSend queues OBSEND_<fid> and runs it (one-off
//          trigger + safety sweep as backup). The job builds (or reuses) the packet, adopts a valid warm envelope or
//          creates one, and emails BOTH signers their links (orderMode parallel: agent and broker sign in either order).
//          Completion is unchanged: core completion email (signed PDF + certificate) + TC obSignedHook (role welcome to the
//          agent, 'packet signed' email to the broker). obResend (admin list): stage-aware resend.
// 1.7.12 · Warm (while the intake form is open) also pre-creates the embedded envelope and publishes the agent sign link,
//          WITHOUT linking it on the Transaction Center and WITHOUT marking OBS_ ready. obIntakeOpen adopts that envelope
//          after Submit (links it on the TC, marks OBS_ ready) and returns the already published sign link.
//          Exhibit B page 1: email / birth date / phone / shirt / name / social cells are fitted and centered in their cells.
ES.OB_RETAIN_YEARS = 3;   // agent records are kept at least this many years after the agent leaves
ES.OB_AGENT_ROLE = 'Associate-Licensee';
ES.OB_BROKER_ROLE = 'Broker';

(function () {
  var basePing = ACTIONS.ping;
  ACTIONS.ping = function (ctx) {
    var r = basePing(ctx); r.version = ES.VERSION; r.features = (r.features || []).concat(['onboarding']);
    try { var boot = obSignBoot_(ctx); if (boot) { if (boot.heal) r.heal = boot.heal; if (boot.repair) r.repair = boot.repair; if (boot.probe) r.probe = boot.probe; } }
    catch (e) { r.signBootError = String(e && e.message || e).slice(0, 160); }
    return r;
  };
})();

var OB_PROXY_ALLOWED = { obList: 1, obGet: 1, obStart: 1, obSaveAdmin: 1, obSaveIntake: 1, obUploadInsurance: 1, obUploadHeadshot: 1, obExhibitB: 1, obPacketData: 1,
  obVerifyLicense: 1, obConfirmDre: 1, obOffboard: 1, obChecklist: 1, obCancel: 1, obReferrals: 1, obPurgeTest: 1, obDeleteRecord: 1, obResendInvite: 1, obResend: 1, obMine: 1, obTeams: 1, obTeamAdd: 1, obSetRole: 1 };
WRITE_ACTIONS.obRevokeGmail = true; WRITE_ACTIONS.obRetryHook = true; WRITE_ACTIONS.obPacketPrepare = true; WRITE_ACTIONS.obPacketQueue = true;
PUBLIC_ACTIONS.obIntakeGet = true; PUBLIC_ACTIONS.obIntakeSave = true; PUBLIC_ACTIONS.obIntakeUpload = true; PUBLIC_ACTIONS.obIntakeHeadshot = true;
PUBLIC_ACTIONS.obIntakePrepare = true; PUBLIC_ACTIONS.obIntakeQueue = true; PUBLIC_ACTIONS.obIntakeStatus = true;
PUBLIC_ACTIONS.obIntakeWarm = true; PUBLIC_ACTIONS.obIntakeOpen = true;
PUBLIC_ACTIONS.obSignAfter = true; WRITE_ACTIONS.obSignAfter = true;   // 1.7.13
PUBLIC_ACTIONS.obIntakeSend = true;   // 1.7.13 async send (not a WRITE action: it returns at once and takes the lock only to create the envelope)
PUBLIC_ACTIONS.signView = true;
// obIntakeSave / obIntakeUpload only proxy to the Transaction Center (no E-Sign sheet write), and obIntakeWarm builds without the lock, so none of them may queue behind the E-Sign script lock.
WRITE_ACTIONS.obIntakePrepare = true; WRITE_ACTIONS.obIntakeQueue = true;
WRITE_ACTIONS.obIntakeOpen = true;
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
  if (op === 'obUploadHeadshot') obRequirePngHeadshot_(payload);
  if (ctx.user.role === 'admin' || (ctx.user.roles && String(ctx.user.roles).indexOf('admin') >= 0)) payload.asRole = 'admin';
  // The signed-in admin's own email links to that same login. isTest is honored only when the caller sends it.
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
    if (!pf.isTest && !pf.qa && pf.status !== 'canceled') fail_('Only a test or a canceled onboarding can be deleted.', 'FORBIDDEN');
    if (!pf.isTest && !pf.qa && pf.agentSignedAt) fail_('This record is kept: the agent signed.', 'RETENTION');
    if (pf.packetEnvelopeId) obDeletePacketForce_(pf.packetEnvelopeId, 'Onboarding record deleted', ctx.user);
    obClearPrep_(line_(payload.id, 40));
    obForgetFile_(line_(payload.id, 40));
    var keepLogin = !!pf.linkedExisting && (pf.loginWasActive === true || pf.loginWasActive === '1');
    CTX._obDelUserId = (!pf.isTest && pf.userId && !pf.owner && !keepLogin) ? pf.userId : '';
  }
  if (op === 'obResend') return obResend_(ctx, line_(payload.id, 40));   // 1.7.13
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
    if (captured.length) {
      if (fid && out && out.envelope) obCommitAgentSign_(fid, out.envelope.id, captured);
      else obSignStorePublishCaptured_(captured, out && out.envelope && out.envelope.id);
    }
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
      if (envId && out.envelope && obIsPacket_(out.envelope)) out.envelope.sender = 'ENESMA Realty';   // 1.7.22: signer page never shows the owner's personal name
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
/* 1.7.9 step timer: one per request; kept in OBTIME_<fid> for the last build/open (no PII). */
var OB_T_ = null;
function obTStart_() { OB_T_ = { t0: Date.now(), last: Date.now(), steps: [] }; }
function obTick_(label) { if (!OB_T_) return; var n = Date.now(); OB_T_.steps.push([label, n - OB_T_.last]); OB_T_.last = n; }
function obTDone_(fid, kind) {
  if (!OB_T_) return null;
  var out = { kind: kind, total: Date.now() - OB_T_.t0, steps: OB_T_.steps, at: Date.now() };
  try { if (fid) props_().setProperty('OBTIME_' + kind + '_' + fid, JSON.stringify(out).slice(0, 4000)); } catch (e) { }
  return out;
}
/** 1.7.9: record delete also drops the server-built official PDF and every per-file key (cascade). */
function obForgetFile_(fid) {
  if (!fid) return;
  var pk = obJsonProp_('OBPK_' + fid);
  if (pk && pk.fileId) { try { DriveApp.getFileById(pk.fileId).setTrashed(true); } catch (e) { } }
  // 1.7.12: a pre-created envelope that was never linked on the TC is removed with the record too.
  var pre = obJsonProp_('OBPRE_' + fid);
  if (pre && pre.envelopeId && pre.envelopeId !== prop_('OB_FILEENV_' + fid)) obDropUnlinked_(pre.envelopeId, 'Onboarding record deleted');
  ['OBPK_', 'OBW_', 'OBS_', 'OBSIGN_', 'OB_FILEENV_', 'OBPRE_', 'OBLATEST_', 'OBSEND_', 'OBMAILED_', 'OBTOK_', 'OBTIME_open_', 'OBTIME_warm_', 'OBTIME_send_'].forEach(function (k) { try { props_().deleteProperty(k + fid); } catch (e) { } });
  try { CacheService.getScriptCache().remove('obsign_' + fid); } catch (e) { }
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
function obPngHeadshotBytes_(bytes) {
  if (!bytes || bytes.length < 8) return false;
  return (bytes[0] & 255) === 0x89 && (bytes[1] & 255) === 0x50 && (bytes[2] & 255) === 0x4E && (bytes[3] & 255) === 0x47
    && (bytes[4] & 255) === 0x0D && (bytes[5] & 255) === 0x0A && (bytes[6] & 255) === 0x1A && (bytes[7] & 255) === 0x0A;
}
function obRequirePngHeadshot_(b) {
  var mime = String((b && b.mime) || '').toLowerCase();
  if (mime !== 'image/png') fail_('Please upload a PNG image.');
  var bytes;
  try { bytes = Utilities.base64Decode(String((b && b.base64) || '').replace(/\s/g, '')); } catch (ePng) { fail_('Please upload a PNG image.'); }
  if (!obPngHeadshotBytes_(bytes)) fail_('Please upload a PNG image.');
  if (bytes.length > 4 * 1024 * 1024) fail_('Choose a photo under 4 MB.');
  return bytes;
}
ACTIONS.obIntakeHeadshot = function (ctx) {
  obRequirePngHeadshot_(ctx.body);
  return obIntakeTc_('obIntakeHeadshot', { intakeToken: ctx.body.intakeToken, mime: ctx.body.mime, base64: ctx.body.base64 });
};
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

/** The signer token lives on the recipient row (tokenHash). This copy only hands the URL to the browser, so it is kept for the CacheService maximum and also in script properties (no TTL). */
function obRememberSign_(fid, tok) {
  if (!tok) return;
  props_().setProperty('OBSIGN_' + fid, tok);
  try { CacheService.getScriptCache().put('obsign_' + fid, tok, 21600); } catch (e) { }
}
function obSignPre_(tok) {
  if (!obSignTokOk_(tok)) return null;
  try { return signerByToken_(tok); } catch (e) { return null; }
}
function obSignIsAgentRow_(r) {
  if (!r) return false;
  if (r.roleLabel === ES.OB_BROKER_ROLE) return false;
  if (r.roleLabel === ES.OB_AGENT_ROLE) return true;
  return Number(r.ord) === 1;
}
/** createEnvelope calls sendInvite_ (mints the agent token) and then sendMail_ → buildMime_, which also calls randomToken_ for a MIME boundary. captured[last] is often that boundary, which signLoad rejects (LINK) and the Worker never stores. */
function obPickAgentToken_(tokens, envId) {
  var seen = {}, i, tok, pre;
  tokens = tokens || [];
  for (i = 0; i < tokens.length; i++) {
    tok = tokens[i];
    if (!obSignTokOk_(tok) || seen[tok]) continue;
    seen[tok] = 1;
    pre = obSignPre_(tok);
    if (!pre || !pre.r || !pre.e) continue;
    if (envId && String(pre.e.id) !== String(envId)) continue;
    if (obSignIsAgentRow_(pre.r)) return tok;
  }
  return '';
}
/** First signer may still be status "created" right after the token is minted; that is openable when it is their turn and the packet has a PDF + disclosure. A sequential Broker is refused only until it is their turn. */
function obSignIsOpenable_(data, pre) {
  if (!data || !data.signer) return false;
  var st = String(data.signer.status || '');
  if (data.completed || st === 'signed') return true;
  if (st === 'declined' || st === 'waiting') return false;
  if (!(data.pdf && data.disclosure && data.disclosure.text)) return false;
  var ord = pre && pre.r ? Number(pre.r.ord) : 0;
  var cur = pre && pre.e ? Number(pre.e.currentOrder || 1) : 1;
  // 1.7.31: sequential Broker (CDA and any later envelope) publishes once it is their turn. Parallel brokers are unchanged.
  if (pre && pre.r && pre.r.roleLabel === ES.OB_BROKER_ROLE && !(pre.e && pre.e.orderMode === 'parallel')) {
    if (st === 'waiting' || (ord && cur && ord > cur)) return false;
  }
  if (ord && cur && ord > cur) return false;
  return st === 'created' || st === 'sent' || st === 'viewed' || !st;
}
function obSignAttachIds_(data, pre) {
  if (!data) return data;
  if (!data.signer) data.signer = {};
  if (pre && pre.r) {
    if (!data.signer.id) data.signer.id = pre.r.id;
    if (data.signer.order == null) data.signer.order = Number(pre.r.ord);
  }
  if (!data.envelope) data.envelope = {};
  if (pre && pre.e && !data.envelope.id) data.envelope.id = pre.e.id;
  return data;
}
function obSignUrl_(fid) {
  var envId = prop_('OB_FILEENV_' + fid) || '';
  var tok = '';
  try { tok = CacheService.getScriptCache().get('obsign_' + fid) || ''; } catch (e) { tok = ''; }
  if (!tok) tok = prop_('OBSIGN_' + fid) || '';
  var pre = obSignPre_(tok);
  if (!pre || !obSignIsAgentRow_(pre.r) || (envId && String(pre.e.id) !== String(envId))) tok = '';
  if (!tok && envId) {
    var agent = null;
    recipientsOf_(envId).forEach(function (r) { if (!agent && obSignIsAgentRow_(r)) agent = r; });
    var stored = agent ? (prop_('OBSIGNT_' + agent.id) || '') : '';
    pre = obSignPre_(stored);
    if (pre && obSignIsAgentRow_(pre.r) && (!envId || String(pre.e.id) === String(envId))) tok = stored;
  }
  if (!tok && envId) tok = obPickAgentToken_(obSignRaw_(envId), envId);
  if (!tok) return '';
  pre = obSignPre_(tok);
  if (!pre || !pre.r || !obSignIsAgentRow_(pre.r)) return '';
  if (prop_('OBSIGNT_' + pre.r.id) === tok) {
    obRememberSign_(fid, tok);
    return ES.APP_URL + '#/sign/' + tok;
  }
  var ok = false;
  try { ok = obSignStorePublishOne_(tok, envId || pre.e.id || ''); } catch (e2) { ok = false; }
  if (!ok) return '';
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
/** PUT one token if signLoad accepts it and it is that signer's turn. Returns true only after a successful Worker PUT. */
function obSignStorePublishOne_(tok, envId) {
  if (!obSignTokOk_(tok)) return false;
  var pre = obSignPre_(tok), data = null;
  if (!pre || !pre.r) return false;
  try { data = obSignAttachIds_(obSignLoadQuiet_(tok), pre); } catch (e2) {
    audit_('ob_sign_store_failed', envId || (pre.e && pre.e.id) || '', { error: 'signer is not openable yet' });
    return false;
  }
  if (!obSignIsOpenable_(data, pre)) {
    audit_('ob_sign_store_failed', envId || (pre.e && pre.e.id) || '', { error: 'signer is not openable yet' });
    return false;
  }
  var ttl = obSignTtlSecs_(pre, data);
  if (ttl === 0) return false;
  try { obSignStorePut_(tok, data, ttl); }
  catch (e3) {
    audit_('ob_sign_store_failed', envId || (data.envelope && data.envelope.id) || (pre.e && pre.e.id) || '', { error: String(e3.message || e3).slice(0, 200) });
    return false;
  }
  return prop_('OBSIGNT_' + pre.r.id) === tok;
}
/** Stores a token only when signLoad accepts it: not expired, and it is that signer's turn. Others stay remembered and are tried again from signSubmit. */
function obSignStorePublishCaptured_(tokens, envId) {
  tokens = (tokens || []).filter(function (t, i, a) { return obSignTokOk_(t) && a.indexOf(t) === i; });
  if (envId) obSignRememberRaw_(envId, tokens);
  var published = [];
  if (!tokens.length) return published;
  tokens.forEach(function (tok) {
    if (obSignStorePublishOne_(tok, envId)) {
      published.push(tok);
      if (!envId) {
        var pre = obSignPre_(tok);
        if (pre && pre.e && pre.e.id) envId = pre.e.id;
      }
    }
  });
  if (envId) obSignRememberRaw_(envId, tokens);
  return published;
}
/** 1.7.15: the Broker token among captured/remembered tokens of envId (parallel packets email it at send time). */
function obPickBrokerToken_(tokens, envId) {
  var seen = {}, i, tok, pre;
  tokens = tokens || [];
  for (i = 0; i < tokens.length; i++) {
    tok = tokens[i];
    if (!obSignTokOk_(tok) || seen[tok]) continue;
    seen[tok] = 1;
    pre = obSignPre_(tok);
    if (!pre || !pre.r || !pre.e) continue;
    if (envId && String(pre.e.id) !== String(envId)) continue;
    if (pre.r.roleLabel === ES.OB_BROKER_ROLE && pre.e.orderMode === 'parallel') return tok;
  }
  return '';
}
/** Resolve the Associate-Licensee (order 1) token, PUT it to the Worker, and only then remember it as signUrl. Returns the token or ''. */
function obCommitAgentSign_(fid, envId, captured) {
  if (envId) obSignRememberRaw_(envId, captured || []);
  var tok = obPickAgentToken_((captured || []).concat(envId ? obSignRaw_(envId) : []), envId);
  if (!tok) return '';
  var ok = false;
  try { ok = obSignStorePublishOne_(tok, envId); } catch (e) {
    audit_('ob_sign_store_failed', envId || '', { error: String(e.message || e).slice(0, 200) });
    ok = false;
  }
  if (!ok) return '';
  if (fid) obRememberSign_(fid, tok);
  return tok;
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
/* 1.7.10: pdf-lib (ES5 build) awaits through the global Promise. A sync web-app request never drains V8 microtasks
 * (Utilities.sleep does not), so the old obAwait_ loop timed out at ~90 s on every Submit and the page fell back to the
 * trigger queue. obSync_ swaps in a Promise whose callbacks go to our own job queue and drains that queue in-line,
 * so a packet builds start-to-finish inside the request. Our own builders are generators (yield = await). */
function obJobPromise_(Q) {
  function JP(ex) {
    var self = this; self._s = 0; self._v = undefined; self._cb = []; self._lock = false;
    function settle(st, v) { if (self._s) return; self._s = st; self._v = v; var cbs = self._cb; self._cb = null; for (var k = 0; k < cbs.length; k++) Q.push(cbs[k]); }
    function res(v) {
      if (self._s || self._lock) return;
      if (v === self) { settle(2, new TypeError('Promise cycle')); return; }
      if (v && (typeof v === 'object' || typeof v === 'function')) {
        var th; try { th = v.then; } catch (e0) { settle(2, e0); return; }
        if (typeof th === 'function') {
          self._lock = true; var done = false;
          Q.push(function () {
            try { th.call(v, function (x) { if (done) return; done = true; self._lock = false; res(x); }, function (e1) { if (done) return; done = true; self._lock = false; settle(2, e1); }); }
            catch (e2) { if (!done) { done = true; self._lock = false; settle(2, e2); } }
          });
          return;
        }
      }
      settle(1, v);
    }
    function rej(e) { if (self._s || self._lock) return; settle(2, e); }
    try { ex(res, rej); } catch (e3) { rej(e3); }
  }
  JP.prototype.then = function (onF, onR) {
    var parent = this;
    return new JP(function (res, rej) {
      function run() {
        var cb = parent._s === 1 ? onF : onR;
        if (typeof cb !== 'function') { (parent._s === 1 ? res : rej)(parent._v); return; }
        try { res(cb(parent._v)); } catch (e) { rej(e); }
      }
      if (parent._s) Q.push(run); else parent._cb.push(run);
    });
  };
  JP.prototype['catch'] = function (onR) { return this.then(null, onR); };
  JP.prototype['finally'] = function (fn) { return this.then(function (v) { fn(); return v; }, function (e) { fn(); throw e; }); };
  JP.resolve = function (v) { return (v instanceof JP) ? v : new JP(function (r) { r(v); }); };
  JP.reject = function (e) { return new JP(function (r, j) { j(e); }); };
  JP.all = function (arr) {
    return new JP(function (res, rej) {
      var out = [], left = arr.length; if (!left) { res(out); return; }
      arr.forEach(function (p, k) { JP.resolve(p).then(function (v) { out[k] = v; if (--left === 0) res(out); }, rej); });
    });
  };
  return JP;
}
function obSync_(it) {
  if (!it || typeof it.next !== 'function') return it;
  var G = (typeof globalThis !== 'undefined') ? globalThis : this, NP = G.Promise, Q = [], JP = obJobPromise_(Q), jobs = 0;
  G.Promise = JP;
  try {
    var send, isErr = false, r;
    for (;;) {
      r = isErr ? it['throw'](send) : it.next(send);
      if (r.done) return r.value;
      var v = r.value;
      if (v && (typeof v === 'object' || typeof v === 'function') && typeof v.then === 'function') {
        var p = (v instanceof JP) ? v : JP.resolve(v);
        while (!p._s && Q.length) { Q.shift()(); if (++jobs > 20000000) break; }
        if (!p._s) { var e = new Error('The packet could not be built (stalled).'); e.code = 'TIMEOUT'; throw e; }
        isErr = p._s === 2; send = p._v;
      } else { isErr = false; send = v; }
    }
  } finally { G.Promise = NP; }
}
/** Kept for callers: a plain value (1.7.10 builders are synchronous) is returned at once. */
function obAwait_(p) {
  if (!p || typeof p.then !== 'function') return p;
  var state = { done: false };
  Promise.resolve(p).then(function (v) { state.v = v; state.done = true; }, function (e) { state.e = e; state.done = true; });
  var n = 0;
  while (!state.done && n < 1800) { Utilities.sleep(50); n++; }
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
/** 1.7.11: Google Docs PDFs draw text with CID (Identity-H) fonts whose codes are glyph ids, not characters.
 *  Map them back through each font's ToUnicode CMap, and place each glyph with the full transform (cm and Tm). */
function obDecodeStream_(L, stream) {
  var dec, parts = [], guard = 0, before, out = '', c, i;
  try { dec = L.decodePDFRawStream(stream); } catch (e) { return ''; }
  while (dec && !dec.eof && guard < 200000) {
    guard++; before = dec.pos;
    dec.decode();
    if (dec.bufferLength) { var slice = dec.buffer.subarray(0, dec.bufferLength); for (c = 0; c < slice.length; c++) parts.push(String.fromCharCode(slice[c])); dec.bufferLength = 0; }
    else if (dec.pos === before) break;
  }
  for (i = 0; i < parts.length; i++) out += parts[i];
  return out;
}
function obParseToUnicode_(text) {
  var map = {}, m, a, b, c, k, lo, hi, arr, re = /beginbfchar([\s\S]*?)endbfchar/g;
  while ((m = re.exec(text))) {
    var r1 = /<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]+)>/g;
    while ((a = r1.exec(m[1]))) map[parseInt(a[1], 16)] = obUniHex_(a[2]);
  }
  var re2 = /beginbfrange([\s\S]*?)endbfrange/g;
  while ((m = re2.exec(text))) {
    var r2 = /<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]+)>\s*(?:<([0-9A-Fa-f]+)>|\[([\s\S]*?)\])/g;
    while ((b = r2.exec(m[1]))) {
      lo = parseInt(b[1], 16); hi = parseInt(b[2], 16);
      if (b[3] !== undefined) {
        var base = obUniHex_(b[3]);
        for (c = lo; c <= hi && c - lo < 65536; c++) map[c] = String.fromCharCode(base.charCodeAt(0) + (c - lo)) + base.slice(1);
      } else {
        arr = b[4].match(/<([0-9A-Fa-f]+)>/g) || [];
        for (k = 0; k < arr.length && lo + k <= hi; k++) map[lo + k] = obUniHex_(arr[k].slice(1, -1));
      }
    }
  }
  return map;
}
function obUniHex_(h) {
  var s = '', i, c;
  for (i = 0; i + 4 <= h.length; i += 4) { c = parseInt(h.substr(i, 4), 16); if (c) s += String.fromCharCode(c); }
  if (!s && h.length === 2) { c = parseInt(h, 16); if (c) s = String.fromCharCode(c); }
  return s;
}
function obMul_(a, b) {
  return [a[0] * b[0] + a[2] * b[1], a[1] * b[0] + a[3] * b[1], a[0] * b[2] + a[2] * b[3], a[1] * b[2] + a[3] * b[3], a[0] * b[4] + a[2] * b[5] + a[4], a[1] * b[4] + a[3] * b[5] + a[5]];
}
/** Fonts used by a page (plus fonts inside its form XObjects): name → { cid, map }. */
function obPageFonts_(L, doc, res, depth, out) {
  out = out || {};
  if (!res || depth > 3) return out;
  var fonts = res.lookup(L.PDFName.of('Font')), xo, i;
  if (fonts && fonts.entries) {
    fonts.entries().forEach(function (e) {
      var fo = doc.context.lookup(e[1]), sub, enc, tu, cmap = null, two = false;
      if (!fo) return;
      sub = String(fo.get(L.PDFName.of('Subtype')) || '');
      enc = String(fo.get(L.PDFName.of('Encoding')) || '');
      two = sub === '/Type0' || /Identity-[HV]/.test(enc);
      tu = fo.get(L.PDFName.of('ToUnicode'));
      if (tu) { try { cmap = obParseToUnicode_(obDecodeStream_(L, doc.context.lookup(tu))); } catch (x) { cmap = null; } }
      out[e[0].toString()] = { two: two, map: cmap };
    });
  }
  xo = res.lookup(L.PDFName.of('XObject'));
  if (xo && xo.entries) {
    xo.entries().forEach(function (e) {
      var o = doc.context.lookup(e[1]);
      if (o && o.dict && String(o.dict.get(L.PDFName.of('Subtype')) || '') === '/Form') obPageFonts_(L, doc, o.dict.lookup(L.PDFName.of('Resources')), depth + 1, out);
    });
  }
  return out;
}
/** Glyphs on a page: { ch, x, y } in PDF points from the bottom-left, transforms applied. */
function obPageGlyphs_(L, doc, page) {
  var node = page.node.Contents(), refs = [], content = '', k, fonts = obPageFonts_(L, doc, page.node.Resources(), 0, {});
  if (!node) return [];
  refs = node.array ? node.array : [node];
  for (k = 0; k < refs.length; k++) { var st = doc.context.lookup(refs[k]); if (st && typeof L.decodePDFRawStream === 'function') content += obDecodeStream_(L, st); }
  var glyphs = [], re = /\s*(\/(?:[^\s\/\[\]()<>{}]+)|\[((?:[^\]\\]|\\.)*)\]|<([0-9A-Fa-f\s]*)>|\(((?:\\.|[^\\)])*)\)|-?\d*\.?\d+|[A-Za-z'"*]+)/g, m;
  var ctm = [1, 0, 0, 1, 0, 0], stack = [], tm = [1, 0, 0, 1, 0, 0], tlm = [1, 0, 0, 1, 0, 0], font = null, args = [], lead = 0;
  function emit(kind, raw) {
    var f = fonts[font] || { two: false, map: null }, codes = [], i, code, ch, trm;
    if (kind === 'hex') {
      var hh = raw.replace(/\s+/g, '');
      if (f.two) { for (i = 0; i + 4 <= hh.length; i += 4) codes.push(parseInt(hh.substr(i, 4), 16)); }
      else { for (i = 0; i + 2 <= hh.length; i += 2) codes.push(parseInt(hh.substr(i, 2), 16)); }
    } else {
      var lit = raw.replace(/\\([nrtbf()\\]|[0-7]{1,3})/g, function (mm, g) { var esc = { n: '\n', r: '\r', t: '\t', b: '\b', f: '\f' }; return esc[g] !== undefined ? esc[g] : (/^[0-7]+$/.test(g) ? String.fromCharCode(parseInt(g, 8)) : g); });
      if (f.two) { for (i = 0; i + 1 < lit.length; i += 2) codes.push(lit.charCodeAt(i) * 256 + lit.charCodeAt(i + 1)); }
      else { for (i = 0; i < lit.length; i++) codes.push(lit.charCodeAt(i)); }
    }
    for (i = 0; i < codes.length; i++) {
      code = codes[i];
      ch = (f.map && f.map[code] !== undefined) ? f.map[code] : (f.two ? '?' : String.fromCharCode(code));
      trm = obMul_(ctm, tm);
      glyphs.push({ ch: ch, x: trm[4], y: trm[5] });
    }
  }
  while ((m = re.exec(content))) {
    var t = m[1];
    if (t.charAt(0) === '/') { args.push(t); continue; }
    if (t.charAt(0) === '[') { args.push({ arr: t }); continue; }
    if (t.charAt(0) === '<') { args.push({ hex: m[3] }); continue; }
    if (t.charAt(0) === '(') { args.push({ lit: m[4] }); continue; }
    if (/^-?\d*\.?\d+$/.test(t)) { args.push(Number(t)); continue; }
    switch (t) {
      case 'q': stack.push(ctm.slice()); break;
      case 'Q': if (stack.length) ctm = stack.pop(); break;
      case 'cm': if (args.length >= 6) ctm = obMul_(ctm, args.slice(-6).map(Number)); break;
      case 'BT': tm = [1, 0, 0, 1, 0, 0]; tlm = tm.slice(); break;
      case 'Tf': if (args.length >= 2 && typeof args[args.length - 2] === 'string') font = args[args.length - 2]; break;
      case 'TL': lead = Number(args[args.length - 1]) || 0; break;
      case 'Tm': if (args.length >= 6) { tm = args.slice(-6).map(Number); tlm = tm.slice(); } break;
      case 'Td': case 'TD': {
        if (args.length >= 2) { var dx = Number(args[args.length - 2]), dy = Number(args[args.length - 1]); if (t === 'TD') lead = -dy; tlm = obMul_(tlm, [1, 0, 0, 1, dx, dy]); tm = tlm.slice(); }
        break; }
      case 'T*': tlm = obMul_(tlm, [1, 0, 0, 1, 0, -lead]); tm = tlm.slice(); break;
      case "'": tlm = obMul_(tlm, [1, 0, 0, 1, 0, -lead]); tm = tlm.slice();
      case 'Tj': case '"': case 'TJ': {
        var last = args[args.length - 1];
        if (t === '"' && args.length >= 3) last = args[args.length - 1];
        if (last && last.arr) {
          var inner = /<([0-9A-Fa-f\s]*)>|\(((?:\\.|[^\\)])*)\)/g, im;
          while ((im = inner.exec(last.arr))) { if (im[1] !== undefined) emit('hex', im[1]); else emit('lit', im[2]); }
        } else if (last && last.hex !== undefined) emit('hex', last.hex);
        else if (last && last.lit !== undefined) emit('lit', last.lit);
        break; }
    }
    args.length = 0;
  }
  return glyphs;
}
/** Words on a page: glyphs on one baseline joined unless a space glyph or a wide gap separates them. */
function obPageWords_(L, doc, page) {
  var g = obPageGlyphs_(L, doc, page), words = [], i, w;
  g.sort(function (a, b) { return Math.abs(a.y - b.y) > 2 ? b.y - a.y : a.x - b.x; });
  for (i = 0; i < g.length; i++) {
    var c = g[i];
    w = words[words.length - 1];
    if (/^\s$/.test(c.ch)) { if (w) w.brk = true; continue; }
    if (w && !w.brk && Math.abs(w.y - c.y) < 2 && c.x >= w.x - 0.5 && c.x - w.lastX < 14) { w.str += c.ch; w.lastX = c.x; }
    else words.push({ str: c.ch, x: c.x, y: c.y, lastX: c.x, brk: false });
  }
  return words;
}

function obNoSpace_(s) { return String(s || '').replace(/\s+/g, ''); }
/** Join words that share a baseline so a label split into words ("Enrique Esparza") can be found. */
/** For every word, a run of that word plus the later words on the same baseline, anchored at that word.
 *  A label split into words ("Enrique Esparza") is then found at its own starting position. */
function obJoinLine_(items) {
  var out = items.slice(), sorted = items.slice().sort(function (a, b) { return Math.abs(a.y - b.y) > 2 ? b.y - a.y : a.x - b.x; }), i, k;
  for (i = 0; i < sorted.length; i++) {
    var run = { str: sorted[i].str, x: sorted[i].x, y: sorted[i].y }, n = 0;
    for (k = i + 1; k < sorted.length && n < 6; k++) {
      if (Math.abs(sorted[k].y - sorted[i].y) >= 2) break;
      run.str += ' ' + sorted[k].str; n++;
    }
    if (n) out.push(run);
  }
  return out;
}

function* obPdfFind_$g(L, bytes, needles) {
  var doc = yield L.PDFDocument.load(toU8_(bytes), { ignoreEncryption: true }), pages = doc.getPages(), found = {}, p, t, items, n, it;
  for (p = 0; p < pages.length; p++) {
    var W = pages[p].getWidth(), H = pages[p].getHeight(), plain = obPagePlain_(L, doc, pages[p]);
    items = obParseShows_(plain).concat(obPageWords_(L, doc, pages[p]));   // 1.7.11: CID fonts decoded through ToUnicode
    items = obJoinLine_(items);
    for (t = 0; t < items.length; t++) {
      it = items[t];
      for (n = 0; n < needles.length; n++) {
        if (it.str.indexOf(needles[n]) !== 0 && obNoSpace_(it.str).indexOf(obNoSpace_(needles[n])) !== 0) continue;
        var arr = (found[needles[n]] = found[needles[n]] || []), hx = it.x / W, hy = 1 - it.y / H;
        if (arr.some(function (o) { return o.page === p + 1 && Math.abs(o.x - hx) * W < 1.5 && Math.abs(o.y - hy) * H < 1.5; })) continue;   // 1.7.11: same text found twice
        arr.push({ page: p + 1, x: hx, y: hy, W: W, H: H });
      }
    }
  }
  return found;
}
function obPdfFind_() { return obSync_(obPdfFind_$g.apply(this, arguments)); }   // 1.7.10: runs pdf-lib synchronously (see obSync_)
var OB_MARK_LIST = ['ZQAN', 'ZQTM', 'ZQNT', 'ZQFN', 'ZQMN', 'ZQLN', 'ZQXS', 'ZQPH', 'ZQEM', 'ZQBD', 'ZQSH', 'ZQAD', 'ZQIG', 'ZQTT', 'ZQFB', 'ZQXH', 'ZQDRE', 'ZQMLS', 'ZQBRD', 'ZQEFN', 'ZQELN', 'ZQEPH', 'ZQEEM', 'ZQSP', 'ZQCAP', 'ZQRB'];
function obReadExhibitPos_() {
  var raw = props_().getProperty('OB_EXHIBIT_POS');
  if (!raw) return null;
  try { var p = JSON.parse(raw); if (p && p.marks && p.marks.ZQAN && p.marks.ZQSP) return p; } catch (e) { }
  return null;
}
/** First successful server measurement wins. An intake token cannot replace it. */
/** 1.7.11: the marker copy can lay text out a little differently from the clean template (extra marker lines).
 *  Shift each marker position by the offset between the two PDFs, measured from the template text nearest above it. */
function* obAlignWords_$g(L, bytes) {
  var doc = yield L.PDFDocument.load(toU8_(bytes), { ignoreEncryption: true });
  return doc.getPages().map(function (p) {
    return obPageWords_(L, doc, p).map(function (w) { return { s: String(w.str).replace(/\s+/g, ''), x: w.x, top: p.getHeight() - w.y }; });
  });
}
function obAlignOffsets_(markerPages, cleanPages) {
  var out = [];
  function same(list, a) { return list.filter(function (b) { return b.s === a.s && Math.abs(a.x - b.x) <= 1.5; }); }
  for (var p = 0; p < markerPages.length; p++) {
    var pairs = [], M = markerPages[p], C = cleanPages[p] || [];
    for (var i = 0; i < M.length; i++) {
      var a = M[i];
      if (/^ZQ/.test(a.s) || a.s.length < 3) continue;
      var cand = same(C, a);
      // 1.7.17: a word that appears once on both pages pairs even when the page flow moved it more than 40 pt
      if (cand.length === 1 && same(M, a).length === 1) { if (Math.abs(a.top - cand[0].top) <= 300) pairs.push({ top: a.top, d: a.top - cand[0].top }); continue; }
      for (var j = 0; j < cand.length; j++) {
        var d = a.top - cand[j].top;
        if (Math.abs(d) <= 40) pairs.push({ top: a.top, d: d });
      }
    }
    out.push(pairs);
  }
  return out;
}
function obAlignShift_(pairs, top) {
  if (!pairs || !pairs.length) return 0;
  var above = pairs.filter(function (q) { return q.top <= top + 1; });
  var pool = above.length ? above : pairs;
  var best = -1e9;
  pool.forEach(function (q) { if (q.top > best) best = q.top; });
  var near = pool.filter(function (q) { return Math.abs(q.top - best) < 3; }).map(function (q) { return q.d; }).sort(function (a, b) { return a - b; });
  return near[Math.floor(near.length / 2)] || 0;
}

var OB_POS_SALT = '|p17';   // 1.7.17: bump to force a fresh Exhibit B measurement
function* obEnsureExhibitPos_$g(intakeToken, srcTs) {
  // 1.7.16: positions are re-measured whenever the Exhibit B template changes in Drive (TC srcTs)
  srcTs = String(srcTs || '') + OB_POS_SALT;
  var have = obReadExhibitPos_();
  if (have && String(have.srcTs || '') === srcTs) return have;
  var kit = obIntakeTc_('obIntakeExhibitKit', { intakeToken: intakeToken });
  srcTs = kit.srcTs ? String(kit.srcTs) + OB_POS_SALT : srcTs;
  var L = loadPdfLib_();
  var marksFound = yield* obPdfFind_$g(L, Utilities.base64Decode(kit.markerPdf || ''), OB_MARK_LIST);
  var marks = {}, i;
  OB_MARK_LIST.forEach(function (tok) { if (marksFound[tok] && marksFound[tok][0]) marks[tok] = { page: marksFound[tok][0].page, x: marksFound[tok][0].x, y: marksFound[tok][0].y }; });
  if (!marks.ZQAN || !marks.ZQSP) fail_('Could not read the Exhibit B layout.', 'SETUP');
  var pos_alignErr = '';
  if (kit.markerPdf && kit.cleanPdf) {
    try {
      var mw = yield* obAlignWords_$g(L, Utilities.base64Decode(kit.markerPdf)), cw = yield* obAlignWords_$g(L, Utilities.base64Decode(kit.cleanPdf));
      var offs = obAlignOffsets_(mw, cw);
      Object.keys(marks).forEach(function (tok) {
        var m = marks[tok], pg = offs[m.page - 1];
        if (!pg) return;
        var H = 792, shift = obAlignShift_(pg, m.y * H);
        m.y = m.y - shift / H;
      });
    } catch (eAlign) { pos_alignErr = String(eAlign && eAlign.message || eAlign); }
  }
  var cleanFound = kit.cleanPdf ? yield* obPdfFind_$g(L, Utilities.base64Decode(kit.cleanPdf), ['Enrique Esparza', 'Initials', 'Agent Name', 'Referred by']) : {};
  // 1.7.17: the Agent Name cell and the Referred by line are read from the clean PDF itself (same page, nearest line)
  [['ZQAN', 'Agent Name'], ['ZQRB', 'Referred by']].forEach(function (pr) {
    var m = marks[pr[0]]; if (!m) return;
    var best = null;
    (cleanFound[pr[1]] || []).forEach(function (h) { if (h.page === m.page && (!best || Math.abs(h.y - m.y) < Math.abs(best.y - m.y))) best = h; });
    if (best) m.y = best.y;
  });
  var pos = { alignErr: (typeof pos_alignErr !== 'undefined' ? pos_alignErr : ''), marks: marks, broker: (cleanFound['Enrique Esparza'] || [])[0] || null, initials: cleanFound['Initials'] || [] };
  pos.srcTs = srcTs;
  var again = obReadExhibitPos_();
  if (again && String(again.srcTs || '') === srcTs) return again;
  props_().setProperty('OB_EXHIBIT_POS', JSON.stringify(pos));
  return pos;
}
function obEnsureExhibitPos_() { return obSync_(obEnsureExhibitPos_$g.apply(this, arguments)); }   // 1.7.10: runs pdf-lib synchronously (see obSync_)
/** 1.7.12: split a long cell value into two lines. Prefer a break after @ . _ - +; otherwise the most balanced character break. */
function obCellSplit_(font, text, maxW, size) {
  if (font.widthOfTextAtSize(text, size) <= maxW || text.length < 2) return [text];
  var best = -1, bestScore = 1e9, i;
  for (i = 1; i < text.length; i++) {
    var a = text.slice(0, i), b = text.slice(i);
    var wa = font.widthOfTextAtSize(a, size), wb = font.widthOfTextAtSize(b, size);
    var pref = /[@._+-]$/.test(a) ? 0 : 40;
    var score = Math.abs(wa - wb) + pref + (Math.max(wa, wb) > maxW ? 1000 : 0);
    if (score < bestScore) { bestScore = score; best = i; }
  }
  return [text.slice(0, best), text.slice(best)];
}
/** Table cells (x from, x to, font size) for values that replace the template text in their cell. */
var OB_STAMP_CELL = { ZQAN: [73, 343, 10.5], ZQSP: [73, 306, 10.5], ZQCAP: [306, 539, 10.5],
  // 1.7.12: Exhibit B page 1 table cells (gold column dividers 72.3 / 189.3 / 306.3 / 423.3 / 540.3).
  ZQFN: [72.3, 189.3, 9], ZQMN: [189.3, 306.3, 9], ZQLN: [306.3, 423.3, 9], ZQXS: [423.3, 540.3, 9],
  ZQPH: [72.3, 189.3, 9], ZQEM: [189.3, 306.3, 9], ZQBD: [306.3, 423.3, 9], ZQSH: [423.3, 540.3, 9],
  ZQIG: [72.3, 189.3, 9], ZQTT: [189.3, 306.3, 9], ZQFB: [306.3, 423.3, 9], ZQXH: [423.3, 540.3, 9],
  // 1.7.13: DRE table (dividers 72.3 / 228.3 / 384.3 / 540.3) and the emergency contact table, centered like the rest.
  ZQDRE: [72.3, 228.3, 9], ZQMLS: [228.3, 384.3, 9], ZQBRD: [384.3, 540.3, 9],
  ZQEFN: [72.3, 189.3, 9], ZQELN: [306.3, 423.3, 9], ZQEPH: [72.3, 189.3, 9], ZQEEM: [189.3, 306.3, 9], ZQERL: [306.3, 540.3, 9] };
function* obStampExhibit_$g(L, stamp, pos) {
  var bytes = Utilities.base64Decode(pos._cleanPdf || '');
  if (!bytes || !bytes.length) fail_('Exhibit B template is not cached.', 'SETUP');
  var doc = yield L.PDFDocument.load(toU8_(bytes), { ignoreEncryption: true });
  var font = yield doc.embedFont(L.StandardFonts.Helvetica), pages = doc.getPages();
  function put(token, text, cover) {
    var h = pos.marks[token]; if (!h || !text) return;
    var page = pages[h.page - 1]; if (!page) return;
    text = obWinAnsi_(text);
    var W = page.getWidth(), H = page.getHeight(), x = h.x * W, base = (1 - h.y) * H, size = 9, maxW = Math.min(cover ? 340 : 240, W - x - 36);
    var first = text.split('\n')[0], cell = OB_STAMP_CELL[token];
    if (cell) {   // 1.7.11: fill the whole table cell, centered, without touching the next cell
      maxW = cell[1] - cell[0] - 8; size = cell[2];
      while (size > 6 && font.widthOfTextAtSize(first, size) > maxW) size -= 0.5;
      // 1.7.12: a value still too wide at 6 pt (very long email) goes on two centered lines inside the same cell.
      var lines = [first], y1 = base;
      if (font.widthOfTextAtSize(first, size) > maxW) {
        lines = obCellSplit_(font, first, maxW, 6);
        size = 6;
        while (size > 4 && lines.some(function (ln) { return font.widthOfTextAtSize(ln, size) > maxW; })) size -= 0.5;
        y1 = base + (lines.length > 1 ? (size + 1) / 2 : 0);
      }
      var top = y1 + size * 0.75 + 1.5, bot = y1 - (lines.length - 1) * (size + 1) - size * 0.25 - 1.5;
      page.drawRectangle({ x: cell[0] + 1, y: bot, width: cell[1] - cell[0] - 2, height: top - bot, color: L.rgb(1, 1, 1) });
      lines.forEach(function (ln, i) {
        page.drawText(ln, { x: cell[0] + (cell[1] - cell[0] - font.widthOfTextAtSize(ln, size)) / 2, y: y1 - i * (size + 1), size: size, font: font, color: L.rgb(0, 0, 0.03) });
      });
      return;
    }
    while (size > 6 && font.widthOfTextAtSize(first, size) > maxW) size -= 0.5;
    if (cover) page.drawRectangle({ x: Math.max(0, x - 1), y: base - 3, width: maxW, height: size + 5, color: L.rgb(1, 1, 1) });
    if (token === 'ZQNT') maxW = W - x - 54;   // 1.7.16: Other Terms spans the full table width, one paragraph per line
    var y = base;
    text.split('\n').forEach(function (para) {
      var words = para.split(/\s+/).filter(Boolean), line = '';
      words.forEach(function (w) {
        var t = line ? line + ' ' + w : w;
        if (line && font.widthOfTextAtSize(t, size) > maxW) { page.drawText(line, { x: x, y: y, size: size, font: font, color: L.rgb(0, 0, 0.03) }); y -= size + 3; line = w; }
        else line = t;
      });
      if (line) { page.drawText(line, { x: x, y: y, size: size, font: font, color: L.rgb(0, 0, 0.03) }); y -= size + 3; }
    });
  }
  put('ZQAN', stamp['agent.fullName'] || '', true);
  put('ZQTM', stamp['team.name'], true);
  put('ZQRB', stamp['exhibit.referredBy'], false);
  put('ZQNT', stamp['broker.notes'], false);
  put('ZQFN', stamp['agent.firstName'], false); put('ZQMN', stamp['exhibit.middle'], false); put('ZQLN', stamp['agent.lastName'], false); put('ZQXS', stamp['exhibit.suffix'], false);
  put('ZQPH', stamp['agent.phone'], false); put('ZQEM', stamp['agent.email'], false); put('ZQBD', stamp['exhibit.birth'], false); put('ZQSH', stamp['exhibit.shirt'], false); put('ZQAD', stamp['agent.addressFull'], true);
  put('ZQIG', stamp['exhibit.ig'], false); put('ZQTT', stamp['exhibit.tt'], false); put('ZQFB', stamp['exhibit.fb'], false); put('ZQXH', stamp['exhibit.x'], false);
  put('ZQDRE', stamp['agent.dre'], true); put('ZQMLS', stamp['agent.mlsId'], false); put('ZQBRD', stamp['broker.association'], false);
  put('ZQEFN', stamp['exhibit.emFirst'], false); put('ZQELN', stamp['exhibit.emLast'], false); put('ZQEPH', stamp['exhibit.emPhone'], false); put('ZQEEM', stamp['exhibit.emEmail'], false);
  // 1.7.13: the emergency table has an "Address" column we never collect; it becomes "Relationship" with the agent's answer.
  if (pos.marks.ZQEPH) {
    var ep = pos.marks.ZQEPH, epg = pages[ep.page - 1];
    if (epg) {
      var bold = yield doc.embedFont(L.StandardFonts.HelveticaBold), eH = epg.getHeight();
      var rowTop = (1 - ep.y) * eH + 23.9;   // header row baseline sits one 24-pt row above the value row
      epg.drawRectangle({ x: 307.3, y: rowTop - 6, width: 232, height: 19, color: L.rgb(1, 1, 1) });
      var lbl = 'Relationship', lsz = 10.5;
      epg.drawText(lbl, { x: 306.3 + (234 - bold.widthOfTextAtSize(lbl, lsz)) / 2, y: rowTop, size: lsz, font: bold, color: L.rgb(0, 0, 0.03) });
      pos.marks.ZQERL = { page: ep.page, x: 0, y: ep.y };
      put('ZQERL', stamp['exhibit.emRelation'], false);
    }
  }
  // 1.7.13: the template's last page can hold nothing but an "Initials ___" line (blank page 9 in the packet): drop it.
  if (pages.length > 1) {
    try {
      var lastWords = obPageWords_(L, doc, pages[pages.length - 1]).map(function (w) { return String(w.str || ''); }).join(' ');
      if (!lastWords.replace(/Initials|[_\s\u200b]/g, '')) doc.removePage(pages.length - 1);
    } catch (eBlank) { }
  }
  put('ZQSP', stamp['plan.split'], true); put('ZQCAP', stamp['plan.cap'], true);
  var saved = yield doc.save();
  var agentHit = pos.marks.ZQAN;
  var hits = [{ needle: 'Agent Name', page: agentHit.page, x: agentHit.x, y: agentHit.y, W: pages[agentHit.page - 1].getWidth(), H: pages[agentHit.page - 1].getHeight() }];
  if (pos.broker) hits.push({ needle: 'Enrique Esparza', page: pos.broker.page, x: pos.broker.x, y: pos.broker.y, W: pos.broker.W, H: pos.broker.H });
  (pos.initials || []).forEach(function (h) { hits.push({ needle: 'Initials', page: h.page, x: h.x, y: h.y, W: h.W, H: h.H }); });
  return { bytes: saved, hits: hits };
}
function obStampExhibit_() { return obSync_(obStampExhibit_$g.apply(this, arguments)); }   // 1.7.10: runs pdf-lib synchronously (see obSync_)
function* obBuildOfficial_$g(meta, intakeToken) {
  var kit = obExhibitKitCached_(intakeToken);   // 1.7.13: cached clean template
  obTick_(kit.cached ? 'exhibitKitCached' : 'tcExhibitKit');
  var pos = yield* obEnsureExhibitPos_$g(intakeToken, kit.srcTs);
  obTick_('exhibitPos');
  pos._cleanPdf = kit.cleanPdf || '';
  var L = loadPdfLib_();
  obTick_('loadPdfLib');
  var exhibit = yield* obStampExhibit_$g(L, meta.stamp || {}, pos);
  obTick_('stampExhibitB');
  // 1.7.9: Exhibit B goes straight into the packet (no temp Drive file write / read / trash).
  var prep = { exBytes: exhibit.bytes, stamp: meta.stamp || {}, test: !!meta.test, staff: false, agent: meta.agent || {}, broker: meta.broker || {}, role: meta.role || '' };
  return yield* obBuildPacket_$g(prep, { hits: exhibit.hits });
}
function obBuildOfficial_() { return obSync_(obBuildOfficial_$g.apply(this, arguments)); }   // 1.7.10: runs pdf-lib synchronously (see obSync_)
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
  obTick_('saveOfficialPdf');
  var prev = obJsonProp_('OBPK_' + fid);
  var packed = { fileId: fileId, hash: hash, fields: fields, pages: pk.pages || 0, at: Date.now() };
  if (JSON.stringify(packed).length > 8000) packed.fields = fields.map(function (f) { var o = { recipient: f.recipient, type: f.type, page: f.page, x: f.x, y: f.y, w: f.w, h: f.h }; if (f.required === false) o.required = false; return o; });
  obSetJson_('OBPK_' + fid, packed);
  if (prev && prev.fileId && prev.fileId !== fileId) { try { DriveApp.getFileById(prev.fileId).setTrashed(true); } catch (e) { } }
  return packed;
}
/** 1.7.13: several TC calls at once (UrlFetchApp.fetchAll). Returns the parsed { ok, data } of each, or null. */
function obTcAll_(bodies) {
  var url = tcUrl_();
  var rs = UrlFetchApp.fetchAll(bodies.map(function (b) { return { url: url, method: 'post', contentType: 'text/plain;charset=utf-8', payload: JSON.stringify(b), muteHttpExceptions: true, followRedirects: true }; }));
  return rs.map(function (r) { try { return JSON.parse(r.getContentText()); } catch (e) { return null; } });
}
/** 1.7.13: the TC stamp has no emergency relationship. Until it does (exhibit.emRelation), read it from obIntakeGet in the
 *  same round trip and fold it into the stamp AND the hash, so a relationship edit still rebuilds the packet. */
function obIntakeStampFull_(intakeToken) {
  var out = obTcAll_([{ action: 'obIntakeStamp', intakeToken: intakeToken }, { action: 'obIntakeGet', intakeToken: intakeToken }]);
  var res = out[0];
  if (!res) fail_('The Transaction Center sign-in service is not reachable. Try again in a minute.', 'TC_DOWN');
  if (!res.ok) { var e = new Error(res.error || 'Transaction Center error.'); e.code = res.code || 'TC'; if (res.fields) e.fields = res.fields; throw e; }
  var meta = res.data || {};
  if (meta.staff || !meta.stamp || Object.prototype.hasOwnProperty.call(meta.stamp, 'exhibit.emRelation')) return meta;
  var got = out[1] && out[1].ok ? ((out[1].data || {}).file || {}) : null;
  if (!got) return meta;   // relationship unknown: keep the TC hash (the packet just has no relationship)
  var rel = String(got.emergencyRelation || '').trim().slice(0, 60);
  meta.stamp['exhibit.emRelation'] = rel;
  meta.hash = Utilities.base64EncodeWebSafe(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, String(meta.hash || '') + '\nexhibit.emRelation=' + rel));
  return meta;
}
function obOfficialNow_(intakeToken, allowIncomplete) {
  var meta = obIntakeStampFull_(intakeToken);
  if (!allowIncomplete && !meta.intakeSubmitted && !meta.test && !meta.staff) fail_('Submit the intake first.', 'INCOMPLETE');
  return meta;
}
/** 1.7.13: newest intake hash seen by warm or open (no TC call). Warm stops when its hash is no longer the newest. */
function obNoteLatest_(fid, hash) { if (fid && hash) { try { props_().setProperty('OBLATEST_' + fid, String(hash)); } catch (e) { } } }
function obIsLatest_(fid, hash) { var cur = prop_('OBLATEST_' + fid); return !cur || cur === hash; }
/** 1.7.13: the clean Exhibit B PDF (base64) for 10 minutes in the script cache (saves ~5 s TC call per build). */
var OB_KIT_TTL = 600;
function obExhibitKitCached_(intakeToken) {
  var c = CacheService.getScriptCache();
  try {
    var n = Number(c.get('obkit_n') || 0);
    if (n > 0 && n < 20) {
      var keys = []; for (var i = 0; i < n; i++) keys.push('obkit_' + i);
      var got = c.getAll(keys), parts = [];
      for (var j = 0; j < n; j++) { if (!got['obkit_' + j]) { parts = null; break; } parts.push(got['obkit_' + j]); }
      if (parts) return { cleanPdf: parts.join(''), srcTs: c.get('obkit_ts') || '', cached: true };
    }
  } catch (e) { }
  var kit = obIntakeTc_('obIntakeExhibitKit', { intakeToken: intakeToken });
  try {
    var s = String(kit.cleanPdf || ''), CH = 90000, put = {}, k = 0;
    for (var p = 0; p < s.length; p += CH) put['obkit_' + (k++)] = s.slice(p, p + CH);
    if (k > 0 && k < 20) { put.obkit_ts = String(kit.srcTs || ''); c.putAll(put, OB_KIT_TTL); c.put('obkit_n', String(k), OB_KIT_TTL); }
  } catch (e2) { }
  return kit;
}
function obStoreIfCurrent_(intakeToken, builtHash, fid, pk) {
  // 1.7.13: no TC re-read. Every warm/open call records the newest hash first (OBLATEST_); a build whose hash is no
  // longer the newest is dropped. A packet stored a moment before a newer save is harmless: open compares hashes.
  if (!obIsLatest_(fid, builtHash)) return null;
  return obSaveOfficial_(fid, builtHash, pk);
}
/* ---------- 1.7.12: envelope pre-created by warm, adopted by open after Submit ----------
 * OBPRE_<fid> = { envelopeId, hash, pdfFileId (the OBPK_ official PDF it was made from), at }.
 * A pre-created envelope is NOT linked on the TC (no obPacketLinked → TC status stays "intake", the intake is not locked)
 * and OBS_ is not set to ready (obIntakeStatus never hands out its sign link). OB_ENV_ / OB_FILEENV_ are set only on adoption. */
function obEnvUsable_(envId) {
  if (!envId) return false;
  try {
    var e = find_('Envelopes', String(envId));
    return !!(e && !e.deletedAt && ['voided', 'declined', 'completed'].indexOf(String(e.status || '')) < 0 && !obPacketSigned_(e));
  } catch (err) { return false; }
}
/** Deletes one unsigned envelope that was never linked (pre-created, or created twice by a race). */
function obDropUnlinked_(envId, reason) {
  if (!envId) return;
  try { obSignStoreDropEnvelope_(String(envId)); } catch (e0) { }
  try {
    var e = find_('Envelopes', String(envId));
    if (!e) { props_().deleteProperty('OB_PREENV_' + envId); return; }
    if (obPacketSigned_(e)) return;
    if (!prop_('OB_ENV_' + envId)) props_().setProperty('OB_ENV_' + envId, prop_('OB_PREENV_' + envId) || 'pre');   // obPurgePacket_ only removes onboarding packets
    obPurgePacket_(envId, reason);
  } catch (e1) { audit_('ob_packet_delete_failed', envId, { error: String(e1.message || e1).slice(0, 200) }); }
  try { props_().deleteProperty('OB_PREENV_' + envId); } catch (e2) { }
}
/** The agent (order 1) token of envId if it is already stored in the Worker (OBSIGNT_). No network call. */
function obPublishedAgentTok_(envId) {
  if (!envId) return '';
  var agent = null;
  try { recipientsOf_(envId).forEach(function (r) { if (!agent && obSignIsAgentRow_(r)) agent = r; }); } catch (e) { return ''; }
  var tok = agent ? (prop_('OBSIGNT_' + agent.id) || '') : '';
  if (!tok) return '';
  var pre = obSignPre_(tok);
  if (!pre || !pre.r || !obSignIsAgentRow_(pre.r) || String(pre.e.id) !== String(envId)) return '';
  var exp = obSignExpiryMs_(pre.r.tokenExpires);
  if (exp && exp <= Date.now()) return '';
  return tok;
}
/** The pre-created envelope for this exact intake (same hash, same official PDF) while it is still usable; else ''. */
function obPrebuiltFor_(fid, hash, packed, mode) {
  var pre = obJsonProp_('OBPRE_' + fid);
  if (!pre || !pre.envelopeId || pre.hash !== hash) return '';
  if ((pre.mode || 's') !== (mode || 'p')) return '';   // 1.7.13: 'p' = parallel (async send), 's' = sequential (legacy open)
  if (packed && packed.fileId && pre.pdfFileId && pre.pdfFileId !== packed.fileId) return '';
  return obEnvUsable_(pre.envelopeId) ? pre.envelopeId : '';
}
/** Same envelope body as obIntakeOpen. Returns { envId, captured }. Caller holds the script lock. */
function obCreatePacketEnvelope_(fid, meta, packed, bytes, opt) {
  opt = opt || {};   // 1.7.13: { mode: 'p' (parallel, both sign in any order) | 's' (legacy), send: true = core sends both invites }
  var mode = opt.mode || 's';
  var broker = meta.broker || {}, agent = meta.agent || {};
  var brokerTo = obBrokerTo_(meta);
  var prev = prop_('OB_FILEENV_' + fid) || meta.previousEnvelopeId || '';
  if (prev && obAgentHasSigned_(prev)) fail_('The agent already signed the current packet; it can’t be replaced.', 'LOCKED');
  var replacing = !!prev && !!find_('Envelopes', prev);
  var msg = 'One envelope, four documents: Independent Contractor Agreement, Exhibit B (commission terms), Policies & Procedures acknowledgment and IRS W-9. ' +
    (mode === 'p' ? 'The agent and the broker can sign in any order.' : 'You sign first; the broker countersigns.') +
    (replacing ? '\n\nThis UPDATED packet replaces the one we sent earlier (the earlier link no longer works). Please review and sign this version.' : '');
  CTX.user = { id: broker.userId, email: String(broker.email).toLowerCase(), name: broker.name || ES.BRAND, role: 'admin' };
  var origToken = randomToken_, captured = [];
  randomToken_ = function () { var t = origToken(); captured.push(t); return t; };
  var out;
  try {
    var body = {
      name: 'ENESMA Realty Onboarding Packet – ' + (agent.name || '') + (meta.test && String(agent.name || '').indexOf('(TEST)') < 0 ? ' (TEST)' : ''),
      subject: (replacing ? 'Updated: ' : '') + (mode === 'p' ? 'ENESMA Realty agreement packet – ' + (agent.name || '') + ' – review & sign' : 'Your ENESMA Realty agreement packet – review & sign'),
      message: msg, orderMode: mode === 'p' ? 'parallel' : 'sequential', pages: packed.pages || 1, pdf: Utilities.base64Encode(bytes),
      recipients: [{ key: 'A', name: agent.name, email: agent.email, roleLabel: ES.OB_AGENT_ROLE, order: 1 }, { key: 'B', name: broker.name, email: brokerTo, roleLabel: ES.OB_BROKER_ROLE, order: mode === 'p' ? 1 : 2 }],
      fields: packed.fields || []
    };
    if (!opt.send) body.embedded = true;
    out = (opt.send ? OB_BASE_CREATE_ : obCreateEmbedded_)({ body: body, user: CTX.user });
  } finally { randomToken_ = origToken; }
  return { envId: out.envelope.id, captured: captured, prev: prev };
}
/** Warm: after the official packet is saved, pre-create the envelope + publish the agent link. No TC link, no OBS_ ready, no email. */
function obPrebuildEnvelope_(token, meta, packed) {
  var fid = meta.id, broker = meta.broker || {};
  if (!packed || !packed.fileId || packed.hash !== meta.hash) return { prebuilt: false };
  if (!broker.userId || !broker.email) return { prebuilt: false };
  var had = obPrebuiltFor_(fid, meta.hash, packed, 'p');
  if (had) {   // already pre-created; publish its agent link if that step failed last time
    var hadTok = obPublishedAgentTok_(had);
    if (!hadTok) { try { hadTok = obCommitAgentSign_('', had, []); } catch (eH) { hadTok = ''; } }
    return { prebuilt: !!hadTok, existing: true };
  }
  if (!obIsLatest_(fid, meta.hash)) return { prebuilt: false, stale: true };   // 1.7.13: a newer edit (or Submit) already came in
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(1000)) return { prebuilt: false, busy: true };   // Submit/open is running: it creates or adopts the envelope itself
  var created = null, stale = '';
  try {
    var old = obJsonProp_('OBPRE_' + fid);
    if (old && old.envelopeId && !obPrebuiltFor_(fid, meta.hash, packed, 'p')) { stale = old.envelopeId; props_().deleteProperty('OBPRE_' + fid); }
    var live = prop_('OB_FILEENV_' + fid) || '';
    var st = obJsonProp_('OBS_' + fid);
    if (live && st && st.state === 'ready' && st.envelopeId === live && st.hash === meta.hash && obEnvUsable_(live)) return { prebuilt: false, alreadyOpen: true };
    var bytes = DriveApp.getFileById(packed.fileId).getBlob().getBytes();
    created = obCreatePacketEnvelope_(fid, meta, packed, bytes, { mode: 'p' });
    obSignRememberRaw_(created.envId, created.captured);   // 1.7.13: open can publish the link itself if it adopts before we do
    props_().setProperty('OB_PREENV_' + created.envId, fid);
    obSetJson_('OBPRE_' + fid, { envelopeId: created.envId, hash: meta.hash, pdfFileId: packed.fileId, at: Date.now(), mode: 'p' });
    obTick_('preCreateEnvelope');
  } finally { try { lock.releaseLock(); } catch (e) { } }
  if (stale && (!created || stale !== created.envId) && stale !== prop_('OB_FILEENV_' + fid)) obDropUnlinked_(stale, 'Replaced by a newer intake before Submit');
  if (!created) return { prebuilt: false };
  // Outside the lock (same as open): store the agent token in the Worker.
  var tok = obCommitAgentSign_('', created.envId, created.captured);
  obTick_('prePublishSignLink');
  // The intake may have changed while the envelope was being created.
  // 1.7.13: OBLATEST_ (set by every warm/open) instead of another TC stamp read.
  if (!obIsLatest_(fid, meta.hash) && obJsonProp_('OBPRE_' + fid) && obJsonProp_('OBPRE_' + fid).envelopeId === created.envId) {
    var cur = obJsonProp_('OBPRE_' + fid);
    if (cur && cur.envelopeId === created.envId) props_().deleteProperty('OBPRE_' + fid);
    if (created.envId !== prop_('OB_FILEENV_' + fid)) obDropUnlinked_(created.envId, 'Intake changed before Submit');
    return { prebuilt: false, stale: true };
  }
  return { prebuilt: !!tok, published: !!tok };
}
/** Build the official packet from the saved intake. No client bytes. */
ACTIONS.obIntakeWarm = function (ctx) {
  var token = ctx.body.intakeToken;
  if (true) return { ready: false, off: true };   // 1.7.15: agent packets are built by the async send only (no warm build, no pre-created envelope)
  var meta = obOfficialNow_(token, true);
  if (meta.staff) return { ready: false, staff: true };
  obNoteLatest_(meta.id, meta.hash);   // 1.7.13: newest hash first, so an older build in flight stops before storing / pre-creating
  // No script lock: the build takes 45s+ and must never block Submit or other writers. A property flag keeps one build per file in flight.
  var have = obJsonProp_('OBPK_' + meta.id);
  // 1.7.12: the packet is already built for this intake → still make sure its envelope is pre-created.
  if (have && have.hash === meta.hash && have.fileId) return obWarmPrebuilt_(token, meta, have, null);
  var flag = obJsonProp_('OBW_' + meta.id);
  // 1.7.13: only a build of THIS hash makes us wait. A build of an older hash no longer blocks the newest edit
  // (1.7.12 returned 'building' here, the old build went stale, and nothing built the final intake before Submit).
  if (flag && flag.hash === meta.hash && Date.now() - Number(flag.at) < 90000) return { ready: false, building: true };
  var mine = Utilities.getUuid();
  obSetJson_('OBW_' + meta.id, { at: Date.now(), hash: meta.hash, n: mine });
  obTStart_();
  try {
    var pk = obAwait_(obBuildOfficial_(meta, token));
    obTick_('build');
    var stored = obStoreIfCurrent_(token, meta.hash, meta.id, pk);
    if (!stored) return { ready: false, stale: true, timing: obTDone_(meta.id, 'warm') };
  } finally { try { var fl = obJsonProp_('OBW_' + meta.id); if (fl && fl.n === mine) props_().deleteProperty('OBW_' + meta.id); } catch (e) { } }
  // 1.7.12: OBW_ is cleared first so a Submit that is waiting for this packet (obWaitWarm_) is not held by the envelope step.
  return obWarmPrebuilt_(token, meta, stored, true);
};
function obWarmPrebuilt_(token, meta, packed, timed) {
  var pre = { prebuilt: false };
  try { pre = obPrebuildEnvelope_(token, meta, packed); } catch (e) { pre = { prebuilt: false, error: String(e.message || e).slice(0, 200) }; }
  var out = { ready: true, prebuilt: !!pre.prebuilt };
  if (pre.busy) out.prebuiltBusy = true;
  var t = timed ? obTDone_(meta.id, 'warm') : (OB_T_ ? obTDone_(meta.id, 'warm') : null);
  if (t) out.timing = t;
  return out;
}
/** 1.7.9: a warm build of the same intake is already running: wait for its packet instead of building a second copy. */
function obWaitWarm_(fid, hash, maxMs) {
  var end = Date.now() + (maxMs || 75000);
  while (Date.now() < end) {
    var have = obJsonProp_('OBPK_' + fid);
    if (have && have.hash === hash && have.fileId) return have;
    var flag = obJsonProp_('OBW_' + fid);
    if (!flag || flag.hash !== hash || Date.now() - Number(flag.at) > 90000) return null;
    Utilities.sleep(700);
  }
  return null;
}
/** One call after submit: use the server-built packet (rebuild it if the form changed) and return the sign link. */
ACTIONS.obIntakeOpen = function (ctx) {
  obTStart_();
  var token = ctx.body.intakeToken;
  var meta = obOfficialNow_(token, false);   // 1.7.9: one TC stamp read per open (was two, plus a third after a rebuild)
  obTick_('tcStamp');
  if (!meta.staff) obNoteLatest_(meta.id, meta.hash);   // 1.7.13: warm builds of older hashes stop before pre-creating
  if (meta.staff) fail_('Staff packets are sent from the onboarding page.', 'BAD_REQUEST');
  var fid = meta.id;
  if (!fid || !/^OBT?[A-Z0-9]+$/.test(fid)) fail_('Onboarding file not found.', 'NOT_FOUND');
  var broker = meta.broker || {}, agent = meta.agent || {};
  if (!broker.userId || !broker.email) fail_('The broker account is not set up in the Transaction Center.', 'SETUP');
  // Build (or reuse / wait for the warm build) before the script lock, so a slow build never holds the lock.
  var packed = obJsonProp_('OBPK_' + fid), pkBytes = null;
  if (!packed || packed.hash !== meta.hash || !packed.fileId) { packed = obWaitWarm_(fid, meta.hash); obTick_('waitWarm'); }
  if (!packed || packed.hash !== meta.hash || !packed.fileId) {
    var pk = obAwait_(obBuildOfficial_(meta, token));
    obTick_('build');
    pkBytes = fromU8_(pk.bytes);
    packed = obSaveOfficial_(fid, meta.hash, pk);
  }
  var lock = LockService.getScriptLock(); lock.waitLock(30000);
  obTick_('lock');
  var captured = [], envId = '', tok = '', oldIds = [];
  // 1.7.9: a second tap (or a retry) for the same intake reuses the envelope it already got.
  var st0 = obJsonProp_('OBS_' + fid), same = null;
  try {
    if (st0 && st0.state === 'ready' && st0.hash && st0.hash === meta.hash && st0.envelopeId && st0.envelopeId === prop_('OB_FILEENV_' + fid)) {
      var e0 = find_('Envelopes', st0.envelopeId);
      if (e0 && !e0.deletedAt && ['voided', 'declined', 'completed'].indexOf(String(e0.status || '')) < 0) same = st0.envelopeId;
    }
  } catch (eS) { same = null; }
  if (same) {
    try { lock.releaseLock(); } catch (eL) { }
    var again = obSignUrl_(fid);
    obTick_('reuseEnvelope');
    if (again) return { signUrl: again, envelopeId: same, reused: true, timing: obTDone_(fid, 'open') };
    lock = LockService.getScriptLock(); lock.waitLock(30000);
  }
  var adopted = false;
  try {
    // 1.7.12: warm already created this exact packet's envelope and published the agent link → adopt it (link it on the TC now, after Submit).
    var preEnv = obPrebuiltFor_(fid, meta.hash, packed, 's');
    if (preEnv) {
      var prevP = prop_('OB_FILEENV_' + fid) || meta.previousEnvelopeId || '';
      if (prevP && prevP !== preEnv && obAgentHasSigned_(prevP)) fail_('The agent already signed the current packet; it can’t be replaced.', 'LOCKED');
      envId = preEnv; adopted = true;
      props_().deleteProperty('OBPRE_' + fid);
      props_().deleteProperty('OB_PREENV_' + envId);
      obTick_('adoptPrebuilt');
    } else {
      var bytes = pkBytes || DriveApp.getFileById(packed.fileId).getBlob().getBytes();
      obTick_('readPacket');
      var made = obCreatePacketEnvelope_(fid, meta, packed, bytes);
      obTick_('createEnvelope');
      envId = made.envId;
      captured = made.captured;
    }
    props_().setProperty('OB_ENV_' + envId, fid);
    props_().setProperty('OB_FILEENV_' + fid, envId);
    var prev = adopted ? prevP : made.prev;   // the envelope this file had before (read before OB_FILEENV_ was overwritten)
    var linked = obHookCall_('obPacketLinked', 'OBLNK', fid, envId, '', {});
    obTick_('tcPacketLinked');
    oldIds = [prev, linked.previousEnvelopeId].filter(function (x, i, a) { return x && x !== envId && a.indexOf(x) === i; });
    audit_('ob_packet_built', envId, { file: fid, pages: packed.pages || 0, fields: (packed.fields || []).length, official: true, replaced: oldIds.join(','), prebuilt: adopted });
    obSetJson_('OBS_' + fid, { state: 'ready', at: Date.now(), agentEmail: String(agent.email || '').toLowerCase(), by: 'intake:' + fid, test: !!meta.test, envelopeId: envId, hash: meta.hash });
  } finally { try { lock.releaseLock(); } catch (e2) { } }
  // 1.7.13: a pre-created envelope of an older intake that Submit did not use is deleted later by the safety sweep (not in this wait).
  if (!adopted) { try { var leftPre = obJsonProp_('OBPRE_' + fid); if (leftPre && leftPre.envelopeId && leftPre.envelopeId !== envId) { props_().deleteProperty('OBPRE_' + fid); props_().setProperty('OBDROP_' + leftPre.envelopeId, String(Date.now())); } } catch (eP) { } }
  // After the script lock: signLoad can take that lock, and this must not deadlock the build.
  // 1.7.12: an adopted envelope whose agent link is already in the Worker returns it without another signLoad + Worker PUT.
  tok = adopted ? obPublishedAgentTok_(envId) : '';
  if (tok) { obRememberSign_(fid, tok); obTick_('signLinkAlreadyPublished'); }
  else { tok = obCommitAgentSign_(fid, envId, captured); obTick_('publishSignLink'); }
  oldIds.forEach(function (id) { try { obPurgePacket_(id, 'Replaced by updated packet ' + envId, { silent: true }); } catch (e) { audit_('ob_packet_delete_failed', id, { error: String(e.message || e) }); } });
  obTick_('purgeOld');
  return { signUrl: tok ? (ES.APP_URL + '#/sign/' + tok) : '', envelopeId: envId, timing: obTDone_(fid, 'open') };
};

/* ================= 1.7.13: asynchronous send after Submit =================
 * OBSEND_<fid> = { token (intake token), at, run (start ms of the running attempt), tries, err }.
 * obIntakeSend (page, right after the intake is saved with submit:true) queues it, arms a one-off trigger as backup,
 * and runs it in the same request (the page does not wait). obSendRun (trigger) and the safety sweep run leftovers. */
function obBrokerTo_(meta) {
  // Test override: OB_TEST_BROKER_TO (script property) receives the broker's link only for agents @mail.grokbot.com.
  var b = (meta && meta.broker) || {}, a = (meta && meta.agent) || {}, to = String(prop_('OB_TEST_BROKER_TO') || '').trim().toLowerCase();
  if (to && /@mail\.grokbot\.com$/i.test(String(a.email || '')) && /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(to)) return to;
  return b.email;
}
function obScheduleSend_() {
  try {
    if (!ScriptApp.getProjectTriggers().some(function (t) { return t.getHandlerFunction() === 'obSendRun'; })) ScriptApp.newTrigger('obSendRun').timeBased().after(1000).create();
  } catch (e) { console.warn('obSendRun trigger: ' + e); }
}
ACTIONS.obIntakeSend = function (ctx) { return obQueueSend_(String(ctx.body.intakeToken || '')); };
/** 1.7.14: Submit from the admin record link (#/intake/<id>) or a signed-in agent: same async send, token from the TC. */
ACTIONS.obPacketSend = function (ctx) {
  var fid = obFid_(ctx.body.id);
  var t = obHookCall_('obIntakeTokenHook', 'OBTOK', fid, '', ctx.user.id, {});
  if (!t.intakeToken) fail_('The onboarding link could not be read.', 'TC');
  return obQueueSend_(String(t.intakeToken));
};
function obQueueSend_(token) {
  var meta = obOfficialNow_(token, false);   // the intake must be submitted (test records excepted, as before)
  if (meta.staff) fail_('Staff packets are sent from the onboarding page.', 'BAD_REQUEST');
  var fid = meta.id;
  if (!fid || !/^OBT?[A-Z0-9]+$/.test(fid)) fail_('Onboarding file not found.', 'NOT_FOUND');
  obNoteLatest_(fid, meta.hash);
  var q = obJsonProp_('OBSEND_' + fid) || {};
  q.token = token; q.at = Date.now(); q.hash = meta.hash; if (!q.run) q.tries = 0;
  obSetJson_('OBSEND_' + fid, q);
  obScheduleSend_();
  var r = null;
  try { r = obSendJob_(fid, meta); } catch (e) { r = { queued: true, error: String(e.message || e).slice(0, 200) }; }
  return { queued: true, sent: !!(r && r.sent), envelopeId: (r && r.envelopeId) || '' };
};
async function obSendRun() {
  CTX = { body: {}, user: null, cache: {} };
  ensureSchema_();
  ScriptApp.getProjectTriggers().forEach(function (t) { if (t.getHandlerFunction() === 'obSendRun') { try { ScriptApp.deleteTrigger(t); } catch (e) { } } });
  var left = 0;
  try { left += obSendMarkersRun_(); } catch (eM) { console.warn('obSendMarkersRun_: ' + eM); }   // 1.7.23
  props_().getKeys().filter(function (k) { return /^OBSEND_/.test(k); }).forEach(function (k) {
    var q0 = obJsonProp_(k) || {};
    if (q0.defer && Date.now() < Number(q0.defer)) { left++; return; }   // 1.7.23: give the page's own send a head start
    try { obSendJob_(k.slice(7), null); } catch (e) { console.warn('obSendRun ' + k + ': ' + e); }
    if (prop_(k)) left++;
  });
  if (left) obScheduleSend_();
  return left;
}
/** Idempotent: one attempt at a time per file; a finished send for the same intake is never repeated. */
function obSendJob_(fid, meta) {
  var q = obJsonProp_('OBSEND_' + fid);
  if (!q || !q.token) return { none: true };
  if (q.run && Date.now() - Number(q.run) < 6 * 60 * 1000) return { running: true };
  if (q.nextAt && Date.now() < Number(q.nextAt)) return { later: true };
  q.run = Date.now(); q.tries = (q.tries || 0) + 1; obSetJson_('OBSEND_' + fid, q);
  obTStart_();
  try {
    meta = meta || obOfficialNow_(q.token, false);
    obTick_('tcStamp');
    var r = obSendPacket_(fid, q.token, meta);
    var cur = obJsonProp_('OBSEND_' + fid);
    if (cur && Number(cur.run) === Number(q.run)) props_().deleteProperty('OBSEND_' + fid);   // a newer Submit re-queued: keep it
    r.timing = obTDone_(fid, 'send');
    return r;
  } catch (err) {
    var code = err && err.code, msg = String(err && err.message || err).slice(0, 300);
    audit_('ob_packet_send_failed', '', { file: fid, error: msg, tries: q.tries });
    var c2 = obJsonProp_('OBSEND_' + fid) || q;
    if (code === 'LOCKED' || code === 'INCOMPLETE' || code === 'LINK' || q.tries >= 5) {
      props_().deleteProperty('OBSEND_' + fid);
      obSetJson_('OBS_' + fid, { state: 'error', at: Date.now(), by: 'intake:' + fid, error: msg });
    } else { c2.run = 0; c2.err = msg; c2.nextAt = Date.now() + 30000 * q.tries; obSetJson_('OBSEND_' + fid, c2); obScheduleSend_(); }
    throw err;
  }
}
/* 1.7.15 · broker link in the Worker for parallel packets.
 * OBTOK_<fid> = { envelopeId, agent, broker }: the raw tokens the core minted for the emailed invites.
 * Written while the send still captures them, and merged by the trigger / safety sweep if the inline run died. */
function obNotePacketTokens_(fid, envId, tokens) {
  var cur = obJsonProp_('OBTOK_' + fid) || {};
  if (cur.envelopeId && cur.envelopeId !== envId) cur = {};
  cur.envelopeId = envId;
  var all = (tokens || []).concat(obSignRaw_(envId));
  var a = obPickAgentToken_(all, envId), b = obPickBrokerToken_(all, envId);
  if (a) cur.agent = a;
  if (b) cur.broker = b;
  obSetJson_('OBTOK_' + fid, cur);
  return cur;
}
/** true when the Worker already serves tok. */
function obWorkerHas_(tok) {
  try {
    var res = UrlFetchApp.fetch(obSignStoreUrl_() + '/v1/sign/' + encodeURIComponent(tok), { method: 'get', muteHttpExceptions: true });
    return res.getResponseCode() === 200;
  } catch (e) { return false; }
}
/** Store the broker's emailed link in the Worker (parallel envelopes only). Returns true when it is there. */
function obPublishBrokerLink_(fid, envId) {
  var e = envId ? find_('Envelopes', envId) : null;
  if (!e || e.deletedAt || e.orderMode !== 'parallel') return false;
  var k = obNotePacketTokens_(fid, envId, []);
  var tok = k.broker || '';
  if (!tok) return false;
  if (obWorkerHas_(tok)) return true;
  return obSignStorePublishOne_(tok, envId);
}
function obSendPacket_(fid, token, meta) {
  var broker = meta.broker || {};
  if (!broker.userId || !broker.email) fail_('The broker account is not set up in the Transaction Center.', 'SETUP');
  // Already sent for exactly this intake → nothing to do (a second Submit, a retry, the trigger after the inline run).
  var st0 = obJsonProp_('OBS_' + fid), live0 = prop_('OB_FILEENV_' + fid);
  if (st0 && st0.state === 'ready' && st0.sent && st0.hash === meta.hash && st0.envelopeId === live0 && obEnvUsable_(live0)) return { sent: true, already: true, envelopeId: live0 };
  var packed = obJsonProp_('OBPK_' + fid);
  if (!packed || packed.hash !== meta.hash || !packed.fileId) {   // 1.7.15: only a packet of exactly this saved intake is reused; otherwise build it now
    var pk = obAwait_(obBuildOfficial_(meta, token));
    obTick_('build');
    packed = obSaveOfficial_(fid, meta.hash, pk);
  }
  var lock = LockService.getScriptLock(); lock.waitLock(60000);
  obTick_('lock');
  var envId = '', captured = [], adopted = false, oldIds = [], prev = '';
  try {
    var st1 = obJsonProp_('OBS_' + fid), live1 = prop_('OB_FILEENV_' + fid);
    if (st1 && st1.state === 'ready' && st1.sent && st1.hash === meta.hash && st1.envelopeId === live1 && obEnvUsable_(live1)) return { sent: true, already: true, envelopeId: live1 };
    prev = live1 || meta.previousEnvelopeId || '';
    if (prev && obAgentHasSigned_(prev)) fail_('The agent already signed the current packet; it can’t be replaced.', 'LOCKED');
    var origToken = randomToken_;
    var mailed = obJsonProp_('OBMAILED_' + fid);   // invites already went out for this record (retry / sweep / double submit): never email a second set
    var staleMailed = '';
    if (mailed && mailed.envelopeId && mailed.hash !== meta.hash && obEnvUsable_(mailed.envelopeId)) staleMailed = mailed.envelopeId;   // an older intake was emailed but never linked
    if (mailed && mailed.envelopeId && mailed.hash === meta.hash && obEnvUsable_(mailed.envelopeId)) {
      envId = mailed.envelopeId; adopted = false;
      if (prev === envId) prev = mailed.prev || '';
      obTick_('reuseMailedEnvelope');
    } else {
      var bytes = DriveApp.getFileById(packed.fileId).getBlob().getBytes();
      var made = obCreatePacketEnvelope_(fid, meta, packed, bytes, { mode: 'p', send: true });   // core emails both signers
      envId = made.envId; captured = made.captured;
      // 1.7.15: the invites are out. Record that FIRST (before any lookup that could throw) so nothing can email a second set.
      obSetJson_('OBMAILED_' + fid, { envelopeId: envId, hash: meta.hash, prev: prev, prebuilt: false, at: Date.now() });
      obTick_('createEnvelopeAndInvite');
    }
    obSignRememberRaw_(envId, captured);   // so a retry can still publish these links
    try { var tk = obNotePacketTokens_(fid, envId, captured); if (!tk.agent || !tk.broker) audit_('ob_packet_token_missing', envId, { file: fid, agent: !!tk.agent, broker: !!tk.broker }); } catch (eT) { audit_('ob_packet_token_missing', envId, { file: fid, error: String(eT.message || eT).slice(0, 150) }); }
    props_().setProperty('OB_ENV_' + envId, fid);
    props_().setProperty('OB_FILEENV_' + fid, envId);
    var linked = obHookCall_('obPacketLinked', 'OBLNK', fid, envId, '', {});
    obTick_('tcPacketLinked');
    oldIds = [prev, linked.previousEnvelopeId, staleMailed].filter(function (x, i, a) { return x && x !== envId && a.indexOf(x) === i; });
    audit_('ob_packet_built', envId, { file: fid, pages: packed.pages || 0, fields: (packed.fields || []).length, official: true, async: true, prebuilt: false, replaced: oldIds.join(',') });
    obSetJson_('OBS_' + fid, { state: 'ready', sent: true, at: Date.now(), agentEmail: String((meta.agent || {}).email || '').toLowerCase(), by: 'intake:' + fid, test: !!meta.test, envelopeId: envId, hash: meta.hash });
    props_().deleteProperty('OBMAILED_' + fid);   // 1.7.15: only after OBS_ is ready (OBS_ then guards duplicates)
  } finally { try { lock.releaseLock(); } catch (e2) { } }
  // Links in the Worker (agent + broker), outside the lock.
  try { obCommitAgentSign_(fid, envId, captured); } catch (e3) { }
  try { obSignStorePublishCaptured_(captured.length ? captured : obSignRaw_(envId), envId); } catch (e4) { audit_('ob_sign_store_failed', envId, { error: String(e4.message || e4).slice(0, 200) }); }
  try { obPublishBrokerLink_(fid, envId); } catch (e6) { audit_('ob_sign_store_failed', envId, { error: 'broker: ' + String(e6.message || e6).slice(0, 180) }); }
  obTick_('publishLinks');
  // 1.7.15: nothing but this envelope may survive for the record: pre-created (OBPRE_ / OB_PREENV_) and replaced envelopes are deleted now.
  var gone = {};
  try { var leftPre = obJsonProp_('OBPRE_' + fid); if (leftPre && leftPre.envelopeId) gone[leftPre.envelopeId] = 1; props_().deleteProperty('OBPRE_' + fid); } catch (eP) { }
  try { props_().getKeys().forEach(function (k) { if (/^OB_PREENV_/.test(k) && prop_(k) === fid) gone[k.slice(11)] = 1; }); } catch (eK) { }
  Object.keys(gone).forEach(function (id) { if (id !== envId) { try { obDropUnlinked_(id, 'Replaced by the sent packet'); } catch (eD) { } } });
  oldIds.forEach(function (id) { if (gone[id]) return; try { obPurgePacket_(id, 'Replaced by updated packet ' + envId, { silent: true }); } catch (e5) { audit_('ob_packet_delete_failed', id, { error: String(e5.message || e5) }); } });
  obTick_('purgeOld');
  return { sent: true, envelopeId: envId, prebuilt: false };
}

/* 1.7.13: one stage-aware "Resend" for the admin list.
 *  invited / intake (not submitted) → the TC re-sends the intake invite (same link; a fresh one only if it expired).
 *  submitted, packet not out yet → the queued send runs again.
 *  packet out for signature → every signer who has not signed gets their e-sign link again.
 *  completed / signed / active / canceled → refused. */
function obResend_(ctx, id) {
  if (ctx.user.role !== 'admin') fail_('Only an admin can resend.', 'FORBIDDEN');
  var pre = tcCall_({ action: 'obGet', token: CTX.tcToken, asRole: 'admin', id: id });
  if (!pre.ok) { var pe = new Error(pre.error || 'Transaction Center error.'); pe.code = pre.code || 'TC'; throw pe; }
  var f = (pre.data || {}).file || {};
  if (f.signedAt || ['invited', 'intake', 'packet_sent'].indexOf(f.status) < 0) fail_('This onboarding is complete.', 'DONE');
  var envId = f.packetEnvelopeId || prop_('OB_FILEENV_' + f.id) || '';
  var e = envId ? find_('Envelopes', envId) : null;
  if (f.status === 'packet_sent' && e && e.status === 'sent') {
    var lock = LockService.getScriptLock(); lock.waitLock(30000);
    var sentTo = [], captured = [], olds = [];
    try {
      requireGmail_({ id: e.ownerId, email: e.ownerEmail });
      var origToken = randomToken_;
      randomToken_ = function () { var t = origToken(); captured.push(t); return t; };
      try {
        recipientsOf_(e.id).forEach(function (r) {
          if (r.status === 'signed' || r.status === 'declined') return;
          if (e.orderMode === 'sequential' && Number(r.ord) > Number(e.currentOrder)) return;
          var old = prop_('OBSIGNT_' + r.id); if (old) olds.push(old);
          if (sendInvite_(e, r, true)) sentTo.push(r.roleLabel === ES.OB_BROKER_ROLE ? 'broker' : 'agent');
        });
      } finally { randomToken_ = origToken; }
    } finally { try { lock.releaseLock(); } catch (e2) { } }
    if (!sentTo.length) fail_('Nobody is waiting to sign.', 'DONE');
    try { obCommitAgentSign_(f.id, e.id, captured); } catch (e3) { }
    try { obSignStorePublishCaptured_(captured, e.id); } catch (e4) { }
    olds.forEach(function (t) { if (captured.indexOf(t) < 0) { try { obSignStoreDelete_(t); } catch (e5) { } } });
    if (e.orderMode === 'parallel') {   // 1.7.15
      try { props_().deleteProperty('OBTOK_' + f.id); obNotePacketTokens_(f.id, e.id, captured); obPublishBrokerLink_(f.id, e.id); } catch (e6) { }
    }
    audit_('ob_links_resent', e.id, { file: f.id, to: sentTo.join(',') });
    return { sent: true, stage: 'sign', to: sentTo };
  }
  if (f.intakeSubmittedAt || f.status === 'packet_sent') {   // submitted, packet not out (yet / any more)
    var q = obJsonProp_('OBSEND_' + f.id);
    if (!q) fail_('The packet is not out yet. Ask the agent to open the invite and submit again.', 'NOT_READY');
    q.run = 0; q.nextAt = 0; q.tries = 0; obSetJson_('OBSEND_' + f.id, q);
    obScheduleSend_();
    var r = obSendJob_(f.id, null);
    return { sent: !!(r && r.sent), stage: 'send' };
  }
  var res = tcCall_({ action: 'obResendInvite', token: CTX.tcToken, asRole: 'admin', id: f.id });
  if (!res.ok) { var te = new Error(res.error || 'Transaction Center error.'); te.code = res.code || 'TC'; throw te; }
  return { sent: !!(res.data || {}).sent, stage: 'intake' };
}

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
function* obIcaPart_$g(L, data) {
  var t = obIcaTemplate_(), st = data.stamp;
  if (!t) {
    if (!data.test) fail_('Add the C.A.R. Independent Contractor Agreement as an Onboarding template first (E-Sign → Templates → New Onboarding Template, name it “ICA …”, signer roles “Broker” and “Associate-Licensee”).', 'NO_ICA');
    var doc = yield L.PDFDocument.create(), pg = doc.addPage([612, 792]), y = 720, sf = yield doc.embedFont(L.StandardFonts.Helvetica), bf = yield doc.embedFont(L.StandardFonts.HelveticaBold);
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
    return { name: 'ICA (TEST placeholder)', note: 'no ICA template yet', bytes: yield doc.save(), fields: [
      { recipient: 'B', type: 'initials', page: 1, x: 54 / 612, y: (792 - 505) / 792, w: 0.12, h: 0.035 }, { recipient: 'A', type: 'initials', page: 1, x: 300 / 612, y: (792 - 505) / 792, w: 0.12, h: 0.035 },
      { recipient: 'B', type: 'signature', page: 1, x: 54 / 612, y: (792 - 425) / 792, w: 0.35, h: 0.05 }, { recipient: 'A', type: 'signature', page: 1, x: 300 / 612, y: (792 - 425) / 792, w: 0.35, h: 0.05 },
      { recipient: 'A', type: 'date', page: 1, x: 300 / 612, y: (792 - 440) / 792, w: 0.2, h: 0.022 }, { recipient: 'B', type: 'date', page: 1, x: 54 / 612, y: (792 - 440) / 792, w: 0.2, h: 0.022 }] };
  }
  var doc2 = yield L.PDFDocument.load(toU8_(DriveApp.getFileById(t.pdfFileId).getBlob().getBytes()), { ignoreEncryption: true }), helv = yield doc2.embedFont(L.StandardFonts.Helvetica);
  try { var form = doc2.getForm(); form.getFields().forEach(function (fl) { var v = obStampValue_(st, fl.getName()); if (v !== null && fl.setText) fl.setText(obWinAnsi_(v)); }); form.updateFieldAppearances(helv); form.flatten(); } catch (e) { }
  var roleMap = {};
  json_(t.roles, []).forEach(function (r) { roleMap[r.key] = /broker/i.test(r.label) && !/associate/i.test(r.label) ? 'B' : 'A'; });
  var pages = doc2.getPages(), out = [];
  json_(t.fields, []).forEach(function (fl) {
    var v = /^@/.test(fl.label || '') ? obStampValue_(st, fl.label) : null;
    if (v !== null) { obDrawFit_(L, pages[fl.page - 1], helv, v, obFracBox_(pages[fl.page - 1], fl), 10); return; }
    out.push({ recipient: roleMap[fl.recipient] || 'A', type: fl.type, page: fl.page, x: fl.x, y: fl.y, w: fl.w, h: fl.h, required: fl.required, label: fl.label || '' });
  });
  obEnsureArbInitials_(out, pages);   // 1.7.20
  // 1.7.10: ICA ¶1 "a participant to the ____ Multiple Listing Service(s)" had no template field. Broker's MLS (TC OB.BROKER.mls).
  if (!json_(t.fields, []).some(function (fl) { return fl.label === '@broker.mls'; }) && pages[0] && Math.round(pages[0].getWidth()) === 612 && Math.round(pages[0].getHeight()) === 792) {
    var mlsFont = yield doc2.embedFont(L.StandardFonts.HelveticaBoldOblique);
    pages[0].drawText(obWinAnsi_(st['broker.mls'] || 'CRMLS'), { x: 300, y: 619, size: 9, font: mlsFont, color: L.rgb(0.1, 0.2, 0.6) });
  }
  return { name: 'Independent Contractor Agreement (C.A.R. ICA)', note: t.name, doc: doc2, fields: out };
}
/** 1.7.20: ICA ¶16F ("Associate Licensee's Initials ____/____", the box at the bottom right of ICA page 4 of 5) must carry a REQUIRED agent
 *  initials field. The C.A.R. template can carry it as an optional field (shown dashed and faint, not counted), or not at all. An agent initials
 *  field already sitting on that box is made required; otherwise one is added on the first blank. Page 4 of the 12/24 form, 612 x 792 pt:
 *  the label "Initials" ends at x 460 and its baseline is 696 pt from the top; the first blank runs from x 464 to the "/" at x 503. */
function obEnsureArbInitials_(out, pages) {
  var pg = pages && pages[3];
  if (!pg || pages.length !== 5 || Math.round(pg.getWidth()) !== 612 || Math.round(pg.getHeight()) !== 792) return false;
  var found = false;
  out.forEach(function (f) {
    var bottom = (Number(f.y) + Number(f.h)) * 792, left = Number(f.x) * 612;
    if (f.page === 4 && f.type === 'initials' && f.recipient === 'A' && left >= 380 && bottom >= 660 && bottom <= 705) { f.required = true; found = true; }
  });
  if (!found) out.push({ recipient: 'A', type: 'initials', page: 4, x: 464 / 612, y: (696 - 18) / 792, w: 36 / 612, h: 18 / 792, required: true, label: '' });
  return true;
}
function obIcaPart_() { return obSync_(obIcaPart_$g.apply(this, arguments)); }   // 1.7.10: runs pdf-lib synchronously (see obSync_)
function* obExhibitPart_$g(L, prep, q) {
  var bytes = prep.exBytes ? prep.exBytes : toU8_(DriveApp.getFileById(prep.exFileId).getBlob().getBytes());
  var src = yield L.PDFDocument.load(bytes, { ignoreEncryption: true }), pages = src.getPageCount(), fields = [], warn = [];
  var hits = (q.hits || []).filter(function (h) { return h.page <= pages; });
  function sigAbove(hit, who) {
    // 1.7.18: the printed signature line (top of its ink) is 25.6 pt above the label baseline; both fields end 1 pt above it,
    // so neither crosses the line nor touches the name/date box below (its top border is 8.8 pt under the line).
    var bottom = hit.y - 26.6 / hit.H;
    fields.push({ recipient: who, type: 'signature', page: hit.page, x: 0.14, y: Math.max(0, bottom - 30 / hit.H), w: 0.38, h: 30 / hit.H });
    fields.push({ recipient: who, type: 'date', page: hit.page, x: 0.6, y: Math.max(0, bottom - 18 / hit.H), w: 0.25, h: 18 / hit.H });
  }
  var ag = hits.filter(function (x) { return x.needle === 'Agent Name'; }).pop(), br = hits.filter(function (x) { return x.needle === 'Enrique Esparza'; }).pop();
  if (ag) sigAbove(ag, 'A'); else { warn.push('Exhibit B: “Agent Name” line not found; agent signature placed at the end.'); fields.push({ recipient: 'A', type: 'signature', page: pages, x: 0.14, y: 0.8, w: 0.38, h: 0.04 }); }
  if (br) sigAbove(br, 'B'); else { warn.push('Exhibit B: broker signature line not found; placed at the end.'); fields.push({ recipient: 'B', type: 'signature', page: pages, x: 0.14, y: 0.88, w: 0.38, h: 0.04 }); }
  hits.filter(function (x) { return x.needle === 'Initials'; }).forEach(function (x) { fields.push({ recipient: 'A', type: 'initials', page: x.page, x: Math.min(0.9, x.x + 48 / x.W), y: Math.max(0, x.y - 16 / x.H), w: 0.09, h: 20 / x.H, required: true }); });
  return { name: 'Exhibit B', doc: src, fields: fields, warn: warn };
}
function obExhibitPart_() { return obSync_(obExhibitPart_$g.apply(this, arguments)); }   // 1.7.10: runs pdf-lib synchronously (see obSync_)
function* obStaffDisclosurePart_$g(L, prep, q) {
  var bytes = toU8_(DriveApp.getFileById(prep.exFileId).getBlob().getBytes());
  var src = yield L.PDFDocument.load(bytes, { ignoreEncryption: true }), pages = src.getPageCount(), fields = [], warn = [];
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
function obStaffDisclosurePart_() { return obSync_(obStaffDisclosurePart_$g.apply(this, arguments)); }   // 1.7.10: runs pdf-lib synchronously (see obSync_)
function* obAckPart_$g(L, data) {
  var st = data.stamp, doc = yield L.PDFDocument.create(), pg = doc.addPage([612, 792]), sf = yield doc.embedFont(L.StandardFonts.Helvetica), bf = yield doc.embedFont(L.StandardFonts.HelveticaBold);
  var y = 724, gold = L.rgb(0.835, 0.745, 0.53);
  var ttl = obWinAnsi_('Policies & Procedures Manual'), sub = 'Acknowledgment of Receipt', g2 = L.rgb(0.95, 0.76, 0.2);   // 1.7.16: black title bar like Exhibit B
  pg.drawRectangle({ x: 54, y: y - 18, width: 504, height: 38, color: L.rgb(0, 0, 0) });
  pg.drawText(ttl, { x: 306 - bf.widthOfTextAtSize(ttl, 12) / 2, y: y + 4, size: 12, font: bf, color: g2 });
  pg.drawText(sub, { x: 306 - sf.widthOfTextAtSize(sub, 10) / 2, y: y - 11, size: 10, font: sf, color: g2 }); y -= 46;
  function para(s, size) {
    var words = obWinAnsi_(s).split(' '), line = ''; size = size || 10.5;
    words.forEach(function (w) { var t = line ? line + ' ' + w : w; if (sf.widthOfTextAtSize(t, size) > 504) { pg.drawText(line, { x: 54, y: y, size: size, font: sf }); y -= size + 5; line = w; } else line = t; });
    if (line) { pg.drawText(line, { x: 54, y: y, size: size, font: sf }); y -= size + 5; } y -= 6;
  }
  if (data.staff) {
    para('I, ' + st['agent.fullName'] + ', acknowledge that I received the ENESMA Realty Policies & Procedures Manual and agree to follow it, including future updates.');
    y = Math.min(y, 300);
    pg.drawLine({ start: { x: 54, y: y - 40 }, end: { x: 330, y: y - 40 }, thickness: 0.7 }); pg.drawLine({ start: { x: 380, y: y - 40 }, end: { x: 558, y: y - 40 }, thickness: 0.7 });
    pg.drawText('Signature', { x: 54, y: y - 52, size: 9, font: sf }); pg.drawText('Date', { x: 380, y: y - 52, size: 9, font: sf });
    pg.drawText(obWinAnsi_(st['agent.fullName']), { x: 54, y: y - 66, size: 10, font: bf });
    return { name: 'Policies & Procedures acknowledgment', doc: doc, fields: [
      { recipient: 'A', type: 'signature', page: 1, x: 54 / 612, y: (792 - (y - 40) - 30) / 792, w: 270 / 612, h: 30 / 792 },
      { recipient: 'A', type: 'date', page: 1, x: 380 / 612, y: (792 - (y - 40) - 18) / 792, w: 170 / 612, h: 18 / 792 }] };
  }
  para('I, ' + st['agent.fullName'] + ' (DRE# ' + st['agent.dre'] + '), acknowledge that I received the ENESMA Realty Policies & Procedures Manual and agree to follow it, including future updates.');   // 1.7.16: kept simple
  y = Math.min(y, 300);
  pg.drawLine({ start: { x: 54, y: y - 40 }, end: { x: 330, y: y - 40 }, thickness: 0.7 }); pg.drawLine({ start: { x: 380, y: y - 40 }, end: { x: 558, y: y - 40 }, thickness: 0.7 });
  pg.drawText('Associate-Licensee signature', { x: 54, y: y - 52, size: 9, font: sf }); pg.drawText('Date', { x: 380, y: y - 52, size: 9, font: sf });
  pg.drawText(obWinAnsi_(st['agent.fullName']), { x: 54, y: y - 66, size: 10, font: bf });
  return { name: 'Policies & Procedures acknowledgment', doc: doc, fields: [
    { recipient: 'A', type: 'signature', page: 1, x: 54 / 612, y: (792 - (y - 40) - 30) / 792, w: 270 / 612, h: 30 / 792 },
    { recipient: 'A', type: 'date', page: 1, x: 380 / 612, y: (792 - (y - 40) - 18) / 792, w: 170 / 612, h: 18 / 792 }] };
}
function obAckPart_() { return obSync_(obAckPart_$g.apply(this, arguments)); }   // 1.7.10: runs pdf-lib synchronously (see obSync_)
function obW9Bytes_() {
  var id = prop_('OB_W9_FILE_ID');
  if (id) { try { var f = DriveApp.getFileById(id); if (!f.isTrashed()) return f.getBlob().getBytes(); } catch (e) { } }
  var r = UrlFetchApp.fetch(ES.APP_URL + 'assets/onboarding/fw9.pdf', { muteHttpExceptions: true });
  if (r.getResponseCode() !== 200) fail_('Could not load the IRS W-9 (assets/onboarding/fw9.pdf).');
  var bytes = r.getContent();
  props_().setProperty('OB_W9_FILE_ID', saveFile_('System', 'IRS fw9 (Rev. March 2024).pdf', bytes));
  return bytes;
}
function* obW9Part_$g(L, data) {
  var st = data.stamp, full = yield L.PDFDocument.load(toU8_(obW9Bytes_())), doc = yield L.PDFDocument.create(), helv = yield full.embedFont(L.StandardFonts.Helvetica);
  var form = full.getForm();
  function set(name, v) { try { form.getTextField(name).setText(obWinAnsi_(v || '')); } catch (e) { } }
  set('topmostSubform[0].Page1[0].f1_01[0]', st['agent.fullName']);
  set('topmostSubform[0].Page1[0].Address_ReadOrder[0].f1_07[0]', st['agent.address']);
  set('topmostSubform[0].Page1[0].Address_ReadOrder[0].f1_08[0]', st['agent.cityStateZip']);
  // 1.7.16: tax classification from the intake; the signer only types the SSN (individual) or EIN (entity)
  var tc = String(st['w9.taxClass'] || ''), BX = 'topmostSubform[0].Page1[0].Boxes3a-b_ReadOrder[0].';
  var box = { individual: 0, c_corp: 1, s_corp: 2, llc_c: 5, llc_s: 5, llc_p: 5 }[tc];
  if (box !== undefined) { try { form.getCheckBox(BX + 'c1_1[' + box + ']').check(); } catch (e) { } }
  if (/^llc_/.test(tc)) set(BX + 'f1_03[0]', tc.slice(4).toUpperCase());
  if (tc && tc !== 'individual') set('topmostSubform[0].Page1[0].f1_02[0]', st['w9.businessName']);
  try { form.updateFieldAppearances(helv); } catch (e) { }
  form.flatten();
  var copied = yield doc.copyPages(full, [0]); doc.addPage(copied[0]);
  function R(x1, y1, x2, y2) { return { x: x1 / 612, y: (792 - y2) / 792, w: (x2 - x1) / 612, h: (y2 - y1) / 792 }; }
  function F(o, r) { Object.keys(r).forEach(function (k) { o[k] = r[k]; }); return o; }
  // 1.7.17: the EIN is two fields sitting exactly on the printed 2-digit and 7-digit box groups (the form prints the dash);
  // labels in parentheses keep the sign page from drawing placeholder text over the boxes.
  // 1.7.18 comb: fields span the printed box groups edge to edge (417.6 + n * 14.4) so digit i is centered in printed box i.
  function ein(req) { return [F({ recipient: 'A', type: 'text', page: 1, required: req, label: '(EIN first 2 digits)' }, R(417.6, 348, 446.4, 372)),
    F({ recipient: 'A', type: 'text', page: 1, required: req, label: '(EIN last 7 digits)' }, R(460.8, 348, 561.6, 372))]; }
  // 1.7.18: the SSN is three fields sitting exactly on the printed 3-, 2- and 4-digit box groups (fw9.pdf: x 417.6-460.8 / 475.2-504 /
  // 518.4-576, top 396-420); the form prints the dashes; parenthesized labels = no placeholder over the boxes.
  function ssn(req) { return [F({ recipient: 'A', type: 'text', page: 1, required: req, label: '(SSN first 3 digits)' }, R(417.6, 396, 460.8, 420)),
    F({ recipient: 'A', type: 'text', page: 1, required: req, label: '(SSN middle 2 digits)' }, R(475.2, 396, 504, 420)),
    F({ recipient: 'A', type: 'text', page: 1, required: req, label: '(SSN last 4 digits)' }, R(518.4, 396, 576, 420))]; }
  if (tc) return { name: 'IRS Form W-9 (Rev. March 2024)', doc: doc, fields: (tc === 'individual'
    ? ssn(true) : ein(true)).concat([
    F({ recipient: 'A', type: 'signature', page: 1 }, R(112, 192, 370, 214)),
    F({ recipient: 'A', type: 'date', page: 1 }, R(410, 194, 560, 208))]) };
  return { name: 'IRS Form W-9 (Rev. March 2024)', doc: doc, fields: [
    F({ recipient: 'A', type: 'text', page: 1, required: false, label: 'Business name (optional)' }, R(59, 636, 576, 650)),
    F({ recipient: 'A', type: 'checkbox', page: 1, required: false, label: 'Individual/sole proprietor' }, R(72, 603, 82, 613)),
    F({ recipient: 'A', type: 'checkbox', page: 1, required: false, label: 'LLC' }, R(72, 589, 82, 599)),
    F({ recipient: 'A', type: 'text', page: 1, required: false, label: 'LLC tax class (C, S or P)' }, R(418, 589, 446, 600)),
    F({ recipient: 'A', type: 'checkbox', page: 1, required: false, label: 'S corporation' }, R(251, 603, 261, 613)),
    F({ recipient: 'A', type: 'checkbox', page: 1, required: false, label: 'C corporation' }, R(179, 603, 189, 613)),
    ssn(false)[0], ssn(false)[1], ssn(false)[2],
    ein(false)[0], ein(false)[1],
    F({ recipient: 'A', type: 'signature', page: 1 }, R(112, 192, 370, 214)),
    F({ recipient: 'A', type: 'date', page: 1 }, R(410, 194, 560, 208))] };
}
function obW9Part_() { return obSync_(obW9Part_$g.apply(this, arguments)); }   // 1.7.10: runs pdf-lib synchronously (see obSync_)
/** Builds the one packet. Returns { bytes, pages, fields, parts, warn }. */
function* obBuildPacket_$g(prep, q) {
  var L = loadPdfLib_(), data = { stamp: prep.stamp, test: prep.test, staff: !!prep.staff };
  var doc = yield L.PDFDocument.create();
  var parts = [];
  if (prep.staff) { parts.push(yield* obStaffDisclosurePart_$g(L, prep, q)); obTick_('partDisclosure'); }
  else { parts.push(yield* obIcaPart_$g(L, data)); obTick_('partICA'); parts.push(yield* obExhibitPart_$g(L, prep, q)); obTick_('partExhibitB'); }
  parts.push(yield* obAckPart_$g(L, data)); obTick_('partPolicies');
  parts.push(yield* obW9Part_$g(L, data)); obTick_('partW9');
  var fields = [], warn = [], offset = 0;
  for (var i = 0; i < parts.length; i++) {
    // 1.7.9: copy pages from the part's in-memory document (no save + reload per part).
    var src = parts[i].doc || (yield L.PDFDocument.load(parts[i].bytes, { ignoreEncryption: true })), idx = src.getPageIndices(), cp = yield doc.copyPages(src, idx);
    cp.forEach(function (p) { doc.addPage(p); });
    parts[i].fields.forEach(function (x) { var c = {}; Object.keys(x).forEach(function (k) { c[k] = x[k]; }); c.page = x.page + offset; fields.push(c); });
    parts[i].firstPage = offset + 1; parts[i].pages = idx.length; offset += idx.length; (parts[i].warn || []).forEach(function (w) { warn.push(w); });
  }
  if (!fields.some(function (x) { return x.recipient === 'B' && x.type === 'signature'; })) fail_('The packet has no broker signature field.');
  doc.setTitle('ENESMA Realty Onboarding Packet – ' + (prep.agent.name || ''));
  obTick_('mergeParts');
  var outBytes = yield doc.save({ objectsPerTick: Infinity });
  obTick_('savePacket');
  return { bytes: outBytes, pages: offset, fields: fields, parts: parts.map(function (p) { return { name: p.name, firstPage: p.firstPage, pages: p.pages, note: p.note || '' }; }), warn: warn };
}
function obBuildPacket_() { return obSync_(obBuildPacket_$g.apply(this, arguments)); }   // 1.7.10: runs pdf-lib synchronously (see obSync_)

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
  var par = !prep.staff && q.embedded !== true;   // 1.7.14: an emailed agent packet goes to both signers at once
  var msg = (prep.staff ? 'One envelope, three documents: the ' + (prep.role === 'tc' ? 'TC' : 'Staff') + ' Confidentiality, IP & Client Data Disclosure, the Policies & Procedures acknowledgment and an IRS W-9. You sign first; the broker countersigns.' : 'One envelope, four documents: Independent Contractor Agreement, Exhibit B (commission terms), Policies & Procedures acknowledgment and IRS W-9. ' + (par ? 'The agent and the broker can sign in any order.' : 'You sign first; the broker countersigns.')) +
    (replacing ? '\n\nThis UPDATED packet replaces the one we sent earlier (the earlier link no longer works). Please review and sign this version.' : '');
  CTX.user = { id: broker.userId, email: String(broker.email).toLowerCase(), name: broker.name || ES.BRAND, role: 'admin' };
  var origToken = randomToken_, captured = [];
  randomToken_ = function () { var t = origToken(); captured.push(t); return t; };
  var out, packetBody = {
    name: 'ENESMA Realty Onboarding Packet – ' + (agent.name || '') + (prep.test && String(agent.name || '').indexOf('(TEST)') < 0 ? ' (TEST)' : ''),
    subject: (replacing ? 'Updated: ' : '') + (par ? 'ENESMA Realty agreement packet – ' + (agent.name || '') + ' – review & sign' : 'Your ENESMA Realty agreement packet – review & sign'),
    message: msg, orderMode: par ? 'parallel' : 'sequential', pages: pk.pages, pdf: Utilities.base64Encode(fromU8_(pk.bytes)),
    recipients: [{ key: 'A', name: agent.name, email: agent.email, roleLabel: ES.OB_AGENT_ROLE, order: 1 }, { key: 'B', name: broker.name, email: par ? obBrokerTo_(prep) : broker.email, roleLabel: ES.OB_BROKER_ROLE, order: par ? 1 : 2 }],
    fields: pk.fields };
  if (q.embedded === true) packetBody.embedded = true;
  try {
    out = (q.embedded === true ? obCreateEmbedded_ : OB_BASE_CREATE_)({ body: packetBody, user: CTX.user });
  } finally { randomToken_ = origToken; }
  var envId = out.envelope.id;
  props_().setProperty('OB_ENV_' + envId, fid);
  props_().setProperty('OB_FILEENV_' + fid, envId);
  obCommitAgentSign_(fid, envId, captured);
  if (par) { try { obNotePacketTokens_(fid, envId, captured); obPublishBrokerLink_(fid, envId); } catch (eB) { } }   // 1.7.15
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
/* 1.7.13: Finish without the follow-up work in the signer's wait. When the page sends {after:true} and the agent signs an
 * onboarding packet, the broker's invite (email + new token), the TC "agent signed" hook and the Worker republish are
 * queued in OBPOST_<envId> and run by obSignAfter, which the page calls right after Finish returns. The 15-minute safety
 * trigger runs anything still queued. Pages without {after:true} keep the old in-request behavior. */
var OB_DEFER_INVITE_ = null;   // envelope id whose next-signer invite is queued instead of sent inside signSubmit
(function () {
  var baseInvite = sendInvite_;
  sendInvite_ = function (env, r, resend) {
    if (OB_DEFER_INVITE_ && env && String(env.id) === OB_DEFER_INVITE_ && !resend) {
      var q = obJsonProp_('OBPOST_' + env.id) || {};
      q.invite = (q.invite || []).concat([String(r.id)]).filter(function (x, i, a) { return a.indexOf(x) === i; });
      q.at = q.at || Date.now();
      obSetJson_('OBPOST_' + env.id, q);
      return true;
    }
    return baseInvite.apply(this, arguments);
  };
})();
/** Runs the queued follow-up work of one envelope. Caller holds the script lock (WRITE action / safety sweep). */
function obSignAfterRun_(envId) {
  var q = obJsonProp_('OBPOST_' + envId);
  if (!q) return { none: true };
  props_().deleteProperty('OBPOST_' + envId);   // claim it (the script lock serializes callers)
  var done = { invited: 0 };
  try {
    var e = find_('Envelopes', String(envId));
    var captured = [];
    if (e && e.status === 'sent' && (q.invite || []).length) {
      var origToken = randomToken_;
      randomToken_ = function () { var t = origToken(); captured.push(t); return t; };
      try {
        recipientsOf_(e.id).forEach(function (y) {
          if (q.invite.indexOf(String(y.id)) >= 0 && y.status !== 'signed' && Number(y.ord) === Number(e.currentOrder)) { sendInvite_(e, y); done.invited++; }
        });
      } finally { randomToken_ = origToken; }
    }
    // Worker first for the new token, so the broker's link works the moment the email lands.
    try { obSignStorePublishKnown_(envId, (q.tokens || []).concat(captured)); } catch (e3) { audit_('ob_sign_store_failed', envId, { error: String(e3.message || e3).slice(0, 200) }); }
    if (q.fid) obNotifyAgentSigned_(q.fid, envId);
  } catch (err) {
    q.tries = (q.tries || 0) + 1;
    if (q.tries < 5) obSetJson_('OBPOST_' + envId, q);
    audit_('ob_sign_after_failed', envId, { error: String(err && err.message || err).slice(0, 200), tries: q.tries });
    throw err;
  }
  return done;
}
ACTIONS.obSignAfter = function (ctx) {
  var x = signerByToken_(ctx.body.token);   // the signer's own link; it only runs that envelope's queue
  return obSignAfterRun_(x.e.id);
};
/** 1.7.15: parallel onboarding packets whose broker link is missing from the Worker get it stored (no email, same token). */
function obBrokerLinkSweep_() {
  var keys = props_().getKeys();
  keys.filter(function (k) { return /^OBSIGNRAW_/.test(k); }).forEach(function (k) {   // packets sent before 1.7.15
    var envId = k.slice(10), fid = prop_('OB_ENV_' + envId);
    if (fid && prop_('OB_FILEENV_' + fid) === envId && keys.indexOf('OBTOK_' + fid) < 0) { try { obNotePacketTokens_(fid, envId, []); } catch (e) { } }
  });
  props_().getKeys().filter(function (k) { return /^OBTOK_/.test(k); }).forEach(function (k) {
    var fid = k.slice(6), t = obJsonProp_(k) || {};
    if (!t.envelopeId || t.envelopeId !== prop_('OB_FILEENV_' + fid) || !obEnvUsable_(t.envelopeId)) { props_().deleteProperty(k); return; }
    if (t.brokerOk) return;
    try { if (obPublishBrokerLink_(fid, t.envelopeId)) { t = obJsonProp_(k) || t; t.brokerOk = true; obSetJson_(k, t); } } catch (e) { }
  });
}
/** Signing-link tokens in an outbound message. The MIME boundary is never one of these. */
function obSignTokensInMail_(html) {
  var out = [], seen = {}, re = /#\/sign\/([A-Za-z0-9_-]{16,200})/g, m, s = String(html || '');
  while ((m = re.exec(s))) { if (!seen[m[1]]) { seen[m[1]] = 1; out.push(m[1]); } }
  return out;
}
function obSignNoteToken_(tok, envId) {
  var eid = String(envId || '');
  if (!eid) { var pre = obSignPre_(tok); if (pre && pre.e && pre.e.id) eid = String(pre.e.id); }
  if (eid) { try { obSignRememberRaw_(eid, [tok]); } catch (e) { } }
  return eid;
}
/** Store each signing link, retrying a refused or failed put. Returns the 8-character prefixes that are still missing. */
function obSignPublishForMail_(tokens, envId) {
  var failed = [];
  (tokens || []).forEach(function (tok) {
    if (OB_MAIL_PUBLISHED_[tok]) return;
    var eid = obSignNoteToken_(tok, envId), ok = false, i;
    for (i = 0; i < 3 && !ok; i++) {
      if (i) { try { Utilities.sleep(400); } catch (e1) { } }
      try { ok = obSignStorePublishOne_(tok, eid); } catch (e2) { ok = false; }
      if (!ok) { try { ok = obWorkerHas_(tok); } catch (e3) { ok = false; } }
    }
    if (ok) OB_MAIL_PUBLISHED_[tok] = 1; else failed.push(String(tok).slice(0, 8));
  });
  return failed;
}
/** Store every signing link in this message before it is sent. A miss is logged and the message is not sent. */
function obSignGateMail_(html, envelopeId) {
  if (OB_MAIL_GATE_) return { send: true };
  var tokens = obSignTokensInMail_(html);
  if (!tokens.length) return { send: true };
  OB_MAIL_GATE_ = true;
  var failed = [];
  try { failed = obSignPublishForMail_(tokens, envelopeId || ''); }
  catch (e) {
    try { audit_('ob_sign_mail_blocked', envelopeId || '', { error: String(e.message || e).slice(0, 180) }); } catch (e2) { }
    return { send: false };
  } finally { OB_MAIL_GATE_ = false; }
  if (!failed.length) return { send: true };
  try { audit_('ob_sign_mail_blocked', envelopeId || '', { error: 'signing link was not stored', prefix: failed.join(',') }); } catch (e3) { }
  return { send: false };
}
/** Emailed, not signed, and it is this signer's turn. Sequential signers later in the order are skipped. No mail. */
function obSignerTurnNow_(e, r) {
  if (!e || !r || e.deletedAt) return false;
  var es = String(e.status || '');
  if (es === 'void' || es === 'voided' || es === 'completed' || es === 'declined' || es === 'deleted' || es === 'draft') return false;
  var st = String(r.status || '');
  if (st !== 'sent' && st !== 'viewed') return false;
  if (String(e.orderMode || '') !== 'parallel' && Number(r.ord || 0) > Number(e.currentOrder || 1)) return false;
  return true;
}
/** Republish current signers whose raw token was remembered but is missing from the Worker. No email. */
function obSignHealSweep_() {
  var republished = 0, missing = 0, budget = 30;
  props_().getKeys().filter(function (k) { return /^OBSIGNRAW_/.test(k); }).forEach(function (k) {
    if (budget <= 0) return;
    var envId = k.slice(10), e = null;
    try { e = find_('Envelopes', envId); } catch (err) { e = null; }
    if (!e || e.deletedAt) return;
    obSignRaw_(envId).forEach(function (tok) {
      if (budget <= 0) return;
      var pre = obSignPre_(tok);
      if (!pre || !pre.r || !pre.e || String(pre.e.id) !== String(envId)) return;
      if (!obSignerTurnNow_(pre.e, pre.r)) return;
      var has = false;
      try { has = obWorkerHas_(tok); } catch (e2) { has = false; }
      if (has) return;
      missing++;
      budget--;
      var ok = false, i;
      for (i = 0; i < 3 && !ok; i++) {
        if (i) { try { Utilities.sleep(400); } catch (e3) { } }
        try { ok = obSignStorePublishOne_(tok, envId); } catch (e4) { ok = false; }
      }
      if (ok) republished++;
      else { try { audit_('ob_sign_heal_failed', envId, { recipient: pre.r.id, role: pre.r.roleLabel || '', order: pre.r.ord }); } catch (e5) { } }
    });
  });
  if (republished || missing) { try { audit_('ob_sign_heal', '', { republished: republished, missing: missing }); } catch (e6) { } }
  return { republished: republished, missing: missing };
}
function obSignHealRun() {
  CTX = { body: {}, user: null, cache: {} };
  try { ensureSchema_(); } catch (e) { }
  try { obSignProbeLeftovers_(); } catch (e2) { }
  return obSignHealSweep_();
}
/** One remembered token, stored if it is that signer's turn. No email. */
function obSignRepairToken_(tok) {
  if (!obSignTokOk_(tok)) return { ok: false, error: 'invalid' };
  var pre = obSignPre_(tok);
  if (!pre || !pre.r || !pre.e) return { ok: false, error: 'unknown' };
  var eid = String(pre.e.id);
  obSignNoteToken_(tok, eid);
  var ok = false, i;
  for (i = 0; i < 3 && !ok; i++) {
    if (i) { try { Utilities.sleep(400); } catch (e1) { } }
    try { ok = obSignStorePublishOne_(tok, eid); } catch (e2) { ok = false; }
    if (!ok) { try { ok = obWorkerHas_(tok); } catch (e3) { ok = false; } }
  }
  return { ok: !!ok, role: pre.r.roleLabel || '', order: Number(pre.r.ord || 0), current: Number(pre.e.currentOrder || 1) };
}
var OB_PROBE_NAME_ = 'SIGN PROBE sequential';
var OB_PROBE_PDF_ = 'JVBERi0xLjcKJYGBgYEKCjUgMCBvYmoKPDwKL0ZpbHRlciAvRmxhdGVEZWNvZGUKL1R5cGUgL09ialN0bQovTiA0Ci9GaXJzdCAyMAovTGVuZ3RoIDI2OAo+PgpzdHJlYW0KeJzVkslqwzAQhu96ijm2l2i0WJaLMaReLqUQQk8NPYhYBEOJghdo374jK23pofRcxI+W+UbbPwIQJGgNCnILGjIloSwZf3q/eOA7d/IT4w9DP8GBogh7eGG8Dst5BsGqin2ztZvdazixlAQiwp/Ebgz9cvQjlF3bdYg5IhpNMoiyob4mFSRJc4pJS2NSrq+itVwhqi3FuiSTp5wYX9nsmt9ST6yJTJNYbdP869x4Vpv2kH/dp6gYfwx942YPN82dRGmEFEZYrTB7vqXvGL2bw/993Hr/IZx/feEPn6O90eTRxxpYXeZ7P4VlPJLtxFXxv3w/uPvwRlWD1LIi20gLVouNLaiCCPkAmcSPJQplbmRzdHJlYW0KZW5kb2JqCgo2IDAgb2JqCjw8Ci9TaXplIDcKL1Jvb3QgMiAwIFIKL0luZm8gMyAwIFIKL0ZpbHRlciAvRmxhdGVEZWNvZGUKL1R5cGUgL1hSZWYKL0xlbmd0aCAzNAovVyBbIDEgMiAyIF0KL0luZGV4IFsgMCA3IF0KPj4Kc3RyZWFtCnicFcQxDgAgCASwHsbdN/txCB2K7nLZstV24pF8BkOhArYKZW5kc3RyZWFtCmVuZG9iagoKc3RhcnR4cmVmCjM4NgolJUVPRg==';
function obSignProbeWipe_(envId) {
  envId = String(envId || '');
  if (!envId) return;
  try { obSignStoreDropEnvelope_(envId); } catch (e) { }
  var e = null;
  try { e = find_('Envelopes', envId); } catch (e0) { e = null; }
  if (!e) return;
  var ids = [e.pdfFileId, e.certFileId, e.finalFileId];
  try {
    recipientsOf_(envId).forEach(function (r) {
      var s = json_(r.sigFileIds, {});
      Object.keys(s).forEach(function (k) { ids.push(s[k]); });
      try { props_().deleteProperty('OBSIGNT_' + r.id); } catch (e1) { }
    });
  } catch (e2) { }
  ids.filter(Boolean).forEach(function (id) { try { DriveApp.getFileById(id).setTrashed(true); } catch (err) { } });
  try { if (typeof findPacketFolder_ === 'function') { var pf = findPacketFolder_(e); if (pf) pf.setTrashed(true); } } catch (e3) { }
  try { obDeleteRows_(envId); } catch (e4) { }
  ['OBSIGNRAW_', 'OBSIGNE_', 'OB_ENV_', 'OB_ERR_', 'OB_DONE_', 'OB_SIGERR_', 'CDA_TXN_'].forEach(function (p) {
    try { props_().deleteProperty(p + envId); } catch (e5) { }
  });
}
function obSignProbeLeftovers_() {
  var ids = [];
  try { all_('Envelopes').forEach(function (e) { if (e && e.name === OB_PROBE_NAME_) ids.push(e.id); }); } catch (e) { }
  ids.forEach(function (id) { try { obSignProbeWipe_(id); } catch (e2) { } });
}
function obSignQuietMail_(fn) {
  var fetch = UrlFetchApp.fetch, fetchAll = UrlFetchApp.fetchAll, mail = MailApp.sendEmail;
  var gmail = (typeof GmailApp !== 'undefined') ? GmailApp.sendEmail : null;
  var held = OB_MAIL_HOLD_, req = (typeof requireGmail_ === 'function') ? requireGmail_ : null;
  function quiet(url) { return /gmail\.googleapis\.com\/.*messages\/send/.test(String(url || '')); }
  function fake() { return { getResponseCode: function () { return 200; }, getContentText: function () { return '{"id":"probe"}'; }, getHeaders: function () { return {}; }, getAllHeaders: function () { return {}; } }; }
  OB_MAIL_HOLD_ = true;
  UrlFetchApp.fetch = function (url) { if (quiet(url)) return fake(); return fetch.apply(UrlFetchApp, arguments); };
  if (fetchAll) UrlFetchApp.fetchAll = function (reqs) {
    return (reqs || []).map(function (r) { return quiet(r && r.url) ? fake() : fetchAll.call(UrlFetchApp, [r])[0]; });
  };
  MailApp.sendEmail = function () { return; };
  if (gmail) GmailApp.sendEmail = function () { return; };
  if (req) requireGmail_ = function () { return { id: CTX.user.id, email: CTX.user.email, name: CTX.user.name }; };
  try { return fn(); }
  finally {
    OB_MAIL_HOLD_ = held;
    UrlFetchApp.fetch = fetch;
    if (fetchAll) UrlFetchApp.fetchAll = fetchAll;
    MailApp.sendEmail = mail;
    if (gmail) GmailApp.sendEmail = gmail;
    if (req) requireGmail_ = req;
  }
}
/** Agent then Broker, mail suppressed. Returns whether the broker link was stored after the agent signed. Caller deletes the envelope. */
function obSignSeqProbeRun_() {
  var owner = null;
  all_('Envelopes').forEach(function (e) { if (!owner && e.ownerId && e.ownerEmail) owner = e; });
  if (!owner) return { brokerOpen: false, error: 'no owner' };
  CTX.user = { id: owner.ownerId, email: String(owner.ownerEmail).toLowerCase(), name: owner.ownerName || 'ENESMA', role: 'admin' };
  var png = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
  var out = ACTIONS.createEnvelope({
    body: {
      name: OB_PROBE_NAME_, subject: 'Please sign: SIGN PROBE', message: 'Sequential probe. Do not sign.', orderMode: 'sequential', pages: 1,
      pdf: OB_PROBE_PDF_,
      recipients: [
        { key: 'agent', name: 'Probe Agent', email: 'sign-probe-agent@example.invalid', roleLabel: 'Agent', order: 1 },
        { key: 'owner', name: 'Probe Broker', email: 'sign-probe-broker@example.invalid', roleLabel: 'Broker', order: 2 }
      ],
      fields: [
        { type: 'signature', recipient: 'agent', page: 1, x: 0.2, y: 0.7, w: 0.3, h: 0.05, required: true, label: 'Agent signature' },
        { type: 'date', recipient: 'agent', page: 1, x: 0.55, y: 0.71, w: 0.2, h: 0.03, required: true, label: 'Date' },
        { type: 'signature', recipient: 'owner', page: 1, x: 0.2, y: 0.82, w: 0.3, h: 0.05, required: true, label: 'Broker signature' },
        { type: 'date', recipient: 'owner', page: 1, x: 0.55, y: 0.83, w: 0.2, h: 0.03, required: true, label: 'Date' }
      ]
    },
    user: CTX.user
  });
  var envId = out && out.envelope && out.envelope.id;
  if (!envId) return { brokerOpen: false, error: 'no envelope' };
  var agentTok = obPickAgentToken_(obSignRaw_(envId), envId);
  if (!agentTok) return { envId: envId, brokerOpen: false, error: 'no agent token' };
  var e = find_('Envelopes', envId), vals = {}, applied = {}, agentId = '';
  recipientsOf_(envId).forEach(function (r) { if (!agentId && r.roleLabel === 'Agent') agentId = r.id; });
  json_(e.fields, []).forEach(function (f) {
    if (f.recipient !== agentId) return;
    if (f.type === 'signature') { vals[f.id] = '1'; applied[f.id] = new Date().toISOString(); }
    else if (f.type === 'date') vals[f.id] = '12/16/2026';
  });
  ACTIONS.signSubmit({ body: { token: agentTok, values: vals, applied: applied, signature: png, consent: true, ip: '', userAgent: 'sign-probe' } });
  var broker = null;
  recipientsOf_(envId).forEach(function (r) { if (r.roleLabel === 'Broker') broker = r; });
  var tok = '', live = find_('Envelopes', envId);
  obSignRaw_(envId).forEach(function (t) {
    var pre = obSignPre_(t);
    if (pre && pre.r && broker && pre.r.id === broker.id) tok = t;
  });
  var open = !!(tok && obWorkerHas_(tok));
  return { envId: envId, brokerOpen: open, error: open ? '' : ('broker ' + (broker ? broker.status : 'missing') + ' order ' + (live ? live.currentOrder : '')) };
}
function obSignSeqProbe_() {
  var envId = '', brokerOpen = false, error = '';
  try {
    obSignProbeLeftovers_();
    var r = obSignQuietMail_(obSignSeqProbeRun_);
    envId = r && r.envId || '';
    brokerOpen = !!(r && r.brokerOpen);
    error = r && r.error || '';
  } catch (e) {
    error = String(e && e.message || e).slice(0, 180);
  }
  var cleaned = !envId;
  if (envId) { try { obSignProbeWipe_(envId); cleaned = true; } catch (e2) { cleaned = false; error = (error ? error + '; ' : '') + String(e2.message || e2).slice(0, 80); } }
  try { obSignProbeLeftovers_(); } catch (e3) { }
  return { ok: !!(brokerOpen && cleaned), brokerOpen: brokerOpen, cleaned: cleaned, error: error };
}
/** First request after deploy republishes current signers (no email). A signProbe request runs one sequential envelope and deletes it. */
function obSignBoot_(ctx) {
  var body = (ctx && ctx.body) || {}, out = {}, did = false;
  if (obSignTokOk_(body.repairToken)) {
    did = true;
    try { out.repair = obSignRepairToken_(body.repairToken); }
    catch (e) { out.repair = { ok: false, error: String(e.message || e).slice(0, 160) }; }
  }
  var st = {};
  try { st = obJsonProp_('OB_SIGN_BOOT_1731') || {}; } catch (e0) { st = {}; }
  var wantProbe = body.signProbe === 1 && prop_('OB_SIGN_PROBE_1731') !== '1';
  if (st.done && !wantProbe) return did ? out : null;
  var lock = null;
  try { lock = LockService.getScriptLock(); if (!lock.tryLock(15000)) return did ? out : null; } catch (e1) { lock = null; }
  try {
    st = obJsonProp_('OB_SIGN_BOOT_1731') || {};
    if (!st.done) {
      did = true;
      try { obSignProbeLeftovers_(); } catch (eL) { }
      try { out.heal = obSignHealSweep_(); } catch (e2) { out.heal = { error: String(e2.message || e2).slice(0, 160) }; }
      try { obSetJson_('OB_SIGN_BOOT_1731', { done: true, at: Date.now(), healRepublished: out.heal && out.heal.republished }); } catch (e4) { }
    }
    var probeN = 0;
    try { probeN = Number(prop_('OB_SIGN_PROBE_N', '0')) || 0; } catch (eN) { probeN = 0; }
    if (body.signProbe === 1 && prop_('OB_SIGN_PROBE_1731') !== '1' && probeN < 3) {
      did = true;
      try { props_().setProperty('OB_SIGN_PROBE_N', String(probeN + 1)); } catch (eP) { }
      try { out.probe = obSignSeqProbe_(); } catch (e3) { out.probe = { ok: false, error: String(e3.message || e3).slice(0, 180) }; }
      if (out.probe && out.probe.ok) { try { props_().setProperty('OB_SIGN_PROBE_1731', '1'); } catch (eQ) { } }
    }
  } finally { if (lock) { try { lock.releaseLock(); } catch (e5) { } } }
  return did ? out : null;
}
function obSignAfterSweep_() {
  props_().getKeys().filter(function (k) { return /^OBDROP_/.test(k); }).forEach(function (k) {
    var id = k.slice(7);
    try { var f2 = prop_('OB_ENV_' + id); if (!(f2 && prop_('OB_FILEENV_' + f2) === id)) obDropUnlinked_(id, 'Unused pre-created packet'); } catch (e) { }
    try { props_().deleteProperty(k); } catch (e2) { }
  });
  props_().getKeys().filter(function (k) { return /^OBPOST_/.test(k); }).forEach(function (k) {
    var q = obJsonProp_(k);
    if (q && Date.now() - Number(q.at || 0) < 20000) return;   // the page is probably running it right now
    try { obSignAfterRun_(k.slice(7)); } catch (e) { console.warn('obSignAfter sweep: ' + e); }
  });
}
(function () {   // the 15-minute safety trigger also runs follow-up work the page never triggered
  var base = finalizeSafety;
  finalizeSafety = async function () {   // 1.7.23: also OBSENDF_ markers
    var n = await base();
    var lock = LockService.getScriptLock();
    try { if (props_().getKeys().some(function (k) { return /^OBSENDF?_/.test(k); })) await obSendRun(); } catch (eS) { console.warn('obSendRun (safety): ' + eS); }
    try { obBrokerLinkSweep_(); } catch (eB) { console.warn('obBrokerLinkSweep_: ' + eB); }
    try { obSignProbeLeftovers_(); obSignHealSweep_(); } catch (eH) { console.warn('obSignHealSweep_: ' + eH); }
    if (props_().getKeys().some(function (k) { return /^OB(POST|DROP)_/.test(k); }) && lock.tryLock(20000)) { try { CTX = { body: {}, user: null, cache: {} }; obSignAfterSweep_(); } catch (e) { console.warn('obSignAfter (safety): ' + e); } finally { try { lock.releaseLock(); } catch (e2) { } } }
    return n;
  };
})();
(function () {
  var base = ACTIONS.signSubmit;
  ACTIONS.signSubmit = function (ctx) {
    var pre = null; try { pre = signerByToken_(ctx.body.token); } catch (e) { pre = null; }
    obRequireTappedMarks_(ctx, pre);   // 1.7.20
    // 1.7.13: defer only for an onboarding packet's agent, and only when the page will call obSignAfter.
    var deferFid = (ctx.body.after === true && pre && pre.e && pre.r && pre.r.roleLabel === ES.OB_AGENT_ROLE) ? (prop_('OB_ENV_' + pre.e.id) || '') : '';
    var origToken = randomToken_, captured = [];
    randomToken_ = function () { var t = origToken(); captured.push(t); return t; };
    var out;
    if (deferFid) OB_DEFER_INVITE_ = String(pre.e.id);
    try { out = base(ctx); }
    finally { randomToken_ = origToken; OB_DEFER_INVITE_ = null; }
    obAuditApplied_(ctx, pre);   // 1.7.20
    if (deferFid) {
      var q = obJsonProp_('OBPOST_' + pre.e.id) || {};
      q.fid = deferFid; q.tokens = [String(ctx.body.token)].concat(captured); q.at = q.at || Date.now();
      obSetJson_('OBPOST_' + pre.e.id, q);
      if (out && typeof out === 'object') out.after = true;
      return out;
    }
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

/* ---------- 1.7.20: signatures and initials are applied only where the signer tapped ----------
 * Code.gs signSubmit burns EVERY required signature / initials field of the signer once a mark is adopted. For an onboarding packet the page now
 * sends values[fieldId] only for fields the signer tapped (and applied[fieldId] = the client time of that tap), so the server refuses a submit
 * that leaves a required signature / initials field untapped. The apply times go to the audit log as one line per signer. */
function obRequireTappedMarks_(ctx, pre) {
  if (!pre || !pre.e || !pre.r || !obIsPacketEnv_(pre.e.id)) return;
  var vals = (ctx.body && ctx.body.values) || {}, ap = (ctx.body && ctx.body.applied) || {};
  var open = json_(pre.e.fields, []).filter(function (f) {
    return f.recipient === pre.r.id && (f.type === 'signature' || f.type === 'initials') && fieldRequired_(f) && (!vals[f.id] || !ap[f.id]);   // 1.7.22: tap time required too
  });
  if (open.length) fail_('Please tap every signature and initials field.', 'BAD_REQUEST');
}
function obAuditApplied_(ctx, pre) {
  try {
    if (!pre || !pre.e || !pre.r || !obIsPacketEnv_(pre.e.id)) return;
    var ap = (ctx.body && ctx.body.applied) || {}, ids = {};
    json_(pre.e.fields, []).forEach(function (f) { if (f.recipient === pre.r.id && (f.type === 'signature' || f.type === 'initials')) ids[f.id] = f.type === 'signature' ? 'S' : 'I'; });
    var list = Object.keys(ap).filter(function (k) { return ids[k]; }).slice(0, 80).map(function (k) { return ids[k] + ':' + k + '@' + String(ap[k]).replace(/[^0-9TZ:.\-]/g, '').slice(0, 24); });
    audit_('fields_applied', pre.e.id, { recipient: pre.r.id, role: pre.r.roleLabel || '', count: list.length, fields: list });
  } catch (e) { }
}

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
  if (f && f.accountRoles && f.accountRoles.length) return f.accountRoles.slice();
  var roles = f && f.roles && f.roles.length ? f.roles.slice() : [];
  if (!roles.length && f && f.role) roles = [String(f.role)];
  return roles;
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
    var fid = ids[e.id] || '', f = files && files[fid] ? files[fid] : null;
    var key = (f && f.userId) ? ('user:' + f.userId) : ((f && f.email) ? ('em:' + String(f.email).toLowerCase()) : (fid || e.id));
    var recs = recipientsOf_(e.id), who = recs.filter(function (r) { return r.roleLabel === ES.OB_AGENT_ROLE; })[0] || recs[0] || {};
    var signed = obPacketSigned_(e);
    if (!groups[key]) {
      var rt = obRetention_(f, e, today);
      var fileRoles = obRecordRoles_(f);
      groups[key] = { fileId: fid, userId: f ? (f.userId || '') : '', role: fileRoles[0] || '', roles: fileRoles, roleLabel: obJoinRoles_(fileRoles), name: f ? f.name : (who.name || 'Unknown agent'), email: f ? f.email : (who.email || ''), dre: f ? (f.dre || '') : '', isTest: !!(f && f.isTest),
        agentStatus: rt.agentStatus, leftAt: rt.leftAt, keepUntil: rt.keepUntil, locked: rt.locked, eligible: rt.eligible, envelopes: [] };
      order.push(key);
    } else {
      var rt2 = obRetention_(f, e, today), better = { Active: 0, Onboarding: 1, Offboarding: 2, Left: 3, Canceled: 4, Unknown: 5 };
      var curRank = better[groups[key].agentStatus] == null ? 5 : better[groups[key].agentStatus];
      var nxtRank = better[rt2.agentStatus] == null ? 5 : better[rt2.agentStatus];
      if (nxtRank < curRank) {
        groups[key].agentStatus = rt2.agentStatus; groups[key].leftAt = rt2.leftAt; groups[key].keepUntil = rt2.keepUntil;
        groups[key].locked = rt2.locked; groups[key].eligible = rt2.eligible; if (fid) groups[key].fileId = fid;
      }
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
    var f = files[k]; if (!f.staff) return;
    var key = f.userId ? ('user:' + f.userId) : ((f.email) ? ('em:' + String(f.email).toLowerCase()) : k);
    if (groups[key] || groups[k]) return;
    var rt = obRetention_(f, null, today);
    var staffRoles = obRecordRoles_(f);
    groups[key] = { fileId: k, userId: f.userId || '', role: f.role, roles: staffRoles, roleLabel: obJoinRoles_(staffRoles), name: f.name, email: f.email, dre: f.dre || '', isTest: !!f.isTest, agentStatus: rt.agentStatus, leftAt: rt.leftAt, keepUntil: rt.keepUntil, locked: rt.locked, eligible: rt.eligible, envelopes: [] };
    order.push(key);
  });
  var directory = (CTX && CTX.obDirectory) || [], usedAdmin = {};
  order.forEach(function (id) {
    var g = groups[id];
    if (!g || (g.roles || []).indexOf('admin') < 0) return;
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

/* ---------- 1.7.18: W-9 SSN / EIN comb in the signed (flattened) PDF ----------
 * Code.gs finalizeEnvelope_ burns text fields left-aligned (x = box.x + 1). For the five W-9 TIN fields (recognized by the
 * box geometry Code.gs computes: box.x + 1 and the baseline box.y + (box.h - size) / 2 + size * 0.2) each digit is drawn
 * centered in its own printed box (14.4 pt wide on fw9). Every other drawText call is passed through unchanged. */
var OB_W9_COMB = [
  { x: 417.6, top: 372, bot: 396, n: 3 },   // SSN first 3 (top/bot measured from the top of the page)
  { x: 475.2, top: 372, bot: 396, n: 2 },   // SSN middle 2
  { x: 518.4, top: 372, bot: 396, n: 4 },   // SSN last 4
  { x: 417.6, top: 420, bot: 444, n: 2 },   // EIN first 2
  { x: 460.8, top: 420, bot: 444, n: 7 }    // EIN last 7
];
function obW9CombFor_(page, text, o) {
  if (typeof text !== 'string' || !o || typeof o.x !== 'number' || typeof o.y !== 'number') return null;
  var digits = text.replace(/[\s-]/g, '');
  if (!/^\d+$/.test(digits)) return null;
  var ph = page.getHeight(), size = typeof o.size === 'number' ? o.size : 11, i, g;
  for (i = 0; i < OB_W9_COMB.length; i++) {
    g = OB_W9_COMB[i];
    if (Math.abs(o.x - (g.x + 1)) > 0.6) continue;
    var baseTop = ph - o.y, exp = g.bot - (g.bot - g.top - size) / 2 - size * 0.2, yLo = exp - 0.8, yHi = exp + 0.8;   // Code.gs baseline = box bottom + (box.h - size) / 2 + size * 0.2
    if (baseTop >= yLo && baseTop <= yHi) return { g: g, digits: digits.slice(0, g.n), size: size };
  }
  return null;
}
(function () {
  if (typeof loadPdfLib_ !== 'function') return;
  var baseLoad = loadPdfLib_;
  loadPdfLib_ = function () {
    var L = baseLoad.apply(this, arguments);
    try {
      var P = L && L.PDFPage && L.PDFPage.prototype;
      if (P && typeof P.drawText === 'function' && !P.__obW9Comb) {
        var baseDraw = P.drawText;
        P.drawText = function (text, o) {
          var c = null;
          try { c = obW9CombFor_(this, text, o); } catch (e) { c = null; }
          if (!c) return baseDraw.apply(this, arguments);
          var font = o.font || this.getFont()[0], k;
          for (k = 0; k < c.digits.length; k++) {
            var ch = c.digits.charAt(k), w = font.widthOfTextAtSize(ch, c.size), oo = {}, key;
            for (key in o) if (Object.prototype.hasOwnProperty.call(o, key)) oo[key] = o[key];
            oo.x = c.g.x + k * 14.4 + (14.4 - w) / 2;
            baseDraw.call(this, ch, oo);
          }
        };
        P.__obW9Comb = true;
      }
    } catch (e2) { }
    return L;
  };
})();

/* ---------- 1.7.19: simplified Electronic Record and Signature Disclosure (ERSD-1.1) ----------
 * Code.gs defines disclosureText_() (ERSD-1.0) and disclosureHash_() = SHA-256 of disclosureText_(). This file is last, so this
 * assignment below replaces the Code.gs function everywhere (top-level statements run in file order, and this file is last): signLoad (Worker payload the sign page shows), signConsent /
 * signSubmit (the version + hash stored on the recipient row), and the Certificate of Completion (version + hash).
 * The sign page (esign/app.js, ERSD_TEXT) shows this exact string, so stored envelopes show it without a rebuild.
 * Keep this string byte-identical to ERSD_TEXT in esign/app.js. */
ES.DISCLOSURE_VERSION = 'ERSD-1.1';
disclosureText_ = function () {
  return 'You consent to use electronic records and signatures for this envelope. Your electronic signature is the legal equivalent of your handwritten signature under the federal ESIGN Act and the California Uniform Electronic Transactions Act (UETA). You will receive copies of the documents you sign, and ENESMA Realty keeps the records. If you do not consent, use Decline to Sign below.';
}

/* ---------- 1.7.19: onboarding "review & sign" invitation email (agent and broker), sent as ENESMA Realty ----------
 * Code.gs sendInvite_ builds the invite: heading "<envelope owner name> sent you documents to sign", body "Please review and sign
 * <envelope name>." plus the quoted envelope message, and a footer ending "Do not share your signing link.". sendMail_ sends it
 * with the From display name = envelope owner name. Code.gs is not edited: for onboarding packets only (OB_ENV_<envelopeId>),
 *  - the heading becomes "ENESMA Realty sent you documents to sign", and the From display name becomes "ENESMA Realty";
 *  - the agent copy says "Please review and sign <b>ENESMA Realty Onboarding Packet</b>.";
 *  - the broker copy says "Please review and sign the <b>ENESMA Realty Onboarding Packet</b> for <agent name>.";
 *  - the quoted "One envelope, four documents: …" paragraph becomes a plain bulleted list of the five documents;
 *  - the footer becomes "ENESMA Realty · DRE# 02452262 · Sent with ENESMA E-Sign." (one don't-share line stays, in the note).
 * The token, status, link, note, subject and audit are unchanged: the core sendInvite_ still runs. */
var OB_INVITE_CTX_ = null;   // { env, r } while an onboarding-packet invite is being built
var OB_MAIL_ENV_ = false;    // 1.7.20: true while sendMail_ sends for an onboarding packet (invite, completion, void, decline)
var OB_MAIL_GATE_ = false;   // 1.7.31: true while a signing link is being stored, so the gate does not re-enter
var OB_MAIL_HOLD_ = false;   // 1.7.31: probe only. The link is still stored; the message is not sent
var OB_MAIL_PUBLISHED_ = {}; // tokens stored earlier in this execution (sendMail_ then gmailSend_)
function obIsPacketEnv_(envId) { try { return !!envId && !!prop_('OB_ENV_' + envId); } catch (e) { return false; } }
var OB_PKT_NAME_RE_ = /^ENESMA Realty Onboarding Packet(\s|$)/;
function obIsPacketName_(env) { return !!env && OB_PKT_NAME_RE_.test(String(env.name || '').trim()); }
function obIsPacket_(env) { return !!env && (obIsPacketEnv_(env.id) || obIsPacketName_(env)); }   // 1.7.21
var OB_PACKET_DOCS_ = ['Independent Contractor Agreement', 'Exhibit B', 'Referral Addendum', 'Policies and Procedures Acknowledgment', 'IRS W-9'];
var OB_MAIL_FOOTER_NEW_ = 'ENESMA Realty · DRE# 02452262 · Sent with ENESMA E-Sign.';
function obPacketAgentName_(env) {
  var n = '';
  try {
    recipientsOf_(env.id).forEach(function (x) { if (!n && x.roleLabel === ES.OB_AGENT_ROLE) n = String(x.name || ''); });
  } catch (e) { n = ''; }
  if (!n) { var m = /^ENESMA Realty Onboarding Packet\s*[\u2013\u2014-]\s*(.+)$/.exec(String(env.name || '').trim()); n = m ? m[1] : ''; }
  return n.replace(/\s*\(TEST\)\s*$/, '').trim();
}
function obPacketUpdatedNote_(message) {
  var i = String(message || '').indexOf('This UPDATED packet replaces');
  return i >= 0 ? String(message).slice(i).trim() : '';
}
(function () {
  var baseInvite = sendInvite_;
  sendInvite_ = function (env, r, resend) {
    var prev = OB_INVITE_CTX_;
    OB_INVITE_CTX_ = obIsPacket_(env) ? { env: env, r: r } : null;
    try { return baseInvite.apply(this, arguments); } finally { OB_INVITE_CTX_ = prev; }
  };
  var baseHtml = emailHtml_;
  emailHtml_ = function (o) {
    var c = OB_INVITE_CTX_;
    if (c && o && / sent you documents to sign$/.test(String(o.title || ''))) {
      var env = c.env, r = c.r || {};
      var broker = String(r.roleLabel || '') === ES.OB_BROKER_ROLE;
      var agentName = broker ? obPacketAgentName_(env) : '';
      var line = broker && agentName
        ? 'Please review and sign the <b>ENESMA Realty Onboarding Packet</b> for ' + esc_(agentName) + '.'
        : 'Please review and sign <b>ENESMA Realty Onboarding Packet</b>.';
      var staff = /^One envelope, three documents:/.test(String(env.message || ''));
      var list = staff ? '' : '<ul style="margin:12px 0 0;padding-left:22px;color:#444">' + OB_PACKET_DOCS_.map(function (d) { return '<li style="margin:0 0 4px">' + esc_(d) + '</li>'; }).join('') + '</ul>';
      if (staff) list = '<br><br><span style="color:#444">' + esc_(String(env.message || '').split('\n\nThis UPDATED packet replaces')[0]) + '</span>';
      var upd = obPacketUpdatedNote_(env.message);
      o = { title: 'ENESMA Realty sent you documents to sign',
        intro: (broker ? 'Hello,<br><br>' : 'Hello ' + esc_(r.name) + ',<br><br>') + line + list + (upd ? '<br><br>' + esc_(upd) : ''),
        button: o.button, note: o.note };
    }
    if (OB_MAIL_ENV_ && o && o.title === 'Completed: everyone has signed') o = { title: 'Completed', intro: o.intro, button: o.button, note: o.note };   // 1.7.20: onboarding completion email heading
    if (o && o.title === 'This envelope was voided' && /voided <b>ENESMA Realty Onboarding Packet/.test(String(o.intro || '')) && /^[^<]* voided <b>/.test(String(o.intro || ''))) {   // 1.7.22: body is built before sendMail_ sets the flag, so match the packet name
      o = { title: o.title, intro: String(o.intro).replace(/^[^<]*? voided <b>/, 'ENESMA Realty voided <b>'), button: o.button, note: o.note };   // 1.7.22: void email never names the owner personally
    }
    var html = baseHtml(o);
    if (c) html = html.replace(/(font-size:11px;line-height:1.5">)ENESMA Realty · DRE# \d+ · Sent with ENESMA E-Sign\.( Do not share your signing link\.)?(<\/td>)/, '$1' + OB_MAIL_FOOTER_NEW_ + '$3');
    return html;
  };
  var baseSend = sendMail_;
  sendMail_ = function (to, subject, html, envelopeId) {
    var gate = obSignGateMail_(html, envelopeId);
    if (!gate.send) return false;
    if (OB_MAIL_HOLD_) return true;
    var prev = OB_MAIL_ENV_;
    var env0 = null; try { env0 = envelopeId ? find_('Envelopes', envelopeId) : null; } catch (e0) { env0 = null; }
    OB_MAIL_ENV_ = obIsPacketEnv_(envelopeId) || obIsPacketName_(env0);
    try { return baseSend.apply(this, arguments); } finally { OB_MAIL_ENV_ = prev; }
  };
  var baseCompletion = sendCompletion_;
  sendCompletion_ = function (e) {
    var prev = OB_MAIL_ENV_;
    OB_MAIL_ENV_ = obIsPacket_(e);
    try { return baseCompletion.apply(this, arguments); } finally { OB_MAIL_ENV_ = prev; }
  };
  var baseGmail = gmailSend_;
  gmailSend_ = function (userId, fromName, fromEmail, to, subject, html, attachments, replyTo) {
    var gate = obSignGateMail_(html, '');
    if (!gate.send) return false;
    if (OB_MAIL_HOLD_) return true;
    if (OB_INVITE_CTX_ || OB_MAIL_ENV_) fromName = 'ENESMA Realty';
    return baseGmail.call(this, userId, fromName, fromEmail, to, subject, html, attachments, replyTo);
  };
})();

/* 1.7.22 · Certificate of Completion of an onboarding packet: the "Sender" row is "ENESMA Realty" (no personal name, no address).
 * Core drawCertificate_ prints e.ownerName + ' <' + e.ownerEmail + '>'. The envelope is not modified: only while that row is drawn,
 * the certificate page's drawText is wrapped and the exact text "<ownerName> <ownerEmail>" is replaced by "ENESMA Realty".
 * Other envelopes are unchanged. */
(function () {
  var base = drawCertificate_;
  drawCertificate_ = function (L, doc, e, recs, font, bold, contentHash, completedAt, finalHash, sealMeta) {
    var pkt = false;
    try { pkt = obIsPacket_(e); } catch (err) { pkt = false; }
    if (!pkt) return base.apply(this, arguments);
    var bad = String(e.ownerName || '') + ' <' + String(e.ownerEmail || '') + '>';
    var origAdd = doc.addPage, pages = [];
    doc.addPage = function () {
      var pg = origAdd.apply(doc, arguments);
      try {
        var origText = pg.drawText;
        pg.drawText = function (text, opt) {
          if (text === bad) text = 'ENESMA Realty';
          return origText.call(pg, text, opt);
        };
        pages.push({ pg: pg, orig: origText });
      } catch (err) { }
      return pg;
    };
    var restore = function () {
      doc.addPage = origAdd;
      pages.forEach(function (x) { try { x.pg.drawText = x.orig; } catch (err) { } });
    };
    var out;
    try { out = base.apply(this, arguments); } catch (err) { restore(); throw err; }
    if (out && typeof out.then === 'function') return out.then(function (v) { restore(); return v; }, function (err) { restore(); throw err; });
    restore();
    return out;
  };
})();

/* ================= 1.7.23 · the packet goes out even if the agent closes the tab =================
 * Before: Submit saved the intake (TC) and the PAGE then called obIntakeSend; closing the tab right after "Thank you!"
 * meant no packet. Now a successful Submit queues the send on the server in the same request:
 *  - invite link (obIntakeSave, submit:true, status 'intake'): OBSEND_<fid> { token, at, defer: +15 s } + one-off
 *    triggers obSendRun (1 s) and obSendSweep (2 min). The page's obIntakeSend still runs it inline at once; the
 *    trigger skips a job until `defer` passes or while the page's run holds it (q.run), so the two never build twice.
 *  - signed-in agent / admin record link (ob → obSaveIntake, submit:true): OBSENDF_<fid> { by, at }. The sweep turns it
 *    into an OBSEND_ job (token from the TC hook, as obPacketSend does) only if, 45 s later, the page has not queued
 *    or sent the packet itself.
 * Duplicates are still impossible: obSendPacket_ returns "already" for a sent packet of the same intake (OBS_ under the
 * script lock) and OBMAILED_ blocks a second set of invites. A packet the agent signed is LOCKED (never replaced).
 * Only status 'intake' (submitted, not yet sent) is queued; drafts, staff packets, sent or signed files are not. */
var OB_SEND_DEFER_MS_ = 15000, OB_MARKER_WAIT_MS_ = 45000;
function obScheduleSweep_() {
  try {
    if (!ScriptApp.getProjectTriggers().some(function (t) { return t.getHandlerFunction() === 'obSendSweep'; })) ScriptApp.newTrigger('obSendSweep').timeBased().after(120 * 1000).create();
  } catch (e) { console.warn('obSendSweep trigger: ' + e); }
}
function obQueueFromSave_(fid, token) {
  if (!fid || !/^OBT?[A-Z0-9]+$/.test(fid) || !token) return;
  var q = obJsonProp_('OBSEND_' + fid) || {};
  q.token = String(token); q.at = Date.now();
  if (!q.run) { q.tries = 0; q.defer = Date.now() + OB_SEND_DEFER_MS_; }
  obSetJson_('OBSEND_' + fid, q);
  obScheduleSend_();
  obScheduleSweep_();
}
function obSendQueueable_(f, body) {
  return !!(f && body && body.submit === true && f.id && f.status === 'intake' && !f.staff && !f.agentSignedAt);
}
/** OBSENDF_ markers (signed-in submit) whose page never queued or sent the packet → OBSEND_ jobs. Returns markers left. */
function obSendMarkersRun_() {
  var left = 0;
  props_().getKeys().filter(function (k) { return /^OBSENDF_/.test(k); }).forEach(function (k) {
    var fid = k.slice(8), m = obJsonProp_(k) || {};
    try {
      var st = obJsonProp_('OBS_' + fid);
      var handled = !!prop_('OBSEND_' + fid) || !!prop_('OBMAILED_' + fid) || (st && st.sent && Number(st.at) >= Number(m.at || 0));
      if (handled || !m.by || Date.now() - Number(m.at || 0) > 6 * 60 * 60 * 1000) { props_().deleteProperty(k); return; }
      if (Date.now() - Number(m.at || 0) < OB_MARKER_WAIT_MS_) { left++; return; }
      props_().deleteProperty(k);
      var t = obHookCall_('obIntakeTokenHook', 'OBTOK', fid, '', m.by, {});   // TC refuses staff, signed or no-longer-open files
      if (t && t.intakeToken) {
        var q = obJsonProp_('OBSEND_' + fid) || {};
        q.token = String(t.intakeToken); q.at = Date.now(); if (!q.run) q.tries = 0;
        obSetJson_('OBSEND_' + fid, q);
        left++;
      }
    } catch (e) { console.warn('obSendMarkersRun_ ' + fid + ': ' + e); }
  });
  return left;
}
async function obSendSweep() {
  ScriptApp.getProjectTriggers().forEach(function (t) { if (t.getHandlerFunction() === 'obSendSweep') { try { ScriptApp.deleteTrigger(t); } catch (e) { } } });
  var left = await obSendRun();
  if (left) obScheduleSweep_();
  return left;
}
(function () {
  var baseSave = ACTIONS.obIntakeSave;
  ACTIONS.obIntakeSave = function (ctx) {
    var out = baseSave(ctx);
    try {
      var f = out && out.file;
      if (obSendQueueable_(f, ctx.body)) obQueueFromSave_(String(f.id), String(ctx.body.intakeToken || ''));
    } catch (e) { console.warn('obIntakeSave queue: ' + e); }
    return out;
  };
  var baseOb = ACTIONS.ob;
  ACTIONS.ob = function (ctx) {
    var out = baseOb(ctx);
    try {
      var b = ctx.body || {}, d = b.data || {};
      if (String(b.op || '') === 'obSaveIntake' && d.submit === true && ctx.user && ctx.user.id) {
        var f = out && out.file;
        if (obSendQueueable_(f, d)) {
          obSetJson_('OBSENDF_' + f.id, { by: String(ctx.user.id), at: Date.now() });
          obScheduleSend_();
          obScheduleSweep_();
        }
      }
    } catch (e) { console.warn('obSaveIntake queue: ' + e); }
    return out;
  };
})();

/* ================= 1.7.24 · reliable server send + finalize off the web request =================
 * Why 1.7.23 missed both in t16 (live executions log):
 *  - The invite-link intake page saves straight to the Transaction Center (TC_DIRECT), not through E-Sign, so the
 *    ACTIONS.obIntakeSave wrapper never ran; the only E-Sign call after Submit was the page's obIntakeSend, which is
 *    fired after "Thank you!" and never left the browser when the tab closed. Nothing was queued.
 *  - obSignAfter ran finalizeQueue inside the web request: finalizeQueue first deletes the one-off finalizeQueue
 *    trigger, then pdf-lib's promises cannot settle while the request busy-waits, so the request ran to the 6-minute
 *    limit (doPost timed out after 369 s) and the 15-minute finalizeSafety finished the envelope.
 * Now:
 *  - obIntakeArm (public, no lock, no TC call, returns in about a second): the page sends it with fetch keepalive the
 *    moment Submit is tapped, before the TC save. It stores OBARM_<hash> { token, at } and arms obTick.
 *  - obTick (one recurring every-minute trigger, never more than one: every arm deletes the old obTick first; a lease
 *    keeps two runs from overlapping; it deletes itself after 3 idle runs or 30 minutes):
 *      1. OBARM_ → asks the TC for the file (obIntakeGet). Status 'intake' with no packet queued or sent →
 *         OBSEND_<fid> job (25 s after the tap, so the page's own obIntakeSend goes first when it got out).
 *         'invited' (the save has not landed or failed validation) is kept up to 15 minutes; anything else is dropped.
 *      2. A 'finalizing' envelope with no finalizeQueue trigger pending and no finalizer running → re-arms
 *         finalizeQueue (one-off, 1 s). Finalize itself only ever runs in its own trigger execution.
 *      3. obSendRun (OBSENDF_ markers and OBSEND_ jobs, as before).
 *  - Last signature (signSubmit allSigned): the finalizeQueue one-off trigger is re-created (stale ones deleted first)
 *    and obTick is armed as the fallback. obSignAfter is back to its 1.7.22 job (next-signer / follow-up queue only).
 * Dedupe is unchanged: obSendJob_ (one attempt at a time), obSendPacket_ "already" for a sent packet of the same
 * intake (OBS_, under the script lock), OBMAILED_ (no second set of invites), and a signed packet is never replaced.
 * Only status 'intake' is ever queued; invited, sent, signed, canceled and staff files are never touched. */
PUBLIC_ACTIONS.obIntakeArm = true;   // not a WRITE action: no script lock, no TC call
var OB_TICK_IN_ = false, OB_ARM_WAIT_MS_ = 25000, OB_ARM_KEEP_MS_ = 15 * 60 * 1000;
function obTrigDrop_(handlers) {
  var n = 0;
  try { ScriptApp.getProjectTriggers().forEach(function (t) { if (handlers.indexOf(t.getHandlerFunction()) >= 0) { try { ScriptApp.deleteTrigger(t); n++; } catch (e) { } } }); } catch (e2) { }
  return n;
}
function obTrigHas_(handler) {
  try { return ScriptApp.getProjectTriggers().some(function (t) { return t.getHandlerFunction() === handler; }); } catch (e) { return false; }
}
function obArmTick_() {
  if (OB_TICK_IN_) return true;   // obTick itself decides whether it keeps running
  try { props_().deleteProperty('OBTICK_IDLE'); props_().setProperty('OBTICK_START', String(Date.now())); } catch (e0) { }
  try {
    obTrigDrop_(['obTick']);   // never more than one obTick trigger
    ScriptApp.newTrigger('obTick').timeBased().everyMinutes(1).create();
    return true;
  } catch (e) {
    var cnt = -1; try { cnt = ScriptApp.getProjectTriggers().length; } catch (e3) { }
    audit_('ob_trigger_failed', '', { handler: 'obTick', triggers: cnt, error: String(e && e.message || e).slice(0, 200) });
    return false;
  }
}
function obArmFinalize_(delayMs) {
  try {
    obTrigDrop_(['finalizeQueue']);
    ScriptApp.newTrigger('finalizeQueue').timeBased().after(delayMs || 5000).create();
  } catch (e) {
    audit_('ob_trigger_failed', '', { handler: 'finalizeQueue', error: String(e && e.message || e).slice(0, 200) });
  }
}
function obEnsureTick_() { if (OB_TICK_IN_ || obTrigHas_('obTick')) return true; return obArmTick_(); }
// Old helpers (send queue, sweep): no more 1-second one-off chains; the single every-minute worker picks the job up.
obScheduleSend_ = function () { obEnsureTick_(); };
obScheduleSweep_ = function () { obEnsureTick_(); };
function obArmKey_(token) {
  var d = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, String(token));
  return 'OBARM_' + d.slice(0, 10).map(function (b) { return ('0' + (b & 255).toString(16)).slice(-2); }).join('');
}
ACTIONS.obIntakeArm = function (ctx) {
  var token = String(ctx.body.intakeToken || '');
  if (token.length < 40 || token.length > 200 || !/^[A-Za-z0-9_\-.]+$/.test(token)) fail_('This onboarding link is not valid.', 'LINK');
  var keys = props_().getKeys().filter(function (k) { return /^OBARM_/.test(k); });
  var k = obArmKey_(token);
  if (keys.length >= 100 && keys.indexOf(k) < 0) return { armed: false };
  obSetJson_(k, { token: token, at: Date.now() });
  return { armed: obArmTick_() };
};
/** OBARM_ entries → OBSEND_ jobs once the TC shows the intake submitted. Returns entries left. */
function obArmsRun_() {
  var left = 0;
  props_().getKeys().filter(function (k) { return /^OBARM_/.test(k); }).forEach(function (k) {
    var a = obJsonProp_(k) || {}, age = Date.now() - Number(a.at || 0);
    if (!a.token || age > OB_ARM_KEEP_MS_) { props_().deleteProperty(k); return; }
    if (age < OB_ARM_WAIT_MS_) { left++; return; }
    var f = null;
    try { f = (obIntakeTc_('obIntakeGet', { intakeToken: a.token }) || {}).file; }
    catch (e) {
      if (e && (e.code === 'LINK' || e.code === 'NOT_FOUND')) props_().deleteProperty(k); else left++;
      return;
    }
    if (!f || !f.id) { props_().deleteProperty(k); return; }
    if (f.status === 'invited') { left++; return; }   // the save has not landed yet (or failed validation): keep waiting
    props_().deleteProperty(k);
    if (f.status !== 'intake' || f.staff || f.agentSignedAt || !/^OBT?[A-Z0-9]+$/.test(String(f.id))) return;
    var fid = String(f.id), st = obJsonProp_('OBS_' + fid);
    if (prop_('OBSEND_' + fid) || prop_('OBMAILED_' + fid) || (st && st.sent && Number(st.at) >= Number(a.at || 0))) return;   // queued or sent already
    obSetJson_('OBSEND_' + fid, { token: a.token, at: Date.now(), tries: 0, by: 'arm' });
    audit_('ob_packet_send_armed', '', { file: fid });
    left++;
  });
  return left;
}
function obTickBusy_() {
  var left = 0;
  try {
    props_().getKeys().forEach(function (k) { if (/^OB(SENDF?|ARM)_/.test(k)) left++; });
    if (all_('Envelopes').some(function (e) { return e.status === 'finalizing'; })) left++;
  } catch (e) { left++; }
  return left;
}
async function obTick() {
  CTX = { body: {}, user: null, cache: {} };
  ensureSchema_();
  // Lease: a run that is still building a packet (about a minute) is not joined by the next minute's run.
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(5000)) return 0;
  var leased = Number(prop_('OBTICK_RUN', '0'));
  if (leased && Date.now() - leased < 6 * 60 * 1000) { lock.releaseLock(); return 0; }
  props_().setProperty('OBTICK_RUN', String(Date.now()));
  lock.releaseLock();
  OB_TICK_IN_ = true;
  try {
    try { obArmsRun_(); } catch (e1) { console.warn('obTick arms: ' + e1); }
    CTX = { body: {}, user: null, cache: {} };
    try {
      var fin = all_('Envelopes').some(function (e) { return e.status === 'finalizing'; });
      if (fin && !obTrigHas_('finalizeQueue') && !(Number(prop_('FINALIZING_UNTIL', '0')) > Date.now())) obArmFinalize_(1000);
    } catch (e2) { console.warn('obTick finalize: ' + e2); }
    CTX = { body: {}, user: null, cache: {} };
    try { await obSendRun(); } catch (e3) { console.warn('obTick send: ' + e3); }
    CTX = { body: {}, user: null, cache: {} };
    var aged = Date.now() - Number(prop_('OBTICK_START', String(Date.now()))) > 30 * 60 * 1000;   // a send that keeps failing is left to the 15-minute safety
    if (aged || !obTickBusy_()) {
      var idle = aged ? 3 : Number(prop_('OBTICK_IDLE', '0')) + 1;
      if (idle >= 3) { props_().deleteProperty('OBTICK_IDLE'); obTrigDrop_(['obTick']); return 0; }
      props_().setProperty('OBTICK_IDLE', String(idle));
      return 0;
    }
    props_().deleteProperty('OBTICK_IDLE');
    return 1;
  } finally {
    OB_TICK_IN_ = false;
    try { props_().deleteProperty('OBTICK_RUN'); } catch (e4) { }
  }
}
(function () {
  var baseSubmit = ACTIONS.signSubmit;
  ACTIONS.signSubmit = function (ctx) {
    var out = baseSubmit(ctx);
    try {
      if (out && typeof out === 'object' && out.allSigned) { obArmFinalize_(5000); obArmTick_(); }
    } catch (e) { console.warn('finalize arm: ' + e); }
    return out;
  };
})();

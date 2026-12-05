/**
 * SUPERSEDED by esign/onboarding-backend/Onboarding.gs at 1.7.4. Do not paste this file over Onboarding.
 *
 * ENESMA E-Sign · Onboarding 1.7.3
 * Sign the onboarding packet on the same screen. No signer-invite email on the agent intake.
 *
 * Paste into the EXISTING Onboarding script (last file, after Code, Seal, Forge).
 * Do not edit Code.gs. Do not add a second script file in the Apps Script project.
 * Do not change obInviteHtml_ or obInviteText_. Those live in the Transaction Center, not here.
 *
 * SET: ES.VERSION = '1.7.3';
 *
 * ADD:
 *   obHasHits_
 *   obArmPacket_
 *   obCreateEmbedded_
 *
 * REPLACE:
 *   ACTIONS.obIntakePrepare
 *   ACTIONS.obIntakeQueue
 *   ACTIONS.obPacketPrepare
 *   ACTIONS.obPacketQueue
 *   obPacketRun
 *   obBuildAndSend_
 *
 * Then Deploy → Manage deployments → edit the EXISTING web app → Version: New version → Deploy.
 * The /exec URL must stay the same.
 *
 * Transaction Center stays 1.13.6. Do not deploy TC for this.
 * embedded: true is only the agent intake queue. Admin and staff builds still email.
 */

ES.VERSION = '1.7.3';

function obHasHits_(q) { return !!(q && q.hits && q.hits.length); }

function obArmPacket_(fid, by) {
  var st = obJsonProp_('OBS_' + fid) || {};
  if (st.state === 'building' && Date.now() - Number(st.at) < 3 * 60 * 1000) return;
  if (!obHasHits_(obJsonProp_('OBQ_' + fid))) obSetJson_('OBQ_' + fid, { hits: [], at: Date.now(), by: by || '' });
  obSetJson_('OBS_' + fid, { state: 'queued', at: Date.now(), agentEmail: st.agentEmail || '', by: by || st.by || '', test: !!st.test });
  obScheduleRun_();
}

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
  if (!prep || prep.by !== ('intake:' + fid) || Date.now() - Number(prep.at) > 30 * 60 * 1000) fail_('Start again: the packet data expired.', 'EXPIRED');
  var stNow = obJsonProp_('OBS_' + fid) || {};
  if (stNow.state === 'building' || stNow.state === 'ready') return { state: stNow.state, envelopeId: stNow.envelopeId || '' };
  var had = !!obJsonProp_('OBQ_' + fid);
  obSetJson_('OBQ_' + fid, { hits: obCleanHits_(ctx.body.hits), at: Date.now(), by: 'intake:' + fid, embedded: ctx.body.embedded === true });
  obSetJson_('OBS_' + fid, { state: 'queued', at: Date.now(), agentEmail: String(prep.agent.email || '').toLowerCase(), by: 'intake:' + fid });
  if (!had) obScheduleRun_();
  return { state: 'queued' };
};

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

ACTIONS.obPacketQueue = function (ctx) {
  var fid = obFid_(ctx.body.id), prep = obJsonProp_('OBP_' + fid);
  if (!prep || prep.by !== ctx.user.id || Date.now() - Number(prep.at) > 30 * 60 * 1000) fail_('Start again: the packet data expired.', 'EXPIRED');
  var stNow = obJsonProp_('OBS_' + fid) || {};
  if (stNow.state === 'building' || stNow.state === 'ready') return { state: stNow.state, envelopeId: stNow.envelopeId || '' };
  var hadQ = !!obJsonProp_('OBQ_' + fid);
  obSetJson_('OBQ_' + fid, { hits: obCleanHits_(ctx.body.hits), at: Date.now(), by: ctx.user.id, embedded: ctx.body.embedded === true });
  obSetJson_('OBS_' + fid, { state: 'queued', at: Date.now(), agentEmail: String(prep.agent.email || '').toLowerCase(), by: ctx.user.id });
  if (!hadQ) obScheduleRun_();
  return { state: 'queued' };
};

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
  if (captured.length) CacheService.getScriptCache().put('obsign_' + fid, captured[captured.length - 1], 600);
  var linked = obHookCall_('obPacketLinked', 'OBLNK', fid, envId, '', {});
  var old = [prev, linked.previousEnvelopeId].filter(function (x, i, a) { return x && x !== envId && a.indexOf(x) === i; });
  old.forEach(function (id) { try { obPurgePacket_(id, 'Replaced by updated packet ' + envId, { silent: true }); } catch (e) { audit_('ob_packet_delete_failed', id, { error: String(e.message || e) }); } });
  audit_('ob_packet_built', envId, { file: fid, pages: pk.pages, fields: pk.fields.length, parts: pk.parts.map(function (p) { return p.name; }), replaced: old.join(',') });
  return { envelopeId: envId, replaced: old.join(','), parts: pk.parts, warn: pk.warn };
}

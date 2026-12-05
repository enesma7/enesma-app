/**
 * ENESMA Transaction Center · Onboarding 1.13.6
 * Middle name and suffix.
 *
 * Paste into the EXISTING Onboarding script (after RosterPublic, before Perf).
 * Do not edit Code.gs. Do not add a second script file in the Apps Script project.
 *
 * ADD these functions (they are new) next to obName_ / obShortName_:
 *   obSuffix_
 *   obWriteUserIdentity_
 *   obSyncIdentity_
 *
 * REPLACE these existing functions with the copies below:
 *   obOut_
 *   ACTIONS.obStart
 *   obApplyIntake_
 *   obPublishProfile_
 *   ACTIONS.profileGet
 *
 * Also set: TC.VERSION = '1.13.6';
 *
 * Then Deploy → Manage deployments → edit the EXISTING web app → Version: New version → Deploy.
 * The /exec URL must stay the same.
 *
 * E-Sign Onboarding.gs does not change. Leave it at 1.7.2. Do not deploy E-Sign for this.
 */

TC.VERSION = '1.13.6';

function obSuffix_(v) {
  var s = obLine_(v, 10); if (!s) return '';
  var known = { jr: 'Jr', sr: 'Sr', ii: 'II', iii: 'III', iv: 'IV' }, k = s.replace(/\./g, '').toLowerCase();
  return Object.prototype.hasOwnProperty.call(known, k) ? known[k] : s;
}

function obWriteUserIdentity_(f) {
  if (!f || obIsTest_(f) || !f.userId) return;
  try {
    var u = get_('Users', f.userId);
    if (!u || !u._row) return;
    var sh = ss_().getSheetByName('Users');
    if (!sh) return;
    var last = Math.max(1, sh.getLastColumn()), head = sh.getRange(1, 1, 1, last).getValues()[0];
    function col(key) {
      var i, c = -1;
      for (i = 0; i < head.length; i++) if (String(head[i] || '') === key) { c = i + 1; break; }
      if (c > 0) return c;
      c = Math.max(last, (TABLES.Users || []).length) + 1;
      if (sh.getMaxColumns() < c) sh.insertColumnsAfter(sh.getMaxColumns(), c - sh.getMaxColumns());
      sh.getRange(1, c).setValue(key);
      head[c - 1] = key; last = c;
      return c;
    }
    [['middleName', f.middleName || ''], ['suffix', f.suffix || '']].forEach(function (pair) {
      sh.getRange(u._row, col(pair[0])).setNumberFormat('@').setValue(String(pair[1]));
    });
    if (CTX && CTX.cache) delete CTX.cache.Users;
  } catch (e) { console.error('obWriteUserIdentity_ ' + (e && e.message || e)); }
}

function obSyncIdentity_(f) {
  obWriteUserIdentity_(f);
  if (!f || obIsTest_(f) || !f.userId) return;
  try {
    if (obProfileRead_(f.userId)) obProfileUpsert_(f.userId, { middleName: f.middleName || '', suffix: f.suffix || '', legalName: obName_(f) });
  } catch (e) { console.error('obSyncIdentity_ ' + (e && e.message || e)); }
}

function obOut_(f, full) {
  var o = { id: f.id, userId: f.userId, status: f.status, statusLabel: OB_STATUS[f.status] || f.status, isTest: obIsTest_(f),
    role: obRoleOf_(f), roleLabel: OB_ROLES[obRoleOf_(f)], staff: obIsStaff_(f),
    agentType: f.agentType || 'individual', teamId: f.teamId || '', teamRole: f.teamRole || '',
    name: obName_(f), displayName: obShortName_(f), firstName: f.firstName, middleName: f.middleName, lastName: f.lastName, suffix: f.suffix, email: f.email,
    planMode: f.planMode || 'standard', splitPct: f.splitPct, capBase: f.capBase, capEffective: f.capEffective,
    referredById: f.referredById, referredByName: obUserName_(f.referredById), referralTier: f.referralTier, referralActive: f.referralActive === '1',
    agentReferral: f.agentReferral || '', teamName: obTeamName_(f.teamId), dre: f.dre, dreLookupUrl: obDreUrl_(f.dre), licenseVerifiedAt: f.licenseVerifiedAt,
    agentSignedAt: f.agentSignedAt || '', termsLocked: obTermsLocked_(f), brokerNotes: f.brokerNotes || '', intakeSubmittedAt: f.intakeSubmittedAt,
    effectiveDate: f.effectiveDate, createdAt: f.createdAt, updatedAt: f.updatedAt, packetEnvelopeId: f.packetEnvelopeId,
    signedAt: f.signedAt, dreConfirmedAt: f.dreConfirmedAt, terminatedAt: f.terminatedAt, insExpires: f.insExpires, drivesClients: f.drivesClients === '1', welcomeSentAt: f.welcomeSentAt || '' };
  if (full) {
    OB_INTAKE_KEYS.forEach(function (k) { o[k] = f[k] || ''; });
    o.drivesClients = f.drivesClients === '1';
    o.socials = f.socials || {}; o.brokerNotes = f.brokerNotes || ''; o.licenseVerifiedAt = f.licenseVerifiedAt;
    o.insProof = !!f.insProofFileId; o.exhibitBDocId = f.exhibitBDocId;
    o.exhibitBUrl = f.exhibitBDocId ? 'https://docs.google.com/document/d/' + f.exhibitBDocId + '/edit' : '';
    o.folderUrl = f.folderId ? 'https://drive.google.com/drive/folders/' + f.folderId : '';
    o.intakeSubmittedAt = f.intakeSubmittedAt; o.packetSentAt = f.packetSentAt; o.checklist = f.checklist || {}; o.termReason = f.termReason || '';
    o.offboardStartedAt = f.offboardStartedAt; o.autoIns = OB.AUTO_INS; o.broker = OB.BROKER;
    o.dreDueAt = f.signedAt ? new Date(new Date(f.signedAt).getTime() + OB.DRE_DUE_DAYS * 864e5).toISOString() : '';
  }
  return o;
}

ACTIONS.obStart = function (ctx) {
  var b = ctx.body, test = !!b.isTest;
  var role = String(b.role || 'agent'); if (!OB_ROLES[role]) fail_('Choose a role: Agent, Team Leader, TC or Admin.');
  var staff = role === 'tc' || role === 'admin';
  var first = cleanName_(b.firstName, 'First name'), last = cleanName_(b.lastName, 'Last name');
  var email = String(b.email || '').trim().toLowerCase(); if (!validEmail_(email)) fail_('Enter a valid email address.');
  var owner = obOwner_(), ownerEmail = String((owner || {}).email || TC.OWNER_EMAIL).toLowerCase();
  if (test && email !== ownerEmail) fail_('A test onboarding can only use ' + ownerEmail + '.', 'BAD_REQUEST');
  if (role === 'admin' && !test && !obIsOwner_(ctx)) fail_('Only Enrique can make someone an admin.', 'FORBIDDEN');
  if (!test) {
    if (findUser_(email)) fail_('A Transaction Center user already has that email.', 'BAD_REQUEST');
    if (all_('AgentFile').some(function (x) { return x.isTest !== '1' && String(x.email).toLowerCase() === email && x.status !== 'canceled' && x.status !== 'terminated'; })) fail_('That email already has an open onboarding.');
  }
  var phone = b.phone ? cleanPhone_(b.phone) : '';
  var terms = staff ? { planMode: '', splitPct: '', capBase: '', dre: '', teamId: '', referredById: '', referralTier: '', effectiveDate: '', brokerNotes: '' } : obTermsFrom_(b, null, true);
  if (!staff && !test && !b.licenseVerified) fail_('Look up the DRE# on the DRE public license lookup and check “Verified” first.', 'VERIFY');
  var userId = '';
  if (!test) {
    if (!phone) fail_('Phone is required.');
    var r = createUserRecord_({ firstName: first, lastName: last, email: email, phone: phone, roles: obUserRoles_(role), adminGrantedByOwner: role === 'admin', noPassword: true });
    userId = r.user.id;
    audit_('user_created', '', '', { newUser: r.user.username, role: r.user.role, via: 'onboarding', onboardRole: role });
  }
  var f = insert_('AgentFile', { id: (test ? 'OBT' : 'OB') + Utilities.getUuid().replace(/-/g, '').slice(0, 10).toUpperCase(), userId: userId,
    agentType: 'individual', teamId: '', teamRole: role === 'team_leader' ? 'leader' : '', status: 'invited', isTest: test ? '1' : '', onboardRole: role,
    firstName: first, middleName: obLine_(b.middleName, 50), lastName: last, suffix: obSuffix_(b.suffix), email: email, phone: phone,
    planMode: terms.planMode, splitPct: terms.splitPct, capBase: terms.capBase, capEffective: terms.capBase, dre: terms.dre,
    teamId: terms.teamId, referredById: terms.referredById, referralTier: terms.referralTier, effectiveDate: terms.effectiveDate, brokerNotes: terms.brokerNotes,
    licenseVerifiedAt: b.licenseVerified && !staff ? obNow_() : '', socials: {}, checklist: {}, createdAt: obNow_(), createdBy: ctx.user.id, updatedAt: obNow_() });
  if (userId && terms.referredById === userId) fail_('An agent cannot refer themselves.');
  if (!staff) update_('AgentFile', f, { capEffective: String(obEffectiveCap_(f.userId || f.id, Number(f.capBase) || 0).cap) });
  obFolders_(f);
  obWriteUserIdentity_(f);
  audit_('ob_started', '', '', { file: f.id, test: test, role: role, dre: f.dre, splitPct: f.splitPct, capBase: f.capBase, teamId: f.teamId, referredById: f.referredById, effectiveDate: f.effectiveDate });
  if (staff) {
    // Staff get the e-sign packet (disclosure + P&P acknowledgment + W-9) built by E-Sign right after this call. The login stays OFF until they sign.
    if (userId) { var su = get_('Users', userId); update_('Users', su, { active: '' }); }
    return { file: obOut_(f, true) };
  }
  if (b.sendInvite !== false) obSendInvite_(f);
  return { file: obOut_(f, true) };
};

function obApplyIntake_(f, b, admin) {
  if (!admin && ['invited', 'intake'].indexOf(f.status) < 0) fail_('Your intake is locked while your packet is out for signature.', 'LOCKED');
  var v = b.values || {}, p = { updatedAt: obNow_() };
  ['shirtSize', 'mailingAddress', 'mailingCity', 'mailingState', 'mailingZip', 'licenseType', 'otherNames', 'mlsId', 'board',
    'emergencyFirst', 'emergencyLast', 'emergencyRelation', 'insCarrier', 'insPolicy'].forEach(function (k) { if (v[k] !== undefined) p[k] = obLine_(v[k], 150); });
  if (v.middleName !== undefined) p.middleName = obLine_(v.middleName, 50);
  if (v.suffix !== undefined) p.suffix = obSuffix_(v.suffix);
  if (v.phone !== undefined) p.phone = v.phone ? cleanPhone_(v.phone) : '';
  if (v.emergencyPhone !== undefined) p.emergencyPhone = v.emergencyPhone ? cleanPhone_(v.emergencyPhone) : '';
  if (v.emergencyEmail !== undefined) { var ee = String(v.emergencyEmail || '').trim().toLowerCase(); if (ee && !validEmail_(ee)) fail_('Enter a valid emergency contact email.'); p.emergencyEmail = ee; }
  if (v.dre !== undefined && (admin || !f.dre)) p.dre = obDre_(v.dre);   // the broker's DRE# is read-only for the agent
  if (v.agentReferral !== undefined && !f.referredById) p.agentReferral = obLine_(v.agentReferral, 120);   // only when the broker left Referred by blank
  ['birthDate', 'licenseExp', 'insExpires'].forEach(function (k) { if (v[k] !== undefined) p[k] = obDate_(v[k]); });
  if (v.drivesClients !== undefined) p.drivesClients = v.drivesClients ? '1' : '';
  if (v.socials) { var s = {}; OB_SOCIAL_KEYS.forEach(function (k) { var u = obLine_(v.socials[k], 300); if (u) s[k] = u; }); p.socials = s; }
  if (p.mailingState) p.mailingState = p.mailingState.toUpperCase().slice(0, 2);
  if (p.licenseType && ['Salesperson', 'Broker'].indexOf(p.licenseType) < 0) fail_('License type is Salesperson or Broker.');
  if (admin && v.firstName) p.firstName = cleanName_(v.firstName, 'First name');
  if (admin && v.lastName) p.lastName = cleanName_(v.lastName, 'Last name');
  Object.keys(p).forEach(function (k) { f[k] = p[k]; });
  update_('AgentFile', f, p);
  obSyncIdentity_(f);
  if (b.submit) {
    var miss = obMissing_(f);
    if (miss.length) { var e = new Error('Please complete: ' + miss.join(', ') + '.'); e.code = 'INCOMPLETE'; e.fields = miss; throw e; }
    update_('AgentFile', f, { status: f.status === 'invited' ? 'intake' : f.status, intakeSubmittedAt: obNow_() });
    audit_('ob_intake_submitted', '', '', { file: f.id });
    if (!admin) obMail_(f, (obOwner_() || {}).email || TC.OWNER_EMAIL, (obIsTest_(f) ? '[TEST] ' : '') + 'Onboarding intake submitted: ' + obShortName_(f),
      obMailHtml_('Intake submitted', '<p>' + obEsc_(obName_(f)) + ' submitted the onboarding intake. The agreement packet is built from your terms and sent to the agent automatically; you countersign after the agent signs.</p>' +
        (f.agentReferral ? '<p>The agent says they were referred by <b>' + obEsc_(f.agentReferral) + '</b>. Add the referring agent in the onboarding if a cap-reduction credit applies.</p>' : '') +
        obBtn_(OB.ESIGN_URL + '#/onboarding/' + f.id, 'Open the onboarding')));
  }
  return { file: obOut_(f, true) };
}

function obPublishProfile_(f) {
  var so = f.socials || {};
  var row = { id: f.userId, email: f.email, dre: f.dre, mlsId: f.mlsId, website: so.website || '', facebook: so.facebook || '', instagram: so.instagram || '',
    tiktok: so.tiktok || '', x: so.x || '', linkedin: so.linkedin || '', youtube: so.youtube || '', zillow: so.zillow || '',
    middleName: f.middleName || '', suffix: f.suffix || '', legalName: obName_(f) };
  if (obIsTest_(f)) return { dryRun: true, wouldPublish: { name: obShortName_(f), slug: rosterSlug_(obShortName_(f)), dre: f.dre }, to: ['www.enesmarealty.com/agents', 'Agent Hub · Agents'] };
  obProfileUpsert_(f.userId, row);
  return { dryRun: false, slug: rosterSlug_(obShortName_(f)) };
}

ACTIONS.profileGet = function (ctx) {
  var u = ctx.user, p = obProfileRead_(u.id) || {}, f = all_('AgentFile').filter(function (x) { return x.userId === u.id; }).pop();
  var out = { id: u.id, name: displayName_(u), email: u.email, phone: u.phone || '', dre: String(p.dre || (f && f.dre) || ''), locked: ['name', 'dre'] };
  OB_PROFILE_KEYS.forEach(function (k) { out[k] = String(p[k] || (k === 'mlsId' && f ? f.mlsId : '') || ''); });
  out.middleName = String((f && f.middleName) || p.middleName || '');
  out.suffix = String((f && f.suffix) || p.suffix || '');
  out.legalName = f ? obName_(f) : String(p.legalName || out.name || '');
  return { profile: out };
};

/**
 * ENESMA Realty · Agent onboarding & offboarding (Transaction Center 1.11.0).
 *
 * 1.11.0: the broker enters DRE#, split, cap, effective date, team, referral and notes up front (Start Onboarding).
 * The agent completes the intake and E-Sign builds and sends the whole packet right away (agent signs first,
 * broker countersigns). Terms stay editable until the agent signs; an edit rebuilds the unsigned packet.
 *
 * ADD this file to the existing Transaction Center Apps Script project as a NEW script file named "Onboarding",
 * placed AFTER RosterPublic and BEFORE Perf (Perf must stay last). It extends ACTIONS / TABLES / PUBLIC_ACTIONS from Code.gs. Nothing in
 * Code.gs has to be edited: this file bumps TC.VERSION, adds the "onboarding" ping feature and wraps the public
 * roster so an agent only appears on www + Agent Hub after the broker confirms the DRE affiliation.
 *
 * Data (owner-only spreadsheet, same TC database):
 *   AgentFile      one row per onboarding (team-ready: agentType / teamId / teamRole; individual only for now)
 *   AgentProfiles  public profile extras read by RosterPublic (header-addressed; mlsId stays private)
 * Signed documents, W-9, licence and insurance proof live in
 *   ENESMA REALTY / Agent Roster & Profiles / <First Last> / {Agreements, Licensing & Insurance, Marketing/Photos, Marketing/Email Signature}
 * All folders are owner-only. Test files (isTest) live under Agent Roster & Profiles / _Test and never touch Users,
 * EB_Agents, AgentProfiles or the public rosters (every publish/disable step is a dry run).
 */
TC.VERSION = '1.13.23';   // 1.13.23: Prorate Cap on Start Onboarding. First calendar year can be annual cap x months remaining / 12. Existing agents are unchanged. 1.13.22: agent headshot uploads are PNG only (image/png and PNG signature). 1.13.21: public profile links, id/email match, and intake headshot, bio, languages, and title. 1.13.20: one agent DRE transfer reminder, on day 5 after a welcome sent by this version (blank dreTransferRemind is never mailed). 1.13.19: staff offboard keeps a remaining agent login on top of 1.13.13 (deployment version 58). The one-off 1.13.12 delete allowlist (OB5C4715B146) is removed; otherwise identical to 1.13.11. 1.13.11: Exhibit B marker copy keeps the Other Terms cell height (same page flow as the clean PDF). 1.13.10: obIntakeTokenHook: E-Sign sends the packet after an admin / signed-in Submit
// 1.13.8:   // official Exhibit B template is cached once; intake stamp does not copy a Doc

var OB = {
  AGENTS_FOLDER_ID: '1s1hL7C4Ajr3UwSdGL4fDdf5JD5hmYjUO',            // ENESMA REALTY / Agent Roster & Profiles
  EXHIBIT_B_DOC_ID: '1F8imN5RYz6XWeQ1wjVRGuF40v39iIJC9_J05315gaic',   // Exhibit B | ENESMA Realty (standard)
  MANUAL_DOC_URL: 'https://docs.google.com/document/d/18Zclurji3sVfhAbXlJQUT5QswNleJrQ2CLRtzh9C67o/view',
  STANDARD: { splitPct: 80, capBase: 10000, adminFee: 200, eoFee: 950 },
  REF_TIERS: { '750': 750, '1500': 1500 },
  BROKER: {
    name: 'ENESMA dba ENESMA Realty', corp: 'ENESMA', dba: 'ENESMA Realty', corpDre: '02452262',
    signer: 'Enrique Esparza Martinez Jr', signerTitle: 'CEO / Designated Broker', signerDre: '01926362',
    address: '8311 Haven Ave #150', cityStateZip: 'Rancho Cucamonga, CA 91730', phone: '(909) 566-0505',
    email: 'enrique@enesmabroker.com', association: 'CVAR', mls: 'CRMLS'
  },
  // ICA ¶10 / P&P §9.6 (approved Dec 1, 2026). Configurable: change here (or Script Property OB_AUTO_INS as JSON).
  AUTO_INS: { baseline: '$100,000 / $300,000', propertyDamage: '$50,000', additionalInsured: 'ENESMA Realty',
    minimum: '$30,000 / $60,000 / $15,000 (Veh. Code §16056)', appliesTo: 'agents who drive clients or display branded material on a vehicle' },
  INS_REMIND_DAYS: [30, 7, 0],
  DRE_DUE_DAYS: 5,
  ESIGN_URL: 'https://app.enesmarealty.com/esign/',
  HUB_URL: 'https://agent.enesmarealty.com/',
  APPS_URL: 'https://apps.enesmarealty.com/',
  HUB_TUTORIAL_URL: 'https://youtu.be/n71sxW34iRI',
  // Owner-only Google Doc. Keep General access Restricted; never set anyone-with-link.
  BOT_SETUP_DOC_ID: '19qnQwOY504PD5qZ7jR0-Z2Ie8FYBzVIZjpOIBkIX_Eo',
  BOT_SETUP_DOC_URL: 'https://docs.google.com/document/d/19qnQwOY504PD5qZ7jR0-Z2Ie8FYBzVIZjpOIBkIX_Eo/edit',
  // Owner-only Google Docs (same Drive folder as Exhibit B). Placeholders {{ROLE}} {{FULL_NAME}} {{EMAIL}} {{PHONE}} {{EFFECTIVE_DATE}} are filled at packet time.
  DISCLOSURE_DOCS: { tc: '1dU99lNkGkdOMQJQpncS_UvZ_4XDUCwQLGXKUzc1ilwc', admin: '1r7F1bBqraN5DMr2p6WG9JP-BeGvcC9rfZPAwM7N3DCM' },
  ELICENSING_URL: 'https://secure.dre.ca.gov/elicensing/',
  // DRE public license lookup (verified Dec 4, 2026). License_id = the 8-digit license number.
  DRE_LOOKUP_URL: 'https://www2.dre.ca.gov/PublicASP/pplinfo.asp?License_id=',
  // One agent-facing transfer reminder, on calendar day 5 after the welcome. Not day 3.
  DRE_AGENT_REMIND_DAYS: [5],
  DRE_REMIND_SUBJECT: 'Reminder: Transfer your license to ENESMA Realty'
};
(function () { try { var o = PropertiesService.getScriptProperties().getProperty('OB_AUTO_INS'); if (o) OB.AUTO_INS = JSON.parse(o); } catch (e) { } })();

TABLES.AgentFile = ['id', 'userId', 'agentType', 'teamId', 'teamRole', 'status', 'isTest',
  'firstName', 'middleName', 'lastName', 'suffix', 'email', 'phone', 'birthDate', 'shirtSize',
  'mailingAddress', 'mailingCity', 'mailingState', 'mailingZip',
  'dre', 'licenseType', 'licenseExp', 'otherNames', 'mlsId', 'board',
  'emergencyFirst', 'emergencyLast', 'emergencyRelation', 'emergencyPhone', 'emergencyEmail',
  'socials', 'drivesClients', 'insCarrier', 'insPolicy', 'insExpires', 'insProofFileId', 'insReminded',
  'planMode', 'splitPct', 'capBase', 'capEffective', 'brokerNotes', 'referredById', 'referralTier', 'referralActive',
  'effectiveDate', 'licenseVerifiedAt', 'exhibitBDocId', 'packetEnvelopeId', 'packetSentAt', 'signedAt', 'signedFileId',
  'dreConfirmedAt', 'dreRemindedAt', 'folderId', 'agreementsFolderId', 'licensingFolderId', 'marketingFolderId',
  'photosFolderId', 'signatureFolderId', 'intakeSubmittedAt', 'welcomeSentAt', 'offboardStartedAt', 'terminatedAt',
  'termReason', 'checklist', 'createdAt', 'createdBy', 'updatedAt',
  'agentReferral', 'agentSignedAt',
  'onboardRole', 'intakeTokenHash', 'intakeTokenExpires', 'taxClass', 'businessName',
  'linkedExisting', 'rolesBefore', 'loginWasActive', 'dreTransferRemind',
  'title', 'bio', 'languages', 'photoUrl', 'photoFileId',
  'capProrate', 'capAnnual', 'capFirstYear', 'capJoinDate'];   // 1.13.23: prorate fields appended. 1.13.21: intake profile fields, appended. 1.13.20: open, then open 5. Blank = welcome predates the agent reminder. 1.13.17: whether the linked login was active at start. 1.13.15: link metadata, appended  // 1.13.10: W-9 tax classification   // 1.13.3: no-login invite token  // 1.12.0: onboardRole  // 1.11.0: appended (existing columns keep their positions)
NEW_TABLES_170_.AgentFile = true;            // sheet_ creates the tab on first use
JSON_COLS.socials = true; JSON_COLS.checklist = true;

var OB_STATUS = { invited: 'Invited', intake: 'Intake submitted', packet_sent: 'Out for signature', signed: 'Signed · DRE pending',
  active: 'Active', offboarding: 'Offboarding', terminated: 'Offboarded', canceled: 'Canceled' };
/* 1.13.14 roles. One login can hold one role, or agent with team leader, TC, and/or admin.
 * Rank when two roles conflict, highest first: admin, team leader, agent, TC.
 * A lower role never removes a higher role's access. TC keeps its own access (assignable coordinator, TC view, create-and-assign-agent).
 * A single onboardRole value is unchanged. Combinations are comma-separated in that same cell. Existing rows are not rewritten. */
var OB_ROLES = { agent: 'Agent', team_leader: 'Team Leader', tc: 'TC', admin: 'Admin' };
/* ROLE_COMBINE_START */
function obParseRoles_(value) {
  var raw = Array.isArray(value) ? value : String(value == null ? '' : value).split(',');
  var out = [];
  raw.forEach(function (r) {
    r = String(r || '').trim().toLowerCase().replace(/[\s-]+/g, '_');
    if (r === 'team' || r === 'teamleader') r = 'team_leader';
    if (r === 'transaction_coordinator' || r === 'coordinator') r = 'tc';
    if ((r === 'agent' || r === 'team_leader' || r === 'tc' || r === 'admin') && out.indexOf(r) < 0) out.push(r);
  });
  return out;
}
function obSortOnboard_(roles) {
  var have = obParseRoles_(roles), out = [];
  ['agent', 'team_leader', 'tc', 'admin'].forEach(function (r) { if (have.indexOf(r) >= 0) out.push(r); });
  return out;
}
function obIsOwnerUser_(u) { return !!(u && (u.owner === '1' || u.owner === true || u.owner === 1)); }
function obReadUserRoles_(u) {
  if (!u) return [];
  var list = obParseRoles_(u.roles);
  if (!list.length && u.role) list = obParseRoles_(u.role);
  if ((u.role === 'admin' || obIsOwnerUser_(u)) && list.indexOf('admin') < 0) list.unshift('admin');
  if (list.indexOf('team_leader') >= 0 && list.indexOf('agent') < 0) list.push('agent');
  var out = [];
  list.forEach(function (r) { if (out.indexOf(r) < 0) out.push(r); });
  return out;
}
function obLoginRoles_(onboardRoles) {
  var out = [];
  obParseRoles_(onboardRoles).forEach(function (r) {
    var l = (r === 'agent' || r === 'team_leader') ? 'agent' : ((r === 'tc' || r === 'admin') ? r : '');
    if (l && out.indexOf(l) < 0) out.push(l);
  });
  return out;
}
function obOrderLogin_(roles) {
  var have = obParseRoles_(roles), out = [];
  ['admin', 'agent', 'tc'].forEach(function (r) { if (have.indexOf(r) >= 0) out.push(r); });
  return out;
}
function obMergeLogin_(current, add) {
  var out = obOrderLogin_(current);
  obOrderLogin_(add).forEach(function (r) { if (out.indexOf(r) < 0) out.push(r); });
  return obOrderLogin_(out);
}
function obPacketRole_(roles) {
  var r = obParseRoles_(roles);
  if (r.indexOf('team_leader') >= 0) return 'team_leader';
  if (r.indexOf('agent') >= 0) return 'agent';
  if (r.indexOf('tc') >= 0) return 'tc';
  if (r.indexOf('admin') >= 0) return 'admin';
  return 'agent';
}
function obPrimaryLogin_(roles) {
  var r = obParseRoles_(roles);
  if (r.indexOf('admin') >= 0) return 'admin';
  if (r.indexOf('team_leader') >= 0 || r.indexOf('agent') >= 0) return 'agent';
  if (r.indexOf('tc') >= 0) return 'tc';
  return 'agent';
}
function obRoleLabel_(roles) {
  var names = { agent: 'Agent', team_leader: 'Team Leader', tc: 'TC', admin: 'Admin' };
  var list = obSortOnboard_(roles);
  if (!list.length) return 'Agent';
  return list.map(function (r) { return names[r] || r; }).join(' · ');
}
function obRosterSections_(person) {
  var raw = [];
  var explicitEmpty = !!(person && Array.isArray(person.roles) && !person.roles.length);
  if (person && person.roles) obParseRoles_(person.roles).forEach(function (r) { raw.push(r); });
  if (!explicitEmpty && person && person.role) obParseRoles_(person.role).forEach(function (r) { raw.push(r); });
  if (!explicitEmpty && obIsOwnerUser_(person)) raw.push('admin');
  if (obParseRoles_(raw).indexOf('team_leader') >= 0) raw.push('agent');
  var out = [];
  obParseRoles_(raw).forEach(function (r) {
    var k = r === 'team_leader' ? 'team' : r;
    if ((k === 'agent' || k === 'team' || k === 'tc' || k === 'admin') && out.indexOf(k) < 0) out.push(k);
  });
  if (!out.length && !explicitEmpty) out.push('agent');
  return out;
}
function obPlanStart_(existing, requested, test) {
  var want = obSortOnboard_(requested);
  if (!want.length) want = ['agent'];
  var packet = obPacketRole_(want);
  var staff = packet === 'tc' || packet === 'admin';
  var teamRole = want.indexOf('team_leader') >= 0 ? 'leader' : '';
  if (test) {
    return { test: true, createUser: false, linkUserId: '', roles: obOrderLogin_(obLoginRoles_(want)), packet: packet, staff: staff, teamRole: teamRole, onboardRoles: want.slice(), keptAdmin: false, keptOwner: false, disableUntilSign: false };
  }
  if (existing) {
    var owner = obIsOwnerUser_(existing);
    var rehire = existing.active !== '1' && !owner;
    var cur = rehire ? [] : obReadUserRoles_(existing);
    var hadAdmin = cur.indexOf('admin') >= 0;
    if (owner && !hadAdmin) { cur = cur.slice(); cur.unshift('admin'); hadAdmin = true; }
    var roles = obMergeLogin_(cur, obLoginRoles_(want));
    if (hadAdmin && roles.indexOf('admin') < 0) roles.unshift('admin');
    roles = obOrderLogin_(roles);
    return { test: false, createUser: false, linkUserId: String(existing.id || ''), roles: roles, packet: packet, staff: staff, teamRole: teamRole, onboardRoles: want.slice(), keptAdmin: hadAdmin, keptOwner: owner, disableUntilSign: false };
  }
  return { test: false, createUser: true, linkUserId: '', roles: obOrderLogin_(obLoginRoles_(want)), packet: packet, staff: staff, teamRole: teamRole, onboardRoles: want.slice(), keptAdmin: false, keptOwner: false, disableUntilSign: staff };
}
function obFileBlocksStart_(status) { return status === 'invited' || status === 'intake' || status === 'packet_sent'; }
function obRolesAfterCancel_(prior, current, fileRoles) {
  var before = obParseRoles_(prior), added = obParseRoles_(fileRoles).filter(function (r) { return before.indexOf(r) < 0; });
  var beforeLogin = obLoginRoles_(before);
  var drop = added.concat(obLoginRoles_(added).filter(function (r) { return beforeLogin.indexOf(r) < 0; }));
  return obSortOnboard_(obParseRoles_(current).filter(function (r) { return drop.indexOf(r) < 0; }));
}
/* ROLE_COMBINE_END */
function obRoleOf_(f) {
  var r = String((f && f.onboardRole) || '');
  if (OB_ROLES[r]) return r;
  var list = obParseRoles_(r);
  if (list.length) return obPacketRole_(list);
  return 'agent';
}
function obIsStaff_(f) { var r = obRoleOf_(f); return r === 'tc' || r === 'admin'; }
function obUserRoles_(role) { return obOrderLogin_(obLoginRoles_(role)); }
function obFileRoles_(f) {
  var raw = String((f && f.onboardRole) || '');
  var list = OB_ROLES[raw] ? [raw] : obParseRoles_(raw);
  if (f && f.teamRole === 'leader' && list.indexOf('team_leader') < 0) list.push('team_leader');
  return list.length ? obSortOnboard_(list) : ['agent'];
}
function obStoreRole_(roles) {
  var list = obSortOnboard_(roles);
  if (list.length <= 1) return list[0] || 'agent';
  return list.join(',');
}
function obApplyUserRoles_(u, loginRoles, teamLeader, teamId) {
  if (!u) return null;
  var want = obOrderLogin_(loginRoles);
  if (obIsOwnerUser_(u) && want.indexOf('admin') < 0) want.unshift('admin');
  var stored = want.slice();
  if (teamLeader && stored.indexOf('team_leader') < 0) stored.push('team_leader');
  var primary = obIsOwnerUser_(u) ? 'admin' : obPrimaryLogin_(stored);
  update_('Users', u, { role: primary, roles: stored.join(',') });
  u.role = primary; u.roles = stored.join(',');
  return { role: primary, roles: stored };
}
function obLinked_(f) { return !!(f && f.linkedExisting === '1'); }
function obTeamsLive_() { return all_('Teams').filter(function (t) { return t && t.deleted !== '1'; }); }
function obUserLeadsTeam_(userId) {
  if (!userId) return false;
  return obTeamsLive_().some(function (t) { return String(t.leaderId) === String(userId); });
}
function obLeadsTeam_(userId) { try { return obUserLeadsTeam_(userId); } catch (eLead) { return false; } }
function obWithLed_(u, roles) {
  var list = (roles || []).slice();
  var alive = u && (u.active === '1' || obIsOwnerUser_(u));
  if (alive && obLeadsTeam_(u.id) && list.indexOf('team_leader') < 0) list.push('team_leader');
  if (list.indexOf('team_leader') >= 0 && list.indexOf('agent') < 0) list.push('agent');
  return obSortOnboard_(list);
}
function obLoginWasActive_(f) { return !!(f && (f.loginWasActive === '1' || f.loginWasActive === true)); }
function obFlagLedTeams_(userId) {
  if (!userId) return;
  obTeamsLive_().forEach(function (t) {
    if (String(t.leaderId) !== String(userId)) return;
    var members = String(t.memberIds || '').split(',').filter(function (id) { return id && id !== String(userId); });
    update_('Teams', t, { leaderId: '', memberIds: members.join(','), updatedAt: obNow_() });
  });
}
function obApplyOffboard_(u, f) {
  if (!u) return { stayOn: false };
  var ending = [];
  if (f && obIsStaff_(f)) {
    obFileRoles_(f).forEach(function (r) {
      if (r === 'tc' && ending.indexOf('tc') < 0) ending.push('tc');
      if (r === 'admin' && !obIsOwnerUser_(u) && ending.indexOf('admin') < 0) ending.push('admin');
    });
  } else { ending = ['agent', 'team_leader']; }
  var keep = obReadUserRoles_(u).filter(function (r) { return ending.indexOf(r) < 0; });
  all_('AgentFile').forEach(function (x) {
    if (!x || x.userId !== u.id || (f && x.id === f.id) || x.isTest === '1') return;
    if (x.status === 'canceled' || x.status === 'terminated' || x.status === 'offboarding') return;
    obFileRoles_(x).forEach(function (r) { if (ending.indexOf(r) < 0 && keep.indexOf(r) < 0) keep.push(r); });
  });
  if (obIsOwnerUser_(u) && keep.indexOf('admin') < 0) keep.unshift('admin');
  keep = obSortOnboard_(keep);
  var stayOn = !!(obIsOwnerUser_(u) || keep.length);
  if (!(f && obIsStaff_(f))) obFlagLedTeams_(u.id);
  if (stayOn) obApplyUserRoles_(u, obLoginRoles_(keep), keep.indexOf('team_leader') >= 0);
  else if (!(f && obIsStaff_(f))) obApplyUserRoles_(u, ['agent'], false);
  else obApplyUserRoles_(u, ending.indexOf('admin') >= 0 && ending.indexOf('tc') < 0 ? ['admin'] : ['tc'], false);
  if (!stayOn && !obIsOwnerUser_(u)) {
    update_('Users', u, { active: '' });
    revokeSessions_(u.id, null);
    try { CacheService.getScriptCache().remove('pc_' + u.id); } catch (eOff) { }
  }
  return { stayOn: stayOn };
}
function obEnsureTeamLeader_(userId, teamId, actor) {
  var live = obTeamsLive_();
  if (live.some(function (t) { return String(t.leaderId) === String(userId); })) return;
  var target = teamId ? live.filter(function (t) { return String(t.id) === String(teamId); })[0] : null;
  if (target && (!target.leaderId || String(target.leaderId) === String(userId))) {
    update_('Teams', target, { leaderId: userId, updatedAt: obNow_() });
    return;
  }
  if (typeof ACTIONS.saveTeam !== 'function') fail_('Team Leader could not be saved.', 'SETUP');
  var u = get_('Users', userId);
  var who = actor && actor.id && String(actor.id) !== String(userId) ? actor : (obOwner_() || actor);
  if (!who || !who.id) fail_('Team Leader could not be saved.', 'SETUP');
  var base = String((u && (displayName_(u) || u.email)) || 'New') + ' Team';
  var nm = base, n = 2, names = {};
  live.forEach(function (t) { names[String(t.name || '').toLowerCase()] = 1; });
  while (names[nm.toLowerCase()]) { nm = base + ' ' + n; n++; }
  ACTIONS.saveTeam({ body: { name: nm, leaderId: userId, memberIds: [] }, user: who, role: 'admin' });
}
function obKeepTeamLeader_(userId, want) {
  if (!userId || (want && want.indexOf('team_leader') >= 0)) return;
  if (obUserLeadsTeam_(userId)) fail_('Reassign their team in Teams before removing Team Leader.', 'FORBIDDEN');
}
function obRolesKeptAfter_(u, f) {
  var current = u ? obReadUserRoles_(u) : [];
  var keep = obRolesAfterCancel_(f && f.rolesBefore, current, f ? obFileRoles_(f) : []);
  if (u) all_('AgentFile').forEach(function (x) {
    if (x.userId !== u.id || (f && x.id === f.id) || x.isTest === '1') return;
    if (x.status === 'canceled' || x.status === 'terminated') return;
    obFileRoles_(x).forEach(function (r) { if (keep.indexOf(r) < 0) keep.push(r); });
  });
  keep = obSortOnboard_(keep);
  if (obIsOwnerUser_(u) && keep.indexOf('admin') < 0) keep.unshift('admin');
  return keep;
}
function obRestoreLinkedUser_(u, f) {
  if (!u || !obLinked_(f)) return false;
  var keep = obRolesKeptAfter_(u, f);
  var heldBefore = obParseRoles_(f && f.rolesBefore).indexOf('team_leader') >= 0;
  var full = !obLoginWasActive_(f);
  if (full) {
    keep = keep.filter(function (r) { return r !== 'agent' && r !== 'team_leader'; });
    if (obIsOwnerUser_(u) && keep.indexOf('admin') < 0) keep.unshift('admin');
    obFlagLedTeams_(u.id);
  } else if (heldBefore && keep.indexOf('team_leader') < 0) keep.push('team_leader');
  else if (!heldBefore && keep.indexOf('team_leader') < 0) obFlagLedTeams_(u.id);
  keep = obSortOnboard_(keep);
  obApplyUserRoles_(u, obLoginRoles_(keep), keep.indexOf('team_leader') >= 0);
  return true;
}
function obDisableRehire_(u, f) {
  if (!u || obIsOwnerUser_(u) || !obLinked_(f) || obLoginWasActive_(f)) return false;
  update_('Users', u, { active: '' });
  revokeSessions_(u.id, null);
  try { CacheService.getScriptCache().remove('pc_' + u.id); } catch (eOff) { }
  if (!obIsTest_(f)) { obRemoveShares_(f, u, false); obUnshareBotSetupDoc_([f.email, u && u.email], false); }
  return true;
}
function obApplyAccessRank_(ctx) {
  if (!ctx || !ctx.user) return;
  var held = obWithLed_(ctx.user, obReadUserRoles_(ctx.user));
  if (obIsOwnerUser_(ctx.user) && held.indexOf('admin') < 0) held = ['admin'].concat(held);
  if (held.indexOf('admin') >= 0 || obIsOwnerUser_(ctx.user)) { ctx.role = 'admin'; return; }
  if (ctx.role === 'tc' && held.indexOf('tc') >= 0) return;
  if (held.indexOf('team_leader') >= 0 || held.indexOf('agent') >= 0) ctx.role = 'agent';
  else if (held.indexOf('tc') >= 0) ctx.role = 'tc';
}
function obIsOwner_(ctx) { return !!(ctx && ctx.user && ctx.user.owner === '1'); }
var OB_INTAKE_KEYS = ['middleName', 'suffix', 'phone', 'birthDate', 'shirtSize', 'mailingAddress', 'mailingCity', 'mailingState', 'mailingZip',
  'dre', 'licenseType', 'licenseExp', 'otherNames', 'mlsId', 'board', 'emergencyFirst', 'emergencyLast', 'emergencyRelation',
  'emergencyPhone', 'emergencyEmail', 'drivesClients', 'insCarrier', 'insPolicy', 'insExpires', 'taxClass', 'businessName',
  'title', 'bio', 'languages', 'photoUrl', 'photoFileId'];
var OB_TAX_CLASSES = ['individual', 'llc_c', 'llc_s', 'llc_p', 's_corp', 'c_corp'];
var OB_SOCIAL_KEYS = ['instagram', 'tiktok', 'facebook', 'x', 'linkedin', 'youtube', 'zillow', 'website'];

/* ------------------------------ registration ------------------------------ */
PUBLIC_ACTIONS.obSignedHook = true;
PUBLIC_ACTIONS.obIntakeTokenHook = true; PUBLIC_ACTIONS.obPacketSource = true; PUBLIC_ACTIONS.obPacketLinked = true; PUBLIC_ACTIONS.obAgentSigned = true;   // E-Sign server only (HMAC)
PUBLIC_ACTIONS.obIntakeGet = true; PUBLIC_ACTIONS.obIntakeSave = true; PUBLIC_ACTIONS.obIntakeUpload = true; PUBLIC_ACTIONS.obIntakeHeadshot = true; PUBLIC_ACTIONS.obIntakePacketSource = true;   // invite-token intake, no login
PUBLIC_ACTIONS.obIntakeExhibitKit = true; PUBLIC_ACTIONS.obIntakeSignMeta = true; PUBLIC_ACTIONS.obIntakeStamp = true;
['obList', 'obGet', 'obStart', 'obSaveAdmin', 'obExhibitB', 'obPacketData', 'obPacketSent', 'obVerifyLicense', 'obConfirmDre',
  'obOffboard', 'obChecklist', 'obCancel', 'obReferrals', 'obPurgeTest', 'obResendInvite', 'obTeams', 'obTeamAdd', 'obSendDreReminder'].forEach(function (a) { ADMIN_ACTIONS[a] = true; });
READ_ACTIONS.obTeams = true; READ_ACTIONS.obList = true; READ_ACTIONS.obGet = true; READ_ACTIONS.obReferrals = true; READ_ACTIONS.obMine = true; READ_ACTIONS.profileGet = true;

(function () {
  var basePing = ACTIONS.ping;
  ACTIONS.ping = function (ctx) { var r = basePing(ctx); r.version = TC.VERSION; r.features = (r.features || []).concat(['onboarding', 'profile_editor', 'email_change', 'dre_transfer_reminder']); return r; };
})();

/* ------------------------------ helpers ------------------------------ */
function obNow_() { return new Date().toISOString(); }
function obLine_(v, max) { return String(v === null || v === undefined ? '' : v).replace(/[\u0000-\u001f\u007f<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max || 200); }
function obText_(v, max) { return String(v === null || v === undefined ? '' : v).replace(/\r\n?/g, '\n').replace(/[\u0000-\u0009\u000b-\u001f\u007f<>]/g, ' ').trim().slice(0, max || 3000); }
function obBlank_(v) { return String(v == null ? '' : v).replace(/\s/g, '') === ''; }
/* PROFILE_SOCIAL_START */
var OB_SOCIAL_RESERVED_ = {
  instagram: { p: 1, reel: 1, reels: 1, stories: 1, explore: 1, accounts: 1, direct: 1 },
  facebook: { watch: 1, share: 1, sharer: 1, groups: 1, pages: 1, photo: 1, photos: 1, dialog: 1, login: 1, help: 1, privacy: 1, marketplace: 1, gaming: 1, stories: 1, reel: 1, reels: 1, profile: 1 },
  x: { home: 1, share: 1, intent: 1, search: 1, i: 1, hashtag: 1, explore: 1, settings: 1, messages: 1, compose: 1 },
  tiktok: { t: 1, share: 1, login: 1, explore: 1, following: 1, live: 1 },
  youtube: { watch: 1, playlist: 1, shorts: 1, embed: 1, feed: 1, results: 1, premium: 1, account: 1, redirect: 1 },
  linkedin: { feed: 1, login: 1, signup: 1, jobs: 1, school: 1, messaging: 1, search: 1 },
  zillow: { homes: 1, professionals: 1, mortgage: 1, rentals: 1, homedetails: 1 }
};
function obHttpsPass_(raw) {
  var s = String(raw == null ? '' : raw).trim();
  if (!/^https:\/\/[^\s<>"']+$/i.test(s)) return '';
  var host = s.replace(/^https:\/\//i, '').split(/[/?#]/)[0].split(':')[0];
  if (!host || host.indexOf('@') >= 0 || host.indexOf('.') < 0 || !/^[a-z0-9.-]+$/i.test(host)) return '';
  return s;
}
function obSocialHandleOk_(key, handle) {
  if (!handle || /\s/.test(handle) || handle.length > 100) return false;
  if (key === 'instagram') return /^[A-Za-z0-9._]{1,30}$/.test(handle) && !/^\.+$/.test(handle);
  if (key === 'x') return /^[A-Za-z0-9_]{1,15}$/.test(handle);
  if (key === 'tiktok') return /^[A-Za-z0-9._]{1,24}$/.test(handle);
  if (key === 'youtube') return /^[A-Za-z0-9._-]{3,30}$/.test(handle);
  if (key === 'facebook') return /^[A-Za-z0-9.]{1,50}$/.test(handle);
  if (key === 'linkedin') return /^[A-Za-z0-9-]{3,100}$/.test(handle);
  if (key === 'zillow') return /^[A-Za-z0-9._-]{2,80}$/.test(handle);
  return false;
}
function obWebsiteUrl_(original) {
  var s = String(original || '').trim();
  if (!s || (/^@/.test(s) && s.indexOf('.') < 0)) return '';
  var pass = obHttpsPass_(s);
  if (pass) return pass;
  if (/^http:\/\//i.test(s)) return obHttpsPass_('https://' + s.replace(/^http:\/\//i, ''));
  var bare = s.replace(/^\/+/, '');
  if (/^[a-z0-9][a-z0-9.-]*\.[a-z]{2,}([\/?#][^\s]*)?$/i.test(bare)) return obHttpsPass_('https://' + bare);
  return '';
}
/** Canonical https profile URL. A value that is not a handle or a platform URL is kept only when it is already https. */
function obSocialUrl_(platform, raw) {
  var key = String(platform || '').toLowerCase();
  if (key === 'twitter') key = 'x';
  var original = obLine_(raw, 500);
  if (!original) return '';
  if (key === 'website') return obWebsiteUrl_(original);
  if (OB_SOCIAL_KEYS.indexOf(key) < 0) return obHttpsPass_(original);
  var pass = obHttpsPass_(original);
  var work = original.replace(/^https?:\/\/@+/i, '').replace(/^@+/, '');
  work = work.replace(/^https?:\/\//i, '').replace(/^www\./i, '').split('#')[0];
  if (key === 'facebook') {
    var fbid = original.match(/[?&]id=(\d+)/i);
    if (fbid && /facebook\.com|fb\.com/i.test(original)) return 'https://www.facebook.com/profile.php?id=' + fbid[1];
  }
  if (key === 'youtube' && /youtu\.be\//i.test(original)) {
    var shortId = work.match(/youtu\.be\/([A-Za-z0-9_-]+)/i);
    if (shortId) return 'https://youtu.be/' + shortId[1];
  }
  if (key === 'youtube') {
    var ypath = work.match(/(?:^|youtube\.com\/|m\.youtube\.com\/)(channel\/[A-Za-z0-9_-]+|c\/[A-Za-z0-9._-]+|user\/[A-Za-z0-9._-]+)/i);
    if (!ypath && /^(channel|c|user)\//i.test(work)) ypath = work.match(/^((?:channel|c|user)\/[A-Za-z0-9._-]+)/i);
    if (ypath) return 'https://www.youtube.com/' + ypath[1].replace(/\/$/, '');
    var yat = work.match(/(?:^|youtube\.com\/)@([A-Za-z0-9._-]{3,30})/i);
    if (yat && obSocialHandleOk_('youtube', yat[1])) return 'https://www.youtube.com/@' + yat[1];
  }
  if (key === 'linkedin') {
    var li = work.match(/(?:linkedin\.com\/)?(in|company|pub)\/([A-Za-z0-9%-]+)/i);
    if (li && obSocialHandleOk_('linkedin', li[2])) return 'https://www.linkedin.com/' + li[1].toLowerCase() + '/' + li[2] + '/';
  }
  if (key === 'zillow') {
    var z = work.match(/(?:zillow\.com\/)?profile\/([A-Za-z0-9._-]+)/i);
    if (z && obSocialHandleOk_('zillow', z[1])) return 'https://www.zillow.com/profile/' + z[1];
  }
  var hosts = {
    instagram: 'instagram\\.com',
    facebook: 'facebook\\.com|fb\\.com|fb\\.me|m\\.facebook\\.com',
    x: 'x\\.com|twitter\\.com|mobile\\.twitter\\.com',
    tiktok: 'tiktok\\.com',
    youtube: 'youtube\\.com|m\\.youtube\\.com',
    linkedin: 'linkedin\\.com',
    zillow: 'zillow\\.com'
  };
  var handle = '', hm = work.match(new RegExp('(?:' + hosts[key] + ')/@?([^/?#\\s]+)', 'i'));
  if (hm) handle = hm[1];
  else if (work.indexOf('/') < 0 && work.indexOf('?') < 0 && work.indexOf(' ') < 0) handle = work;
  handle = String(handle || '').replace(/^@+/, '').replace(/\/+$/, '');
  var reserved = OB_SOCIAL_RESERVED_[key] || {};
  if (handle && !reserved[handle.toLowerCase()] && obSocialHandleOk_(key, handle)) {
    if (key === 'instagram') return 'https://www.instagram.com/' + handle + '/';
    if (key === 'facebook') return 'https://www.facebook.com/' + handle;
    if (key === 'x') return 'https://x.com/' + handle;
    if (key === 'tiktok') return 'https://www.tiktok.com/@' + handle;
    if (key === 'youtube') return 'https://www.youtube.com/@' + handle;
    if (key === 'linkedin') return 'https://www.linkedin.com/in/' + handle + '/';
    if (key === 'zillow') return 'https://www.zillow.com/profile/' + handle;
  }
  if (pass) return pass;
  var http = original.match(/^http:\/\/(\S+)$/i);
  if (http) { var up = obHttpsPass_('https://' + http[1]); if (up) return up; }
  return '';
}
function obHeadshot_(raw) {
  var s = obLine_(raw, 500);
  if (!s) return null;
  var https = obHttpsPass_(s);
  if (https) return { photoUrl: https };
  if (/^http:\/\//i.test(s)) { var up = obHttpsPass_('https://' + s.replace(/^http:\/\//i, '')); if (up) return { photoUrl: up }; }
  if (/^[A-Za-z0-9_-]{20,}$/.test(s)) return { photoFileId: s, photoUrl: 'https://drive.google.com/thumbnail?id=' + s + '&sz=w1000' };
  return null;
}
/* PROFILE_SOCIAL_END */
function obEsc_(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
function obMoney_(v) { var n = Number(String(v === undefined || v === null ? '' : v).replace(/[$,\s]/g, '')); return isFinite(n) ? Math.round(n * 100) / 100 : NaN; }
function obFmtMoney_(n) { n = Number(n) || 0; return '$' + n.toFixed(n % 1 ? 2 : 0).replace(/\B(?=(\d{3})+(?!\d))/g, ','); }
function obName_(f) { return [f.firstName, f.middleName, f.lastName, f.suffix].filter(function (x) { return String(x || '').trim(); }).join(' '); }
function obShortName_(f) { return [f.firstName, f.lastName].filter(Boolean).join(' '); }
function obSuffix_(v) {
  var s = obLine_(v, 10); if (!s) return '';
  var known = { jr: 'Jr', sr: 'Sr', ii: 'II', iii: 'III', iv: 'IV' }, k = s.replace(/\./g, '').toLowerCase();
  return Object.prototype.hasOwnProperty.call(known, k) ? known[k] : s;
}
/** Appends middleName and suffix on the Users row by header, after the Transaction Center columns. Does not change name, firstName or lastName. */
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
function obFile_(id) { var f = get_('AgentFile', String(id || '')); if (!f) fail_('Onboarding file not found.', 'NOT_FOUND'); return f; }
function obIsAdmin_(ctx) { return ctx.role === 'admin'; }
function obOwner_() { return all_('Users').filter(function (u) { return u.owner === '1'; })[0] || null; }
function obIsTest_(f) { return f.isTest === '1'; }
function obIsQa_(f) { return obIsTest_(f) || /@mail\.grokbot\.com$/i.test(String(f.email || '')); }   // 1.13.10: automated QA inboxes are always deletable
function obDre_(v) { var d = String(v || '').replace(/[\s-]/g, ''); if (d && !/^\d{8}$/.test(d)) fail_('The DRE license # is 8 digits (leading zeros included), e.g. 02123456.'); return d; }
function obDreUrl_(dre) { return dre ? OB.DRE_LOOKUP_URL + encodeURIComponent(dre) : ''; }
function obTeamName_(id) { if (!id) return ''; try { var t = activeTeams_().filter(function (x) { return x.id === String(id); })[0]; return t ? t.name : ''; } catch (e) { return ''; } }
function obTeamList_() { try { return activeTeams_().map(function (x) { return { id: x.id, name: x.name }; }).sort(function (a, b) { return a.name.localeCompare(b.name); }); } catch (e) { return []; } }
function obUserName_(id) { var u = id ? get_('Users', id) : null; return u ? displayName_(u) : ''; }
/** True once the agent's signature is on the packet (agent signs first). Terms are locked from then on. */
function obTermsLocked_(f) { return !!f.agentSignedAt || ['signed', 'active', 'offboarding', 'terminated', 'canceled'].indexOf(f.status) >= 0; }
function obDate_(v) { var s = String(v || '').trim(); if (!s) return ''; if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) fail_('Use a date like 2026-12-31.'); return s; }
function obCanSeeFile_(ctx, f) { return obIsAdmin_(ctx) || (f.userId && f.userId === ctx.user.id); }

/** True when this recipient may receive an onboarding email. A test file only ever mails the owner address.
 *  allowCsv is Script Property OB_MAIL_ALLOWLIST (comma or whitespace list); an empty list does not restrict. */
function obMailAllowed_(f, to, ownerEmail, allowCsv) {
  to = String(to || '').trim().toLowerCase();
  if (!to) return false;
  var owner = String(ownerEmail || '').trim().toLowerCase();
  var allow = String(allowCsv || '').toLowerCase().split(/[,\s]+/).filter(String);
  if (f && f.isTest === '1' && to !== owner) return false;
  if (allow.length && allow.indexOf(to) < 0) return false;
  return true;
}
/** Every onboarding email goes through here. Script Property OB_MAIL_ALLOWLIST (comma list) limits recipients while testing;
 *  a test file only ever mails the owner address. Returns true when sent. Display name is always ENESMA Realty. */
function obMail_(f, to, subject, html, text) {
  to = String(to || '').trim().toLowerCase();
  var owner = (obOwner_() || {}).email || TC.OWNER_EMAIL;
  var allowCsv = String(props_().getProperty('OB_MAIL_ALLOWLIST') || '');
  if (!obMailAllowed_(f, to, owner, allowCsv)) {
    if (to) audit_('ob_mail_skipped', '', '', { to: to, subject: subject, file: f ? f.id : '' });
    return false;
  }
  MailApp.sendEmail({ to: to, subject: subject, htmlBody: html, body: text || subject, name: 'ENESMA Realty' });
  audit_('ob_mail_sent', '', '', { to: to, subject: subject, file: f ? f.id : '' });
  return true;
}
function obMailHtml_(heading, inner, logoSrc, noFooter) {
  logoSrc = logoSrc || 'https://app.enesmarealty.com/hub/assets/logo-red.png';
  var headHtml = heading ? '<h2 style="font-size:19px;margin:10px 0 12px">' + heading + '</h2>' : '';
  return '<div style="background:#000007;padding:28px 12px;font-family:Helvetica,Arial,sans-serif"><div style="max-width:520px;margin:0 auto;background:#FBFBFB;border-radius:14px;overflow:hidden">' +
    '<div style="height:4px;background:#D5BE87;background-image:linear-gradient(90deg, #EAD59E, #D5BE87)"></div>' +
    '<div style="padding:26px 28px 6px;text-align:center"><img src="' + logoSrc + '" width="200" alt="ENESMA Realty" style="width:200px;max-width:70%;height:auto;border:0"></div>' +
    '<div style="padding:6px 28px 28px;color:#000007;font-size:15px;line-height:1.55">' + headHtml + inner +
    (noFooter ? '' : '<p style="font-size:12px;color:#5a5a60;margin-top:24px">ENESMA Realty · DRE# ' + OB.BROKER.corpDre + '</p>') + '</div></div></div>';
}
function obBtn_(href, label) { return '<p style="margin:18px 0">' + obBrandBtn_(href, label, 'red') + '</p>'; }
/** Email-safe, equal-width stacked buttons (red or gold). Outlook gets a VML fallback; everyone else gets a padded table cell. */
function obBrandBtn_(href, label, kind) {
  href = String(href || ''); label = obEsc_(label);
  var gold = kind === 'gold';
  var bg = gold ? '#D5BE87' : '#B5121B', fg = gold ? '#000007' : '#ffffff', stroke = gold ? '#C4A96A' : '#8E0E16';
  var grad = gold ? 'linear-gradient(90deg, #EAD59E, #D5BE87)' : 'linear-gradient(90deg, #EF0207, #9A0007)';
  var g1 = gold ? '#EAD59E' : '#EF0207', g2 = gold ? '#D5BE87' : '#9A0007';
  return '<table role="presentation" cellspacing="0" cellpadding="0" border="0" width="100%" style="border-collapse:collapse;margin:0;width:100%"><tr><td align="center">' +
    '<table role="presentation" cellspacing="0" cellpadding="0" border="0" width="100%" style="border-collapse:collapse;width:100%;max-width:360px"><tr>' +
    '<td align="center" bgcolor="' + bg + '" style="background-color:' + bg + ';background-image:' + grad + ';border:1px solid ' + stroke + ';border-radius:8px;mso-padding-alt:14px 24px">' +
    '<!--[if mso]><v:roundrect xmlns:v="urn:schemas-microsoft-com:vml" xmlns:w="urn:schemas-microsoft-com:office:word" href="' + href + '" style="height:48px;v-text-anchor:middle;width:360px;" arcsize="17%" strokecolor="' + stroke + '" fill="t" fillcolor="' + bg + '"><v:fill type="gradient" color="' + g1 + '" color2="' + g2 + '" angle="0"/><w:anchorlock/><center style="color:' + fg + ';font-family:Helvetica,Arial,sans-serif;font-size:16px;font-weight:bold;">' + label + '</center></v:roundrect><![endif]-->' +
    '<!--[if !mso]><!-- --><a href="' + href + '" target="_blank" style="display:block;background-color:' + bg + ';background-image:' + grad + ';color:' + fg + ';font-family:Helvetica,Arial,sans-serif;font-size:16px;font-weight:700;line-height:20px;text-align:center;text-decoration:none;padding:14px 24px;border-radius:8px;mso-hide:all">' + label + '</a><!--<![endif]-->' +
    '</td></tr></table></td></tr></table>';
}
function obBtnCaption_(text) {
  return '<p style="margin:10px 0 0;padding:0 8px;color:#5a5a60;font-size:13px;line-height:1.45;text-align:center">' + text + '</p>';
}
function obWelcomeCta_(href, label, kind, caption) {
  return '<div style="margin:0 0 28px 0">' + obBrandBtn_(href, label, kind) + obBtnCaption_(caption) + '</div>';
}
/** Section heading with the official ENESMA gold gradient underline (Hub --gold: #EAD59E → #D5BE87). Solid #D5BE87 is the Outlook fallback. */
function obSectionHead_(title) {
  return '<table role="presentation" cellspacing="0" cellpadding="0" border="0" width="100%" style="border-collapse:collapse;margin:0 0 8px"><tr><td style="padding:0 0 10px">' +
    '<p style="margin:0;font-size:16px;font-weight:700;letter-spacing:0.02em;color:#000007">' + title + '</p></td></tr>' +
    '<tr><td style="height:2px;line-height:2px;font-size:0;background-color:#D5BE87;background-image:linear-gradient(90deg, #EAD59E, #D5BE87)">&nbsp;</td></tr></table>';
}
/** The DRE eLicensing steps shared by the welcome email and the agent transfer reminder. */
function obDreLicenseInner_() {
  return '<p style="margin:0 0 16px">Update your responsible broker to ENESMA in DRE eLicensing:</p>' +
    '<div style="margin:0 0 22px">' + obBrandBtn_(OB.ELICENSING_URL, 'Open DRE eLicensing', 'red') + '</div>' +
    '<ol style="margin:0 0 20px;padding-left:22px;line-height:1.6">' +
    '<li style="margin:0 0 8px">Sign in to <a href="' + OB.ELICENSING_URL + '" style="color:#B5121B">eLicensing</a>.</li>' +
    '<li style="margin:0 0 8px">Choose <b>Change Responsible Broker</b>.</li>' +
    '<li style="margin:0 0 8px">Choose <b>Yes</b> to change your broker.</li>' +
    '<li style="margin:0 0 8px">Enter license number <b>02452262</b> and choose <b>Display Broker Information</b>. Select the ENESMA corporation license.</li>' +
    '<li style="margin:0 0 8px">Choose <b>Save Broker Information</b>.</li>' +
    '</ol>' +
    '<p style="margin:0">Once you submit, your responsible broker will certify your transfer request.</p>';
}
function obDreLicenseBlock_(heading) {
  return obSectionHead_(heading) + '<div style="padding:18px 0 0">' + obDreLicenseInner_() + '</div>';
}
function obDreLicenseText_(heading) {
  return [heading,
    'Update your responsible broker to ENESMA in DRE eLicensing:',
    OB.ELICENSING_URL,
    '1. Sign in to eLicensing.',
    '2. Choose Change Responsible Broker.',
    '3. Choose Yes to change your broker.',
    '4. Enter license number 02452262 and choose Display Broker Information. Select the ENESMA corporation license.',
    '5. Choose Save Broker Information.',
    'Once you submit, your responsible broker will certify your transfer request.'].join('\n');
}

/** Share the Agent Bot Setup Script as Viewer with the new agent's email, with no Google notification.
 *  Test onboardings never share, even with the owner's address. Never changes General access (must stay Restricted). */
function obShareBotSetupDoc_(f) {
  if (obIsTest_(f)) return { shared: false, skipped: 'test' };
  var email = String(f.email || '').trim().toLowerCase();
  if (!email || email.indexOf('@') < 0) return { shared: false, skipped: 'no-email' };
  var fileId = OB.BOT_SETUP_DOC_ID, res;
  try {
    res = obDrivePermissionCreate_(fileId, email);
    if (res.ok) { audit_('ob_bot_setup_shared', '', '', { file: f.id, email: email, already: !!res.already }); return { shared: true, already: !!res.already }; }
    audit_('ob_bot_setup_share_failed', '', '', { file: f.id, email: email, code: res.code || '', error: res.error || '' });
    return { shared: false, error: true, code: res.code, detail: res.error };
  } catch (e) {
    audit_('ob_bot_setup_share_failed', '', '', { file: f.id, email: email, error: e.message });
    return { shared: false, error: true, detail: e.message };
  }
}
/** Drive API permissions.create with sendNotificationEmail=false. Prefers the Advanced Drive service when enabled; otherwise UrlFetchApp + the script OAuth token. Does not call setSharing. */
function obDrivePermissionCreate_(fileId, email) {
  var resource = { role: 'reader', type: 'user', emailAddress: email };
  if (typeof Drive !== 'undefined' && Drive.Permissions) {
    try {
      if (Drive.Permissions.create) Drive.Permissions.create(resource, fileId, { sendNotificationEmail: false, supportsAllDrives: true });
      else if (Drive.Permissions.insert) Drive.Permissions.insert({ role: 'reader', type: 'user', value: email }, fileId, { sendNotificationEmail: false, supportsTeamDrives: true });
      else throw new Error('no create');
      return { ok: true };
    } catch (e) {
      if (/already|exists|duplicate|already has/i.test(e.message || '')) return { ok: true, already: true };
      // fall through to REST
    }
  }
  var url = 'https://www.googleapis.com/drive/v3/files/' + encodeURIComponent(fileId) + '/permissions?sendNotificationEmail=false&supportsAllDrives=true';
  var resp = UrlFetchApp.fetch(url, { method: 'post', contentType: 'application/json', headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() }, payload: JSON.stringify(resource), muteHttpExceptions: true });
  var code = resp.getResponseCode(), text = resp.getContentText() || '';
  if (code >= 200 && code < 300) return { ok: true };
  if (code === 409 || /already|exists|duplicate/i.test(text)) return { ok: true, already: true };
  return { ok: false, code: code, error: text.slice(0, 300) };
}
/** Remove Viewer access to the setup script for every known agent email. Test path is a dry run and never touches the live doc. */
function obUnshareBotSetupDoc_(emails, test) {
  var list = [];
  (emails || []).forEach(function (e) { e = String(e || '').trim().toLowerCase(); if (e && list.indexOf(e) < 0) list.push(e); });
  if (!list.length) return { step: 'botSetupDoc', text: 'No email to remove from the setup script.' };
  if (test) return { step: 'botSetupDoc', dryRun: true, text: 'Would remove Viewer access to the ENESMA Agent Bot Setup Script for ' + list.join(', ') + ' (test path does not share this doc).' };
  var removed = [];
  list.forEach(function (email) {
    try { DriveApp.getFileById(OB.BOT_SETUP_DOC_ID).removeViewer(email); removed.push(email); } catch (e) { }
  });
  audit_('ob_bot_setup_unshared', '', '', { emails: removed });
  return { step: 'botSetupDoc', text: 'Removed Viewer access to the ENESMA Agent Bot Setup Script for ' + (removed.length ? removed.join(', ') : list.join(', ')) + '.' };
}

function obWelcomeHtml_(f) {
  var first = obEsc_(f.firstName || 'there');
  var inner =
    '<p style="margin:0 0 28px">Your agreement packet is complete. Here is everything you need to get started.</p>' +
    obSectionHead_('Getting started') +
    '<div style="padding:22px 0 0">' +
    '<p style="margin:0 0 14px;font-size:15px;font-weight:700;color:#000007">1. Set up your Agent Hub password</p>' +
    '<div style="margin:0 0 18px">' + obBrandBtn_(OB.HUB_URL, 'Set Up Your Password', 'red') + '</div>' +
    '<ol style="margin:0 0 28px;padding-left:22px;line-height:1.6">' +
    '<li style="margin:0 0 8px">Open the Agent Hub.</li>' +
    '<li style="margin:0 0 8px">Choose <b>First time or forgot password?</b></li>' +
    '<li style="margin:0 0 8px">Enter your <b>Email</b> (<b>' + obEsc_(f.email) + '</b>) and choose <b>Email me a code</b>.</li>' +
    '<li style="margin:0 0 8px">Enter the <b>Code</b> we email you. It expires in 15 minutes.</li>' +
    '<li style="margin:0">Enter your <b>New password</b> and <b>Repeat new password</b>, then choose <b>Save password and sign in</b>.</li>' +
    '</ol>' +
    '</div>' +
    obSectionHead_('Tutorials') +
    '<div style="padding:22px 0 8px">' +
    obWelcomeCta_(OB.HUB_TUTORIAL_URL, 'Watch the Agent Hub Tutorial', 'red', 'A short walkthrough of the Agent Hub, from sign-in to everyday tools.') +
    obWelcomeCta_(OB.BOT_SETUP_DOC_URL, 'Grok Bot Setup Script', 'gold', 'Your private setup guide for the ENESMA Agent Bot, shared only with you.') +
    '</div>' +
    '<p style="margin:8px 0 22px;font-size:15px;line-height:1.55">Use the same email and password on every ENESMA platform:</p>' +
    '<ul style="margin:0 0 28px;padding-left:18px;line-height:1.6">' +
    '<li><a href="' + OB.HUB_URL + '" style="color:#B5121B;font-weight:700">Agent Hub</a></li>' +
    '<li><a href="https://app.enesmarealty.com/transactions/" style="color:#B5121B;font-weight:700">Transaction Center</a></li>' +
    '<li><a href="' + OB.ESIGN_URL + '" style="color:#B5121B;font-weight:700">E-Sign</a></li>' +
    '<li><a href="' + OB.APPS_URL + '" style="color:#B5121B;font-weight:700">Phone apps</a></li>' +
    '<li><a href="' + OB.MANUAL_DOC_URL + '" style="color:#B5121B;font-weight:700">Policies &amp; Procedures Manual</a></li></ul>' +
    '<p style="margin:0 0 28px">Next: update your profile (photo, bio, social links) from your name at the top right of the Agent Hub, and book your orientation with the broker within 30 days of your effective date.</p>' +
    obDreLicenseBlock_('Update your DRE license');
  return obMailHtml_('Congratulations &amp; welcome to ENESMA Realty, ' + first + '!', inner, 'https://app.enesmarealty.com/hub/assets/logo-black.png');
}
function obWelcomeText_(f) {
  return [
    'Welcome to ENESMA Realty, ' + (f.firstName || '') + '.',
    '',
    'Getting started',
    '1. Set up your Agent Hub password',
    'Set Up Your Password: ' + OB.HUB_URL,
    '1. Open the Agent Hub.',
    '2. Choose First time or forgot password?',
    '3. Enter your Email (' + f.email + ') and choose Email me a code.',
    '4. Enter the Code we email you. It expires in 15 minutes.',
    '5. Enter your New password and Repeat new password, then choose Save password and sign in.',
    '',
    'Tutorials',
    'Watch the Agent Hub Tutorial: ' + OB.HUB_TUTORIAL_URL,
    'Grok Bot Setup Script (shared only with you): ' + OB.BOT_SETUP_DOC_URL,
    '',
    'Use the same email and password on every ENESMA platform:',
    'Agent Hub: ' + OB.HUB_URL,
    'Transaction Center: https://app.enesmarealty.com/transactions/',
    'E-Sign: ' + OB.ESIGN_URL,
    'Phone apps: ' + OB.APPS_URL,
    'Policies & Procedures Manual: ' + OB.MANUAL_DOC_URL,
    '',
    obDreLicenseText_('Update your DRE license')
  ].join('\n');
}
var OB_DRE_REMIND_DISREGARD_ = 'If you\'ve already transferred your license, please disregard this email.';
function obDreRemindGreeting_(f, esc) {
  var first = String((f && f.firstName) || '').trim() || 'there';
  return 'Hi ' + (esc ? obEsc_(first) : first) + ', this is a friendly reminder to transfer your license in the DRE via eLicensing.';
}
function obDreTransferReminderHtml_(f) {
  var inner = '<p style="margin:0 0 14px">' + obDreRemindGreeting_(f, true) + '</p>' +
    '<p style="margin:0 0 22px">' + OB_DRE_REMIND_DISREGARD_ + '</p>' +
    obDreLicenseBlock_('Instructions');
  return obMailHtml_('', inner);
}
function obDreTransferReminderText_(f) {
  return [obDreRemindGreeting_(f, false), '', OB_DRE_REMIND_DISREGARD_, '', obDreLicenseText_('Instructions'), '', 'ENESMA Realty · DRE# ' + OB.BROKER.corpDre].join('\n');
}
/** Pacific hour is inside the daytime window. 7:00 AM sends; 7:00 PM does not. Never 7:00 PM through 6:59 AM. */
function obDreRemindHourOk_(hour) {
  hour = Number(hour);
  return hour >= 7 && hour < 19;
}
function obDreDaySpan_(fromDay, toDay) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(fromDay || '')) || !/^\d{4}-\d{2}-\d{2}$/.test(String(toDay || ''))) return null;
  return Math.round((new Date(toDay + 'T12:00:00Z') - new Date(fromDay + 'T12:00:00Z')) / 864e5);
}
function obDreSlotSent_(mark, slot) {
  return new RegExp('(^| )' + slot + '( |$)').test(String(mark || ''));
}
/** Whether today's 7 AM run should mail this agent. One send, on day 5 only. Blank dreTransferRemind means the welcome predates this version. */
function obDreAgentReminderDecision_(f, today, hour, welcomeDay) {
  f = f || {};
  var status = String(f.status || '');
  if (f.dreConfirmedAt || status === 'active') return { send: false, reason: 'affiliated' };
  if (['offboarding', 'terminated', 'canceled', 'cancelled'].indexOf(status) >= 0) return { send: false, reason: 'closed' };
  if (status !== 'signed') return { send: false, reason: 'status' };
  var mark = String(f.dreTransferRemind || '');
  if (mark.indexOf('open') !== 0) return { send: false, reason: 'ineligible' };
  if (!obDreRemindHourOk_(hour)) return { send: false, reason: 'quiet' };
  var span = obDreDaySpan_(welcomeDay, today);
  if (span === null) return { send: false, reason: 'date' };
  var days = OB.DRE_AGENT_REMIND_DAYS || [5];
  if (days.length !== 1 || days[0] !== 5 || span !== 5) return { send: false, reason: 'not-due', span: span };
  if (obDreSlotSent_(mark, '5')) return { send: false, reason: 'duplicate', span: span };
  var next = mark.replace(/\s+/g, ' ').trim();
  if (!obDreSlotSent_(next, '5')) next = (next + ' 5').trim();
  return { send: true, slot: '5', next: next, span: span };
}
function obDreRemindHourNow_() {
  return Number(Utilities.formatDate(new Date(), 'America/Los_Angeles', 'H'));
}
/** Sends the agent reminder through obMail_ (test files only reach the owner; sender name is ENESMA Realty). */
function obSendDreTransferReminder_(f) {
  if (!f || !obDreRemindHourOk_(obDreRemindHourNow_())) return false;
  return obMail_(f, f.email, OB.DRE_REMIND_SUBJECT, obDreTransferReminderHtml_(f), obDreTransferReminderText_(f));
}
function obEnsureDreRemindCol_() {
  try {
    var sh = sheet_('AgentFile');
    if (!sh) return;
    var last = Math.max(1, sh.getLastColumn()), head = sh.getRange(1, 1, 1, last).getValues()[0], i;
    for (i = 0; i < head.length; i++) if (String(head[i] || '') === 'dreTransferRemind') return;
    var c = last + 1;
    if (sh.getMaxColumns() < c) sh.insertColumnsAfter(sh.getMaxColumns(), c - sh.getMaxColumns());
    sh.getRange(1, c).setValue('dreTransferRemind');
  } catch (e) { console.error('obEnsureDreRemindCol_ ' + (e && e.message || e)); }
}
/** Admin-only. Immediate reminder for a test onboarding, so the copy can be checked without waiting for day 5. */
ACTIONS.obSendDreReminder = function (ctx) {
  var f = obFile_(ctx.body.id);
  if (!obIsTest_(f)) fail_('Only a test onboarding can send this reminder immediately.', 'FORBIDDEN');
  var owner = String((obOwner_() || {}).email || TC.OWNER_EMAIL || '').toLowerCase();
  if (String(f.email || '').toLowerCase() !== owner) fail_('A test onboarding can only email the owner.', 'FORBIDDEN');
  if (f.dreConfirmedAt || ['active', 'offboarding', 'terminated', 'canceled', 'cancelled'].indexOf(f.status) >= 0) fail_('This onboarding is no longer waiting on a DRE transfer.', 'FORBIDDEN');
  if (!obDreRemindHourOk_(obDreRemindHourNow_())) fail_('DRE transfer reminders go out only between 7:00 AM and 7:00 PM Pacific.', 'QUIET');
  var ok = obSendDreTransferReminder_(f);
  return { sent: !!ok, to: owner, subject: OB.DRE_REMIND_SUBJECT };
};
/** Editor helper. No id: one sample to the owner only. With an id: that test row only, and only if its email is the owner. */
function obSendDreReminderTest(id) {
  var owner = String((obOwner_() || {}).email || TC.OWNER_EMAIL || '').toLowerCase();
  if (id) {
    var f = get_('AgentFile', String(id));
    if (!f || f.isTest !== '1') return { sent: false, reason: 'not-test' };
    if (String(f.email || '').toLowerCase() !== owner) return { sent: false, reason: 'test-email' };
    if (f.dreConfirmedAt || ['active', 'offboarding', 'terminated', 'canceled', 'cancelled'].indexOf(f.status) >= 0) return { sent: false, reason: 'done' };
    return { sent: !!obSendDreTransferReminder_(f), to: owner, subject: OB.DRE_REMIND_SUBJECT };
  }
  var sample = { id: 'OBDRETEST', isTest: '1', firstName: 'Enrique', email: owner, status: 'signed', dreTransferRemind: 'open' };
  return { sent: !!obSendDreTransferReminder_(sample), to: owner, subject: OB.DRE_REMIND_SUBJECT };
}

/* ------------------------------ folders (owner-only) ------------------------------ */
function obAgentsRoot_() { return DriveApp.getFolderById(OB.AGENTS_FOLDER_ID); }
function obFolders_(f) {
  if (f.folderId && folderById_(f.folderId) && f.signatureFolderId) return;
  var root = obAgentsRoot_();
  if (obIsTest_(f)) root = childFolder_(root, '_Test');
  var name = (safeName_(obShortName_(f)) || f.id); if (obIsTest_(f) && name.indexOf('(TEST)') < 0) name += ' (TEST)';
  var home = folderById_(f.folderId) || childFolder_(root, name);
  var mk = childFolder_(home, 'Marketing');
  update_('AgentFile', f, { folderId: home.getId(), agreementsFolderId: childFolder_(home, 'Agreements').getId(),
    licensingFolderId: childFolder_(home, 'Licensing & Insurance').getId(), marketingFolderId: mk.getId(),
    photosFolderId: childFolder_(mk, 'Photos').getId(), signatureFolderId: childFolder_(mk, 'Email Signature').getId(), updatedAt: obNow_() });
}

/* ------------------------------ output ------------------------------ */
function obAccountRoles_(f) {
  var list = obFileRoles_(f);
  if (f && !obIsTest_(f) && f.userId) {
    try {
      var u = get_('Users', f.userId);
      if (u) {
        list = obWithLed_(u, obReadUserRoles_(u));
        if (obIsOwnerUser_(u) && list.indexOf('admin') < 0) list.unshift('admin');
      }
    } catch (e1) { }
  }
  return obSortOnboard_(list);
}
function obShownFileRoles_(f) {
  var fileRoles = obFileRoles_(f), held = obAccountRoles_(f);
  if (f && f.userId && !obIsTest_(f)) fileRoles = fileRoles.filter(function (r) { return held.indexOf(r) >= 0; });
  return obSortOnboard_(fileRoles);
}
function obDirectory_() {
  return all_('Users').filter(function (u) {
    if (!u || (u.active !== '1' && !obIsOwnerUser_(u))) return false;
    return obIsOwnerUser_(u) || obReadUserRoles_(u).indexOf('admin') >= 0;
  }).map(function (u) {
    var roles = obWithLed_(u, obReadUserRoles_(u));
    if (obIsOwnerUser_(u) && roles.indexOf('admin') < 0) roles.unshift('admin');
    return { id: u.id, name: displayName_(u), email: String(u.email || '').toLowerCase(), roles: obSortOnboard_(roles), owner: obIsOwnerUser_(u) };
  });
}
function obOut_(f, full) {
  var fileRoles = obShownFileRoles_(f), accountRoles = obAccountRoles_(f), ownerAccount = false;
  if (f && f.userId && !obIsTest_(f)) { try { ownerAccount = obIsOwnerUser_(get_('Users', f.userId)); } catch (eOwn) { ownerAccount = false; } }
  var o = { id: f.id, userId: f.userId, status: f.status, statusLabel: OB_STATUS[f.status] || f.status, isTest: obIsTest_(f), qa: obIsQa_(f), owner: ownerAccount, linkedExisting: obLinked_(f),
    role: obRoleOf_(f), roles: fileRoles, accountRoles: accountRoles, roleLabel: obRoleLabel_(accountRoles), staff: obIsStaff_(f), loginWasActive: obLoginWasActive_(f),
    agentType: f.agentType || 'individual', teamId: f.teamId || '', teamRole: f.teamRole || '',
    name: obName_(f), displayName: obShortName_(f), firstName: f.firstName, middleName: f.middleName, lastName: f.lastName, suffix: f.suffix, email: f.email,
    planMode: f.planMode || 'standard', splitPct: f.splitPct, capBase: f.capBase, capEffective: f.capEffective,
    capProrate: f.capProrate === '1', capAnnual: f.capAnnual || f.capBase, capFirstYear: f.capFirstYear || f.capEffective || f.capBase, capJoinDate: f.capJoinDate || f.effectiveDate || '',
    referredById: f.referredById, referredByName: obUserName_(f.referredById), referralTier: f.referralTier, referralActive: f.referralActive === '1',
    agentReferral: f.agentReferral || '', teamName: obTeamName_(f.teamId), dre: f.dre, dreLookupUrl: obDreUrl_(f.dre), licenseVerifiedAt: f.licenseVerifiedAt,
    agentSignedAt: f.agentSignedAt || '', termsLocked: obTermsLocked_(f), brokerNotes: f.brokerNotes || '', intakeSubmittedAt: f.intakeSubmittedAt,
    effectiveDate: f.effectiveDate, createdAt: f.createdAt, updatedAt: f.updatedAt, packetEnvelopeId: f.packetEnvelopeId,
    signedAt: f.signedAt, dreConfirmedAt: f.dreConfirmedAt, terminatedAt: f.terminatedAt, insExpires: f.insExpires, drivesClients: f.drivesClients === '1', welcomeSentAt: f.welcomeSentAt || '', dreTransferRemind: f.dreTransferRemind || '' };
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

/* ------------------------------ admin: list / start ------------------------------ */
ACTIONS.obList = function () {
  var files = all_('AgentFile').slice().sort(function (a, b) { return String(b.createdAt).localeCompare(String(a.createdAt)); }).map(function (f) { return obOut_(f, false); });
  return { files: files, directory: obDirectory_(), agents: obAgentChoices_(), teams: obTeamList_(), standard: OB.STANDARD, tiers: Object.keys(OB.REF_TIERS), dreLookupUrl: OB.DRE_LOOKUP_URL };
};
ACTIONS.obGet = function (ctx) { var f = obFile_(ctx.body.id); return { file: obOut_(f, true), agents: obAgentChoices_(), teams: obTeamList_(), referrals: obReferralSummary_() }; };
/** Teams (the Transaction Center Teams list; ENESMA has none yet). */
ACTIONS.obTeams = function () { return { teams: obTeamList_(), agents: obAgentChoices_() }; };
/** Quick add from the onboarding Team dropdown. Same rules as Transaction Center → Teams (a team needs an active agent as leader). */
ACTIONS.obTeamAdd = function (ctx) { var r = ACTIONS.saveTeam({ body: { name: ctx.body.name, leaderId: ctx.body.leaderId, memberIds: [] }, user: ctx.user, role: ctx.role }); return { team: { id: r.team.id, name: r.team.name }, teams: obTeamList_() }; };
function obAgentChoices_() {
  return all_('Users').filter(function (u) { return u.active === '1' && (hasRole_(u, 'agent') || u.owner === '1'); })
    .map(function (u) { return { id: u.id, name: displayName_(u) }; }).sort(function (a, b) { return a.name.localeCompare(b.name); });
}

ACTIONS.obStart = function (ctx) {
  var b = ctx.body, test = !!b.isTest;
  var hasRoles = b.roles !== undefined && b.roles !== null && !(Array.isArray(b.roles) && !b.roles.length) && String(b.roles) !== '';
  var requested = hasRoles ? b.roles : (b.role || 'agent');
  var want = obParseRoles_(requested);
  if (!want.length) fail_('Choose a role: Agent, Team Leader, TC or Admin.');
  var first = cleanName_(b.firstName, 'First name'), last = cleanName_(b.lastName, 'Last name');
  var email = String(b.email || '').trim().toLowerCase(); if (!validEmail_(email)) fail_('Enter a valid email address.');
  var owner = obOwner_(), ownerEmail = String((owner || {}).email || TC.OWNER_EMAIL).toLowerCase();
  if (test && email !== ownerEmail) fail_('A test onboarding can only use ' + ownerEmail + '.', 'BAD_REQUEST');
  var existing = !test ? findUser_(email) : null;
  var plan = obPlanStart_(existing, want, test);
  var staff = plan.staff, role = plan.packet;
  if (want.indexOf('admin') >= 0 && !test && !obIsOwner_(ctx) && !(existing && obReadUserRoles_(existing).indexOf('admin') >= 0)) fail_('Only Enrique can make someone an admin.', 'FORBIDDEN');
  if (!test && all_('AgentFile').some(function (x) { return x.isTest !== '1' && String(x.email).toLowerCase() === email && obFileBlocksStart_(x.status); })) fail_('That email already has an open onboarding.');
  var phone = b.phone ? cleanPhone_(b.phone) : '';
  var terms = staff ? { planMode: '', splitPct: '', capBase: '', dre: '', teamId: '', referredById: '', referralTier: '', effectiveDate: '', brokerNotes: '' } : obTermsFrom_(b, null, true);
  if (!staff && !test && !b.licenseVerified) fail_('Look up the DRE# on the DRE public license lookup and check “Verified” first.', 'VERIFY');
  var userId = '', priorRoles = '', wasActive = !!(existing && (existing.active === '1' || obIsOwnerUser_(existing)));
  if (!test) {
    if (!phone) fail_('Phone is required.');
    priorRoles = existing && wasActive ? obWithLed_(existing, obReadUserRoles_(existing)).join(',') : (existing && obIsOwnerUser_(existing) ? 'admin' : '');
    if (existing) {
      userId = existing.id;
      obApplyUserRoles_(existing, plan.roles, plan.teamRole === 'leader' || (wasActive && obParseRoles_(priorRoles).indexOf('team_leader') >= 0));
      audit_('ob_roles_merged', '', '', { user: existing.id, roles: plan.roles.join(','), prior: priorRoles, keptAdmin: plan.keptAdmin, keptOwner: plan.keptOwner, onboardRole: role });
    } else {
      var seed = plan.roles.filter(function (r) { return r !== 'admin'; });
      if (!seed.length) seed = plan.roles.slice();
      var r = createUserRecord_({ firstName: first, lastName: last, email: email, phone: phone, roles: seed, adminGrantedByOwner: plan.roles.indexOf('admin') >= 0, noPassword: true });
      userId = r.user.id;
      obApplyUserRoles_(get_('Users', userId), plan.roles, plan.teamRole === 'leader');
      audit_('user_created', '', '', { newUser: r.user.username, role: plan.roles.join(','), via: 'onboarding', onboardRole: role });
    }
  }
  var f = insert_('AgentFile', { id: (test ? 'OBT' : 'OB') + Utilities.getUuid().replace(/-/g, '').slice(0, 10).toUpperCase(), userId: userId,
    agentType: 'individual', teamId: '', teamRole: plan.teamRole, status: 'invited', isTest: test ? '1' : '', onboardRole: obStoreRole_(plan.onboardRoles),
    linkedExisting: existing ? '1' : '', rolesBefore: priorRoles, loginWasActive: (existing && wasActive) ? '1' : '',
    firstName: first, middleName: obLine_(b.middleName, 50), lastName: last, suffix: obSuffix_(b.suffix), email: email, phone: phone,
    planMode: terms.planMode, splitPct: terms.splitPct, capBase: terms.capBase, capEffective: terms.capBase, dre: terms.dre,
    teamId: terms.teamId, referredById: terms.referredById, referralTier: terms.referralTier, effectiveDate: terms.effectiveDate, brokerNotes: terms.brokerNotes,
    licenseVerifiedAt: b.licenseVerified && !staff ? obNow_() : '', socials: {}, checklist: {}, createdAt: obNow_(), createdBy: ctx.user.id, updatedAt: obNow_() });
  if (userId && terms.referredById === userId) fail_('An agent cannot refer themselves.');
  if (!staff) update_('AgentFile', f, obCapFields_(f, b, ctx));
  obFolders_(f);
  obWriteUserIdentity_(f);
  audit_('ob_started', '', '', { file: f.id, test: test, role: role, dre: f.dre, splitPct: f.splitPct, capBase: f.capBase, teamId: f.teamId, referredById: f.referredById, effectiveDate: f.effectiveDate });
  if (staff) {
    // Staff get the e-sign packet built by E-Sign right after this call. A new login stays off until they sign. An existing login, including the owner, stays on.
    if (plan.disableUntilSign && userId) { var su = get_('Users', userId); if (su && !obIsOwnerUser_(su)) update_('Users', su, { active: '' }); }
    return { file: obOut_(f, true) };
  }
  if (b.sendInvite !== false) obSendInvite_(f);
  try { obEnsureExhibitKit_(); } catch (eKit) { console.warn('exhibit template: ' + eKit); }
  return { file: obOut_(f, true) };
};
/* TC welcome: Transaction Center only. Short, with Enrique's inline-image signature (two images, never attachments). */
var OB_SIGNATURE_HTML = '<div style="margin-top:22px"><div><img src="https://ci3.googleusercontent.com/mail-sig/AIorK4ysABBwdhHvh_KlycZXzZi5rFb9MbuxKym7fdoLk4MQoTYiZWsUvKPWyG4fXrJIYDuMEwJeKzjpbhTz" width="200" height="97" alt=""></div>' +
  '<div><img src="https://ci3.googleusercontent.com/mail-sig/AIorK4zOj97sZXQlDfjmwYSYceF6I52E_DqxSYunMaj4ZNHivBPaGGKg8yiC3UcRvl-YSP0ijleI8gg4GRtS" width="420" height="138" alt=""></div></div>';
function obTcWelcomeHtml_(f) {
  var tcUrl = 'https://app.enesmarealty.com/transactions/';
  var inner = '<p style="margin:0 0 14px">Welcome to <b>ENESMA Realty</b>. Your Transaction Center login is ready. The Transaction Center is where you manage transactions and documents.</p>' +
    obSectionHead_('Set your password') +
    '<div style="padding:14px 0 0"><div style="margin:0 0 16px">' + obBrandBtn_(tcUrl, 'Open the Transaction Center', 'red') + '</div>' +
    '<ol style="margin:0 0 8px;padding-left:22px;line-height:1.6"><li style="margin:0 0 6px">Choose <b>First time or forgot password?</b></li>' +
    '<li style="margin:0 0 6px">Enter your email (<b>' + obEsc_(f.email) + '</b>) and choose <b>Email me a code</b>.</li>' +
    '<li style="margin:0">Enter the code, then your new password, and choose <b>Save password and sign in</b>.</li></ol></div>' +
    OB_SIGNATURE_HTML;
  return obMailHtml_('Welcome, ' + obEsc_(f.firstName || 'there') + '!', inner, 'https://app.enesmarealty.com/hub/assets/logo-black.png', true);
}
function obTcWelcomeText_(f) {
  return ['Welcome, ' + (f.firstName || 'there') + '!', '', 'Welcome to ENESMA Realty. Your Transaction Center login is ready. The Transaction Center is where you manage transactions and documents.', '',
    'Set your password: https://app.enesmarealty.com/transactions/ (choose First time or forgot password?, enter ' + f.email + ', then Email me a code).', '', 'Enrique Esparza Martinez Jr', 'ENESMA Realty'].join('\n');
}
function obSendTcWelcome_(f) {
  if (f.welcomeSentAt) return { sent: false, already: true };
  var ok = obMail_(f, f.email, (obIsTest_(f) ? '[TEST] ' : '') + 'Welcome to ENESMA Realty – your Transaction Center login', obTcWelcomeHtml_(f), obTcWelcomeText_(f));
  if (ok) update_('AgentFile', f, { welcomeSentAt: obNow_() });
  return { sent: !!ok };
}
/** Broker terms (Start Onboarding and later edits). required=true on start: DRE#, split, cap and effective date. */
function obTruthy_(v) { return v === true || v === 1 || v === '1' || v === 'true'; }
/** Prorate Cap is accepted only from an admin or the owner. Anyone else is ignored. */
function obProrateWanted_(b, ctx) {
  if (!ctx || (!obIsAdmin_(ctx) && !obIsOwner_(ctx))) return false;
  return obTruthy_(b && b.capProrate);
}
function obPacificToday_() {
  return Utilities.formatDate(new Date(), 'America/Los_Angeles', 'yyyy-MM-dd');
}
function obProrateAmount_(annual, joinDate) {
  var cap = Number(annual) || 0, s = String(joinDate || obPacificToday_()).slice(0, 10);
  var month = Number(s.slice(5, 7));
  if (!(month >= 1 && month <= 12)) month = Number(obPacificToday_().slice(5, 7));
  return Math.round(cap * (12 - month + 1) / 12);
}
/** capBase stays the annual cap printed on Exhibit B. First-year amount is stored separately. */
function obCapFields_(f, b, ctx) {
  var annual = Number(f.capBase) || 0;
  var join = obDate_(f.effectiveDate) || obPacificToday_();
  var prorate = b && b.capProrate !== undefined ? obProrateWanted_(b, ctx) : f.capProrate === '1';
  if (b && b.capProrate !== undefined && !obIsAdmin_(ctx) && !(typeof obIsOwner_ === 'function' && obIsOwner_(ctx))) prorate = f.capProrate === '1';
  var first = prorate ? obProrateAmount_(annual, join) : annual;
  return { capAnnual: String(annual), capFirstYear: String(first), capProrate: prorate ? '1' : '', capJoinDate: prorate ? join : '', capEffective: String(first) };
}
function obTermsFrom_(b, f, required) {
  var t = {}, has = function (k) { return b[k] !== undefined && b[k] !== null; };
  if (has('dre') || required) { t.dre = obDre_(b.dre); if (required && !t.dre) fail_('Enter the agent’s 8-digit DRE license #.'); }
  if (has('splitPct') || required) { var s = obMoney_(b.splitPct); if (isNaN(s) || s <= 0 || s > 100) fail_('Agent split is a percent from 1 to 100.'); t.splitPct = String(s); }
  if (has('capBase') || required) { var c = obMoney_(b.capBase); if (String(b.capBase === undefined ? '' : b.capBase).trim() === '' || isNaN(c) || c < 0) fail_('Enter the annual cap (for example 10000).'); t.capBase = String(c); }
  if (has('effectiveDate') || required) { t.effectiveDate = obDate_(b.effectiveDate); if (required && !t.effectiveDate) fail_('Choose the effective date.'); }
  if (has('teamId')) { var tid = String(b.teamId || ''); if (tid && !obTeamName_(tid)) fail_('Choose a team from the list.'); t.teamId = tid; } else if (required) t.teamId = '';
  if (has('referredById')) {
    var rid = String(b.referredById || '');
    if (rid && (!get_('Users', rid) || (f && rid === f.userId))) fail_('Choose an active agent for the referral credit.');
    t.referredById = rid;
  } else if (required) t.referredById = '';
  if (has('referralTier')) { var tr = String(b.referralTier || ''); if (tr && !OB.REF_TIERS[tr]) fail_('Referral credit is $750 or $1,500.'); t.referralTier = tr; } else if (required) t.referralTier = '';
  var ref = t.referredById !== undefined ? t.referredById : (f && f.referredById);   // the $750 / $1,500 credit is optional: a referrer with no credit is fine
  if (!ref && (t.referredById !== undefined || required)) t.referralTier = '';
  if (has('brokerNotes') || required) t.brokerNotes = obText_(b.brokerNotes, 2000);
  if (t.splitPct !== undefined || t.capBase !== undefined) {
    var sp = t.splitPct !== undefined ? t.splitPct : (f && f.splitPct), cp = t.capBase !== undefined ? t.capBase : (f && f.capBase);
    t.planMode = Number(sp) === OB.STANDARD.splitPct && Number(cp) === OB.STANDARD.capBase ? 'standard' : 'manual';
  }
  return t;
}
var OB_INTAKE_DAYS = 90;
function obIntakeHash_(t) { return hmac_('obintake:' + t); }
function obIssueIntakeToken_(f) {
  var now = Date.now(), raw = '';
  try { raw = String(props_().getProperty('OB_ITOK_' + f.id) || ''); } catch (e) { raw = ''; }
  if (raw && f.intakeTokenHash && f.intakeTokenHash === obIntakeHash_(raw) && Number(f.intakeTokenExpires || 0) > now) {
    update_('AgentFile', f, { intakeTokenExpires: String(now + OB_INTAKE_DAYS * 864e5) });
    return raw;
  }
  raw = randomToken_();
  try { props_().setProperty('OB_ITOK_' + f.id, raw); } catch (e) { }
  update_('AgentFile', f, { intakeTokenHash: obIntakeHash_(raw), intakeTokenExpires: String(now + OB_INTAKE_DAYS * 864e5) });
  return raw;
}
function obClearIntakeToken_(f) {
  if (!f) return;
  try { props_().deleteProperty('OB_ITOK_' + f.id); } catch (e) { }
  if (f.intakeTokenHash || f.intakeTokenExpires) update_('AgentFile', f, { intakeTokenHash: '', intakeTokenExpires: '' });
}
function obFileByIntakeToken_(token) {
  token = String(token || '');
  if (token.length < 40) fail_('This onboarding link is not valid.', 'LINK');
  var h = obIntakeHash_(token);
  var f = all_('AgentFile').filter(function (x) { return x.intakeTokenHash && x.intakeTokenHash === h; })[0];
  if (!f) fail_('This onboarding link is not valid.', 'LINK');
  if (Number(f.intakeTokenExpires || 0) < Date.now()) fail_('This onboarding link expired. Ask the broker to resend it.', 'LINK');
  if (f.status === 'canceled' || f.status === 'terminated') fail_('This onboarding is no longer available.', 'LINK');
  return f;
}
function obInviteLink_(f, tok) { return OB.ESIGN_URL + '#/intake/' + (tok || obIssueIntakeToken_(f)); }
function obInviteHtml_(f, tok) {
  var inner = '<p style="margin:0 0 22px">Fill out your information and e-sign your agreement packet.</p>' +
    '<div style="margin:0 0 6px">' + obBrandBtn_(obInviteLink_(f, tok), 'Start Onboarding', 'red') + '</div>';
  return obMailHtml_('You have been invited to join ENESMA Realty, ' + obEsc_(f.firstName), inner, 'https://app.enesmarealty.com/hub/assets/logo-black.png');
}
function obInviteText_(f, tok) {
  return ['You have been invited to join ENESMA Realty, ' + (f.firstName || '') + '.', '', 'Fill out your information and e-sign your agreement packet.', '',
    'Start Onboarding: ' + obInviteLink_(f, tok), '', 'ENESMA Realty · DRE# ' + OB.BROKER.corpDre].join('\n');
}
function obSendInvite_(f) {
  var tok = obIssueIntakeToken_(f);
  return obMail_(f, f.email, (obIsTest_(f) ? '[TEST] ' : '') + 'ENESMA Realty – Complete Your Onboarding', obInviteHtml_(f, tok), obInviteText_(f, tok));
}
ACTIONS.obResendInvite = function (ctx) {
  var f = obFile_(ctx.body.id);
  if (obIsStaff_(f) || f.agentSignedAt || ['invited', 'intake', 'packet_sent'].indexOf(f.status) < 0) fail_('This invitation can’t be resent.', 'FORBIDDEN');
  var sent = obSendInvite_(f);
  audit_('ob_invite_resent', '', '', { file: f.id, test: obIsTest_(f), sent: !!sent });
  return { sent: sent };
};

/* ------------------------------ intake (agent: own file; admin: any) ------------------------------ */
ACTIONS.obMine = function (ctx) {
  var f = all_('AgentFile').filter(function (x) { return x.userId === ctx.user.id && x.status !== 'canceled'; }).pop();
  return { file: f ? obOut_(f, true) : null };
};
function obApplyIntake_(f, b, admin) {
  if (!admin && ['invited', 'intake'].indexOf(f.status) < 0) fail_('Your intake is locked while your packet is out for signature.', 'LOCKED');
  var v = b.values || {}, p = { updatedAt: obNow_() };
  ['shirtSize', 'mailingAddress', 'mailingCity', 'mailingState', 'mailingZip', 'licenseType', 'otherNames', 'mlsId', 'board',
    'emergencyFirst', 'emergencyLast', 'emergencyRelation', 'insCarrier', 'insPolicy', 'businessName'].forEach(function (k) { if (v[k] !== undefined) p[k] = obLine_(v[k], 150); });
  if (v.taxClass !== undefined) { p.taxClass = String(v.taxClass || ''); if (p.taxClass && OB_TAX_CLASSES.indexOf(p.taxClass) < 0) fail_('Choose a tax classification.'); }
  if (v.middleName !== undefined) p.middleName = obLine_(v.middleName, 50);
  if (v.suffix !== undefined) p.suffix = obSuffix_(v.suffix);
  if (v.phone !== undefined) {
    p.phone = v.phone ? cleanPhone_(v.phone) : '';
    if (p.phone && f.userId && !obIsTest_(f)) {
      try { var pu = get_('Users', f.userId); if (pu) update_('Users', pu, { phone: p.phone }); }
      catch (ePhone) { console.error('ob intake phone ' + (ePhone && ePhone.message || ePhone)); }
    }
  }
  if (v.emergencyPhone !== undefined) p.emergencyPhone = v.emergencyPhone ? cleanPhone_(v.emergencyPhone) : '';
  if (v.emergencyEmail !== undefined) { var ee = String(v.emergencyEmail || '').trim().toLowerCase(); if (ee && !validEmail_(ee)) fail_('Enter a valid emergency contact email.'); p.emergencyEmail = ee; }
  if (v.dre !== undefined && (admin || !f.dre)) p.dre = obDre_(v.dre);   // the broker's DRE# is read-only for the agent
  if (v.agentReferral !== undefined && !f.referredById) p.agentReferral = obLine_(v.agentReferral, 120);   // only when the broker left Referred by blank
  ['birthDate', 'licenseExp', 'insExpires'].forEach(function (k) { if (v[k] !== undefined) p[k] = obDate_(v[k]); });
  if (v.drivesClients !== undefined) p.drivesClients = v.drivesClients ? '1' : '';
  if (v.title !== undefined) p.title = obLine_(v.title, 80) || 'Agent';
  if (v.bio !== undefined) { var bio = obText_(v.bio, 2500); if (bio) p.bio = bio; }
  if (v.languages !== undefined) { var lang = obLine_(v.languages, 300); if (lang) p.languages = lang; }
  if (v.headshot !== undefined || v.photoUrl !== undefined || v.photoFileId !== undefined) {
    var shot = obHeadshot_(v.headshot !== undefined ? v.headshot : (v.photoUrl !== undefined ? v.photoUrl : v.photoFileId));
    if (shot) { if (shot.photoUrl) p.photoUrl = shot.photoUrl; if (shot.photoFileId) p.photoFileId = shot.photoFileId; }
  }
  if (v.socials) {
    var s = {}, prev = f.socials || {};
    OB_SOCIAL_KEYS.forEach(function (k) {
      if (v.socials[k] === undefined || v.socials[k] === null || obBlank_(v.socials[k])) { if (!obBlank_(prev[k])) s[k] = prev[k]; return; }
      var u = obSocialUrl_(k, v.socials[k]);
      if (u) s[k] = u; else if (!obBlank_(prev[k])) s[k] = prev[k];
    });
    p.socials = s;
  }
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
ACTIONS.obSaveIntake = function (ctx) {
  var f = obFile_(ctx.body.id);
  if (!obCanSeeFile_(ctx, f)) fail_('Onboarding file not found.', 'NOT_FOUND');
  return obApplyIntake_(f, ctx.body, obIsAdmin_(ctx));
};
ACTIONS.obIntakeGet = function (ctx) { return { file: obOut_(obFileByIntakeToken_(ctx.body.intakeToken), true) }; };
ACTIONS.obIntakeSave = function (ctx) { return obApplyIntake_(obFileByIntakeToken_(ctx.body.intakeToken), ctx.body, false); };
function obMissing_(f) {
  var need = { phone: 'phone', mailingAddress: 'mailing address', mailingCity: 'city', mailingState: 'state', mailingZip: 'ZIP', dre: 'DRE license #',
    licenseType: 'license type', licenseExp: 'license expiration', mlsId: 'MLS ID', emergencyFirst: 'emergency contact first name',
    emergencyLast: 'emergency contact last name', emergencyPhone: 'emergency contact phone' };
  var miss = Object.keys(need).filter(function (k) { return !String(f[k] || '').trim(); }).map(function (k) { return need[k]; });
  if (!f.taxClass) miss.push('tax classification');
  else if (f.taxClass !== 'individual' && !String(f.businessName || '').trim()) miss.push('business name');
  if (f.drivesClients === '1') {
    if (!f.insCarrier) miss.push('insurance carrier');
    if (!f.insExpires) miss.push('insurance renewal date');
    if (!f.insProofFileId) miss.push('proof of insurance upload');
  }
  return miss;
}
function obApplyInsurance_(f, b) {
  var mime = String(b.mime || '').toLowerCase();
  if (['application/pdf', 'image/jpeg', 'image/png'].indexOf(mime) < 0) fail_('Upload a PDF, JPG or PNG.');
  var bytes = Utilities.base64Decode(String(b.base64 || '').replace(/\s/g, ''));
  if (!bytes.length || bytes.length > 10 * 1024 * 1024) fail_('Choose a file under 10 MB.');
  obFolders_(f);
  var ext = mime === 'application/pdf' ? '.pdf' : mime === 'image/png' ? '.png' : '.jpg';
  var file = DriveApp.getFolderById(f.licensingFolderId).createFile(Utilities.newBlob(bytes, mime, 'Auto insurance proof ' + Utilities.formatDate(new Date(), 'America/Los_Angeles', 'yyyy-MM-dd') + ext));
  if (f.insProofFileId) { try { DriveApp.getFileById(f.insProofFileId).setName('(replaced) ' + DriveApp.getFileById(f.insProofFileId).getName()); } catch (e) { } }
  update_('AgentFile', f, { insProofFileId: file.getId(), insReminded: '', updatedAt: obNow_() });
  audit_('ob_insurance_uploaded', '', '', { file: f.id });
  return { file: obOut_(f, true) };
}
ACTIONS.obUploadInsurance = function (ctx) {
  var f = obFile_(ctx.body.id);
  if (!obCanSeeFile_(ctx, f)) fail_('Onboarding file not found.', 'NOT_FOUND');
  return obApplyInsurance_(f, ctx.body);
};
ACTIONS.obIntakeUpload = function (ctx) { return obApplyInsurance_(obFileByIntakeToken_(ctx.body.intakeToken), ctx.body); };
function obHeadshotFolder_() {
  var name = 'ENESMA Agent Photos', it = DriveApp.getFoldersByName(name);
  if (it.hasNext()) return it.next();
  return DriveApp.createFolder(name);
}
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
/** Same Drive folder and thumbnail URL as the Hub saveAgentPhoto path. Headshots are PNG only. */
function obApplyHeadshot_(f, b) {
  var bytes = obRequirePngHeadshot_(b);
  var slug = String(obShortName_(f) || 'agent').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'agent';
  var file = obHeadshotFolder_().createFile(Utilities.newBlob(bytes, 'image/png', slug + '.png'));
  file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
  if (f.photoFileId) { try { DriveApp.getFileById(String(f.photoFileId)).setTrashed(true); } catch (eOld) { } }
  var url = 'https://drive.google.com/thumbnail?id=' + file.getId() + '&sz=w1000';
  update_('AgentFile', f, { photoUrl: url, photoFileId: file.getId(), updatedAt: obNow_() });
  audit_('ob_headshot_uploaded', '', '', { file: f.id });
  return { file: obOut_(f, true), photoUrl: url, photoFileId: file.getId() };
}
ACTIONS.obUploadHeadshot = function (ctx) {
  var f = obFile_(ctx.body.id);
  if (!obCanSeeFile_(ctx, f)) fail_('Onboarding file not found.', 'NOT_FOUND');
  return obApplyHeadshot_(f, ctx.body);
};
ACTIONS.obIntakeHeadshot = function (ctx) { return obApplyHeadshot_(obFileByIntakeToken_(ctx.body.intakeToken), ctx.body); };

/* ------------------------------ admin: plan / split / cap / referral ------------------------------ */
ACTIONS.obSaveAdmin = function (ctx) {
  var b = ctx.body, f = obFile_(b.id), p = { updatedAt: obNow_() };
  var termKeys = ['dre', 'splitPct', 'capBase', 'planMode', 'referredById', 'referralTier', 'teamId', 'effectiveDate', 'capProrate'];
  var touching = termKeys.filter(function (k) { return b[k] !== undefined; });
  if (touching.length && obTermsLocked_(f)) fail_(f.agentSignedAt ? 'The agent already signed. Split, cap, referral, team and effective date are locked.' : 'This onboarding is ' + (OB_STATUS[f.status] || f.status) + '; the terms are locked.', 'LOCKED');
  if (b.planMode === 'standard') { b.splitPct = OB.STANDARD.splitPct; if (b.capBase === undefined) b.capBase = OB.STANDARD.capBase; }
  var t = obTermsFrom_(b, f, false);
  Object.keys(t).forEach(function (k) { p[k] = t[k]; });
  if (b.licenseVerified !== undefined) p.licenseVerifiedAt = b.licenseVerified ? (f.licenseVerifiedAt || obNow_()) : '';
  if (p.dre !== undefined && p.dre !== f.dre) p.licenseVerifiedAt = b.licenseVerified ? obNow_() : '';   // a new DRE# needs a fresh lookup
  var before = obPacketTerms_(f);
  update_('AgentFile', f, p);
  update_('AgentFile', f, obCapFields_(f, b, ctx));
  var changed = obPacketTerms_(f) !== before;
  audit_('ob_admin_saved', '', '', { file: f.id, planMode: f.planMode, splitPct: f.splitPct, capBase: f.capBase, referredById: f.referredById, referralTier: f.referralTier, teamId: f.teamId, effectiveDate: f.effectiveDate, termsChanged: changed });
  return { file: obOut_(f, true), referrals: obReferralSummary_(), termsChanged: changed, regenerate: changed && f.status === 'packet_sent' && !f.agentSignedAt && !!f.packetEnvelopeId };
};
/** Everything that is printed in the packet (a change means the unsigned packet must be rebuilt). */
function obPacketTerms_(f) { return [f.dre, f.splitPct, f.capBase, f.teamId, f.effectiveDate, f.brokerNotes, f.referredById, f.referralTier].join('|'); }

/** Active referral credits earned by an agent (credits only count while the referred agent is active/signed and not a test). */
function obCreditsFor_(userId) {
  return all_('AgentFile').filter(function (x) { return x.referredById === userId && x.referralActive === '1' && x.isTest !== '1'; });
}
function obEffectiveCap_(key, base) {
  var credits = obCreditsFor_(key), red = credits.reduce(function (s, x) { return s + (OB.REF_TIERS[x.referralTier] || 0); }, 0);
  return { cap: Math.max(0, (Number(base) || 0) - red), reduction: red, credits: credits };
}
/** Recomputes the referring agent's cap in EB_Agents (base cap kept in AgentFile.capBase or Script Property OB_CAPBASE_<userId>). */
function obApplyReferrerCap_(userId) {
  if (!userId) return null;
  var p = props_(), own = all_('AgentFile').filter(function (x) { return x.userId === userId && x.isTest !== '1' && x.status !== 'canceled'; }).pop();
  var stored = p.getProperty('OB_CAPBASE_' + userId), base = NaN;
  if (own && String(own.capBase) !== '') base = Number(own.capBase);
  else if (stored !== null && stored !== '') base = Number(stored);
  if (!isFinite(base) || isNaN(base)) {
    var eb = get_('EB_Agents', userId); base = eb && eb.capAmount !== '' && !isNaN(Number(eb.capAmount)) ? Number(eb.capAmount) : OB.STANDARD.capBase;
    p.setProperty('OB_CAPBASE_' + userId, String(base));
  }
  var e = obEffectiveCap_(userId, base);
  var c750 = e.credits.filter(function (x) { return x.referralTier === '750'; }).length, c1500 = e.credits.filter(function (x) { return x.referralTier === '1500'; }).length;
  var note = e.reduction ? ('Referral credit ' + obFmtMoney_(e.reduction) + ' (' + c750 + '×$750, ' + c1500 + '×$1,500)') : '';
  saveAgentSplit_(userId, undefined, String(base), note);   // 1.13.10: cap stays as entered; referral credit goes in the notes only
  if (own) update_('AgentFile', own, { capEffective: String(base), updatedAt: obNow_() });
  return e;
}
function obReferralSummary_() {
  var by = {};
  all_('AgentFile').forEach(function (x) {
    if (!x.referredById || !x.referralTier || x.isTest === '1') return;   // a referrer with no credit picked never counts
    var r = by[x.referredById] || (by[x.referredById] = { agentId: x.referredById, c750: 0, c1500: 0, pending: 0, removed: 0, reduction: 0, referred: [] });
    var state = x.referralActive === '1' ? 'active' : (x.status === 'terminated' || x.status === 'canceled') ? 'removed' : 'pending';
    if (state === 'active') { if (x.referralTier === '750') r.c750++; if (x.referralTier === '1500') r.c1500++; r.reduction += OB.REF_TIERS[x.referralTier] || 0; }
    else r[state]++;
    r.referred.push({ id: x.id, name: obShortName_(x), tier: x.referralTier, state: state });
  });
  var us = {}; all_('Users').forEach(function (u) { us[u.id] = u; });
  return Object.keys(by).map(function (k) { var r = by[k]; r.agentName = us[k] ? displayName_(us[k]) : '(removed user)'; return r; })
    .sort(function (a, b) { return a.agentName.localeCompare(b.agentName); });
}
ACTIONS.obReferrals = function () { return { referrals: obReferralSummary_() }; };

/* ------------------------------ Exhibit B (Google Doc copy per agent, broker-editable) ------------------------------ */
ACTIONS.obExhibitB = function (ctx) {
  var f = obFile_(ctx.body.id); obFolders_(f);
  var doc = null;
  if (f.exhibitBDocId && !ctx.body.refill) { try { doc = DriveApp.getFileById(f.exhibitBDocId); if (doc.isTrashed()) doc = null; } catch (e) { doc = null; } }
  if (!doc) {
    if (f.exhibitBDocId) { try { DriveApp.getFileById(f.exhibitBDocId).setTrashed(true); } catch (e) { } }
    doc = DriveApp.getFileById(OB.EXHIBIT_B_DOC_ID).makeCopy('Exhibit B – ' + obShortName_(f) + (obIsTest_(f) && obShortName_(f).indexOf('(TEST)') < 0 ? ' (TEST)' : ''), DriveApp.getFolderById(f.agreementsFolderId));
    obFillExhibitB_(doc.getId(), f);
    update_('AgentFile', f, { exhibitBDocId: doc.getId(), updatedAt: obNow_() });
  }
  var out = { docId: doc.getId(), url: 'https://docs.google.com/document/d/' + doc.getId() + '/edit' };
  if (ctx.body.pdf) out.pdf = Utilities.base64Encode(doc.getAs('application/pdf').getBytes());
  return out;
};
/** 1.13.10: Exhibit B Other Terms = admin notes, Referred by, and any referral cap reduction (the cap itself never changes). */
function obOtherTerms_(f) {
  var out = [], notes = String(f.brokerNotes || '').trim();
  if (notes) out.push(notes);
  return out.join('\n');
}
function obReferredBy_(f) {
  var ref = '';
  if (f.referredById) { try { ref = String(obUserName_(f.referredById) || '').trim(); } catch (e) { } }
  return ref || String(f.agentReferral || '').trim();
}
function obPlanText_(f) {
  var s = Number(f.splitPct) || OB.STANDARD.splitPct;
  return { split: s + '% Agent / ' + Math.round((100 - s) * 100) / 100 + '% Brokerage', cap: obFmtMoney_(Number(f.capBase) || 0) };
}
function obFillExhibitB_(docId, f) {
  var d;
  try { d = DocumentApp.openById(docId); } catch (e) {
    console.error('obFillExhibitB_ DocumentApp.openById failed: ' + (e && e.stack || e));
    fail_('Exhibit B could not be filled: the Transaction Center is not authorized to edit Google Docs. Add the https://www.googleapis.com/auth/documents scope to the TC project, re-authorize it, and deploy a new version.', 'SETUP');
  }
  var body = d.getBody(), tables = body.getTables(), plan = obPlanText_(f), so = f.socials || {};
  var rb = obReferredBy_(f); if (rb) body.replaceText('Referred by: *_{3,}', 'Referred by: ' + rb.replace(/\$/g, ''));
  var addr = [f.mailingAddress, [f.mailingCity, [f.mailingState, f.mailingZip].filter(Boolean).join(' ')].filter(Boolean).join(', ')].filter(Boolean).join(', ');
  var bd = f.birthDate ? f.birthDate.slice(5, 7) + '/' + f.birthDate.slice(8, 10) + '/' + f.birthDate.slice(0, 4) : '';
  var maps = {
    'agent information': { 'First Name': f.firstName, 'Middle Name': f.middleName, 'Last Name': f.lastName, 'Suffix': f.suffix, 'Phone Number': f.phone, 'Email': f.email,
      'Birth Date': bd, 'Shirt Size': f.shirtSize, 'Address': addr, 'IG Handle': so.instagram, 'TikTok Handle': so.tiktok, 'FB Handle': so.facebook, 'X Handle': so.x },
    'department of real estate information': { 'DRE#': f.dre, 'MLS ID': f.mlsId, 'Board of Realtors': f.board || OB.BROKER.association },
    'emergency contact': { 'First Name': f.emergencyFirst, 'Last Name': f.emergencyLast, 'Phone Number': f.emergencyPhone, 'Email': f.emergencyEmail },
    'commission information': { 'Agent Split Agreement': plan.split, 'Cap Amount': plan.cap }
  };
  tables.forEach(function (t) {
    var head = String(t.getCell(0, 0).getText() || '').trim().toLowerCase();
    if (/^agent name/i.test(head)) { t.getCell(0, 0).setText(obName_(f)); return; }
    if (head === 'team name' && t.getNumRows() > 1) { t.getCell(1, 0).setText(obTeamName_(f.teamId)); return; }
    if (head === 'other terms' && t.getNumRows() > 1) {
      var extra = obOtherTerms_(f);
      if (extra) {
        var cell = t.getCell(1, 0);
        var base = String(cell.getText() || '').replace(/\s+$/, '');
        cell.setText(base ? base + '\n\n' + extra : extra);
      }
      return;
    }
    var m = maps[head]; if (!m) return;
    for (var r = 1; r < t.getNumRows() - 1; r++) {
      var row = t.getRow(r);
      for (var c = 0; c < row.getNumCells(); c++) {
        var label = String(row.getCell(c).getText() || '').trim();
        if (Object.prototype.hasOwnProperty.call(m, label) && m[label] !== undefined) {
          var target = t.getRow(r + 1).getCell(c);
          if (head === 'commission information' || label === 'DRE#' || !String(target.getText() || '').trim()) target.setText(String(m[label] || ''));
        }
      }
    }
  });
  d.saveAndClose();
}

/* One-time Exhibit B measurement. The clean PDF is the untouched template. The marker PDF writes a
 * token into each value cell so the browser can learn where to draw. Both are cached; submit does not copy a Doc. */
var OB_EXHIBIT_MARK = { AN: 'ZQAN', TM: 'ZQTM', NT: 'ZQNT', FN: 'ZQFN', MN: 'ZQMN', LN: 'ZQLN', SX: 'ZQXS', PH: 'ZQPH', EM: 'ZQEM', BD: 'ZQBD', SH: 'ZQSH', AD: 'ZQAD', IG: 'ZQIG', TT: 'ZQTT', FB: 'ZQFB', XH: 'ZQXH', DRE: 'ZQDRE', MLS: 'ZQMLS', BRD: 'ZQBRD', EFN: 'ZQEFN', ELN: 'ZQELN', EPH: 'ZQEPH', EEM: 'ZQEEM', SP: 'ZQSP', CAP: 'ZQCAP', RB: 'ZQRB' };
function obExhibitMarkMap_() {
  var M = OB_EXHIBIT_MARK;
  return {
    'agent information': { 'First Name': M.FN, 'Middle Name': M.MN, 'Last Name': M.LN, 'Suffix': M.SX, 'Phone Number': M.PH, 'Email': M.EM, 'Birth Date': M.BD, 'Shirt Size': M.SH, 'Address': M.AD, 'IG Handle': M.IG, 'TikTok Handle': M.TT, 'FB Handle': M.FB, 'X Handle': M.XH },
    'department of real estate information': { 'DRE#': M.DRE, 'MLS ID': M.MLS, 'Board of Realtors': M.BRD },
    'emergency contact': { 'First Name': M.EFN, 'Last Name': M.ELN, 'Phone Number': M.EPH, 'Email': M.EEM },
    'commission information': { 'Agent Split Agreement': M.SP, 'Cap Amount': M.CAP }
  };
}
function obFillExhibitMarkers_(docId) {
  var d = DocumentApp.openById(docId), body = d.getBody(), tables = body.getTables(), maps = obExhibitMarkMap_();
  body.replaceText('Referred by: *_{3,}', 'Referred by: ' + OB_EXHIBIT_MARK.RB);
  tables.forEach(function (t) {
    var head = String(t.getCell(0, 0).getText() || '').trim().toLowerCase();
    if (/^agent name/i.test(head)) { t.getCell(0, 0).setText(OB_EXHIBIT_MARK.AN); return; }
    if (head === 'team name' && t.getNumRows() > 1) { t.getCell(1, 0).setText(OB_EXHIBIT_MARK.TM); return; }
    if (head === 'other terms' && t.getNumRows() > 1) {
      // 1.13.11: write the token into an empty paragraph that is already in the cell (setText collapsed the cell's
      // empty lines, so the marker copy's later pages started ~44 pt higher than the clean PDF).
      var cell = t.getCell(1, 0), paras = [], k, lastText = -1;
      for (k = 0; k < cell.getNumChildren(); k++) { var ch = cell.getChild(k); if (ch.getType() === DocumentApp.ElementType.PARAGRAPH) paras.push(ch.asParagraph()); }
      for (k = 0; k < paras.length; k++) if (String(paras[k].getText() || '').trim()) lastText = k;
      var slot = lastText < 0 ? 0 : lastText + 2;
      if (slot < paras.length && !String(paras[slot].getText() || '').trim()) { paras[slot].setText(OB_EXHIBIT_MARK.NT); return; }
      var base = String(cell.getText() || '').replace(/\s+$/, '');
      cell.setText(base ? base + '\n\n' + OB_EXHIBIT_MARK.NT : OB_EXHIBIT_MARK.NT);
      return;
    }
    var m = maps[head]; if (!m) return;
    for (var r = 1; r < t.getNumRows() - 1; r++) {
      var row = t.getRow(r);
      for (var c = 0; c < row.getNumCells(); c++) {
        var label = String(row.getCell(c).getText() || '').trim();
        if (Object.prototype.hasOwnProperty.call(m, label)) t.getRow(r + 1).getCell(c).setText(m[label]);
      }
    }
  });
  d.saveAndClose();
}
function obDriveFile_(id) {
  if (!id) return null;
  try { var f = DriveApp.getFileById(id); return f.isTrashed() ? null : f; } catch (e) { return null; }
}
function obEnsureExhibitKit_() {
  var p = props_(), clean = obDriveFile_(p.getProperty('OB_EXHIBIT_CLEAN_ID')), marker = obDriveFile_(p.getProperty('OB_EXHIBIT_MARKER_ID'));
  var folder = DriveApp.getFolderById(OB.AGENTS_FOLDER_ID);
  // 1.13.10: rebuild the cached template PDFs whenever the Exhibit B Doc is edited in Drive
  var srcTs = String(DriveApp.getFileById(OB.EXHIBIT_B_DOC_ID).getLastUpdated().getTime()) + '.m2';   // 1.13.11: '.m2' rebuilds the marker PDF once
  if (p.getProperty('OB_EXHIBIT_SRC_TS') !== srcTs) {
    if (clean) clean.setTrashed(true); if (marker) marker.setTrashed(true);
    clean = null; marker = null; p.deleteProperty('OB_EXHIBIT_POS');
    p.setProperty('OB_EXHIBIT_SRC_TS', srcTs);
  }
  if (!clean) {
    clean = folder.createFile(DriveApp.getFileById(OB.EXHIBIT_B_DOC_ID).getAs('application/pdf').setName('Exhibit B template.pdf'));
    p.setProperty('OB_EXHIBIT_CLEAN_ID', clean.getId());
  }
  if (!marker) {
    var copy = DriveApp.getFileById(OB.EXHIBIT_B_DOC_ID).makeCopy('Exhibit B marker map', folder);
    obFillExhibitMarkers_(copy.getId());
    Utilities.sleep(1000);
    marker = folder.createFile(DriveApp.getFileById(copy.getId()).getAs('application/pdf').setName('Exhibit B markers.pdf'));
    copy.setTrashed(true);
    p.setProperty('OB_EXHIBIT_MARKER_ID', marker.getId());
    p.deleteProperty('OB_EXHIBIT_POS');
  }
  var pos = null;
  try { pos = JSON.parse(p.getProperty('OB_EXHIBIT_POS') || 'null'); } catch (e) { pos = null; }
  return { clean: clean, marker: marker, positions: pos, srcTs: srcTs };
}
ACTIONS.obIntakeExhibitKit = function (ctx) {
  obFileByIntakeToken_(ctx.body.intakeToken);
  var k = obEnsureExhibitKit_();
  var out = { positions: k.positions || null, srcTs: k.srcTs, cleanPdf: Utilities.base64Encode(k.clean.getBlob().getBytes()) };
  if (!k.positions) out.markerPdf = Utilities.base64Encode(k.marker.getBlob().getBytes());
  return out;
};
ACTIONS.obIntakeSignMeta = function (ctx) {
  var f = obFileByIntakeToken_(ctx.body.intakeToken);
  if (!f.intakeSubmittedAt && !obIsTest_(f) && !obIsStaff_(f)) fail_('Submit the intake first.', 'INCOMPLETE');
  if (f.agentSignedAt) fail_('The agent already signed this packet.', 'LOCKED');
  var o = obOwner_();
  return { id: f.id, staff: obIsStaff_(f), role: obRoleOf_(f), test: obIsTest_(f),
    agent: { name: obName_(f), email: f.email, firstName: f.firstName },
    broker: { name: OB.BROKER.signer, email: (o && o.email) || TC.OWNER_EMAIL, userId: (o && o.id) || '' },
    previousEnvelopeId: f.packetEnvelopeId || '' };
};
/** Stamp values for the official packet. No Google Doc copy. The hash is computed here, never taken from the client. */
ACTIONS.obIntakeStamp = function (ctx) {
  var f = obFileByIntakeToken_(ctx.body.intakeToken);
  if (f.agentSignedAt) fail_('The agent already signed this packet.', 'LOCKED');
  return obStampPayload_(f);
};
function obStampPayload_(f) {
  var o = obOwner_(), broker = { name: OB.BROKER.signer, email: (o && o.email) || TC.OWNER_EMAIL, userId: (o && o.id) || '' };
  var agent = { name: obName_(f), email: f.email, firstName: f.firstName };
  if (obIsStaff_(f)) return { id: f.id, staff: true, role: obRoleOf_(f), test: obIsTest_(f), agent: agent, broker: broker, previousEnvelopeId: f.packetEnvelopeId || '', intakeSubmitted: !!f.intakeSubmittedAt, hash: '', stamp: {} };
  var plan = obPlanText_(f), addr2 = [f.mailingCity, [f.mailingState, f.mailingZip].filter(Boolean).join(' ')].filter(Boolean).join(', ');
  var eff = f.effectiveDate || Utilities.formatDate(new Date(), 'America/Los_Angeles', 'yyyy-MM-dd');
  var effUs = eff.length >= 10 ? eff.slice(5, 7) + '/' + eff.slice(8, 10) + '/' + eff.slice(0, 4) : '';
  var bd = f.birthDate && String(f.birthDate).length >= 10 ? String(f.birthDate).slice(5, 7) + '/' + String(f.birthDate).slice(8, 10) + '/' + String(f.birthDate).slice(0, 4) : '';
  var so = f.socials || {};
  var stamp = {
    'agent.fullName': obName_(f), 'agent.firstName': f.firstName || '', 'agent.lastName': f.lastName || '', 'agent.email': f.email || '', 'agent.phone': f.phone || '',
    'agent.address': f.mailingAddress || '', 'agent.cityStateZip': addr2, 'agent.addressFull': [f.mailingAddress, addr2].filter(Boolean).join(', '),
    'agent.dre': f.dre || '', 'agent.licenseType': f.licenseType || '', 'agent.isSalesperson': f.licenseType === 'Salesperson' ? 'X' : '', 'agent.isBroker': f.licenseType === 'Broker' ? 'X' : '', 'w9.taxClass': f.taxClass || '', 'w9.businessName': f.businessName || '',
    'agent.otherNames': f.otherNames || 'None', 'agent.mlsId': f.mlsId || '',
    'plan.split': plan.split, 'plan.cap': plan.cap, 'agreement.date': effUs, 'broker.notes': obOtherTerms_(f),
    'broker.name': OB.BROKER.name, 'broker.address': OB.BROKER.address, 'broker.cityStateZip': OB.BROKER.cityStateZip, 'broker.phone': OB.BROKER.phone,
    'broker.email': OB.BROKER.email, 'broker.dre': OB.BROKER.corpDre, 'broker.signer': OB.BROKER.signer, 'broker.signerDre': OB.BROKER.signerDre,
    'broker.association': f.board || OB.BROKER.association, 'team.name': obTeamName_(f.teamId), 'ins.baseline': OB.AUTO_INS.baseline, 'ins.propertyDamage': OB.AUTO_INS.propertyDamage,
    'exhibit.middle': f.middleName || '', 'exhibit.suffix': f.suffix || '', 'exhibit.birth': bd, 'exhibit.shirt': f.shirtSize || '', 'exhibit.referredBy': obReferredBy_(f),
    'exhibit.emFirst': f.emergencyFirst || '', 'exhibit.emLast': f.emergencyLast || '', 'exhibit.emPhone': f.emergencyPhone || '', 'exhibit.emEmail': f.emergencyEmail || '',
    'exhibit.ig': so.instagram || '', 'exhibit.tt': so.tiktok || '', 'exhibit.fb': so.facebook || '', 'exhibit.x': so.x || ''
  };
  var keys = Object.keys(stamp).sort(), raw = keys.map(function (k) { return k + '=' + stamp[k]; }).join('\n');
  var hash = Utilities.base64EncodeWebSafe(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, raw));
  return { id: f.id, staff: false, role: obRoleOf_(f), test: obIsTest_(f), agent: agent, broker: broker, stamp: stamp, hash: hash, previousEnvelopeId: f.packetEnvelopeId || '', intakeSubmitted: !!f.intakeSubmittedAt };
};

/* ------------------------------ packet (E-Sign builds + sends; TC supplies stamp values) ------------------------------ */
ACTIONS.obPacketData = function (ctx) { return obPacketData_(obFile_(ctx.body.id)); };
function obPacketData_(f) {
  if (f.agentSignedAt) fail_('The agent already signed this packet.', 'LOCKED');
  if (['intake', 'invited', 'packet_sent'].indexOf(f.status) < 0) fail_('This onboarding is ' + (OB_STATUS[f.status] || f.status) + '.');
  if (obIsStaff_(f)) {   // TC / Admin: name, email, phone only. No license, terms or commission values anywhere in the packet.
    var effS = f.effectiveDate || Utilities.formatDate(new Date(), 'America/Los_Angeles', 'yyyy-MM-dd');
    return { file: obOut_(f, true), staff: true, role: obRoleOf_(f), stamp: { 'agent.fullName': obName_(f), 'agent.firstName': f.firstName, 'agent.lastName': f.lastName, 'agent.email': f.email, 'agent.phone': f.phone,
      'agent.address': '', 'agent.cityStateZip': '', 'agreement.date': effS.slice(5, 7) + '/' + effS.slice(8, 10) + '/' + effS.slice(0, 4), 'role.label': OB_ROLES[obRoleOf_(f)] },
      broker: { name: OB.BROKER.signer, email: (obOwner_() || {}).email || TC.OWNER_EMAIL, userId: (obOwner_() || {}).id || '' }, manualUrl: OB.MANUAL_DOC_URL, test: obIsTest_(f) };
  }
  var miss = obMissing_(f); if (miss.length && !obIsTest_(f)) fail_('Intake is missing: ' + miss.join(', ') + '.', 'INCOMPLETE');
  if (!f.licenseVerifiedAt && !obIsTest_(f)) fail_('Verify the license on the DRE public lookup first.', 'VERIFY');
  var plan = obPlanText_(f), addr2 = [f.mailingCity, [f.mailingState, f.mailingZip].filter(Boolean).join(' ')].filter(Boolean).join(', ');
  var eff = f.effectiveDate || Utilities.formatDate(new Date(), 'America/Los_Angeles', 'yyyy-MM-dd');
  var effUs = eff.slice(5, 7) + '/' + eff.slice(8, 10) + '/' + eff.slice(0, 4);
  return { file: obOut_(f, true), stamp: {
    'agent.fullName': obName_(f), 'agent.firstName': f.firstName, 'agent.lastName': f.lastName, 'agent.email': f.email, 'agent.phone': f.phone,
    'agent.address': f.mailingAddress, 'agent.cityStateZip': addr2, 'agent.addressFull': [f.mailingAddress, addr2].filter(Boolean).join(', '),
    'agent.dre': f.dre, 'agent.licenseType': f.licenseType, 'agent.isSalesperson': f.licenseType === 'Salesperson' ? 'X' : '', 'agent.isBroker': f.licenseType === 'Broker' ? 'X' : '', 'w9.taxClass': f.taxClass || '', 'w9.businessName': f.businessName || '',
    'agent.otherNames': f.otherNames || 'None', 'agent.mlsId': f.mlsId,
    'plan.split': plan.split, 'plan.cap': plan.cap, 'agreement.date': effUs, 'broker.notes': obOtherTerms_(f),
    'broker.name': OB.BROKER.name, 'broker.address': OB.BROKER.address, 'broker.cityStateZip': OB.BROKER.cityStateZip, 'broker.phone': OB.BROKER.phone,
    'broker.email': OB.BROKER.email, 'broker.dre': OB.BROKER.corpDre, 'broker.signer': OB.BROKER.signer, 'broker.signerDre': OB.BROKER.signerDre,
    'broker.association': OB.BROKER.association, 'team.name': obTeamName_(f.teamId), 'ins.baseline': OB.AUTO_INS.baseline, 'ins.propertyDamage': OB.AUTO_INS.propertyDamage },
    broker: { name: OB.BROKER.signer, email: (obOwner_() || {}).email || TC.OWNER_EMAIL, userId: (obOwner_() || {}).id || '' }, manualUrl: OB.MANUAL_DOC_URL, test: obIsTest_(f) };
}
ACTIONS.obPacketSent = function (ctx) {
  var f = obFile_(ctx.body.id), env = obLine_(ctx.body.envelopeId, 40);
  if (!/^E[A-Z0-9]+$/.test(env)) fail_('Bad envelope id.');
  update_('AgentFile', f, { status: 'packet_sent', packetEnvelopeId: env, packetSentAt: obNow_(), effectiveDate: f.effectiveDate || Utilities.formatDate(new Date(), 'America/Los_Angeles', 'yyyy-MM-dd'), updatedAt: obNow_() });
  audit_('ob_packet_sent', '', '', { file: f.id, envelope: env });
  return { file: obOut_(f, true) };
};
ACTIONS.obVerifyLicense = function (ctx) { var f = obFile_(ctx.body.id); update_('AgentFile', f, { licenseVerifiedAt: ctx.body.verified === false ? '' : obNow_(), updatedAt: obNow_() }); return { file: obOut_(f, true) }; };

/* ------------------------------ E-Sign server hooks (HMAC, CDA_HOOK_SECRET) ------------------------------ */
/** sig = HMAC-SHA256(secret, purpose|fileId|envelopeId|ts|callerId), base64 web-safe. 10-minute window, one use. */
function obHookOk_(b, purpose) {
  var sec = props_().getProperty('CDA_HOOK_SECRET'); if (!sec) return false;
  if (!b || !b.ts || Math.abs(Date.now() - Number(b.ts)) > 10 * 60 * 1000) return false;
  var msg = [purpose, String(b.fileId || ''), String(b.envelopeId || ''), String(b.ts), String(b.callerId || '')].join('|');
  var mac = Utilities.base64EncodeWebSafe(Utilities.computeHmacSha256Signature(msg, sec, Utilities.Charset.UTF_8)).replace(/=+$/, '');
  if (!safeEq_(mac, String(b.sig || '').replace(/=+$/, ''))) return false;
  var cache = CacheService.getScriptCache(), key = 'obhook:' + purpose + ':' + String(b.sig).slice(0, 60);
  if (cache.get(key)) return false;
  cache.put(key, '1', 15 * 60);
  return true;
}
function obHookFile_(b, purpose) {
  if (!obHookOk_(b, purpose)) { audit_('ob_hook_denied', '', '', { purpose: purpose, file: String(b.fileId || '') }); fail_('Forbidden', 'FORBIDDEN'); }
  return obFile_(b.fileId);
}
/** TC / Admin: a fresh copy of the role's disclosure template, placeholders filled (none left visible), returned as a PDF. */
function obStaffDisclosure_(f) {
  obFolders_(f);
  var role = obRoleOf_(f), tplId = OB.DISCLOSURE_DOCS[role]; if (!tplId) fail_('No disclosure template for this role.', 'SETUP');
  if (f.exhibitBDocId) { try { DriveApp.getFileById(f.exhibitBDocId).setTrashed(true); } catch (e) { } }
  var doc = DriveApp.getFileById(tplId).makeCopy('Disclosure – ' + obShortName_(f) + (obIsTest_(f) && obShortName_(f).indexOf('(TEST)') < 0 ? ' (TEST)' : ''), DriveApp.getFolderById(f.agreementsFolderId));
  var d;
  try { d = DocumentApp.openById(doc.getId()); } catch (e) { fail_('The disclosure could not be filled: the Transaction Center is not authorized to edit Google Docs (add the documents scope and re-authorize).', 'SETUP'); }
  var body = d.getBody(), eff = f.effectiveDate || Utilities.formatDate(new Date(), 'America/Los_Angeles', 'yyyy-MM-dd');
  var vals = { ROLE: OB_ROLES[role], FULL_NAME: obName_(f), EMAIL: f.email, PHONE: f.phone || '', EFFECTIVE_DATE: eff.slice(5, 7) + '/' + eff.slice(8, 10) + '/' + eff.slice(0, 4) };
  Object.keys(vals).forEach(function (k) { body.replaceText('\\{\\{' + k + '\\}\\}', String(vals[k]).replace(/\$/g, '')); });
  d.saveAndClose();
  d = DocumentApp.openById(doc.getId());
  if (/\{\{[A-Z_]+\}\}/.test(d.getBody().getText())) fail_('The disclosure still has an unfilled placeholder.', 'SETUP');
  d.saveAndClose();
  update_('AgentFile', f, { exhibitBDocId: doc.getId(), updatedAt: obNow_() });
  return { docId: doc.getId(), url: 'https://docs.google.com/document/d/' + doc.getId() + '/edit', pdf: Utilities.base64Encode(doc.getAs('application/pdf').getBytes()) };
}
/** E-Sign builds the packet: stamp values + a freshly filled Exhibit B (PDF). Caller must be an admin or the file's own agent. */
ACTIONS.obPacketSource = function (ctx) {
  var b = ctx.body, f = obHookFile_(b, 'OBSRC');
  var caller = get_('Users', String(b.callerId || ''));
  if (!caller || caller.active !== '1' || (!hasRole_(caller, 'admin') && caller.id !== f.userId)) fail_('Onboarding file not found.', 'NOT_FOUND');
  return obPacketSourceData_(f);
};
function obPacketSourceData_(f) {
  if (!f.intakeSubmittedAt && !obIsTest_(f) && !obIsStaff_(f)) fail_('Submit the intake first.', 'INCOMPLETE');
  var data = obPacketData_(f);
  var ex = obIsStaff_(f) ? obStaffDisclosure_(f) : ACTIONS.obExhibitB({ body: { id: f.id, refill: true, pdf: true } });
  data.exhibitPdf = ex.pdf; data.exhibitDocId = ex.docId; data.previousEnvelopeId = f.packetEnvelopeId || '';
  return data;
}
/** 1.13.9 · E-Sign server only (HMAC 'OBTOK'): the file's intake token (same one as in the invite; a fresh one only if it
 *  expired), so a Submit from the admin record link or a signed-in agent goes through the same async send. Caller = admin or the agent. */
ACTIONS.obIntakeTokenHook = function (ctx) {
  var b = ctx.body, f = obHookFile_(b, 'OBTOK');
  var caller = get_('Users', String(b.callerId || ''));
  if (!caller || caller.active !== '1' || (!hasRole_(caller, 'admin') && caller.id !== f.userId)) fail_('Onboarding file not found.', 'NOT_FOUND');
  if (obIsStaff_(f) || f.agentSignedAt || ['invited', 'intake', 'packet_sent'].indexOf(f.status) < 0) fail_('This onboarding can’t be sent.', 'FORBIDDEN');
  return { intakeToken: obIssueIntakeToken_(f) };
};
ACTIONS.obIntakePacketSource = function (ctx) { return obPacketSourceData_(obFileByIntakeToken_(ctx.body.intakeToken)); };
/** E-Sign created (or replaced) the envelope. */
ACTIONS.obPacketLinked = function (ctx) {
  var b = ctx.body, f = obHookFile_(b, 'OBLNK'), env = obLine_(b.envelopeId, 40);
  if (!/^E[A-Z0-9]+$/.test(env)) fail_('Bad envelope id.');
  if (f.agentSignedAt) fail_('The agent already signed.', 'LOCKED');
  var prev = f.packetEnvelopeId || '';
  update_('AgentFile', f, { status: 'packet_sent', packetEnvelopeId: env, packetSentAt: obNow_(), effectiveDate: f.effectiveDate || Utilities.formatDate(new Date(), 'America/Los_Angeles', 'yyyy-MM-dd'), updatedAt: obNow_() });
  audit_(prev && prev !== env ? 'ob_packet_replaced' : 'ob_packet_sent', '', '', { file: f.id, envelope: env, previous: prev });
  return { file: obOut_(f, false), previousEnvelopeId: prev };
};
/** The agent signed (broker countersign still pending): lock the terms. */
ACTIONS.obAgentSigned = function (ctx) {
  var b = ctx.body, f = obHookFile_(b, 'OBSIG');
  if (f.packetEnvelopeId && f.packetEnvelopeId !== String(b.envelopeId)) fail_('Envelope does not match this onboarding.', 'CONFLICT');
  if (!f.agentSignedAt) update_('AgentFile', f, { agentSignedAt: obNow_(), updatedAt: obNow_() });
  audit_('ob_agent_signed', '', '', { file: f.id, envelope: b.envelopeId });
  return { ok: true };
};

/** E-Sign -> TC when the packet is fully signed. HMAC with CDA_HOOK_SECRET over ('OB:'+fileId | envelopeId | ts | sha256(pdf)). */
ACTIONS.obSignedHook = function (ctx) {
  var b = ctx.body, fid = String(b.fileId || '');
  if (!cdaHookOk_({ txnId: 'OB:' + fid, envelopeId: b.envelopeId, ts: b.ts, sig: b.sig, base64: b.base64 })) { audit_('ob_hook_denied', '', '', { file: fid }); fail_('Forbidden', 'FORBIDDEN'); }
  var f = obFile_(fid);
  if (f.packetEnvelopeId && f.packetEnvelopeId !== String(b.envelopeId)) fail_('Envelope does not match this onboarding.', 'CONFLICT');
  if (f.signedFileId) return { already: true };
  obFolders_(f);
  var bytes = b64ToBytes_(b.base64);
  var file = DriveApp.getFolderById(f.agreementsFolderId).createFile(Utilities.newBlob(bytes, 'application/pdf', 'Onboarding packet – ' + obShortName_(f) + ' – Signed.pdf'));
  var patch = { status: obIsStaff_(f) ? 'active' : 'signed', signedAt: obNow_(), signedFileId: file.getId(), updatedAt: obNow_() };
  if (f.referredById && f.referralTier && !obIsTest_(f)) patch.referralActive = '1';
  update_('AgentFile', f, patch);
  if (obIsStaff_(f)) {   // TC / Admin: signing turns on the login and sends the welcome email. No DRE step, no roster, no commission.
    if (f.userId && !obIsTest_(f)) {
      var su2 = get_('Users', f.userId);
      if (su2) {
        if (su2.active !== '1') update_('Users', su2, { active: '1' });
      }
    }
    audit_('ob_active', '', '', { file: f.id, role: obRoleOf_(f), test: obIsTest_(f), staff: true });
    var fw = get_('AgentFile', f.id);
    if (obRoleOf_(f) === 'tc') obSendTcWelcome_(fw); else obSendWelcome_(fw);
    return { ok: true, referrer: null };
  }
  var cap = null;
  if (!obIsTest_(f)) {
    if (f.userId && obIsOwnerUser_(get_('Users', f.userId))) audit_('ob_owner_split_kept', '', '', { file: f.id, userId: f.userId, splitPct: f.splitPct, capBase: f.capBase, note: 'Owner CDA split was not overwritten. The split on this file stays on the agreement only.' });
    else if (f.userId) {
      saveAgentSplit_(f.userId, String(f.splitPct), String(Number(f.capBase) || 0), '');
      if (typeof capSavePlan_ === 'function') capSavePlan_(f.userId, Number(f.capAnnual || f.capBase) || 0, f.capProrate === '1', f.capJoinDate || f.effectiveDate);
    }
    if (patch.referralActive) cap = obApplyReferrerCap_(f.referredById);
  }
  audit_('ob_signed', '', '', { file: f.id, envelope: b.envelopeId, referralCredit: !!patch.referralActive, test: obIsTest_(f) });
  var fw = get_('AgentFile', f.id) || f;
  obSendWelcome_(fw);
  var due = Utilities.formatDate(new Date(Date.now() + OB.DRE_DUE_DAYS * 864e5), 'America/Los_Angeles', 'EEE MMM d');
  obMail_(f, (obOwner_() || {}).email || TC.OWNER_EMAIL, (obIsTest_(f) ? '[TEST] ' : '') + 'Action needed: add ' + obShortName_(f) + ' in DRE eLicensing (due ' + due + ')',
    obMailHtml_('Packet signed – Confirm the DRE affiliation', '<p>The onboarding packet for ' + obEsc_(obName_(f)) + ' (DRE# ' + obEsc_(f.dre) + ') is fully executed.</p>' +
      '<p>Within 5 days (10 CCR §2752): in <a href="https://secure.dre.ca.gov/elicensing/">DRE eLicensing</a>, complete the salesperson/broker-associate affiliation with ENESMA, corp DRE# ' + OB.BROKER.corpDre + '. Then mark it confirmed so the agent goes live on the website and Agent Hub.</p>' +
      obBtn_(OB.ESIGN_URL + '#/onboarding/' + f.id, 'Confirm DRE affiliation')));
  return { ok: true, referrer: cap ? { reduction: cap.reduction, cap: cap.cap } : null };
};

/* ------------------------------ DRE confirmed -> active, roster (welcome already sent on execution; guard still runs) ------------------------------ */
ACTIONS.obConfirmDre = function (ctx) {
  var f = obFile_(ctx.body.id);
  if (f.status !== 'signed') fail_('Confirm the DRE affiliation after the packet is signed.');
  var when = obDate_(ctx.body.date) || Utilities.formatDate(new Date(), 'America/Los_Angeles', 'yyyy-MM-dd');
  if (!obIsTest_(f) && f.userId) {
    var su = get_('Users', f.userId), turnedOn = false;
    if (su && su.active !== '1') { update_('Users', su, { active: '1' }); su.active = '1'; turnedOn = true; }
    try {
      if (su && (obReadUserRoles_(su).indexOf('team_leader') >= 0 || obFileRoles_(f).indexOf('team_leader') >= 0)) obEnsureTeamLeader_(f.userId, f.teamId, ctx.user);
    } catch (eTeam) {
      if (turnedOn) update_('Users', su, { active: '' });
      if (su && obParseRoles_(f.rolesBefore).indexOf('team_leader') < 0 && !obUserLeadsTeam_(su.id)) obApplyUserRoles_(su, obLoginRoles_(obReadUserRoles_(su).filter(function (r) { return r !== 'team_leader'; })), false);
      throw eTeam;
    }
    if (su && obFileRoles_(f).indexOf('team_leader') >= 0 && obReadUserRoles_(su).indexOf('team_leader') < 0) obApplyUserRoles_(su, obLoginRoles_(obReadUserRoles_(su)), true);
  }
  update_('AgentFile', f, { status: 'active', dreConfirmedAt: when, updatedAt: obNow_() });
  var publish = obPublishProfile_(f);
  var welcome = obSendWelcome_(f);
  audit_('ob_active', '', '', { file: f.id, dryRun: obIsTest_(f), botSetupShared: !!(welcome && welcome.botSetupShared) });
  return { file: obOut_(f, true), publish: publish, welcomeSent: !!(welcome && welcome.sent), botSetupShared: !!(welcome && welcome.botSetupShared), botSetupShare: welcome && welcome.botSetupShare };
};
/** Writes the AgentProfiles row (header-addressed). Test files: dry run only. */
function obPublishProfile_(f) {
  var so = f.socials || {};
  var row = { id: f.userId, email: f.email };
  function put(k, v) { if (!obBlank_(v)) row[k] = v; }
  put('dre', f.dre); put('mlsId', f.mlsId);
  OB_SOCIAL_KEYS.forEach(function (k) { put(k, obSocialUrl_(k, so[k])); });
  put('middleName', f.middleName); put('suffix', f.suffix); put('legalName', obName_(f));
  put('bio', obText_(f.bio, 2500));
  put('languages', obLine_(f.languages, 300));
  put('photoUrl', f.photoUrl); put('photoFileId', f.photoFileId);
  var title = obLine_(f.title, 80);
  if (obIsTest_(f)) return { dryRun: true, wouldPublish: { name: obShortName_(f), slug: rosterSlug_(obShortName_(f)), dre: f.dre, title: title || 'Agent' }, to: ['www.enesmarealty.com/agents', 'Agent Hub · Agents'] };
  var haveTitle = (obProfileRead_(f.userId) || {}).title;
  if (title && title !== 'Agent') row.title = title;
  else if (obBlank_(haveTitle)) row.title = 'Agent';
  obProfileUpsert_(f.userId, row);
  return { dryRun: false, slug: rosterSlug_(obShortName_(f)) };
}
function obProfileSheet_() {
  var ss = ss_(), sh = ss.getSheetByName('AgentProfiles');
  if (!sh) { sh = ss.insertSheet('AgentProfiles'); sh.getRange(1, 1, 1, 2).setValues([['id', 'email']]).setFontWeight('bold'); sh.setFrozenRows(1); }
  return sh;
}
function obProfileLocate_(userId, emailHint) {
  var sh = obProfileSheet_(), vals = sh.getDataRange().getValues(), head = vals[0].map(String);
  var ii = head.indexOf('id'), ei = head.indexOf('email');
  var email = String(emailHint || '').trim().toLowerCase();
  if (!email && userId) { try { var u = get_('Users', userId); if (u && u.email) email = String(u.email).trim().toLowerCase(); } catch (eLoc) { } }
  var idAt = -1, emailAt = -1, r;
  if (userId && ii >= 0) { for (r = 1; r < vals.length; r++) if (String(vals[r][ii]) === String(userId)) { idAt = r; break; } }
  if (idAt < 0 && email && ei >= 0) { for (r = 1; r < vals.length; r++) if (String(vals[r][ei] || '').trim().toLowerCase() === email) { emailAt = r; break; } }
  var at = idAt >= 0 ? idAt : emailAt, existing = null;
  if (at >= 0) { existing = {}; head.forEach(function (h, c) { if (h) existing[h] = vals[at][c]; }); }
  return { sh: sh, head: head, row: at >= 0 ? at + 1 : -1, existing: existing };
}
function obProfileRead_(userId) {
  var found = obProfileLocate_(userId, '');
  if (found.row < 0) return null;
  if (obBlank_(found.existing.id) && !obBlank_(userId)) {
    var ii = found.head.indexOf('id');
    if (ii < 0) { found.head.push('id'); ii = found.head.length - 1; found.sh.getRange(1, ii + 1).setValue('id'); }
    found.sh.getRange(found.row, ii + 1).setNumberFormat('@').setValue(cellOut_(String(userId)));
    found.existing.id = String(userId);
  }
  found.existing._row = found.row;
  return found.existing;
}
function obProfileUpsert_(userId, patch) {
  patch = patch || {};
  var found = obProfileLocate_(userId, patch.email);
  var sh = found.sh, head = found.head, row = found.row, existing = found.existing || {}, creating = row < 0;
  if (creating) row = sh.getLastRow() + 1;
  var write = {};
  if ((creating || obBlank_(existing.id)) && !obBlank_(userId)) write.id = String(userId);
  Object.keys(patch).forEach(function (k) {
    if (k === 'id' || obBlank_(patch[k])) return;
    var value = patch[k];
    if (OB_SOCIAL_KEYS.indexOf(k) >= 0 || k === 'twitter') {
      value = obSocialUrl_(k === 'twitter' ? 'x' : k, value);
      if (!value) return;
    }
    write[k] = value;
  });
  write.updatedAt = obNow_();
  Object.keys(write).forEach(function (k) {
    if (head.indexOf(k) < 0) { head.push(k); sh.getRange(1, head.length).setValue(k); }
    sh.getRange(row, head.indexOf(k) + 1).setNumberFormat('@').setValue(cellOut_(write[k]));
  });
}
function obProfileRows_() {
  var sh = obProfileSheet_(), vals = sh.getDataRange().getValues(), head = vals[0].map(String), rows = [];
  for (var r = 1; r < vals.length; r++) {
    var o = { _sheetRow: r + 1 }, any = false;
    head.forEach(function (h, c) { if (!h) return; o[h] = vals[r][c]; if (!obBlank_(vals[r][c])) any = true; });
    if (any) rows.push(o);
  }
  return { sh: sh, head: head, rows: rows };
}
function obUserIdByEmail_(email) {
  var want = String(email || '').trim().toLowerCase(), id = '';
  try {
    all_('Users').forEach(function (u) {
      if (id) return;
      if (String((u && (u.email || u.username)) || '').trim().toLowerCase() === want && u.id) id = String(u.id);
    });
  } catch (eUser) { }
  return id;
}
function obRepairBackup_(items) {
  if (!items || !items.length) return;
  var ss = ss_(), sh = ss.getSheetByName('ProfileRepairBackup');
  if (!sh) {
    sh = ss.insertSheet('ProfileRepairBackup');
    sh.getRange(1, 1, 1, 5).setValues([['repairedAt', 'sourceRow', 'action', 'email', 'snapshot']]).setFontWeight('bold');
    sh.setFrozenRows(1);
  }
  items.forEach(function (item) {
    sh.appendRow([obNow_(), item.sourceRow, item.action, String(item.email || ''), JSON.stringify(item.snapshot)]);
  });
}
/** One-time, idempotent. Normalizes stored social links, dedupes enrique@enesmabroker.com (keeps sheet row 4), and backs up changed rows first. */
function obRepairProfiles_v1121() {
  var pack = obProfileRows_(), sh = pack.sh, head = pack.head.slice(), rows = pack.rows;
  var socialCols = head.filter(function (h) { return OB_SOCIAL_KEYS.indexOf(h) >= 0 || h === 'twitter'; });
  var enrique = 'enrique@enesmabroker.com';
  var dupes = rows.filter(function (o) { return String(o.email || '').trim().toLowerCase() === enrique; });
  var master = null;
  dupes.forEach(function (o) { if (o._sheetRow === 4) master = o; });
  if (!master && dupes.length) master = dupes.slice().sort(function (a, b) { return a._sheetRow - b._sheetRow; })[0];
  var dedupe = !!(master && master._sheetRow === 4 && dupes.length > 1);
  var deleteRows = [], masterPatch = {};
  if (dedupe) {
    dupes.forEach(function (o) {
      if (o._sheetRow === master._sheetRow) return;
      deleteRows.push(o._sheetRow);
      head.forEach(function (h) {
        if (!h || h.charAt(0) === '_') return;
        if (obBlank_(master[h]) && !obBlank_(o[h]) && obBlank_(masterPatch[h])) masterPatch[h] = o[h];
      });
    });
  }
  if (master && (dedupe || dupes.length === 1)) {
    var rightId = obUserIdByEmail_(enrique);
    if (rightId && String(master.id || '') !== rightId) masterPatch.id = rightId;
  }
  var cellWrites = [];
  rows.forEach(function (o) {
    if (deleteRows.indexOf(o._sheetRow) >= 0) return;
    var patch = (master && o._sheetRow === master._sheetRow) ? masterPatch : {};
    socialCols.forEach(function (h) {
      var cur = Object.prototype.hasOwnProperty.call(patch, h) ? patch[h] : o[h];
      if (obBlank_(cur)) return;
      var next = obSocialUrl_(h === 'twitter' ? 'x' : h, cur);
      if (next && next !== String(cur)) patch[h] = next;
    });
    Object.keys(patch).forEach(function (k) {
      if (!k || k.charAt(0) === '_') return;
      if (obBlank_(patch[k]) || String(o[k] == null ? '' : o[k]) === String(patch[k])) return;
      cellWrites.push({ sheetRow: o._sheetRow, key: k, value: patch[k], email: String(o.email || '') });
    });
  });
  var log = [];
  if (!cellWrites.length && !deleteRows.length) {
    log.push('no changes');
    console.log('obRepairProfiles_v1121 ' + log.join('; '));
    return { changed: false, log: log };
  }
  var backup = [], seenBackup = {};
  rows.forEach(function (o) {
    var acts = [];
    if (cellWrites.some(function (w) { return w.sheetRow === o._sheetRow; })) acts.push(master && o._sheetRow === master._sheetRow && dupes.length > 1 ? 'dedupe-master' : 'normalize');
    if (deleteRows.indexOf(o._sheetRow) >= 0) acts.push('dedupe-delete');
    if (!acts.length || seenBackup[o._sheetRow]) return;
    seenBackup[o._sheetRow] = 1;
    var snap = {};
    head.forEach(function (h) { if (h) snap[h] = o[h]; });
    backup.push({ sourceRow: o._sheetRow, action: acts.join('+'), email: o.email || '', snapshot: snap });
  });
  obRepairBackup_(backup);
  cellWrites.forEach(function (w) {
    if (head.indexOf(w.key) < 0) { head.push(w.key); sh.getRange(1, head.length).setValue(w.key); }
    sh.getRange(w.sheetRow, head.indexOf(w.key) + 1).setNumberFormat('@').setValue(cellOut_(w.value));
    log.push('row ' + w.sheetRow + ' ' + w.email + ' ' + w.key);
  });
  deleteRows.sort(function (a, b) { return b - a; }).forEach(function (n) { sh.deleteRow(n); log.push('deleted row ' + n); });
  if (dedupe) log.push('kept enrique row ' + master._sheetRow);
  console.log('obRepairProfiles_v1121 ' + log.join('; '));
  return { changed: true, log: log };
}
function obSendWelcome_(f) {
  if (f.welcomeSentAt) return { sent: false, already: true, botSetupShared: false };
  var share = obShareBotSetupDoc_(f);
  var ok = obMail_(f, f.email, (obIsTest_(f) ? '[TEST] ' : '') + 'Welcome to ENESMA Realty – your tools and logins', obWelcomeHtml_(f), obWelcomeText_(f));
  if (ok) { obEnsureDreRemindCol_(); update_('AgentFile', f, { welcomeSentAt: obNow_(), dreTransferRemind: 'open' }); }
  return { sent: !!ok, botSetupShared: !!share.shared, botSetupShare: share };
}

/** Roster gate: an agent with an onboarding file shows publicly only while that file is active. Test files never have a user,
 *  and their email (the owner's) is never used for gating. Matches on user id or email (the feed may drop ids). */
function obRosterHiddenSet_() {
  var last = {}, owner = obOwner_(), ownerId = owner && owner.id, ownerEmail = String((owner && owner.email) || '').toLowerCase();
  all_('AgentFile').forEach(function (x) { if (x.userId && x.isTest !== '1') last[x.userId] = x; });
  var hide = {};
  Object.keys(last).forEach(function (k) {
    var x = last[k];
    if (ownerId && x.userId === ownerId) return;
    if (ownerEmail && String(x.email || '').toLowerCase() === ownerEmail) return;
    if (x.status !== 'active' || obIsStaff_(x)) { hide['id:' + x.userId] = 1; if (x.email) hide['em:' + String(x.email).toLowerCase()] = 1; }
  });
  return hide;
}
(function () {
  if (typeof rosterHandlePublicAgents_ !== 'function') return;
  var base = rosterHandlePublicAgents_;
  rosterHandlePublicAgents_ = function () {
    var out = base.apply(this, arguments);
    try {
      var hide = obRosterHiddenSet_();
      out.agents = (out.agents || []).filter(function (a) { return !hide['id:' + a.id] && !hide['em:' + String(a.email || '').toLowerCase()]; }).map(function (a) {
        if (!a) return a;
        if (a.website) { var web = obSocialUrl_('website', a.website); if (web) a.website = web; }
        if (a.links && a.links.length) {
          a.links = a.links.map(function (link) {
            if (!link) return null;
            var key = String(link.label || '').toLowerCase();
            if (key === 'twitter') key = 'x';
            var href = OB_SOCIAL_KEYS.indexOf(key) >= 0 ? obSocialUrl_(key, link.href) : (obHttpsPass_(link.href) || '');
            if (!href) return null;
            return { label: link.label, href: href };
          }).filter(Boolean);
        }
        return a;
      });
    } catch (e) { console.error('ob roster gate ' + e.message); }
    return out;
  };
})();

/* ------------------------------ offboarding ------------------------------ */
var OB_MANUAL_STEPS = [['dre', 'DRE eLicensing: broker discontinuation of affiliation filed (B&P §10161.8(d) – immediately)'],
  ['mls', 'CRMLS / CVAR notified (MLS & lockbox access ended)'], ['exit', 'Exit interview done'], ['brand', 'Agent removed ENESMA branding (website, signs, email signature, voicemail)']];
ACTIONS.obOffboard = function (ctx) {
  var b = ctx.body, f = obFile_(b.id);
  if (['active', 'signed', 'offboarding'].indexOf(f.status) < 0) fail_('Only an onboarded agent can be offboarded.');
  var test = obIsTest_(f), log = [], now = obNow_();
  var ck = f.checklist || {};
  update_('AgentFile', f, { status: 'offboarding', offboardStartedAt: f.offboardStartedAt || now, termReason: obText_(b.reason, 500) || f.termReason, updatedAt: now });
  // 1. Transaction Center user (Hub + TC + E-Sign rely on it): disable + revoke sessions.
  var u = f.userId ? get_('Users', f.userId) : null;
  var linked = obLinked_(f), keepOn = linked && obLoginWasActive_(f);
  if (u && u.owner === '1') fail_('The owner account cannot be offboarded.', 'FORBIDDEN');
  if (test) log.push({ step: 'user', dryRun: true, text: 'Would disable the TC user and sign out every session (Hub, Transaction Center, E-Sign).' });
  else if (u) {
    var end = obApplyOffboard_(u, f);
    keepOn = end.stayOn;
    log.push({ step: 'user', text: end.stayOn ? (obIsStaff_(f) ? 'Staff role removed. The login stays on for the roles that remain.' : 'Agent and Team Leader removed. The login stays on for the roles that remain.') : 'Transaction Center user disabled; all sessions signed out (Hub, TC, E-Sign lock out within 5 min).' });
  }
  // 2. Drive shares stay when any role still uses this login.
  if (!keepOn) {
    log.push(obRemoveShares_(f, u, test));
    log.push(obUnshareBotSetupDoc_([f.email, u && u.email], test));
  } else log.push({ step: 'drive', text: 'Login stays on: Drive shares were left in place.' });
  // 3. Roster: Users.active cleared + file not active => publicAgents drops them from www and Agent Hub.
  log.push({ step: 'roster', dryRun: test, text: test ? 'Would remove from www + Agent Hub rosters (test agent was never published).' : 'Removed from the public roster feed (www.enesmarealty.com/agents and Agent Hub).' });
  // 4. Referral credit this agent generated for someone else.
  if (f.referralActive === '1') {
    update_('AgentFile', f, { referralActive: '' });
    var cap = test ? null : obApplyReferrerCap_(f.referredById);
    log.push({ step: 'referral', dryRun: test, text: 'Removed the ' + obFmtMoney_(OB.REF_TIERS[f.referralTier] || 0) + ' cap-reduction credit from the referring agent' + (cap ? ' (cap now ' + obFmtMoney_(cap.cap) + ').' : '.') });
  } else log.push({ step: 'referral', text: 'No referral credit to remove.' });
  // 5. Transaction coordinators on the agent's open files keep access to finish them.
  var open = u ? all_('Transactions').filter(function (t) { return t.agentId === u.id && ['closed', 'cancelled', 'canceled', 'archived'].indexOf(String(t.status)) < 0; }) : [];
  var tcIds = {}; open.forEach(function (t) { if (t.tcId) tcIds[t.tcId] = 1; });
  log.push({ step: 'tc', text: open.length + ' open file(s); ' + Object.keys(tcIds).length + ' transaction coordinator(s) keep access to finish them. The agent can export files and clients before access ends.' });
  OB_MANUAL_STEPS.forEach(function (s) { if (ck[s[0]] === undefined) ck[s[0]] = ''; });
  ck.auto = log; update_('AgentFile', f, { checklist: ck, updatedAt: obNow_() });
  audit_('ob_offboard_run', '', '', { file: f.id, test: test });
  return { file: obOut_(f, true), log: log, manual: OB_MANUAL_STEPS, esignUserId: keepOn ? '' : f.userId };
};
function obRemoveShares_(f, u, test) {
  if (!u || !u.email) return { step: 'drive', text: test ? 'Test agent has no Drive shares.' : 'No user email on file.' };
  var email = String(u.email).toLowerCase(), removed = 0, checked = 0;
  var ids = [f.folderId, u.folderId, u.txnFolderId, u.crmFolderId].filter(Boolean);
  try {
    var it = DriveApp.searchFiles("'" + email.replace(/'/g, "\\'") + "' in readers or '" + email.replace(/'/g, "\\'") + "' in writers");
    while (it.hasNext() && checked < 500) { var x = it.next(); checked++; if (!test) { try { x.removeViewer(email); } catch (e) { } try { x.removeEditor(email); } catch (e2) { } } removed++; }
    var fit = DriveApp.searchFolders("'" + email.replace(/'/g, "\\'") + "' in readers or '" + email.replace(/'/g, "\\'") + "' in writers");
    while (fit.hasNext() && checked < 1000) { var y = fit.next(); checked++; if (!test) { try { y.removeViewer(email); } catch (e) { } try { y.removeEditor(email); } catch (e2) { } } removed++; }
  } catch (e) { return { step: 'drive', error: true, text: 'Drive share search failed: ' + e.message + '. Remove shares by hand.' }; }
  ids.forEach(function (id) { var fo = folderById_(id); if (fo && !test) { try { fo.removeViewer(email); } catch (e) { } try { fo.removeEditor(email); } catch (e2) { } } });
  return { step: 'drive', dryRun: test, text: (test ? 'Would remove ' : 'Removed ') + removed + ' Drive share(s) for ' + email + '.' };
}
ACTIONS.obChecklist = function (ctx) {
  var f = obFile_(ctx.body.id), ck = f.checklist || {}, key = String(ctx.body.key || '');
  if (!OB_MANUAL_STEPS.some(function (s) { return s[0] === key; })) fail_('Unknown checklist item.');
  ck[key] = ctx.body.done ? obNow_() : '';
  var p = { checklist: ck, updatedAt: obNow_() };
  if (f.status === 'offboarding' && OB_MANUAL_STEPS.every(function (s) { return ck[s[0]]; })) { p.status = 'terminated'; p.terminatedAt = obNow_(); }
  update_('AgentFile', f, p);
  return { file: obOut_(f, true) };
};
ACTIONS.obCancel = function (ctx) {
  var f = obFile_(ctx.body.id);
  if (['signed', 'active', 'offboarding', 'terminated'].indexOf(f.status) >= 0) fail_('Use Offboard for a signed agent.');
  var u = f.userId ? get_('Users', f.userId) : null;
  if (u && obLinked_(f) && obLoginWasActive_(f)) obRestoreLinkedUser_(u, f);
  else if (u && obLinked_(f)) { obRestoreLinkedUser_(u, f); obDisableRehire_(u, f); }
  else if (u && u.owner !== '1') { obFlagLedTeams_(u.id); update_('Users', u, { active: '' }); revokeSessions_(u.id, null); }
  obClearIntakeToken_(f);
  update_('AgentFile', f, { status: 'canceled', referralActive: '', updatedAt: obNow_() });
  audit_('ob_canceled', '', '', { file: f.id });
  return { file: obOut_(f, true), esignEnvelopeId: f.packetEnvelopeId, agentName: obShortName_(f) };
};
/** Deletes a TEST onboarding: trashes its _Test folder and removes the AgentFile row. Never touches real data. */
ACTIONS.obPurgeTest = function (ctx) {
  var f = obFile_(ctx.body.id);
  if (!obIsTest_(f) || f.userId) fail_('Only a test onboarding can be deleted.', 'FORBIDDEN');
  obClearIntakeToken_(f);
  var fo = folderById_(f.folderId); if (fo) fo.setTrashed(true);
  sheet_('AgentFile').deleteRow(f._row); if (CTX) delete CTX.cache.AgentFile;
  audit_('ob_test_purged', '', '', { file: f.id });
  return { purged: true };
};

function obDeleteRowsWhere_(table, pred) {
  var rows = all_(table).filter(pred).map(function (r) { return r._row; }).sort(function (a, b) { return b - a; });
  rows.forEach(function (n) { sheet_(table).deleteRow(n); });
  if (CTX) delete CTX.cache[table];
}
function obTrashFolder_(id) { if (!id) return; var fo = folderById_(id); if (fo) try { fo.setTrashed(true); } catch (e) { } }

/** Owner only. Deletes a TEST onboarding (any state) or a CANCELED one that nobody signed. Wipes everything tied to it:
 *  the TC login user, AgentFile, AgentProfiles, EB_Agents, team and referral links, sessions, invite codes, and the
 *  Drive folders (Agent Roster & Profiles/<name> or _Test, and the user's Agents home). E-Sign voids the packet first.
 *  A real agent who has signed or is active is never deleted here. The owner account is never deleted. */
ACTIONS.obDeleteRecord = function (ctx) {
  var f = obFile_(ctx.body.id), test = obIsQa_(f);
  if (!test && f.status !== 'canceled') fail_('Only a test or a canceled onboarding can be deleted.', 'FORBIDDEN');
  if (!test && (f.agentSignedAt || f.signedFileId || f.signedAt || f.status === 'active')) fail_('This record is kept: the agent signed.', 'RETENTION');
  var uid = f.userId || '', u = uid ? get_('Users', uid) : null;
  if (u && (u.owner === '1' || obLinked_(f))) {
    if (obLinked_(f)) { obRestoreLinkedUser_(u, f); obDisableRehire_(u, f); }
    obTrashFolder_(f.folderId);
    obClearIntakeToken_(f);
    var ownerEnv = f.packetEnvelopeId || '';
    sheet_('AgentFile').deleteRow(f._row); if (CTX) delete CTX.cache.AgentFile;
    audit_('ob_record_deleted', '', '', { file: f.id, test: test, envelope: ownerEnv, user: uid, userDeleted: false });
    return { deleted: true, esignEnvelopeId: ownerEnv, test: test, userId: '', userDeleted: false };
  }
  obTrashFolder_(f.folderId);
  if (u && u.folderId && u.folderId !== f.folderId) obTrashFolder_(u.folderId);
  if (uid) {
    all_('Teams').forEach(function (t) {
      if (t.deleted === '1') return;
      var ids = String(t.memberIds || '').split(',').filter(String).filter(function (id) { return id !== uid; });
      var patch = null;
      if (ids.join(',') !== String(t.memberIds || '')) patch = { memberIds: ids.join(','), updatedAt: obNow_() };
      if (t.leaderId === uid) {
        patch = patch || { updatedAt: obNow_() };
        if (!ids.length) { patch.deleted = '1'; patch.deletedAt = obNow_(); patch.leaderId = ''; }
        else patch.leaderId = t.leaderId;   // leave the stored id; the member list no longer includes them
      }
      if (patch) update_('Teams', t, patch);
    });
    all_('AgentFile').forEach(function (x) {
      if (x.id !== f.id && x.referredById === uid) update_('AgentFile', x, { referredById: '', referralTier: '', referralActive: '', updatedAt: obNow_() });
    });
    try { var pr = obProfileRead_(uid); if (pr && pr._row) obProfileSheet_().deleteRow(pr._row); } catch (e) { }
    try { obDeleteRowsWhere_('EB_Agents', function (r) { return r.id === uid; }); } catch (e) { }
    try { obDeleteRowsWhere_('Sessions', function (r) { return r.userId === uid; }); } catch (e) { }
    try { obDeleteRowsWhere_('TrustedDevices', function (r) { return r.userId === uid; }); } catch (e) { }
    try { CacheService.getScriptCache().remove('pc_' + uid); } catch (e) { }
    try { if (typeof props_ === 'function') props_().deleteProperty('OB_CAPBASE_' + uid); } catch (e) { }
  }
  obClearIntakeToken_(f);
  var others = uid ? all_('AgentFile').filter(function (x) { return x.id !== f.id && x.userId === uid; }) : [];
  var userDeleted = false;
  if (u && !others.length) { sheet_('Users').deleteRow(u._row); if (CTX) delete CTX.cache.Users; userDeleted = true; }
  var env = f.packetEnvelopeId || '';
  sheet_('AgentFile').deleteRow(f._row); if (CTX) delete CTX.cache.AgentFile;
  audit_('ob_record_deleted', '', '', { file: f.id, test: test, envelope: env, user: uid, userDeleted: userDeleted });
  return { deleted: true, esignEnvelopeId: env, test: test, userId: uid, userDeleted: userDeleted };
};
ADMIN_ACTIONS.obDeleteRecord = true;

/** Assigning a TC to a transaction (new file or later) needs the agent to confirm a written TC agreement is on file. Removing a TC needs nothing. */
(function () {
  ['createTransaction', 'setTransactionTc'].forEach(function (name) {
    var base = ACTIONS[name]; if (!base) return;
    ACTIONS[name] = function (ctx) {
      var b = ctx.body || {}, ok = b.tcAgreementOnFile === true || b.tcAgreementOnFile === 'true' || b.tcAgreementOnFile === '1';
      if (b.tcId && !ok) fail_('Confirm “Written TC agreement on file” before assigning a TC.', 'BAD_REQUEST');
      var out = base(ctx);
      if (b.tcId) audit_('tc_agreement_confirmed', String(b.id || (out && out.id) || ''), '', { action: name, tcId: String(b.tcId), by: ctx.user && ctx.user.id });
      return out;
    };
  });
})();

/* ------------------------------ 1.12.0 · role-based access ------------------------------ */
/* The onboarding list and records are readable by any admin (obList, obGet, obReferrals, obTeams); everything that creates, edits,
 * confirms, offboards, cancels or deletes is the broker's (owner's) alone. Commission split / cap edits too (setAgentSplit). */
(function () {
  ['obStart', 'obSaveAdmin', 'obVerifyLicense', 'obConfirmDre', 'obOffboard', 'obChecklist', 'obCancel', 'obPurgeTest', 'obDeleteRecord', 'obResendInvite', 'obTeamAdd', 'setAgentSplit'].forEach(function (name) {
    var base = ACTIONS[name]; if (!base) return;
    ACTIONS[name] = function (ctx) {
      if (!obIsOwner_(ctx)) { audit_('access_denied', '', '', { action: name }); fail_('Only the broker can do that.', 'FORBIDDEN'); }
      return base(ctx);
    };
  });
})();
ACTIONS.obSetRole = function (ctx) {
  if (!obIsOwner_(ctx)) { audit_('access_denied', '', '', { action: 'obSetRole' }); fail_('Only the broker can do that.', 'FORBIDDEN'); }
  var f = obFile_(ctx.body.id);
  if (f.status === 'canceled' || f.status === 'terminated') fail_('This onboarding is closed.');
  if (obFileBlocksStart_(f.status)) fail_('Change the role once the packet is complete.');
  var raw = (ctx.body.roles !== undefined && ctx.body.roles !== null && String(ctx.body.roles) !== '') ? ctx.body.roles : ctx.body.role;
  var desired = obSortOnboard_(raw);
  if (!desired.length) fail_('Choose a role: Agent, Team Leader, TC or Admin.');
  var wasStaff = obIsStaff_(f);
  var u = f.userId ? get_('Users', f.userId) : null;
  var held = u ? obWithLed_(u, obReadUserRoles_(u)) : [];
  var hadLicensee = held.indexOf('agent') >= 0 || held.indexOf('team_leader') >= 0;
  var wantLicensee = desired.indexOf('agent') >= 0 || desired.indexOf('team_leader') >= 0;
  if (wasStaff && !hadLicensee && wantLicensee) fail_('Licensed agents and staff are onboarded differently. Add Agent or Team Leader with Start Onboarding.');
  if (!wasStaff && !wantLicensee) fail_('Licensed agents and staff are onboarded differently. Offboard and onboard again to switch between them.');
  if (wasStaff && hadLicensee && !wantLicensee) fail_('Licensed agents and staff are onboarded differently. Offboard and onboard again to switch between them.');
  var fileRoles = wasStaff ? desired.filter(function (r) { return r === 'tc' || r === 'admin'; }) : desired.slice();
  if (wasStaff && !fileRoles.length) fail_('Licensed agents and staff are onboarded differently. Add Agent or Team Leader with Start Onboarding.');
  var ownerUser = obIsOwnerUser_(u);
  if (desired.indexOf('admin') >= 0 && u && held.indexOf('admin') < 0 && !obIsOwner_(ctx)) fail_('Only Enrique can make someone an admin.', 'FORBIDDEN');
  if (u && held.indexOf('admin') >= 0 && desired.indexOf('admin') < 0 && !ownerUser) fail_('Only Enrique can remove an admin.', 'FORBIDDEN');
  if (u) obKeepTeamLeader_(u.id, desired);
  if (u && !obIsTest_(f) && desired.indexOf('team_leader') >= 0 && (u.active === '1' || ownerUser) && (f.status === 'signed' || f.status === 'active')) obEnsureTeamLeader_(u.id, f.teamId, ctx.user);
  var roles = obOrderLogin_(obLoginRoles_(desired));
  if (ownerUser && roles.indexOf('admin') < 0) roles.unshift('admin');
  if (ownerUser && obPrimaryLogin_(roles) !== 'admin') fail_('The owner account cannot change role.', 'FORBIDDEN');
  var cur = obFileRoles_(f).join(',');
  update_('AgentFile', f, { onboardRole: obStoreRole_(fileRoles), teamRole: fileRoles.indexOf('team_leader') >= 0 ? 'leader' : '', updatedAt: obNow_() });
  if (u && !obIsTest_(f)) {
    obApplyUserRoles_(u, roles, desired.indexOf('team_leader') >= 0);
    if (!ownerUser) revokeSessions_(u.id, null);
  }
  audit_('ob_role_changed', '', '', { file: f.id, from: cur, to: desired.join(',') });
  return { file: obOut_(f, true), changed: true };
};
ADMIN_ACTIONS.obSetRole = true;
(function () {
  function decorate(pu, u) {
    if (!pu || !u) return pu;
    pu.roles = obWithLed_(u, obReadUserRoles_(u));
    if (obIsOwnerUser_(u) && pu.roles.indexOf('admin') < 0) pu.roles.unshift('admin');
    if (obIsOwnerUser_(u)) pu.owner = true;
    return pu;
  }
  ['me', 'login', 'loginWithToken'].forEach(function (name) {
    var base = ACTIONS[name]; if (typeof base !== 'function') return;
    ACTIONS[name] = function (ctx) {
      obApplyAccessRank_(ctx);
      var out = base(ctx);
      var u = out && out.user ? get_('Users', out.user.id) : null;
      if (u) decorate(out.user, u);
      return out;
    };
  });
  if (typeof ACTIONS.listUsers === 'function') {
    var baseList = ACTIONS.listUsers;
    ACTIONS.listUsers = function (ctx) {
      obApplyAccessRank_(ctx);
      var out = baseList(ctx);
      var list = Array.isArray(out) ? out : (out && out.users) || [];
      list.forEach(function (pu) { var u = pu && get_('Users', pu.id); if (u) decorate(pu, u); });
      return out;
    };
  }
  if (typeof ACTIONS.listPeople === 'function') {
    var basePeople = ACTIONS.listPeople;
    ACTIONS.listPeople = function (ctx) {
      obApplyAccessRank_(ctx);
      var out = basePeople(ctx);
      if (!out || !out.tcs) return out;
      var have = {};
      out.tcs.forEach(function (t) { if (t && t.id) have[t.id] = 1; });
      all_('Users').forEach(function (u) {
        if (!u || u.active !== '1' || have[u.id] || obReadUserRoles_(u).indexOf('tc') < 0) return;
        out.tcs.push({ id: u.id, name: displayName_(u), firstName: u.firstName || '', lastName: u.lastName || '' });
        have[u.id] = 1;
      });
      return out;
    };
  }
  function obSyncFilesToUser_(u) {
    var held = obReadUserRoles_(u);
    all_('AgentFile').forEach(function (f) {
      if (!f || f.userId !== u.id || f.isTest === '1' || f.status === 'canceled' || f.status === 'terminated') return;
      var fileRoles = obFileRoles_(f);
      var next = fileRoles.filter(function (r) { return held.indexOf(r) >= 0; });
      if (!next.length || obIsStaff_(f) !== ((obPacketRole_(next) === 'tc' || obPacketRole_(next) === 'admin'))) return;
      var stored = obStoreRole_(next), team = next.indexOf('team_leader') >= 0 ? 'leader' : '';
      if (stored !== obStoreRole_(fileRoles) || String(f.teamRole || '') !== team) update_('AgentFile', f, { onboardRole: stored, teamRole: team, updatedAt: obNow_() });
    });
  }
  function writeRoles(ctx, u, incoming, allowLicensee) {
    var want = obParseRoles_(incoming);
    if (!want.length) fail_('Choose at least one role.');
    if (ctx.user && u.id === ctx.user.id) fail_('You can’t change your own roles.', 'FORBIDDEN');
    var cur = obReadUserRoles_(u);
    if (want.indexOf('team_leader') >= 0 && want.indexOf('agent') < 0) want.push('agent');
    var hadLicensee = cur.indexOf('agent') >= 0 || cur.indexOf('team_leader') >= 0;
    var wantLicensee = want.indexOf('agent') >= 0 || want.indexOf('team_leader') >= 0;
    if (!allowLicensee && wantLicensee && !hadLicensee) fail_('Add Agent or Team Leader with Start Onboarding.', 'FORBIDDEN');
    if (!allowLicensee && hadLicensee && !wantLicensee) fail_('Licensed agents and staff are onboarded differently. Offboard and onboard again to switch between them.', 'FORBIDDEN');
    if (want.indexOf('admin') >= 0 && cur.indexOf('admin') < 0 && !obIsOwner_(ctx)) fail_('Only Enrique can make someone an admin.', 'FORBIDDEN');
    if (cur.indexOf('admin') >= 0 && want.indexOf('admin') < 0 && !obIsOwner_(ctx)) fail_('Only Enrique can remove an admin.', 'FORBIDDEN');
    if (obIsOwnerUser_(u) && want.indexOf('admin') < 0) want.unshift('admin');
    if (obIsOwnerUser_(u) && obPrimaryLogin_(want) !== 'admin') fail_('The owner account cannot change role.', 'FORBIDDEN');
    obKeepTeamLeader_(u.id, want);
    if (want.indexOf('team_leader') >= 0 && (u.active === '1' || obIsOwnerUser_(u))) obEnsureTeamLeader_(u.id, null, ctx.user);
    var applied = obApplyUserRoles_(u, obLoginRoles_(want), want.indexOf('team_leader') >= 0);
    obSyncFilesToUser_(get_('Users', u.id) || u);
    return applied;
  }
  if (typeof ACTIONS.updateUser === 'function') {
    var baseUpdate = ACTIONS.updateUser;
    ACTIONS.updateUser = function (ctx) {
      obApplyAccessRank_(ctx);
      var b = ctx.body || {}, incoming = b.roles;
      if (incoming) delete b.roles;
      var out = baseUpdate(ctx);
      if (incoming) {
        var u = get_('Users', b.userId);
        if (!u) return out;
        var applied = writeRoles(ctx, u, incoming, false);
        if (out && out.user && applied) { out.user.role = applied.role; out.user.roles = applied.roles; if (obIsOwnerUser_(u)) out.user.owner = true; }
      }
      return out;
    };
  }
  if (typeof ACTIONS.createUser === 'function') {
    var baseCreate = ACTIONS.createUser;
    ACTIONS.createUser = function (ctx) {
      obApplyAccessRank_(ctx);
      var b = ctx.body || {}, incoming = b.roles;
      if (incoming) {
        var previewWant = obParseRoles_(incoming);
        if (!previewWant.length) fail_('Choose at least one role.');
        if (previewWant.indexOf('admin') >= 0 && !obIsOwner_(ctx)) fail_('Only Enrique can make someone an admin.', 'FORBIDDEN');
        delete b.roles;
      }
      var out = baseCreate(ctx);
      if (incoming && out && out.user) {
        var created = get_('Users', out.user.id);
        try {
          var applied = writeRoles(ctx, created, incoming, true);
          if (applied) { out.user.role = applied.role; out.user.roles = applied.roles; }
        } catch (eCreate) {
          try { if (created && created._row) sheet_('Users').deleteRow(created._row); if (CTX) delete CTX.cache.Users; } catch (eDel) { }
          throw eCreate;
        }
      }
      return out;
    };
  }
  if (typeof hasRole_ === 'function') {
    var baseHas = hasRole_;
    hasRole_ = function (u, role) {
      var mine = u ? obReadUserRoles_(u) : [];
      var sheetLead = !!(u && (u.active === '1' || obIsOwnerUser_(u)) && obLeadsTeam_(u.id));
      if (role === 'agent' && (mine.indexOf('agent') >= 0 || mine.indexOf('team_leader') >= 0 || sheetLead)) return true;
      if (role === 'tc' && mine.indexOf('tc') >= 0) return true;
      if (role === 'admin' && (mine.indexOf('admin') >= 0 || obIsOwnerUser_(u))) return true;
      if (role === 'team_leader' && (mine.indexOf('team_leader') >= 0 || sheetLead)) return true;
      return baseHas(u, role);
    };
  }
  Object.keys(ACTIONS).forEach(function (name) {
    var base = ACTIONS[name];
    if (typeof base !== 'function' || base.__obRank) return;
    var wrapped = function (ctx) { obApplyAccessRank_(ctx); return base(ctx); };
    wrapped.__obRank = true;
    ACTIONS[name] = wrapped;
  });
})();

/* ------------------------------ profile editor (Agent Hub, every signed-in agent) ------------------------------ */
var OB_PROFILE_KEYS = ['title', 'bio', 'languages', 'website', 'websiteLabel', 'facebook', 'instagram', 'tiktok', 'x', 'linkedin', 'youtube', 'zillow', 'mlsId'];
ACTIONS.profileGet = function (ctx) {
  var u = ctx.user, p = obProfileRead_(u.id) || {}, f = all_('AgentFile').filter(function (x) { return x.userId === u.id; }).pop();
  var out = { id: u.id, name: displayName_(u), email: u.email, phone: u.phone || '', dre: String(p.dre || (f && f.dre) || ''), locked: ['name', 'dre'] };
  OB_PROFILE_KEYS.forEach(function (k) { out[k] = String(p[k] || (k === 'mlsId' && f ? f.mlsId : '') || ''); });
  out.middleName = String((f && f.middleName) || p.middleName || '');
  out.suffix = String((f && f.suffix) || p.suffix || '');
  out.legalName = f ? obName_(f) : String(p.legalName || out.name || '');
  return { profile: out };
};
ACTIONS.profileSave = function (ctx) {
  var u = ctx.user, v = ctx.body.values || {}, patch = {};
  if (v.name !== undefined || v.dre !== undefined || v.firstName !== undefined || v.lastName !== undefined) fail_('Name and DRE# can only be changed by the broker.', 'FORBIDDEN');
  OB_PROFILE_KEYS.forEach(function (k) {
    if (v[k] === undefined) return;
    var s = k === 'bio' ? obText_(v[k], 2500) : obLine_(v[k], 300);
    if (['website', 'facebook', 'instagram', 'tiktok', 'x', 'linkedin', 'youtube', 'zillow'].indexOf(k) >= 0) s = obSocialUrl_(k, v[k]);
    if (obBlank_(s)) return;
    patch[k] = s;
  });
  if (v.phone !== undefined) update_('Users', u, { phone: cleanPhone_(v.phone) });
  if (!patch.dre) { var f = all_('AgentFile').filter(function (x) { return x.userId === u.id; }).pop(); if (f && f.dre && !(obProfileRead_(u.id) || {}).dre) patch.dre = f.dre; }
  patch.email = u.email;
  obProfileUpsert_(u.id, patch);
  var f2 = all_('AgentFile').filter(function (x) { return x.userId === u.id; }).pop();
  if (f2 && patch.mlsId !== undefined) update_('AgentFile', f2, { mlsId: patch.mlsId, updatedAt: obNow_() });
  audit_('profile_saved', '', '', { keys: Object.keys(patch).join(',') });
  return ACTIONS.profileGet(ctx);
};
/** Login email change: a 6-digit code goes to the NEW address; nothing changes until it is entered. */
ACTIONS.emailChangeStart = function (ctx) {
  var u = ctx.user, email = String(ctx.body.newEmail || '').trim().toLowerCase();
  if (!validEmail_(email) || email.length > 120) fail_('Enter a valid email address.');
  if (email === String(u.email).toLowerCase()) fail_('That is already your login email.');
  if (findUser_(email)) fail_('Another user already has that email.');
  if (!verifyPassword_(String(ctx.body.password || ''), u.passHash)) fail_('Your current password is incorrect.');
  var b = randomBytes_(), n = ((b[0] & 0x7f) * 16777216 + (b[1] + 128) * 65536 + (b[2] + 128) * 256 + (b[3] + 128)) % 1000000, code = ('000000' + n).slice(-6);
  CacheService.getScriptCache().put('emc_' + u.id, JSON.stringify({ email: email, h: hmac_('emc:' + u.id + ':' + email + ':' + code), tries: 0 }), TC.CODE_TTL_S);
  MailApp.sendEmail({ to: email, subject: 'ENESMA Realty: confirm your new login email', name: 'ENESMA Realty', body: 'Your confirmation code is ' + code + ' (expires in 30 minutes).',
    htmlBody: obMailHtml_('Confirm your new login email', '<p>Enter this code in the Agent Hub to make <b>' + obEsc_(email) + '</b> your login:</p><p style="font-size:30px;letter-spacing:.3em;font-weight:700">' + code + '</p><p>It expires in 30 minutes. If you didn’t ask for this, ignore this email.</p>') });
  audit_('email_change_code_sent', '', '', { to: email });
  return { sent: true, to: email };
};
ACTIONS.emailChangeVerify = function (ctx) {
  var u = ctx.user, cache = CacheService.getScriptCache(), raw = cache.get('emc_' + u.id), rec = raw ? JSON.parse(raw) : null;
  var code = String(ctx.body.code || '').replace(/\D/g, '');
  if (!rec || rec.tries >= TC.CODE_MAX_TRIES) { cache.remove('emc_' + u.id); fail_('That code is invalid or expired. Start again.', 'CODE'); }
  if (!safeEq_(hmac_('emc:' + u.id + ':' + rec.email + ':' + code), rec.h)) { rec.tries++; cache.put('emc_' + u.id, JSON.stringify(rec), TC.CODE_TTL_S); fail_('That code is invalid or expired.', 'CODE'); }
  if (findUser_(rec.email)) fail_('Another user already has that email.');
  cache.remove('emc_' + u.id);
  var old = u.email;
  update_('Users', u, { username: rec.email, email: rec.email });
  var f = all_('AgentFile').filter(function (x) { return x.userId === u.id; }).pop(); if (f) update_('AgentFile', f, { email: rec.email, updatedAt: obNow_() });
  try { if (old) DriveApp.getFileById(OB.BOT_SETUP_DOC_ID).removeViewer(old); } catch (eShare) { }
  try { obDrivePermissionCreate_(OB.BOT_SETUP_DOC_ID, rec.email); } catch (eShare2) { }
  if (obProfileRead_(u.id)) obProfileUpsert_(u.id, { email: rec.email });
  revokeSessions_(u.id, (CTX && CTX.session) || null);
  audit_('login_email_changed', '', '', { from: old, to: rec.email });
  try { MailApp.sendEmail({ to: old, subject: 'ENESMA Realty: your login email changed', name: 'ENESMA Realty', body: 'Your ENESMA login email was changed to ' + rec.email + '. If this wasn’t you, contact the broker at (909) 566-0505 right away.' }); } catch (e) { }
  return { user: publicUser_(u) };
};

/* ------------------------------ daily reminders (install once: obInstallTrigger) ------------------------------ */
function obInstallTrigger() {
  ScriptApp.getProjectTriggers().forEach(function (t) { if (t.getHandlerFunction() === 'obDaily') ScriptApp.deleteTrigger(t); });
  ScriptApp.newTrigger('obDaily').timeBased().everyDays(1).atHour(7).inTimezone('America/Los_Angeles').create();
}
function obDaily() {
  CTX = { body: {}, user: null, cache: {} };
  var now = new Date(), today = Utilities.formatDate(now, 'America/Los_Angeles', 'yyyy-MM-dd'), owner = (obOwner_() || {}).email || TC.OWNER_EMAIL;
  var remindHour = Number(Utilities.formatDate(now, 'America/Los_Angeles', 'H'));
  obEnsureDreRemindCol_();
  all_('AgentFile').forEach(function (f) {
    if (['active', 'signed'].indexOf(f.status) >= 0 && f.drivesClients === '1' && f.insExpires) {
      var days = Math.round((new Date(f.insExpires + 'T12:00:00') - new Date(today + 'T12:00:00')) / 864e5);
      OB.INS_REMIND_DAYS.forEach(function (d) {
        var key = f.insExpires + ':' + d;
        if (days <= d && String(f.insReminded || '').indexOf(key) < 0 && days >= -1) {
          var msg = '<p>The auto insurance on file for ' + obEsc_(obName_(f)) + ' ' + (days < 0 ? 'expired' : 'renews') + ' on <b>' + f.insExpires + '</b>. Upload the renewed declarations page / additional-insured endorsement (' + obEsc_(OB.AUTO_INS.baseline) + ', ENESMA Realty as additional insured) before driving clients or displaying branding.</p>';
          obMail_(f, f.email, 'Auto insurance renewal: proof due ' + f.insExpires, obMailHtml_('Insurance renewal reminder', msg + obBtn_(OB.ESIGN_URL + '#/intake/' + f.id, 'Upload proof')));
          obMail_(f, owner, (obIsTest_(f) ? '[TEST] ' : '') + 'Agent insurance renewal: ' + obShortName_(f) + ' (' + f.insExpires + ')', obMailHtml_('Insurance renewal (admin copy)', msg));
          update_('AgentFile', f, { insReminded: String(f.insReminded || '') + ' ' + key });
        }
      });
    }
    if (f.status === 'signed' && f.signedAt && !f.dreRemindedAt && Date.now() - new Date(f.signedAt).getTime() > 3 * 864e5) {
      obMail_(f, owner, (obIsTest_(f) ? '[TEST] ' : '') + 'Reminder: DRE affiliation for ' + obShortName_(f) + ' is due', obMailHtml_('DRE affiliation due', '<p>' + obEsc_(obName_(f)) + ' signed ' + f.signedAt.slice(0, 10) + '. File the affiliation in DRE eLicensing (5-day rule) and confirm it.</p>' + obBtn_(OB.ESIGN_URL + '#/onboarding/' + f.id, 'Confirm DRE affiliation')));
      update_('AgentFile', f, { dreRemindedAt: obNow_() });
    }
    var welcomeDay = f.welcomeSentAt ? Utilities.formatDate(new Date(f.welcomeSentAt), 'America/Los_Angeles', 'yyyy-MM-dd') : '';
    var agentPlan = obDreAgentReminderDecision_(f, today, remindHour, welcomeDay);
    if (agentPlan.send && obSendDreTransferReminder_(f)) update_('AgentFile', f, { dreTransferRemind: agentPlan.next });
  });
}

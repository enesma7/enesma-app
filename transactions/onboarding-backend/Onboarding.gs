/**
 * ENESMA Realty · Agent onboarding & offboarding (Transaction Center 1.10.2).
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
TC.VERSION = '1.10.2';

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
  ELICENSING_URL: 'https://secure.dre.ca.gov/elicensing/'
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
  'termReason', 'checklist', 'createdAt', 'createdBy', 'updatedAt'];
NEW_TABLES_170_.AgentFile = true;            // sheet_ creates the tab on first use
JSON_COLS.socials = true; JSON_COLS.checklist = true;

var OB_STATUS = { invited: 'Invited', intake: 'Intake submitted', packet_sent: 'Out for signature', signed: 'Signed · DRE pending',
  active: 'Active', offboarding: 'Offboarding', terminated: 'Offboarded', canceled: 'Canceled' };
var OB_INTAKE_KEYS = ['middleName', 'suffix', 'phone', 'birthDate', 'shirtSize', 'mailingAddress', 'mailingCity', 'mailingState', 'mailingZip',
  'dre', 'licenseType', 'licenseExp', 'otherNames', 'mlsId', 'board', 'emergencyFirst', 'emergencyLast', 'emergencyRelation',
  'emergencyPhone', 'emergencyEmail', 'drivesClients', 'insCarrier', 'insPolicy', 'insExpires'];
var OB_SOCIAL_KEYS = ['instagram', 'tiktok', 'facebook', 'x', 'linkedin', 'youtube', 'zillow', 'website'];

/* ------------------------------ registration ------------------------------ */
PUBLIC_ACTIONS.obSignedHook = true;
['obList', 'obGet', 'obStart', 'obSaveAdmin', 'obExhibitB', 'obPacketData', 'obPacketSent', 'obVerifyLicense', 'obConfirmDre',
  'obOffboard', 'obChecklist', 'obCancel', 'obReferrals', 'obPurgeTest', 'obResendInvite'].forEach(function (a) { ADMIN_ACTIONS[a] = true; });
READ_ACTIONS.obList = true; READ_ACTIONS.obGet = true; READ_ACTIONS.obReferrals = true; READ_ACTIONS.obMine = true; READ_ACTIONS.profileGet = true;

(function () {
  var basePing = ACTIONS.ping;
  ACTIONS.ping = function (ctx) { var r = basePing(ctx); r.version = TC.VERSION; r.features = (r.features || []).concat(['onboarding', 'profile_editor', 'email_change']); return r; };
})();

/* ------------------------------ helpers ------------------------------ */
function obNow_() { return new Date().toISOString(); }
function obLine_(v, max) { return String(v === null || v === undefined ? '' : v).replace(/[\u0000-\u001f\u007f<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max || 200); }
function obText_(v, max) { return String(v === null || v === undefined ? '' : v).replace(/\r\n?/g, '\n').replace(/[\u0000-\u0009\u000b-\u001f\u007f<>]/g, ' ').trim().slice(0, max || 3000); }
function obEsc_(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
function obMoney_(v) { var n = Number(String(v === undefined || v === null ? '' : v).replace(/[$,\s]/g, '')); return isFinite(n) ? Math.round(n * 100) / 100 : NaN; }
function obFmtMoney_(n) { n = Number(n) || 0; return '$' + n.toFixed(n % 1 ? 2 : 0).replace(/\B(?=(\d{3})+(?!\d))/g, ','); }
function obName_(f) { return [f.firstName, f.middleName, f.lastName, f.suffix].filter(function (x) { return String(x || '').trim(); }).join(' '); }
function obShortName_(f) { return [f.firstName, f.lastName].filter(Boolean).join(' '); }
function obFile_(id) { var f = get_('AgentFile', String(id || '')); if (!f) fail_('Onboarding file not found.', 'NOT_FOUND'); return f; }
function obIsAdmin_(ctx) { return ctx.role === 'admin'; }
function obOwner_() { return all_('Users').filter(function (u) { return u.owner === '1'; })[0] || null; }
function obIsTest_(f) { return f.isTest === '1'; }
function obDre_(v) { var d = String(v || '').replace(/\D/g, ''); if (d && (d.length < 7 || d.length > 9)) fail_('Enter the 8-digit DRE license number.'); return d; }
function obDate_(v) { var s = String(v || '').trim(); if (!s) return ''; if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) fail_('Use a date like 2026-12-31.'); return s; }
function obCanSeeFile_(ctx, f) { return obIsAdmin_(ctx) || (f.userId && f.userId === ctx.user.id); }

/** Every onboarding email goes through here. Script Property OB_MAIL_ALLOWLIST (comma list) limits recipients while testing;
 *  a test file only ever mails the owner address. Returns true when sent. */
function obMail_(f, to, subject, html, text) {
  to = String(to || '').trim().toLowerCase(); if (!to) return false;
  var owner = (obOwner_() || {}).email || TC.OWNER_EMAIL;
  var allow = String(props_().getProperty('OB_MAIL_ALLOWLIST') || '').toLowerCase().split(/[,\s]+/).filter(String);
  if ((f && obIsTest_(f) && to !== String(owner).toLowerCase()) || (allow.length && allow.indexOf(to) < 0)) {
    audit_('ob_mail_skipped', '', '', { to: to, subject: subject, file: f ? f.id : '' }); return false;
  }
  MailApp.sendEmail({ to: to, subject: subject, htmlBody: html, body: text || subject, name: 'ENESMA Realty' });
  audit_('ob_mail_sent', '', '', { to: to, subject: subject, file: f ? f.id : '' });
  return true;
}
function obMailHtml_(heading, inner, logoSrc) {
  logoSrc = logoSrc || 'https://app.enesmarealty.com/hub/assets/logo-red.png';
  return '<div style="background:#000007;padding:28px 12px;font-family:Helvetica,Arial,sans-serif"><div style="max-width:520px;margin:0 auto;background:#FBFBFB;border-radius:14px;overflow:hidden">' +
    '<div style="height:4px;background:#D5BE87;background-image:linear-gradient(90deg,#EAD59E,#D5BE87)"></div>' +
    '<div style="padding:26px 28px 6px;text-align:center"><img src="' + logoSrc + '" width="200" alt="ENESMA Realty" style="width:200px;max-width:70%;height:auto;border:0"></div>' +
    '<div style="padding:6px 28px 28px;color:#000007;font-size:15px;line-height:1.55"><h2 style="font-size:19px;margin:10px 0 12px">' + heading + '</h2>' + inner +
    '<p style="font-size:12px;color:#5a5a60;margin-top:24px">ENESMA Realty · DRE# ' + OB.BROKER.corpDre + '</p></div></div></div>';
}
function obBtn_(href, label) { return '<p style="margin:18px 0">' + obBrandBtn_(href, label, 'red') + '</p>'; }
/** Email-safe, equal-width stacked buttons (red or gold). Outlook gets a VML fallback; everyone else gets a padded table cell. */
function obBrandBtn_(href, label, kind) {
  href = String(href || ''); label = obEsc_(label);
  var gold = kind === 'gold';
  var bg = gold ? '#D5BE87' : '#B5121B', fg = gold ? '#000007' : '#ffffff', stroke = gold ? '#C4A96A' : '#8E0E16';
  return '<table role="presentation" cellspacing="0" cellpadding="0" border="0" width="100%" style="border-collapse:collapse;margin:0;width:100%"><tr><td align="center">' +
    '<table role="presentation" cellspacing="0" cellpadding="0" border="0" width="100%" style="border-collapse:collapse;width:100%;max-width:360px"><tr>' +
    '<td align="center" bgcolor="' + bg + '" style="background-color:' + bg + ';border:1px solid ' + stroke + ';border-radius:8px;mso-padding-alt:14px 24px">' +
    '<!--[if mso]><v:roundrect xmlns:v="urn:schemas-microsoft-com:vml" xmlns:w="urn:schemas-microsoft-com:office:word" href="' + href + '" style="height:48px;v-text-anchor:middle;width:360px;" arcsize="17%" strokecolor="' + stroke + '" fillcolor="' + bg + '"><w:anchorlock/><center style="color:' + fg + ';font-family:Helvetica,Arial,sans-serif;font-size:16px;font-weight:bold;">' + label + '</center></v:roundrect><![endif]-->' +
    '<!--[if !mso]><!-- --><a href="' + href + '" target="_blank" style="display:block;background-color:' + bg + ';color:' + fg + ';font-family:Helvetica,Arial,sans-serif;font-size:16px;font-weight:700;line-height:20px;text-align:center;text-decoration:none;padding:14px 24px;border-radius:8px;mso-hide:all">' + label + '</a><!--<![endif]-->' +
    '</td></tr></table></td></tr></table>';
}
function obBtnCaption_(text) {
  return '<p style="margin:10px 0 0;padding:0 8px;color:#5a5a60;font-size:13px;line-height:1.45;text-align:center">' + text + '</p>';
}
function obWelcomeCta_(href, label, kind, caption) {
  return '<div style="margin:0 0 28px 0">' + obBrandBtn_(href, label, kind) + obBtnCaption_(caption) + '</div>';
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
    '<p style="margin:0 0 28px">Your affiliation is confirmed. Here is everything you need to get started.</p>' +
    '<table role="presentation" cellspacing="0" cellpadding="0" border="0" width="100%" style="border-collapse:collapse;margin:0 0 8px"><tr><td style="padding:0 0 10px;border-bottom:2px solid #D5BE87">' +
    '<p style="margin:0;font-size:16px;font-weight:700;letter-spacing:0.02em;color:#000007">Getting started</p></td></tr></table>' +
    '<div style="padding:22px 0 8px">' +
    obWelcomeCta_(OB.HUB_TUTORIAL_URL, 'Watch the Agent Hub Tutorial', 'red', 'A short walkthrough of the Agent Hub, from sign-in to everyday tools.') +
    obWelcomeCta_(OB.BOT_SETUP_DOC_URL, 'Grok Bot Setup Script', 'gold', 'Your private setup guide for the ENESMA Agent Bot, shared only with you.') +
    '</div>' +
    '<p style="margin:8px 0 22px;font-size:15px;line-height:1.55">Then sign in to your platforms with <b>' + obEsc_(f.email) + '</b> — the same email and password on every ENESMA site. First time or forgot it? Choose <i>First time or forgot password?</i> to get a code.</p>' +
    '<ul style="margin:0 0 28px;padding-left:18px;line-height:1.6">' +
    '<li><b>Agent Hub</b> – <a href="' + OB.HUB_URL + '" style="color:#B5121B">' + OB.HUB_URL.replace(/^https:\/\//, '').replace(/\/$/, '') + '</a></li>' +
    '<li><b>Transaction Center</b> – <a href="https://app.enesmarealty.com/transactions/" style="color:#B5121B">app.enesmarealty.com/transactions</a></li>' +
    '<li><b>E-Sign</b> – <a href="' + OB.ESIGN_URL + '" style="color:#B5121B">app.enesmarealty.com/esign</a></li>' +
    '<li><b>Phone apps</b> – <a href="' + OB.APPS_URL + '" style="color:#B5121B">apps.enesmarealty.com</a></li>' +
    '<li><b>Policies &amp; Procedures Manual</b> – <a href="' + OB.MANUAL_DOC_URL + '" style="color:#B5121B">open the manual</a></li></ul>' +
    '<p style="margin:0 0 28px">Next: update your profile (photo, bio, social links) from your name at the top right of the Agent Hub, and book your orientation with the broker within 30 days of your effective date.</p>' +
    '<table role="presentation" cellspacing="0" cellpadding="0" border="0" width="100%" style="border-collapse:collapse;margin:0 0 8px"><tr><td style="padding:0 0 10px;border-bottom:2px solid #D5BE87">' +
    '<p style="margin:0;font-size:16px;font-weight:700;letter-spacing:0.02em;color:#000007">Update your DRE license</p></td></tr></table>' +
    '<div style="padding:18px 0 0">' +
    '<p style="margin:0 0 16px">Your responsible (employing) broker on file with the California Department of Real Estate must be ENESMA, corporation DRE# 02452262 (dba ENESMA Realty). Complete this in DRE eLicensing. The change is not effective until the new responsible broker certifies it.</p>' +
    '<div style="margin:0 0 22px">' + obBrandBtn_(OB.ELICENSING_URL, 'Open DRE eLicensing', 'red') + obBtnCaption_('Sign in at secure.dre.ca.gov/elicensing — register first if you are new to the site.') + '</div>' +
    '<p style="margin:0 0 10px;font-weight:700">If you hold a salesperson license</p>' +
    '<ol style="margin:0 0 20px;padding-left:22px;line-height:1.6">' +
    '<li style="margin:0 0 8px">Sign in to <a href="' + OB.ELICENSING_URL + '" style="color:#B5121B">eLicensing</a>.</li>' +
    '<li style="margin:0 0 8px">Choose <b>Change Responsible Broker</b>.</li>' +
    '<li style="margin:0 0 8px">When your current broker is shown, choose <b>Yes</b> to change your responsible broker or corporation.</li>' +
    '<li style="margin:0 0 8px">Enter license number <b>02452262</b>, then choose <b>Display Broker Information</b>. If more than one license appears, select the ENESMA corporation license — not an individual broker license and not a DBA.</li>' +
    '<li style="margin:0 0 8px">If the information is correct, choose <b>Save Broker Information</b>.</li>' +
    '<li style="margin:0 0 8px">The new broker must certify the affiliation. If the broker is available now, they can enter their eLicensing username and password and choose <b>Certify</b>. If not, you may enter the broker’s email so eLicensing can notify them, then choose <b>Finished</b>. If that email is skipped or mistyped, eLicensing will not let you go back to correct it — tell the broker so they can certify from their own menu.</li>' +
    '</ol>' +
    '<p style="margin:0 0 16px">If you are a <b>broker associate</b> (a licensed broker working under another broker), also use eLicensing: enter corporation license number <b>02452262</b> and wait for the new responsible broker to certify. The affiliation takes effect on the date it is certified and then appears on DRE’s public license information.</p>' +
    '<p style="margin:0 0 16px">After you submit the request, ENESMA’s designated officer certifies your affiliation in eLicensing. The responsible broker must notify the DRE within five days of retaining you. If your email is on file in eLicensing, you will receive a confirmation when certification is complete. A new license certificate is not issued automatically; you can print one from eLicensing if you want a copy.</p>' +
    '<p style="margin:0">If you are leaving another brokerage, your former responsible broker is required to notify the DRE that the prior affiliation has ended; they can do that in eLicensing. A salesperson without a responsible broker (license status “NBA”) cannot perform activities that require a real estate license.</p>' +
    '</div>';
  return obMailHtml_('Congratulations &amp; welcome to ENESMA Realty, ' + first + '!', inner, 'https://app.enesmarealty.com/hub/assets/logo-black.png');
}
function obWelcomeText_(f) {
  return [
    'Welcome to ENESMA Realty, ' + (f.firstName || '') + '.',
    '',
    'Getting started',
    'Watch the Agent Hub Tutorial: ' + OB.HUB_TUTORIAL_URL,
    'Grok Bot Setup Script (shared only with you): ' + OB.BOT_SETUP_DOC_URL,
    '',
    'Your login is ' + f.email + '. Use the same email and password on every ENESMA platform.',
    'Agent Hub: ' + OB.HUB_URL,
    'Transaction Center: https://app.enesmarealty.com/transactions/',
    'E-Sign: ' + OB.ESIGN_URL,
    'Phone apps: ' + OB.APPS_URL,
    'Policies & Procedures Manual: ' + OB.MANUAL_DOC_URL,
    '',
    'Update your DRE license — complete this in eLicensing:',
    OB.ELICENSING_URL,
    'Your responsible (employing) broker must be ENESMA, corporation DRE# 02452262 (dba ENESMA Realty). The change is not effective until the new responsible broker certifies it.',
    '1. Sign in to eLicensing (register first if you are new to the site).',
    '2. Choose Change Responsible Broker.',
    '3. When your current broker is shown, choose Yes to change your responsible broker or corporation.',
    '4. Enter license number 02452262, then Display Broker Information. If more than one license appears, select the ENESMA corporation license — not an individual broker license and not a DBA.',
    '5. If the information is correct, choose Save Broker Information.',
    '6. The new broker must certify the affiliation. If they are available now, they can sign in and choose Certify. If not, you may enter the broker’s email so eLicensing can notify them, then choose Finished. If that email is skipped or mistyped, eLicensing will not let you go back to correct it — tell the broker so they can certify from their own menu.',
    'Broker associates also use eLicensing: enter 02452262 and wait for the new responsible broker to certify.',
    'The responsible broker must notify the DRE within five days of retaining you. A new license certificate is not issued automatically; you can print one from eLicensing.',
    'If you are leaving another brokerage, your former responsible broker is required to notify the DRE that the prior affiliation has ended (they can do that in eLicensing). A salesperson without a responsible broker (status NBA) cannot perform licensed activity.'
  ].join('\n');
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
function obOut_(f, full) {
  var o = { id: f.id, userId: f.userId, status: f.status, statusLabel: OB_STATUS[f.status] || f.status, isTest: obIsTest_(f),
    agentType: f.agentType || 'individual', teamId: f.teamId || '', teamRole: f.teamRole || '',
    name: obName_(f), firstName: f.firstName, middleName: f.middleName, lastName: f.lastName, suffix: f.suffix, email: f.email,
    planMode: f.planMode || 'standard', splitPct: f.splitPct, capBase: f.capBase, capEffective: f.capEffective,
    referredById: f.referredById, referralTier: f.referralTier, referralActive: f.referralActive === '1',
    effectiveDate: f.effectiveDate, createdAt: f.createdAt, updatedAt: f.updatedAt, packetEnvelopeId: f.packetEnvelopeId,
    signedAt: f.signedAt, dreConfirmedAt: f.dreConfirmedAt, terminatedAt: f.terminatedAt, insExpires: f.insExpires, drivesClients: f.drivesClients === '1' };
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
  return { files: files, agents: obAgentChoices_(), standard: OB.STANDARD, tiers: Object.keys(OB.REF_TIERS) };
};
ACTIONS.obGet = function (ctx) { var f = obFile_(ctx.body.id); return { file: obOut_(f, true), agents: obAgentChoices_(), referrals: obReferralSummary_() }; };
function obAgentChoices_() {
  return all_('Users').filter(function (u) { return u.active === '1' && (hasRole_(u, 'agent') || u.owner === '1'); })
    .map(function (u) { return { id: u.id, name: displayName_(u) }; }).sort(function (a, b) { return a.name.localeCompare(b.name); });
}

ACTIONS.obStart = function (ctx) {
  var b = ctx.body, test = !!b.isTest;
  var first = cleanName_(b.firstName, 'First name'), last = cleanName_(b.lastName, 'Last name');
  var email = String(b.email || '').trim().toLowerCase(); if (!validEmail_(email)) fail_('Enter a valid email address.');
  var owner = obOwner_(), ownerEmail = String((owner || {}).email || TC.OWNER_EMAIL).toLowerCase();
  if (test && email !== ownerEmail) fail_('A test onboarding can only use ' + ownerEmail + '.', 'BAD_REQUEST');
  if (!test) {
    if (findUser_(email)) fail_('A Transaction Center user already has that email.', 'BAD_REQUEST');
    if (all_('AgentFile').some(function (x) { return x.isTest !== '1' && String(x.email).toLowerCase() === email && x.status !== 'canceled' && x.status !== 'terminated'; })) fail_('That email already has an open onboarding.');
  }
  var phone = b.phone ? cleanPhone_(b.phone) : '';
  var userId = '';
  if (!test) {
    if (!phone) fail_('Phone is required.');
    var r = createUserRecord_({ firstName: first, lastName: last, email: email, phone: phone, roles: ['agent'], noPassword: true });
    userId = r.user.id;
    audit_('user_created', '', '', { newUser: r.user.username, role: 'agent', via: 'onboarding' });
  }
  var f = insert_('AgentFile', { id: (test ? 'OBT' : 'OB') + Utilities.getUuid().replace(/-/g, '').slice(0, 10).toUpperCase(), userId: userId,
    agentType: 'individual', teamId: '', teamRole: '', status: 'invited', isTest: test ? '1' : '',
    firstName: first, middleName: obLine_(b.middleName, 50), lastName: last, suffix: obLine_(b.suffix, 10), email: email, phone: phone,
    planMode: 'standard', splitPct: String(OB.STANDARD.splitPct), capBase: String(OB.STANDARD.capBase), capEffective: String(OB.STANDARD.capBase),
    socials: {}, checklist: {}, createdAt: obNow_(), createdBy: ctx.user.id, updatedAt: obNow_() });
  obFolders_(f);
  audit_('ob_started', '', '', { file: f.id, test: test });
  if (b.sendInvite !== false) obSendInvite_(f);
  return { file: obOut_(f, true) };
};
function obSendInvite_(f) {
  var link = OB.ESIGN_URL + '#/intake/' + f.id;
  var html = obMailHtml_('Welcome aboard, ' + obEsc_(f.firstName) + '!',
    '<p>You’re invited to join <b>ENESMA Realty</b>. Step one is a short intake form (license, contact, W-9 details, emergency contact and vehicle insurance).</p>' +
    (f.userId ? '<p><b>1.</b> Set your password: open the <a href="' + OB.HUB_URL + '">Agent Hub sign-in</a>, choose <i>First time or forgot password?</i> and enter <b>' + obEsc_(f.email) + '</b>. We’ll email you a code.<br><b>2.</b> Then start your intake (you stay signed in):</p>' : '<p><b>Test onboarding</b>: you’re signed in with your admin login; the intake opens directly.</p>') +
    obBtn_(link, 'Start my intake') + '<p>After we review it, your agreement packet (Independent Contractor Agreement, Exhibit B, Policies & Procedures acknowledgment and W-9) arrives by email for e-signature.</p>');
  var sent = obMail_(f, f.email, (obIsTest_(f) ? '[TEST] ' : '') + 'Welcome to ENESMA Realty – start your onboarding', html, 'Start your ENESMA Realty onboarding: ' + link);
  return sent;
}
ACTIONS.obResendInvite = function (ctx) { var f = obFile_(ctx.body.id); return { sent: obSendInvite_(f) }; };

/* ------------------------------ intake (agent: own file; admin: any) ------------------------------ */
ACTIONS.obMine = function (ctx) {
  var f = all_('AgentFile').filter(function (x) { return x.userId === ctx.user.id && x.status !== 'canceled'; }).pop();
  return { file: f ? obOut_(f, true) : null };
};
ACTIONS.obSaveIntake = function (ctx) {
  var b = ctx.body, f = obFile_(b.id);
  if (!obCanSeeFile_(ctx, f)) fail_('Onboarding file not found.', 'NOT_FOUND');
  if (!obIsAdmin_(ctx) && ['invited', 'intake'].indexOf(f.status) < 0) fail_('Your intake is locked while your packet is out for signature.', 'LOCKED');
  var v = b.values || {}, p = { updatedAt: obNow_() };
  ['middleName', 'suffix', 'shirtSize', 'mailingAddress', 'mailingCity', 'mailingState', 'mailingZip', 'licenseType', 'otherNames', 'mlsId', 'board',
    'emergencyFirst', 'emergencyLast', 'emergencyRelation', 'insCarrier', 'insPolicy'].forEach(function (k) { if (v[k] !== undefined) p[k] = obLine_(v[k], 150); });
  if (v.phone !== undefined) p.phone = v.phone ? cleanPhone_(v.phone) : '';
  if (v.emergencyPhone !== undefined) p.emergencyPhone = v.emergencyPhone ? cleanPhone_(v.emergencyPhone) : '';
  if (v.emergencyEmail !== undefined) { var ee = String(v.emergencyEmail || '').trim().toLowerCase(); if (ee && !validEmail_(ee)) fail_('Enter a valid emergency contact email.'); p.emergencyEmail = ee; }
  if (v.dre !== undefined) p.dre = obDre_(v.dre);
  ['birthDate', 'licenseExp', 'insExpires'].forEach(function (k) { if (v[k] !== undefined) p[k] = obDate_(v[k]); });
  if (v.drivesClients !== undefined) p.drivesClients = v.drivesClients ? '1' : '';
  if (v.socials) { var s = {}; OB_SOCIAL_KEYS.forEach(function (k) { var u = obLine_(v.socials[k], 300); if (u) s[k] = u; }); p.socials = s; }
  if (p.mailingState) p.mailingState = p.mailingState.toUpperCase().slice(0, 2);
  if (p.licenseType && ['Salesperson', 'Broker'].indexOf(p.licenseType) < 0) fail_('License type is Salesperson or Broker.');
  if (obIsAdmin_(ctx) && v.firstName) p.firstName = cleanName_(v.firstName, 'First name');
  if (obIsAdmin_(ctx) && v.lastName) p.lastName = cleanName_(v.lastName, 'Last name');
  update_('AgentFile', f, p);
  if (b.submit) {
    var miss = obMissing_(f);
    if (miss.length) { var e = new Error('Please complete: ' + miss.join(', ') + '.'); e.code = 'INCOMPLETE'; e.fields = miss; throw e; }
    update_('AgentFile', f, { status: f.status === 'invited' ? 'intake' : f.status, intakeSubmittedAt: obNow_() });
    audit_('ob_intake_submitted', '', '', { file: f.id });
    if (!obIsAdmin_(ctx)) obMail_(f, (obOwner_() || {}).email || TC.OWNER_EMAIL, (obIsTest_(f) ? '[TEST] ' : '') + 'Onboarding intake submitted: ' + obShortName_(f),
      obMailHtml_('Intake ready for review', '<p>' + obEsc_(obName_(f)) + ' submitted the onboarding intake.</p>' + obBtn_(OB.ESIGN_URL + '#/onboarding/' + f.id, 'Review & prepare packet')));
  }
  return { file: obOut_(f, true) };
};
function obMissing_(f) {
  var need = { phone: 'phone', mailingAddress: 'mailing address', mailingCity: 'city', mailingState: 'state', mailingZip: 'ZIP', dre: 'DRE license #',
    licenseType: 'license type', licenseExp: 'license expiration', mlsId: 'MLS ID', emergencyFirst: 'emergency contact first name',
    emergencyLast: 'emergency contact last name', emergencyPhone: 'emergency contact phone' };
  var miss = Object.keys(need).filter(function (k) { return !String(f[k] || '').trim(); }).map(function (k) { return need[k]; });
  if (f.drivesClients === '1') {
    if (!f.insCarrier) miss.push('insurance carrier');
    if (!f.insExpires) miss.push('insurance renewal date');
    if (!f.insProofFileId) miss.push('proof of insurance upload');
  }
  return miss;
}
ACTIONS.obUploadInsurance = function (ctx) {
  var b = ctx.body, f = obFile_(b.id);
  if (!obCanSeeFile_(ctx, f)) fail_('Onboarding file not found.', 'NOT_FOUND');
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
};

/* ------------------------------ admin: plan / split / cap / referral ------------------------------ */
ACTIONS.obSaveAdmin = function (ctx) {
  var b = ctx.body, f = obFile_(b.id), p = { updatedAt: obNow_() };
  if (['signed', 'active', 'terminated'].indexOf(f.status) >= 0 && (b.planMode !== undefined || b.splitPct !== undefined)) fail_('The agreement is already signed. Send a new Exhibit B to change the split.', 'LOCKED');
  if (b.planMode !== undefined) p.planMode = b.planMode === 'manual' ? 'manual' : 'standard';
  var mode = p.planMode || f.planMode;
  if (mode === 'standard') p.splitPct = String(OB.STANDARD.splitPct);
  else if (b.splitPct !== undefined) { var s = obMoney_(b.splitPct); if (isNaN(s) || s <= 0 || s > 100) fail_('Agent split is a percent from 1 to 100.'); p.splitPct = String(s); }
  if (b.capBase !== undefined) { var c = obMoney_(b.capBase); if (isNaN(c) || c < 0) fail_('Enter a valid cap.'); p.capBase = String(c); }
  if (b.referredById !== undefined) {
    var rid = String(b.referredById || '');
    if (rid && (!get_('Users', rid) || rid === f.userId)) fail_('Choose an active agent for the referral credit.');
    p.referredById = rid;
    if (!rid) p.referralTier = '';
  }
  if (b.referralTier !== undefined) { var t = String(b.referralTier || ''); if (t && !OB.REF_TIERS[t]) fail_('Referral credit is $750 or $1,500.'); p.referralTier = t; }
  var finalRef = p.referredById !== undefined ? p.referredById : f.referredById, finalTier = p.referralTier !== undefined ? p.referralTier : f.referralTier;
  if (finalRef && !finalTier) fail_('Pick the $750 or $1,500 box for the referral credit.');
  if (!finalRef) p.referralTier = '';
  if (b.effectiveDate !== undefined) p.effectiveDate = obDate_(b.effectiveDate);
  if (b.brokerNotes !== undefined) p.brokerNotes = obText_(b.brokerNotes, 2000);
  if (b.licenseVerified !== undefined) p.licenseVerifiedAt = b.licenseVerified ? (f.licenseVerifiedAt || obNow_()) : '';
  update_('AgentFile', f, p);
  update_('AgentFile', f, { capEffective: String(obEffectiveCap_(f.userId || f.id, Number(f.capBase) || 0).cap) });
  audit_('ob_admin_saved', '', '', { file: f.id, planMode: f.planMode, splitPct: f.splitPct, capBase: f.capBase, referredById: f.referredById, referralTier: f.referralTier });
  return { file: obOut_(f, true), referrals: obReferralSummary_() };
};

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
  var note = e.reduction ? ('Cap ' + obFmtMoney_(base) + ' − ' + obFmtMoney_(e.reduction) + ' referral credit (' + c750 + '×$750, ' + c1500 + '×$1,500)') : '';
  saveAgentSplit_(userId, undefined, String(e.cap), note);
  if (own) update_('AgentFile', own, { capEffective: String(e.cap), updatedAt: obNow_() });
  return e;
}
function obReferralSummary_() {
  var by = {};
  all_('AgentFile').forEach(function (x) {
    if (!x.referredById || x.isTest === '1') return;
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
function obPlanText_(f) {
  var s = Number(f.splitPct) || OB.STANDARD.splitPct;
  return { split: s + '% Agent / ' + Math.round((100 - s) * 100) / 100 + '% Brokerage', cap: obFmtMoney_(Number(f.capBase) || 0) };
}
function obFillExhibitB_(docId, f) {
  var d = DocumentApp.openById(docId), body = d.getBody(), tables = body.getTables(), plan = obPlanText_(f), so = f.socials || {};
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
    if (/^agent name/i.test(head)) { t.getCell(0, 0).setText('Agent Name: ' + obName_(f)); return; }
    var m = maps[head]; if (!m) return;
    for (var r = 1; r < t.getNumRows() - 1; r++) {
      var row = t.getRow(r);
      for (var c = 0; c < row.getNumCells(); c++) {
        var label = String(row.getCell(c).getText() || '').trim();
        if (Object.prototype.hasOwnProperty.call(m, label) && m[label] !== undefined) {
          var target = t.getRow(r + 1).getCell(c);
          if (head === 'commission information' || !String(target.getText() || '').trim()) target.setText(String(m[label] || ''));
        }
      }
    }
  });
  d.saveAndClose();
}

/* ------------------------------ packet (E-Sign builds + sends; TC supplies stamp values) ------------------------------ */
ACTIONS.obPacketData = function (ctx) {
  var f = obFile_(ctx.body.id);
  if (['intake', 'invited', 'packet_sent'].indexOf(f.status) < 0) fail_('This onboarding is ' + (OB_STATUS[f.status] || f.status) + '.');
  var miss = obMissing_(f); if (miss.length && !obIsTest_(f)) fail_('Intake is missing: ' + miss.join(', ') + '.', 'INCOMPLETE');
  if (!f.licenseVerifiedAt && !obIsTest_(f)) fail_('Verify the license on the DRE public lookup first.', 'VERIFY');
  var plan = obPlanText_(f), addr2 = [f.mailingCity, [f.mailingState, f.mailingZip].filter(Boolean).join(' ')].filter(Boolean).join(', ');
  var eff = f.effectiveDate || Utilities.formatDate(new Date(), 'America/Los_Angeles', 'yyyy-MM-dd');
  var effUs = eff.slice(5, 7) + '/' + eff.slice(8, 10) + '/' + eff.slice(0, 4);
  return { file: obOut_(f, true), stamp: {
    'agent.fullName': obName_(f), 'agent.firstName': f.firstName, 'agent.lastName': f.lastName, 'agent.email': f.email, 'agent.phone': f.phone,
    'agent.address': f.mailingAddress, 'agent.cityStateZip': addr2, 'agent.addressFull': [f.mailingAddress, addr2].filter(Boolean).join(', '),
    'agent.dre': f.dre, 'agent.licenseType': f.licenseType, 'agent.isSalesperson': f.licenseType === 'Salesperson' ? 'X' : '', 'agent.isBroker': f.licenseType === 'Broker' ? 'X' : '',
    'agent.otherNames': f.otherNames || 'None', 'agent.mlsId': f.mlsId,
    'plan.split': plan.split, 'plan.cap': plan.cap, 'agreement.date': effUs, 'broker.notes': f.brokerNotes || '',
    'broker.name': OB.BROKER.name, 'broker.address': OB.BROKER.address, 'broker.cityStateZip': OB.BROKER.cityStateZip, 'broker.phone': OB.BROKER.phone,
    'broker.email': OB.BROKER.email, 'broker.dre': OB.BROKER.corpDre, 'broker.signer': OB.BROKER.signer, 'broker.signerDre': OB.BROKER.signerDre,
    'broker.association': OB.BROKER.association, 'ins.baseline': OB.AUTO_INS.baseline, 'ins.propertyDamage': OB.AUTO_INS.propertyDamage },
    broker: { name: OB.BROKER.signer, email: (obOwner_() || {}).email || TC.OWNER_EMAIL }, manualUrl: OB.MANUAL_DOC_URL, test: obIsTest_(f) };
};
ACTIONS.obPacketSent = function (ctx) {
  var f = obFile_(ctx.body.id), env = obLine_(ctx.body.envelopeId, 40);
  if (!/^E[A-Z0-9]+$/.test(env)) fail_('Bad envelope id.');
  update_('AgentFile', f, { status: 'packet_sent', packetEnvelopeId: env, packetSentAt: obNow_(), effectiveDate: f.effectiveDate || Utilities.formatDate(new Date(), 'America/Los_Angeles', 'yyyy-MM-dd'), updatedAt: obNow_() });
  audit_('ob_packet_sent', '', '', { file: f.id, envelope: env });
  return { file: obOut_(f, true) };
};
ACTIONS.obVerifyLicense = function (ctx) { var f = obFile_(ctx.body.id); update_('AgentFile', f, { licenseVerifiedAt: ctx.body.verified === false ? '' : obNow_(), updatedAt: obNow_() }); return { file: obOut_(f, true) }; };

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
  var patch = { status: 'signed', signedAt: obNow_(), signedFileId: file.getId(), updatedAt: obNow_() };
  if (f.referredById && f.referralTier && !obIsTest_(f)) patch.referralActive = '1';
  update_('AgentFile', f, patch);
  var cap = null;
  if (!obIsTest_(f)) {
    if (f.userId) saveAgentSplit_(f.userId, String(f.splitPct), String(obEffectiveCap_(f.userId, f.capBase).cap), '');
    if (patch.referralActive) cap = obApplyReferrerCap_(f.referredById);
  }
  audit_('ob_signed', '', '', { file: f.id, envelope: b.envelopeId, referralCredit: !!patch.referralActive, test: obIsTest_(f) });
  var due = Utilities.formatDate(new Date(Date.now() + OB.DRE_DUE_DAYS * 864e5), 'America/Los_Angeles', 'EEE MMM d');
  obMail_(f, (obOwner_() || {}).email || TC.OWNER_EMAIL, (obIsTest_(f) ? '[TEST] ' : '') + 'Action needed: add ' + obShortName_(f) + ' in DRE eLicensing (due ' + due + ')',
    obMailHtml_('Packet signed – confirm the DRE affiliation', '<p>' + obEsc_(obName_(f)) + ' (DRE# ' + obEsc_(f.dre) + ') signed the onboarding packet.</p>' +
      '<p>Within 5 days (10 CCR §2752): in <a href="https://secure.dre.ca.gov/elicensing/">DRE eLicensing</a>, complete the salesperson/broker-associate affiliation with ENESMA, corp DRE# ' + OB.BROKER.corpDre + '. Then mark it confirmed so the agent goes live on the website and Agent Hub and receives the welcome email.</p>' +
      obBtn_(OB.ESIGN_URL + '#/onboarding/' + f.id, 'Confirm DRE affiliation')));
  return { ok: true, referrer: cap ? { reduction: cap.reduction, cap: cap.cap } : null };
};

/* ------------------------------ DRE confirmed -> active, roster, welcome ------------------------------ */
ACTIONS.obConfirmDre = function (ctx) {
  var f = obFile_(ctx.body.id);
  if (f.status !== 'signed') fail_('Confirm the DRE affiliation after the packet is signed.');
  var when = obDate_(ctx.body.date) || Utilities.formatDate(new Date(), 'America/Los_Angeles', 'yyyy-MM-dd');
  update_('AgentFile', f, { status: 'active', dreConfirmedAt: when, updatedAt: obNow_() });
  var publish = obPublishProfile_(f);
  var welcome = obSendWelcome_(f);
  audit_('ob_active', '', '', { file: f.id, dryRun: obIsTest_(f), botSetupShared: !!(welcome && welcome.botSetupShared) });
  return { file: obOut_(f, true), publish: publish, welcomeSent: !!(welcome && welcome.sent), botSetupShared: !!(welcome && welcome.botSetupShared), botSetupShare: welcome && welcome.botSetupShare };
};
/** Writes the AgentProfiles row (header-addressed). Test files: dry run only. */
function obPublishProfile_(f) {
  var so = f.socials || {};
  var row = { id: f.userId, email: f.email, dre: f.dre, mlsId: f.mlsId, website: so.website || '', facebook: so.facebook || '', instagram: so.instagram || '',
    tiktok: so.tiktok || '', x: so.x || '', linkedin: so.linkedin || '', youtube: so.youtube || '', zillow: so.zillow || '' };
  if (obIsTest_(f)) return { dryRun: true, wouldPublish: { name: obShortName_(f), slug: rosterSlug_(obShortName_(f)), dre: f.dre }, to: ['www.enesmarealty.com/agents', 'Agent Hub · Agents'] };
  obProfileUpsert_(f.userId, row);
  return { dryRun: false, slug: rosterSlug_(obShortName_(f)) };
}
function obProfileSheet_() {
  var ss = ss_(), sh = ss.getSheetByName('AgentProfiles');
  if (!sh) { sh = ss.insertSheet('AgentProfiles'); sh.getRange(1, 1, 1, 2).setValues([['id', 'email']]).setFontWeight('bold'); sh.setFrozenRows(1); }
  return sh;
}
function obProfileRead_(userId) {
  var sh = obProfileSheet_(), vals = sh.getDataRange().getValues(), head = vals[0].map(String);
  var ii = head.indexOf('id');
  for (var r = 1; r < vals.length; r++) if (String(vals[r][ii]) === String(userId)) { var o = { _row: r + 1 }; head.forEach(function (h, c) { if (h) o[h] = vals[r][c]; }); return o; }
  return null;
}
function obProfileUpsert_(userId, patch) {
  var sh = obProfileSheet_(), vals = sh.getDataRange().getValues(), head = vals[0].map(String);
  Object.keys(patch).forEach(function (k) { if (head.indexOf(k) < 0) { head.push(k); sh.getRange(1, head.length).setValue(k); } });
  if (head.indexOf('updatedAt') < 0) { head.push('updatedAt'); sh.getRange(1, head.length).setValue('updatedAt'); }
  var ii = head.indexOf('id'), row = -1;
  for (var r = 1; r < vals.length; r++) if (String(vals[r][ii]) === String(userId)) { row = r + 1; break; }
  if (row < 0) { row = sh.getLastRow() + 1; patch.id = userId; }
  patch.updatedAt = obNow_();
  Object.keys(patch).forEach(function (k) { sh.getRange(row, head.indexOf(k) + 1).setNumberFormat('@').setValue(cellOut_(patch[k])); });
}
function obSendWelcome_(f) {
  if (f.welcomeSentAt) return { sent: false, already: true, botSetupShared: false };
  var share = obShareBotSetupDoc_(f);
  var ok = obMail_(f, f.email, (obIsTest_(f) ? '[TEST] ' : '') + 'Welcome to ENESMA Realty – your tools and logins', obWelcomeHtml_(f), obWelcomeText_(f));
  if (ok) update_('AgentFile', f, { welcomeSentAt: obNow_() });
  return { sent: !!ok, botSetupShared: !!share.shared, botSetupShare: share };
}

/** Roster gate: an agent with an onboarding file shows publicly only while that file is active. Test files never have a user,
 *  and their email (the owner's) is never used for gating. Matches on user id or email (the feed may drop ids). */
function obRosterHiddenSet_() {
  var last = {};
  all_('AgentFile').forEach(function (x) { if (x.userId && x.isTest !== '1') last[x.userId] = x; });
  var hide = {};
  Object.keys(last).forEach(function (k) { var x = last[k]; if (x.status !== 'active') { hide['id:' + x.userId] = 1; if (x.email) hide['em:' + String(x.email).toLowerCase()] = 1; } });
  return hide;
}
(function () {
  if (typeof rosterHandlePublicAgents_ !== 'function') return;
  var base = rosterHandlePublicAgents_;
  rosterHandlePublicAgents_ = function () {
    var out = base.apply(this, arguments);
    try {
      var hide = obRosterHiddenSet_();
      out.agents = (out.agents || []).filter(function (a) { return !hide['id:' + a.id] && !hide['em:' + String(a.email || '').toLowerCase()]; });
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
  if (u && u.owner === '1') fail_('The owner account cannot be offboarded.', 'FORBIDDEN');
  if (test) log.push({ step: 'user', dryRun: true, text: 'Would disable the TC user and sign out every session (Hub, Transaction Center, E-Sign).' });
  else if (u) { update_('Users', u, { active: '' }); revokeSessions_(u.id, null); try { CacheService.getScriptCache().remove('pc_' + u.id); } catch (e) { } log.push({ step: 'user', text: 'Transaction Center user disabled; all sessions signed out (Hub, TC, E-Sign lock out within 5 min).' }); }
  // 2. Drive shares: remove the agent from everything the script owns that was shared with them,
  //    and explicitly drop Viewer access on the Agent Bot Setup Script (old and current emails).
  log.push(obRemoveShares_(f, u, test));
  log.push(obUnshareBotSetupDoc_([f.email, u && u.email], test));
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
  return { file: obOut_(f, true), log: log, manual: OB_MANUAL_STEPS, esignUserId: f.userId };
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
  if (u && u.owner !== '1') { update_('Users', u, { active: '' }); revokeSessions_(u.id, null); }
  update_('AgentFile', f, { status: 'canceled', referralActive: '', updatedAt: obNow_() });
  audit_('ob_canceled', '', '', { file: f.id });
  return { file: obOut_(f, true), esignEnvelopeId: f.packetEnvelopeId };
};
/** Deletes a TEST onboarding: trashes its _Test folder and removes the AgentFile row. Never touches real data. */
ACTIONS.obPurgeTest = function (ctx) {
  var f = obFile_(ctx.body.id);
  if (!obIsTest_(f) || f.userId) fail_('Only a test onboarding can be deleted.', 'FORBIDDEN');
  var fo = folderById_(f.folderId); if (fo) fo.setTrashed(true);
  sheet_('AgentFile').deleteRow(f._row); if (CTX) delete CTX.cache.AgentFile;
  audit_('ob_test_purged', '', '', { file: f.id });
  return { purged: true };
};

/* ------------------------------ profile editor (Agent Hub, every signed-in agent) ------------------------------ */
var OB_PROFILE_KEYS = ['title', 'bio', 'languages', 'website', 'websiteLabel', 'facebook', 'instagram', 'tiktok', 'x', 'linkedin', 'youtube', 'zillow', 'mlsId'];
ACTIONS.profileGet = function (ctx) {
  var u = ctx.user, p = obProfileRead_(u.id) || {}, f = all_('AgentFile').filter(function (x) { return x.userId === u.id; }).pop();
  var out = { id: u.id, name: displayName_(u), email: u.email, phone: u.phone || '', dre: String(p.dre || (f && f.dre) || ''), locked: ['name', 'dre'] };
  OB_PROFILE_KEYS.forEach(function (k) { out[k] = String(p[k] || (k === 'mlsId' && f ? f.mlsId : '') || ''); });
  return { profile: out };
};
ACTIONS.profileSave = function (ctx) {
  var u = ctx.user, v = ctx.body.values || {}, patch = {};
  if (v.name !== undefined || v.dre !== undefined || v.firstName !== undefined || v.lastName !== undefined) fail_('Name and DRE# can only be changed by the broker.', 'FORBIDDEN');
  OB_PROFILE_KEYS.forEach(function (k) {
    if (v[k] === undefined) return;
    var s = k === 'bio' ? obText_(v[k], 2500) : obLine_(v[k], 300);
    if (['website', 'facebook', 'instagram', 'tiktok', 'x', 'linkedin', 'youtube', 'zillow'].indexOf(k) >= 0 && s) { if (!/^https?:\/\//i.test(s)) s = 'https://' + s.replace(/^\/+/, ''); }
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
  var today = Utilities.formatDate(new Date(), 'America/Los_Angeles', 'yyyy-MM-dd'), owner = (obOwner_() || {}).email || TC.OWNER_EMAIL;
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
  });
}

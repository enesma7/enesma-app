// Static checks for onboarding 1.11 (TC 1.11.0 + E-Sign 1.5.0 + esign/onboarding.js). Run: node esign/onboarding.test.js
// The full end-to-end runs (GAS mock + Chrome) live with the deploy notes; these guard the main contracts in the repo.
const fs = require('fs'), path = require('path'), assert = require('assert');
const R = p => fs.readFileSync(path.join(__dirname, '..', p), 'utf8');
const js = R('esign/onboarding.js'), es = R('esign/onboarding-backend/Onboarding.gs'), tc = R('transactions/onboarding-backend/Onboarding.gs');
[js, es, tc].forEach(src => new Function(src));   // all three parse
assert(/TC\.VERSION = '1\.13\.23'/.test(tc) && /ES\.VERSION = '1\.7\.32'/.test(es), 'versions');
assert(R('esign/index.html').includes('onboarding.js?v=30') && R('esign/index.html').includes('onboarding.css?v=11') && R('esign/index.html').includes('/shared/cap-year.js?v=1'), 'cache bust');
assert(R('esign/index.html').includes('agent-records.js?v=6'), 'user records cache bust');
assert(R('esign/index.html').includes('roles.js?v=2'), 'role helper cache bust');
const rec = R('esign/agent-records.js');
new Function(rec);
assert(rec.includes("h('h2', null, 'User Records')") && !rec.includes('Agent Records'), 'user records title');
assert(rec.includes("['agent', 'Agent'], ['team', 'Team'], ['tc', 'TC'], ['admin', 'Admin']") && rec.includes("role = 'agent'"), 'role segments, Agent first');
assert(rec.includes('shownName(a).localeCompare(shownName(b)'), 'alphabetical within the selected role');
assert(rec.includes("'aria-expanded': 'false'") && rec.includes('arec-chev'), 'rows start collapsed');
assert(rec.includes("(shownName(g) + ' ' + (g.email || '')).toLowerCase()"), 'search matches name and email inside the role');
assert(R('esign/index.html').includes('config.js?v=4') && R('esign/index.html').includes('app.js?v=39'), 'sign open cache bust');
// Start & Send Invite: a sent invite or packet returns to the E-Sign home. An unsent packet still opens the record.
assert(/function done\(msg\) \{ A\.closeModal\(\); toast\(msg\); A\.go\('#\/'\); \}/.test(js), 'successful start returns home');
assert(js.includes("toast('Started. The packet is not sent yet: ' + e.message); A.go('#/onboarding/' + r.file.id)"), 'unsent packet stays on the record');
// Middle name and Suffix: optional, no helper text, carried into the legal name and the user/profile rows.
assert(js.includes("fld('Middle name'") && js.includes("fld('Suffix'") && !/Middle name \(/.test(js) && !/Suffix \(/.test(js), 'labels only');
assert(/firstName: first\.value, middleName: middle\.value, lastName: last\.value, suffix: suffix\.value/.test(js), 'start sends middle and suffix');
assert(/function tileName\(f\)/.test(js) && /function legalName\(f\)/.test(js) && js.includes('tileName(f)') && js.includes('legalName(f)'), 'tiles stay first last; legal name joins parts');
assert(/I\.suffix = suffixSelect\(f\.suffix, locked\)/.test(js) && /t\('middleName', 'Middle name'/.test(js), 'agent intake prefills middle and suffix');
const obName = new Function('f', tc.slice(tc.indexOf('function obName_(f) {'), tc.indexOf('function obShortName_')).replace(/^function obName_\(f\) /, ''));
assert.strictEqual(obName({ firstName: 'Ana', middleName: 'Maria', lastName: 'Lopez', suffix: 'Jr' }), 'Ana Maria Lopez Jr');
assert.strictEqual(obName({ firstName: 'Ana', middleName: '', lastName: 'Lopez', suffix: '' }), 'Ana Lopez');
assert.strictEqual(obName({ firstName: 'Ana', middleName: '  ', lastName: 'Lopez', suffix: null }), 'Ana Lopez');
assert.strictEqual(obName({ firstName: 'Ana', lastName: 'Lopez' }), 'Ana Lopez');
assert(tc.includes('function obSuffix_') && tc.includes('function obWriteUserIdentity_') && tc.includes('function obSyncIdentity_'), 'identity helpers');
assert(/middleName: f\.middleName \|\| ''/.test(tc) && /legalName: obName_\(f\)/.test(tc) && tc.includes('displayName: obShortName_(f)'), 'profile and display name');
assert(!/update_\('Users'[\s\S]{0,80}middleName/.test(tc), 'user display columns are not rewritten by update_');
assert(!/OB_PROFILE_KEYS = \[[^\]]*'middleName'/.test(tc), 'profile editor does not take middle name');
// DRE#: exactly 8 digits, leading zeros kept, on both sides
assert(js.includes("/^\\d{8}$/") && tc.includes("/^\\d{8}$/"), '8-digit DRE validation');
assert(js.includes('https://www2.dre.ca.gov/PublicASP/pplinfo.asp?License_id=') && tc.includes('https://www2.dre.ca.gov/PublicASP/pplinfo.asp?License_id='), 'DRE public lookup URL');
// Setup form fields
['Agent DRE license #', 'Agent split %', 'Annual cap ($)', 'Team (optional)', 'Effective date', 'Referred by (optional)', 'Other Terms', 'None / No team', '+ Add a team…'].forEach(t => assert(js.includes(t), 'setup form: ' + t));
assert(/function adminNow\(\)/.test(js) && /adminNow\(\) \? \['Plan'\]/.test(js) && /adminNow\(\) \? h\('td', \{ 'data-l': 'Plan' \}, planText\(f\)\)/.test(js), 'plan column renders only for an admin');
assert(/var showSplit = adminNow\(\)/.test(js) && /showSplit \? h\('div', \{ class: 'row2' \}, fld\('Agent split %', T\.split\), fld\('Annual cap \(\$\)', T\.cap\)\)/.test(js), 'split and cap fields render only for an admin');
assert(/showSplit \? h\('div', \{ class: 'obcaprow' \}/.test(js) && js.includes("' Prorate Cap'"), 'Prorate Cap renders only for an admin');
assert(/if \(showSplit\) \{ v\.splitPct = T\.split\.value; v\.capBase = T\.cap\.value; v\.capProrate = !!\(T\.prorate && T\.prorate\.checked\); \}/.test(js), 'a non-admin save does not send a blank split');
// Intake: referral only when the broker left it blank; DRE read-only
assert(/!f\.referredById \? section\('Who referred you\? \(optional\)'/.test(js), 'intake referral question');
assert(tc.includes("if (v.agentReferral !== undefined && !f.referredById)"), 'referral saved only when blank');
assert(tc.includes("(admin || !f.dre)"), 'agent cannot change the broker DRE#');
// Packet: the server builds the official PDF. Submit does not upload one. Admin rebuilds stay on prepare/queue/poll.
assert(!/createEnvelope', \{ obFileId/.test(js), 'browser does not call createEnvelope');
assert(js.includes('async function openIntake') && js.includes("'Opening your documents…'") && js.includes("A.api('obIntakeOpen', { intakeToken: intakeToken })"), 'submit still finalizes the packet');
assert(js.includes("A.api('obIntakeSend', { intakeToken: intakeToken })") && js.includes("A.api('obPacketSend', { id: f.id })") && js.includes('Your onboarding documents will be sent to your inbox to e-sign.'), 'async submit: thank-you screen, server sends both links');
assert(/if \(goToSignUrl\(st && st\.signUrl\)\) return;/.test(js), 'queued submit opens the agent signing link');
assert(!js.includes('obIntakeStage') && !/obIntakeOpen[\s\S]{0,180}pdf:/.test(js), 'submit does not send a pdf');
assert(!es.includes('ACTIONS.obIntakeStage') && !es.includes('ACTIONS.obIntakeExhibitPositions') && !/ctx\.body\.pdf/.test(es), 'server does not accept a client pdf or layout');
assert(es.includes('function obBuildOfficial_') && es.includes('function obBuildPacket_') && es.includes('obBuildPacket_$g'), 'envelope pdf comes from the server packet build');
assert(es.includes('function obReadExhibitPos_') && es.includes('obReadExhibitPos_()'), 'exhibit layout is measured on the server');
assert(!tc.includes('ACTIONS.obIntakeExhibitPositions'), 'an intake token cannot rewrite the layout');
assert(es.includes('ACTIONS.obIntakeOpen') && es.includes('signUrl: tok ? (ES.APP_URL + \'#/sign/\' + tok)') && es.includes('function obRememberSign_'), 'open returns the sign url and keeps the token');
assert(/put\('obsign_' \+ fid, tok, 21600\)/.test(es) && !/put\('obsign_' \+ fid, tok, 600\)/.test(es), 'sign link is kept for six hours');
assert(tc.includes('ACTIONS.obIntakeExhibitKit') && tc.includes('function obFillExhibitMarkers_') && tc.includes('OB_EXHIBIT_CLEAN_ID'), 'exhibit template is cached once');
const shows = new Function(es.slice(es.indexOf('function obHexText_'), es.indexOf('function obParseShows_')) + es.slice(es.indexOf('function obParseShows_'), es.indexOf('function obPagePlain_')) + '\nreturn obParseShows_;');
const parseShows = shows();
const parsed = parseShows('1 0 0 1 72 700 Tm\n<5A51414E> Tj\n1 0 0 1 90 420 Tm\n(Enrique Esparza) Tj\n');
assert(parsed.some(it => it.str === 'ZQAN' && it.x === 72 && it.y === 700), 'server reads marker positions from the official PDF');
assert(parsed.some(it => it.str === 'Enrique Esparza' && it.x === 90), 'server reads the broker line from the official PDF');
['obIcaPart_', 'obExhibitPart_', 'obAckPart_', 'obW9Part_'].forEach(f => assert(es.includes('function ' + f), f));
assert(es.includes('roleLabel: ES.OB_AGENT_ROLE, order: 1') && es.includes("orderMode: par ? 'parallel' : 'sequential'"), 'agent and broker are both signers; parallel packets let either sign');
// Lock + auto-delete
assert(tc.includes("fail_(f.agentSignedAt ? 'The agent already signed.") && es.includes("ACTIONS.signSubmit = function"), 'terms lock when the agent signs');
assert(es.includes("if (obPacketSigned_(e) && !opt.force) return { kept: true") && es.includes("audit_('ob_packet_deleted'"), 'only unsigned packets are deleted; one audit line');
assert(/ACTIONS\.obCanceledCount = function \(\) \{\s*var rows = all_\('Envelopes'\)/.test(es) && !/obCanceledCount[\s\S]{0,600}(deleteRow|setTrashed)/.test(es), 'count is read-only');
// Connect your accounts: optional, links only, after the signature
assert(js.includes("'https://agent.enesmarealty.com/?open=connections'") && js.includes('Connect now') && js.includes('Skip for now'), 'connect step');
const cs = js.slice(js.indexOf('function connectStep()'), js.indexOf('function connectStep()') + 2000);
assert(!/A\.api\(|ob\(/.test(cs), 'connect step makes no API calls (cannot affect the packet)');
// Invite email: black logo, gradients, no office address
assert(/obInviteHtml_[\s\S]*logo-black\.png/.test(tc) && !/obInviteHtml_[\s\S]{0,3000}(Haven Ave|Cerritos)/.test(tc), 'invite email brand');
assert(js.includes("ob('obResend'") && js.includes("}, 'Resend')") && tc.includes('obResendInvite') && tc.includes('This invitation'), 'resend invite');
assert(tc.includes("ENESMA Realty – Complete Your Onboarding") && tc.includes("You have been invited to join ENESMA Realty, ") && tc.includes("Fill out your information and e-sign your agreement packet.") && tc.includes("'Start Onboarding'"), 'invite subject and heading');
const inviteSrc = tc.slice(tc.indexOf('function obInviteHtml_'), tc.indexOf('ACTIONS.obResendInvite'));
assert(inviteSrc.length > 200 && !/Welcome|Congratulations/i.test(inviteSrc), 'invite copy has no Welcome or Congratulations');
assert(/obSendWelcome_\(fw\);\s*var due =/.test(tc) && tc.includes('is fully executed.') && !tc.includes('receives the welcome email'), 'welcome on execution; DRE mail does not wait on welcome');
const app = R('esign/app.js');
assert(app.includes('X.welcome && X.completed && window.ESAPP'), 'congratulations screen only after the packet is fully executed');
assert(inviteSrc.length > 200 && !/password|Email me a code|Set Up Your Password|Getting started|Agent Hub/i.test(inviteSrc), 'invite has no password or login steps');
assert((tc.slice(tc.indexOf('function obInviteHtml_'), tc.indexOf('function obInviteText_')).match(/'Start Onboarding'/g) || []).length === 1, 'invite html has one Start Onboarding button');
assert(!tc.includes('Complete your information and Sign the Onboarding Documents.') && !tc.includes("'ONBOARDING'"), 'invite copy matches live');
assert(js.includes('async function retryNet(fn, n)') && js.includes("e.code !== 'NET'"), 'retry helper');
assert((js.slice(js.indexOf('async function queuePacket'), js.indexOf('async function packetPreview')).match(/retryNet\(/g) || []).length === 3, 'prepare, queue, and status retry a dropped connection');
assert(js.includes('Open your invite link again and tap Submit intake to finish.') && !js.includes('The broker has been notified'), 'dropped packet does not claim the broker was notified');
assert(js.includes('embedded: true') && js.includes('function goToSignUrl(url)') && js.includes('A.go(hash)') && !js.includes('Review & sign now') && !js.includes('email the signing link') && !js.includes('We also emailed'), 'no signer-invite copy; intake opens the agent signing link');
assert(/obIntakeQueue', \{ intakeToken: intakeToken, hits: t\.hits, embedded: true \}\) : A\.api\('obPacketQueue', \{ id: id, hits: t\.hits \}\)/.test(js), 'embedded only on the agent intake');
assert(js.includes('was emailed the updated version') && js.includes("Packet sent to ' + f.firstName") && js.includes("Packet sent to ' + r.file.email"), 'admin packet toasts say it was sent');
assert(es.includes('function obHasHits_') && es.includes('function obCreateEmbedded_') && es.includes('packetBody.embedded = true') && es.includes('function obArmPacket_'), 'onboarding create skips the signer invite');
assert(/q = obJsonProp_\(keys\[i\]\);\s*if \(!obHasHits_\(q\)\)/.test(es), 'runner re-reads the queue before deleting it');
assert(/function obInviteHtml_[\s\S]*Fill out your information and e-sign your agreement packet/.test(tc), 'live invite wording unchanged');
assert(tc.includes('obIssueIntakeToken_') && es.includes('ACTIONS.obIntakeGet') && js.includes('obIntakeGet') && app.includes('isIntakeTok'), 'no-login intake token');
assert(tc.includes("1. Set up your Agent Hub password") && tc.includes('Set Up Your Password') && /function obWelcomeHtml_[\s\S]*Email me a code/.test(tc), 'welcome email has password setup');

assert(js.includes("fld('Other Terms', T.notes)") && js.includes("Save Other Terms") && !js.includes("Notes (optional)"), 'admin UI label is Other Terms');
assert(/head === 'other terms'/.test(tc) && tc.includes('f.brokerNotes') && /base \+ '\\n\\n' \+ extra/.test(tc), 'Exhibit B Other Terms syndicates brokerNotes');
assert(!es.includes('Note from the broker'), 'envelope message no longer carries broker notes');
// Fast sign open: the page GETs the Worker. Apps Script publishes on build and deletes on void, replace, and resend.
const cfg = R('esign/config.js');
assert(cfg.includes("SIGN_URL: 'https://enesma-esign-sign.enesma.workers.dev'"), 'placeholder sign URL is one line in config.js');
const signOrigin = (cfg.match(/SIGN_URL:\s*'(https:\/\/[^'/]+)/) || [])[1];
const connect = (R('esign/index.html').match(/connect-src[^;]*/) || [''])[0];
assert(signOrigin && connect.includes(signOrigin), 'sign page CSP allows the sign store');
assert(app.includes('function signOpen(token)') && app.includes('route(); noteView();'), 'sign page opens with one GET, then records the view');
assert(!app.includes("api('signLoad'"), 'Apps Script is off the open path');
assert(app.includes("api('signView'"), 'view is a separate call and does not carry the PDF');
assert(app.includes("api('signSubmit'") && app.includes("api('signConsent'") && app.includes("api('signDecline'") && app.includes("api('signDownload'"), 'signing still posts to Apps Script');
assert(es.includes('var OB_SIGN_STORE_URL = \'https://enesma-esign-sign.enesma.workers.dev\';'), 'Apps Script store URL');
assert(es.includes('function obSignStorePut_') && es.includes('function obSignStoreDelete_') && es.includes('function obSignStoreDropEnvelope_'), 'store write and delete');
assert(es.includes('function obSignStorePublishCaptured_') && es.includes('obSignStorePublishCaptured_(captured'), 'packet build publishes the token');
assert(/function obPurgePacket_[\s\S]{0,220}obSignStoreDropEnvelope_/.test(es), 'replace deletes the stored token');
assert(/ACTIONS\.voidEnvelope = function \(ctx\) \{\s*var id = String\(ctx\.body\.id \|\| ''\);\s*try \{ obSignStoreDropEnvelope_\(id\); \}/.test(es), 'void deletes the stored token');
assert(es.includes("obSignStoreWrapMint_('resendInvite')"), 'resend deletes the old token and stores the new one');
assert(es.includes('PUBLIC_ACTIONS.signView = true') && es.includes('ACTIONS.signView = function'), 'signView records the open without returning the PDF');
assert(es.includes("action === 'envelope_viewed'"), 'publishing does not write the viewed audit');
assert(es.includes('tokenExpires') && es.includes("headers['X-Sign-Ttl']"), 'KV lifetime follows tokenExpires');
assert(es.includes('OB_SIGN_DONE_SECS = 30 * 24 * 60 * 60') && es.includes('signer is not openable yet') && !es.includes('function obSignPayloadFrom_'), 'only the signer whose turn it is is stored');
assert(es.includes("peek: true") && !/if \(!already && pre && pre\.r\)/.test(es), 'republish does not write another viewed audit');
assert(es.includes('data.completed || st === \'signed\'') && es.includes('function obSignStorePublishCompleted_') && es.includes('completedLink_ = function'), 'signed and completion links are stored without a PDF, and the old token is deleted');
assert(es.includes('ACTIONS.obIntakeArm') && es.includes('PUBLIC_ACTIONS.obIntakeArm'), 'obIntakeArm still arms the intake send');
assert(es.includes('16F') && es.includes("audit_('fields_applied'"), 'ICA 16F initials and per-field taps stay');
assert(es.includes("title: 'Completed'") && es.includes('ENESMA Realty'), 'completion heading and sender name stay');
assert(tc.includes('1.13.13') && tc.includes('taxClass') && tc.includes('businessName'), 'live TC 1.13.13 fields stay');
assert(tc.includes('DRE_AGENT_REMIND_DAYS: [5]') && tc.includes('Reminder: Transfer your license to ENESMA Realty') && tc.includes("obDreLicenseBlock_('Instructions')"), 'day-5 reminder copy');
assert(js.includes("fld('Title', I.title)") && js.includes("fld('Bio', I.bio)") && js.includes("fld('Languages', I.languages") && js.includes("fld('Headshot', headshot)"), 'intake profile fields');
assert(js.includes("h('textarea', { rows: 6, maxlength: 2500, disabled: locked })") && js.includes('I.bio.value = f.bio == null ? \'\' : String(f.bio)'), 'bio keeps line breaks');
assert(js.includes("v.title = String(v.title || '').trim() || 'Agent'"), 'blank title becomes Agent');
assert(js.includes("accept: 'image/png'") && js.includes("Please upload a PNG image.") && js.includes('obIntakeHeadshot') && js.includes('obUploadHeadshot'), 'png headshot upload');
assert(!js.includes("image/png,image/jpeg,image/webp") && !js.includes('Use a JPG, PNG, or WebP photo.'), 'headshot picker is PNG only');
assert(!/fld\('Title'[\s\S]{0,80}placeholder/.test(js) && !/fld\('Bio'[\s\S]{0,80}placeholder/.test(js) && !/fld\('Languages'[\s\S]{0,120}placeholder/.test(js) && !/fld\('Headshot'[\s\S]{0,160}placeholder/.test(js), 'new fields have no placeholder notes');
assert(tc.includes('function obApplyHeadshot_') && tc.includes("mime !== 'image/png'") && tc.includes('obPngHeadshotBytes_') && tc.includes("Please upload a PNG image.") && tc.includes('ENESMA Agent Photos') && tc.includes("https://drive.google.com/thumbnail?id=") && tc.includes('ACTIONS.obIntakeHeadshot'), 'headshot uses the Hub photo store');
assert(!tc.includes('Use a JPG, PNG, or WebP photo.') && !tc.includes("mime !== 'image/jpeg'"), 'TC rejects non-PNG headshots');
assert(es.includes('obUploadHeadshot: 1') && es.includes('ACTIONS.obIntakeHeadshot') && es.includes('obRequirePngHeadshot_') && es.includes("Please upload a PNG image."), 'esign proxies the headshot upload');
require(path.join(__dirname, 'onboarding-backend/headshot-png.test.js'));
require(path.join(__dirname, '..', 'transactions/onboarding-backend/dre-reminder.test.js'));
require(path.join(__dirname, '..', 'transactions/onboarding-backend/profile-syndication.test.js'));
require(path.join(__dirname, 'onboarding-backend/sign-link.test.js'));
console.log('onboarding.test.js: all checks passed');

/**
 * ENESMA CRM messaging (1.9.0 + company templates, campaign blueprints, signatures; default signature + DRE; lender email CC; all-agents lenders). New file. Do not paste over Code.gs or Crm.gs.
 * Uses ss_(), get_(), all_(), insert_(), update_(), TABLES, CTX, crmGate_, crmOwns_, crmIsAdmin_.
 * migrate190() only adds tabs and empty header cells. It never rewrites client rows.
 */
var MSG_TABLES_ = {
  MsgClients: ['id', 'company', 'smsConsent', 'smsSource', 'smsAt', 'emailConsent', 'emailSource', 'emailAt', 'smsOptOut', 'emailOptOut', 'emailBad', 'emailBadAddress', 'updatedAt'],
  MsgConnectors: ['id', 'userId', 'channel', 'enabled', 'label', 'sender', 'secret', 'config', 'status', 'verifiedAt', 'deleted', 'createdAt', 'updatedAt'],
  MsgTemplates: ['id', 'userId', 'channel', 'name', 'subject', 'body', 'deleted', 'createdAt', 'updatedAt', 'scope', 'lang', 'key', 'category'],
  MsgCampaigns: ['id', 'userId', 'channel', 'provider', 'name', 'subject', 'body', 'fallbacks', 'filter', 'status', 'approvedAt', 'nextAt', 'createdAt', 'updatedAt', 'sendAt', 'series', 'step', 'workspace'],
  MsgRecipients: ['id', 'campaignId', 'clientId', 'address', 'subject', 'body', 'status', 'extId', 'error', 'confirmedAt', 'deliveredAt', 'createdAt', 'updatedAt'],
  MsgLogs: ['id', 'userId', 'clientId', 'campaignId', 'channel', 'method', 'address', 'subject', 'body', 'status', 'extId', 'error', 'createdAt', 'sentAt'],
  MsgSuppression: ['id', 'userId', 'channel', 'address', 'reason', 'deleted', 'createdAt'],
  MsgBlueprints: ['id', 'scope', 'userId', 'key', 'lang', 'name', 'description', 'anchor', 'steps', 'deleted', 'createdAt', 'updatedAt'],
  MsgSignatures: ['id', 'userId', 'emailSig', 'textSig', 'imageId', 'imageUrl', 'updatedAt']
};
var MSG_ACTIONS = {};
var MSG_READ_ACTIONS = { msgBoot: true, msgClient: true, msgPreview: true, msgCampaign: true, getUserDres: true };
/* Client fields come from the client row; agent fields from the sender's profile + signature; detail fields from the campaign's fallbacks. */
var MSG_TOKENS_ = { first_name: 1, last_name: 1, full_name: 1, company: 1, agent_name: 1, agent_first_name: 1, agent_phone: 1, agent_email: 1, signature: 1, property_address: 1, city: 1, open_house_date: 1, open_house_time: 1, appointment_time: 1 };
var MSG_STATES_ = { AL: 1, AK: 1, AZ: 1, AR: 1, CA: 1, CO: 1, CT: 1, DE: 1, DC: 1, FL: 1, GA: 1, HI: 1, ID: 1, IL: 1, IN: 1, IA: 1, KS: 1, KY: 1, LA: 1, ME: 1, MD: 1, MA: 1, MI: 1, MN: 1, MS: 1, MO: 1, MT: 1, NE: 1, NV: 1, NH: 1, NJ: 1, NM: 1, NY: 1, NC: 1, ND: 1, OH: 1, OK: 1, OR: 1, PA: 1, RI: 1, SC: 1, SD: 1, TN: 1, TX: 1, UT: 1, VT: 1, VA: 1, WA: 1, WV: 1, WI: 1, WY: 1 };
var MSG_OPTIONAL_TOKENS_ = { signature: 1 };
var MSG_OFFICE_ = { name: 'ENESMA Realty', address: '8311 Haven Ave #150, Rancho Cucamonga, CA 91730' };
/* Footer logo for the HTML part (gold reads on light and dark mode); the plain-text part and SMS keep the words "ENESMA Realty". */
var MSG_LOGO_URL_ = 'https://app.enesmarealty.com/hub/assets/logo-gold.png';
var MSG_CANON_ = ['ts', 'host', 'port', 'secure', 'username', 'from', 'fromName', 'to', 'subject', 'text', 'password'];

(function msgBootTables_() {
  if (typeof TABLES === 'undefined') return;
  Object.keys(MSG_TABLES_).forEach(function (name) {
    if (!TABLES[name]) TABLES[name] = MSG_TABLES_[name];
    else MSG_TABLES_[name].forEach(function (c) { if (TABLES[name].indexOf(c) < 0) TABLES[name].push(c); });
  });
  if (typeof JSON_COLS !== 'undefined') { JSON_COLS.fallbacks = true; JSON_COLS.filter = true; JSON_COLS.config = true; JSON_COLS.steps = true; JSON_COLS.emailSig = true; }
})();

function messagingFeatures_() { return ['messaging', 'messaging_bulk', 'messaging_twilio', 'messaging_email', 'messaging_company', 'messaging_blueprints', 'messaging_signatures', 'crm_lender_email', 'crm_lender_all']; }

function migrate190() {
  CTX = CTX || { body: {}, user: null, cache: {} };
  msgRegisterSheets_();
  var p = props_();
  if (!p.getProperty('MSG_ENC_KEY')) p.setProperty('MSG_ENC_KEY', bytesToB64_(randomBytes_()) + bytesToB64_(randomBytes_()));
  ['NATIVE', 'BULK', 'TWILIO', 'EMAIL'].forEach(function (k) { if (p.getProperty('MSG_PHASE_' + k) === null) p.setProperty('MSG_PHASE_' + k, '1'); });
  if (msgOpen_(msgSeal_('ok')) !== 'ok') throw new Error('Messaging encryption check failed. Nothing else was changed.');
  if (typeof ScriptApp !== 'undefined') {
    var have = ScriptApp.getProjectTriggers().some(function (t) { return t.getHandlerFunction() === 'msgCron'; });
    if (!have) ScriptApp.newTrigger('msgCron').timeBased().everyMinutes(5).create();
  }
  Logger.log('Messaging 1.9.0 tabs are ready. Deploy a new version of the existing web app.');
  return { ok: true };
}
function msgCron() { try { msgCronRun_(); } catch (e) { console.error(e); } }

function msgRegisterSheets_() {
  var ss = ss_(), name;
  for (name in MSG_TABLES_) if (MSG_TABLES_.hasOwnProperty(name)) msgEnsureSheet_(ss, name);
  if (CTX && CTX.cache) Object.keys(MSG_TABLES_).forEach(function (n) { delete CTX.cache[n]; });
}
function msgEnsureSheet_(ss, name) {
  var cols = TABLES[name], sh = ss.getSheetByName(name), i;
  if (!sh) {
    sh = ss.insertSheet(name);
    if (sh.getMaxColumns() < cols.length) sh.insertColumnsAfter(sh.getMaxColumns(), cols.length - sh.getMaxColumns());
    sh.getRange(1, 1, sh.getMaxRows(), cols.length).setNumberFormat('@');
    sh.getRange(1, 1, 1, cols.length).setValues([cols]).setFontWeight('bold');
    sh.setFrozenRows(1);
    return;
  }
  if (sh.getMaxColumns() < cols.length) sh.insertColumnsAfter(sh.getMaxColumns(), cols.length - sh.getMaxColumns());
  var width = Math.max(sh.getLastColumn(), cols.length);
  var headers = sh.getRange(1, 1, 1, width).getValues()[0], dirty = false;
  for (i = 0; i < cols.length; i++) {
    if (headers[i] && String(headers[i]) !== cols[i]) throw new Error(name + ' column ' + (i + 1) + ' is "' + headers[i] + '", expected "' + cols[i] + '". Nothing was rewritten.');
    if (!headers[i]) { headers[i] = cols[i]; dirty = true; }
  }
  if (dirty) sh.getRange(1, 1, 1, cols.length).setValues([headers.slice(0, cols.length)]);
}
function msgReady_() { msgRegisterSheets_(); }

function msgPhase_(key) {
  if (props_().getProperty('MSG_PHASE_' + key.toUpperCase()) === '0') fail_('That part of Messaging is turned off.', 'FORBIDDEN');
}
function msgPhases_() {
  function on(k) { return props_().getProperty('MSG_PHASE_' + k) !== '0'; }
  return { native: on('NATIVE'), bulk: on('BULK'), twilio: on('TWILIO'), email: on('EMAIL') };
}
function msgList_(v) {
  if (Array.isArray(v)) return v.map(function (x) { return String(x).trim(); }).filter(Boolean);
  return String(v || '').split(/[,;|]/).map(function (s) { return s.trim(); }).filter(Boolean);
}
function msgDigits_(v) { var d = String(v || '').replace(/\D/g, ''); if (d.charAt(0) === '1' && d.length === 11) d = d.slice(1); return d; }
function msgE164_(v) { var d = msgDigits_(v); return d.length === 10 ? '+1' + d : ''; }
function msgMail_(v) { return String(v || '').trim().toLowerCase(); }
function msgSoloEmail_(v) {
  var s = msgMail_(v);
  if (!s || s.indexOf(',') >= 0 || s.indexOf(';') >= 0) return '';
  return /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(s) ? s : '';
}
/* Unknown and blank email consent stay stored that way. Sending treats them as yes because the contact is in the CRM. Explicit No is not. */
function msgEmailAllows_(extra) { return String(extra && extra.emailConsent || '').trim().toLowerCase() !== 'no'; }
/* Unknown and blank text consent stay stored that way. A mass text treats them as yes because the contact is in the CRM. Explicit No is not. STOP / opt-out is a separate check. */
function msgSmsAllows_(extra) { return String(extra && extra.smsConsent || '').trim().toLowerCase() !== 'no'; }
function msgBounce_(msg) {
  var s = String(msg || '');
  if (!s || /password|daily (mailbox )?limit|relay|not configured|opted out|cap reached/i.test(s)) return false;
  return /bounce|undeliver|user unknown|mailbox (unavailable|not found|full)|invalid (recipient|address|mailbox)|recipient (rejected|address rejected)|address rejected|no such user|5\d\d/i.test(s);
}
function msgPlace_(c) {
  var explicit = String((c && c.city) || '').trim();
  var raw = String((c && c.address) || '').replace(/\r\n/g, '\n').replace(/[ \t]+\n/g, '\n').trim();
  if (explicit) return { property_address: raw, city: explicit };
  if (!raw) return { property_address: '', city: '' };
  var parts = raw.split(/\s*(?:,|\n)\s*/).map(function (s) { return s.trim(); }).filter(Boolean);
  if (parts.length < 2) return { property_address: raw, city: '' };
  var last = parts[parts.length - 1], city = '', street = parts, stateOnly = last.match(/^([A-Za-z]{2})(?:\s+\d{5}(?:-\d{4})?)?$/);
  if (stateOnly && MSG_STATES_[stateOnly[1].toUpperCase()]) { city = parts[parts.length - 2]; street = parts.slice(0, -2); }
  else {
    var both = last.match(/^(.+?)\s+([A-Za-z]{2})(?:\s+\d{5}(?:-\d{4})?)?$/);
    if (both && MSG_STATES_[both[2].toUpperCase()] && both[1] && !/\d/.test(both[1])) { city = both[1].trim(); street = parts.slice(0, -1); }
    else if (!/\d/.test(last)) { city = last; street = parts.slice(0, -1); }
  }
  city = String(city || '').replace(/\s+\d{5}(?:-\d{4})?$/, '').trim();
  if (!city) return { property_address: raw, city: '' };
  return { property_address: street.join(', ').trim(), city: city };
}
function msgPlaceNeeds_(text) {
  var need = { property_address: 0, city: 0 };
  String(text || '').replace(/\{\{\s*([a-z0-9_]+)\s*\}\}/gi, function (_, raw) {
    var k = { firstname: 'first_name', lastname: 'last_name', fullname: 'full_name', first: 'first_name', last: 'last_name', name: 'full_name' }[raw.toLowerCase()] || raw.toLowerCase();
    if (k === 'property_address' || k === 'city') need[k] = 1;
    return '';
  });
  return need;
}
function msgApplyPlace_(pack, text) {
  var need = msgPlaceNeeds_(text);
  if (!need.property_address && !need.city) return pack;
  var eligible = [], excluded = pack.excluded.slice();
  pack.eligible.forEach(function (p) {
    var place = msgPlace_(p.client);
    if (need.property_address && !place.property_address) { excluded.push({ id: p.id, name: p.name, reason: 'No address' }); return; }
    if (need.city && !place.city) { excluded.push({ id: p.id, name: p.name, reason: 'No city' }); return; }
    eligible.push(p);
  });
  return { eligible: eligible, excluded: excluded };
}
function msgStampPlace_(fields, client, fb, perContact) {
  var place = msgPlace_(client);
  if (perContact) {
    var next = {};
    Object.keys(fb || {}).forEach(function (k) { if (k !== 'property_address' && k !== 'city') next[k] = fb[k]; });
    if (place.property_address) fields.property_address = place.property_address;
    if (place.city) fields.city = place.city;
    return next;
  }
  if (place.property_address && !fields.property_address) fields.property_address = place.property_address;
  if (place.city && !fields.city) fields.city = place.city;
  return fb || {};
}
function msgMarkBounce_(clientId, address, err) {
  if (!msgBounce_(err)) return;
  var x = msgExtra_(clientId);
  x.emailBad = '1'; x.emailBadAddress = msgMail_(address);
  msgSaveExtra_(x);
}
function msgOn_(v) { return v === true || v === '1'; }
function msgProviders_() {
  return {
    gmail: { label: 'Gmail', host: 'smtp.gmail.com', port: 465, secure: 'tls' },
    yahoo: { label: 'Yahoo', host: 'smtp.mail.yahoo.com', port: 465, secure: 'tls' },
    icloud: { label: 'iCloud', host: 'smtp.mail.me.com', port: 587, secure: 'starttls' },
    outlook: { label: 'Outlook', host: 'smtp-mail.outlook.com', port: 587, secure: 'starttls' },
    other: { label: 'Other', host: '', port: 465, secure: 'tls' }
  };
}
function msgKey_() {
  var k = props_().getProperty('MSG_ENC_KEY');
  if (!k) { k = bytesToB64_(randomBytes_()); props_().setProperty('MSG_ENC_KEY', k); }
  return k;
}
function msgHmacBytes_(msg, key) { return Utilities.computeHmacSha256Signature(String(msg), String(key), Utilities.Charset.UTF_8); }
function msgSeal_(plain) {
  var key = msgKey_(), nonce = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, Utilities.getUuid(), Utilities.Charset.UTF_8).slice(0, 16);
  var nonceB64 = bytesToB64_(nonce), data = Utilities.newBlob(String(plain)).getBytes(), out = [], off = 0, counter = 0, block, i;
  while (off < data.length) {
    block = msgHmacBytes_(nonceB64 + ':' + counter, key);
    for (i = 0; i < block.length && off < data.length; i++, off++) out.push((data[off] ^ block[i]) & 255);
    counter++;
  }
  var cipherB64 = bytesToB64_(out);
  return nonceB64 + '.' + cipherB64 + '.' + bytesToB64_(msgHmacBytes_(nonceB64 + '.' + cipherB64, key));
}
function msgOpen_(token) {
  var p = String(token || '').split('.'), key = msgKey_();
  if (p.length !== 3 || bytesToB64_(msgHmacBytes_(p[0] + '.' + p[1], key)) !== p[2]) return '';
  var data = Utilities.base64DecodeWebSafe(p[1]), out = [], off = 0, counter = 0, block, i;
  while (off < data.length) {
    block = msgHmacBytes_(p[0] + ':' + counter, key);
    for (i = 0; i < block.length && off < data.length; i++, off++) out.push((data[off] ^ block[i]) & 255);
    counter++;
  }
  return Utilities.newBlob(out).getDataAsString();
}
function msgCanon_(o) {
  var s = MSG_CANON_.map(function (k) { return o[k] == null ? '' : String(o[k]); }).join('\n');
  if (o.cc != null && String(o.cc) !== '') s += '\ncc:' + String(o.cc);   // optional CC (relay 1.1.0+), signed only when present
  return o.html ? s + '\n' + String(o.html) : s;
}
function msgRelaySig_(text) { return bytesToB64_(msgHmacBytes_(text, props_().getProperty('MSG_RELAY_KEY'))); }

function msgExtra_(id) {
  var row = get_('MsgClients', id);
  if (!row) return { id: id, company: '', smsConsent: 'unknown', emailConsent: 'unknown', smsOptOut: '', emailOptOut: '' };
  return row;
}
function msgSaveExtra_(row) {
  row.updatedAt = nowIso_();
  if (row._row) update_('MsgClients', row, row); else insert_('MsgClients', row);
}
function msgConn_(userId, channel) {
  var rows = all_('MsgConnectors'), i;
  for (i = 0; i < rows.length; i++) if (rows[i].userId === userId && rows[i].channel === channel && rows[i].deleted !== '1') return rows[i];
  return null;
}
function msgPub_(c) {
  if (!c) return null;
  var cfg = c.config || {};
  return { id: c.id, channel: c.channel, enabled: msgOn_(c.enabled), label: c.label || '', sender: c.sender || '', status: c.status || 'saved', verifiedAt: c.verifiedAt || '', config: { provider: cfg.provider || '', host: cfg.host || '', port: cfg.port || '', secure: cfg.secure || '', a2p: !!cfg.a2p, dailyCap: cfg.dailyCap || 100, gapSec: cfg.gapSec != null ? cfg.gapSec : 8, fromName: cfg.fromName || '', accountSid: cfg.accountSid || '', serviceSid: cfg.serviceSid || '' } };
}
function msgSecret_(c) { return c && c.secret ? msgOpen_(c.secret) : ''; }
function msgPerson_(c, extra) {
  var first = String(c.firstName || '').trim(), last = String(c.lastName || '').trim();
  return { first_name: first, last_name: last, full_name: (first + ' ' + last).trim(), company: String((extra && extra.company) || '').trim() };
}
function msgFill_(text, fields, fb) {
  var missing = [], seen = {}, keys = MSG_TOKENS_;
  var alias = { firstname: 'first_name', lastname: 'last_name', fullname: 'full_name', first: 'first_name', last: 'last_name', name: 'full_name' };
  var out = String(text == null ? '' : text).replace(/\{\{\s*([a-z0-9_]+)\s*\}\}/gi, function (_, raw) {
    var k = alias[raw.toLowerCase()] || raw.toLowerCase();
    if (!keys[k]) return '';
    var rawV = (fields && fields[k] != null && fields[k] !== '') ? fields[k] : (fb && fb[k]);
    var v = rawV == null ? '' : String(rawV).trim();
    if (v === 'null' || v === 'undefined') v = '';
    if (!v) { if (!MSG_OPTIONAL_TOKENS_[k] && !seen[k]) { missing.push(k); seen[k] = 1; } return ''; }
    return v;
  });
  out = out.replace(/[ \t]+$/, '');
  return { text: out, missing: missing, ok: !missing.length && out.indexOf('{{') < 0 };
}
/* Client-facing footer: the brokerage name (no agent name — that comes from the signature; no DRE #, no office address) and the unsubscribe link. Unused 2nd argument kept for older callers. */
function msgFooter_(url, userId) { return '\n' + MSG_OFFICE_.name + '\nUnsubscribe: ' + (url || ''); }
/* SMS sign-off: typed "ENESMA Realty" only (no image). Added once when the body does not already end with it. */
function msgSmsBrand_(text) {
  var t = String(text == null ? '' : text).replace(/\s+$/, ''), brand = MSG_OFFICE_.name;
  if (!t) return t;
  var re = new RegExp('(?:^|[\\s,])' + brand.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '$');
  return re.test(t) ? t : t + '\n' + brand;
}
function msgGsm_(text) {
  var s = String(text || ''), uni = /[^\n\r\t\x20-\x7e]/.test(s), n = s.length;
  var seg = uni ? (n <= 70 ? (n ? 1 : 0) : Math.ceil(n / 67)) : (n <= 160 ? (n ? 1 : 0) : Math.ceil(n / 153));
  return { encoding: uni ? 'Unicode' : 'GSM-7', chars: n, segments: seg };
}
function msgSuppressed_(userId, channel, address) {
  return all_('MsgSuppression').some(function (s) { return s.deleted !== '1' && s.userId === userId && s.channel === channel && s.address === address; });
}
function msgSuppress_(userId, channel, address, reason) {
  address = channel === 'email' ? msgMail_(address) : msgE164_(address);
  if (!address || msgSuppressed_(userId, channel, address)) return;
  insert_('MsgSuppression', { id: newId_('MS'), userId: userId, channel: channel, address: address, reason: reason, deleted: '', createdAt: nowIso_() });
}
function msgClearSup_(userId, channel, address) {
  address = channel === 'email' ? msgMail_(address) : msgE164_(address);
  all_('MsgSuppression').forEach(function (s) {
    if (s.deleted !== '1' && s.userId === userId && s.channel === channel && s.address === address) update_('MsgSuppression', s, { deleted: '1' });
  });
}
function msgLogRow_(row) {
  row.id = row.id || newId_('ML');
  row.createdAt = row.createdAt || nowIso_();
  return insert_('MsgLogs', row);
}
function msgActivity_(ctx, client, channel, status, subject, body) {
  if (status !== 'user_confirmed_sent' && status !== 'sent') return;
  var line = (channel === 'sms' && status === 'user_confirmed_sent' ? 'Phone Text' : ((channel === 'email' ? 'Email' : 'Text') + ' sent' + (subject ? ': ' + String(subject).slice(0, 80) : ''))) + '\n' + String(body || '').slice(0, 240);
  if (typeof crmAddNoteRow_ === 'function') crmAddNoteRow_(ctx, client, line);
  audit_('msg_sent', '', '', { clientId: client.id, channel: channel, status: status });
}
function msgWsOk_(c) {
  if (typeof crmWsMatch_ !== 'function') return true;
  return crmWsMatch_(c);
}
function msgOwnClients_(ctx) {
  return all_('CRM_Clients').filter(function (c) { return c.deleted !== '1' && c.ownerId === ctx.user.id && msgWsOk_(c); });
}
function msgLoad_(ctx, id) {
  var c = get_('CRM_Clients', String(id || ''));
  if (!c || c.deleted === '1' || !crmOwns_(ctx, c.ownerId) || !msgWsOk_(c)) fail_('Client not found.', 'NOT_FOUND');
  if (typeof crmWsIsBrokerage_ === 'function' && typeof crmWsOf_ === 'function' && crmWsIsBrokerage_(crmWsOf_(c)) && typeof crmIsAdmin_ === 'function' && !crmIsAdmin_(ctx)) fail_('Brokerage CRM is admin only.', 'FORBIDDEN');
  return c;
}
function msgSenderOnly_(ctx, c) {
  if (c.ownerId !== ctx.user.id) fail_('You can message your own clients.', 'FORBIDDEN');
}

function msgBadEmails_(ctx) {
  var seen = {};
  all_('MsgLogs').forEach(function (n) {
    if (n.channel === 'email' && n.status === 'failed' && n.clientId && msgBounce_(n.error)) seen[n.clientId + '|' + msgMail_(n.address)] = 1;
  });
  all_('MsgClients').forEach(function (x) {
    if (msgOn_(x.emailBad) && x.emailBadAddress) seen[x.id + '|' + msgMail_(x.emailBadAddress)] = 1;
  });
  var out = {};
  msgOwnClients_(ctx).forEach(function (c) {
    var addr = msgMail_(c.email);
    if (addr && seen[c.id + '|' + addr]) out[c.id] = addr;
  });
  return out;
}
MSG_ACTIONS.msgBoot = function (ctx) {
  msgReady_();
  try { msgSyncCompanyLenders_(false); } catch (e) { console.warn('company lenders: ' + (e && e.message)); }
  var u = ctx.user.id;
  var twc = msgConn_(u, 'twilio');
  return { twilioHook: msgTwilioHook_(twc), phases: msgPhases_(), me: u, office: MSG_OFFICE_, relayConfigured: !!(props_().getProperty('MSG_RELAY_URL') && props_().getProperty('MSG_RELAY_KEY')), providers: msgProviders_(), connectors: { twilio: msgPub_(msgConn_(u, 'twilio')), email: msgPub_(msgConn_(u, 'email')) }, templates: all_('MsgTemplates').filter(function (t) { return t.deleted !== '1' && (t.userId === u || t.scope === 'company'); }).map(msgTplPub_), blueprints: all_('MsgBlueprints').filter(function (p) { return p.deleted !== '1' && (p.scope === 'company' || p.userId === u); }).map(msgBpPub_), canCompany: msgCompanyAdmin_(ctx), agent: msgAgentPub_(u), signature: msgSigPub_(u), relayHtml: props_().getProperty('MSG_RELAY_HTML') === '1', badEmails: msgBadEmails_(ctx), campaigns: all_('MsgCampaigns').filter(function (c) { return c.userId === u && (typeof crmWsMatch_ !== 'function' || crmWsMatch_(c)); }).map(msgSummary_) };
};
/* Reply link an agent pastes into Twilio (number → Messaging → A message comes in, POST).
   Base = MSG_TWILIO_HOOK_BASE, else MSG_RELAY_URL + '/twilio/in'. Path id = the agent's connector id. */
function msgTwilioHook_(conn) {
  if (!conn || conn.deleted === '1') return '';
  var base = props_().getProperty('MSG_TWILIO_HOOK_BASE') || ((props_().getProperty('MSG_RELAY_URL') || '').replace(/\/+$/, '') ? (props_().getProperty('MSG_RELAY_URL') || '').replace(/\/+$/, '') + '/twilio/in' : '');
  return base ? base.replace(/\/+$/, '') + '/' + conn.id : '';
}
function msgSummary_(c) {
  var rs = all_('MsgRecipients').filter(function (r) { return r.campaignId === c.id; });
  return { id: c.id, name: c.name, channel: c.channel, provider: c.provider, status: c.status, approvedAt: c.approvedAt || '', createdAt: c.createdAt, sendAt: c.sendAt || '', series: c.series || '', step: c.step || '', total: rs.length, done: rs.filter(function (r) { return { user_confirmed_sent: 1, sent: 1, delivered: 1, failed: 1, skipped: 1, canceled: 1 }[r.status]; }).length };
}
MSG_ACTIONS.msgClient = function (ctx) {
  msgReady_();
  var c = msgLoad_(ctx, ctx.body.clientId || ctx.body.id);
  var logs = all_('MsgLogs').filter(function (n) { return n.clientId === c.id && (n.userId === ctx.user.id || crmIsAdmin_(ctx)); });
  logs.sort(function (a, b) { return String(a.createdAt).localeCompare(String(b.createdAt)); });
  var x = msgExtra_(c.id);
  var addr = msgMail_(c.email), bounced = !!(addr && ((msgOn_(x.emailBad) && msgMail_(x.emailBadAddress || addr) === addr) || logs.some(function (n) { return n.channel === 'email' && n.status === 'failed' && msgMail_(n.address) === addr && msgBounce_(n.error); })));
  return { extra: { company: x.company || '', smsConsent: x.smsConsent || 'unknown', emailConsent: x.emailConsent || 'unknown', smsOptOut: msgOn_(x.smsOptOut), emailOptOut: msgOn_(x.emailOptOut), emailBad: bounced, emailBadAddress: bounced ? addr : '' }, logs: logs, canSend: c.ownerId === ctx.user.id };
};
MSG_ACTIONS.msgSaveClient = function (ctx) {
  msgReady_();
  var c = msgLoad_(ctx, ctx.body.clientId);
  msgSenderOnly_(ctx, c);
  var x = msgExtra_(c.id), p = ctx.body.extra || {};
  if (p.company !== undefined) x.company = crmLine_(p.company).slice(0, 80);
  ['sms', 'email'].forEach(function (ch) {
    var key = ch + 'Consent';
    if (p[key] && ['unknown', 'yes', 'no'].indexOf(p[key]) >= 0 && p[key] !== x[key]) { x[key] = p[key]; x[ch + 'Source'] = 'agent'; x[ch + 'At'] = nowIso_(); }
    if (p[ch + 'OptOut'] !== undefined) {
      x[ch + 'OptOut'] = p[ch + 'OptOut'] ? '1' : '';
      var addr = ch === 'email' ? c.email : c.phone;
      if (msgOn_(x[ch + 'OptOut'])) msgSuppress_(ctx.user.id, ch, addr, 'manual_opt_out'); else msgClearSup_(ctx.user.id, ch, addr);
    }
  });
  msgSaveExtra_(x);
  msgGen_(ctx.user.id, true);
  return { extra: MSG_ACTIONS.msgClient(ctx).extra };
};
function msgDirect_(ctx, channel) {
  var b = ctx.body, c = msgLoad_(ctx, b.clientId);
  msgSenderOnly_(ctx, c);
  if (b.confirmed !== true) fail_('Confirm the send before it is saved.');
  var x = msgExtra_(c.id);
  if (channel === 'sms' && msgOn_(x.smsOptOut)) fail_('This person is opted out of text.');
  if (channel === 'email' && msgOn_(x.emailOptOut)) fail_('This person is opted out of email.');
  var fields = msgFields_(ctx.user.id, c, x, channel);
  var fb = channel === 'email' ? msgStampPlace_(fields, c, b.fallbacks || {}, false) : (b.fallbacks || {});
  var body = msgFill_(b.body, fields, fb);
  var subject = msgFill_(b.subject || '', fields, fb);
  if (!body.ok || (channel === 'email' && b.subject && !subject.ok)) fail_('Fill in every blank before sending.');
  if (!String(body.text).trim()) fail_('Write a message first.');
  if (channel === 'sms') body.text = msgSmsBrand_(body.text);
  var address = channel === 'email' ? msgSoloEmail_(c.email) : msgE164_(c.phone);
  if (!address) fail_(channel === 'email' ? (msgMail_(c.email) ? 'That email address is not valid.' : 'Add an email address first.') : 'Add a mobile number first.');
  if (msgSuppressed_(ctx.user.id, channel, address)) fail_(channel === 'email' ? 'This person is opted out of email.' : 'This person is opted out of text.');
  return { c: c, body: body, subject: subject, address: address };
}
MSG_ACTIONS.msgLog = function (ctx) {
  msgReady_(); msgPhase_('native');
  if (ctx.body.channel === 'email') fail_('Email is sent from your connected mailbox. Connect it under Connections.');
  var d = msgDirect_(ctx, ctx.body.channel === 'email' ? 'email' : 'sms');
  var channel = ctx.body.channel === 'email' ? 'email' : 'sms';
  var row = msgLogRow_({ userId: ctx.user.id, clientId: d.c.id, campaignId: '', channel: channel, method: 'native_device', address: d.address, subject: d.subject.text, body: d.body.text, status: 'user_confirmed_sent', sentAt: nowIso_() });
  msgActivity_(ctx, d.c, channel, 'user_confirmed_sent', d.subject.text, d.body.text);
  return { log: row };
};
MSG_ACTIONS.msgSendTwilio = function (ctx) {
  msgReady_(); msgPhase_('twilio');
  var d = msgDirect_(ctx, 'sms'), conn = msgConn_(ctx.user.id, 'twilio');
  if (!conn || !msgOn_(conn.enabled)) fail_('Turn on your Twilio account first.');
  var res = msgTwilioSend_(conn, msgSecret_(conn), d.address, d.body.text);
  var row = msgLogRow_({ userId: ctx.user.id, clientId: d.c.id, channel: 'sms', method: 'twilio_byo', address: d.address, subject: '', body: d.body.text, status: 'sent', extId: res.sid || '', sentAt: nowIso_() });
  msgActivity_(ctx, d.c, 'sms', 'sent', '', d.body.text);
  return { log: row };
};
MSG_ACTIONS.msgSendEmail = function (ctx) {
  msgReady_(); msgPhase_('email');
  var d = msgDirect_(ctx, 'email'), conn = msgConn_(ctx.user.id, 'email');
  if (!conn || !msgOn_(conn.enabled)) fail_('Connect your mailbox first.');
  if (msgBlockedSender_(conn.sender)) fail_('This personal address cannot be used for a business mailbox. Connect your business email instead.');
  var cfg = conn.config || {};
  if (!String(d.subject.text).trim()) fail_('Add a subject first.');
  msgCapCheck_(ctx.user.id, cfg);
  var imageUrl = msgCampaignImage_(ctx.body && ctx.body.imageUrl);
  var imageAlt = String((ctx.body && ctx.body.imageAlt) || '').slice(0, 160);
  var full = msgWithSig_(ctx.user.id, d.body.text + (imageUrl ? '\n\n' + imageUrl : '')) + msgFooter_(msgUnsubUrl_(ctx, d.address), ctx.user.id);
  var to = msgSoloEmail_(d.address);
  if (!to) fail_('Add one valid email address first.');
  var res;
  try { res = msgRelaySend_(conn, msgSecret_(conn), { to: to, from: conn.sender, fromName: cfg.fromName || '', subject: d.subject.text, text: full, html: imageUrl ? msgHtmlCampaign_(ctx.user.id, d.body.text, imageUrl, imageAlt, msgUnsubUrl_(ctx, d.address)) : msgHtml_(ctx.user.id, full) }); }
  catch (sendErr) { msgMarkBounce_(d.c.id, to, sendErr && sendErr.message); throw sendErr; }
  var row = msgLogRow_({ userId: ctx.user.id, clientId: d.c.id, channel: 'email', method: 'email_connector', address: d.address, subject: d.subject.text, body: d.body.text, status: 'sent', extId: res.id || '', sentAt: nowIso_() });
  msgActivity_(ctx, d.c, 'email', 'sent', d.subject.text, d.body.text);
  return { log: row };
};
MSG_ACTIONS.msgSaveTemplate = function (ctx) {
  msgReady_(); msgPhase_('bulk');
  var b = ctx.body, t = null;
  if (b.id) { t = get_('MsgTemplates', b.id); if (!t || !msgCanEditTpl_(ctx, t)) fail_('Template not found.', 'NOT_FOUND'); }
  var company = t ? t.scope === 'company' : b.scope === 'company';
  if (company && !msgCompanyAdmin_(ctx)) fail_('Only an admin can change company templates. Use Copy to make your own.', 'FORBIDDEN');
  var name = crmLine_(b.name).slice(0, 60); if (!name) fail_('Name the template.');
  var row = { channel: b.channel === 'email' ? 'email' : 'sms', name: name, subject: String(b.subject || '').slice(0, 200), body: String(b.body || '').slice(0, 5000), deleted: '', updatedAt: nowIso_(), lang: b.lang === 'es' ? 'es' : (b.lang === 'en' ? 'en' : ((t && t.lang) || '')) };
  if (company) row.category = crmLine_(b.category != null ? b.category : (t && t.category) || '').slice(0, 60);
  if (!t) t = insert_('MsgTemplates', Object.assign({ id: newId_('MT'), userId: company ? 'company' : ctx.user.id, scope: company ? 'company' : '', key: '', category: row.category || '', createdAt: nowIso_() }, row));
  else update_('MsgTemplates', t, row);
  return { template: t };
};
MSG_ACTIONS.msgDeleteTemplate = function (ctx) {
  msgReady_();
  var t = get_('MsgTemplates', String(ctx.body.id || ''));
  if (!t || !msgCanEditTpl_(ctx, t)) fail_('Template not found.', 'NOT_FOUND');
  if (t.scope === 'company' && !msgCompanyAdmin_(ctx)) fail_('Only an admin can remove company templates.', 'FORBIDDEN');
  update_('MsgTemplates', t, { deleted: '1', updatedAt: nowIso_() });
  return {};
};
function msgEligible_(ctx, body) {
  var channel = body.channel === 'email' ? 'email' : 'sms';
  var list = msgOwnClients_(ctx);
  if (body.includeIds && body.includeIds.length) list = list.filter(function (c) { return body.includeIds.indexOf(c.id) >= 0; });
  if (body.groupIds && msgList_(body.groupIds).length) {
    var want = {};
    msgList_(body.groupIds).forEach(function (id) { want[id] = 1; });
    all_('CRM_Groups').forEach(function (g) { if (g.deleted !== '1' && (want[g.id] || want[g.name])) { want[g.id] = 1; want[g.name] = 1; } });
    list = list.filter(function (c) { return msgList_(c.groups).some(function (g) { return want[g]; }); });
  }
  if (body.types && body.types.length) list = list.filter(function (c) { return body.types.indexOf(c.type) >= 0; });
  if (body.statuses && body.statuses.length) list = list.filter(function (c) { return body.statuses.indexOf(c.status) >= 0; });
  if (body.tags && body.tags.length) list = list.filter(function (c) { return msgList_(c.tags).some(function (t) { return body.tags.some(function (w) { return String(w).toLowerCase() === t.toLowerCase(); }); }); });
  var seen = {}, eligible = [], excluded = [];
  list.forEach(function (c) {
    if (seen[c.id]) return; seen[c.id] = 1;
    var x = msgExtra_(c.id), name = crmName_(c) || 'Client';
    if (body.excludeIds && body.excludeIds.indexOf(c.id) >= 0) { excluded.push({ id: c.id, name: name, reason: 'Excluded' }); return; }
    var address = channel === 'email' ? msgSoloEmail_(c.email) : msgE164_(c.phone);
    if (!address) { excluded.push({ id: c.id, name: name, reason: channel === 'email' ? (msgMail_(c.email) ? 'Bad email' : 'No email') : 'No mobile' }); return; }
    if ((channel === 'email' ? msgOn_(x.emailOptOut) : msgOn_(x.smsOptOut)) || msgSuppressed_(ctx.user.id, channel, address)) { excluded.push({ id: c.id, name: name, reason: 'Opted out' }); return; }
    if (body.bulk !== false && channel === 'email' && !msgEmailAllows_(x)) { excluded.push({ id: c.id, name: name, reason: 'No consent' }); return; }
    if (body.bulk !== false && channel !== 'email' && !msgSmsAllows_(x)) { excluded.push({ id: c.id, name: name, reason: 'No consent' }); return; }
    eligible.push({ id: c.id, name: name, address: address, client: c, extra: x });
  });
  return { eligible: eligible, excluded: excluded };
}
function msgUnsubUrl_(ctx, email) {
  var tok = bytesToB64_(Utilities.newBlob(JSON.stringify({ u: ctx.user.id, e: msgMail_(email), exp: Date.now() + 400 * 86400000 })).getBytes());
  var sig = bytesToB64_(msgHmacBytes_(tok, msgKey_()));
  return String(props_().getProperty('MSG_PUBLIC_URL') || TC.APP_URL) + '#/unsub/' + tok + '.' + sig;
}
function msgReadUnsub_(token) {
  var p = String(token || '').split('.');
  if (p.length !== 2 || bytesToB64_(msgHmacBytes_(p[0], msgKey_())) !== p[1]) return null;
  var data; try { data = JSON.parse(Utilities.newBlob(Utilities.base64DecodeWebSafe(p[0])).getDataAsString()); } catch (e) { return null; }
  if (!data || Number(data.exp) < Date.now()) return null;
  return data;
}
function msgScriptCache_() {
  if (typeof CacheService === 'undefined') return null;
  try { return CacheService.getScriptCache(); } catch (e) { return null; }
}
function msgGen_(userId, bump) {
  var cache = msgScriptCache_(), k = 'mg:' + userId, n = '0';
  if (cache) { try { n = cache.get(k) || '0'; } catch (e) { n = '0'; } }
  if (bump) {
    n = String((Number(n) || 0) + 1);
    if (cache) { try { cache.put(k, n, 21600); } catch (e2) {} }
  }
  return n;
}
function msgCountKey_(ctx, b) {
  return 'pv:' + ctx.user.id + ':' + msgGen_(ctx.user.id, false) + ':' + (b.channel === 'email' ? 'e' : 's') + ':' + msgList_(b.groupIds || []).slice().sort().join('|');
}
function msgSlim_(pack) {
  return {
    rows: [],
    count: pack.eligible.length,
    people: pack.eligible.map(function (p) {
      return { id: p.id, name: p.name, firstName: p.client.firstName || '', lastName: p.client.lastName || '', company: (p.extra && p.extra.company) || '', address: p.client.address || '', city: p.client.city || '' };
    }),
    excluded: pack.excluded.slice(0, 8).map(function (x) { return { id: x.id, name: x.name, reason: x.reason }; }),
    excludedCount: pack.excluded.length
  };
}
MSG_ACTIONS.msgPreview = function (ctx) {
  msgReady_(); msgPhase_('bulk');
  var b = ctx.body, per = b.perContact === true;
  function packOf() {
    var pack = msgEligible_(ctx, b);
    return per ? msgApplyPlace_(pack, (b.subject || '') + '\n' + (b.body || '')) : pack;
  }
  if (b.countsOnly) {
    if (!per) {
      var cache = msgScriptCache_(), key = msgCountKey_(ctx, b), hit = '';
      if (cache) { try { hit = cache.get(key) || ''; } catch (e) { hit = ''; } }
      if (hit) { try { return JSON.parse(hit); } catch (e2) {} }
      var slim = msgSlim_(packOf());
      if (cache) {
        var raw = JSON.stringify(slim);
        if (raw.length < 90000) { try { cache.put(key, raw, 120); } catch (e3) {} }
      }
      return slim;
    }
    return msgSlim_(packOf());
  }
  var pack = packOf(), fb0 = b.fallbacks || {};
  var rows = pack.eligible.map(function (p) {
    var fields = msgFields_(ctx.user.id, p.client, p.extra, b.channel === 'email' ? 'email' : 'sms');
    var fb = per ? msgStampPlace_(fields, p.client, fb0, true) : (b.channel === 'email' ? msgStampPlace_(fields, p.client, fb0, false) : fb0);
    var msg = msgFill_(b.body || '', fields, fb);
    var sub = msgFill_(b.subject || '', fields, fb);
    var text = (b.channel === 'email' ? msgWithSig_(ctx.user.id, msg.text) : msgSmsBrand_(msg.text)) + (b.channel === 'email' && b.bulk !== false ? msgFooter_(msgUnsubUrl_(ctx, p.address), ctx.user.id) : '');
    return { id: p.id, name: p.name, address: p.address, subject: sub.text, body: text, missing: msg.missing.concat(b.channel === 'email' ? sub.missing : []), ok: msg.ok && (b.channel !== 'email' || !b.subject || sub.ok) };
  });
  return { rows: rows, excluded: pack.excluded.slice(0, 20), excludedCount: pack.excluded.length, gsm: msgGsm_((rows[0] && rows[0].body) || b.body || '') };
};
function msgCamp_(ctx, id) {
  var c = get_('MsgCampaigns', String(id || ''));
  if (!c || c.userId !== ctx.user.id || (typeof crmWsMatch_ === 'function' && !crmWsMatch_(c))) fail_('Campaign not found.', 'NOT_FOUND');
  return c;
}
MSG_ACTIONS.msgSaveCampaign = function (ctx) {
  msgReady_(); msgPhase_('bulk');
  var b = ctx.body, c = b.id ? msgCamp_(ctx, b.id) : null;
  if (c && (c.status === 'running' || c.status === 'paused' || c.status === 'completed')) fail_('This campaign is already sending.');
  if (c && c.status === 'approved') {
    c.status = 'draft'; c.approvedAt = '';
    all_('MsgRecipients').forEach(function (r) { if (r.campaignId === c.id && r.status === 'pending') update_('MsgRecipients', r, { status: 'canceled' }); });
  }
  var row = { name: crmLine_(b.name || 'Campaign').slice(0, 80) || 'Campaign', channel: b.channel === 'email' ? 'email' : 'sms', provider: b.channel === 'email' ? 'email_connector' : (b.provider === 'twilio_byo' ? 'twilio_byo' : 'native_device'), subject: b.subject || '', body: b.body || '', fallbacks: b.fallbacks || {}, filter: { groupIds: b.groupIds || [], types: b.types || [], statuses: b.statuses || [], tags: b.tags || [], includeIds: b.includeIds || [], excludeIds: b.excludeIds || [], perContact: b.perContact === true }, updatedAt: nowIso_() };
  if (!c) c = insert_('MsgCampaigns', Object.assign({ id: newId_('MC'), userId: ctx.user.id, status: 'draft', createdAt: nowIso_(), workspace: typeof crmWsNow_ === 'function' && crmWsNow_() !== 'personal' ? crmWsNow_() : '' }, row));
  else update_('MsgCampaigns', c, row);
  return { campaign: c };
};
MSG_ACTIONS.msgApprove = function (ctx) {
  msgReady_(); msgPhase_('bulk');
  var c = msgCamp_(ctx, ctx.body.id);
  if (c.status !== 'draft') fail_('Approve the campaign once, from a draft.');
  if (!String(c.body || '').trim()) fail_('Write a message first.');
  if (c.provider === 'twilio_byo') {
    msgPhase_('twilio');
    var tw = msgConn_(ctx.user.id, 'twilio');
    if (!tw || !msgOn_(tw.enabled)) fail_('Turn on your Twilio account first.');
    if (!tw.config || !tw.config.a2p) fail_('Confirm your Twilio campaign is registered first.');
  }
  if (c.channel === 'email' && c.provider !== 'email_connector') fail_('Connect your mailbox first.');
  if (c.provider === 'email_connector') {
    msgPhase_('email');
    var em = msgConn_(ctx.user.id, 'email');
    if (!em || !msgOn_(em.enabled)) fail_('Connect your mailbox first.');
    if (msgBlockedSender_(em.sender)) fail_('This personal address cannot be used for a business mailbox. Connect your business email instead.');
  }
  var filter = c.filter || {};
  var prev = MSG_ACTIONS.msgPreview({ user: ctx.user, role: ctx.role, body: Object.assign({ channel: c.channel, bulk: true, body: c.body, subject: c.subject, fallbacks: c.fallbacks || {} }, filter) });
  if (!prev.rows.length) fail_('Nobody is eligible.');
  if (prev.rows.some(function (r) { return !r.ok; })) fail_('Fill every blank before approving.');
  prev.rows.forEach(function (r) {
    insert_('MsgRecipients', { id: newId_('MR'), campaignId: c.id, clientId: r.id, address: r.address, subject: r.subject, body: r.body, status: 'pending', extId: '', error: '', createdAt: nowIso_(), updatedAt: nowIso_() });
  });
  var due = c.sendAt ? Date.parse(c.sendAt) : 0;
  update_('MsgCampaigns', c, { status: 'approved', approvedAt: nowIso_(), updatedAt: nowIso_(), nextAt: due && due > Date.now() ? String(due) : '' });
  return { campaign: msgSummary_(c) };
};
MSG_ACTIONS.msgCampaign = function (ctx) {
  msgReady_();
  var c = msgCamp_(ctx, ctx.body.id);
  return { campaign: c, summary: msgSummary_(c), recipients: all_('MsgRecipients').filter(function (r) { return r.campaignId === c.id; }) };
};
function msgCurrent_(id) {
  var rs = all_('MsgRecipients').filter(function (r) { return r.campaignId === id; }), i;
  for (i = 0; i < rs.length; i++) if (rs[i].status === 'pending') return rs[i];
  return null;
}
function msgWriteSend_(ctx, c, r, status) {
  msgLogRow_({ userId: ctx.user.id, clientId: r.clientId, campaignId: c.id, channel: c.channel, method: c.provider === 'twilio_byo' ? 'twilio_byo' : c.provider === 'email_connector' ? 'email_connector' : 'native_device', address: r.address, subject: r.subject, body: r.body, status: status, extId: r.extId || '', error: r.error || '', sentAt: nowIso_() });
  var client = get_('CRM_Clients', r.clientId);
  if (client) msgActivity_(ctx, client, c.channel, status, r.subject, r.body);
}
MSG_ACTIONS.msgCampaignAct = function (ctx) {
  msgReady_();
  var c = msgCamp_(ctx, ctx.body.id), op = ctx.body.op;
  if (op === 'start') { if (c.status !== 'approved' && c.status !== 'paused') fail_('Approve the campaign first.'); update_('MsgCampaigns', c, { status: 'running' }); if (c.provider !== 'native_device') msgPump_(ctx, c, 1); }
  else if (op === 'pause') { if (c.status !== 'running') fail_('The campaign is not running.'); update_('MsgCampaigns', c, { status: 'paused' }); }
  else if (op === 'cancel') {
    update_('MsgCampaigns', c, { status: 'canceled' });
    all_('MsgRecipients').forEach(function (r) { if (r.campaignId === c.id && (r.status === 'pending' || r.status === 'send_initiated')) update_('MsgRecipients', r, { status: 'canceled', updatedAt: nowIso_() }); });
  } else if (op === 'skip' || op === 'confirm') {
    if (c.status !== 'running') fail_('Start the campaign first.');
    var r = msgCurrent_(c.id);
    if (!r) update_('MsgCampaigns', c, { status: 'completed' });
    else if (op === 'skip') { update_('MsgRecipients', r, { status: 'skipped', updatedAt: nowIso_() }); msgWriteSend_(ctx, c, r, 'skipped'); }
    else {
      if (c.provider !== 'native_device') fail_('This campaign sends on its own.');
      if (ctx.body.confirmed !== true) fail_('Confirm the send before it is saved.');
      update_('MsgRecipients', r, { status: 'user_confirmed_sent', confirmedAt: nowIso_(), updatedAt: nowIso_() });
      msgWriteSend_(ctx, c, r, 'user_confirmed_sent');
    }
    if (!msgCurrent_(c.id) && c.status === 'running') update_('MsgCampaigns', c, { status: 'completed' });
  } else if (op === 'refresh') {
    if (c.provider !== 'native_device' && c.status === 'running') msgPump_(ctx, c, 1);
  } else fail_('Unknown step.');
  return MSG_ACTIONS.msgCampaign(ctx);
};
function msgPump_(ctx, c, limit) {
  var conn = c.provider === 'twilio_byo' ? msgConn_(ctx.user.id, 'twilio') : msgConn_(ctx.user.id, 'email');
  var cfg = (conn && conn.config) || {}, gap = cfg.gapSec != null ? Number(cfg.gapSec) : (c.provider === 'twilio_byo' ? 2 : 8), n = 0;
  while (n < limit) {
    if (c.nextAt && Date.now() < Number(c.nextAt)) break;
    var r = msgCurrent_(c.id); if (!r) { update_('MsgCampaigns', c, { status: 'completed' }); break; }
    var x = msgExtra_(r.clientId);
    if ((c.channel === 'sms' && msgOn_(x.smsOptOut)) || (c.channel === 'email' && msgOn_(x.emailOptOut)) || msgSuppressed_(ctx.user.id, c.channel, r.address)) {
      update_('MsgRecipients', r, { status: 'skipped', error: 'Opted out', updatedAt: nowIso_() }); msgWriteSend_(ctx, c, r, 'skipped'); continue;
    }
    if (c.provider === 'email_connector') { try { msgCapCheck_(ctx.user.id, cfg); } catch (capErr) { update_('MsgCampaigns', c, { status: 'paused' }); break; } }
    if (c.channel === 'email') {
      var mailTo = msgSoloEmail_(r.address);
      if (!mailTo) { update_('MsgRecipients', r, { status: 'failed', error: 'Bad email', updatedAt: nowIso_() }); msgWriteSend_(ctx, c, r, 'failed'); continue; }
      r.address = mailTo;
    }
    if (c.channel === 'sms') {
      var smsTo = msgE164_(r.address);
      if (!smsTo) { update_('MsgRecipients', r, { status: 'failed', error: 'No mobile', updatedAt: nowIso_() }); msgWriteSend_(ctx, c, r, 'failed'); continue; }
      r.address = smsTo;
    }
    update_('MsgRecipients', r, { status: 'send_initiated', updatedAt: nowIso_() });
    try {
      /* One recipient per message. No cc, no bcc, and no group text, so people cannot see each other. */
      var res = c.provider === 'twilio_byo' ? msgTwilioSend_(conn, msgSecret_(conn), r.address, r.body) : msgRelaySend_(conn, msgSecret_(conn), { to: r.address, from: conn.sender, fromName: cfg.fromName || '', subject: r.subject, text: r.body, html: msgHtml_(c.userId, r.body) });
      update_('MsgRecipients', r, { status: 'sent', extId: (res && (res.sid || res.id)) || '', updatedAt: nowIso_() });
      msgWriteSend_(ctx, c, r, 'sent');
    } catch (e) {
      update_('MsgRecipients', r, { status: 'failed', error: e.message || 'Send failed', updatedAt: nowIso_() });
      if (c.channel === 'email') msgMarkBounce_(r.clientId, r.address, e.message);
      msgWriteSend_(ctx, c, r, 'failed');
    }
    update_('MsgCampaigns', c, { nextAt: String(Date.now() + gap * 1000) });
    n++;
  }
}
function msgCronRun_() {
  CTX = CTX || { body: {}, user: null, cache: {} };
  msgReady_();
  all_('MsgCampaigns').filter(function (c) { return c.status === 'running' && c.provider !== 'native_device'; }).forEach(function (c) {
    var user = get_('Users', c.userId);
    if (!user) return;
    msgPump_({ user: user, role: 'agent', body: {} }, c, 3);
  });
}
MSG_ACTIONS.msgSaveConnector = function (ctx) {
  msgReady_();
  var b = ctx.body, channel = b.channel === 'email' ? 'email' : 'twilio';
  msgPhase_(channel === 'email' ? 'email' : 'twilio');
  var c = msgConn_(ctx.user.id, channel), cfg = b.config || {};
  var sender = channel === 'email' ? msgMail_(b.sender) : msgE164_(b.sender);
  var nextSecret = b.secret ? String(b.secret) : msgSecret_(c);
  if (b.enabled && channel === 'email' && !sender) fail_('Enter the mailbox address.');
  if (channel === 'email' && sender && msgBlockedSender_(sender)) fail_('This personal address cannot be used for a business mailbox. Connect your business email instead.');
  if (b.enabled && channel === 'twilio' && !sender && !cfg.serviceSid) fail_('Enter the Twilio number or Messaging Service.');
  if (b.enabled && !nextSecret) fail_(channel === 'email' ? 'Enter the app password.' : 'Enter the auth token.');
  var row = { enabled: b.enabled ? '1' : '', label: crmLine_(b.label).slice(0, 60), sender: sender, config: cfg, updatedAt: nowIso_(), status: b.enabled ? 'saved' : 'off', deleted: '' };
  if (b.secret) row.secret = msgSeal_(String(b.secret));
  if (!c) c = insert_('MsgConnectors', Object.assign({ id: newId_('MX'), userId: ctx.user.id, channel: channel, createdAt: nowIso_() }, row));
  else update_('MsgConnectors', c, row);
  return { connector: msgPub_(c) };
};
MSG_ACTIONS.msgTestConnector = function (ctx) {
  msgReady_();
  var channel = ctx.body.channel === 'email' ? 'email' : 'twilio';
  var c = msgConn_(ctx.user.id, channel);
  if (!c) fail_('Save the connection first.');
  var sec = msgSecret_(c);
  var to = '';
  if (channel === 'twilio') { to = msgE164_(ctx.body.to || c.sender); msgTwilioSend_(c, sec, to, 'ENESMA test'); }
  else {
    to = msgMail_(ctx.body.to || ctx.user.email);
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(to)) fail_('Check the test email address.');
    var testText = msgWithSig_(ctx.user.id, 'This is a test from the ENESMA Transaction Center. Your mailbox is connected, and this is how your signature looks.');
    try { testText += msgFooter_(msgUnsubUrl_(ctx, to), ctx.user.id); } catch (e1) { testText += msgFooter_('https://app.enesmarealty.com/transactions/#/unsub/', ctx.user.id); }
    msgRelaySend_(c, sec, { to: to, from: c.sender, fromName: (c.config && c.config.fromName) || '', subject: 'ENESMA mailbox test', text: testText, html: msgHtml_(ctx.user.id, testText) });
  }
  update_('MsgConnectors', c, { status: 'tested', verifiedAt: nowIso_() });
  return { connector: msgPub_(c), to: to };
};
MSG_ACTIONS.msgDeleteConnector = function (ctx) {
  msgReady_();
  var c = get_('MsgConnectors', String(ctx.body.id || ''));
  if (!c || c.userId !== ctx.user.id) fail_('Connection not found.', 'NOT_FOUND');
  update_('MsgConnectors', c, { deleted: '1', enabled: '', secret: '' });
  return {};
};
MSG_ACTIONS.msgSetPhases = function (ctx) {
  if (!crmIsAdmin_(ctx)) fail_('Admins only.', 'FORBIDDEN');
  var p = props_(), b = ctx.body.phases || {};
  if (b.native !== undefined) p.setProperty('MSG_PHASE_NATIVE', b.native ? '1' : '0');
  if (b.bulk !== undefined) p.setProperty('MSG_PHASE_BULK', b.bulk ? '1' : '0');
  if (b.twilio !== undefined) p.setProperty('MSG_PHASE_TWILIO', b.twilio ? '1' : '0');
  if (b.email !== undefined) p.setProperty('MSG_PHASE_EMAIL', b.email ? '1' : '0');
  return { phases: msgPhases_() };
};
MSG_ACTIONS.msgUnsubscribe = function (ctx) {
  msgReady_();
  var data = msgReadUnsub_(ctx.body.token);
  if (!data) fail_('This unsubscribe link is not valid.');
  msgSuppress_(data.u, 'email', data.e, 'email_unsubscribe');
  all_('CRM_Clients').forEach(function (c) {
    if (c.deleted !== '1' && c.ownerId === data.u && msgMail_(c.email) === msgMail_(data.e)) {
      var x = msgExtra_(c.id); x.emailOptOut = '1'; msgSaveExtra_(x);
    }
  });
  msgGen_(data.u, true);
  return { ok: true };
};
function msgTwilioSend_(conn, token, to, body) {
  var cfg = conn.config || {}, sid = cfg.accountSid;
  if (!sid || !token) fail_('Enter the Twilio Account SID and auth token.');
  to = msgE164_(to);
  if (!to) fail_('Each text goes to one mobile number.');
  var payload = { To: to, Body: body };
  if (cfg.serviceSid) payload.MessagingServiceSid = cfg.serviceSid; else payload.From = msgE164_(conn.sender);
  var res = UrlFetchApp.fetch('https://api.twilio.com/2010-04-01/Accounts/' + encodeURIComponent(sid) + '/Messages.json', {
    method: 'post', muteHttpExceptions: true,
    headers: { Authorization: 'Basic ' + Utilities.base64Encode(sid + ':' + token) },
    payload: payload
  });
  var json = {}; try { json = JSON.parse(res.getContentText() || '{}'); } catch (e) {}
  if (res.getResponseCode() >= 300) fail_(json.message || 'Twilio did not accept the message.', 'UPSTREAM');
  return { sid: json.sid || '', status: json.status || 'queued' };
}
/* Daily cap per agent mailbox (config.dailyCap, default 100): mailbox sends in the last 24 hours. */
function msgCapCheck_(userId, cfg) {
  var cap = Number(cfg && cfg.dailyCap) || 100, since = Date.now() - 86400000;
  var n = all_('MsgLogs').filter(function (l) {
    return l.userId === userId && l.method === 'email_connector' && l.status === 'sent' && l.sentAt && Date.parse(l.sentAt) >= since;
  }).length;
  if (n >= cap) fail_('Daily mailbox limit reached (' + cap + '). Try again tomorrow.');
}
/* From name falls back to the agent's CRM profile name. */
function msgUserName_(userId) {
  var u = userId ? get_('Users', userId) : null;
  if (!u) return '';
  return String(u.name || ((u.firstName || '') + ' ' + (u.lastName || ''))).replace(/[\r\n"]+/g, ' ').trim().slice(0, 80);
}
function msgRelaySend_(conn, password, mail) {
  var key = props_().getProperty('MSG_RELAY_KEY'), url = props_().getProperty('MSG_RELAY_URL');
  if (!key || !url) fail_('Mailbox sending is not configured. Use Open Mail on the phone.', 'SETUP');
  var cfg = conn.config || {}, port = Number(cfg.port) === 587 ? 587 : 465;
  var body = { ts: String(Date.now()), host: cfg.host || '', port: String(port), secure: port === 587 ? 'starttls' : 'tls', username: conn.sender, from: mail.from, fromName: mail.fromName || msgUserName_(conn.userId), to: mail.to, subject: mail.subject || '', text: mail.text || '', password: password };
  if (mail.html && props_().getProperty('MSG_RELAY_HTML') === '1') body.html = String(mail.html);
  var cc = msgCcList_(mail.cc, mail.to);   // optional: one email, To + Cc (needs relay 1.1.0)
  if (cc.length) body.cc = cc.join(',');
  if (!password) fail_('Your saved mailbox password could not be read. Tap Reconnect on the Mailbox card and paste the app password again.', 'SETUP');
  body.sig = msgRelaySig_(msgCanon_(body));
  var res;
  try {
    res = UrlFetchApp.fetch(url, { method: 'post', muteHttpExceptions: true, contentType: 'application/json', payload: JSON.stringify(body) });
  } catch (e1) {
    console.error('relay fetch: ' + (e1 && e1.message));
    var m = String(e1 && e1.message || '');
    fail_(/permission|authoriz|external_request/i.test(m) ? 'Mailbox sending is not authorized on the server yet (admin: allow external requests).' : 'Could not reach the mail relay. Try again in a minute.', 'UPSTREAM');
  }
  var json = {}; try { json = JSON.parse(res.getContentText() || '{}'); } catch (e2) {}
  if (res.getResponseCode() >= 300 || !json.ok) {
    var err = String(json.error || '');
    if (/^535|BadCredentials|AUTH005|authentication failed/i.test(err)) err = 'Your mailbox rejected the app password. Tap Reconnect on the Mailbox card and paste a new app password.';
    else if (res.getResponseCode() === 401) err = 'The mail relay rejected the server key (admin: check MSG_RELAY_KEY).';
    fail_(err || ('The mailbox did not accept the message (relay ' + res.getResponseCode() + ').'), 'UPSTREAM');
  }
  return { id: json.id || '', cc: json.cc || [] };
}
/* Optional CC list for msgRelaySend_: valid addresses only, lower-cased, no duplicates, never the To address or a
   blocked one, at most 5. Missing/empty gives [] (the request then carries no cc at all). */
function msgCcList_(cc, to) {
  var raw = Array.isArray(cc) ? cc : String(cc == null ? '' : cc).split(/[,;]/), seen = {}, out = [];
  seen[msgMail_(to)] = 1;
  raw.forEach(function (a) {
    var e = msgMail_(a);
    if (!e || !/^[^@\s<>,;"]+@[^@\s<>,;"]+\.[^@\s<>,;"]+$/.test(e) || seen[e] || msgBlockedSender_(e)) return;
    seen[e] = 1; out.push(e);
  });
  return out.slice(0, 5);
}

/* Inbound text from Twilio, forwarded by the relay Worker. Public action: add msgTwilioInbound to PUBLIC_ACTIONS in Code.gs.
   Two checks: the relay HMAC (MSG_RELAY_KEY) and Twilio's own X-Twilio-Signature with the agent's auth token. */
var MSG_STOP_ = { stop: 1, stopall: 1, unsubscribe: 1, cancel: 1, end: 1, quit: 1, optout: 1, revoke: 1, alto: 1, parar: 1, baja: 1, cancelar: 1 };
var MSG_START_ = { start: 1, unstop: 1 };
function msgTwilioSigOk_(url, params, token, sig) {
  var data = String(url);
  Object.keys(params).sort().forEach(function (k) { data += k + String(params[k]); });
  var mac = Utilities.computeHmacSignature(Utilities.MacAlgorithm.HMAC_SHA_1, data, String(token), Utilities.Charset.UTF_8);
  var want = Utilities.base64Encode(mac), got = String(sig || ''), n = want.length === got.length ? 0 : 1, i;
  for (i = 0; i < want.length && i < got.length; i++) n |= want.charCodeAt(i) ^ got.charCodeAt(i);
  return n === 0;
}
MSG_ACTIONS.msgTwilioInbound = function (ctx) {
  CTX = CTX || { body: {}, user: null, cache: {} };
  msgReady_();
  var b = ctx.body || {}, key = props_().getProperty('MSG_RELAY_KEY');
  if (!key || !b.sig || Math.abs(Date.now() - Number(b.ts)) > 5 * 60 * 1000) fail_('Rejected.', 'AUTH');
  var canon = [b.ts, b.hook, b.url, b.twSig, b.params].map(function (v) { return v == null ? '' : String(v); }).join('\n');
  if (msgRelaySig_(canon) !== String(b.sig)) fail_('Rejected.', 'AUTH');
  var conn = get_('MsgConnectors', String(b.hook || ''));
  if (!conn || conn.channel !== 'twilio' || conn.deleted === '1') fail_('Rejected.', 'AUTH');
  var params = {}; try { params = JSON.parse(b.params || '{}'); } catch (e) { fail_('Rejected.', 'AUTH'); }
  var cfg = conn.config || {};
  if (cfg.accountSid && params.AccountSid !== cfg.accountSid) fail_('Rejected.', 'AUTH');
  if (!msgTwilioSigOk_(b.url, params, msgSecret_(conn), b.twSig)) fail_('Rejected.', 'AUTH');
  var sid = String(params.MessageSid || params.SmsSid || '');
  if (sid && all_('MsgLogs').some(function (l) { return l.extId === sid; })) return { ok: true, dup: true };
  var from = msgE164_(params.From), text = String(params.Body || '').slice(0, 2000), userId = conn.userId;
  var user = get_('Users', userId); if (!user) return { ok: true };
  var actx = { user: user, role: 'agent', body: {} };
  var client = all_('CRM_Clients').filter(function (c) { return c.deleted !== '1' && c.ownerId === userId && from && msgE164_(c.phone) === from; })[0] || null;
  var word = text.trim().toLowerCase().replace(/[^a-z]/g, '');
  if (client && MSG_STOP_[word]) { var x = msgExtra_(client.id); x.smsOptOut = '1'; msgSaveExtra_(x); msgSuppress_(userId, 'sms', from, 'sms_stop'); }
  if (client && MSG_START_[word]) { var y = msgExtra_(client.id); y.smsOptOut = ''; msgSaveExtra_(y); msgClearSup_(userId, 'sms', from); }
  msgLogRow_({ userId: userId, clientId: client ? client.id : '', campaignId: '', channel: 'sms', method: 'twilio_inbound', address: from, subject: '', body: text, status: 'received', extId: sid, sentAt: nowIso_() });
  if (client && typeof crmAddNoteRow_ === 'function') crmAddNoteRow_(actx, client, 'Text received' + (MSG_STOP_[word] ? ' (opted out)' : '') + '\n' + text.slice(0, 240));
  if (typeof audit_ === 'function') audit_('msg_received', '', '', { clientId: client ? client.id : '', channel: 'sms' });
  msgGen_(userId, true);
  return { ok: true };
};

/* ================= Company templates, campaign blueprints, signatures ================= */
function msgCompanyAdmin_(ctx) { return !!(ctx && ctx.user && ctx.user.role === 'admin'); }
function msgCanEditTpl_(ctx, t) { return t.userId === ctx.user.id || t.scope === 'company'; }
function msgTplPub_(t) {
  return { id: t.id, userId: t.userId, channel: t.channel, name: t.name, subject: t.subject || '', body: t.body || '', scope: t.scope || '', lang: t.lang || '', key: t.key || '', category: t.category || '', updatedAt: t.updatedAt || '' };
}
function msgBpPub_(p) {
  return { id: p.id, scope: p.scope || '', key: p.key || '', lang: p.lang || '', name: p.name, description: p.description || '', anchor: p.anchor || 'start', steps: Array.isArray(p.steps) ? p.steps : [] };
}
function msgFmtPhone_(p) {
  var d = msgDigits_(p);
  return d.length === 10 ? d.slice(0, 3) + '-' + d.slice(3, 6) + '-' + d.slice(6) : crmLine_(p).slice(0, 40);
}
function msgUnq_(v) { var s = String(v == null ? '' : v); return /^'[=+\-@]/.test(s) ? s.slice(1) : s; }
/* Default text sign-off: the agent's name and the brokerage name, no DRE # (texts stay short). Unused 2nd argument kept for older callers. */
function msgDefaultTextSig_(name) {
  name = String(name || '').trim();
  return name ? ('- ' + name + ', ' + MSG_OFFICE_.name).slice(0, 60) : '';
}
/* California DRE license: digits only. Sheets can drop the leading zero (01926362 -> 1926362), so 5-7 digits are padded to 8. */
function msgCleanDre_(v) {
  var d = String(v == null ? '' : v).replace(/\D/g, '').slice(0, 10);
  return d.length >= 5 && d.length < 8 ? ('00000000' + d).slice(-8) : d;
}
/* The agent's DRE # comes from the brokerage roster: the 'dre' (or 'DRE #' / 'License') column of the Users tab, else the
   AgentProfiles / Profiles / Roster / Agents tab of the Transaction Center spreadsheet, matched by user id or email.
   Same data the Agent Hub public roster (publicAgents) shows. Read by header name only; nothing is written. */
function msgDreHeader_(h) {
  var k = String(h == null ? '' : h).toLowerCase().replace(/[^a-z0-9]+/g, '');
  return k === 'dre' || k === 'drenumber' || k === 'dreno' || k === 'license' || k === 'licensenumber' || k === 'agentdre';
}
function msgDreIndex_() {
  var cache = CTX && CTX.cache ? CTX.cache : null;
  if (cache && cache['msg:dre']) return cache['msg:dre'];
  var sc = null, hit = null;   // 10-minute script cache so pages don't re-read the roster tabs on every request
  try { sc = typeof CacheService !== 'undefined' ? CacheService.getScriptCache() : null; hit = sc ? sc.get('msg:dre:v1') : null; } catch (e0) { sc = null; }
  if (hit) { try { var parsed = JSON.parse(hit); if (cache) cache['msg:dre'] = parsed; return parsed; } catch (e1) {} }
  var out = { byId: {}, byEmail: {} }, ss = null;
  try { ss = ss_(); } catch (e) { ss = null; }
  ['Users', 'AgentProfiles', 'Profiles', 'Roster', 'Agents'].forEach(function (name) {
    var sh = ss ? ss.getSheetByName(name) : null;
    if (!sh || sh.getLastRow() < 2) return;
    var vals = sh.getRange(1, 1, sh.getLastRow(), Math.max(1, sh.getLastColumn())).getValues(), head = vals[0], di = -1, ii = -1, ei = -1, c, r;
    for (c = 0; c < head.length; c++) {
      var k = String(head[c] == null ? '' : head[c]).toLowerCase().replace(/[^a-z0-9]+/g, '');
      if (di < 0 && msgDreHeader_(head[c])) di = c;
      if (ii < 0 && (k === 'id' || k === 'userid')) ii = c;
      if (ei < 0 && (k === 'email' || k === 'emailaddress')) ei = c;
    }
    if (di < 0) return;
    for (r = 1; r < vals.length; r++) {
      var dre = msgCleanDre_(vals[r][di]);
      if (!dre) continue;
      var id = ii >= 0 ? String(vals[r][ii] || '').trim() : '', em = ei >= 0 ? String(vals[r][ei] || '').trim().toLowerCase() : '';
      if (id && !out.byId[id]) out.byId[id] = dre;      // the Users tab is read first, so it wins
      if (em && !out.byEmail[em]) out.byEmail[em] = dre;
    }
  });
  if (cache) cache['msg:dre'] = out;
  try { if (sc) sc.put('msg:dre:v1', JSON.stringify(out), 600); } catch (e2) {}
  return out;
}
function msgUserDre_(userId) {
  var u = userId ? get_('Users', userId) : null;
  if (!u) return '';
  var ix = msgDreIndex_();
  return ix.byId[String(u.id)] || ix.byEmail[String(u.email || '').trim().toLowerCase()] || ix.byEmail[String(u.username || '').trim().toLowerCase()] || '';
}
/* DRE # on the user (onboarding / Users > Edit). Stored in the Users tab's 'dre' column, found by its header (the same
   column the Agent Hub roster reads). If the tab has none yet, a 'dre' header is added after the last used column, so the
   Transaction Center's own columns are never touched. Kept as text so the leading zero stays. */
function msgDreClearCache_() {
  if (CTX && CTX.cache) { Object.keys(CTX.cache).forEach(function (k) { if (k === 'msg:dre' || k.indexOf('sig:') === 0) delete CTX.cache[k]; }); }
  try { if (typeof CacheService !== 'undefined') CacheService.getScriptCache().remove('msg:dre:v1'); } catch (e) {}
}
function msgWriteUserDre_(u, dre) {
  var sh = ss_().getSheetByName('Users');
  if (!sh || !u || !u._row) fail_('User not found.');
  var last = Math.max(1, sh.getLastColumn()), head = sh.getRange(1, 1, 1, last).getValues()[0], col = -1, c;
  for (c = 0; c < head.length; c++) if (msgDreHeader_(head[c])) { col = c + 1; break; }
  if (col < 0) {
    col = Math.max(last, (TABLES.Users || []).length) + 1;
    if (sh.getMaxColumns() < col) sh.insertColumnsAfter(sh.getMaxColumns(), col - sh.getMaxColumns());
    sh.getRange(1, col).setValue('dre');
  }
  var cell = sh.getRange(u._row, col);
  cell.setNumberFormat('@');
  cell.setValue(dre);
  msgDreClearCache_();
}
/* Admin: set a user's DRE #. Required (8 digits) for agents and admins; a TC-only user may leave it blank. */
MSG_ACTIONS.setUserDre = function (ctx) {
  if (!msgCompanyAdmin_(ctx) || ctx.role !== 'admin') fail_('Admins only', 'FORBIDDEN');
  var u = get_('Users', String(ctx.body.userId || ''));
  if (!u) fail_('User not found.');
  if (u.owner === '1' && ctx.user.owner !== '1') fail_('Only Enrique can edit this account.', 'FORBIDDEN');
  var raw = String(ctx.body.dre == null ? '' : ctx.body.dre).trim(), dre = msgCleanDre_(raw);
  var licensed = u.role === 'admin' || u.owner === '1' || /agent|admin/.test(String(u.roles || u.role || ''));
  if (raw && dre.length !== 8) fail_('Enter the 8-digit DRE #.');
  if (!dre && licensed) fail_('Enter the DRE #.');
  msgWriteUserDre_(u, dre);
  audit_('user_dre_set', '', '', { target: u.username });
  return { userId: u.id, dre: dre };
};
/* Admin: every user's DRE # (for the Users screen). Anyone else gets only their own. */
MSG_ACTIONS.getUserDres = function (ctx) {
  var out = {}, admin = msgCompanyAdmin_(ctx);
  all_('Users').forEach(function (u) { if (admin || u.id === ctx.user.id) out[u.id] = msgUserDre_(u.id); });
  return { dres: out };
};
/* Default email signature (used until the agent saves their own): name / phone / email / DRE#. A missing value is left out. */
function msgDefaultEmailSig_(userId) {
  var u = get_('Users', userId) || {};
  return { name: msgUserName_(userId), title: '', phone: msgFmtPhone_(u.phone), email: String(u.email || '').trim(), dre: msgUserDre_(userId), website: '' };
}
function msgSigRow_(userId) { return all_('MsgSignatures').filter(function (s) { return s.userId === userId; })[0] || null; }
function msgSignature_(userId) {
  var cache = CTX && CTX.cache ? CTX.cache : null, ck = 'sig:' + userId;
  if (cache && cache[ck]) return cache[ck];
  var row = msgSigRow_(userId);
  var def = msgDefaultEmailSig_(userId), defText = msgDefaultTextSig_(def.name);
  var e = row && row.emailSig && typeof row.emailSig === 'object' ? row.emailSig : def;   // a saved signature is used exactly as saved
  var email = { name: msgUnq_(e.name || ''), title: msgUnq_(e.title || ''), phone: msgUnq_(e.phone || ''), email: msgUnq_(e.email || ''), dre: msgCleanDre_(msgUnq_(e.dre || '')), website: msgUnq_(e.website || '') };
  var out = { email: email, text: row ? msgUnq_(row.textSig) : defText, imageUrl: row ? String(row.imageUrl || '') : '', saved: !!row, defaults: { email: def, text: defText } };
  if (cache) cache[ck] = out;
  return out;
}
function msgSigPub_(userId) { var s = msgSignature_(userId); return { email: s.email, text: s.text, imageUrl: s.imageUrl, saved: s.saved, defaults: s.defaults }; }
function msgAgentPub_(userId) {
  var u = get_('Users', userId) || {}, sig = msgSignature_(userId), name = msgUserName_(userId);
  return { agent_name: name, agent_first_name: String(u.firstName || name.split(' ')[0] || '').trim(), agent_phone: sig.email.phone || msgFmtPhone_(u.phone), agent_email: sig.email.email || String(u.email || '').trim() };
}
function msgFields_(userId, c, x, channel) {
  var f = msgPerson_(c, x), a = msgAgentPub_(userId), k;
  for (k in a) if (a.hasOwnProperty(k)) f[k] = a[k];
  f.signature = channel === 'email' ? '' : msgSignature_(userId).text;   // email signatures are appended, never inline
  return f;
}
function msgSigLines_(sig) {
  var e = sig.email || {};
  return [e.name, e.title, e.phone, e.email, e.dre ? 'DRE# ' + e.dre : '', e.website].map(function (v) { return String(v || '').trim(); }).filter(Boolean).join('\n');
}
/* Email body + signature block (above the unsubscribe footer). A closing like "Best regards," keeps the name on the next line. */
function msgWithSig_(userId, body) {
  var lines = msgSigLines_(msgSignature_(userId));
  var text = String(body == null ? '' : body).replace(/\s+$/, '');
  if (!lines) return text;
  return text + (/[,:]$/.test(text) ? '\n' : '\n\n') + lines;
}
function msgEsc_(v) { return String(v == null ? '' : v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
function msgSigHtml_(sig) {
  var e = sig.email || {}, bits = [];
  if (e.name) bits.push('<b style="color:#111">' + msgEsc_(e.name) + '</b>');
  if (e.title) bits.push(msgEsc_(e.title));
  if (e.phone) bits.push('<a href="tel:' + msgEsc_(String(e.phone).replace(/[^\d+]/g, '')) + '" style="color:#111;text-decoration:none">' + msgEsc_(e.phone) + '</a>');
  if (e.email) bits.push('<a href="mailto:' + msgEsc_(e.email) + '" style="color:#111">' + msgEsc_(e.email) + '</a>');
  if (e.dre) bits.push('DRE# ' + msgEsc_(e.dre));
  if (e.website) { var url = /^https?:\/\//i.test(e.website) ? e.website : 'https://' + e.website; bits.push('<a href="' + msgEsc_(url) + '" style="color:#9A0007">' + msgEsc_(e.website.replace(/^https?:\/\//i, '')) + '</a>'); }
  var img = sig.imageUrl ? '<div style="margin-top:8px"><img src="' + msgEsc_(sig.imageUrl) + '" alt="' + msgEsc_(e.name || '') + '" style="display:block;max-width:300px;height:auto;border:0"></div>' : '';
  return '<div style="border-left:3px solid #D5BE87;padding-left:10px;margin:4px 0">' + bits.join('<br>') + img + '</div>';
}
function msgCampaignImage_(v) {
  var s = String(v == null ? '' : v).trim();
  if (!s) return '';
  if (!/^https:\/\/[^\s]+$/i.test(s) || /["'<>]/.test(s)) fail_('Use an https image address.');
  return s;
}
function msgSafeSigHtml_(html) {
  var s = String(html == null ? '' : html);
  s = s.replace(/<\s*(script|style|iframe|object|embed|link|meta)[\s\S]*?<\s*\/\s*\1\s*>/gi, '');
  s = s.replace(/<\s*(script|style|iframe|object|embed|link|meta)[^>]*>/gi, '');
  s = s.replace(/\son[a-z]+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, '');
  s = s.replace(/javascript:/gi, '');
  return s;
}
function msgStoredSigHtml_(userId) {
  var row = msgSigRow_(userId);
  if (row && typeof row.emailSig === 'string' && /<[a-z]/i.test(row.emailSig)) return msgSafeSigHtml_(row.emailSig);
  return '';
}
function msgSigBlockHtml_(userId) {
  return msgStoredSigHtml_(userId) || msgSigHtml_(msgSignature_(userId));
}
/* Campaign HTML: escaped body, then the step image, then the signature, then the unsubscribe footer. */
function msgHtmlCampaign_(userId, bodyText, imageUrl, imageAlt, unsubUrl) {
  var body = msgEsc_(bodyText).replace(/\n/g, '<br>');
  var img = imageUrl ? '<img src="' + msgEsc_(imageUrl) + '" alt="' + msgEsc_(imageAlt || '') + '" width="560" style="max-width:560px;width:100%;height:auto;border-radius:8px;display:block;margin:16px 0 6px 0">' : '';
  var logo = '<img src="' + MSG_LOGO_URL_ + '" width="160" height="53" alt="' + msgEsc_(MSG_OFFICE_.name) + '" style="display:block;width:160px;max-width:160px;height:auto;border:0;outline:none;text-decoration:none;margin:8px 0 6px 0">';
  var unsub = unsubUrl ? '<a href="' + msgEsc_(unsubUrl) + '" style="font-size:12px;color:#888888;text-decoration:underline">Unsubscribe</a>' : '';
  return '<div style="font-family:Arial,Helvetica,sans-serif;font-size:14px;line-height:1.5;color:#1a1a1a">' + body + img + msgSigBlockHtml_(userId) + '<br>' + msgEsc_(MSG_OFFICE_.name) + '<br>' + logo + unsub + '</div>';
}
/* One mailbox send used by campaign steps and by Send test. testTo skips the CRM client and does not write a client note. */
function msgSendCampaignMail_(user, mail) {
  mail = mail || {};
  var ctx = { user: user, body: {}, cache: {} };
  msgReady_(); msgPhase_('email');
  var conn = msgConn_(user.id, 'email');
  if (!conn || !msgOn_(conn.enabled)) fail_('Connect your mailbox first.');
  if (msgBlockedSender_(conn.sender)) fail_('This personal address cannot be used for a business mailbox. Connect your business email instead.');
  var to = msgSoloEmail_(mail.to);
  if (!to) fail_('Enter one valid email address.');
  var subject = String(mail.subject || '').trim();
  if (!subject) fail_('Add a subject first.');
  if (mail.test && subject.indexOf('[TEST]') !== 0) subject = '[TEST] ' + subject;
  var imageUrl = msgCampaignImage_(mail.imageUrl);
  var imageAlt = String(mail.imageAlt || '').slice(0, 160);
  var body = String(mail.body || '');
  if (!body.trim()) fail_('Write a message first.');
  msgCapCheck_(user.id, conn.config || {});
  var unsub = msgUnsubUrl_(ctx, to);
  var full = msgWithSig_(user.id, body + (imageUrl ? '\n\n' + imageUrl : '')) + msgFooter_(unsub, user.id);
  var html = msgHtmlCampaign_(user.id, body, imageUrl, imageAlt, unsub);
  var res = msgRelaySend_(conn, msgSecret_(conn), { to: to, from: conn.sender, fromName: (conn.config && conn.config.fromName) || '', subject: subject, text: full, html: html });
  return { id: res && res.id || '', to: to, subject: subject, html: html, text: full };
}
function msgHtml_(userId, text) {
  text = String(text == null ? '' : text);
  var sig = msgSignature_(userId), lines = msgSigLines_(sig), i = lines ? text.lastIndexOf(lines) : -1;
  function br(x) { return msgEsc_(x).replace(/\n/g, '<br>').replace(/(https:\/\/[^\s<]+)/g, '<a href="$1" style="color:#555">$1</a>'); }
  var html = i >= 0 ? br(text.slice(0, i)) + msgSigBlockHtml_(userId) + br(text.slice(i + lines.length)) : br(text);
  var brand = '<br>' + msgEsc_(MSG_OFFICE_.name) + '<br>Unsubscribe: <a href="', k = html.lastIndexOf(brand), m = k >= 0 ? /^(https:\/\/[^"<\s]+)" style="color:#555">[^<]*<\/a>$/.exec(html.slice(k + brand.length)) : null;   // footer: logo under the DRE# / signature, then masked Unsubscribe
  if (m) {
    var logo = '<img src="' + MSG_LOGO_URL_ + '" width="160" height="53" alt="' + msgEsc_(MSG_OFFICE_.name) + '" style="display:block;width:160px;max-width:160px;height:auto;border:0;outline:none;text-decoration:none;margin:8px 0 6px 0">';
    var unsub = '<a href="' + m[1] + '" style="font-size:12px;color:#888888;text-decoration:underline">Unsubscribe</a>';
    var before = html.slice(0, k);
    html = before.slice(-6) === '</div>' ? before.slice(0, -6) + logo + unsub + '</div>' : before + logo + unsub;
  }
  return '<div style="font-family:Arial,Helvetica,sans-serif;font-size:14px;line-height:1.5;color:#1a1a1a">' + html + '</div>';
}

/* Signature: email block (name, title, phone, email, DRE #, website + one image) and a short text signature for {{signature}}. */
MSG_ACTIONS.msgSaveSignature = function (ctx) {
  msgReady_();
  var b = ctx.body || {}, u = ctx.user.id, row = msgSigRow_(u), e = b.email || {}, warn = '';
  var email = { name: crmLine_(e.name).slice(0, 80), title: crmLine_(e.title).slice(0, 80), phone: crmLine_(e.phone).slice(0, 40), email: crmLine_(e.email).slice(0, 120), dre: msgCleanDre_(crmLine_(e.dre)), website: crmLine_(e.website).slice(0, 120) };
  if (crmLine_(e.dre) && !email.dre) fail_('Check the DRE #.');
  if (email.email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email.email)) fail_('Check the signature email.');
  if (email.website && !/^(https?:\/\/)?[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,}(\/[^\s]*)?$/i.test(email.website)) fail_('Check the website.');
  var text = crmLine_(b.text);
  if (text.length > 60) fail_('Keep the text signature to 60 characters.');
  var patch = { emailSig: email, textSig: text, updatedAt: nowIso_() };
  if (b.image && b.image.data) {
    var img = msgSigImage_(u, b.image, row);
    patch.imageId = img.id; patch.imageUrl = img.url; warn = img.warning;
  } else if (b.removeImage) {
    if (row && row.imageId) msgTrashFile_(row.imageId);
    patch.imageId = ''; patch.imageUrl = '';
  }
  if (!row) insert_('MsgSignatures', Object.assign({ id: newId_('MG'), userId: u, imageId: '', imageUrl: '' }, patch));
  else update_('MsgSignatures', row, patch);
  if (CTX && CTX.cache) delete CTX.cache['sig:' + u];
  return { signature: msgSigPub_(u), warning: warn };
};
function msgTrashFile_(id) { try { DriveApp.getFileById(String(id)).setTrashed(true); } catch (e) {} }
function msgSigFolder_() {
  var p = props_(), id = p.getProperty('MSG_SIG_FOLDER_ID');
  if (id) { try { return DriveApp.getFolderById(id); } catch (e) {} }
  var parent = null;
  try { parent = typeof systemFolder_ === 'function' ? systemFolder_() : null; } catch (e2) { parent = null; }
  var f = (parent || DriveApp.getRootFolder()).createFolder('CRM Signature Images');
  p.setProperty('MSG_SIG_FOLDER_ID', f.getId());
  return f;
}
function msgSigImage_(userId, img, row) {
  var types = { 'image/png': '.png', 'image/jpeg': '.jpg', 'image/gif': '.gif' }, mime = String(img.mime || '').toLowerCase();
  if (!types[mime]) fail_('Use a PNG, JPG, or GIF image.');
  var bytes;
  try { bytes = Utilities.base64Decode(String(img.data).replace(/^data:[^,]*,/, '')); } catch (e) { fail_('That image could not be read.'); }
  if (!bytes || !bytes.length) fail_('That image could not be read.');
  if (bytes.length > 100 * 1024) fail_('The image is over 100 KB. Use a smaller one.');
  var b0 = bytes[0] & 255, b1 = bytes[1] & 255, b2 = bytes[2] & 255;
  var ok = mime === 'image/png' ? (b0 === 0x89 && b1 === 0x50) : mime === 'image/jpeg' ? (b0 === 0xff && b1 === 0xd8) : (b0 === 0x47 && b1 === 0x49 && b2 === 0x46);
  if (!ok) fail_('That file is not a real ' + types[mime].slice(1).toUpperCase() + ' image.');
  if (typeof DriveApp === 'undefined') fail_('Image upload is not available.');
  var file = msgSigFolder_().createFile(Utilities.newBlob(bytes, mime, 'signature-' + userId + types[mime])), warning = '';
  try { file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW); }
  catch (e3) { warning = 'Google did not allow a public link for the image, so some inboxes may not show it.'; }
  if (row && row.imageId) msgTrashFile_(row.imageId);
  return { id: file.getId(), url: 'https://lh3.googleusercontent.com/d/' + file.getId(), warning: warning };
}

/* Campaign blueprints: one approved campaign per step, each with its own send date. Mailbox/Twilio steps send on their date by
   themselves (msgCron); phone/mail-app steps wait on the campaigns list with a due date. Same consent, opt-out and own-client rules. */
var MSG_DETAIL_TOKENS_ = { property_address: 'Add the property address.', open_house_date: 'Pick the open house date.', open_house_time: 'Add the open house hours.', appointment_time: 'Add the appointment time.' };
function msgDay_(d, lang) {
  var en = { d: ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'], m: ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'] };
  var es = { d: ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'], m: ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'] };
  return lang === 'es' ? es.d[d.getDay()] + ' ' + d.getDate() + ' de ' + es.m[d.getMonth()] : en.d[d.getDay()] + ', ' + en.m[d.getMonth()] + ' ' + d.getDate();
}
function msgStepLabel_(bp, step) {
  var es = bp.lang === 'es', day = Number(step.day) || 0, ch = step.channel === 'email' ? (es ? 'Correo' : 'Email') : (es ? 'Texto' : 'Text'), when;
  if (bp.anchor === 'event' && day < 0) when = es ? (-day === 1 ? '1 día antes' : (-day) + ' días antes') : (-day === 1 ? '1 day before' : (-day) + ' days before');
  else if (bp.anchor === 'event' && day === 0) when = es ? 'Mismo día' : 'Same day';
  else when = (es ? 'Día ' : 'Day ') + day;
  return when + ' · ' + ch;
}
MSG_ACTIONS.msgStartBlueprint = function (ctx) {
  msgReady_(); msgPhase_('bulk');
  var b = ctx.body || {}, u = ctx.user.id;
  var bp = all_('MsgBlueprints').filter(function (p) { return p.deleted !== '1' && (p.id === b.id || (b.key && p.key === b.key)) && (p.scope === 'company' || p.userId === u); })[0];
  if (!bp) fail_('Campaign not found.', 'NOT_FOUND');
  var groupIds = msgList_(b.groupIds || []), includeIds = msgList_(b.includeIds || []);
  if (!groupIds.length && !includeIds.length) fail_('Pick at least one group.');
  var steps = Array.isArray(bp.steps) ? bp.steps : [];
  if (!steps.length) fail_('This campaign has no steps.');
  var tpls = {};
  all_('MsgTemplates').forEach(function (t) { if (t.deleted !== '1' && t.scope === 'company' && t.key) tpls[t.key] = t; });
  var d = b.details || {}, fb = {}, event = null, m;
  ['property_address', 'open_house_time', 'appointment_time'].forEach(function (k) { var v = crmLine_(d[k]).slice(0, 120); if (v) fb[k] = v; });
  if (b.eventDate) {
    m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(b.eventDate));
    if (!m) fail_('Pick the open house date.');
    event = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
    fb.open_house_date = msgDay_(event, bp.lang);
  }
  if (bp.anchor === 'event' && !event) fail_('Pick the open house date.');
  var need = {};
  steps.forEach(function (s) {
    var t = tpls[s.template];
    if (!t) fail_('A step template is missing. Ask an admin to run the company setup.');
    (String(t.subject || '') + ' ' + String(t.body || '')).replace(/\{\{\s*([a-z_]+)\s*\}\}/gi, function (_, k) { k = k.toLowerCase(); if (MSG_DETAIL_TOKENS_[k]) need[k] = 1; return ''; });
  });
  Object.keys(need).forEach(function (k) { if (!fb[k]) fail_(MSG_DETAIL_TOKENS_[k]); });
  var now = Date.now(), t0 = new Date(), base = bp.anchor === 'event' ? event : new Date(t0.getFullYear(), t0.getMonth(), t0.getDate());
  var em = msgConn_(u, 'email'), tw = msgConn_(u, 'twilio'), ph = msgPhases_();
  var mailOk = !!(ph.email && em && msgOn_(em.enabled) && props_().getProperty('MSG_RELAY_URL') && props_().getProperty('MSG_RELAY_KEY'));
  var twOk = !!(ph.twilio && tw && msgOn_(tw.enabled) && tw.config && tw.config.a2p);
  var series = newId_('MQ'), out = [];
  steps.forEach(function (s, i) {
    var day = Number(s.day) || 0, t = tpls[s.template], ch = s.channel === 'email' ? 'email' : 'sms', label = msgStepLabel_(bp, s), skip = '';
    var at = new Date(base.getFullYear(), base.getMonth(), base.getDate() + day, bp.anchor === 'event' && day === 0 ? 17 : 10, 0, 0).getTime();
    if (bp.anchor !== 'event' && day === 0) at = now;
    if (bp.anchor === 'event' && day < 0 && now >= event.getTime()) skip = 'The open house date has passed.';
    if (bp.anchor === 'event' && day >= 0 && at + 86400000 < now) skip = 'This step\'s date has passed.';
    if (at < now) at = now;
    if (skip) { out.push({ step: i + 1, name: label, channel: ch, status: 'skipped', error: skip }); return; }
    var provider = ch === 'email' ? 'email_connector' : (twOk ? 'twilio_byo' : 'native_device');   // email only from the connected mailbox
    var name = (bp.name + ' · ' + label).slice(0, 80);
    var c = insert_('MsgCampaigns', { id: newId_('MC'), userId: u, channel: ch, provider: provider, name: name, subject: t.subject || '', body: t.body || '', fallbacks: fb, filter: { groupIds: groupIds, types: [], statuses: [], tags: [], includeIds: includeIds, excludeIds: [] }, status: 'draft', approvedAt: '', nextAt: '', createdAt: nowIso_(), updatedAt: nowIso_(), sendAt: new Date(at).toISOString(), series: series, step: String(i + 1) });
    var res = { id: c.id, step: i + 1, name: name, channel: ch, provider: provider, sendAt: c.sendAt };
    try {
      var ap = MSG_ACTIONS.msgApprove({ user: ctx.user, role: ctx.role, body: { id: c.id } });
      res.count = ap.campaign.total;
      c = get_('MsgCampaigns', c.id) || c;   // msgReady_ reloads the tables; keep the approved row
      if (provider !== 'native_device') {
        update_('MsgCampaigns', c, { status: 'running' });
        if (at <= Date.now()) { try { msgPump_(ctx, c, 1); } catch (pe) { console.warn(pe); } }
      }
      res.status = c.status;
    } catch (e) { res.status = 'draft'; res.error = e.message; }
    out.push(res);
  });
  msgGen_(u, true);
  return { series: series, steps: out };
};

/* One-time company content. Run seedCompanyMessaging from the editor (or an admin calls msgSeedCompany). Safe to run again:
   a key that exists (even one an admin removed) is never added twice or overwritten. */
function msgSeedCompany_() {
  msgReady_();
  var now = nowIso_(), haveT = {}, haveB = {}, addT = 0, addB = 0;
  all_('MsgTemplates').forEach(function (t) { if (t.scope === 'company' && t.key) haveT[t.key] = 1; });
  all_('MsgBlueprints').forEach(function (p) { if (p.scope === 'company' && p.key) haveB[p.key] = 1; });
  MSG_COMPANY_SEED_.templates.forEach(function (t) {
    if (haveT[t.key]) return;
    insert_('MsgTemplates', { id: newId_('MT'), userId: 'company', channel: t.channel, name: t.name, subject: t.subject || '', body: t.body, deleted: '', createdAt: now, updatedAt: now, scope: 'company', lang: t.lang, key: t.key, category: t.category });
    haveT[t.key] = 1; addT++;
  });
  MSG_COMPANY_SEED_.blueprints.forEach(function (p) {
    if (haveB[p.key]) return;
    insert_('MsgBlueprints', { id: newId_('MB'), scope: 'company', userId: 'company', key: p.key, lang: p.lang, name: p.name, description: p.description, anchor: p.anchor, steps: p.steps, deleted: '', createdAt: now, updatedAt: now });
    haveB[p.key] = 1; addB++;
  });
  return { addedTemplates: addT, addedBlueprints: addB, templates: MSG_COMPANY_SEED_.templates.length, blueprints: MSG_COMPANY_SEED_.blueprints.length };
}
function seedCompanyMessaging() {
  CTX = CTX || { body: {}, user: null, cache: {} };
  var r = msgSeedCompany_();
  Logger.log('Company messaging: added ' + r.addedTemplates + ' templates and ' + r.addedBlueprints + ' campaigns (' + r.templates + ' / ' + r.blueprints + ' in the set).');
  r.lenders = msgSyncCompanyLenders_(true);
  Logger.log('Company lenders: ' + JSON.stringify(r.lenders));
  return r;
}
MSG_ACTIONS.msgSeedCompany = function (ctx) {
  if (!msgCompanyAdmin_(ctx)) fail_('Admins only.', 'FORBIDDEN');
  return msgSeedCompany_();
};


/* Personal addresses that must never be saved as a business mailbox (Enrique's rule). Extra list: script property MSG_BLOCKED_SENDERS. */
function msgBlockedSender_(email) {
  var e = msgMail_(email);
  if (!e) return false;
  if (e === 'enesma7@gmail.com') return true;
  var extra = String(props_().getProperty('MSG_BLOCKED_SENDERS') || '').toLowerCase().split(/[\s,;]+/).filter(Boolean);
  return extra.indexOf(e) >= 0;
}

/* Delete one note or one email/text history entry for good (the sheet row is removed).
   Allowed for the client's owner; admins may delete any. Messages with no client: the sender or an admin. */
MSG_ACTIONS.msgDeleteItem = function (ctx) {
  msgReady_();
  var kind = ctx.body.kind === 'note' ? 'note' : 'message', id = String(ctx.body.id || '');
  var table = kind === 'note' ? 'CRM_Notes' : 'MsgLogs';
  var row = id ? get_(table, id) : null;
  var admin = ctx.user.role === 'admin';
  var client = row && row.clientId ? get_('CRM_Clients', String(row.clientId)) : null;
  var ok = row && (admin || (client ? client.ownerId === ctx.user.id : (kind === 'message' && row.userId === ctx.user.id)));
  if (!ok) fail_(kind === 'note' ? 'Note not found.' : 'Message not found.', 'NOT_FOUND');
  sheet_(table).deleteRow(row._row);
  delete CTX.cache[table];
  audit_(kind === 'note' ? 'crm_note_deleted' : 'msg_log_deleted', '', '', { id: id, clientId: row.clientId || '' });
  return { deleted: id, kind: kind };
};

/* ============================== company default lenders ==============================
   Every agent (and admin) gets the company lenders in their own Lender roster, so the existing roster, search,
   client links and exports work with no Crm.gs change. Row ids are LCO_<key>_<userId>; the app shows them read-only.
   Source of truth: the Agent Hub Partners data (hub/partners.json on the app site; script property MSG_PARTNERS_URL
   overrides the address). If that cannot be read, the built-in copy below (taken from the same Partners cards) is used.
   A sync re-applies the source: edits to a company row are put back, a removed one returns, a lender dropped from the
   source is removed. Runs from seedCompanyMessaging, and at most every 6 hours when someone opens messaging.
   Admins can also add a lender for "All agents" from the app (see msgSaveAllLender_ below): it joins this same source. */
var MSG_COMPANY_LENDERS_ = [
  { key: 'mirabal', name: 'Eileen Mirabal', company: 'Exclusive Mortgage Company', phone: '714-362-6087', email: 'eileen@yourlendingteam.net', nmls: '1587467', notes: 'Company lender (Agent Hub Partners). eileenmiraballoans.com' },
  { key: 'berrios', name: 'Mike Berrios', company: 'Integrity Home Finance', phone: '909-841-3843', email: 'berriosteam@ihfloans.com', nmls: '155795', notes: 'Company lender (Agent Hub Partners). Team: Jorge Merlos 213-718-1696.' }
];
function msgPartnerLenders_() {
  var url = props_().getProperty('MSG_PARTNERS_URL') || 'https://app.enesmarealty.com/hub/partners.json';
  try {
    var r = UrlFetchApp.fetch(url, { muteHttpExceptions: true, followRedirects: true });
    if (r.getResponseCode() === 200) {
      var j = JSON.parse(r.getContentText()), list = (j && j.lenders) || [];
      var ok = list.filter(function (l) { return l && /^[a-z0-9_-]{2,30}$/.test(String(l.key || '')) && String(l.name || '').trim(); });
      if (ok.length) return ok;
    }
  } catch (e) { console.warn('partners: ' + (e && e.message)); }
  return MSG_COMPANY_LENDERS_;
}
function msgCleanCoLender_(l) {
  var phone = String(l.phone || '').trim();
  if (phone && typeof crmNormPhone_ === 'function') phone = crmNormPhone_(phone) || '';
  var email = String(l.email || '').trim().toLowerCase(); if (email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) email = '';
  var nmls = String(l.nmls || '').replace(/\D/g, '').slice(0, 12);
  return { name: String(l.name || '').trim().slice(0, 60), company: String(l.company || '').trim().slice(0, 80), phone: phone, email: email, nmls: nmls, notes: String(l.notes || '').trim().slice(0, 500) };
}
function msgSyncCompanyLenders_(force) {
  if (!ss_().getSheetByName('CRM_Lenders')) return { skipped: 'CRM_Lenders sheet missing' };
  var p = props_(), last = Number(p.getProperty('MSG_CO_LENDERS_AT') || 0);
  if (!force && Date.now() - last < 6 * 3600000) return { skipped: 'recent' };
  p.setProperty('MSG_CO_LENDERS_AT', String(Date.now()));
  var partners = msgPartnerLenders_(), src = msgCoLenderSource_(partners), keys = {}, now = nowIso_(), added = 0, updated = 0, removed = 0;
  src.forEach(function (l) { keys[String(l.key)] = msgCleanCoLender_(l); });
  var users = all_('Users').filter(function (u) { return u.active === '1' && (u.role === 'admin' || (typeof hasRole_ === 'function' ? hasRole_(u, 'agent') : u.role === 'agent')); });
  var rows = all_('CRM_Lenders'), byId = {};
  rows.forEach(function (r) { byId[r.id] = r; });
  var lkey = function (n, c) { return String(n || '').trim().toLowerCase() + '|' + String(c || '').trim().toLowerCase(); };
  users.forEach(function (u) {
    var own = {}; rows.forEach(function (r) { if (r.ownerId === u.id && r.deleted !== '1' && String(r.id).indexOf('LCO_') !== 0) own[lkey(r.name, r.company)] = 1; });
    Object.keys(keys).forEach(function (k) {
      var f = keys[k], id = 'LCO_' + k + '_' + u.id, r = byId[id];
      if (!r) {
        if (own[lkey(f.name, f.company)]) return;   // the agent already keeps this lender in their own roster
        insert_('CRM_Lenders', Object.assign({ id: id, ownerId: u.id, createdAt: now, createdBy: 'company', updatedAt: now, updatedBy: 'company', deleted: '', deletedAt: '', deletedBy: '' }, f));
        added++; return;
      }
      var diff = ['name', 'company', 'phone', 'email', 'nmls', 'notes'].some(function (x) { return String(r[x] || '') !== f[x]; }) || r.deleted === '1' || r.ownerId !== u.id;
      if (diff) { update_('CRM_Lenders', r, Object.assign({ ownerId: u.id, deleted: '', deletedAt: '', deletedBy: '', updatedAt: now, updatedBy: 'company' }, f)); updated++; }
    });
  });
  rows.forEach(function (r) {
    var m = String(r.id).match(/^LCO_([a-z0-9_-]+?)_([^_]+)$/);
    if (m && !keys[m[1]] && r.deleted !== '1') { update_('CRM_Lenders', r, { deleted: '1', deletedAt: now, deletedBy: 'company' }); removed++; }
  });
  if (added || updated || removed) audit_('msg_company_lenders_synced', '', '', { added: added, updated: updated, removed: removed, source: partners === MSG_COMPANY_LENDERS_ ? 'builtin' : 'partners', allAgents: src.length - partners.length });
  return { added: added, updated: updated, removed: removed, lenders: Object.keys(keys).length };
}
/* ============================== "All agents" lenders (admin) ==============================
   An admin picks "All agents" when adding a lender: it becomes a company lender like the Partners ones (a read-only
   LCO_<key>_<userId> copy in every agent's and admin's roster, agents added later included, via msgSyncCompanyLenders_).
   Kept in script properties, one per lender (MSG_CO_LENDER_<key>) plus an index (MSG_CO_LENDERS_ALL), keys "all-xxxxxxxxxx".
   Only an admin can add, edit or remove one. Partners-page company lenders stay read-only here (edited on the Partners page).
   Agents can't edit or remove any company copy. */
var MSG_ALL_LENDER_MAX_ = 25;
/* Same test the CRM uses (an admin, in the admin view). */
function msgLenderAdmin_(ctx) { return typeof crmIsAdmin_ === 'function' ? crmIsAdmin_(ctx) : msgCompanyAdmin_(ctx); }
function msgAllLenderKeys_() {
  try { var k = JSON.parse(props_().getProperty('MSG_CO_LENDERS_ALL') || '[]'); return Array.isArray(k) ? k.filter(function (x) { return /^all-[a-z0-9]{4,20}$/.test(String(x)); }) : []; }
  catch (e) { return []; }
}
function msgAllLenders_() {
  var p = props_(), out = [];
  msgAllLenderKeys_().forEach(function (k) {
    try { var l = JSON.parse(p.getProperty('MSG_CO_LENDER_' + k) || 'null'); if (l && String(l.name || '').trim()) { l.key = k; out.push(l); } } catch (e) { }
  });
  return out;
}
/** Partners lenders + the admin's "All agents" lenders (a key or name|company already in the Partners list wins). */
function msgCoLenderSource_(partners) {
  var seen = {}, nk = function (l) { return String(l.name || '').trim().toLowerCase() + '|' + String(l.company || '').trim().toLowerCase(); };
  var out = (partners || []).slice();
  out.forEach(function (l) { seen[String(l.key)] = 1; seen[nk(l)] = 1; });
  msgAllLenders_().forEach(function (l) { if (!seen[l.key] && !seen[nk(l)]) { seen[l.key] = 1; seen[nk(l)] = 1; out.push(l); } });
  return out;
}
function msgCoKeyOf_(id) { var m = String(id || '').match(/^LCO_([a-z0-9_-]+?)_([^_]+)$/); return m ? m[1] : ''; }
function msgIsAllKey_(k) { return msgAllLenderKeys_().indexOf(k) >= 0; }
function msgAllLenderClean_(src) {
  var r = crmCleanLender_(src || {}, false);
  if (r.errors.length) fail_(r.errors[0]);
  return r.l;
}
function msgAllLenderDupCheck_(f, exceptKey) {
  var k = crmLenderKey_(f.name, f.company);
  var hit = msgCoLenderSource_(msgPartnerLenders_()).filter(function (l) { return l.key !== exceptKey && crmLenderKey_(l.name, l.company) === k; })[0];
  if (hit) fail_(hit.name + (hit.company ? ' (' + hit.company + ')' : '') + ' is already a company lender for all agents.', 'DUPLICATE');
}
function msgAllLenderPut_(key, f, ctx, isNew) {
  var p = props_(), now = nowIso_(), prev = null;
  try { prev = JSON.parse(p.getProperty('MSG_CO_LENDER_' + key) || 'null'); } catch (e) { }
  var rec = { name: f.name, company: f.company, phone: f.phone, email: f.email, nmls: f.nmls, notes: f.notes,
    addedBy: (prev && prev.addedBy) || ctx.user.id, addedAt: (prev && prev.addedAt) || now, updatedBy: ctx.user.id, updatedAt: now };
  p.setProperty('MSG_CO_LENDER_' + key, JSON.stringify(rec));
  if (isNew) { var ks = msgAllLenderKeys_(); ks.push(key); p.setProperty('MSG_CO_LENDERS_ALL', JSON.stringify(ks)); }
}
/** The caller's own copy (admin roster) of a company lender, or the first live copy, as the app's lender shape. */
function msgAllLenderOut_(ctx, key) {
  var rows = all_('CRM_Lenders').filter(function (r) { return r.deleted !== '1' && msgCoKeyOf_(r.id) === key; });
  var mine = rows.filter(function (r) { return r.ownerId === ctx.user.id; })[0] || rows[0];
  return mine ? crmLenderOut_(mine, ctx, usersById_()) : null;
}
function msgSaveAllLender_(ctx) {
  if (!msgLenderAdmin_(ctx)) fail_('Only an admin can add a lender for all agents.', 'FORBIDDEN');
  if (!crmLendersReady_()) fail_('Lenders are not set up yet. Ask the admin to run migrateV143.', 'SETUP');
  var f = msgAllLenderClean_(ctx.body.lender);
  if (msgAllLenderKeys_().length >= MSG_ALL_LENDER_MAX_) fail_('At most ' + MSG_ALL_LENDER_MAX_ + ' lenders for all agents.');
  msgAllLenderDupCheck_(f, '');
  var key = 'all-' + String(Utilities.getUuid()).replace(/[^a-f0-9]/gi, '').slice(0, 10).toLowerCase();
  msgAllLenderPut_(key, f, ctx, true);
  var sync = msgSyncCompanyLenders_(true);
  audit_('crm_lender_all_added', '', '', { key: key, added: sync.added || 0 });
  return { lender: msgAllLenderOut_(ctx, key), allAgents: true, key: key, sync: sync };
}
MSG_ACTIONS.crmSaveLender = function (ctx) {
  if (typeof CRM_ACTIONS === 'undefined' || typeof CRM_ACTIONS.crmSaveLender !== 'function') fail_('Unknown action', 'BAD_REQUEST');
  var b = ctx.body || {};
  if (!b.id && String(b.ownerId || '') === '*') return msgSaveAllLender_(ctx);
  var key = b.id ? msgCoKeyOf_(b.id) : '';
  if (key) {
    if (!msgLenderAdmin_(ctx)) fail_('Only an admin can change a company lender.', 'FORBIDDEN');
    if (!msgIsAllKey_(key)) fail_('This company lender comes from the Agent Hub Partners page. Change it there.', 'FORBIDDEN');
    var f = msgAllLenderClean_(b.lender);
    msgAllLenderDupCheck_(f, key);
    msgAllLenderPut_(key, f, ctx, false);
    var sync = msgSyncCompanyLenders_(true);
    audit_('crm_lender_all_updated', '', '', { key: key, updated: sync.updated || 0 });
    return { lender: msgAllLenderOut_(ctx, key), allAgents: true, key: key, sync: sync };
  }
  return CRM_ACTIONS.crmSaveLender(ctx);
};
MSG_ACTIONS.crmDeleteLender = function (ctx) {
  if (typeof CRM_ACTIONS === 'undefined' || typeof CRM_ACTIONS.crmDeleteLender !== 'function') fail_('Unknown action', 'BAD_REQUEST');
  var key = msgCoKeyOf_((ctx.body || {}).id);
  if (!key) return CRM_ACTIONS.crmDeleteLender(ctx);
  if (!msgLenderAdmin_(ctx)) fail_('Only an admin can remove a company lender.', 'FORBIDDEN');
  if (!msgIsAllKey_(key)) fail_('This company lender comes from the Agent Hub Partners page. Remove it there.', 'FORBIDDEN');
  var p = props_();
  p.setProperty('MSG_CO_LENDERS_ALL', JSON.stringify(msgAllLenderKeys_().filter(function (k) { return k !== key; })));
  if (typeof p.deleteProperty === 'function') p.deleteProperty('MSG_CO_LENDER_' + key); else p.setProperty('MSG_CO_LENDER_' + key, '');
  var sync = msgSyncCompanyLenders_(true);   // soft-deletes every LCO_<key>_* copy
  var ids = {}; all_('CRM_Lenders').forEach(function (r) { if (msgCoKeyOf_(r.id) === key) ids[r.id] = r.ownerId; });
  var now = nowIso_(), cleared = 0;
  all_('CRM_Clients').forEach(function (c) {
    if (c.lenderId && ids[c.lenderId] !== undefined && c.ownerId === ids[c.lenderId]) { update_('CRM_Clients', c, { lenderId: '', updatedAt: now, updatedBy: ctx.user.id }); cleared++; }
  });
  audit_('crm_lender_all_removed', '', '', { key: key, removed: sync.removed || 0, clientsCleared: cleared });
  return { cleared: cleared, allAgents: true };
};
/* ============================== lender assignment email ==============================
   When a client is saved with a NEW lender (first assignment or a switch; an unchanged re-save sends nothing), the person
   who saved it emails that lender once from their own connected mailbox: "A lead has been assigned to you by <agent>",
   with the client's name, phone, email, type and latest note, and their signature. One email: To = the lender,
   Cc = the agent's own email (relay 1.1.0 CC). Logged in the client's
   history and notes. The save itself never fails because of this email: result.lenderEmail says what happened. */
MSG_ACTIONS.crmSaveClient = function (ctx) {
  if (typeof CRM_ACTIONS === 'undefined' || typeof CRM_ACTIONS.crmSaveClient !== 'function') fail_('Unknown action', 'BAD_REQUEST');
  var b = ctx.body || {}, prev = b.id ? get_('CRM_Clients', String(b.id)) : null;
  var before = prev ? String(prev.lenderId || '') : '';   // copy now: update_ changes the cached row in place
  var res = CRM_ACTIONS.crmSaveClient(ctx);
  var c = res && res.id ? get_('CRM_Clients', String(res.id)) : null, after = c ? String(c.lenderId || '') : '';
  if (c && after && after !== before) {
    try { res.lenderEmail = msgLenderAssignEmail_(ctx, c, after); }
    catch (e) { console.error('lender email: ' + (e && e.message)); res.lenderEmail = { sent: false, reason: 'error', message: 'Lender not emailed — ' + String((e && e.message) || 'the email failed.').slice(0, 120) }; }
  }
  return res;
};
function msgLenderFirst_(name) { return String(name || '').trim().split(/\s+/)[0] || ''; }
function msgLenderNote_(clientId) {
  var notes = all_('CRM_Notes').filter(function (n) {
    return n.clientId === clientId && n.deleted !== '1' && !/^(Email sent|Text sent|Phone Text|Text received|Lender emailed)/.test(String(n.text || ''));
  });
  notes.sort(function (a, b) { return String(b.createdAt || '').localeCompare(String(a.createdAt || '')); });
  return notes.length ? String(notes[0].text || '').replace(/\s+/g, ' ').trim().slice(0, 500) : '';
}
function msgLenderAssignBody_(lenderName, agentName, c, note) {
  var type = String(c.type || '').trim(); type = type ? type.charAt(0).toUpperCase() + type.slice(1) : '';
  var who = (String(c.firstName || '') + ' ' + String(c.lastName || '')).trim();
  var first = msgLenderFirst_(lenderName);
  var rows = [['Client', who], ['Phone', c.phone ? msgFmtPhone_(c.phone) : ''], ['Email', String(c.email || '').trim()], ['Type', type], ['Notes', note]]
    .filter(function (r) { return String(r[1] || '').trim(); }).map(function (r) { return r[0] + ': ' + r[1]; });
  return (first ? 'Hi ' + first + ',' : 'Hi,') + '\n\nA lead has been assigned to you by ' + agentName + '.' + (rows.length ? '\n\n' + rows.join('\n') : '');
}
function msgLenderAssignEmail_(ctx, c, lenderId) {
  var l = get_('CRM_Lenders', lenderId), u = ctx.user, agent = msgUserName_(u.id) || String(u.email || '');
  if (!l || l.deleted === '1') return { sent: false, reason: 'no_lender', message: 'Lender not emailed — lender not found.' };
  var to = msgMail_(l.email);
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(to)) return { sent: false, reason: 'no_lender_email', message: 'Lender not emailed — no email on file.' };
  if (msgBlockedSender_(to)) return { sent: false, reason: 'blocked', message: 'Lender not emailed — that address is blocked.' };
  if (props_().getProperty('MSG_PHASE_EMAIL') === '0') return { sent: false, reason: 'email_off', message: 'Lender not emailed — email is turned off.' };
  var conn = msgConn_(u.id, 'email');
  if (!conn || !msgOn_(conn.enabled) || !conn.sender || msgBlockedSender_(conn.sender)) return { sent: false, reason: 'no_mailbox', message: 'Lender not emailed — connect your mailbox.' };
  var cfg = conn.config || {};
  msgCapCheck_(u.id, cfg);
  var subject = ('New lead assigned by ' + agent).slice(0, 150);
  var body = msgLenderAssignBody_(l.name, agent, c, msgLenderNote_(c.id));
  var unsub = '';
  try { unsub = msgUnsubUrl_(ctx, to); } catch (e1) { unsub = ''; }
  if (!unsub) unsub = 'https://app.enesmarealty.com/transactions/#/unsub/';
  var full = msgWithSig_(u.id, body) + msgFooter_(unsub, u.id), secret = msgSecret_(conn);
  var cc = msgMail_(u.email);   // the agent, CC'd on the same email
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(cc) || msgBlockedSender_(cc)) cc = msgMail_(conn.sender);
  if (!cc || cc === to || msgBlockedSender_(cc)) cc = '';
  var res = msgRelaySend_(conn, secret, { to: to, cc: cc, from: conn.sender, fromName: cfg.fromName || '', subject: subject, text: full, html: msgHtml_(u.id, full) });
  var row = msgLogRow_({ userId: u.id, clientId: c.id, campaignId: '', channel: 'email', method: 'email_connector', address: to, subject: subject, body: body, status: 'sent', extId: (res && res.id) || '', sentAt: nowIso_() });
  msgActivity_(ctx, c, 'email', 'sent', subject, body);
  var ccd = !!(cc && res && res.cc && res.cc.indexOf(cc) >= 0);
  audit_('msg_lender_emailed', '', '', { clientId: c.id, lenderId: l.id, cc: ccd ? cc : '' });
  return { sent: true, to: to, cc: ccd ? cc : '', copied: ccd, logId: row.id, message: 'Lender emailed.' };
}

/** Editor check after the "Default signature + DRE" update: re-syncs the company lenders (fills Mike Berrios's NMLS on every
    agent's copy) and logs each active user's default signature lines (name / phone / email / DRE#). Changes no signature. */
function checkDefaultSignatures() {
  CTX = CTX || { body: {}, user: null, cache: {} };
  var lenders = msgSyncCompanyLenders_(true);
  Logger.log('Company lenders: ' + JSON.stringify(lenders));
  all_('Users').filter(function (u) { return u.active === '1'; }).forEach(function (u) {
    var s = msgSignature_(u.id);
    Logger.log((u.name || u.email) + (s.saved ? ' (own saved signature, unchanged)' : '') + ' | default: ' + msgSigLines_({ email: s.defaults.email }).replace(/\n/g, ' / ') + ' | text: ' + s.defaults.text);
  });
  return { lenders: lenders };
}

/** Editor check, no email: asks the mail relay Worker for its version. Needs 1.1.0+ (CC support) before this file goes live. */
function checkRelayCc() {
  var url = String(props_().getProperty('MSG_RELAY_URL') || '').replace(/\/+$/, '');
  if (!url) throw new Error('MSG_RELAY_URL is not set.');
  var res = UrlFetchApp.fetch(url + '/version', { muteHttpExceptions: true }), j = {};
  try { j = JSON.parse(res.getContentText() || '{}'); } catch (e) {}
  var ok = res.getResponseCode() === 200 && (j.features || []).indexOf('cc') >= 0;
  Logger.log('Relay ' + (j.version || '(old, no /version)') + (ok ? ' — CC supported.' : ' — NO CC support: deploy relay 1.1.0 first.'));
  return { ok: ok, version: j.version || '' };
}

/** Editor self-test for the lender CC: sends ONE test email from Enrique's own connected mailbox to Enrique only
    (To: enrique@enesmabroker.com, Cc: enrique+cc@enesmabroker.com, the same inbox via plus addressing). No client, no
    lender, no history entry. Optional args must also be Enrique's enesmabroker.com address (enrique@ or enrique+tag@). */
function testLenderCcSelf(to, cc) {
  CTX = CTX || { body: {}, user: null, cache: {} };
  var mine = /^enrique(\+[a-z0-9._-]+)?@enesmabroker\.com$/;
  to = msgMail_(to || 'enrique@enesmabroker.com'); cc = msgMail_(cc || 'enrique+cc@enesmabroker.com');
  if (!mine.test(to) || !mine.test(cc) || msgBlockedSender_(to) || msgBlockedSender_(cc)) throw new Error('Self-test only sends to Enrique\'s enesmabroker.com address.');
  if (!checkRelayCc().ok) throw new Error('Relay has no CC support yet. Nothing sent.');
  var u = all_('Users').filter(function (x) { return msgMail_(x.email) === 'enrique@enesmabroker.com' && x.active === '1'; })[0];
  if (!u) throw new Error('Enrique\'s user row not found.');
  var conn = msgConn_(u.id, 'email');
  if (!conn || !msgOn_(conn.enabled) || !conn.sender || msgBlockedSender_(conn.sender)) throw new Error('Enrique has no usable connected mailbox. Nothing sent.');
  var cfg = conn.config || {}, text = 'ENESMA lender-email CC self-test.\n\nTo: ' + to + '\nCc: ' + cc + '\n\nIf this arrived once with both addresses in the header, CC works. No lender was emailed.';
  var res = msgRelaySend_(conn, msgSecret_(conn), { to: to, cc: cc, from: conn.sender, fromName: cfg.fromName || '', subject: 'ENESMA CC self-test', text: text });
  Logger.log('Sent from ' + conn.sender + ' to ' + to + ', cc accepted: ' + JSON.stringify(res.cc) + ', id ' + res.id);
  return res;
}
/** Editor entry point (also run by seedCompanyMessaging). */
function syncCompanyLenders() { CTX = CTX || { body: {}, user: null, cache: {} }; return msgSyncCompanyLenders_(true); }
MSG_ACTIONS.msgSyncCompanyLenders = function (ctx) {
  if (!msgCompanyAdmin_(ctx)) fail_('Only an admin can do that.', 'FORBIDDEN');
  return msgSyncCompanyLenders_(true);
};

/* Company content (EN + ES). Generated from company-templates/src/content.js; audited in AUDIT.md. */
var MSG_COMPANY_SEED_ = {
"templates":[
{
"key":"lead_intro_sms_en",
"lang":"en",
"category":"Leads",
"channel":"sms",
"name":"New lead intro",
"subject":"",
"body":"Hi {{first_name}}, this is {{agent_name}}, a local real estate agent. Thanks for reaching out! When is a good time for a quick call about your plans? Reply STOP to opt out."
},
{
"key":"lead_intro_sms_es",
"lang":"es",
"category":"Prospectos",
"channel":"sms",
"name":"Presentación a prospecto",
"subject":"",
"body":"Hola {{first_name}}, soy {{agent_name}}, agente de bienes raíces de la zona. ¡Gracias por comunicarse! ¿Cuándo le queda bien una llamada breve para hablar de sus planes? Responda STOP para no recibir mensajes."
},
{
"key":"lead_intro_email_en",
"lang":"en",
"category":"Leads",
"channel":"email",
"name":"New lead intro",
"subject":"Nice to meet you, {{first_name}}",
"body":"Hi {{first_name}},\n\nThank you for reaching out. I'm {{agent_name}}, and I would be glad to help with your real estate plans, whether you are buying, selling, or just starting to look.\n\nTo point you in the right direction, it helps to know a few things:\n- What area are you interested in?\n- What timeline do you have in mind?\n- What matters most to you in your next move?\n\nYou can reply to this email, or call or text me at {{agent_phone}}. I look forward to hearing from you.\n\nBest regards,"
},
{
"key":"lead_intro_email_es",
"lang":"es",
"category":"Prospectos",
"channel":"email",
"name":"Presentación a prospecto",
"subject":"Mucho gusto, {{first_name}}",
"body":"Hola {{first_name}}:\n\nGracias por comunicarse conmigo. Soy {{agent_name}} y con gusto le ayudo con sus planes de bienes raíces, ya sea que quiera comprar, vender o apenas esté empezando a buscar.\n\nPara orientarle mejor, me ayudaría saber:\n- ¿Qué zona le interesa?\n- ¿Para cuándo piensa hacer el cambio?\n- ¿Qué es lo más importante para usted en su próxima casa?\n\nPuede responder a este correo, o llamarme o mandarme un texto al {{agent_phone}}. Quedo a sus órdenes.\n\nSaludos cordiales,"
},
{
"key":"follow_up_sms_en",
"lang":"en",
"category":"Leads",
"channel":"sms",
"name":"Follow-up, no answer",
"subject":"",
"body":"Hi {{first_name}}, I tried reaching you earlier and wanted to follow up. Is there a better time to talk? I'm happy to help whenever you're ready. {{signature}}"
},
{
"key":"follow_up_sms_es",
"lang":"es",
"category":"Prospectos",
"channel":"sms",
"name":"Seguimiento, sin respuesta",
"subject":"",
"body":"Hola {{first_name}}, intenté comunicarme con usted y quería darle seguimiento. ¿Hay un mejor horario para hablar? Con gusto le ayudo cuando usted guste. {{signature}}"
},
{
"key":"follow_up_email_en",
"lang":"en",
"category":"Leads",
"channel":"email",
"name":"Follow-up, no answer",
"subject":"Following up",
"body":"Hi {{first_name}},\n\nI tried to reach you and wanted to follow up. I know schedules get busy, so there is no rush.\n\nWhen you have a moment, just reply with a good time to talk, or call or text me at {{agent_phone}}. I'm happy to answer any questions about buying or selling.\n\nBest regards,"
},
{
"key":"follow_up_email_es",
"lang":"es",
"category":"Prospectos",
"channel":"email",
"name":"Seguimiento, sin respuesta",
"subject":"Dándole seguimiento",
"body":"Hola {{first_name}}:\n\nIntenté comunicarme con usted y quería darle seguimiento. Sé que a veces el tiempo no alcanza, así que no hay prisa.\n\nCuando tenga un momento, respóndame con un buen horario para hablar, o llámeme o mándeme un texto al {{agent_phone}}. Con gusto le contesto cualquier pregunta sobre comprar o vender.\n\nSaludos cordiales,"
},
{
"key":"appt_confirm_sms_en",
"lang":"en",
"category":"Appointments",
"channel":"sms",
"name":"Appointment confirmation",
"subject":"",
"body":"Hi {{first_name}}, this confirms our appointment on {{appointment_time}}. Reply YES to confirm, or let me know if another time works better. {{signature}}"
},
{
"key":"appt_confirm_sms_es",
"lang":"es",
"category":"Citas",
"channel":"sms",
"name":"Confirmación de cita",
"subject":"",
"body":"Hola {{first_name}}, le confirmo nuestra cita el {{appointment_time}}. Responda SÍ para confirmar o avíseme si le conviene otro horario. {{signature}}"
},
{
"key":"appt_confirm_email_en",
"lang":"en",
"category":"Appointments",
"channel":"email",
"name":"Appointment confirmation",
"subject":"Appointment confirmed: {{appointment_time}}",
"body":"Hi {{first_name}},\n\nThank you for making time to meet. This confirms our appointment on {{appointment_time}}.\n\nIf anything changes, just reply to this email, or call or text me at {{agent_phone}}, and we will find a time that works.\n\nSee you soon,"
},
{
"key":"appt_confirm_email_es",
"lang":"es",
"category":"Citas",
"channel":"email",
"name":"Confirmación de cita",
"subject":"Cita confirmada: {{appointment_time}}",
"body":"Hola {{first_name}}:\n\nGracias por apartar un tiempo para reunirnos. Le confirmo nuestra cita el {{appointment_time}}.\n\nSi surge algún cambio, responda a este correo, o llámeme o mándeme un texto al {{agent_phone}}, y buscamos otro horario.\n\nNos vemos pronto,"
},
{
"key":"appt_reminder_sms_en",
"lang":"en",
"category":"Appointments",
"channel":"sms",
"name":"Appointment reminder",
"subject":"",
"body":"Hi {{first_name}}, a friendly reminder of our appointment on {{appointment_time}}. See you then! If something comes up, just let me know. {{signature}}"
},
{
"key":"appt_reminder_sms_es",
"lang":"es",
"category":"Citas",
"channel":"sms",
"name":"Recordatorio de cita",
"subject":"",
"body":"Hola {{first_name}}, le recuerdo nuestra cita el {{appointment_time}}. ¡Nos vemos! Si se le presenta algo, avíseme por favor. {{signature}}"
},
{
"key":"showing_follow_up_sms_en",
"lang":"en",
"category":"Buyers",
"channel":"sms",
"name":"Showing follow-up",
"subject":"",
"body":"Hi {{first_name}}, thank you for touring homes with me today. What did you think? I'm happy to answer questions or set up more showings. {{signature}}"
},
{
"key":"showing_follow_up_sms_es",
"lang":"es",
"category":"Compradores",
"channel":"sms",
"name":"Seguimiento de visitas",
"subject":"",
"body":"Hola {{first_name}}, gracias por ver casas conmigo hoy. ¿Qué le parecieron? Con gusto le contesto sus preguntas o le programo más visitas. {{signature}}"
},
{
"key":"showing_follow_up_email_en",
"lang":"en",
"category":"Buyers",
"channel":"email",
"name":"Showing follow-up",
"subject":"Thank you for touring with me",
"body":"Hi {{first_name}},\n\nThank you for spending time touring homes with me. I would love to hear your thoughts:\n- Which home stood out to you, and why?\n- Was there anything you did not like?\n- Should we adjust the price range, area, or must-haves?\n\nYour feedback helps me find better matches. When you are ready, I can set up more showings or walk you through the next steps on any home you liked.\n\nBest regards,"
},
{
"key":"showing_follow_up_email_es",
"lang":"es",
"category":"Compradores",
"channel":"email",
"name":"Seguimiento de visitas",
"subject":"Gracias por acompañarme a ver casas",
"body":"Hola {{first_name}}:\n\nGracias por su tiempo para ver casas conmigo. Me encantaría saber su opinión:\n- ¿Qué casa le gustó más y por qué?\n- ¿Hubo algo que no le gustó?\n- ¿Ajustamos el rango de precio, la zona o lo que considera indispensable?\n\nSus comentarios me ayudan a encontrar mejores opciones. Cuando guste, le programo más visitas o le explico los siguientes pasos para cualquier casa que le haya interesado.\n\nSaludos cordiales,"
},
{
"key":"offer_submitted_sms_en",
"lang":"en",
"category":"Transactions",
"channel":"sms",
"name":"Offer submitted",
"subject":"",
"body":"Hi {{first_name}}, your offer on {{property_address}} has been submitted. I'll update you as soon as I hear back from the seller's side. {{signature}}"
},
{
"key":"offer_submitted_sms_es",
"lang":"es",
"category":"Transacciones",
"channel":"sms",
"name":"Oferta enviada",
"subject":"",
"body":"Hola {{first_name}}, su oferta para {{property_address}} ya fue enviada. Le aviso en cuanto tenga respuesta de la parte vendedora. {{signature}}"
},
{
"key":"offer_submitted_email_en",
"lang":"en",
"category":"Transactions",
"channel":"email",
"name":"Offer submitted",
"subject":"Your offer on {{property_address}} is in",
"body":"Hi {{first_name}},\n\nYour offer on {{property_address}} has been submitted to the listing agent.\n\nWhat happens next:\n- The seller may accept, counter, or decline. Response times vary, often one to three days.\n- Please keep your phone handy in case we need to respond quickly.\n- Keep your finances steady for now: avoid new credit, large purchases, or job changes, and check with your lender before moving money.\n\nI will update you as soon as I hear back. Call or text me anytime at {{agent_phone}}.\n\nBest regards,"
},
{
"key":"offer_submitted_email_es",
"lang":"es",
"category":"Transacciones",
"channel":"email",
"name":"Oferta enviada",
"subject":"Su oferta para {{property_address}} fue enviada",
"body":"Hola {{first_name}}:\n\nSu oferta para {{property_address}} ya se envió al agente del vendedor.\n\nLo que sigue:\n- El vendedor puede aceptarla, hacer una contraoferta o rechazarla. Los tiempos de respuesta varían; muchas veces es de uno a tres días.\n- Tenga su teléfono a la mano por si necesitamos responder rápido.\n- Por ahora mantenga sus finanzas estables: evite abrir crédito nuevo, hacer compras grandes o cambiar de trabajo, y consulte con su prestamista antes de mover dinero.\n\nLe aviso en cuanto tenga respuesta. Puede llamarme o mandarme un texto cuando guste al {{agent_phone}}.\n\nSaludos cordiales,"
},
{
"key":"under_contract_sms_en",
"lang":"en",
"category":"Transactions",
"channel":"sms",
"name":"Under contract",
"subject":"",
"body":"Congratulations, {{first_name}}! {{property_address}} is officially under contract. I'll send you the key dates and next steps shortly. {{signature}}"
},
{
"key":"under_contract_sms_es",
"lang":"es",
"category":"Transacciones",
"channel":"sms",
"name":"En escrow",
"subject":"",
"body":"¡Felicidades, {{first_name}}! {{property_address}} ya está oficialmente en escrow. En breve le envío las fechas importantes y los siguientes pasos. {{signature}}"
},
{
"key":"under_contract_email_en",
"lang":"en",
"category":"Transactions",
"channel":"email",
"name":"Under contract",
"subject":"Congratulations! {{property_address}} is under contract",
"body":"Hi {{first_name}},\n\nCongratulations! {{property_address}} is officially under contract.\n\nHere is what to expect over the next few weeks:\n- Escrow will open, and the escrow company will contact you. Before sending any money, always confirm wiring instructions by calling escrow at a number you already trust. Never use a number from an email.\n- Inspections, the appraisal, and loan approval (if there is financing) will move forward on the timeline in the contract.\n- I will track every deadline and let you know if anything needs your attention.\n\nIf you have questions along the way, call or text me at {{agent_phone}}.\n\nBest regards,"
},
{
"key":"under_contract_email_es",
"lang":"es",
"category":"Transacciones",
"channel":"email",
"name":"En escrow",
"subject":"¡Felicidades! {{property_address}} ya está en escrow",
"body":"Hola {{first_name}}:\n\n¡Felicidades! {{property_address}} ya está oficialmente en escrow (bajo contrato).\n\nEsto es lo que sigue en las próximas semanas:\n- Se abrirá el escrow y la compañía de escrow se comunicará con usted. Antes de enviar dinero, confirme siempre las instrucciones de transferencia llamando a escrow a un número de confianza. Nunca use un número que venga en un correo.\n- Las inspecciones, el avalúo y la aprobación del préstamo (si hay financiamiento) avanzarán según los plazos del contrato.\n- Yo estaré al pendiente de cada fecha límite y le avisaré si algo necesita su atención.\n\nSi tiene preguntas en el camino, llámeme o mándeme un texto al {{agent_phone}}.\n\nSaludos cordiales,"
},
{
"key":"closing_review_sms_en",
"lang":"en",
"category":"Transactions",
"channel":"sms",
"name":"Closing congrats + review",
"subject":"",
"body":"Congratulations on closing, {{first_name}}! It was a pleasure working with you. If you were happy with my service, a quick review would mean a lot. {{signature}}"
},
{
"key":"closing_review_sms_es",
"lang":"es",
"category":"Transacciones",
"channel":"sms",
"name":"Felicidades por cerrar + reseña",
"subject":"",
"body":"¡Felicidades por cerrar, {{first_name}}! Fue un gusto trabajar con usted. Si le gustó mi servicio, una breve reseña me ayudaría mucho. {{signature}}"
},
{
"key":"closing_review_email_en",
"lang":"en",
"category":"Transactions",
"channel":"email",
"name":"Closing congrats + review",
"subject":"Congratulations on closing!",
"body":"Hi {{first_name}},\n\nCongratulations on closing on {{property_address}}! Thank you for trusting me with such an important step. It was a pleasure working with you.\n\nA few helpful reminders:\n- Keep your closing documents in a safe place. You will want them at tax time.\n- You may get mail offering a copy of your deed for a fee. Your deed is recorded with the county, and you can request a copy directly from the county recorder.\n- Count on me for anything you need, from a trusted contractor list to market questions.\n\nIf you were happy with my service, would you take a minute to leave a review? It helps other clients find me. Just reply to this email and I will send you the link.\n\nWith gratitude,"
},
{
"key":"closing_review_email_es",
"lang":"es",
"category":"Transacciones",
"channel":"email",
"name":"Felicidades por cerrar + reseña",
"subject":"¡Felicidades por cerrar!",
"body":"Hola {{first_name}}:\n\n¡Felicidades por cerrar la compraventa de {{property_address}}! Gracias por confiar en mí en un paso tan importante. Fue un gusto trabajar con usted.\n\nAlgunos recordatorios útiles:\n- Guarde sus documentos de cierre en un lugar seguro. Los va a necesitar para sus impuestos.\n- Es posible que le llegue correo ofreciéndole una copia de su escritura (deed) a cambio de un pago. Su escritura queda registrada en el condado y puede pedir una copia directamente a la oficina del registrador del condado.\n- Cuente conmigo para lo que necesite, desde una lista de contratistas de confianza hasta preguntas sobre el mercado.\n\nSi le gustó mi servicio, ¿me haría el favor de dejar una reseña? Ayuda a que otros clientes me encuentren. Solo responda a este correo y le envío el enlace.\n\nCon mucho agradecimiento,"
},
{
"key":"home_anniversary_sms_en",
"lang":"en",
"category":"Past clients",
"channel":"sms",
"name":"Home anniversary",
"subject":"",
"body":"Happy home anniversary, {{first_name}}! I hope you're enjoying your home. If you ever want to know what it's worth today, I'm happy to prepare a free market analysis. {{signature}}"
},
{
"key":"home_anniversary_sms_es",
"lang":"es",
"category":"Clientes anteriores",
"channel":"sms",
"name":"Aniversario de su casa",
"subject":"",
"body":"¡Feliz aniversario en su casa, {{first_name}}! Espero que la esté disfrutando. Si quiere saber cuánto vale hoy, con gusto le preparo un análisis de mercado sin costo. {{signature}}"
},
{
"key":"home_anniversary_email_en",
"lang":"en",
"category":"Past clients",
"channel":"email",
"name":"Home anniversary",
"subject":"Happy home anniversary, {{first_name}}!",
"body":"Hi {{first_name}},\n\nHappy home anniversary! I hope your home has brought you many good memories this past year.\n\nHome values change over time. If you are curious what yours might be worth today, or want ideas on which improvements tend to add value, I am happy to prepare a free market analysis. No pressure and no obligation.\n\nWishing you another great year at home,"
},
{
"key":"home_anniversary_email_es",
"lang":"es",
"category":"Clientes anteriores",
"channel":"email",
"name":"Aniversario de su casa",
"subject":"¡Feliz aniversario en su casa, {{first_name}}!",
"body":"Hola {{first_name}}:\n\n¡Feliz aniversario en su casa! Espero que este año le haya dejado muchos buenos recuerdos.\n\nEl valor de las casas cambia con el tiempo. Si tiene curiosidad por saber cuánto podría valer la suya hoy, o quiere ideas sobre qué mejoras suelen agregar valor, con gusto le preparo un análisis de mercado sin costo y sin ningún compromiso.\n\nLe deseo otro gran año en su hogar,"
},
{
"key":"market_update_sms_en",
"lang":"en",
"category":"Nurture",
"channel":"sms",
"name":"Market update check-in",
"subject":"",
"body":"Hi {{first_name}}, the local market keeps changing. If you'd like a quick update on prices in your area, reply with your area or address and I'll send it over. {{signature}}"
},
{
"key":"market_update_sms_es",
"lang":"es",
"category":"Seguimiento",
"channel":"sms",
"name":"Actualización del mercado",
"subject":"",
"body":"Hola {{first_name}}, el mercado local sigue cambiando. Si quiere una actualización rápida de los precios en su zona, respóndame con su zona o dirección y se la envío. {{signature}}"
},
{
"key":"market_update_email_en",
"lang":"en",
"category":"Nurture",
"channel":"email",
"name":"Market update check-in",
"subject":"Your local market update",
"body":"Hi {{first_name}},\n\nI wanted to share a quick check-in on the local real estate market. Prices, inventory, and interest rates keep shifting, and what is true in one area can be different a few miles away.\n\nIf you would like a short, personalized update for your area or a specific home, just reply with the address or area and I will put it together for you.\n\nBest regards,"
},
{
"key":"market_update_email_es",
"lang":"es",
"category":"Seguimiento",
"channel":"email",
"name":"Actualización del mercado",
"subject":"Actualización del mercado en su zona",
"body":"Hola {{first_name}}:\n\nLe comparto un breve resumen del mercado de bienes raíces local. Los precios, el inventario y las tasas de interés siguen cambiando, y lo que pasa en una zona puede ser distinto a unas millas de distancia.\n\nSi quiere una actualización breve y personalizada para su zona o para una casa en particular, respóndame con la dirección o la zona y con gusto se la preparo.\n\nSaludos cordiales,"
},
{
"key":"referral_request_sms_en",
"lang":"en",
"category":"Past clients",
"channel":"sms",
"name":"Referral request",
"subject":"",
"body":"Hi {{first_name}}, I hope you're doing well! If you know anyone thinking of buying or selling, I'd be grateful if you shared my name. I'll take great care of them. {{signature}}"
},
{
"key":"referral_request_sms_es",
"lang":"es",
"category":"Clientes anteriores",
"channel":"sms",
"name":"Solicitud de recomendación",
"subject":"",
"body":"Hola {{first_name}}, ¡espero que esté muy bien! Si conoce a alguien que esté pensando en comprar o vender, le agradecería mucho que le diera mi nombre. Lo atenderé con mucho gusto. {{signature}}"
},
{
"key":"referral_request_email_en",
"lang":"en",
"category":"Past clients",
"channel":"email",
"name":"Referral request",
"subject":"A quick favor",
"body":"Hi {{first_name}},\n\nI hope all is well! Much of my business comes from referrals from people like you, and I am grateful for every one.\n\nIf you know anyone thinking about buying or selling, I would be honored if you shared my name. I will take great care of them.\n\nThank you for your trust and support.\n\nBest regards,"
},
{
"key":"referral_request_email_es",
"lang":"es",
"category":"Clientes anteriores",
"channel":"email",
"name":"Solicitud de recomendación",
"subject":"Un pequeño favor",
"body":"Hola {{first_name}}:\n\n¡Espero que todo esté muy bien! Gran parte de mi trabajo viene de recomendaciones de personas como usted, y agradezco cada una de ellas.\n\nSi conoce a alguien que esté pensando en comprar o vender, sería un honor que le compartiera mi nombre. Le daré la mejor atención.\n\nGracias por su confianza y su apoyo.\n\nSaludos cordiales,"
},
{
"key":"past_check_in_sms_en",
"lang":"en",
"category":"Past clients",
"channel":"sms",
"name":"Past client check-in",
"subject":"",
"body":"Hi {{first_name}}, just checking in! How is everything with the house? If you need a contractor recommendation or have a real estate question, I'm here to help. {{signature}}"
},
{
"key":"past_check_in_sms_es",
"lang":"es",
"category":"Clientes anteriores",
"channel":"sms",
"name":"Saludo a cliente anterior",
"subject":"",
"body":"Hola {{first_name}}, ¡solo quería saludarle! ¿Cómo va todo con la casa? Si necesita la recomendación de un contratista o tiene alguna pregunta de bienes raíces, aquí estoy. {{signature}}"
},
{
"key":"past_check_in_email_en",
"lang":"en",
"category":"Past clients",
"channel":"email",
"name":"Past client check-in",
"subject":"Checking in",
"body":"Hi {{first_name}},\n\nIt has been a little while, and I wanted to check in. How are you enjoying your home?\n\nIf I can help with anything, from a trusted contractor list to a question about your home's value or the market, just reply to this email, or call or text me at {{agent_phone}}.\n\nBest regards,"
},
{
"key":"past_check_in_email_es",
"lang":"es",
"category":"Clientes anteriores",
"channel":"email",
"name":"Saludo a cliente anterior",
"subject":"Un saludo",
"body":"Hola {{first_name}}:\n\nHa pasado un tiempo y quería saludarle. ¿Cómo está disfrutando su casa?\n\nSi le puedo ayudar en algo, desde una lista de contratistas de confianza hasta una pregunta sobre el valor de su casa o el mercado, solo responda a este correo, o llámeme o mándeme un texto al {{agent_phone}}.\n\nSaludos cordiales,"
},
{
"key":"listing_update_sms_en",
"lang":"en",
"category":"Sellers",
"channel":"sms",
"name":"Seller listing update",
"subject":"",
"body":"Hi {{first_name}}, I have this week's showing feedback for {{property_address}}. When is a good time for a 10-minute call to go over it? {{signature}}"
},
{
"key":"listing_update_sms_es",
"lang":"es",
"category":"Vendedores",
"channel":"sms",
"name":"Actualización para vendedor",
"subject":"",
"body":"Hola {{first_name}}, ya tengo los comentarios de las visitas de esta semana a {{property_address}}. ¿Cuándo le queda bien una llamada de 10 minutos para revisarlos? {{signature}}"
},
{
"key":"listing_update_email_en",
"lang":"en",
"category":"Sellers",
"channel":"email",
"name":"Seller listing update",
"subject":"Weekly update on {{property_address}}",
"body":"Hi {{first_name}},\n\nI'd like to set a time to review this week's activity on {{property_address}}: showings, buyer and agent feedback, and online interest. We will also talk through what I recommend for the coming week.\n\nWhat time works best for a 15-minute call? You can reply here, or call or text me at {{agent_phone}}.\n\nThank you for letting me represent your home,\n"
},
{
"key":"listing_update_email_es",
"lang":"es",
"category":"Vendedores",
"channel":"email",
"name":"Actualización para vendedor",
"subject":"Actualización semanal de {{property_address}}",
"body":"Hola {{first_name}}:\n\nMe gustaría que revisáramos la actividad de esta semana en {{property_address}}: visitas, comentarios de compradores y agentes, e interés en línea. También platicaremos sobre lo que le recomiendo para la próxima semana.\n\n¿Qué horario le queda mejor para una llamada de 15 minutos? Puede responder aquí, o llamarme o mandarme un texto al {{agent_phone}}.\n\nGracias por permitirme representar su casa,\n"
},
{
"key":"price_improvement_sms_en",
"lang":"en",
"category":"Buyers",
"channel":"sms",
"name":"Price reduction to buyers",
"subject":"",
"body":"Hi {{first_name}}, {{property_address}} just had a price improvement. Would you like the details or a showing? {{signature}}"
},
{
"key":"price_improvement_sms_es",
"lang":"es",
"category":"Compradores",
"channel":"sms",
"name":"Bajó de precio (compradores)",
"subject":"",
"body":"Hola {{first_name}}, {{property_address}} acaba de bajar de precio. ¿Quiere que le mande los detalles o le programo una visita? {{signature}}"
},
{
"key":"price_improvement_email_en",
"lang":"en",
"category":"Buyers",
"channel":"email",
"name":"Price reduction to buyers",
"subject":"Price improvement: {{property_address}}",
"body":"Hi {{first_name}},\n\nI wanted you to know that {{property_address}} just had a price improvement.\n\nIf you would like the updated details or want to schedule a showing, reply to this email, or call or text me at {{agent_phone}}. New pricing often brings fresh interest, so it may be worth a look soon.\n\nBest regards,"
},
{
"key":"price_improvement_email_es",
"lang":"es",
"category":"Compradores",
"channel":"email",
"name":"Bajó de precio (compradores)",
"subject":"Bajó de precio: {{property_address}}",
"body":"Hola {{first_name}}:\n\nLe aviso que {{property_address}} acaba de bajar de precio.\n\nSi quiere los detalles actualizados o desea programar una visita, responda a este correo, o llámeme o mándeme un texto al {{agent_phone}}. Un precio nuevo suele atraer más interés, así que puede valer la pena verla pronto.\n\nSaludos cordiales,"
},
{
"key":"buyer_d0_sms_en",
"lang":"en",
"category":"Campaign · New buyer",
"channel":"sms",
"name":"Day 0 · Welcome text",
"subject":"",
"body":"Hi {{first_name}}, this is {{agent_name}}, a local real estate agent. Thanks for your interest in buying a home! What area and price range do you have in mind? Reply STOP to opt out."
},
{
"key":"buyer_d0_sms_es",
"lang":"es",
"category":"Campaña · Comprador nuevo",
"channel":"sms",
"name":"Día 0 · Texto de bienvenida",
"subject":"",
"body":"Hola {{first_name}}, soy {{agent_name}}, agente de bienes raíces de la zona. ¡Gracias por su interés en comprar casa! ¿Qué zona y rango de precio tiene en mente? Responda STOP para no recibir mensajes."
},
{
"key":"buyer_d0_email_en",
"lang":"en",
"category":"Campaign · New buyer",
"channel":"email",
"name":"Day 0 · Welcome email",
"subject":"Let's find your next home, {{first_name}}",
"body":"Hi {{first_name}},\n\nThank you for reaching out about buying a home. I'm {{agent_name}}, and I'm glad to help.\n\nHere is how I work with buyers:\n1. A short call to learn what you need and your timeline.\n2. Pre-approval with a lender of your choice, so you know your budget.\n3. Alerts for new listings that match what you want.\n4. Tours, and a strong, well-prepared offer when the right home comes along.\n\nReply with a good time for a quick call, or call or text me at {{agent_phone}}.\n\nBest regards,"
},
{
"key":"buyer_d0_email_es",
"lang":"es",
"category":"Campaña · Comprador nuevo",
"channel":"email",
"name":"Día 0 · Correo de bienvenida",
"subject":"Encontremos su próxima casa, {{first_name}}",
"body":"Hola {{first_name}}:\n\nGracias por comunicarse conmigo para comprar casa. Soy {{agent_name}} y con gusto le ayudo.\n\nAsí trabajo con mis compradores:\n1. Una llamada breve para conocer lo que necesita y para cuándo.\n2. La preaprobación con el prestamista que usted elija, para que conozca su presupuesto.\n3. Alertas de casas nuevas que cumplan con lo que busca.\n4. Visitas y, cuando aparezca la casa indicada, una oferta sólida y bien preparada.\n\nRespóndame con un buen horario para una llamada breve, o llámeme o mándeme un texto al {{agent_phone}}.\n\nSaludos cordiales,"
},
{
"key":"buyer_d2_sms_en",
"lang":"en",
"category":"Campaign · New buyer",
"channel":"sms",
"name":"Day 2 · Listing alerts",
"subject":"",
"body":"Hi {{first_name}}, following up on your home search. Would you like me to set up alerts for new listings that match what you want? {{signature}}"
},
{
"key":"buyer_d2_sms_es",
"lang":"es",
"category":"Campaña · Comprador nuevo",
"channel":"sms",
"name":"Día 2 · Alertas de casas",
"subject":"",
"body":"Hola {{first_name}}, le doy seguimiento a su búsqueda de casa. ¿Quiere que le active alertas de casas nuevas que cumplan con lo que busca? {{signature}}"
},
{
"key":"buyer_d4_email_en",
"lang":"en",
"category":"Campaign · New buyer",
"channel":"email",
"name":"Day 4 · What matters most",
"subject":"What matters most in your next home?",
"body":"Hi {{first_name}},\n\nEvery buyer is different, so I'd like to understand what you are looking for. When you have a minute, reply with your answers:\n- How many bedrooms and bathrooms do you need?\n- Which areas are you considering, and how long of a commute works for you?\n- What are your must-haves, and what would be nice to have?\n- When would you ideally like to move?\n\nWith this, I can send you homes that truly fit and save you time.\n\nBest regards,"
},
{
"key":"buyer_d4_email_es",
"lang":"es",
"category":"Campaña · Comprador nuevo",
"channel":"email",
"name":"Día 4 · Lo más importante",
"subject":"¿Qué es lo más importante en su próxima casa?",
"body":"Hola {{first_name}}:\n\nCada comprador es diferente, por eso me gustaría entender bien lo que busca. Cuando tenga un minuto, respóndame:\n- ¿Cuántas recámaras y baños necesita?\n- ¿Qué zonas está considerando y cuánto tiempo de traslado le funciona?\n- ¿Qué es indispensable para usted y qué sería un extra?\n- ¿Para cuándo le gustaría mudarse?\n\nCon esto le puedo enviar casas que realmente le convengan y ahorrarle tiempo.\n\nSaludos cordiales,"
},
{
"key":"buyer_d7_sms_en",
"lang":"en",
"category":"Campaign · New buyer",
"channel":"sms",
"name":"Day 7 · Pre-approval",
"subject":"",
"body":"Hi {{first_name}}, have you had a chance to talk with a lender about pre-approval? It helps you shop with confidence. I can share a few lenders to compare if you'd like. {{signature}}"
},
{
"key":"buyer_d7_sms_es",
"lang":"es",
"category":"Campaña · Comprador nuevo",
"channel":"sms",
"name":"Día 7 · Preaprobación",
"subject":"",
"body":"Hola {{first_name}}, ¿ya pudo hablar con un prestamista sobre su preaprobación? Le ayuda a buscar con confianza. Si gusta, le comparto algunos prestamistas para comparar. {{signature}}"
},
{
"key":"buyer_d10_email_en",
"lang":"en",
"category":"Campaign · New buyer",
"channel":"email",
"name":"Day 10 · Here when you're ready",
"subject":"I'm here when you're ready",
"body":"Hi {{first_name}},\n\nWhether you plan to buy next month or next year, I'm here to help at your pace.\n\nIn the meantime, I'm happy to:\n- Send you new listings in the areas you like.\n- Answer questions about the buying process, costs, or timing.\n- Connect you with a lender to review your options.\n\nJust reply to this email whenever you are ready to take the next step.\n\nBest regards,"
},
{
"key":"buyer_d10_email_es",
"lang":"es",
"category":"Campaña · Comprador nuevo",
"channel":"email",
"name":"Día 10 · Aquí estoy cuando guste",
"subject":"Aquí estoy cuando usted lo decida",
"body":"Hola {{first_name}}:\n\nYa sea que piense comprar el próximo mes o el próximo año, aquí estoy para ayudarle a su ritmo.\n\nMientras tanto, con gusto puedo:\n- Enviarle casas nuevas en las zonas que le gustan.\n- Contestar sus preguntas sobre el proceso de compra, los costos o los tiempos.\n- Ponerle en contacto con un prestamista para revisar sus opciones.\n\nSolo responda a este correo cuando quiera dar el siguiente paso.\n\nSaludos cordiales,"
},
{
"key":"seller_d0_sms_en",
"lang":"en",
"category":"Campaign · New seller",
"channel":"sms",
"name":"Day 0 · Welcome text",
"subject":"",
"body":"Hi {{first_name}}, this is {{agent_name}}, a local real estate agent. Thanks for reaching out about selling your home. When is a good time for a quick call? Reply STOP to opt out."
},
{
"key":"seller_d0_sms_es",
"lang":"es",
"category":"Campaña · Vendedor nuevo",
"channel":"sms",
"name":"Día 0 · Texto de bienvenida",
"subject":"",
"body":"Hola {{first_name}}, soy {{agent_name}}, agente de bienes raíces de la zona. Gracias por comunicarse para vender su casa. ¿Cuándo le queda bien una llamada breve? Responda STOP para no recibir mensajes."
},
{
"key":"seller_d0_email_en",
"lang":"en",
"category":"Campaign · New seller",
"channel":"email",
"name":"Day 0 · Welcome email",
"subject":"About selling your home",
"body":"Hi {{first_name}},\n\nThank you for reaching out about selling your home. I'm {{agent_name}}, and I would be glad to help you make a well-informed decision.\n\nAs a first step, I can prepare a free market analysis that includes:\n- Recent nearby sales and how they compare to your home.\n- A pricing range based on today's market.\n- An estimate of selling costs and what you may net.\n- A plan to prepare and market your home.\n\nReply with a good time to meet, or call or text me at {{agent_phone}}.\n\nBest regards,"
},
{
"key":"seller_d0_email_es",
"lang":"es",
"category":"Campaña · Vendedor nuevo",
"channel":"email",
"name":"Día 0 · Correo de bienvenida",
"subject":"Sobre la venta de su casa",
"body":"Hola {{first_name}}:\n\nGracias por comunicarse conmigo para vender su casa. Soy {{agent_name}} y con gusto le ayudo a tomar una decisión bien informada.\n\nComo primer paso, le puedo preparar un análisis de mercado sin costo que incluye:\n- Ventas recientes cercanas y cómo se comparan con su casa.\n- Un rango de precio según el mercado actual.\n- Un estimado de los costos de venta y de lo que podría recibir.\n- Un plan para preparar y promocionar su casa.\n\nRespóndame con un buen horario para reunirnos, o llámeme o mándeme un texto al {{agent_phone}}.\n\nSaludos cordiales,"
},
{
"key":"seller_d2_sms_en",
"lang":"en",
"category":"Campaign · New seller",
"channel":"sms",
"name":"Day 2 · Market analysis",
"subject":"",
"body":"Hi {{first_name}}, I'd be glad to prepare a free market analysis for your home so you can see recent sales nearby. Would this week work to meet? {{signature}}"
},
{
"key":"seller_d2_sms_es",
"lang":"es",
"category":"Campaña · Vendedor nuevo",
"channel":"sms",
"name":"Día 2 · Análisis de mercado",
"subject":"",
"body":"Hola {{first_name}}, con gusto le preparo un análisis de mercado sin costo para que vea las ventas recientes cerca de su casa. ¿Le queda bien reunirnos esta semana? {{signature}}"
},
{
"key":"seller_d5_email_en",
"lang":"en",
"category":"Campaign · New seller",
"channel":"email",
"name":"Day 5 · How I prepare a home",
"subject":"How I prepare a home for market",
"body":"Hi {{first_name}},\n\nHere is a quick look at how I help sellers get ready:\n1. Pricing: a clear recommendation based on recent sales and current competition.\n2. Preparation: simple, cost-conscious suggestions so your home shows its best.\n3. Presentation: professional photos and a strong online listing.\n4. Marketing: exposure to local agents and buyers, open houses, and follow-up.\n5. Negotiation: I review every offer with you and protect your interests through closing.\n\nIf you would like to walk through this for your home, reply here or call or text me at {{agent_phone}}.\n\nBest regards,"
},
{
"key":"seller_d5_email_es",
"lang":"es",
"category":"Campaña · Vendedor nuevo",
"channel":"email",
"name":"Día 5 · Cómo preparo una casa",
"subject":"Cómo preparo una casa para la venta",
"body":"Hola {{first_name}}:\n\nLe comparto brevemente cómo ayudo a mis vendedores a prepararse:\n1. Precio: una recomendación clara basada en ventas recientes y en la competencia actual.\n2. Preparación: sugerencias sencillas y económicas para que su casa luzca lo mejor posible.\n3. Presentación: fotos profesionales y un anuncio en línea atractivo.\n4. Promoción: difusión con agentes y compradores locales, open houses y seguimiento.\n5. Negociación: reviso cada oferta con usted y cuido sus intereses hasta el cierre.\n\nSi quiere que revisemos esto para su casa, responda aquí, o llámeme o mándeme un texto al {{agent_phone}}.\n\nSaludos cordiales,"
},
{
"key":"seller_d9_sms_en",
"lang":"en",
"category":"Campaign · New seller",
"channel":"sms",
"name":"Day 9 · Check-in",
"subject":"",
"body":"Hi {{first_name}}, just checking in about your plans to sell. Whenever you're ready, I'm happy to answer questions, even if your timing is months away. {{signature}}"
},
{
"key":"seller_d9_sms_es",
"lang":"es",
"category":"Campaña · Vendedor nuevo",
"channel":"sms",
"name":"Día 9 · Seguimiento",
"subject":"",
"body":"Hola {{first_name}}, solo quería darle seguimiento a sus planes de vender. Cuando guste, con gusto le contesto sus preguntas, aunque piense vender en unos meses. {{signature}}"
},
{
"key":"nurture_m0_email_en",
"lang":"en",
"category":"Campaign · Nurture",
"channel":"email",
"name":"Month 0 · Staying in touch",
"subject":"Staying in touch",
"body":"Hi {{first_name}},\n\nThank you again for connecting with me. Over the next few months, I'll occasionally send helpful real estate information, like market updates and tips for buyers and sellers.\n\nIf you ever have a question, just reply to this email. And if you'd rather not receive these emails, you can unsubscribe anytime with the link below.\n\nBest regards,"
},
{
"key":"nurture_m0_email_es",
"lang":"es",
"category":"Campaña · Seguimiento",
"channel":"email",
"name":"Mes 0 · Seguimos en contacto",
"subject":"Seguimos en contacto",
"body":"Hola {{first_name}}:\n\nGracias de nuevo por ponerse en contacto conmigo. Durante los próximos meses le enviaré de vez en cuando información útil de bienes raíces, como actualizaciones del mercado y consejos para compradores y vendedores.\n\nSi tiene alguna pregunta, solo responda a este correo. Y si prefiere no recibir estos correos, puede darse de baja cuando guste con el enlace de abajo.\n\nSaludos cordiales,"
},
{
"key":"nurture_m1_sms_en",
"lang":"en",
"category":"Campaign · Nurture",
"channel":"sms",
"name":"Month 1 · Check-in text",
"subject":"",
"body":"Hi {{first_name}}, it's {{agent_name}}. Just checking in. Are you still thinking about a move this year? I'm happy to help whenever you're ready. Reply STOP to opt out."
},
{
"key":"nurture_m1_sms_es",
"lang":"es",
"category":"Campaña · Seguimiento",
"channel":"sms",
"name":"Mes 1 · Texto de seguimiento",
"subject":"",
"body":"Hola {{first_name}}, soy {{agent_name}}. Solo quería saludarle. ¿Sigue pensando en mudarse este año? Con gusto le ayudo cuando usted guste. Responda STOP para no recibir mensajes."
},
{
"key":"nurture_m3_email_en",
"lang":"en",
"category":"Campaign · Nurture",
"channel":"email",
"name":"Month 3 · Three questions",
"subject":"3 questions to ask before you buy or sell",
"body":"Hi {{first_name}},\n\nIf a move is on your mind, these three questions are a great place to start:\n1. What monthly payment feels comfortable? A lender can show you real numbers.\n2. If you own, what is your home worth today, and what might you net after costs?\n3. What timeline works for your life, work, and family?\n\nI'm happy to help you answer the real estate side of each one, with no pressure. Just reply to this email.\n\nBest regards,"
},
{
"key":"nurture_m3_email_es",
"lang":"es",
"category":"Campaña · Seguimiento",
"channel":"email",
"name":"Mes 3 · Tres preguntas",
"subject":"3 preguntas antes de comprar o vender",
"body":"Hola {{first_name}}:\n\nSi está pensando en mudarse, estas tres preguntas son un buen punto de partida:\n1. ¿Qué pago mensual le resulta cómodo? Un prestamista le puede mostrar números reales.\n2. Si ya tiene casa, ¿cuánto vale hoy y cuánto podría recibir después de los costos?\n3. ¿Qué tiempos le funcionan según su vida, su trabajo y su familia?\n\nCon gusto le ayudo con la parte de bienes raíces de cada una, sin ningún compromiso. Solo responda a este correo.\n\nSaludos cordiales,"
},
{
"key":"nurture_m5_email_en",
"lang":"en",
"category":"Campaign · Nurture",
"channel":"email",
"name":"Month 5 · Here when you need me",
"subject":"Here whenever you need me",
"body":"Hi {{first_name}},\n\nI just wanted you to know I'm here whenever you need me, whether that is a quick question, a home value estimate, or help planning a move down the road.\n\nYou can reply to this email anytime, or call or text me at {{agent_phone}}.\n\nWishing you all the best,"
},
{
"key":"nurture_m5_email_es",
"lang":"es",
"category":"Campaña · Seguimiento",
"channel":"email",
"name":"Mes 5 · Aquí estoy cuando me necesite",
"subject":"Aquí estoy cuando me necesite",
"body":"Hola {{first_name}}:\n\nSolo quería recordarle que aquí estoy cuando me necesite, ya sea para una pregunta rápida, un estimado del valor de su casa o para planear una mudanza más adelante.\n\nPuede responder a este correo cuando guste, o llamarme o mandarme un texto al {{agent_phone}}.\n\nLe deseo lo mejor,"
},
{
"key":"past_q1_sms_en",
"lang":"en",
"category":"Campaign · Past client",
"channel":"sms",
"name":"Quarter 1 · Check-in text",
"subject":"",
"body":"Hi {{first_name}}, it's {{agent_name}}. Thinking of you and hoping all is well at home. If you ever need anything real estate related, I'm just a text away. Reply STOP to opt out."
},
{
"key":"past_q1_sms_es",
"lang":"es",
"category":"Campaña · Cliente anterior",
"channel":"sms",
"name":"Trimestre 1 · Texto de saludo",
"subject":"",
"body":"Hola {{first_name}}, soy {{agent_name}}. Me acordé de usted y espero que todo vaya muy bien en casa. Si necesita algo de bienes raíces, estoy a un mensaje de distancia. Responda STOP para no recibir mensajes."
},
{
"key":"past_q2_email_en",
"lang":"en",
"category":"Campaign · Past client",
"channel":"email",
"name":"Quarter 2 · Your home's value",
"subject":"Curious what your home is worth?",
"body":"Hi {{first_name}},\n\nMany homeowners like to know where they stand, even with no plans to move. If you are curious what your home might be worth in today's market, I'm happy to prepare a free, no-obligation market analysis.\n\nJust reply to this email and I'll get started.\n\nBest regards,"
},
{
"key":"past_q2_email_es",
"lang":"es",
"category":"Campaña · Cliente anterior",
"channel":"email",
"name":"Trimestre 2 · El valor de su casa",
"subject":"¿Quiere saber cuánto vale su casa?",
"body":"Hola {{first_name}}:\n\nA muchos propietarios les gusta saber cuánto vale su casa, aunque no piensen mudarse. Si tiene curiosidad por saber cuánto podría valer la suya en el mercado actual, con gusto le preparo un análisis de mercado sin costo y sin compromiso.\n\nSolo responda a este correo y me pongo a trabajar en ello.\n\nSaludos cordiales,"
},
{
"key":"oh_invite_email_en",
"lang":"en",
"category":"Campaign · Open house invite",
"channel":"email",
"name":"Invite email (6 days before)",
"subject":"You're invited: open house at {{property_address}}",
"body":"Hi {{first_name}},\n\nI'm hosting an open house at {{property_address}} on {{open_house_date}}, {{open_house_time}}, and I would love for you to stop by.\n\nWhether you are thinking about a move, curious about home values nearby, or simply want to see the home, everyone is welcome. Feel free to bring a friend or neighbor.\n\nHope to see you there,\n"
},
{
"key":"oh_invite_email_es",
"lang":"es",
"category":"Campaña · Invitación open house",
"channel":"email",
"name":"Invitación por correo (6 días antes)",
"subject":"Le invito: open house en {{property_address}}",
"body":"Hola {{first_name}}:\n\nVoy a tener un open house en {{property_address}} el {{open_house_date}}, {{open_house_time}}, y me encantaría que pasara a visitarnos.\n\nYa sea que esté pensando en mudarse, tenga curiosidad por saber cuánto valen las casas cerca, o simplemente quiera conocer la casa, todos son bienvenidos. Puede venir con un amigo o vecino.\n\nEspero verle ahí,\n"
},
{
"key":"oh_invite_sms_en",
"lang":"en",
"category":"Campaign · Open house invite",
"channel":"sms",
"name":"Invite text (5 days before)",
"subject":"",
"body":"Hi {{first_name}}, it's {{agent_name}}. I'm hosting an open house at {{property_address}} on {{open_house_date}}, {{open_house_time}}. I'd love for you to stop by! Reply STOP to opt out."
},
{
"key":"oh_invite_sms_es",
"lang":"es",
"category":"Campaña · Invitación open house",
"channel":"sms",
"name":"Invitación por texto (5 días antes)",
"subject":"",
"body":"Hola {{first_name}}, soy {{agent_name}}. Tendré un open house en {{property_address}} el {{open_house_date}}, {{open_house_time}}. ¡Me encantaría que pasara! Responda STOP para no recibir mensajes."
},
{
"key":"oh_reminder_sms_en",
"lang":"en",
"category":"Campaign · Open house invite",
"channel":"sms",
"name":"Reminder text (day before)",
"subject":"",
"body":"Hi {{first_name}}, a friendly reminder: open house tomorrow at {{property_address}}, {{open_house_time}}. Hope to see you there! {{signature}}"
},
{
"key":"oh_reminder_sms_es",
"lang":"es",
"category":"Campaña · Invitación open house",
"channel":"sms",
"name":"Recordatorio por texto (un día antes)",
"subject":"",
"body":"Hola {{first_name}}, le recuerdo que mañana es el open house en {{property_address}}, {{open_house_time}}. ¡Espero verle ahí! {{signature}}"
},
{
"key":"ohf_d0_sms_en",
"lang":"en",
"category":"Campaign · Open house follow-up",
"channel":"sms",
"name":"Same day · Thank-you text",
"subject":"",
"body":"Hi {{first_name}}, this is {{agent_name}}. Thank you for visiting the open house at {{property_address}} today! Any questions about the home? Reply STOP to opt out."
},
{
"key":"ohf_d0_sms_es",
"lang":"es",
"category":"Campaña · Seguimiento open house",
"channel":"sms",
"name":"Mismo día · Texto de agradecimiento",
"subject":"",
"body":"Hola {{first_name}}, soy {{agent_name}}. ¡Gracias por visitar el open house en {{property_address}} hoy! ¿Tiene alguna pregunta sobre la casa? Responda STOP para no recibir mensajes."
},
{
"key":"ohf_d1_email_en",
"lang":"en",
"category":"Campaign · Open house follow-up",
"channel":"email",
"name":"Day 1 · Property details",
"subject":"Thank you for visiting {{property_address}}",
"body":"Hi {{first_name}},\n\nThank you for stopping by the open house at {{property_address}}. I hope you enjoyed seeing the home.\n\nIf you would like the full property details, recent sales nearby, or a private showing, just reply to this email.\n\nA few questions that help me help you:\n- What did you like most about the home?\n- Is there anything you would want to know more about?\n- Are you thinking of buying, selling, or both?\n\nIf you are already working with an agent, please feel free to share this information with them.\n\nBest regards,"
},
{
"key":"ohf_d1_email_es",
"lang":"es",
"category":"Campaña · Seguimiento open house",
"channel":"email",
"name":"Día 1 · Detalles de la casa",
"subject":"Gracias por visitar {{property_address}}",
"body":"Hola {{first_name}}:\n\nGracias por visitar el open house en {{property_address}}. Espero que le haya gustado la casa.\n\nSi quiere todos los detalles de la propiedad, las ventas recientes cercanas o una visita privada, solo responda a este correo.\n\nAlgunas preguntas que me ayudan a orientarle mejor:\n- ¿Qué fue lo que más le gustó de la casa?\n- ¿Hay algo sobre lo que quisiera más información?\n- ¿Está pensando en comprar, vender o las dos cosas?\n\nSi ya trabaja con un agente, con toda confianza compártale esta información.\n\nSaludos cordiales,"
},
{
"key":"ohf_d3_sms_en",
"lang":"en",
"category":"Campaign · Open house follow-up",
"channel":"sms",
"name":"Day 3 · Check-in text",
"subject":"",
"body":"Hi {{first_name}}, checking in after the open house at {{property_address}}. Would you like to see it again or look at similar homes? {{signature}}"
},
{
"key":"ohf_d3_sms_es",
"lang":"es",
"category":"Campaña · Seguimiento open house",
"channel":"sms",
"name":"Día 3 · Texto de seguimiento",
"subject":"",
"body":"Hola {{first_name}}, le doy seguimiento después del open house en {{property_address}}. ¿Le gustaría verla otra vez o ver casas similares? {{signature}}"
},
{
"key":"ohf_d7_email_en",
"lang":"en",
"category":"Campaign · Open house follow-up",
"channel":"email",
"name":"Day 7 · Similar homes",
"subject":"Other homes you might like",
"body":"Hi {{first_name}},\n\nIf {{property_address}} was not quite the right fit, I would be glad to send you other homes with similar features and price.\n\nJust reply with what you liked about it and anything you would change, such as size, area, or budget, and I'll put together a short list for you.\n\nBest regards,"
},
{
"key":"ohf_d7_email_es",
"lang":"es",
"category":"Campaña · Seguimiento open house",
"channel":"email",
"name":"Día 7 · Casas similares",
"subject":"Otras casas que le pueden gustar",
"body":"Hola {{first_name}}:\n\nSi {{property_address}} no era exactamente lo que busca, con gusto le envío otras casas con características y precio similares.\n\nSolo respóndame qué le gustó de esa casa y qué cambiaría, por ejemplo el tamaño, la zona o el presupuesto, y le preparo una lista corta.\n\nSaludos cordiales,"
},
{
"key":"ohf_d14_email_en",
"lang":"en",
"category":"Campaign · Open house follow-up",
"channel":"email",
"name":"Day 14 · Staying in touch",
"subject":"Staying in touch",
"body":"Hi {{first_name}},\n\nThank you again for visiting my open house at {{property_address}}. I'll stay in touch with occasional market updates and homes that may interest you.\n\nWhenever you have a question about buying, selling, or the market, just reply to this email. If you'd rather not receive these emails, you can unsubscribe anytime with the link below.\n\nBest regards,"
},
{
"key":"ohf_d14_email_es",
"lang":"es",
"category":"Campaña · Seguimiento open house",
"channel":"email",
"name":"Día 14 · Seguimos en contacto",
"subject":"Seguimos en contacto",
"body":"Hola {{first_name}}:\n\nGracias de nuevo por visitar mi open house en {{property_address}}. Seguiré en contacto con actualizaciones del mercado de vez en cuando y casas que le puedan interesar.\n\nCuando tenga una pregunta sobre comprar, vender o el mercado, solo responda a este correo. Si prefiere no recibir estos correos, puede darse de baja cuando guste con el enlace de abajo.\n\nSaludos cordiales,"
}
],
"blueprints":[
{
"key":"new_buyer_en",
"lang":"en",
"name":"New buyer lead",
"description":"10 days · 3 texts, 3 emails. Welcome, listing alerts, needs, pre-approval, soft close.",
"anchor":"start",
"steps":[
{
"day":0,
"channel":"sms",
"template":"buyer_d0_sms_en"
},
{
"day":0,
"channel":"email",
"template":"buyer_d0_email_en"
},
{
"day":2,
"channel":"sms",
"template":"buyer_d2_sms_en"
},
{
"day":4,
"channel":"email",
"template":"buyer_d4_email_en"
},
{
"day":7,
"channel":"sms",
"template":"buyer_d7_sms_en"
},
{
"day":10,
"channel":"email",
"template":"buyer_d10_email_en"
}
]
},
{
"key":"new_buyer_es",
"lang":"es",
"name":"Comprador nuevo",
"description":"10 días · 3 textos, 3 correos. Bienvenida, alertas, necesidades, preaprobación, cierre suave.",
"anchor":"start",
"steps":[
{
"day":0,
"channel":"sms",
"template":"buyer_d0_sms_es"
},
{
"day":0,
"channel":"email",
"template":"buyer_d0_email_es"
},
{
"day":2,
"channel":"sms",
"template":"buyer_d2_sms_es"
},
{
"day":4,
"channel":"email",
"template":"buyer_d4_email_es"
},
{
"day":7,
"channel":"sms",
"template":"buyer_d7_sms_es"
},
{
"day":10,
"channel":"email",
"template":"buyer_d10_email_es"
}
]
},
{
"key":"new_seller_en",
"lang":"en",
"name":"New seller lead",
"description":"9 days · 3 texts, 2 emails. Welcome, market analysis, how you prepare a home, check-in.",
"anchor":"start",
"steps":[
{
"day":0,
"channel":"sms",
"template":"seller_d0_sms_en"
},
{
"day":0,
"channel":"email",
"template":"seller_d0_email_en"
},
{
"day":2,
"channel":"sms",
"template":"seller_d2_sms_en"
},
{
"day":5,
"channel":"email",
"template":"seller_d5_email_en"
},
{
"day":9,
"channel":"sms",
"template":"seller_d9_sms_en"
}
]
},
{
"key":"new_seller_es",
"lang":"es",
"name":"Vendedor nuevo",
"description":"9 días · 3 textos, 2 correos. Bienvenida, análisis de mercado, preparación de la casa, seguimiento.",
"anchor":"start",
"steps":[
{
"day":0,
"channel":"sms",
"template":"seller_d0_sms_es"
},
{
"day":0,
"channel":"email",
"template":"seller_d0_email_es"
},
{
"day":2,
"channel":"sms",
"template":"seller_d2_sms_es"
},
{
"day":5,
"channel":"email",
"template":"seller_d5_email_es"
},
{
"day":9,
"channel":"sms",
"template":"seller_d9_sms_es"
}
]
},
{
"key":"nurture_en",
"lang":"en",
"name":"Long-term nurture",
"description":"6 months · one touch a month. 4 emails, 2 texts.",
"anchor":"start",
"steps":[
{
"day":0,
"channel":"email",
"template":"nurture_m0_email_en"
},
{
"day":30,
"channel":"sms",
"template":"nurture_m1_sms_en"
},
{
"day":60,
"channel":"email",
"template":"market_update_email_en"
},
{
"day":90,
"channel":"email",
"template":"nurture_m3_email_en"
},
{
"day":120,
"channel":"sms",
"template":"market_update_sms_en"
},
{
"day":150,
"channel":"email",
"template":"nurture_m5_email_en"
}
]
},
{
"key":"nurture_es",
"lang":"es",
"name":"Seguimiento a largo plazo",
"description":"6 meses · un contacto al mes. 4 correos, 2 textos.",
"anchor":"start",
"steps":[
{
"day":0,
"channel":"email",
"template":"nurture_m0_email_es"
},
{
"day":30,
"channel":"sms",
"template":"nurture_m1_sms_es"
},
{
"day":60,
"channel":"email",
"template":"market_update_email_es"
},
{
"day":90,
"channel":"email",
"template":"nurture_m3_email_es"
},
{
"day":120,
"channel":"sms",
"template":"market_update_sms_es"
},
{
"day":150,
"channel":"email",
"template":"nurture_m5_email_es"
}
]
},
{
"key":"past_client_en",
"lang":"en",
"name":"Past client · quarterly",
"description":"1 year · one touch a quarter. Check-in, text, home value, referral. Send the anniversary template on the date.",
"anchor":"start",
"steps":[
{
"day":0,
"channel":"email",
"template":"past_check_in_email_en"
},
{
"day":90,
"channel":"sms",
"template":"past_q1_sms_en"
},
{
"day":180,
"channel":"email",
"template":"past_q2_email_en"
},
{
"day":270,
"channel":"email",
"template":"referral_request_email_en"
}
]
},
{
"key":"past_client_es",
"lang":"es",
"name":"Cliente anterior · trimestral",
"description":"1 año · un contacto por trimestre. Saludo, texto, valor de la casa, recomendación. Envíe el aniversario en su fecha.",
"anchor":"start",
"steps":[
{
"day":0,
"channel":"email",
"template":"past_check_in_email_es"
},
{
"day":90,
"channel":"sms",
"template":"past_q1_sms_es"
},
{
"day":180,
"channel":"email",
"template":"past_q2_email_es"
},
{
"day":270,
"channel":"email",
"template":"referral_request_email_es"
}
]
},
{
"key":"open_house_invite_en",
"lang":"en",
"name":"Open house invite",
"description":"Neighbors and sphere · email 6 days before, text 5 days before, reminder text the day before.",
"anchor":"event",
"steps":[
{
"day":-6,
"channel":"email",
"template":"oh_invite_email_en"
},
{
"day":-5,
"channel":"sms",
"template":"oh_invite_sms_en"
},
{
"day":-1,
"channel":"sms",
"template":"oh_reminder_sms_en"
}
]
},
{
"key":"open_house_invite_es",
"lang":"es",
"name":"Invitación a open house",
"description":"Vecinos y conocidos · correo 6 días antes, texto 5 días antes, recordatorio un día antes.",
"anchor":"event",
"steps":[
{
"day":-6,
"channel":"email",
"template":"oh_invite_email_es"
},
{
"day":-5,
"channel":"sms",
"template":"oh_invite_sms_es"
},
{
"day":-1,
"channel":"sms",
"template":"oh_reminder_sms_es"
}
]
},
{
"key":"open_house_follow_up_en",
"lang":"en",
"name":"Open house follow-up",
"description":"Sign-ins · thank-you text same day, details email day 1, text day 3, similar homes day 7, nurture handoff day 14.",
"anchor":"event",
"steps":[
{
"day":0,
"channel":"sms",
"template":"ohf_d0_sms_en"
},
{
"day":1,
"channel":"email",
"template":"ohf_d1_email_en"
},
{
"day":3,
"channel":"sms",
"template":"ohf_d3_sms_en"
},
{
"day":7,
"channel":"email",
"template":"ohf_d7_email_en"
},
{
"day":14,
"channel":"email",
"template":"ohf_d14_email_en"
}
]
},
{
"key":"open_house_follow_up_es",
"lang":"es",
"name":"Seguimiento de open house",
"description":"Visitantes · texto de agradecimiento el mismo día, correo día 1, texto día 3, casas similares día 7, seguimiento día 14.",
"anchor":"event",
"steps":[
{
"day":0,
"channel":"sms",
"template":"ohf_d0_sms_es"
},
{
"day":1,
"channel":"email",
"template":"ohf_d1_email_es"
},
{
"day":3,
"channel":"sms",
"template":"ohf_d3_sms_es"
},
{
"day":7,
"channel":"email",
"template":"ohf_d7_email_es"
},
{
"day":14,
"channel":"email",
"template":"ohf_d14_email_es"
}
]
}
]
};

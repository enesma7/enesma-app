/**
 * ENESMA Realty · Preferred Partners.
 *
 * ADD as a NEW script file named "PreferredPartners" in the existing Transaction Center
 * Apps Script project. Do not create a second project. Do not paste over Code.gs.
 * Place it after the other add-on files and BEFORE Perf. Perf must stay last.
 *
 * Spreadsheet: 1NYqdm4aPNcl2yVaMDMQJcoaxQLF2mCPfECBpCKReop4
 * Sheet tab: Preferred_Partners
 *
 * Actions (session token, same as the rest of Transaction Center):
 *   getPreferredPartners     authenticated agent or admin
 *   savePreferredPartner     admin / broker only
 *   deletePreferredPartner   admin / broker only
 *
 * POST JSON is dispatched through ACTIONS. GET with the same action and token
 * returns JSON for these three actions. Other GET requests stay unchanged.
 *
 * Do not deploy this file until Apple App Store and Google Play approve Agent Hub v1.0.
 */
var PP_SHEET_ID = '1NYqdm4aPNcl2yVaMDMQJcoaxQLF2mCPfECBpCKReop4';
var PP_TAB = 'Preferred_Partners';
var PP_HEADERS = ['id', 'type', 'company', 'contact_name', 'phone', 'email', 'nmls', 'aliases', 'active', 'created_at', 'updated_at'];
var PP_ACTIONS = { getPreferredPartners: 1, savePreferredPartner: 1, deletePreferredPartner: 1 };

function ppNow_() {
  return typeof nowIso_ === 'function' ? nowIso_() : new Date().toISOString();
}
function ppFail_(msg, code) {
  if (typeof fail_ === 'function') fail_(msg, code || 'ERR');
  var e = new Error(msg);
  e.code = code || 'ERR';
  throw e;
}
function ppText_(v) {
  return String(v == null ? '' : v).replace(/\s+/g, ' ').trim();
}
function ppActive_(v) {
  if (v === false || v === 0) return false;
  var s = String(v == null ? '' : v).trim().toLowerCase();
  if (s === 'false' || s === '0' || s === 'no' || s === 'off') return false;
  return true;
}
function ppSeedRows_() {
  var ts = ppNow_();
  return [
    { id: 'escrow-safeguard', type: 'escrow', company: 'Safeguard Escrow', contact_name: '', phone: '(909) 966-4488', email: 'team@safeguardescrowinc.com', nmls: '', aliases: 'safeguard,safe guard,sage guard,safeguardescrow', active: true, created_at: ts, updated_at: ts },
    { id: 'lender-eileen-mirabal', type: 'lender', company: 'Exclusive Mortgage Company', contact_name: 'Eileen Mirabal', phone: '714-362-6087', email: 'eileen@yourlendingteam.net', nmls: '1587467', aliases: 'eileen,mirabal,yourlendingteam', active: true, created_at: ts, updated_at: ts },
    { id: 'lender-mike-berrios', type: 'lender', company: 'Integrity Home Finance', contact_name: 'Mike Berrios', phone: '909-841-3843', email: 'berriosteam@ihfloans.com', nmls: '155795', aliases: 'mike,berrios,integrity,ihfloans', active: true, created_at: ts, updated_at: ts },
    { id: 'lender-enrique-esparza', type: 'lender', company: 'Exclusive Mortgage Company', contact_name: 'Enrique Esparza', phone: '', email: 'loansbyenrique@gmail.com', nmls: '', aliases: 'enrique,esparza,loansbyenrique', active: true, created_at: ts, updated_at: ts }
  ];
}
function ppAliases_(partner) {
  var bits = [];
  function add(raw) {
    String(raw || '').toLowerCase().split(/[^a-z0-9]+/).forEach(function (w) {
      if (w && bits.indexOf(w) < 0) bits.push(w);
    });
  }
  add(partner.company);
  add(partner.contact_name);
  var email = String(partner.email || '').toLowerCase();
  if (email) {
    add(email.split('@')[0]);
    add(email);
  }
  return bits.join(',');
}
function ppSlug_(partner) {
  var base = String(partner.contact_name || partner.company || 'partner').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  var prefix = partner.type === 'lender' ? 'lender' : 'escrow';
  return prefix + '-' + (base || 'partner');
}
function ppOut_(row) {
  return {
    id: ppText_(row.id),
    type: ppText_(row.type).toLowerCase(),
    company: ppText_(row.company),
    contact_name: ppText_(row.contact_name),
    phone: ppText_(row.phone),
    email: ppText_(row.email),
    nmls: ppText_(row.nmls),
    aliases: ppText_(row.aliases).toLowerCase(),
    active: ppActive_(row.active),
    created_at: ppText_(row.created_at),
    updated_at: ppText_(row.updated_at)
  };
}
function ppRowValues_(p) {
  return PP_HEADERS.map(function (k) {
    if (k === 'active') return p.active ? true : false;
    return p[k] == null ? '' : p[k];
  });
}
function ppSs_() {
  return SpreadsheetApp.openById(PP_SHEET_ID);
}
function ppSheet_() {
  var ss = ppSs_();
  var sh = ss.getSheetByName(PP_TAB);
  if (!sh) sh = ss.insertSheet(PP_TAB);
  return sh;
}
function ppReadRows_(sh) {
  var last = sh.getLastRow();
  var width = Math.max(sh.getLastColumn(), PP_HEADERS.length);
  if (last < 1) return { headers: [], rows: [] };
  var values = sh.getRange(1, 1, last, width).getValues();
  var headers = (values[0] || []).map(function (h) { return String(h || '').trim(); });
  var rows = [];
  var i, j, obj, empty;
  for (i = 1; i < values.length; i++) {
    obj = {};
    empty = true;
    for (j = 0; j < headers.length; j++) {
      if (!headers[j]) continue;
      obj[headers[j]] = values[i][j];
      if (values[i][j] !== '' && values[i][j] != null) empty = false;
    }
    if (!empty && ppText_(obj.id)) rows.push(obj);
  }
  return { headers: headers, rows: rows };
}
function ppWriteHeader_(sh) {
  sh.getRange(1, 1, 1, PP_HEADERS.length).setValues([PP_HEADERS]);
  if (sh.getRange(1, 1, 1, PP_HEADERS.length).setFontWeight) sh.getRange(1, 1, 1, PP_HEADERS.length).setFontWeight('bold');
}
function ppEnsure_() {
  var lock = typeof LockService !== 'undefined' ? LockService.getScriptLock() : null;
  if (lock) lock.waitLock(15000);
  try {
    var ss = ppSs_();
    var existed = !!ss.getSheetByName(PP_TAB);
    var sh = existed ? ss.getSheetByName(PP_TAB) : ss.insertSheet(PP_TAB);
    var pack = ppReadRows_(sh);
    var headersOk = PP_HEADERS.every(function (h, i) { return pack.headers[i] === h; });
    if (!headersOk) ppWriteHeader_(sh);
    if (!existed || sh.getLastRow() < 1) {
      var seeds = ppSeedRows_();
      sh.getRange(2, 1, seeds.length, PP_HEADERS.length).setValues(seeds.map(ppRowValues_));
      pack = ppReadRows_(sh);
    }
    return pack.rows.map(ppOut_);
  } finally {
    if (lock) lock.releaseLock();
  }
}
function ppList_() {
  return ppEnsure_();
}
function ppFind_(rows, id) {
  var i;
  for (i = 0; i < rows.length; i++) if (rows[i].id === id) return i;
  return -1;
}
function ppNormalizePartner_(raw, existing) {
  raw = raw || {};
  var type = ppText_(raw.type || (existing && existing.type)).toLowerCase();
  if (type !== 'escrow' && type !== 'lender') ppFail_('Partner type must be escrow or lender.', 'BAD_REQUEST');
  var company = ppText_(raw.company != null ? raw.company : (existing && existing.company));
  if (!company) ppFail_('Company is required.', 'BAD_REQUEST');
  var contact = raw.contact_name != null ? raw.contact_name : (raw.contactName != null ? raw.contactName : (existing ? existing.contact_name : ''));
  var partner = {
    id: ppText_(raw.id || (existing && existing.id)),
    type: type,
    company: company,
    contact_name: ppText_(contact),
    phone: ppText_(raw.phone != null ? raw.phone : (existing && existing.phone)),
    email: ppText_(raw.email != null ? raw.email : (existing && existing.email)),
    nmls: ppText_(raw.nmls != null ? raw.nmls : (existing && existing.nmls)),
    aliases: ppText_(raw.aliases != null ? raw.aliases : (existing && existing.aliases)).toLowerCase(),
    active: raw.active == null ? (existing ? existing.active : true) : ppActive_(raw.active),
    created_at: existing ? existing.created_at : ppNow_(),
    updated_at: ppNow_()
  };
  if (!partner.aliases) partner.aliases = ppAliases_(partner);
  return partner;
}
function ppSave_(body) {
  var raw = (body && body.partner) || body || {};
  if (!raw || typeof raw !== 'object') ppFail_('Partner is required.', 'BAD_REQUEST');
  var lock = typeof LockService !== 'undefined' ? LockService.getScriptLock() : null;
  if (lock) lock.waitLock(15000);
  try {
    var partners = ppEnsureUnlocked_();
    var id = ppText_(raw.id);
    var idx = id ? ppFind_(partners, id) : -1;
    var existing = idx >= 0 ? partners[idx] : null;
    var partner = ppNormalizePartner_(raw, existing);
    if (!partner.id) {
      partner.id = ppSlug_(partner);
      var n = 2, base = partner.id;
      while (ppFind_(partners, partner.id) >= 0) partner.id = base + '-' + (n++);
    }
    var sh = ppSheet_();
    if (idx >= 0) sh.getRange(idx + 2, 1, 1, PP_HEADERS.length).setValues([ppRowValues_(partner)]);
    else sh.getRange(sh.getLastRow() + 1, 1, 1, PP_HEADERS.length).setValues([ppRowValues_(partner)]);
    return { partner: partner, partners: ppReadRows_(sh).rows.map(ppOut_) };
  } finally {
    if (lock) lock.releaseLock();
  }
}
function ppEnsureUnlocked_() {
  var ss = ppSs_();
  var existed = !!ss.getSheetByName(PP_TAB);
  var sh = existed ? ss.getSheetByName(PP_TAB) : ss.insertSheet(PP_TAB);
  var pack = ppReadRows_(sh);
  var headersOk = PP_HEADERS.every(function (h, i) { return pack.headers[i] === h; });
  if (!headersOk) ppWriteHeader_(sh);
  if (!existed || sh.getLastRow() < 1) {
    var seeds = ppSeedRows_();
    sh.getRange(2, 1, seeds.length, PP_HEADERS.length).setValues(seeds.map(ppRowValues_));
    pack = ppReadRows_(sh);
  }
  return pack.rows.map(ppOut_);
}
function ppDelete_(body) {
  var id = ppText_(body && body.id);
  if (!id) ppFail_('Partner id is required.', 'BAD_REQUEST');
  var lock = typeof LockService !== 'undefined' ? LockService.getScriptLock() : null;
  if (lock) lock.waitLock(15000);
  try {
    var partners = ppEnsureUnlocked_();
    var idx = ppFind_(partners, id);
    if (idx < 0) ppFail_('Partner not found.', 'NOT_FOUND');
    ppSheet_().deleteRow(idx + 2);
    return { partners: ppReadRows_(ppSheet_()).rows.map(ppOut_) };
  } finally {
    if (lock) lock.releaseLock();
  }
}
function ppIsBroker_(user, role) {
  user = user || {};
  if (role === 'admin' || user.role === 'admin' || user.owner === true || user.owner === '1') return true;
  if (typeof hasRole_ === 'function' && (hasRole_(user, 'admin') || hasRole_(user, 'broker'))) return true;
  var roles = String(user.roles || user.role || '').toLowerCase();
  return /(^|[\s,])(admin|broker)([\s,]|$)/.test(roles);
}
function ppRequireUser_(ctx) {
  if (!ctx || !ctx.user) ppFail_('Please sign in again.', 'AUTH');
  return ctx.user;
}
function ppRequireBroker_(ctx) {
  ppRequireUser_(ctx);
  if (!ppIsBroker_(ctx.user, ctx.role)) ppFail_('Only a broker can change preferred partners.', 'FORBIDDEN');
}
function ppAuthToken_(token) {
  token = ppText_(token);
  if (!token) ppFail_('Please sign in again.', 'AUTH');
  if (typeof authenticate_ !== 'function') ppFail_('Please sign in again.', 'AUTH');
  var user = authenticate_(token);
  if (!user) ppFail_('Please sign in again.', 'AUTH');
  return user;
}
function ppHandle_(action, body, user, role) {
  var ctx = { user: user, role: role || (user && user.role) || '', body: body || {} };
  if (action === 'getPreferredPartners') {
    ppRequireUser_(ctx);
    return { partners: ppList_() };
  }
  if (action === 'savePreferredPartner') {
    ppRequireBroker_(ctx);
    return ppSave_(ctx.body);
  }
  if (action === 'deletePreferredPartner') {
    ppRequireBroker_(ctx);
    return ppDelete_(ctx.body);
  }
  ppFail_('Unknown action.', 'BAD_REQUEST');
}
function ppJson_(obj) {
  var text = JSON.stringify(obj);
  if (typeof ContentService === 'undefined') return { getContent: function () { return text; }, s: text };
  var out = ContentService.createTextOutput(text);
  if (out.setMimeType && ContentService.MimeType) out.setMimeType(ContentService.MimeType.JSON);
  return out;
}
function ppPublic_(data) {
  var out = { ok: true, data: data };
  if (data && data.partners) out.partners = data.partners;
  if (data && data.partner) out.partner = data.partner;
  return out;
}

(function () {
  if (typeof ACTIONS !== 'undefined') {
    ACTIONS.getPreferredPartners = function (ctx) { return ppHandle_('getPreferredPartners', ctx.body, ctx.user, ctx.role); };
    ACTIONS.savePreferredPartner = function (ctx) { return ppHandle_('savePreferredPartner', ctx.body, ctx.user, ctx.role); };
    ACTIONS.deletePreferredPartner = function (ctx) { return ppHandle_('deletePreferredPartner', ctx.body, ctx.user, ctx.role); };
    if (typeof READ_ACTIONS !== 'undefined') READ_ACTIONS.getPreferredPartners = true;
  }

  if (typeof doGet === 'function') {
    var baseGet = doGet;
    doGet = function (e) {
      var p = (e && e.parameter) || {};
      var action = String(p.action || '');
      if (!PP_ACTIONS[action]) return baseGet(e);
      try {
        var user = ppAuthToken_(p.token);
        var body = { id: p.id, partner: p.partner };
        if (typeof p.partner === 'string' && p.partner) {
          try { body.partner = JSON.parse(p.partner); } catch (err) { body.partner = p.partner; }
        }
        return ppJson_(ppPublic_(ppHandle_(action, body, user, user.role)));
      } catch (err) {
        return ppJson_({ ok: false, error: String(err && err.message || 'Something went wrong.'), code: err && err.code || 'ERR' });
      }
    };
  }

  if (typeof doPost === 'function') {
    var basePost = doPost;
    doPost = function (e) {
      var res = basePost(e);
      try {
        var raw = (e && e.postData && e.postData.contents) || '';
        var body = raw ? JSON.parse(raw) : {};
        if (!PP_ACTIONS[String(body.action || '')]) return res;
        var text = res && typeof res.getContent === 'function' ? res.getContent() : (res && res.s) || '';
        var parsed = JSON.parse(text);
        if (parsed && parsed.ok && parsed.data) {
          if (parsed.data.partners) parsed.partners = parsed.data.partners;
          if (parsed.data.partner) parsed.partner = parsed.data.partner;
          return ppJson_(parsed);
        }
        return res;
      } catch (err) {
        return res;
      }
    };
  }
})();

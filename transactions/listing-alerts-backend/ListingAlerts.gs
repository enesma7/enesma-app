/**
 * ENESMA Buyer Listing Alerts. NEW FILE. Do not paste over Code.gs, Crm.gs, or Messaging.gs.
 * Paste listing-alerts-logic.js first as ListingAlertsLogic.gs (it sets TCListingAlerts).
 * Do not deploy until the Platform v2 hold lifts.
 *
 * Actions: getListingAlerts, saveListingAlert, deleteListingAlert, toggleListingAlert,
 * searchListingAlertMatches, previewListingAlert, runListingAlertsBatch, listingAlertUnsubscribe.
 */
var LA_TABLES_ = {
  CRM_Listing_Alerts: ['id', 'ownerId', 'clientId', 'filters', 'frequency', 'sendTime', 'expirationDate', 'emailOn', 'smsOn', 'active', 'lastSentAt', 'lastSentMlsIds', 'unsubToken', 'createdAt', 'updatedAt', 'workspace']
};

function listingAlertsFeatures_() { return ['crm_listing_alerts']; }

function laNow_() { return typeof nowIso_ === 'function' ? nowIso_() : new Date().toISOString(); }
function laId_(p) { return typeof newId_ === 'function' ? newId_(p) : p + new Date().getTime().toString(36); }
function laOn_(v) { return v === true || v === '1' || v === 1; }
function laBit_(v) { return v ? '1' : ''; }
function laLogic_() {
  if (typeof TCListingAlerts === 'undefined') fail_('Paste ListingAlertsLogic.gs before ListingAlerts.gs.');
  return TCListingAlerts;
}
function laReady_() {
  laLogic_();
  if (typeof TABLES !== 'undefined') Object.keys(LA_TABLES_).forEach(function (n) { if (!TABLES[n]) TABLES[n] = LA_TABLES_[n]; });
  if (typeof JSON_COLS !== 'undefined') { JSON_COLS.filters = true; JSON_COLS.lastSentMlsIds = true; }
  var ss = ss_(), name;
  for (name in LA_TABLES_) if (LA_TABLES_.hasOwnProperty(name)) laSheet_(ss, name);
  if (typeof CTX !== 'undefined' && CTX && CTX.cache) Object.keys(LA_TABLES_).forEach(function (n) { delete CTX.cache[n]; });
  laInstall_();
}
function laSheet_(ss, name) {
  var cols = LA_TABLES_[name], sh = ss.getSheetByName(name);
  if (!sh) {
    sh = ss.insertSheet(name);
    if (sh.getMaxColumns() < cols.length) sh.insertColumnsAfter(sh.getMaxColumns(), cols.length - sh.getMaxColumns());
    sh.getRange(1, 1, sh.getMaxRows(), cols.length).setNumberFormat('@');
    sh.getRange(1, 1, 1, cols.length).setValues([cols]).setFontWeight('bold');
    sh.setFrozenRows(1);
    return;
  }
  var last = Math.max(sh.getLastColumn(), 1);
  var head = sh.getRange(1, 1, 1, last).getValues()[0].map(function (x) { return String(x || ''); });
  cols.forEach(function (c) {
    if (head.indexOf(c) < 0) {
      sh.insertColumnsAfter(sh.getLastColumn(), 1);
      sh.getRange(1, sh.getLastColumn()).setValue(c).setFontWeight('bold');
    }
  });
}
function laRows_() { return typeof all_ === 'function' ? all_('CRM_Listing_Alerts') : []; }
function laAdmin_(ctx) {
  if (typeof crmIsAdmin_ === 'function') return crmIsAdmin_(ctx);
  var u = ctx && ctx.user;
  return !!(u && (u.role === 'admin' || u.owner === true || u.owner === '1'));
}
function laClient_(id) { return typeof get_ === 'function' ? get_('CRM_Clients', id) : null; }
function laOwns_(ctx, row) {
  if (!row) return false;
  if (laAdmin_(ctx)) return true;
  return row.ownerId === ctx.user.id;
}
function laAgent_(user) {
  var u = user || {};
  var name = String(u.name || ((u.firstName || '') + ' ' + (u.lastName || ''))).trim();
  var photo = '';
  if (typeof msgSigPub_ === 'function') {
    try {
      var sig = msgSigPub_(u.id);
      photo = (sig && sig.email && (sig.email.imageUrl || sig.email.photoUrl)) || '';
    } catch (e) { }
  }
  return {
    id: u.id, name: name, firstName: u.firstName || '', lastName: u.lastName || '',
    phone: u.phone || '', email: u.email || '', dre: u.dre || '', photoUrl: photo
  };
}
function laConnectors_(userId) {
  var email = typeof msgConn_ === 'function' ? msgConn_(userId, 'email') : null;
  var twilio = typeof msgConn_ === 'function' ? msgConn_(userId, 'twilio') : null;
  var emailOn = !!(email && typeof msgOn_ === 'function' && msgOn_(email.enabled) && email.sender);
  var twOn = !!(twilio && typeof msgOn_ === 'function' && msgOn_(twilio.enabled) && twilio.sender);
  return { email: emailOn, twilio: twOn, emailSender: emailOn ? email.sender : '', twilioSender: twOn ? twilio.sender : '' };
}
function laPub_(row) {
  var L = laLogic_();
  var c = laClient_(row.clientId) || {};
  var filters = row.filters;
  if (typeof filters === 'string') { try { filters = JSON.parse(filters); } catch (e) { filters = {}; } }
  var sent = row.lastSentMlsIds;
  if (typeof sent === 'string') { try { sent = JSON.parse(sent); } catch (e2) { sent = {}; } }
  return {
    id: row.id, ownerId: row.ownerId, clientId: row.clientId,
    clientName: String(((c.firstName || '') + ' ' + (c.lastName || '')).trim()),
    clientFirstName: c.firstName || '',
    filters: L.normFilters(filters),
    frequency: row.frequency, sendTime: row.sendTime, expirationDate: row.expirationDate || '',
    emailOn: laOn_(row.emailOn), smsOn: laOn_(row.smsOn), active: laOn_(row.active),
    lastSentAt: row.lastSentAt || '', lastSentMlsIds: sent || {},
    createdAt: row.createdAt, updatedAt: row.updatedAt
  };
}
function laBuyers_(ctx) {
  var wsMatch = typeof crmWsMatch_ === 'function' ? crmWsMatch_ : function () { return true; };
  return all_('CRM_Clients').filter(function (c) {
    if (c.deleted === '1' || !wsMatch(c)) return false;
    if (!laAdmin_(ctx) && c.ownerId !== ctx.user.id) return false;
    return String(c.type || '').toLowerCase() === 'buyer';
  }).map(function (c) {
    return { id: c.id, firstName: c.firstName, lastName: c.lastName, email: c.email, phone: c.phone, ownerId: c.ownerId };
  });
}
function laFetchJson_(url) {
  var res = UrlFetchApp.fetch(url, { muteHttpExceptions: true, followRedirects: true });
  if (res.getResponseCode() >= 300) fail_('CRMLS listings could not be loaded.', 'UPSTREAM');
  try { return JSON.parse(res.getContentText() || '{}'); } catch (e) { fail_('CRMLS listings could not be loaded.', 'UPSTREAM'); }
}
function laSearchIdx_(filters) {
  var L = laLogic_();
  var queries = L.workerQueries(filters);
  var packs = [];
  queries.forEach(function (q) {
    var skip = 0, n;
    for (n = 0; n < 3; n++) {
      var data = laFetchJson_(L.idxSearchUrl(q, skip));
      packs.push(data);
      var rows = data.listings || [];
      if (rows.length < 40) break;
      skip += 40;
    }
  });
  return L.mergeListings(packs, filters);
}
function laUnsubUrl_(row) {
  var base = '';
  try { base = ScriptApp.getService().getUrl(); } catch (e) { base = ''; }
  if (!base) base = 'https://app.enesmarealty.com/transactions/';
  return base + (base.indexOf('?') >= 0 ? '&' : '?') + 'action=listingAlertUnsubscribe&id=' + encodeURIComponent(row.id) + '&token=' + encodeURIComponent(row.unsubToken || '');
}
function laNote_(ctx, client, text) {
  if (typeof crmAddNoteRow_ === 'function') crmAddNoteRow_(ctx, client, text);
}
function laDeleteRow_(id) {
  var sh = ss_().getSheetByName('CRM_Listing_Alerts');
  if (!sh) return;
  var values = sh.getDataRange().getValues();
  var i;
  for (i = values.length - 1; i >= 1; i--) {
    if (String(values[i][0]) === String(id)) sh.deleteRow(i + 1);
  }
  if (typeof CTX !== 'undefined' && CTX && CTX.cache) delete CTX.cache.CRM_Listing_Alerts;
}

function laGet_(ctx) {
  laReady_();
  var b = ctx.body || {};
  var rows = laRows_().filter(function (r) { return laOwns_(ctx, r); });
  if (b.clientId) rows = rows.filter(function (r) { return r.clientId === b.clientId; });
  if (typeof crmWsMatch_ === 'function') rows = rows.filter(function (r) { return crmWsMatch_(r); });
  return { alerts: rows.map(laPub_), buyers: laBuyers_(ctx), connectors: laConnectors_(ctx.user.id), agent: laAgent_(ctx.user) };
}
function laSave_(ctx) {
  laReady_();
  var L = laLogic_();
  var src = (ctx.body && ctx.body.alert) || ctx.body || {};
  var client = laClient_(src.clientId);
  if (!client || client.deleted === '1') fail_('Choose a buyer.');
  if (!laAdmin_(ctx) && client.ownerId !== ctx.user.id) fail_('Choose a buyer.');
  if (String(client.type || '').toLowerCase() !== 'buyer') fail_('Listing Alerts are for buyers.');
  var conn = laConnectors_(ctx.user.id);
  var emailOn = !!src.emailOn, smsOn = !!src.smsOn;
  if (emailOn && !conn.email) fail_('Connect Your Email Connector First.');
  if (smsOn && !conn.twilio) fail_('Connect Twilio First.');
  if (!emailOn && !smsOn) fail_('Choose Email, Text, or both.');
  var filters = L.normFilters(src.filters);
  if (!filters.area) fail_('Enter a City, ZIP, or Area.');
  var row = src.id ? get_('CRM_Listing_Alerts', src.id) : null;
  if (src.id && (!row || !laOwns_(ctx, row))) fail_('Listing Alert not found.', 'NOT_FOUND');
  var stamp = {
    clientId: client.id,
    filters: filters,
    frequency: L.FREQS.indexOf(src.frequency) >= 0 ? src.frequency : 'Daily',
    sendTime: L.sendTimeValue(src.sendTime),
    expirationDate: String(src.expirationDate || '').slice(0, 10),
    emailOn: laBit_(emailOn),
    smsOn: laBit_(smsOn),
    active: laBit_(src.active !== false && src.active !== '0'),
    updatedAt: laNow_()
  };
  if (typeof crmWsStamp_ === 'function') crmWsStamp_(stamp);
  if (!row) {
    stamp.id = laId_('LA');
    stamp.ownerId = client.ownerId || ctx.user.id;
    stamp.createdAt = stamp.updatedAt;
    stamp.lastSentAt = '';
    stamp.lastSentMlsIds = {};
    stamp.unsubToken = Utilities.getUuid();
    insert_('CRM_Listing_Alerts', stamp);
    row = stamp;
  } else {
    update_('CRM_Listing_Alerts', row, stamp);
    row = get_('CRM_Listing_Alerts', row.id);
  }
  return { alert: laPub_(row) };
}
function laDelete_(ctx) {
  laReady_();
  var row = get_('CRM_Listing_Alerts', String((ctx.body && ctx.body.id) || ''));
  if (!row || !laOwns_(ctx, row)) fail_('Listing Alert not found.', 'NOT_FOUND');
  laDeleteRow_(row.id);
  return { ok: true, id: row.id };
}
function laToggle_(ctx) {
  laReady_();
  var row = get_('CRM_Listing_Alerts', String((ctx.body && ctx.body.id) || ''));
  if (!row || !laOwns_(ctx, row)) fail_('Listing Alert not found.', 'NOT_FOUND');
  var on = ctx.body.active === true || ctx.body.active === '1' || ctx.body.active === 1;
  if (ctx.body.active === false || ctx.body.active === '0' || ctx.body.active === 0) on = false;
  update_('CRM_Listing_Alerts', row, { active: laBit_(on), updatedAt: laNow_() });
  return { alert: laPub_(get_('CRM_Listing_Alerts', row.id)) };
}
function laSearch_(ctx) {
  laReady_();
  var filters = laLogic_().normFilters((ctx.body && ctx.body.filters) || ctx.body);
  return { listings: laSearchIdx_(filters), filters: filters };
}
function laPreview_(ctx) {
  laReady_();
  var L = laLogic_();
  var src = (ctx.body && ctx.body.alert) || ctx.body || {};
  var client = src.clientId ? laClient_(src.clientId) : null;
  var listings = src.listings || [];
  if (!listings.length) listings = laSearchIdx_(src.filters).slice(0, 4);
  var agent = laAgent_(ctx.user);
  var opts = {
    buyerFirstName: (client && client.firstName) || src.buyerFirstName || '',
    listings: listings.slice(0, 8),
    count: listings.length,
    filters: src.filters || {},
    agent: agent,
    unsubscribeUrl: 'https://app.enesmarealty.com/transactions/'
  };
  var html = L.emailHtml(opts);
  var sms = L.smsText(opts);
  L.assertNoLeak(html); L.assertNoLeak(sms);
  return { html: html, sms: sms, subject: L.emailSubject(opts), listUrl: L.listUrl(opts.filters, agent), mapUrl: L.mapUrl(opts.filters, agent) };
}
function laUnsub_(ctx) {
  laReady_();
  var b = ctx.body || {};
  var row = get_('CRM_Listing_Alerts', String(b.id || b.alertId || ''));
  if (!row || String(row.unsubToken || '') !== String(b.token || '')) fail_('This unsubscribe link is not valid.');
  update_('CRM_Listing_Alerts', row, { active: '', emailOn: '', smsOn: '', updatedAt: laNow_() });
  var client = laClient_(row.clientId);
  if (client) laNote_({ user: { id: row.ownerId } }, client, 'Listing Alert unsubscribed.');
  return { ok: true };
}

function laSendOne_(row, now) {
  var L = laLogic_();
  var client = laClient_(row.clientId);
  if (!client || client.deleted === '1') return { skipped: true };
  var owner = typeof get_ === 'function' ? get_('Users', row.ownerId) : null;
  if (!owner) return { skipped: true };
  var filters = row.filters;
  if (typeof filters === 'string') { try { filters = JSON.parse(filters); } catch (e) { filters = {}; } }
  var listings = laSearchIdx_(filters);
  var fresh = L.newOrDrop(listings, row.lastSentMlsIds);
  if (!fresh.length) {
    update_('CRM_Listing_Alerts', row, { lastSentMlsIds: L.nextSentMap(listings, row.lastSentMlsIds), updatedAt: laNow_() });
    return { skipped: true, reason: 'nonew' };
  }
  var agent = laAgent_(owner);
  var opts = {
    buyerFirstName: client.firstName || '',
    listings: fresh.slice(0, 8),
    count: fresh.length,
    filters: filters,
    agent: agent,
    unsubscribeUrl: laUnsubUrl_(row)
  };
  var html = L.emailHtml(opts), text = L.emailText(opts), sms = L.smsText(opts);
  L.assertNoLeak(html); L.assertNoLeak(sms);
  var ctx = { user: owner, body: {} };
  var sentEmail = false, sentSms = false;
  if (laOn_(row.emailOn)) {
    var em = typeof msgConn_ === 'function' ? msgConn_(owner.id, 'email') : null;
    if (!em || !msgOn_(em.enabled)) fail_('Connect Your Email Connector First.');
    var secret = typeof msgSecret_ === 'function' ? msgSecret_(em) : '';
    msgRelaySend_(em, secret, { to: client.email, from: em.sender, fromName: agent.name, subject: L.emailSubject(opts), text: text, html: html });
    sentEmail = true;
  }
  if (laOn_(row.smsOn)) {
    var tw = typeof msgConn_ === 'function' ? msgConn_(owner.id, 'twilio') : null;
    if (!tw || !msgOn_(tw.enabled)) fail_('Connect Twilio First.');
    var tok = typeof msgSecret_ === 'function' ? msgSecret_(tw) : '';
    var to = typeof msgE164_ === 'function' ? msgE164_(client.phone) : client.phone;
    msgTwilioSend_(tw, tok, to, sms);
    sentSms = true;
  }
  update_('CRM_Listing_Alerts', row, {
    lastSentAt: now || laNow_(),
    lastSentMlsIds: L.nextSentMap(listings, row.lastSentMlsIds),
    updatedAt: laNow_()
  });
  var bits = [];
  if (sentEmail) bits.push('Email');
  if (sentSms) bits.push('Text');
  laNote_(ctx, client, 'Listing Alert sent (' + bits.join(' + ') + '): ' + fresh.length + ' homes in ' + L.areaLabel(filters) + '.');
  return { sent: true, count: fresh.length, email: sentEmail, sms: sentSms };
}

function runListingAlertsBatch(opt) {
  laReady_();
  var L = laLogic_();
  var now = (opt && opt.now) || new Date();
  var sent = 0, paused = 0, skipped = 0;
  laRows_().forEach(function (row) {
    try {
      if (L.expired(row, now)) {
        if (laOn_(row.active)) { update_('CRM_Listing_Alerts', row, { active: '', updatedAt: laNow_() }); paused++; }
        return;
      }
      if (!laOn_(row.active)) { skipped++; return; }
      if (!L.inSendWindow(row, now) || !L.dueByFrequency(row, now)) { skipped++; return; }
      var r = laSendOne_(row, typeof now === 'string' ? now : laNow_());
      if (r && r.sent) sent++; else skipped++;
    } catch (e) {
      console.error(e);
      skipped++;
    }
  });
  return { ok: true, sent: sent, paused: paused, skipped: skipped };
}
function listingAlertsInstallTrigger() {
  var have = ScriptApp.getProjectTriggers().some(function (t) { return t.getHandlerFunction() === 'runListingAlertsBatch'; });
  if (!have) ScriptApp.newTrigger('runListingAlertsBatch').timeBased().everyMinutes(15).create();
  Logger.log('runListingAlertsBatch runs every 15 minutes. Instant alerts send on each run. Daily, Every 3 Days, and Weekly alerts send in the 9:00 AM PT or 5:00 PM PT hour.');
  return { ok: true, created: !have };
}

function laInstall_() {
  if (laInstall_.done) return;
  laInstall_.done = true;
  if (typeof CRM_ACTIONS !== 'undefined') {
    CRM_ACTIONS.getListingAlerts = function (ctx) { return laGet_(ctx); };
    CRM_ACTIONS.saveListingAlert = function (ctx) { return laSave_(ctx); };
    CRM_ACTIONS.deleteListingAlert = function (ctx) { return laDelete_(ctx); };
    CRM_ACTIONS.toggleListingAlert = function (ctx) { return laToggle_(ctx); };
    CRM_ACTIONS.searchListingAlertMatches = function (ctx) { return laSearch_(ctx); };
    CRM_ACTIONS.previewListingAlert = function (ctx) { return laPreview_(ctx); };
    CRM_ACTIONS.runListingAlertsBatch = function (ctx) { return runListingAlertsBatch(ctx.body || {}); };
    if (typeof CRM_READ_ACTIONS !== 'undefined') {
      CRM_READ_ACTIONS.getListingAlerts = true;
      CRM_READ_ACTIONS.searchListingAlertMatches = true;
      CRM_READ_ACTIONS.previewListingAlert = true;
    }
  }
  if (typeof MSG_ACTIONS !== 'undefined') MSG_ACTIONS.listingAlertUnsubscribe = function (ctx) { return laUnsub_(ctx); };
  if (typeof ACTIONS !== 'undefined') ACTIONS.listingAlertUnsubscribe = function (ctx) { return laUnsub_(ctx); };
  if (typeof ACTIONS !== 'undefined' && ACTIONS.ping && !ACTIONS.ping._listingAlerts) {
    var ping = ACTIONS.ping;
    ACTIONS.ping = function () { var r = ping(); r.features = (r.features || []).concat(listingAlertsFeatures_()); return r; };
    ACTIONS.ping._listingAlerts = 1;
  }
}

(function laBoot_() {
  try { if (typeof CRM_ACTIONS !== 'undefined') laInstall_(); } catch (e) { }
})();

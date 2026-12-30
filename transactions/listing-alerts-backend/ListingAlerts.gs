/**
 * ENESMA Buyer Listing Alerts. NEW FILE. Do not paste over Code.gs, Crm.gs, or Messaging.gs.
 * Paste listing-alerts-logic.js first as ListingAlertsLogic.gs (it sets TCListingAlerts).
 * Do not deploy until the Platform v2 hold lifts.
 *
 * Actions: getListingAlerts, saveListingAlert, deleteListingAlert, toggleListingAlert,
 * searchListingAlertMatches, previewListingAlert, runListingAlertsBatch, listingAlertUnsubscribe.
 */
var LA_TABLES_ = {
  CRM_Listing_Alerts: ['id', 'ownerId', 'clientId', 'filters', 'frequency', 'sendTime', 'expirationDate', 'emailOn', 'smsOn', 'active', 'lastSentAt', 'lastSentMlsIds', 'lastSentListings', 'unsubToken', 'createdAt', 'updatedAt', 'workspace'],
  CRM_Listing_Favorites: ['id', 'alertId', 'buyerId', 'buyerName', 'buyerEmail', 'agentId', 'agentEmail', 'agentSlug', 'mlsId', 'address', 'price', 'listingUrl', 'photoUrl', 'createdAt'],
  CRM_Listing_Alert_Notices: ['id', 'agentId', 'favoriteId', 'buyerId', 'text', 'listingUrl', 'read', 'createdAt'],
  CRM_Listing_Alert_Sends: ['id', 'alertId', 'ownerId', 'clientId', 'buyerName', 'channel', 'sentAt', 'listingIds', 'listingCount', 'status', 'openedAt', 'openCount', 'clickedAt', 'clickCount', 'twilioStatus', 'extId']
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
  if (typeof JSON_COLS !== 'undefined') { JSON_COLS.filters = true; JSON_COLS.lastSentMlsIds = true; JSON_COLS.lastSentListings = true; JSON_COLS.listingIds = true; }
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
  var sentListings = row.lastSentListings;
  if (typeof sentListings === 'string') { try { sentListings = JSON.parse(sentListings); } catch (e3) { sentListings = {}; } }
  return {
    id: row.id, ownerId: row.ownerId, clientId: row.clientId,
    clientName: String(((c.firstName || '') + ' ' + (c.lastName || '')).trim()),
    clientFirstName: c.firstName || '',
    filters: L.normFilters(filters),
    frequency: row.frequency, sendTime: row.sendTime, expirationDate: row.expirationDate || '',
    emailOn: laOn_(row.emailOn), smsOn: laOn_(row.smsOn), active: laOn_(row.active),
    lastSentAt: row.lastSentAt || '', lastSentMlsIds: sent || {}, lastSentListings: sentListings || {},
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
function laLookupListing_(mlsId) {
  try {
    var res = UrlFetchApp.fetch(laLogic_().idxListingUrl(mlsId), { muteHttpExceptions: true, followRedirects: true });
    if (res.getResponseCode() >= 300) return null;
    var pack = JSON.parse(res.getContentText() || '{}');
    return pack && pack.listing ? pack.listing : null;
  } catch (e) { return null; }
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
function laTrackBase_() {
  var base = '';
  try { base = ScriptApp.getService().getUrl(); } catch (e) { base = ''; }
  return base || 'https://app.enesmarealty.com/transactions/';
}
function laTokenOk_(alert, token) {
  return laLogic_().tokenOk(alert && alert.unsubToken, token);
}
function laRequireAlertToken_(alert, token, msg) {
  if (!alert || !laTokenOk_(alert, token)) fail_(msg || 'This link is not valid.');
  return alert;
}
function laEnsureUnsubToken_(row) {
  if (row && row.unsubToken) return row;
  var tok = Utilities.getUuid();
  if (row && row.id) update_('CRM_Listing_Alerts', row, { unsubToken: tok });
  if (row) row.unsubToken = tok;
  return row;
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

function laFavRows_() { return typeof all_ === 'function' ? all_('CRM_Listing_Favorites') : []; }
function laNoticeRows_() { return typeof all_ === 'function' ? all_('CRM_Listing_Alert_Notices') : []; }
function laFavPub_(row) {
  return {
    id: row.id, alertId: row.alertId, buyerId: row.buyerId, buyerName: row.buyerName, buyerEmail: row.buyerEmail,
    agentId: row.agentId, agentEmail: row.agentEmail, agentSlug: row.agentSlug, mlsId: row.mlsId,
    address: row.address, price: Number(row.price) || 0, listingUrl: row.listingUrl, photoUrl: row.photoUrl || '', createdAt: row.createdAt
  };
}
function laNoticePub_(row) {
  return { id: row.id, agentId: row.agentId, favoriteId: row.favoriteId, buyerId: row.buyerId, text: row.text, listingUrl: row.listingUrl, read: laOn_(row.read), createdAt: row.createdAt };
}
function laFavsFor_(ctx, clientId) {
  return laFavRows_().filter(function (f) {
    if (clientId && f.buyerId !== clientId) return false;
    return laAdmin_(ctx) || f.agentId === ctx.user.id;
  }).map(laFavPub_);
}
function laNoticesFor_(ctx) {
  return laNoticeRows_().filter(function (n) { return laAdmin_(ctx) || n.agentId === ctx.user.id; }).map(laNoticePub_);
}
function laGet_(ctx) {
  laReady_();
  var b = ctx.body || {};
  var rows = laRows_().filter(function (r) { return laOwns_(ctx, r); });
  if (b.clientId) rows = rows.filter(function (r) { return r.clientId === b.clientId; });
  if (typeof crmWsMatch_ === 'function') rows = rows.filter(function (r) { return crmWsMatch_(r); });
  var notices = laNoticesFor_(ctx);
  var ownerId = laAdmin_(ctx) && b.agentId ? String(b.agentId) : ctx.user.id;
  rows = rows.filter(function (r) { return r.ownerId === ownerId; });
  var sends = laSendRows_().filter(function (s) { return s.ownerId === ownerId && (!b.clientId || s.clientId === b.clientId); }).map(laSendPub_).sort(function (a, c) { return String(c.sentAt).localeCompare(String(a.sentAt)); });
  var favs = laFavsFor_(ctx, b.clientId).filter(function (f) { return f.agentId === ownerId; });
  var alerts = rows.map(function (row) {
    var out = laPub_(row);
    var sig = laLogic_().hotBuyerSignal(row.clientId, favs, sends, new Date());
    out.hot = sig.hot; out.hotHearts = sig.hearts; out.hotClicks = sig.clicks; out.hotTip = sig.tip;
    return out;
  });
  return { alerts: alerts, buyers: laBuyers_(ctx), connectors: laConnectors_(ctx.user.id), agent: laAgent_(ctx.user), favorites: favs, notices: notices, unread: notices.filter(function (n) { return !n.read; }).length, sends: sends, stats: laStats_(ownerId), agents: laAgents_(), me: ctx.user.id, admin: laAdmin_(ctx), agentId: ownerId };
}
function laNormPhone_(v) { return String(v || '').replace(/\D/g, ''); }
function laFindClient_(ownerId, email, phone) {
  var em = String(email || '').trim().toLowerCase();
  var ph = laNormPhone_(phone);
  return all_('CRM_Clients').filter(function (c) {
    if (c.deleted === '1' || c.ownerId !== ownerId) return false;
    var ce = String(c.email || '').trim().toLowerCase();
    var cp = laNormPhone_(c.phone);
    return (em && ce === em) || (ph && cp && cp === ph);
  })[0] || null;
}
function laCaptureLead_(ctx, source) {
  laReady_();
  var b = ctx.body || {};
  var ownerId = String(b.agentId || (ctx.user && ctx.user.id) || '');
  if (!ownerId) fail_('Choose an agent.');
  var first = String(b.firstName || '').trim();
  var last = String(b.lastName || '').trim();
  if (!first && !last) fail_('Enter a first or last name.');
  var email = String(b.email || '').trim();
  var phone = String(b.phone || '').trim();
  var match = laFindClient_(ownerId, email, phone);
  var client = {
    firstName: first || (match && match.firstName) || '',
    lastName: last || (match && match.lastName) || '',
    phone: phone || (match && match.phone) || '',
    email: email || (match && match.email) || '',
    address: String(b.address || (match && match.address) || '').trim(),
    type: String(b.type || (match && match.type) || 'buyer'),
    status: (match && match.status) || 'New Lead',
    source: source,
    tags: match ? match.tags : '',
    groups: match ? match.groups : [],
    txnIds: match ? match.txnIds : []
  };
  if (typeof CRM_ACTIONS === 'undefined' || !CRM_ACTIONS.crmSaveClient) fail_('CRM is not ready.');
  var saveCtx = { user: ctx.user || { id: ownerId, role: 'agent' }, body: match ? { id: match.id, client: client } : { ownerId: ownerId, client: client } };
  if (!ctx.user) saveCtx.user = { id: ownerId, role: 'agent', active: true };
  return CRM_ACTIONS.crmSaveClient(saveCtx);
}
function laDecorateBoot_(ctx, res) {
  if (!res || !res.clients) return res;
  var ownerId = ctx.user && ctx.user.id;
  var favs = laFavRows_().filter(function (f) { return !ownerId || f.agentId === ownerId || laAdmin_(ctx); });
  var sends = laSendRows_().filter(function (s) { return !ownerId || s.ownerId === ownerId || laAdmin_(ctx); }).map(laSendPub_);
  res.clients = res.clients.map(function (c) {
    var sig = laLogic_().hotBuyerSignal(c.id, favs, sends, new Date());
    c.hot = sig.hot; c.hotHearts = sig.hearts; c.hotClicks = sig.clicks; c.hotTip = sig.tip;
    return c;
  });
  var existing = res.clients.map(function (c) { return c.source; });
  res.sources = laLogic_().leadSourceList((res.sources || []).concat(existing));
  return res;
}
function laSendRows_() { return typeof all_ === 'function' ? all_('CRM_Listing_Alert_Sends') : []; }
function laSendPub_(row) {
  var ids = row.listingIds;
  if (typeof ids === 'string') { try { ids = JSON.parse(ids); } catch (e) { ids = String(ids).split(/[,\s]+/).filter(Boolean); } }
  return { id: row.id, alertId: row.alertId, ownerId: row.ownerId, clientId: row.clientId, buyerName: row.buyerName, channel: row.channel, sentAt: row.sentAt, listingIds: ids || [], listingCount: Number(row.listingCount) || (ids || []).length, status: row.status, openedAt: row.openedAt || '', openCount: Number(row.openCount) || 0, clickedAt: row.clickedAt || '', clickCount: Number(row.clickCount) || 0, twilioStatus: row.twilioStatus || '', extId: row.extId || '' };
}
function laStats_(ownerId) {
  var alertRows = laRows_().filter(function (a) { return a.ownerId === ownerId; });
  var sendRows = laSendRows_().filter(function (s) { return s.ownerId === ownerId; });
  var emailSends = sendRows.filter(function (s) { return s.channel === 'email'; });
  var opened = emailSends.filter(function (s) { return s.openedAt || Number(s.openCount); }).length;
  var clicks = sendRows.filter(function (s) { return s.clickedAt || Number(s.clickCount); }).length;
  return { activeAlerts: alertRows.filter(function (a) { return laOn_(a.active); }).length, alertsSent: sendRows.length, emailOpens: opened, emailOpenPct: emailSends.length ? Math.round(opened * 100 / emailSends.length) : 0, linkClicks: clicks, heartedHomes: laFavRows_().filter(function (f) { return f.agentId === ownerId; }).length };
}
function laAgents_() {
  return all_('Users').filter(function (u) { return u.active !== '0' && u.active !== false && (u.role === 'agent' || u.role === 'admin' || u.owner === '1' || u.owner === true); }).map(function (u) { return { id: u.id, name: u.name || ((u.firstName || '') + ' ' + (u.lastName || '')) }; });
}
function laTrackOpen_(ctx) {
  laReady_();
  var b = ctx.body || {};
  var row = get_('CRM_Listing_Alert_Sends', String(b.sendId || b.id || ''));
  if (!row) fail_('This open link is not valid.');
  var alert = get_('CRM_Listing_Alerts', row.alertId);
  laRequireAlertToken_(alert, b.token, 'This open link is not valid.');
  update_('CRM_Listing_Alert_Sends', row, { openCount: String((Number(row.openCount) || 0) + 1), openedAt: row.openedAt || laNow_() });
  return { ok: true };
}
function laTrackClick_(ctx) {
  laReady_();
  var b = ctx.body || {};
  var row = get_('CRM_Listing_Alert_Sends', String(b.sendId || b.id || ''));
  if (!row) fail_('This click link is not valid.');
  var alert = get_('CRM_Listing_Alerts', row.alertId);
  laRequireAlertToken_(alert, b.token, 'This click link is not valid.');
  update_('CRM_Listing_Alert_Sends', row, { clickCount: String((Number(row.clickCount) || 0) + 1), clickedAt: row.clickedAt || laNow_() });
  return { ok: true };
}
function laTwilioStatus_(ctx) {
  laReady_();
  var b = ctx.body || {};
  var sid = String(b.sendId || b.id || b.MessageSid || '');
  var row = laSendRows_().filter(function (s) { return s.id === sid || s.extId === sid; })[0];
  if (!row) fail_('This delivery update is not valid.');
  var alert = get_('CRM_Listing_Alerts', row.alertId);
  laRequireAlertToken_(alert, b.token, 'This delivery update is not valid.');
  var st = String(b.twilioStatus || b.MessageStatus || b.status || '').toLowerCase();
  var label = /fail|undeliver/.test(st) ? 'Failed' : 'Delivered';
  update_('CRM_Listing_Alert_Sends', row, { twilioStatus: label, status: label === 'Failed' ? 'failed' : 'delivered' });
  return { ok: true, twilioStatus: label };
}
function laGetFavorites_(ctx) {
  laReady_();
  var notices = laNoticesFor_(ctx);
  return { favorites: laFavsFor_(ctx, ctx.body && ctx.body.clientId), notices: notices, unread: notices.filter(function (n) { return !n.read; }).length };
}
function laMarkFavoritesRead_(ctx) {
  laReady_();
  laNoticeRows_().forEach(function (n) {
    if ((laAdmin_(ctx) || n.agentId === ctx.user.id) && !laOn_(n.read)) update_('CRM_Listing_Alert_Notices', n, { read: '1' });
  });
  return laGetFavorites_(ctx);
}
function laRecordFavorite_(ctx) {
  laReady_();
  var L = laLogic_();
  var b = ctx.body || {};
  var alertId = String(b.alertId || b.alert || '');
  var buyerId = String(b.buyerId || b.buyer || '');
  var mlsId = String(b.mlsId || b.mls || '');
  var alert = get_('CRM_Listing_Alerts', alertId);
  laRequireAlertToken_(alert, b.token, 'This favorite link is not valid.');
  if (buyerId && alert.clientId !== buyerId) fail_('This favorite link is not valid.');
  var client = laClient_(alert.clientId);
  if (!client || client.deleted === '1') fail_('This favorite link is not valid.');
  if (!mlsId) fail_('Choose a listing.');
  var existing = laFavRows_().filter(function (f) { return f.alertId === alert.id && f.buyerId === client.id && f.mlsId === mlsId; })[0];
  if (existing) return { favorite: laFavPub_(existing), duplicate: true };
  var owner = get_('Users', alert.ownerId) || { id: alert.ownerId };
  var agent = laAgent_(owner);
  var listing = null;
  try { listing = laLookupListing_(mlsId); } catch (e) { listing = null; }
  var address = String(b.address || (listing ? L.listingAddress(listing) : '') || '');
  var price = Number(b.price || (listing ? L.listingPrice(listing) : 0)) || 0;
  var listingUrl = String(b.listingUrl || L.listingUrl({ listingId: mlsId }, agent));
  var row = {
    id: laId_('LF'), alertId: alert.id, buyerId: client.id,
    buyerName: String(((client.firstName || '') + ' ' + (client.lastName || '')).trim()),
    buyerEmail: client.email || '', agentId: alert.ownerId, agentEmail: agent.email || owner.email || '',
    agentSlug: L.agentSlug(agent), mlsId: mlsId, address: address, price: price,
    listingUrl: listingUrl, createdAt: laNow_()
  };
  insert_('CRM_Listing_Favorites', row);
  var note = 'Hearted ' + (address || ('MLS ' + mlsId)) + (price ? ' · ' + L.money(price) : '') + '.';
  laNote_({ user: owner }, client, note);
  var notice = {
    id: laId_('LN'), agentId: alert.ownerId, favoriteId: row.id, buyerId: client.id,
    text: row.buyerName + ' Hearted ' + (address || ('MLS ' + mlsId)) + (price ? ' · ' + L.money(price) : ''),
    listingUrl: listingUrl, read: '', createdAt: row.createdAt
  };
  insert_('CRM_Listing_Alert_Notices', notice);
  try {
    var em = typeof msgConn_ === 'function' ? msgConn_(alert.ownerId, 'email') : null;
    if (em && typeof msgOn_ === 'function' && msgOn_(em.enabled) && em.sender && agent.email) {
      var secret = typeof msgSecret_ === 'function' ? msgSecret_(em) : '';
      var body = notice.text + '\n' + listingUrl;
      msgRelaySend_(em, secret, { to: agent.email, from: em.sender, fromName: 'ENESMA Realty', subject: 'Buyer Hearted A Property', text: body, html: '<p>' + body.replace(/\n/g, '<br>') + '</p>' });
    }
  } catch (mailErr) { console.error(mailErr); }
  return { favorite: laFavPub_(row), alerted: true };
}
function laDeleteFavoriteRow_(id) {
  var sh = ss_().getSheetByName('CRM_Listing_Favorites');
  if (!sh) return;
  var values = sh.getDataRange().getValues();
  var i;
  for (i = values.length - 1; i >= 1; i--) {
    if (String(values[i][0]) === String(id)) sh.deleteRow(i + 1);
  }
  if (typeof CTX !== 'undefined' && CTX && CTX.cache) delete CTX.cache.CRM_Listing_Favorites;
}
function laRemoveFavorite_(ctx) {
  laReady_();
  var b = ctx.body || {};
  var id = String(b.id || '');
  var alertId = String(b.alertId || b.alert || '');
  var buyerId = String(b.buyerId || b.buyer || b.clientId || '');
  var mlsId = String(b.mlsId || b.mls || '');
  var rows = laFavRows_();
  var row = null;
  if (id) row = rows.filter(function (f) { return f.id === id; })[0];
  else row = rows.filter(function (f) {
    return String(f.mlsId) === mlsId && (!alertId || f.alertId === alertId) && (!buyerId || f.buyerId === buyerId);
  })[0];
  if (!row) fail_('Favorite not found.', 'NOT_FOUND');
  if (ctx.user) {
    if (!laAdmin_(ctx) && row.agentId !== ctx.user.id) fail_('Favorite not found.', 'NOT_FOUND');
  } else {
    var alert = get_('CRM_Listing_Alerts', row.alertId);
    laRequireAlertToken_(alert, b.token, 'Favorite not found.');
    if (alertId && row.alertId !== alertId) fail_('Favorite not found.', 'NOT_FOUND');
    if (buyerId && row.buyerId !== buyerId) fail_('Favorite not found.', 'NOT_FOUND');
    if (!mlsId && !id) fail_('Favorite not found.', 'NOT_FOUND');
  }
  laDeleteFavoriteRow_(row.id);
  return { ok: true, id: row.id };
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
    stamp.lastSentListings = {};
    stamp.unsubToken = Utilities.getUuid();
    insert_('CRM_Listing_Alerts', stamp);
    row = stamp;
  } else {
    if (!row.unsubToken) stamp.unsubToken = Utilities.getUuid();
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
  var alert = (src.id || src.alertId) ? get_('CRM_Listing_Alerts', src.id || src.alertId) : null;
  if (alert) laEnsureUnsubToken_(alert);
  var opts = {
    buyerFirstName: (client && client.firstName) || src.buyerFirstName || '',
    listings: listings.slice(0, 8),
    count: listings.length,
    filters: src.filters || {},
    agent: agent,
    alertId: src.id || src.alertId || '',
    buyerId: (client && client.id) || src.clientId || '',
    token: (alert && alert.unsubToken) || '',
    sendId: src.sendId || '',
    trackBase: laTrackBase_(),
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
  laRequireAlertToken_(row, b.token, 'This unsubscribe link is not valid.');
  update_('CRM_Listing_Alerts', row, { active: '', emailOn: '', smsOn: '', updatedAt: laNow_() });
  var client = laClient_(row.clientId);
  if (client) laNote_({ user: { id: row.ownerId } }, client, 'Listing Alert unsubscribed.');
  return { ok: true };
}

function laChannelAllowed_(client, channel) {
  if (!client) return false;
  if (typeof msgExtra_ !== 'function') return true;
  var x = msgExtra_(client.id) || {};
  var on = typeof msgOn_ === 'function' ? msgOn_ : function (v) { return v === true || v === '1' || v === 1; };
  if (channel === 'email') {
    if (on(x.emailOptOut)) return false;
    if (String(x.emailConsent || '') === 'no') return false;
    return !!String(client.email || '').trim();
  }
  if (on(x.smsOptOut)) return false;
  if (String(x.smsConsent || '') !== 'yes') return false;
  return !!String(client.phone || '').trim();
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
  var prev = L.parseSentListings(row.lastSentListings, row.lastSentMlsIds);
  var seen = {};
  listings.forEach(function (listing) { seen[L.listingId(listing)] = 1; });
  Object.keys(prev).forEach(function (id) {
    if (seen[id]) return;
    var looked = laLookupListing_(id);
    if (looked) listings.push(looked);
  });
  var currentMatches = listings.filter(function (listing) { return L.matchesLocal(listing, filters); });
  var fresh = L.newOrDrop(currentMatches, row.lastSentListings, row.lastSentMlsIds);
  var nextListings = L.nextSentListings(listings, row.lastSentListings, row.lastSentMlsIds);
  var nextIds = L.parseSentMap(nextListings);
  if (!fresh.length) {
    update_('CRM_Listing_Alerts', row, { lastSentMlsIds: nextIds, lastSentListings: nextListings, updatedAt: laNow_() });
    return { skipped: true, reason: 'nonew' };
  }
  if (!(laOn_(row.emailOn) && laChannelAllowed_(client, 'email')) && !(laOn_(row.smsOn) && laChannelAllowed_(client, 'sms'))) {
    return { skipped: true, reason: 'consent' };
  }
  var agent = laAgent_(owner);
  laEnsureUnsubToken_(row);
  var listingIds = fresh.slice(0, 8).map(function (listing) { return L.listingId(listing); });
  var buyerName = String(((client.firstName || '') + ' ' + (client.lastName || '')).trim());
  var emailSendId = laOn_(row.emailOn) ? laId_('LS') : '';
  var smsSendId = laOn_(row.smsOn) ? laId_('LS') : '';
  var opts = {
    buyerFirstName: client.firstName || '',
    listings: fresh.slice(0, 8),
    count: fresh.length,
    filters: filters,
    agent: agent,
    alertId: row.id,
    buyerId: client.id,
    token: row.unsubToken || '',
    sendId: emailSendId || smsSendId,
    trackBase: laTrackBase_(),
    unsubscribeUrl: laUnsubUrl_(row)
  };
  var html = L.emailHtml(opts), text = L.emailText(opts);
  var smsOpts = {};
  Object.keys(opts).forEach(function (k) { smsOpts[k] = opts[k]; });
  smsOpts.sendId = smsSendId || opts.sendId;
  var sms = L.smsText(smsOpts);
  L.assertNoLeak(html); L.assertNoLeak(sms);
  var ctx = { user: owner, body: {} };
  var sentEmail = false, sentSms = false;
  if (laOn_(row.emailOn) && laChannelAllowed_(client, 'email')) {
    var em = typeof msgConn_ === 'function' ? msgConn_(owner.id, 'email') : null;
    if (!em || !msgOn_(em.enabled)) fail_('Connect Your Email Connector First.');
    var secret = typeof msgSecret_ === 'function' ? msgSecret_(em) : '';
    msgRelaySend_(em, secret, { to: client.email, from: em.sender, fromName: agent.name, subject: L.emailSubject(opts), text: text, html: html });
    insert_('CRM_Listing_Alert_Sends', { id: emailSendId, alertId: row.id, ownerId: row.ownerId, clientId: client.id, buyerName: buyerName, channel: 'email', sentAt: laNow_(), listingIds: listingIds, listingCount: listingIds.length, status: 'sent', openedAt: '', openCount: '', clickedAt: '', clickCount: '', twilioStatus: '', extId: '' });
    sentEmail = true;
  }
  if (laOn_(row.smsOn) && laChannelAllowed_(client, 'sms')) {
    var tw = typeof msgConn_ === 'function' ? msgConn_(owner.id, 'twilio') : null;
    if (!tw || !msgOn_(tw.enabled)) fail_('Connect Twilio First.');
    var tok = typeof msgSecret_ === 'function' ? msgSecret_(tw) : '';
    var to = typeof msgE164_ === 'function' ? msgE164_(client.phone) : client.phone;
    var sent = msgTwilioSend_(tw, tok, to, sms, L.twilioStatusUrl(smsSendId, row.unsubToken, { trackBase: laTrackBase_() }));
    insert_('CRM_Listing_Alert_Sends', { id: smsSendId, alertId: row.id, ownerId: row.ownerId, clientId: client.id, buyerName: buyerName, channel: 'sms', sentAt: laNow_(), listingIds: listingIds, listingCount: listingIds.length, status: 'sent', openedAt: '', openCount: '', clickedAt: '', clickCount: '', twilioStatus: '', extId: (sent && sent.sid) || '' });
    sentSms = true;
  }
  update_('CRM_Listing_Alerts', row, {
    lastSentAt: now || laNow_(),
    lastSentMlsIds: nextIds,
    lastSentListings: nextListings,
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
    CRM_ACTIONS.captureWebsiteLead = function (ctx) { return laCaptureLead_(ctx, 'Website'); };
    CRM_ACTIONS.captureSoldLead = function (ctx) { return laCaptureLead_(ctx, 'SOLD.com'); };
    CRM_ACTIONS.captureOpenHouseLead = function (ctx) { return laCaptureLead_(ctx, 'Open House'); };
    if (CRM_ACTIONS.crmBoot && !CRM_ACTIONS.crmBoot._listingAlertsHot) {
      var boot = CRM_ACTIONS.crmBoot;
      CRM_ACTIONS.crmBoot = function (ctx) { return laDecorateBoot_(ctx, boot(ctx)); };
      CRM_ACTIONS.crmBoot._listingAlertsHot = 1;
    }
    if (CRM_ACTIONS.crmGetClient && !CRM_ACTIONS.crmGetClient._listingAlertsHot) {
      var getc = CRM_ACTIONS.crmGetClient;
      CRM_ACTIONS.crmGetClient = function (ctx) {
        var res = getc(ctx);
        if (res && res.client) {
          var favs = laFavRows_().filter(function (f) { return f.buyerId === res.client.id; });
          var sends = laSendRows_().filter(function (s) { return s.clientId === res.client.id; }).map(laSendPub_);
          var sig = laLogic_().hotBuyerSignal(res.client.id, favs, sends, new Date());
          res.client.hot = sig.hot; res.client.hotHearts = sig.hearts; res.client.hotClicks = sig.clicks; res.client.hotTip = sig.tip;
        }
        return res;
      };
      CRM_ACTIONS.crmGetClient._listingAlertsHot = 1;
    }
    CRM_ACTIONS.saveListingAlert = function (ctx) { return laSave_(ctx); };
    CRM_ACTIONS.deleteListingAlert = function (ctx) { return laDelete_(ctx); };
    CRM_ACTIONS.toggleListingAlert = function (ctx) { return laToggle_(ctx); };
    CRM_ACTIONS.searchListingAlertMatches = function (ctx) { return laSearch_(ctx); };
    CRM_ACTIONS.previewListingAlert = function (ctx) { return laPreview_(ctx); };
    CRM_ACTIONS.runListingAlertsBatch = function (ctx) { return runListingAlertsBatch(ctx.body || {}); };
    CRM_ACTIONS.getListingFavorites = function (ctx) { return laGetFavorites_(ctx); };
    CRM_ACTIONS.markListingFavoritesRead = function (ctx) { return laMarkFavoritesRead_(ctx); };
    CRM_ACTIONS.removeListingFavorite = function (ctx) { return laRemoveFavorite_(ctx); };
    if (typeof PUBLIC_ACTIONS !== 'undefined') {
      PUBLIC_ACTIONS.listingAlertUnsubscribe = true;
      PUBLIC_ACTIONS.recordListingFavorite = true;
      PUBLIC_ACTIONS.removeListingFavorite = true;
      PUBLIC_ACTIONS.trackListingAlertOpen = true;
      PUBLIC_ACTIONS.trackListingAlertClick = true;
      PUBLIC_ACTIONS.listingAlertTwilioStatus = true;
      PUBLIC_ACTIONS.captureWebsiteLead = true;
      PUBLIC_ACTIONS.captureSoldLead = true;
      PUBLIC_ACTIONS.captureOpenHouseLead = true;
    }
    if (typeof ACTIONS !== 'undefined') {
      ACTIONS.trackListingAlertOpen = function (ctx) { return laTrackOpen_(ctx); };
      ACTIONS.trackListingAlertClick = function (ctx) { return laTrackClick_(ctx); };
      ACTIONS.listingAlertTwilioStatus = function (ctx) { return laTwilioStatus_(ctx); };
    }
    if (typeof CRM_READ_ACTIONS !== 'undefined') {
      CRM_READ_ACTIONS.getListingAlerts = true;
      CRM_READ_ACTIONS.searchListingAlertMatches = true;
      CRM_READ_ACTIONS.previewListingAlert = true;
      CRM_READ_ACTIONS.getListingFavorites = true;
    }
  }
  if (typeof MSG_ACTIONS !== 'undefined') {
    MSG_ACTIONS.listingAlertUnsubscribe = function (ctx) { return laUnsub_(ctx); };
    MSG_ACTIONS.recordListingFavorite = function (ctx) { return laRecordFavorite_(ctx); };
    MSG_ACTIONS.removeListingFavorite = function (ctx) { return laRemoveFavorite_(ctx); };
  }
  if (typeof ACTIONS !== 'undefined') {
    ACTIONS.listingAlertUnsubscribe = function (ctx) { return laUnsub_(ctx); };
    ACTIONS.recordListingFavorite = function (ctx) { return laRecordFavorite_(ctx); };
    ACTIONS.removeListingFavorite = function (ctx) { return laRemoveFavorite_(ctx); };
    ACTIONS.trackListingAlertOpen = function (ctx) { return laTrackOpen_(ctx); };
    ACTIONS.trackListingAlertClick = function (ctx) { return laTrackClick_(ctx); };
    ACTIONS.listingAlertTwilioStatus = function (ctx) { return laTwilioStatus_(ctx); };
    ACTIONS.captureWebsiteLead = function (ctx) { return laCaptureLead_(ctx, 'Website'); };
    ACTIONS.captureSoldLead = function (ctx) { return laCaptureLead_(ctx, 'SOLD.com'); };
    ACTIONS.captureOpenHouseLead = function (ctx) { return laCaptureLead_(ctx, 'Open House'); };
  }
  if (typeof ACTIONS !== 'undefined' && ACTIONS.ping && !ACTIONS.ping._listingAlerts) {
    var ping = ACTIONS.ping;
    ACTIONS.ping = function () { var r = ping(); r.features = (r.features || []).concat(listingAlertsFeatures_()); return r; };
    ACTIONS.ping._listingAlerts = 1;
  }
}

function laSafeDest_(url) {
  var dest = String(url || '');
  if (dest.indexOf('https://www.enesmarealty.com/') === 0) return dest;
  return 'https://www.enesmarealty.com/';
}
function laGif_() {
  var html = typeof HtmlService !== 'undefined' ? HtmlService.createHtmlOutput('<img alt="" width="1" height="1" src="data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw==">') : null;
  return html || ContentService.createTextOutput('').setMimeType(ContentService.MimeType.TEXT);
}
(function laBoot_() {
  try { if (typeof CRM_ACTIONS !== 'undefined') laInstall_(); } catch (e) { }
  if (typeof doGet === 'function' && !doGet._listingAlerts) {
    var baseGet = doGet;
    doGet = function (e) {
      var p = (e && e.parameter) || {};
      var action = String(p.action || '');
      var pub = { listingAlertUnsubscribe: 1, trackListingAlertOpen: 1, trackListingAlertClick: 1, listingAlertTwilioStatus: 1, recordListingFavorite: 1, removeListingFavorite: 1 };
      if (!pub[action]) return baseGet(e);
      try {
        laInstall_();
        var ctx = { body: p, user: null };
        if (action === 'trackListingAlertOpen') { laTrackOpen_(ctx); return laGif_(); }
        if (action === 'trackListingAlertClick') {
          laTrackClick_(ctx);
          var dest = laSafeDest_(p.url);
          return HtmlService.createHtmlOutput('<meta http-equiv="refresh" content="0;url=' + dest.replace(/"/g, '') + '"><a href="' + dest.replace(/"/g, '') + '">Continue</a>');
        }
        if (action === 'listingAlertUnsubscribe') {
          laUnsub_(ctx);
          return HtmlService.createHtmlOutput('<p>You Are Unsubscribed From This Listing Alert.</p>');
        }
        var fn = action === 'listingAlertTwilioStatus' ? laTwilioStatus_ : action === 'recordListingFavorite' ? laRecordFavorite_ : laRemoveFavorite_;
        return ContentService.createTextOutput(JSON.stringify({ ok: true, data: fn(ctx) })).setMimeType(ContentService.MimeType.JSON);
      } catch (err) {
        return ContentService.createTextOutput(JSON.stringify({ ok: false, error: String(err && err.message || 'This link is not valid.') })).setMimeType(ContentService.MimeType.JSON);
      }
    };
    doGet._listingAlerts = 1;
  }
})();

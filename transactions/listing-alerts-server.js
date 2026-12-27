/* Demo store for Buyer Listing Alerts. Apps Script mirrors these actions in listing-alerts-backend/ListingAlerts.gs. */
(function (root) {
  'use strict';
  var L = root.TCListingAlerts;
  if (!L) throw new Error('listing-alerts-logic.js must load first');

  function create(deps) {
    function fail(msg, code) { deps.Fail(msg, code); }
    function db() { return deps.db(); }
    function now() { return deps.now(); }
    function alerts() {
      var d = db();
      if (!d.listingAlerts) d.listingAlerts = [];
      return d.listingAlerts;
    }
    function favorites() {
      var d = db();
      if (!d.listingFavorites) d.listingFavorites = [];
      return d.listingFavorites;
    }
    function notices() {
      var d = db();
      if (!d.listingAlertNotices) d.listingAlertNotices = [];
      return d.listingAlertNotices;
    }
    function sends() {
      var d = db();
      if (!d.listingAlertSends) d.listingAlertSends = [];
      return d.listingAlertSends;
    }
    function seedDemo() {
      var d = db();
      if (d.listingAlertsSeeded) {
        alerts().forEach(function (a) { if (!a.unsubToken) a.unsubToken = 'demo-unsub-' + a.id; });
        return;
      }
      d.listingAlertsSeeded = true;
      if (!alerts().length) {
        alerts().push({
          id: 'LADEMO1', ownerId: 'U1', clientId: 'C1',
          filters: L.normFilters({ area: 'Riverside', minPrice: 500000, maxPrice: 900000, minBeds: 3, minBaths: 2, propertyType: 'Single Family', statuses: ['Active', 'Coming Soon'] }),
          frequency: 'Daily', sendTime: '09:00', expirationDate: '2027-06-01',
          emailOn: true, smsOn: true, active: true, lastSentAt: '2026-12-26T17:05:00.000Z',
          lastSentMlsIds: { PW26256675: 650000, SW26261016: 780000 }, lastSentListings: {},
          unsubToken: 'demo-unsub-LADEMO1',
          createdAt: '2026-12-20T18:00:00.000Z', updatedAt: '2026-12-26T17:05:00.000Z'
        });
        alerts().push({
          id: 'LADEMO2', ownerId: 'U1', clientId: 'M1',
          filters: L.normFilters({ area: 'Corona', minPrice: 600000, maxPrice: 850000, minBeds: 3, minBaths: 2, statuses: ['Active'] }),
          frequency: 'Weekly', sendTime: '17:00', expirationDate: '2027-03-15',
          emailOn: true, smsOn: false, active: false, lastSentAt: '2026-12-22T01:10:00.000Z',
          lastSentMlsIds: {}, lastSentListings: {},
          unsubToken: 'demo-unsub-LADEMO2',
          createdAt: '2026-12-18T18:00:00.000Z', updatedAt: '2026-12-22T01:10:00.000Z'
        });
      }
      if (!sends().length) {
        sends().push(
          { id: 'LS1', alertId: 'LADEMO1', ownerId: 'U1', clientId: 'C1', buyerName: 'Jordan Hale', channel: 'email', sentAt: '2026-12-26T17:04:00.000Z', listingIds: ['PW26256675', 'SW26261016', 'RS26262885'], listingCount: 3, status: 'sent', openedAt: '2026-12-26T17:22:00.000Z', openCount: 2, clickedAt: '2026-12-26T17:25:00.000Z', clickCount: 1, twilioStatus: '' },
          { id: 'LS2', alertId: 'LADEMO1', ownerId: 'U1', clientId: 'C1', buyerName: 'Jordan Hale', channel: 'sms', sentAt: '2026-12-26T17:04:10.000Z', listingIds: ['PW26256675', 'SW26261016', 'RS26262885'], listingCount: 3, status: 'delivered', openedAt: '', openCount: 0, clickedAt: '2026-12-26T17:31:00.000Z', clickCount: 1, twilioStatus: 'Delivered' },
          { id: 'LS3', alertId: 'LADEMO1', ownerId: 'U1', clientId: 'C1', buyerName: 'Jordan Hale', channel: 'email', sentAt: '2026-12-25T17:02:00.000Z', listingIds: ['IV26262735'], listingCount: 1, status: 'sent', openedAt: '2026-12-25T18:10:00.000Z', openCount: 1, clickedAt: '', clickCount: 0, twilioStatus: '' },
          { id: 'LS4', alertId: 'LADEMO2', ownerId: 'U1', clientId: 'M1', buyerName: 'Sam Sample', channel: 'email', sentAt: '2026-12-22T01:08:00.000Z', listingIds: ['OC26192861', 'IG26195915'], listingCount: 2, status: 'sent', openedAt: '', openCount: 0, clickedAt: '', clickCount: 0, twilioStatus: '' }
        );
      }
      if (!favorites().length) {
        favorites().push({
          id: 'LFDEMO1', alertId: 'LADEMO1', buyerId: 'C1', buyerName: 'Jordan Hale', buyerEmail: 'jordan.hale.sample.client@example.test',
          agentId: 'U1', agentEmail: 'admin@demo.test', agentSlug: 'enrique-esparza', mlsId: 'PW26256675',
          address: '11771 Hazeldell, Riverside', price: 650000,
          photoUrl: 'https://media.crmls.org/medias/34f8bc17-ebaa-49e3-99a6-d1acd3d02474.jpg',
          listingUrl: 'https://www.enesmarealty.com/homes/listing/?mls=PW26256675&agent=enrique-esparza&locked=1',
          createdAt: '2026-12-26T17:28:00.000Z'
        });
      }
    }
    function scopeOwner(b, u) {
      if (deps.isAdmin(u) && b && b.agentId) return String(b.agentId);
      if (deps.isAdmin(u) && (!b || b.agentId === undefined)) return u.id;
      return u.id;
    }
    function dashStats(ownerId) {
      var alertRows = alerts().filter(function (a) { return a.ownerId === ownerId; });
      var sendRows = sends().filter(function (s) { return s.ownerId === ownerId; });
      var emailSends = sendRows.filter(function (s) { return s.channel === 'email'; });
      var opened = emailSends.filter(function (s) { return s.openedAt || s.openCount; }).length;
      var clicks = sendRows.filter(function (s) { return s.clickedAt || s.clickCount; }).length;
      var favs = favorites().filter(function (f) { return f.agentId === ownerId; });
      return {
        activeAlerts: alertRows.filter(function (a) { return a.active; }).length,
        alertsSent: sendRows.length,
        emailOpens: opened,
        emailOpenPct: emailSends.length ? Math.round(opened * 100 / emailSends.length) : 0,
        linkClicks: clicks,
        heartedHomes: favs.length
      };
    }
    function clientOf(id) { return deps.getClient(id); }
    function canSeeClient(u, c) { return !!(c && deps.canSee(u, c)); }
    function alertById(id) {
      seedDemo();
      return alerts().filter(function (a) { return a.id === id; })[0] || null;
    }
    function requireAlertToken(alert, token, msg) {
      if (!alert || !L.tokenOk(alert.unsubToken, token)) fail(msg || 'This link is not valid.');
      return alert;
    }
    function ownAlert(u, id) {
      var row = alerts().filter(function (a) { return a.id === id; })[0];
      if (!row) fail('Listing Alert not found.', 'NOT_FOUND');
      if (!deps.isAdmin(u) && row.ownerId !== u.id) fail('Listing Alert not found.', 'NOT_FOUND');
      return row;
    }
    function connectors(u) {
      var st = deps.msgStore ? deps.msgStore() : { connectors: [] };
      var email = (st.connectors || []).filter(function (c) { return c.userId === u.id && c.channel === 'email' && !c.deleted && c.enabled; })[0] || null;
      var twilio = (st.connectors || []).filter(function (c) { return c.userId === u.id && c.channel === 'twilio' && !c.deleted && c.enabled; })[0] || null;
      return {
        email: !!(email && email.sender),
        twilio: !!(twilio && twilio.sender),
        emailSender: email ? email.sender : '',
        twilioSender: twilio ? twilio.sender : ''
      };
    }
    function agentOf(u) {
      return {
        id: u.id,
        name: u.name || ((u.firstName || '') + ' ' + (u.lastName || '')).trim(),
        firstName: u.firstName || '',
        lastName: u.lastName || '',
        phone: u.phone || (u.name === 'Enrique Esparza' ? '(909) 212-2994' : ''),
        email: u.email || '',
        dre: u.dre || '',
        photoUrl: (u.name === 'Enrique Esparza' || u.owner) ? 'https://app.enesmarealty.com/hub/assets/agents/enrique.jpg' : ''
      };
    }
    function pub(row) {
      var c = clientOf(row.clientId) || {};
      return {
        id: row.id, ownerId: row.ownerId, clientId: row.clientId,
        clientName: ((c.firstName || '') + ' ' + (c.lastName || '')).trim(),
        clientFirstName: c.firstName || '',
        filters: L.normFilters(row.filters),
        frequency: row.frequency, sendTime: row.sendTime, expirationDate: row.expirationDate || '',
        emailOn: !!row.emailOn, smsOn: !!row.smsOn, active: !!row.active,
        lastSentAt: row.lastSentAt || '', lastSentMlsIds: row.lastSentMlsIds || {}, lastSentListings: row.lastSentListings || {},
        createdAt: row.createdAt, updatedAt: row.updatedAt
      };
    }
    function buyers(u) {
      return deps.allClients().filter(function (c) { return canSeeClient(u, c) && String(c.type || '').toLowerCase() === 'buyer'; }).map(function (c) {
        return { id: c.id, firstName: c.firstName, lastName: c.lastName, email: c.email, phone: c.phone, ownerId: c.ownerId };
      });
    }

    function getListingAlerts(b, u) {
      seedDemo();
      var ownerId = scopeOwner(b, u);
      var list = alerts().filter(function (a) { return a.ownerId === ownerId; });
      if (b && b.clientId) list = list.filter(function (a) { return a.clientId === b.clientId; });
      var favs = favorites().filter(function (f) { return (!b || !b.clientId || f.buyerId === b.clientId) && f.agentId === ownerId; });
      var notes = notices().filter(function (n) { return n.agentId === ownerId; });
      var history = sends().filter(function (s) { return s.ownerId === ownerId && (!b || !b.clientId || s.clientId === b.clientId); }).slice().sort(function (a, c) { return String(c.sentAt).localeCompare(String(a.sentAt)); });
      var agents = (deps.users ? deps.users() : []).filter(function (x) { return (x.role === 'agent' || x.role === 'admin') && x.active; }).map(function (x) { return { id: x.id, name: x.name }; });
      var pubs = list.map(function (row) {
        var out = pub(row);
        var sig = L.hotBuyerSignal(row.clientId, favs, history, new Date());
        out.hot = sig.hot; out.hotHearts = sig.hearts; out.hotClicks = sig.clicks; out.hotTip = sig.tip;
        return out;
      });
      return { alerts: pubs, buyers: buyers(u), connectors: connectors(u), agent: agentOf(u), favorites: favs, notices: notes, unread: notes.filter(function (n) { return !n.read; }).length, sends: history, stats: dashStats(ownerId), agents: agents, me: u.id, admin: deps.isAdmin(u), agentId: ownerId };
    }
    function saveListingAlert(b, u) {
      var src = (b && b.alert) || b || {};
      var client = clientOf(src.clientId);
      if (!canSeeClient(u, client)) fail('Choose a buyer.');
      if (String(client.type || '').toLowerCase() !== 'buyer') fail('Listing Alerts are for buyers.');
      var conn = connectors(u);
      var emailOn = !!src.emailOn;
      var smsOn = !!src.smsOn;
      if (emailOn && !conn.email) fail('Connect Your Email Connector First.');
      if (smsOn && !conn.twilio) fail('Connect Twilio First.');
      if (!emailOn && !smsOn) fail('Choose Email, Text, or both.');
      var freq = L.FREQS.indexOf(src.frequency) >= 0 ? src.frequency : 'Daily';
      var sendTime = L.sendTimeValue(src.sendTime);
      var filters = L.normFilters(src.filters);
      if (!filters.area) fail('Enter a City, ZIP, or Area.');
      var row = src.id ? ownAlert(u, src.id) : null;
      if (!row) {
        row = { id: deps.nid('LA'), ownerId: client.ownerId || u.id, createdAt: now(), lastSentAt: '', lastSentMlsIds: {}, lastSentListings: {}, unsubToken: deps.nid('tok') };
        alerts().push(row);
      }
      if (!row.unsubToken) row.unsubToken = deps.nid('tok');
      row.clientId = client.id;
      row.filters = filters;
      row.frequency = freq;
      row.sendTime = sendTime;
      row.expirationDate = String(src.expirationDate || '').slice(0, 10);
      row.emailOn = emailOn;
      row.smsOn = smsOn;
      row.active = src.active !== false && src.active !== '0';
      row.updatedAt = now();
      return { alert: pub(row) };
    }
    function deleteListingAlert(b, u) {
      var row = ownAlert(u, b.id);
      var list = alerts();
      var i = list.indexOf(row);
      if (i >= 0) list.splice(i, 1);
      return { ok: true, id: b.id };
    }
    function toggleListingAlert(b, u) {
      var row = ownAlert(u, b.id);
      row.active = b.active === true || b.active === '1' || b.active === 1 || (b.active == null ? !row.active : false);
      if (b.active === false || b.active === '0' || b.active === 0) row.active = false;
      row.updatedAt = now();
      return { alert: pub(row) };
    }
    function searchListingAlertMatches(b) {
      var filters = L.normFilters((b && b.filters) || b);
      var listings = (b && b.listings) || [];
      if (listings.length) listings = L.mergeListings([{ listings: listings }], filters);
      return { listings: listings, filters: filters, queries: L.workerQueries(filters) };
    }
    function previewListingAlert(b, u) {
      var src = (b && b.alert) || b || {};
      var client = src.clientId ? clientOf(src.clientId) : null;
      var listings = (src.listings || b.listings || []).slice(0, 8);
      var agent = agentOf(u);
      var alert = (src.id || src.alertId) ? alertById(src.id || src.alertId) : null;
      var opts = {
        buyerFirstName: (client && client.firstName) || src.buyerFirstName || 'Jordan',
        listings: listings,
        count: listings.length,
        filters: src.filters || {},
        agent: agent,
        alertId: src.id || src.alertId || '',
        buyerId: (client && client.id) || src.clientId || '',
        token: (alert && alert.unsubToken) || '',
        sendId: src.sendId || '',
        unsubscribeUrl: 'https://app.enesmarealty.com/transactions/?alertUnsub=preview'
      };
      var html = L.emailHtml(opts);
      var sms = L.smsText(opts);
      L.assertNoLeak(html);
      L.assertNoLeak(sms);
      return { html: html, sms: sms, subject: L.emailSubject(opts), listUrl: L.listUrl(opts.filters, agent), mapUrl: L.mapUrl(opts.filters, agent) };
    }
    function listingAlertUnsubscribe(b) {
      seedDemo();
      var id = String((b && (b.id || b.alertId)) || '');
      var row = alerts().filter(function (a) { return a.id === id; })[0];
      requireAlertToken(row, b && b.token, 'This unsubscribe link is not valid.');
      row.active = false;
      row.emailOn = false;
      row.smsOn = false;
      row.updatedAt = now();
      return { ok: true };
    }
    function getListingFavorites(b, u) {
      var favs = favorites().filter(function (f) { return (!b || !b.clientId || f.buyerId === b.clientId) && (deps.isAdmin(u) || f.agentId === u.id); });
      var notes = notices().filter(function (n) { return deps.isAdmin(u) || n.agentId === u.id; });
      return { favorites: favs, notices: notes, unread: notes.filter(function (n) { return !n.read; }).length };
    }
    function markListingFavoritesRead(b, u) {
      notices().forEach(function (n) { if (n.agentId === u.id || deps.isAdmin(u)) n.read = true; });
      return getListingFavorites(b, u);
    }
    function recordListingFavorite(b) {
      seedDemo();
      var alertId = String((b && (b.alertId || b.alert)) || '');
      var buyerId = String((b && (b.buyerId || b.buyer)) || '');
      var mlsId = String((b && (b.mlsId || b.mls)) || '');
      var alert = alerts().filter(function (a) { return a.id === alertId; })[0];
      requireAlertToken(alert, b && b.token, 'This favorite link is not valid.');
      if (buyerId && alert.clientId !== buyerId) fail('This favorite link is not valid.');
      var client = clientOf(alert.clientId);
      if (!client) fail('This favorite link is not valid.');
      if (!mlsId) fail('Choose a listing.');
      var existing = favorites().filter(function (f) { return f.alertId === alert.id && f.buyerId === client.id && f.mlsId === mlsId; })[0];
      if (existing) return { favorite: existing, duplicate: true };
      var owner = deps.userById ? deps.userById(alert.ownerId) : { id: alert.ownerId };
      var agent = agentOf(owner || { id: alert.ownerId });
      var listingUrl = String((b && b.listingUrl) || L.listingUrl({ listingId: mlsId }, agent));
      var row = {
        id: deps.nid('LF'), alertId: alert.id, buyerId: client.id,
        buyerName: ((client.firstName || '') + ' ' + (client.lastName || '')).trim(),
        buyerEmail: client.email || '', agentId: alert.ownerId, agentEmail: agent.email || '',
        agentSlug: L.agentSlug(agent), mlsId: mlsId,
        address: String((b && b.address) || ''), price: Number((b && b.price) || 0) || 0,
        listingUrl: listingUrl, photoUrl: String((b && b.photoUrl) || ''), createdAt: now()
      };
      favorites().push(row);
      if (deps.addNote) deps.addNote({ id: alert.ownerId }, client, 'Hearted ' + (row.address || ('MLS ' + mlsId)) + (row.price ? ' · ' + L.money(row.price) : '') + '.');
      notices().unshift({
        id: deps.nid('LN'), agentId: alert.ownerId, favoriteId: row.id, read: false, createdAt: now(),
        text: row.buyerName + ' Hearted ' + (row.address || ('MLS ' + mlsId)) + (row.price ? ' · ' + L.money(row.price) : ''),
        listingUrl: listingUrl, buyerId: client.id
      });
      return { favorite: row, alerted: true };
    }
    function removeListingFavorite(b, u) {
      seedDemo();
      var id = String((b && b.id) || '');
      var alertId = String((b && (b.alertId || b.alert)) || '');
      var buyerId = String((b && (b.buyerId || b.buyer || b.clientId)) || '');
      var mlsId = String((b && (b.mlsId || b.mls)) || '');
      var list = favorites();
      var row = null;
      if (id) row = list.filter(function (f) { return f.id === id; })[0];
      else row = list.filter(function (f) {
        return f.mlsId === mlsId && (!alertId || f.alertId === alertId) && (!buyerId || f.buyerId === buyerId);
      })[0];
      if (!row) fail('Favorite not found.', 'NOT_FOUND');
      if (u) {
        if (!deps.isAdmin(u) && row.agentId !== u.id) fail('Favorite not found.', 'NOT_FOUND');
      } else {
        var alert = alertById(row.alertId);
        requireAlertToken(alert, b && b.token, 'Favorite not found.');
        if (alertId && row.alertId !== alertId) fail('Favorite not found.', 'NOT_FOUND');
        if (buyerId && row.buyerId !== buyerId) fail('Favorite not found.', 'NOT_FOUND');
      }
      var i = list.indexOf(row);
      if (i >= 0) list.splice(i, 1);
      return { ok: true, id: row.id };
    }
    function trackListingAlertOpen(b) {
      seedDemo();
      var row = sends().filter(function (s) { return s.id === String((b && (b.sendId || b.id)) || ''); })[0];
      if (!row) fail('This open link is not valid.');
      requireAlertToken(alertById(row.alertId), b && b.token, 'This open link is not valid.');
      row.openCount = (Number(row.openCount) || 0) + 1;
      if (!row.openedAt) row.openedAt = now();
      return { ok: true, openCount: row.openCount, openedAt: row.openedAt };
    }
    function trackListingAlertClick(b) {
      seedDemo();
      var row = sends().filter(function (s) { return s.id === String((b && (b.sendId || b.id)) || ''); })[0];
      if (!row) fail('This click link is not valid.');
      requireAlertToken(alertById(row.alertId), b && b.token, 'This click link is not valid.');
      row.clickCount = (Number(row.clickCount) || 0) + 1;
      if (!row.clickedAt) row.clickedAt = now();
      return { ok: true, clickCount: row.clickCount, clickedAt: row.clickedAt };
    }
    function listingAlertTwilioStatus(b) {
      seedDemo();
      var sid = String((b && (b.sendId || b.id || b.MessageSid)) || '');
      var row = sends().filter(function (s) { return s.id === sid || s.extId === sid; })[0];
      if (!row) fail('This delivery update is not valid.');
      requireAlertToken(alertById(row.alertId), b && b.token, 'This delivery update is not valid.');
      var st = String((b && (b.twilioStatus || b.MessageStatus || b.status)) || '').toLowerCase();
      row.twilioStatus = /fail|undeliver/.test(st) ? 'Failed' : 'Delivered';
      row.status = row.twilioStatus === 'Failed' ? 'failed' : 'delivered';
      return { ok: true, twilioStatus: row.twilioStatus };
    }
    function runListingAlertsBatch(b, u) {
      var nowDate = (b && b.now) || now();
      var sent = [];
      alerts().forEach(function (row) {
        if (u && !deps.isAdmin(u) && row.ownerId !== u.id) return;
        if (L.expired(row, nowDate)) { row.active = false; row.updatedAt = now(); return; }
        if (!row.active) return;
        if (!L.inSendWindow(row, nowDate) || !L.dueByFrequency(row, nowDate)) return;
        sent.push(row.id);
      });
      return { ok: true, checked: alerts().length, due: sent };
    }

    return {
      getListingAlerts: getListingAlerts,
      saveListingAlert: saveListingAlert,
      deleteListingAlert: deleteListingAlert,
      toggleListingAlert: toggleListingAlert,
      searchListingAlertMatches: searchListingAlertMatches,
      previewListingAlert: previewListingAlert,
      listingAlertUnsubscribe: listingAlertUnsubscribe,
      getListingFavorites: getListingFavorites,
      markListingFavoritesRead: markListingFavoritesRead,
      recordListingFavorite: recordListingFavorite,
      removeListingFavorite: removeListingFavorite,
      trackListingAlertOpen: trackListingAlertOpen,
      trackListingAlertClick: trackListingAlertClick,
      listingAlertTwilioStatus: listingAlertTwilioStatus,
      runListingAlertsBatch: runListingAlertsBatch
    };
  }

  root.TCListingAlertsServer = { create: create };
})(typeof window !== 'undefined' ? window : (typeof globalThis !== 'undefined' ? globalThis : this));

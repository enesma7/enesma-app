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
    function clientOf(id) { return deps.getClient(id); }
    function canSeeClient(u, c) { return !!(c && deps.canSee(u, c)); }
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
        lastSentAt: row.lastSentAt || '', lastSentMlsIds: row.lastSentMlsIds || {},
        createdAt: row.createdAt, updatedAt: row.updatedAt
      };
    }
    function buyers(u) {
      return deps.allClients().filter(function (c) { return canSeeClient(u, c) && String(c.type || '').toLowerCase() === 'buyer'; }).map(function (c) {
        return { id: c.id, firstName: c.firstName, lastName: c.lastName, email: c.email, phone: c.phone, ownerId: c.ownerId };
      });
    }

    function getListingAlerts(b, u) {
      var list = alerts().filter(function (a) { return deps.isAdmin(u) ? true : a.ownerId === u.id; });
      if (b && b.clientId) list = list.filter(function (a) { return a.clientId === b.clientId; });
      return { alerts: list.map(pub), buyers: buyers(u), connectors: connectors(u), agent: agentOf(u) };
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
        row = { id: deps.nid('LA'), ownerId: client.ownerId || u.id, createdAt: now(), lastSentAt: '', lastSentMlsIds: {} };
        alerts().push(row);
      }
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
      var opts = {
        buyerFirstName: (client && client.firstName) || src.buyerFirstName || 'Jordan',
        listings: listings,
        count: listings.length,
        filters: src.filters || {},
        agent: agent,
        unsubscribeUrl: 'https://app.enesmarealty.com/transactions/?alertUnsub=preview'
      };
      var html = L.emailHtml(opts);
      var sms = L.smsText(opts);
      L.assertNoLeak(html);
      L.assertNoLeak(sms);
      return { html: html, sms: sms, subject: L.emailSubject(opts), listUrl: L.listUrl(opts.filters, agent), mapUrl: L.mapUrl(opts.filters, agent) };
    }
    function listingAlertUnsubscribe(b) {
      var id = String((b && (b.id || b.alertId)) || '');
      var row = alerts().filter(function (a) { return a.id === id; })[0];
      if (!row) fail('This unsubscribe link is not valid.');
      row.active = false;
      row.emailOn = false;
      row.smsOn = false;
      row.updatedAt = now();
      return { ok: true };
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
      runListingAlertsBatch: runListingAlertsBatch
    };
  }

  root.TCListingAlertsServer = { create: create };
})(typeof window !== 'undefined' ? window : (typeof globalThis !== 'undefined' ? globalThis : this));

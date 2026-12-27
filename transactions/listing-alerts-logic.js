/* Buyer Listing Alerts: IDX query mapping, locked agent URLs, email/SMS renderers.
   Shared by the CRM, demo server, tests, and Apps Script. No network. */
(function (root) {
  'use strict';

  var IDX_BASE = 'https://enesma-idx.enesma.workers.dev';
  var SITE = 'https://www.enesmarealty.com';
  var OFFICE_DRE = '02452262';
  var FREQS = ['Daily', 'Every 3 Days', 'Weekly', 'Instant'];
  var SEND_TIMES = ['09:00', '17:00'];
  var STATUSES = ['Active', 'Coming Soon'];
  var TYPES = ['Single Family', 'Condo/Townhome', 'Multi-Family', 'Land'];
  var TYPE_WORKER = {
    'Single Family': ['Single Family'],
    'Condo/Townhome': ['Condo', 'Townhouse'],
    'Multi-Family': ['Duplex', 'Triplex', 'Quadruplex', 'Multi'],
    'Land': ['Land']
  };

  function esc(v) {
    return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function digits(v) { return String(v || '').replace(/\D/g, ''); }
  function money(n) {
    n = Number(n);
    if (!isFinite(n) || n <= 0) return '';
    return '$' + Math.round(n).toLocaleString('en-US');
  }
  function titleCaseName(s) {
    return String(s || '').trim().replace(/\s+/g, ' ');
  }
  function agentSlug(agent) {
    var first = String((agent && (agent.firstName || agent.agent_first_name)) || '').trim();
    var last = String((agent && agent.lastName) || '').trim();
    if (!first && agent && agent.name) {
      var p = String(agent.name).trim().split(/\s+/);
      first = p[0] || '';
      last = p.slice(1).join(' ');
    }
    var slug = (first + (last ? '-' + last : '')).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
    return slug || 'enrique-esparza';
  }
  function agentHomeKey(agent) {
    var first = String((agent && (agent.firstName || agent.agent_first_name)) || '').trim();
    var last = String((agent && agent.lastName) || '').trim();
    if (!first && agent && agent.name) {
      var p = String(agent.name).trim().split(/\s+/);
      first = p[0] || '';
      last = p.slice(1).join('');
    }
    return (first + last).toLowerCase().replace(/[^a-z0-9]/g, '') || 'enriqueesparza';
  }
  function stripOfficeDre(text) {
    return String(text || '').replace(/\b0*2452262\b/g, '').replace(/\s{2,}/g, ' ').trim();
  }
  function listingId(listing) {
    return String((listing && (listing.listingId || listing.mls || listing.ListingId)) || '').trim();
  }
  function listingPrice(listing) {
    return Number(listing && (listing.listPrice != null ? listing.listPrice : listing.price)) || 0;
  }
  function listingMlsStatus(listing) {
    var raw = String((listing && (listing.mlsStatus || listing.standardStatus || listing.status)) || '').toLowerCase();
    if (raw.indexOf('coming') >= 0) return 'Coming Soon';
    if (raw.indexOf('under contract') >= 0) return 'Under Contract';
    if (raw.indexOf('pending') >= 0) return 'Pending';
    if (raw.indexOf('closed') >= 0 || raw.indexOf('sold') >= 0) return 'Sold';
    return 'Active';
  }
  function listingStatus(listing) {
    return listingMlsStatus(listing);
  }
  function offMarketStatus(status) {
    return status === 'Pending' || status === 'Under Contract' || status === 'Sold';
  }
  function listingStreet(listing) {
    if (!listing) return '';
    if (listing.internetAddressDisplayYN === false) return 'Address Undisclosed';
    return String(listing.unparsedAddress || listing.streetAddress || listing.address || '').trim();
  }
  function listingCity(listing) {
    return String((listing && listing.city) || '').trim();
  }
  function listingAddress(listing) {
    var street = listingStreet(listing);
    var city = listingCity(listing);
    if (street && city) return street + ', ' + city;
    return street || city;
  }
  function listingPhoto(listing) {
    if (!listing) return '';
    if (listing.photos && listing.photos[0]) return listing.photos[0];
    return listing.primaryPhoto || listing.photo || '';
  }
  function listingOffice(listing) {
    return stripOfficeDre((listing && (listing.listOfficeName || listing.listingOffice || listing.office)) || '');
  }
  function listedBy(listing) {
    var office = listingOffice(listing);
    return office ? 'Listed by ' + office : '';
  }
  function bedsOf(listing) {
    var n = listing && (listing.bedroomsTotal != null ? listing.bedroomsTotal : listing.beds);
    return n == null || n === '' ? '' : String(n);
  }
  function bathsOf(listing) {
    var n = listing && (listing.bathroomsTotalInteger != null ? listing.bathroomsTotalInteger : listing.baths);
    return n == null || n === '' ? '' : String(n);
  }
  function sqftOf(listing) {
    var n = listing && (listing.livingArea != null ? listing.livingArea : listing.sqft);
    n = Number(n);
    return isFinite(n) && n > 0 ? n : 0;
  }

  function normFilters(raw) {
    raw = raw || {};
    var statuses = raw.statuses || raw.status;
    if (!Array.isArray(statuses)) statuses = statuses ? [statuses] : STATUSES.slice();
    statuses = statuses.map(function (s) { return String(s || '').trim(); }).filter(function (s) { return STATUSES.indexOf(s) >= 0; });
    if (!statuses.length) statuses = STATUSES.slice();
    var type = String(raw.propertyType || raw.type || '').trim();
    if (TYPES.indexOf(type) < 0) type = '';
    return {
      area: String(raw.area || raw.city || raw.zip || raw.q || '').trim(),
      minPrice: numOrBlank(raw.minPrice),
      maxPrice: numOrBlank(raw.maxPrice),
      minBeds: numOrBlank(raw.minBeds || raw.beds),
      minBaths: numOrBlank(raw.minBaths || raw.baths),
      propertyType: type,
      minSqFt: numOrBlank(raw.minSqFt || raw.minSqft),
      statuses: statuses
    };
  }
  function numOrBlank(v) {
    var n = Number(String(v == null ? '' : v).replace(/[$,\s]/g, ''));
    return isFinite(n) && n > 0 ? n : '';
  }
  function isZip(v) { return /^\d{5}$/.test(String(v || '').trim()); }

  function workerQueries(filters) {
    filters = normFilters(filters);
    var base = {};
    if (filters.area) {
      if (isZip(filters.area)) base.city = filters.area;
      else base.city = filters.area;
    }
    if (filters.minPrice) base.minPrice = String(filters.minPrice);
    if (filters.maxPrice) base.maxPrice = String(filters.maxPrice);
    if (filters.minBeds) base.beds = String(filters.minBeds);
    if (filters.minBaths) base.baths = String(filters.minBaths);
    var types = filters.propertyType ? (TYPE_WORKER[filters.propertyType] || []) : [''];
    var out = [];
    filters.statuses.forEach(function (status) {
      types.forEach(function (type) {
        var q = {};
        Object.keys(base).forEach(function (k) { q[k] = base[k]; });
        q.status = status;
        if (type) q.type = type;
        out.push(q);
      });
    });
    return out;
  }
  function idxSearchUrl(query, skip) {
    var q = [];
    Object.keys(query || {}).forEach(function (k) {
      if (query[k] != null && query[k] !== '') q.push(encodeURIComponent(k) + '=' + encodeURIComponent(query[k]));
    });
    if (skip) q.push('skip=' + encodeURIComponent(skip));
    return IDX_BASE + '/search' + (q.length ? '?' + q.join('&') : '');
  }
  function matchesLocal(listing, filters) {
    filters = normFilters(filters);
    if (!listing) return false;
    var st = listingStatus(listing);
    if (filters.statuses.indexOf(st) < 0) return false;
    if (filters.minPrice && listingPrice(listing) < filters.minPrice) return false;
    if (filters.maxPrice && listingPrice(listing) > filters.maxPrice) return false;
    if (filters.minBeds && Number(bedsOf(listing) || 0) < filters.minBeds) return false;
    if (filters.minBaths && Number(bathsOf(listing) || 0) < filters.minBaths) return false;
    if (filters.minSqFt && sqftOf(listing) < filters.minSqFt) return false;
    if (filters.area) {
      var hay = [listing.city, listing.postalCode, listing.unparsedAddress, listing.listingId].join(' ').toLowerCase();
      if (hay.indexOf(String(filters.area).toLowerCase()) < 0) return false;
    }
    if (filters.propertyType) {
      var sub = String(listing.propertySubType || listing.propertyType || '').toLowerCase();
      var kind = String(listing.propertyType || '').toLowerCase();
      if (filters.propertyType === 'Single Family' && sub.indexOf('single family') < 0) return false;
      if (filters.propertyType === 'Condo/Townhome' && sub.indexOf('condo') < 0 && sub.indexOf('town') < 0) return false;
      if (filters.propertyType === 'Multi-Family' && sub.indexOf('duplex') < 0 && sub.indexOf('triplex') < 0 && sub.indexOf('quad') < 0 && sub.indexOf('multi') < 0) return false;
      if (filters.propertyType === 'Land' && kind.indexOf('land') < 0 && sub.indexOf('land') < 0) return false;
    }
    return listingPrice(listing) > 0;
  }
  function mergeListings(packs, filters) {
    var seen = {}, out = [];
    (packs || []).forEach(function (pack) {
      ((pack && pack.listings) || pack || []).forEach(function (listing) {
        var id = listingId(listing);
        if (!id || seen[id]) return;
        if (!matchesLocal(listing, filters)) return;
        seen[id] = 1;
        out.push(listing);
      });
    });
    return out;
  }

  function siteQuery(filters, agent, view) {
    filters = normFilters(filters);
    var q = [];
    function add(k, v) { if (v != null && v !== '') q.push(encodeURIComponent(k) + '=' + encodeURIComponent(v)); }
    add('agent', agentSlug(agent));
    add('locked', '1');
    add('view', view === 'map' ? 'map' : 'list');
    if (filters.area) {
      if (isZip(filters.area)) add('zip', filters.area);
      else add('city', filters.area);
      add('q', filters.area);
    }
    if (filters.minPrice) add('minPrice', filters.minPrice);
    if (filters.maxPrice) add('maxPrice', filters.maxPrice);
    if (filters.minBeds) add('beds', filters.minBeds);
    if (filters.minBaths) add('baths', filters.minBaths);
    if (filters.propertyType === 'Single Family') add('type', 'Single Family');
    if (filters.propertyType === 'Land') add('type', 'Land');
    if (filters.statuses.length === 1) add('status', filters.statuses[0]);
    if (filters.minSqFt) add('minSqft', filters.minSqFt);
    return q.join('&');
  }
  function listUrl(filters, agent) {
    return SITE + '/homes/?' + siteQuery(filters, agent, 'list');
  }
  function mapUrl(filters, agent) {
    return SITE + '/homes/?' + siteQuery(filters, agent, 'map');
  }
  function listingUrl(listing, agent) {
    return SITE + '/homes/listing/?mls=' + encodeURIComponent(listingId(listing)) + '&agent=' + encodeURIComponent(agentSlug(agent)) + '&locked=1';
  }
  function favoriteUrl(listing, agent, alertId, buyerId, token) {
    return listingUrl(listing, agent) + '&favorite=1&alert=' + encodeURIComponent(alertId || '') + '&buyer=' + encodeURIComponent(buyerId || '') + '&token=' + encodeURIComponent(token || '');
  }
  function tokenOk(secret, token) {
    var want = String(secret || '');
    var got = String(token || '');
    if (!want || !got || want.length !== got.length) return false;
    var n = 0, i;
    for (i = 0; i < want.length; i++) n |= want.charCodeAt(i) ^ got.charCodeAt(i);
    return n === 0;
  }
  function trackBase(opts) {
    return String((opts && opts.trackBase) || 'https://app.enesmarealty.com/transactions/');
  }
  function trackUrl(action, sendId, token, dest, opts) {
    var base = trackBase(opts);
    var url = base + (base.indexOf('?') >= 0 ? '&' : '?') + 'action=' + encodeURIComponent(action) + '&sendId=' + encodeURIComponent(sendId || '') + '&token=' + encodeURIComponent(token || '');
    if (dest) url += '&url=' + encodeURIComponent(dest);
    return url;
  }
  function openPixelUrl(sendId, token, opts) {
    return trackUrl('trackListingAlertOpen', sendId, token, '', opts);
  }
  function clickTrackUrl(sendId, token, dest, opts) {
    return trackUrl('trackListingAlertClick', sendId, token, dest, opts);
  }
  function twilioStatusUrl(sendId, token, opts) {
    return trackUrl('listingAlertTwilioStatus', sendId, token, '', opts);
  }
  function trackedHref(dest, opts) {
    opts = opts || {};
    if (opts.sendId && opts.token) return clickTrackUrl(opts.sendId, opts.token, dest, opts);
    return dest;
  }
  function homeUrl(agent) {
    return SITE + '/' + encodeURIComponent(agentHomeKey(agent)) + '?locked=1';
  }
  function lockedOk(url) {
    url = String(url || '');
    return url.indexOf(SITE + '/') === 0 && /[?&]locked=1(?:&|$)/.test(url) && /[?&]agent=/.test(url);
  }

  function sendTimeLabel(v) {
    return String(v) === '17:00' || /5:00/.test(String(v)) ? '5:00 PM PT' : '9:00 AM PT';
  }
  function sendTimeValue(v) {
    return String(v) === '17:00' || /5:00/.test(String(v)) ? '17:00' : '09:00';
  }
  function ptParts(date) {
    var d = date instanceof Date ? date : new Date(date || Date.now());
    var fmt = new Intl.DateTimeFormat('en-US', { timeZone: 'America/Los_Angeles', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
    var bag = {};
    fmt.formatToParts(d).forEach(function (p) { bag[p.type] = p.value; });
    return { ymd: bag.year + '-' + bag.month + '-' + bag.day, hour: Number(bag.hour), minute: Number(bag.minute) };
  }
  function inSendWindow(alert, now) {
    var freq = String((alert && alert.frequency) || 'Daily');
    if (freq === 'Instant') return true;
    var parts = ptParts(now);
    var want = sendTimeValue(alert && alert.sendTime);
    var hour = want === '17:00' ? 17 : 9;
    return parts.hour === hour;
  }
  function expired(alert, now) {
    var exp = String((alert && alert.expirationDate) || '').slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(exp)) return false;
    return ptParts(now).ymd > exp;
  }
  function dueByFrequency(alert, now) {
    var freq = String((alert && alert.frequency) || 'Daily');
    if (freq === 'Instant' || freq === 'Daily') return true;
    var last = alert && alert.lastSentAt;
    if (!last) return true;
    var days = freq === 'Every 3 Days' ? 3 : 7;
    var prev = ptParts(last).ymd;
    var today = ptParts(now).ymd;
    var a = Date.parse(prev + 'T12:00:00Z');
    var b = Date.parse(today + 'T12:00:00Z');
    return Math.round((b - a) / 86400000) >= days;
  }
  function parseJsonObj(raw) {
    if (!raw) return {};
    if (typeof raw === 'object' && !Array.isArray(raw)) return raw;
    try {
      var v = JSON.parse(String(raw));
      if (v && typeof v === 'object' && !Array.isArray(v)) return v;
      if (Array.isArray(v)) {
        var o = {};
        v.forEach(function (id) { o[String(id)] = 0; });
        return o;
      }
    } catch (e) { }
    var map = {};
    String(raw).split(/[,\s]+/).filter(Boolean).forEach(function (id) { map[id] = 0; });
    return map;
  }
  function parseSentMap(raw) {
    var src = parseJsonObj(raw), out = {};
    Object.keys(src).forEach(function (id) {
      var v = src[id];
      out[id] = v && typeof v === 'object' ? (Number(v.price) || 0) : (Number(v) || 0);
    });
    return out;
  }
  function sentRecord(id, raw) {
    if (raw && typeof raw === 'object') {
      return { mlsId: String(raw.mlsId || id), status: String(raw.status || ''), price: Number(raw.price) || 0 };
    }
    return { mlsId: String(id), status: '', price: Number(raw) || 0 };
  }
  function parseSentListings(lastSentListings, lastSentMlsIds) {
    var map = {}, src = parseJsonObj(lastSentListings), legacy = parseJsonObj(lastSentMlsIds);
    Object.keys(src).forEach(function (id) { map[id] = sentRecord(id, src[id]); });
    Object.keys(legacy).forEach(function (id) {
      if (!map[id]) map[id] = sentRecord(id, legacy[id]);
    });
    return map;
  }
  function changeBadges(listing, prev) {
    var badges = [];
    if (!prev) return badges;
    var status = listingMlsStatus(listing);
    var price = listingPrice(listing);
    if (prev.status && prev.status !== status) {
      if (status === 'Active' && prev.status === 'Coming Soon') badges.push('Now Active');
      else if (status === 'Active' && offMarketStatus(prev.status)) badges.push('Back on Market');
      else badges.push(status);
    }
    if (prev.price > 0 && price > 0 && price < prev.price) badges.push('Price Reduced');
    return badges;
  }
  function shouldAlert(listing, prev) {
    if (!prev) return true;
    var status = listingMlsStatus(listing);
    var price = listingPrice(listing);
    if (prev.status && prev.status !== status) return true;
    return prev.price > 0 && price > 0 && price < prev.price;
  }
  function newOrDrop(listings, lastSent, lastSentMlsIds) {
    var prev = lastSentListLooksRich_(lastSent)
      ? parseSentListings(lastSent, lastSentMlsIds)
      : parseSentListings(lastSentMlsIds, lastSent);
    return (listings || []).filter(function (listing) {
      var id = listingId(listing);
      if (!id) return false;
      return shouldAlert(listing, prev[id]);
    }).map(function (listing) {
      var id = listingId(listing);
      var copy = {};
      Object.keys(listing).forEach(function (k) { copy[k] = listing[k]; });
      copy.alertBadges = changeBadges(listing, prev[id]);
      return copy;
    });
  }
  function lastSentListLooksRich_(raw) {
    var src = parseJsonObj(raw), keys = Object.keys(src);
    if (!keys.length) return false;
    var v = src[keys[0]];
    return !!(v && typeof v === 'object');
  }
  function nextSentListings(listings, lastSentListings, lastSentMlsIds) {
    var map = parseSentListings(lastSentListings, lastSentMlsIds);
    (listings || []).forEach(function (listing) {
      var id = listingId(listing);
      if (!id) return;
      map[id] = { mlsId: id, status: listingMlsStatus(listing), price: listingPrice(listing) };
    });
    return map;
  }
  function nextSentMap(listings, lastSent) {
    var rich = nextSentListings(listings, lastSentListLooksRich_(lastSent) ? lastSent : null, lastSentListLooksRich_(lastSent) ? null : lastSent);
    return parseSentMap(rich);
  }
  function idxListingUrl(mlsId) {
    return IDX_BASE + '/listing?mls=' + encodeURIComponent(mlsId);
  }

  function areaLabel(filters) {
    filters = normFilters(filters);
    return filters.area || 'Your Search Area';
  }
  function smsText(opts) {
    opts = opts || {};
    var buyer = titleCaseName(opts.buyerFirstName || 'there');
    var n = Number(opts.count) || 0;
    var area = areaLabel(opts.filters);
    var agent = opts.agent || {};
    var name = titleCaseName(agent.name || ((agent.firstName || '') + ' ' + (agent.lastName || ''))) || 'Your Agent';
    var phone = String(agent.phone || '').trim();
    var link = trackedHref(listUrl(opts.filters, agent), opts);
    var homes = n === 1 ? '1 new home' : n + ' new homes';
    return 'Hi ' + buyer + ', ' + homes + ' in ' + area + ' match your search. View: ' + link +
      '\n' + name + (phone ? ' · ' + phone : '') +
      '\nReply STOP to unsubscribe.';
  }
  function emailSubject(opts) {
    opts = opts || {};
    var n = Number(opts.count) || ((opts.listings || []).length);
    var area = areaLabel(opts.filters);
    return (n === 1 ? '1 New Home' : n + ' New Homes') + ' In ' + area;
  }

  function emailHtml(opts) {
    opts = opts || {};
    var agent = opts.agent || {};
    var listings = (opts.listings || []).slice(0, 12);
    var filters = normFilters(opts.filters);
    var name = titleCaseName(agent.name || ((agent.firstName || '') + ' ' + (agent.lastName || ''))) || 'ENESMA Agent';
    var photo = String(agent.photoUrl || agent.photo || '').trim();
    var dre = digits(agent.dre);
    if (dre === OFFICE_DRE || dre === '2452262') dre = '';
    var phone = String(agent.phone || '').trim();
    var email = String(agent.email || '').trim();
    var list = trackedHref(listUrl(filters, agent), opts);
    var map = trackedHref(mapUrl(filters, agent), opts);
    var unsub = String(opts.unsubscribeUrl || '#');
    var buyer = titleCaseName(opts.buyerFirstName || '');
    var alertId = String(opts.alertId || '');
    var buyerId = String(opts.buyerId || '');
    var token = String(opts.token || '');
    var cards = listings.map(function (listing) {
      var photoUrl = listingPhoto(listing);
      var href = trackedHref(listingUrl(listing, agent), opts);
      var heart = favoriteUrl(listing, agent, alertId, buyerId, token);
      var attr = listedBy(listing);
      var facts = [bedsOf(listing) ? bedsOf(listing) + ' Beds' : '', bathsOf(listing) ? bathsOf(listing) + ' Baths' : '', sqftOf(listing) ? sqftOf(listing).toLocaleString('en-US') + ' Sq Ft' : ''].filter(Boolean).join(' · ');
      var badges = [listingStatus(listing)].concat(listing.alertBadges || []);
      var badgeHtml = badges.map(function (label) {
        return '<span style="display:inline-block;margin:0 6px 0 0;padding:3px 10px;border-radius:999px;background:linear-gradient(135deg,#EAD59E 0%,#D5BE87 100%);color:#000007;font-size:12px;font-weight:700">' + esc(label) + '</span>';
      }).join('');
      return '<tr><td style="padding:0 0 18px 0">' +
        '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border:1px solid #E6E0D2;border-radius:10px;overflow:hidden;background:#FBFBFB">' +
        (photoUrl ? '<tr><td><a href="' + esc(href) + '"><img src="' + esc(photoUrl) + '" alt="' + esc(listingAddress(listing)) + '" width="600" style="display:block;width:100%;max-width:600px;height:auto;border:0"></a></td></tr>' : '') +
        '<tr><td style="padding:16px 18px 18px">' +
        '<div style="font-size:22px;font-weight:700;color:#000007;line-height:1.2">' + esc(money(listingPrice(listing))) + '</div>' +
        '<div style="margin-top:6px;font-size:15px;color:#000007">' + esc(listingStreet(listing)) + '</div>' +
        '<div style="font-size:14px;color:#000007">' + esc(listingCity(listing)) + (listing.postalCode ? ', CA ' + esc(listing.postalCode) : '') + '</div>' +
        (facts ? '<div style="margin-top:8px;font-size:14px;color:#000007">' + esc(facts) + '</div>' : '') +
        '<div style="margin-top:8px">' + badgeHtml + '</div>' +
        (attr ? '<div style="margin-top:8px;font-size:13px;font-weight:400;color:#000007">' + esc(attr) + '</div>' : '') +
        '<div style="margin-top:14px"><a href="' + esc(href) + '" style="display:inline-block;padding:10px 18px;border-radius:8px;background:linear-gradient(135deg,#EF0207 0%,#9A0007 100%);color:#FBFBFB;text-decoration:none;font-weight:700">View Property</a> <a href="' + esc(heart) + '" style="display:inline-block;margin-left:8px;padding:8px 16px;border-radius:8px;border:2px solid #EF0207;color:#9A0007;text-decoration:none;font-weight:700;background:#FBFBFB">&#9829; Heart</a></div>' +
        '</td></tr></table></td></tr>';
    }).join('');
    var btns = '<table role="presentation" cellpadding="0" cellspacing="0" style="margin:0 auto"><tr>' +
      '<td style="padding:0 6px 0 0"><a href="' + esc(list) + '" style="display:inline-block;padding:12px 16px;border-radius:8px;background:linear-gradient(135deg,#EF0207 0%,#9A0007 100%);color:#FBFBFB;text-decoration:none;font-weight:700">View All Matches (List View)</a></td>' +
      '<td style="padding:0 0 0 6px"><a href="' + esc(map) + '" style="display:inline-block;padding:12px 16px;border-radius:8px;background:#000007;color:#FBFBFB;text-decoration:none;font-weight:700;border:2px solid #D5BE87">View on Map</a></td>' +
      '</tr></table>';
    return '<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>' + esc(emailSubject(opts)) + '</title></head>' +
      '<body style="margin:0;padding:0;background:#FBFBFB;color:#000007;font-family:Helvetica,Arial,sans-serif">' +
      '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#FBFBFB"><tr><td align="center">' +
      '<table role="presentation" width="600" cellpadding="0" cellspacing="0" style="width:100%;max-width:600px;background:#FBFBFB">' +
      '<tr><td style="background:#000007;padding:22px 24px;color:#FBFBFB">' +
      '<div style="font-size:12px;letter-spacing:.18em;text-transform:uppercase;background:linear-gradient(90deg,#EAD59E,#D5BE87);-webkit-background-clip:text;background-clip:text;color:#EAD59E">ENESMA Realty</div>' +
      '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin-top:14px"><tr>' +
      (photo ? '<td width="72" valign="top"><img src="' + esc(photo) + '" alt="' + esc(name) + '" width="64" height="64" style="display:block;width:64px;height:64px;border-radius:50%;object-fit:cover;border:2px solid #D5BE87"></td>' : '') +
      '<td valign="middle" style="padding-left:' + (photo ? '12px' : '0') + ';color:#FBFBFB">' +
      '<div style="font-size:18px;font-weight:700">' + esc(name) + '</div>' +
      (dre ? '<div style="font-size:13px;margin-top:2px">DRE #' + esc(dre) + '</div>' : '') +
      (phone ? '<div style="font-size:13px;margin-top:2px">' + esc(phone) + '</div>' : '') +
      (email ? '<div style="font-size:13px;margin-top:2px"><a href="mailto:' + esc(email) + '" style="color:#EAD59E;text-decoration:none">' + esc(email) + '</a></div>' : '') +
      '</td></tr></table></td></tr>' +
      '<tr><td style="height:4px;background:linear-gradient(135deg,#EAD59E 0%,#D5BE87 100%);font-size:0;line-height:0">&nbsp;</td></tr>' +
      '<tr><td style="padding:24px 24px 8px">' +
      '<div style="font-size:22px;font-weight:700;color:#000007">' + esc(emailSubject(opts)) + '</div>' +
      (buyer ? '<div style="margin-top:8px;font-size:15px">Hi ' + esc(buyer) + ',</div>' : '') +
      '<div style="margin:18px 0">' + btns + '</div>' +
      '</td></tr>' +
      '<tr><td style="padding:8px 24px 0"><table role="presentation" width="100%" cellpadding="0" cellspacing="0">' + cards + '</table></td></tr>' +
      '<tr><td style="padding:8px 24px 24px"><div style="margin:8px 0 18px">' + btns + '</div>' +
      '<div style="font-size:13px"><a href="' + esc(unsub) + '" style="color:#000007">Unsubscribe</a></div>' +
      (opts.sendId && token ? '<img src="' + esc(openPixelUrl(opts.sendId, token, opts)) + '" width="1" height="1" alt="">' : '') +
      '<div style="margin-top:16px;padding-top:12px;border-top:1px solid #E6E0D2;font-size:12px;line-height:1.45;color:#000007">Information deemed reliable but not guaranteed. Data provided by CRMLS.</div>' +
      '</td></tr></table></td></tr></table></body></html>';
  }

  function emailText(opts) {
    opts = opts || {};
    var agent = opts.agent || {};
    var lines = [emailSubject(opts), ''];
    (opts.listings || []).forEach(function (listing) {
      lines.push(money(listingPrice(listing)) + ' · ' + listingAddress(listing));
      lines.push(listedBy(listing));
      lines.push(trackedHref(listingUrl(listing, agent), opts));
      lines.push('');
    });
    lines.push('View All Matches (List View): ' + trackedHref(listUrl(opts.filters, agent), opts));
    lines.push('View on Map: ' + trackedHref(mapUrl(opts.filters, agent), opts));
    lines.push('Unsubscribe: ' + (opts.unsubscribeUrl || ''));
    lines.push('Information deemed reliable but not guaranteed. Data provided by CRMLS.');
    return lines.filter(function (x, i, a) { return x || a[i - 1]; }).join('\n');
  }

  var LEAD_SOURCES = ['Website', 'Open House', 'SOLD.com', 'Referral', 'Sphere', 'Social Media', 'Other'];
  var HOT_WINDOW_MS = 7 * 24 * 60 * 60 * 1000;
  function recentTs(iso, now) {
    var t = new Date(iso || '').getTime();
    var n = (now || new Date()).getTime();
    return isFinite(t) && t <= n + 60000 && (n - t) <= HOT_WINDOW_MS;
  }
  function hotTip(hearts, clicks) {
    var bits = [];
    if (hearts) bits.push(hearts + (hearts === 1 ? ' Heart' : ' Hearts'));
    if (clicks) bits.push(clicks + (clicks === 1 ? ' Click' : ' Clicks'));
    return 'Hot Buyer · ' + bits.join(', ');
  }
  function hotBuyerSignal(clientId, favorites, sends, now) {
    now = now || new Date();
    var hearts = (favorites || []).filter(function (f) { return f.buyerId === clientId && recentTs(f.createdAt, now); }).length;
    var clicks = 0;
    (sends || []).forEach(function (s) {
      if (s.clientId !== clientId || !recentTs(s.clickedAt, now)) return;
      clicks += Math.max(1, Number(s.clickCount) || 0);
    });
    var hot = hearts >= 1 || clicks >= 2;
    return { hot: hot, hearts: hearts, clicks: clicks, tip: hot ? hotTip(hearts, clicks) : '' };
  }
  function leadSourceList(existing) {
    var out = LEAD_SOURCES.slice();
    (existing || []).forEach(function (s) {
      s = String(s || '').trim();
      if (s && out.indexOf(s) < 0) out.push(s);
    });
    return out;
  }

  function assertNoLeak(htmlOrText) {
    var s = String(htmlOrText || '');
    if (/courtesy of/i.test(s)) throw new Error('Courtesy of is not allowed.');
    if (s.indexOf(OFFICE_DRE) >= 0 || /\b2452262\b/.test(s)) throw new Error('Brokerage DRE must not appear.');
    return true;
  }

  root.TCListingAlerts = {
    IDX_BASE: IDX_BASE, SITE: SITE, FREQS: FREQS, SEND_TIMES: SEND_TIMES, STATUSES: STATUSES, TYPES: TYPES,
    esc: esc, money: money, agentSlug: agentSlug, agentHomeKey: agentHomeKey, listingId: listingId, listingPrice: listingPrice,
    listingStatus: listingStatus, listingStreet: listingStreet, listingCity: listingCity, listingAddress: listingAddress,
    listingPhoto: listingPhoto, listedBy: listedBy, bedsOf: bedsOf, bathsOf: bathsOf, sqftOf: sqftOf,
    listingMlsStatus: listingMlsStatus, changeBadges: changeBadges, parseSentListings: parseSentListings, nextSentListings: nextSentListings, idxListingUrl: idxListingUrl, favoriteUrl: favoriteUrl, tokenOk: tokenOk, openPixelUrl: openPixelUrl, clickTrackUrl: clickTrackUrl, twilioStatusUrl: twilioStatusUrl,
    normFilters: normFilters, workerQueries: workerQueries, idxSearchUrl: idxSearchUrl, matchesLocal: matchesLocal, mergeListings: mergeListings,
    listUrl: listUrl, mapUrl: mapUrl, listingUrl: listingUrl, homeUrl: homeUrl, lockedOk: lockedOk,
    sendTimeLabel: sendTimeLabel, sendTimeValue: sendTimeValue, ptParts: ptParts, inSendWindow: inSendWindow, expired: expired, dueByFrequency: dueByFrequency,
    parseSentMap: parseSentMap, newOrDrop: newOrDrop, nextSentMap: nextSentMap,
    smsText: smsText, emailSubject: emailSubject, emailHtml: emailHtml, emailText: emailText, assertNoLeak: assertNoLeak, areaLabel: areaLabel,
    LEAD_SOURCES: LEAD_SOURCES, hotBuyerSignal: hotBuyerSignal, leadSourceList: leadSourceList
  };
})(typeof window !== 'undefined' ? window : (typeof globalThis !== 'undefined' ? globalThis : this));

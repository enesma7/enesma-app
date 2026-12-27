/* Buyer Listing Alerts inside CRM. */
(function () {
  'use strict';
  function A() { return window.TCApp; }
  function L() { return window.TCListingAlerts; }
  function h(v) { return A().h(v); }
  function qs(s, r) { return A().qs(s, r); }
  function qsa(s, r) { return A().qsa(s, r); }

  var state = { boot: null, view: 'list', listings: [], map: null, edit: null, clientId: '', tab: 'active', agentId: '', q: '', status: '', channel: '', hot: '' };

  function leafletReady() {
    if (window.L) return Promise.resolve(window.L);
    return new Promise(function (res, rej) {
      if (!qs('link[data-la-leaflet]')) {
        var css = document.createElement('link');
        css.rel = 'stylesheet';
        css.href = 'vendor/leaflet/leaflet.css';
        css.setAttribute('data-la-leaflet', '1');
        document.head.appendChild(css);
      }
      var sc = document.createElement('script');
      sc.src = 'vendor/leaflet/leaflet.js';
      sc.onload = function () { res(window.L); };
      sc.onerror = function () { rej(new Error('Map failed to load.')); };
      document.head.appendChild(sc);
    });
  }

  function fetchIdx(filters) {
    var queries = L().workerQueries(filters);
    function page(query, skip) {
      return fetch(L().idxSearchUrl(query, skip), { credentials: 'omit' }).then(function (r) {
        if (!r.ok) throw new Error('Listings could not be loaded.');
        return r.json();
      });
    }
    function collect(query) {
      var out = [];
      function take(skip) {
        return page(query, skip).then(function (data) {
          var rows = data.listings || [];
          out = out.concat(rows);
          if (rows.length < 40 || skip >= 80) return { listings: out };
          return take(skip + 40);
        });
      }
      return take(0);
    }
    return Promise.all(queries.map(collect)).then(function (packs) {
      return L().mergeListings(packs, filters);
    });
  }

  function searchMatches(filters) {
    return A().api('searchListingAlertMatches', { filters: filters }).then(function (d) {
      if (d && d.listings && d.listings.length) return d.listings;
      return fetchIdx(filters);
    }).catch(function () { return fetchIdx(filters); });
  }

  function shell(body, after) {
    A().page('crm', '<div class="la-wrap camp">' + body + '</div>', after);
  }
  function fail(e) { A().failView('crm', e); }

  function connBadge(on, labelOn, labelOff) {
    return '<span class="la-badge ' + (on ? 'on' : 'off') + '">' + h(on ? labelOn : labelOff) + '</span>';
  }
  function laFeedHtml(d) {
    var notes = (d && d.notices) || [];
    var unread = (d && d.unread) || 0;
    return '<div class="card gb"><div class="top"><h2>Agent Alerts</h2>' + (unread ? '<span class="pill p-ok la-unread">' + unread + '</span>' : '') + '</div>' +
      (notes.length ? notes.slice(0, 12).map(function (n) {
        return '<div class="la-fav"><span class="la-heart" aria-hidden="true">&#9829;</span><div><b>' + h(n.text) + '</b>' +
          (n.listingUrl ? '<div><a href="' + h(n.listingUrl) + '" target="_blank" rel="noopener">View Property</a></div>' : '') + '</div></div>';
      }).join('') : '<div class="uempty">No Agent Alerts.</div>') + '</div>';
  }
  function wireFavRemove(after) {
    qsa('[data-unfav]').forEach(function (b) {
      b.onclick = function () {
        A().api('removeListingFavorite', { id: b.getAttribute('data-unfav') }).then(function () { if (after) after(); }).catch(function (e) { A().toast(e.message, 1); });
      };
    });
  }
  function histIcon() {
    return '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"></circle><path d="M12 7v5l3.5 2"></path></svg>';
  }
  function heartIcon(on) {
    return '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"' + (on ? ' fill="currentColor"' : ' fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"') + '><path d="M12.1 20.3S4 15.4 4 9.8C4 7.1 6.1 5 8.8 5c1.6 0 3 .8 3.9 2.1C13.6 5.8 15 5 16.6 5 19.3 5 21.4 7.1 21.4 9.8c0 5.6-8.1 10.5-9.3 10.5z"></path></svg>';
  }
  function sendCountLabel(s) {
    var n = s.listingCount || (s.listingIds || []).length;
    return n + (n === 1 ? ' Listing Sent' : ' Listings Sent');
  }
  function wireMlsToggle(root) {
    qsa('[data-mls]', root).forEach(function (b) {
      b.onclick = function () {
        var box = qs('#mls-' + b.getAttribute('data-mls'), root || document);
        if (!box) return;
        var open = box.classList.contains('hidden');
        box.classList.toggle('hidden', !open);
        b.setAttribute('aria-expanded', open ? 'true' : 'false');
        b.textContent = sendCountLabel({ listingCount: Number(b.getAttribute('data-n') || 0), listingIds: [] }) + (open ? ' ▴' : ' ▾');
      };
    });
  }
  function sendRowsHtml(sends, agent, showBuyer) {
    if (!(sends || []).length) return '<div class="uempty">No Send History.</div>';
    return '<div class="la-table">' + sends.map(function (s) {
      var n = s.listingCount || (s.listingIds || []).length;
      return '<div class="la-send"><div><b>' + h(A().fmtTs(s.sentAt)) + '</b>' + (showBuyer ? '<div>' + h(s.buyerName || '') + '</div>' : '') + '</div>' +
        '<div><span class="pill p-pend">' + (s.channel === 'sms' ? 'SMS' : 'Email') + '</span></div>' +
        '<div><button type="button" class="ub la-mls-tog" data-mls="' + h(s.id) + '" data-n="' + h(n) + '" aria-expanded="false">' + h(sendCountLabel(s)) + ' ▾</button>' +
        '<div class="la-mls hidden" id="mls-' + h(s.id) + '">' + (s.listingIds || []).map(function (id) { return '<a href="https://www.enesmarealty.com/homes/listing/?mls=' + h(id) + '&agent=' + h(L().agentSlug(agent)) + '&locked=1" target="_blank" rel="noopener">' + h(id) + '</a>'; }).join(' ') + '</div></div>' +
        '<div class="la-eng">' + engageHtml(s) + '</div></div>';
    }).join('') + '</div>';
  }
  function favRowsHtml(favs, showBuyer, emptyText) {
    if (!(favs || []).length) return '<div class="uempty">' + h(emptyText || 'No Hearted Properties.') + '</div>';
    return favs.map(function (f) {
      return '<div class="la-fav">' + (f.photoUrl ? '<img class="la-thumb" src="' + h(f.photoUrl) + '" alt="">' : '<span class="la-heart" aria-hidden="true">&#9829;</span>') +
        '<div><b>' + h(f.address || ('MLS ' + f.mlsId)) + '</b><div>' + h(L().money(f.price)) + (showBuyer && f.buyerName ? ' · ' + h(f.buyerName) : '') + '</div>' +
        '<div>' + h(A().fmtTs(f.createdAt)) + '</div>' +
        (f.listingUrl ? '<div><a href="' + h(f.listingUrl) + '" target="_blank" rel="noopener">View Property</a></div>' : '') +
        '</div><button type="button" class="ub red" data-unfav="' + h(f.id) + '">Remove</button></div>';
    }).join('');
  }
  function laFavHtml(favs) {
    return '<div class="card gb"><h2>Hearted Properties</h2>' + favRowsHtml(favs, false) + '</div>';
  }
  function laHistHtml(sends, agent) {
    return '<div class="card gb"><h2>Send History</h2>' + sendRowsHtml(sends, agent) + '</div>';
  }

  function filterFields(f) {
    f = L().normFilters(f);
    var opt = function (v, l, cur) { return '<option value="' + h(v) + '"' + (String(v) === String(cur) ? ' selected' : '') + '>' + h(l) + '</option>'; };
    return '<div class="la-form">' +
      '<div class="f full"><label for="laArea">City / ZIP / Area</label><input id="laArea" value="' + h(f.area) + '"></div>' +
      '<div class="f"><label for="laMinP">Min Price</label><input id="laMinP" inputmode="numeric" value="' + h(f.minPrice) + '"></div>' +
      '<div class="f"><label for="laMaxP">Max Price</label><input id="laMaxP" inputmode="numeric" value="' + h(f.maxPrice) + '"></div>' +
      '<div class="f"><label for="laBeds">Min Beds</label><input id="laBeds" inputmode="numeric" value="' + h(f.minBeds) + '"></div>' +
      '<div class="f"><label for="laBaths">Min Baths</label><input id="laBaths" inputmode="numeric" value="' + h(f.minBaths) + '"></div>' +
      '<div class="f"><label for="laType">Property Type</label><select id="laType">' + opt('', 'Any', f.propertyType) + L().TYPES.map(function (t) { return opt(t, t, f.propertyType); }).join('') + '</select></div>' +
      '<div class="f"><label for="laSqft">Min Sq Ft</label><input id="laSqft" inputmode="numeric" value="' + h(f.minSqFt) + '"></div>' +
      '<div class="f full"><label>Status</label><div class="la-picks">' +
        L().STATUSES.map(function (s) { return '<label class="la-check"><input type="checkbox" data-st="' + h(s) + '"' + (f.statuses.indexOf(s) >= 0 ? ' checked' : '') + '> ' + h(s) + '</label>'; }).join('') +
      '</div></div></div>';
  }
  function readFilters() {
    return L().normFilters({
      area: qs('#laArea') ? qs('#laArea').value : '',
      minPrice: qs('#laMinP') ? qs('#laMinP').value : '',
      maxPrice: qs('#laMaxP') ? qs('#laMaxP').value : '',
      minBeds: qs('#laBeds') ? qs('#laBeds').value : '',
      minBaths: qs('#laBaths') ? qs('#laBaths').value : '',
      propertyType: qs('#laType') ? qs('#laType').value : '',
      minSqFt: qs('#laSqft') ? qs('#laSqft').value : '',
      statuses: qsa('[data-st]').filter(function (x) { return x.checked; }).map(function (x) { return x.getAttribute('data-st'); })
    });
  }

  function cardHtml(listing, agent) {
    var photo = L().listingPhoto(listing);
    var href = L().listingUrl(listing, agent);
    var facts = [L().bedsOf(listing) ? L().bedsOf(listing) + ' Beds' : '', L().bathsOf(listing) ? L().bathsOf(listing) + ' Baths' : '', L().sqftOf(listing) ? L().sqftOf(listing).toLocaleString('en-US') + ' Sq Ft' : ''].filter(Boolean).join(' · ');
    return '<article class="la-home"><a href="' + h(href) + '" target="_blank" rel="noopener">' +
      (photo ? '<img src="' + h(photo) + '" alt="' + h(L().listingAddress(listing)) + '">' : '<img alt="">') +
      '<div class="bd"><b>' + h(L().money(L().listingPrice(listing))) + '</b>' +
      '<div>' + h(L().listingStreet(listing)) + '</div><div>' + h(L().listingCity(listing)) + '</div>' +
      (facts ? '<div>' + h(facts) + '</div>' : '') +
      '<div class="la-meta"><span class="pill p-ok">' + h(L().listingStatus(listing)) + '</span>' + (listing.alertBadges || []).map(function (b) { return '<span class="pill p-pend">' + h(b) + '</span>'; }).join('') + '</div>' +
      (L().listedBy(listing) ? '<div class="la-attr">' + h(L().listedBy(listing)) + '</div>' : '') +
      '</div></a></article>';
  }

  function drawPreview(listings, agent) {
    state.listings = listings || [];
    var box = qs('#laPrev');
    if (!box) return;
    var listOn = state.view !== 'map';
    box.innerHTML = '<div class="la-toggle"><button type="button" class="ub' + (listOn ? ' on' : '') + '" id="laListBtn">List View</button><button type="button" class="ub' + (!listOn ? ' on' : '') + '" id="laMapBtn">Map View</button></div>' +
      (listOn
        ? '<div class="la-list" id="laList">' + (state.listings.length ? state.listings.map(function (x) { return cardHtml(x, agent); }).join('') : '<div class="uempty">No Matching Listings.</div>') + '</div>'
        : '<div class="la-map" id="laMap" role="region" aria-label="Map View"></div>');
    qs('#laListBtn').onclick = function () { state.view = 'list'; drawPreview(state.listings, agent); };
    qs('#laMapBtn').onclick = function () { state.view = 'map'; drawPreview(state.listings, agent); };
    if (!listOn) plotMap(state.listings, agent);
  }

  function plotMap(listings, agent) {
    leafletReady().then(function (Leaflet) {
      var el = qs('#laMap');
      if (!el) return;
      if (state.map) { try { state.map.remove(); } catch (e) { } state.map = null; }
      var map = Leaflet.map(el, { scrollWheelZoom: true }).setView([34.05, -117.55], 9);
      Leaflet.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { attribution: '&copy; OpenStreetMap', maxZoom: 19 }).addTo(map);
      var bounds = [];
      (listings || []).forEach(function (listing) {
        var lat = Number(listing.latitude), lng = Number(listing.longitude);
        if (!isFinite(lat) || !isFinite(lng)) return;
        var icon = Leaflet.divIcon({ className: '', html: '<div class="la-price-pin">' + L().esc(L().money(L().listingPrice(listing))) + '</div>', iconSize: [72, 24], iconAnchor: [36, 12] });
        var mk = Leaflet.marker([lat, lng], { icon: icon }).addTo(map);
        mk.bindPopup('<b>' + L().esc(L().money(L().listingPrice(listing))) + '</b><br>' + L().esc(L().listingAddress(listing)) + '<br><a href="' + L().esc(L().listingUrl(listing, agent)) + '" target="_blank" rel="noopener">View Property</a>');
        bounds.push([lat, lng]);
      });
      if (bounds.length) map.fitBounds(bounds, { padding: [28, 28], maxZoom: 13 });
      setTimeout(function () { map.invalidateSize(); }, 80);
      state.map = map;
    }).catch(function (e) { A().toast(e.message, 1); });
  }

  function loadBoot(clientId) {
    var params = {};
    if (clientId) params.clientId = clientId;
    if (state.agentId) params.agentId = state.agentId;
    return A().api('getListingAlerts', params).then(function (d) { state.boot = d; return d; });
  }
  function criteriaSummary(f) {
    f = L().normFilters(f);
    var bits = [f.area || ''];
    if (f.minPrice || f.maxPrice) bits.push((f.minPrice ? L().money(f.minPrice) : '') + (f.minPrice || f.maxPrice ? ' – ' : '') + (f.maxPrice ? L().money(f.maxPrice) : ''));
    if (f.minBeds || f.minBaths) bits.push((f.minBeds ? f.minBeds + '+ Beds' : '') + (f.minBeds && f.minBaths ? ' · ' : '') + (f.minBaths ? f.minBaths + '+ Baths' : ''));
    return bits.filter(Boolean).join(' · ');
  }
  function kpiHtml(stats) {
    stats = stats || {};
    return '<div class="la-kpis">' +
      '<div class="la-kpi"><span>Active Alerts</span><b>' + h(stats.activeAlerts || 0) + '</b></div>' +
      '<div class="la-kpi"><span>Alerts Sent</span><b>' + h(stats.alertsSent || 0) + '</b></div>' +
      '<div class="la-kpi"><span>Email Opens</span><b>' + h(stats.emailOpens || 0) + '</b><small>' + h(stats.emailOpenPct || 0) + '%</small></div>' +
      '<div class="la-kpi"><span>Link Clicks</span><b>' + h(stats.linkClicks || 0) + '</b></div>' +
      '<div class="la-kpi heart"><span>Hearted Homes</span><b>' + h(stats.heartedHomes || 0) + '</b></div>' +
      '</div>';
  }
  function filtersOn() { return !!(String(state.q || '').trim() || state.status || state.channel || state.hot); }
  function hotMark(a) { return a && a.hot ? ' <span class="la-hot" title="' + h(a.hotTip || 'Hot Buyer') + '" aria-label="' + h(a.hotTip || 'Hot Buyer') + '">🔥</span>' : ''; }
  function hayMatch(parts) {
    var q = String(state.q || '').trim().toLowerCase();
    if (!q) return true;
    return parts.join(' ').toLowerCase().indexOf(q) >= 0;
  }
  function channelKey(emailOn, smsOn) {
    if (emailOn && smsOn) return 'both';
    if (smsOn) return 'text';
    if (emailOn) return 'email';
    return '';
  }
  function channelOk(emailOn, smsOn, sendChannel) {
    if (!state.channel) return true;
    if (sendChannel) {
      if (state.channel === 'email') return sendChannel === 'email';
      if (state.channel === 'text') return sendChannel === 'sms';
      if (state.channel === 'both') return true;
    }
    return channelKey(emailOn, smsOn) === state.channel;
  }
  function statusOk(active) {
    if (!state.status) return true;
    return state.status === 'active' ? !!active : !active;
  }
  function alertById(rows, id) {
    return (rows || []).filter(function (a) { return a.id === id; })[0] || null;
  }
  function filterBarHtml() {
    var opt = function (v, l, cur) { return '<option value="' + h(v) + '"' + (v === cur ? ' selected' : '') + '>' + h(l) + '</option>'; };
    return '<div class="la-filters">' +
      '<div class="f la-search"><label for="laQ">Search</label><input type="search" id="laQ" value="' + h(state.q) + '" autocomplete="off"></div>' +
      '<div class="f"><label for="laSt">Status</label><select id="laSt">' + opt('', 'All Statuses', state.status) + opt('active', 'Active', state.status) + opt('paused', 'Paused', state.status) + '</select></div>' +
      '<div class="f"><label for="laCh">Channel</label><select id="laCh">' + opt('', 'All Channels', state.channel) + opt('email', 'Email', state.channel) + opt('text', 'Text', state.channel) + opt('both', 'Email & Text', state.channel) + '</select></div>' +
      '<div class="f"><label for="laHot">Hot Buyers</label><select id="laHot">' + opt('', 'All', state.hot) + opt('hot', 'Hot Buyers', state.hot) + '</select></div>' +
      (filtersOn() ? '<button type="button" class="ub" id="laClear">Clear</button>' : '') +
      '</div>';
  }
  function engageHtml(s) {
    if (s.channel === 'sms') {
      return '<span class="pill ' + (s.twilioStatus === 'Failed' ? 'p-miss' : 'p-ok') + '">' + h(s.twilioStatus || 'Delivered') + '</span>' +
        (s.clickedAt ? ' <span class="pill p-pend">Clicked · ' + h(A().fmtTs(s.clickedAt)) + '</span>' : '');
    }
    var bits = ['<span class="pill p-ok">Sent</span>'];
    if (s.openedAt) bits.push('<span class="pill p-pend">Opened · ' + h(A().fmtTs(s.openedAt)) + '</span>');
    if (s.clickedAt) bits.push('<span class="pill p-pend">Clicked · ' + h(A().fmtTs(s.clickedAt)) + '</span>');
    return bits.join(' ');
  }

  function alertHay(a, d) {
    var f = L().normFilters(a.filters);
    var bits = [a.clientName || '', f.area || ''];
    Object.keys(a.lastSentMlsIds || {}).forEach(function (id) { bits.push(id); });
    Object.keys(a.lastSentListings || {}).forEach(function (id) { bits.push(id); });
    (d.sends || []).forEach(function (s) {
      if (s.alertId === a.id || s.clientId === a.clientId) bits = bits.concat(s.listingIds || []);
    });
    (d.favorites || []).forEach(function (fav) {
      if (fav.alertId === a.id || fav.buyerId === a.clientId) bits.push(fav.mlsId, fav.address);
    });
    return bits;
  }
  function favsFor(d, a) {
    return (d.favorites || []).filter(function (f) { return f.alertId === a.id || f.buyerId === a.clientId; });
  }
  function sendsFor(d, a) {
    return (d.sends || []).filter(function (s) { return s.alertId === a.id || s.clientId === a.clientId; });
  }
  function openHistoryModal(d, alertId) {
    var alert = alertById(d.alerts, alertId);
    if (!alert) return;
    var m = A().modal('<h2>Send History</h2>' + sendRowsHtml(sendsFor(d, alert), d.agent), true);
    wireMlsToggle(m);
  }
  function openHeartedModal(d, alertId, clientId) {
    var alert = alertById(d.alerts, alertId);
    if (!alert) return;
    var m = A().modal('<h2>Hearted Properties</h2><div id="laHeartBox">' + favRowsHtml(favsFor(d, alert), false) + '</div>', true);
    qsa('[data-unfav]', m).forEach(function (b) {
      b.onclick = function () {
        A().api('removeListingFavorite', { id: b.getAttribute('data-unfav') }).then(function () {
          m.close();
          list(clientId);
        }).catch(function (e) { A().toast(e.message, 1); });
      };
    });
  }
  function paintList(d, clientId) {
    var rows = (d.alerts || []).filter(function (a) {
      return statusOk(a.active) && channelOk(a.emailOn, a.smsOn) && hayMatch(alertHay(a, d)) && (state.hot !== 'hot' || a.hot);
    }).sort(function (a, b) { if (!!b.hot !== !!a.hot) return a.hot ? -1 : 1; return String(a.clientName || '').localeCompare(String(b.clientName || '')); });
    var sends = (d.sends || []).filter(function (s) {
      var alert = alertById(d.alerts, s.alertId) || {};
      return statusOk(alert.id ? alert.active : true) && channelOk(alert.emailOn, alert.smsOn, s.channel) && hayMatch([s.buyerName, (s.listingIds || []).join(' '), L().normFilters(alert.filters).area]);
    });
    var favs = (d.favorites || []).filter(function (f) {
      var alert = alertById(d.alerts, f.alertId) || {};
      return statusOk(alert.id ? alert.active : true) && channelOk(alert.emailOn, alert.smsOn) && hayMatch([f.buyerName, f.address, f.mlsId]);
    });
    if (!state.agentId) state.agentId = d.agentId || (A().S.user && A().S.user.id) || '';
    if (['active', 'history', 'hearted'].indexOf(state.tab) < 0) state.tab = 'active';
    var agentPick = d.admin ? '<div class="cagent f"><label for="laAg">Agent</label><select id="laAg">' +
      (d.agents || []).map(function (a) { return '<option value="' + h(a.id) + '"' + (a.id === state.agentId ? ' selected' : '') + '>' + h(a.name) + '</option>'; }).join('') +
      '</select></div>' : '';
    var activeHtml = '<div class="card gb" id="laActive"><h2>Active Alerts</h2>' + (rows.length ? '<div class="la-table">' + rows.map(function (a) {
        var pills = (a.emailOn ? '<span class="pill p-pend">Email</span>' : '') + (a.smsOn ? '<span class="pill p-pend">Text</span>' : '');
        var hearts = favsFor(d, a).length;
        return '<div class="la-alert"><a class="la-buyer" href="#/crm/listing-alerts/a/' + h(a.id) + '">' + h(a.clientName || 'Buyer') + hotMark(a) + '</a>' +
          '<div class="la-chans">' + pills + '</div>' +
          '<button type="button" class="la-ico" data-hist="' + h(a.id) + '" aria-label="Send History" title="Send History">' + histIcon() + '</button>' +
          '<button type="button" class="la-ico la-heartbtn' + (hearts ? ' on' : '') + '" data-heart="' + h(a.id) + '" aria-label="Hearted Properties" title="Hearted Properties">' + heartIcon(!!hearts) + '<span>' + h(hearts) + '</span></button>' +
          '<button type="button" class="ub la-status" data-tog="' + h(a.id) + '" data-on="' + (a.active ? '1' : '0') + '">' + (a.active ? 'Active' : 'Paused') + '</button>' +
          '<a class="ub la-preview-btn" href="#/crm/listing-alerts/a/' + h(a.id) + '">Preview</a>' +
          '<a class="btn la-edit" href="#/crm/listing-alerts/a/' + h(a.id) + '">Edit</a>' +
          '<button type="button" class="ub red la-del" data-del="' + h(a.id) + '">Delete</button></div>';
      }).join('') + '</div>' : '<div class="uempty">No Listing Alerts.</div>') + '</div>';
    var historyHtml = '<div class="card gb" id="laHistory"><h2>Send History</h2>' + sendRowsHtml(sends, d.agent, true) + '</div>';
    var heartedHtml = '<div class="card gb" id="laHearted"><h2>Hearted Homes</h2>' + favRowsHtml(favs, true, 'No Hearted Homes.') + '</div>';
    var panel = state.tab === 'history' ? historyHtml : (state.tab === 'hearted' ? heartedHtml : activeHtml);
    shell('<a class="link cback" href="' + (clientId ? '#/crm/c/' + h(clientId) : '#/crm') + '">← ' + (clientId ? 'Client' : 'All Clients') + '</a>' +
      '<div class="top"><div><h1>Listing Alerts</h1>' + (A().crmWsBar ? A().crmWsBar() : '') + '</div>' +
      '<div class="cact"><a class="btn" href="#/crm/listing-alerts/new' + (clientId ? '/' + h(clientId) : '') + '">+ New Listing Alert</a></div></div>' +
      agentPick + kpiHtml(d.stats) +
      '<div class="seg la-tabs" role="group" aria-label="Listing Alerts">' +
      [['active', 'Active Alerts'], ['history', 'Send History'], ['hearted', 'Hearted Homes']].map(function (x) {
        return '<button type="button" data-latab="' + x[0] + '" class="' + (state.tab === x[0] ? 'on' : '') + '">' + x[1] + '</button>';
      }).join('') + '</div>' +
      filterBarHtml() + panel, function () {
      if (A().wireCrmWs) A().wireCrmWs(function () { list(clientId); });
      var ag = qs('#laAg'); if (ag) ag.onchange = function () { state.agentId = this.value; list(clientId); };
      qsa('[data-latab]').forEach(function (b) {
        b.onclick = function () { state.tab = b.getAttribute('data-latab'); paintList(d, clientId); };
      });
      var qEl = qs('#laQ');
      if (qEl) qEl.oninput = function () {
        state.q = this.value;
        var pos = this.selectionStart;
        paintList(d, clientId);
        var n = qs('#laQ'); if (n) { n.focus(); try { n.setSelectionRange(pos, pos); } catch (e) { } }
      };
      var st = qs('#laSt'); if (st) st.onchange = function () { state.status = this.value; paintList(d, clientId); };
      var ch = qs('#laCh'); if (ch) ch.onchange = function () { state.channel = this.value; paintList(d, clientId); };
      var hot = qs('#laHot'); if (hot) hot.onchange = function () { state.hot = this.value; paintList(d, clientId); };
      var clr = qs('#laClear'); if (clr) clr.onclick = function () { state.q = ''; state.status = ''; state.channel = ''; state.hot = ''; paintList(d, clientId); };
      qsa('[data-hist]').forEach(function (b) {
        b.onclick = function () { openHistoryModal(d, b.getAttribute('data-hist')); };
      });
      qsa('[data-heart]').forEach(function (b) {
        b.onclick = function () { openHeartedModal(d, b.getAttribute('data-heart'), clientId); };
      });
      wireMlsToggle();
      wireFavRemove(function () { list(clientId); });
      qsa('[data-tog]').forEach(function (b) {
        b.onclick = function () {
          A().api('toggleListingAlert', { id: b.getAttribute('data-tog'), active: b.getAttribute('data-on') !== '1' }).then(function () { list(clientId); }).catch(function (e) { A().toast(e.message, 1); });
        };
      });
      qsa('[data-del]').forEach(function (b) {
        b.onclick = function () {
          A().confirmModal('Delete Listing Alert?', 'Delete This Listing Alert.', 'Delete', function () {
            return A().api('deleteListingAlert', { id: b.getAttribute('data-del') }).then(function () { list(clientId); });
          });
        };
      });
    });
  }
  function list(clientId) {
    A().loading('crm');
    loadBoot(clientId).then(function (d) { paintList(d, clientId); }).catch(fail);
  }

  function editor(id, clientId) {
    A().loading('crm');
    loadBoot(clientId).then(function (d) {
      var alert = id ? (d.alerts || []).filter(function (a) { return a.id === id; })[0] : null;
      if (id && !alert) { location.hash = '#/crm/listing-alerts'; return; }
      state.edit = alert;
      state.clientId = (alert && alert.clientId) || clientId || '';
      state.view = 'list';
      var conn = d.connectors || {};
      var buyers = d.buyers || [];
      var f = (alert && alert.filters) || { area: 'Riverside', statuses: ['Active', 'Coming Soon'] };
      var emailOn = alert ? !!alert.emailOn : !!conn.email;
      var smsOn = alert ? !!alert.smsOn : false;
      if (!conn.email) emailOn = false;
      if (!conn.twilio) smsOn = false;
      shell('<a class="link cback" href="#/crm/listing-alerts' + (state.clientId ? '/c/' + h(state.clientId) : '') + '">← Listing Alerts</a>' +
        '<div class="top"><div><h1>' + (alert ? 'Edit Listing Alert' : 'New Listing Alert') + '</h1></div></div>' +
        '<form class="card gb" id="laForm" novalidate>' +
        '<div class="f"><label for="laBuyer">Buyer</label><select id="laBuyer">' + buyers.map(function (b) {
          return '<option value="' + h(b.id) + '"' + (b.id === state.clientId ? ' selected' : '') + '>' + h(((b.firstName || '') + ' ' + (b.lastName || '')).trim()) + '</option>';
        }).join('') + '</select></div>' +
        filterFields(f) +
        '<div class="la-form" style="margin-top:12px">' +
        '<div class="f"><label for="laFreq">Frequency</label><select id="laFreq">' + L().FREQS.map(function (x) { return '<option' + ((alert && alert.frequency) === x || (!alert && x === 'Daily') ? ' selected' : '') + '>' + h(x) + '</option>'; }).join('') + '</select></div>' +
        '<div class="f"><label for="laTime">Send Time</label><select id="laTime"><option value="09:00"' + (!alert || L().sendTimeValue(alert.sendTime) === '09:00' ? ' selected' : '') + '>9:00 AM PT</option><option value="17:00"' + (alert && L().sendTimeValue(alert.sendTime) === '17:00' ? ' selected' : '') + '>5:00 PM PT</option></select></div>' +
        '<div class="f"><label for="laExp">Expiration Date</label><input type="date" id="laExp" value="' + h((alert && alert.expirationDate) || '') + '"></div>' +
        '<div class="f"><label>Status</label><div class="la-picks"><label class="la-check"><input type="checkbox" id="laActive"' + (!alert || alert.active ? ' checked' : '') + '> Active</label></div></div>' +
        '</div>' +
        '<div class="la-form" style="margin-top:12px">' +
        '<div class="f"><label>Email</label><div class="la-gate"><label class="la-check"><input type="checkbox" id="laEmail"' + (emailOn ? ' checked' : '') + (conn.email ? '' : ' disabled') + '> Email</label>' +
          connBadge(conn.email, 'Email Connector Connected', 'Email Connector Off') +
          (conn.email ? '' : '<a class="ub" href="#/connections">Connections</a>') + '</div></div>' +
        '<div class="f"><label>Text (SMS)</label><div class="la-gate"><label class="la-check"><input type="checkbox" id="laSms"' + (smsOn ? ' checked' : '') + (conn.twilio ? '' : ' disabled') + '> Text (SMS)</label>' +
          connBadge(conn.twilio, 'Twilio Connected', 'Twilio Off') +
          (conn.twilio ? '' : '<a class="ub" href="#/connections">Connections</a>') + '</div></div>' +
        '</div>' +
        '<div class="actions"><button class="btn" type="button" id="laSearch">Preview Matches</button><button class="btn" type="submit">Save Listing Alert</button>' +
        (alert ? '<button class="ub red" type="button" id="laDel">Delete</button>' : '') + '</div><div id="laErr"></div></form>' +
        '<div class="card gb la-preview"><h2>Matching Listings</h2><div id="laPrev"></div></div>' +
        '<div class="card gb la-preview"><h2>Email Preview</h2><div class="la-mail" id="laMail"></div></div>' +
        '<div class="card gb la-preview"><h2>Text Preview</h2><div class="la-sms"><div class="la-phone"><div class="scr"><div class="la-bub" id="laSmsPrev"></div></div></div></div></div>', function () {
        function currentBuyer() {
          var idb = qs('#laBuyer').value;
          return buyers.filter(function (b) { return b.id === idb; })[0] || buyers[0] || { firstName: 'Jordan' };
        }
        function paintTemplates(listings) {
          var buyer = currentBuyer();
          var payload = { alert: { id: alert ? alert.id : '', clientId: buyer.id, filters: readFilters(), listings: listings, buyerFirstName: buyer.firstName } };
          return A().api('previewListingAlert', payload).then(function (p) {
            var mail = qs('#laMail');
            if (mail) mail.innerHTML = p.html;
            var sms = qs('#laSmsPrev');
            if (sms) sms.textContent = p.sms;
          });
        }
        function runSearch() {
          var filters = readFilters();
          qs('#laPrev').removeAttribute('data-ready');
          qs('#laPrev').innerHTML = '<div class="uempty">Loading Listings…</div>';
          return searchMatches(filters).then(function (listings) {
            qs('#laPrev').setAttribute('data-ready', '1');
            drawPreview(listings.slice(0, 12), d.agent);
            return paintTemplates(listings.slice(0, 4));
          }).catch(function (e) {
            qs('#laPrev').innerHTML = '<div class="err">' + h(e.message) + '</div>';
          });
        }
        qs('#laSearch').onclick = function () { runSearch(); };
        qs('#laForm').onsubmit = function (e) {
          e.preventDefault();
          var err = qs('#laErr');
          err.innerHTML = '';
          A().api('saveListingAlert', { alert: {
            id: alert ? alert.id : '',
            clientId: qs('#laBuyer').value,
            filters: readFilters(),
            frequency: qs('#laFreq').value,
            sendTime: qs('#laTime').value,
            expirationDate: qs('#laExp').value,
            emailOn: qs('#laEmail').checked,
            smsOn: qs('#laSms').checked,
            active: qs('#laActive').checked
          } }).then(function () {
            A().toast('Listing Alert Saved.');
            location.hash = '#/crm/listing-alerts' + (qs('#laBuyer').value ? '/c/' + qs('#laBuyer').value : '');
          }).catch(function (x) { err.innerHTML = '<div class="err">' + h(x.message) + '</div>'; });
        };
        var del = qs('#laDel');
        if (del) del.onclick = function () {
          A().confirmModal('Delete Listing Alert?', 'Delete This Listing Alert.', 'Delete', function () {
            return A().api('deleteListingAlert', { id: alert.id }).then(function () { location.hash = '#/crm/listing-alerts'; });
          });
        };
        runSearch();
      });
    }).catch(fail);
  }

  function route(hs) {
    if (!A().canCrm()) { location.hash = '#/'; return; }
    var edit = String(hs || '').match(/^\/crm\/listing-alerts\/a\/([A-Za-z0-9_-]+)/);
    if (edit) return editor(edit[1], '');
    var neu = String(hs || '').match(/^\/crm\/listing-alerts\/new(?:\/([A-Za-z0-9_-]+))?/);
    if (neu) return editor('', neu[1] || '');
    var cli = String(hs || '').match(/^\/crm\/listing-alerts\/c\/([A-Za-z0-9_-]+)/);
    if (cli) return list(cli[1]);
    return list('');
  }

  function mountClient(c) {
    if (!c || String(c.type || '').toLowerCase() !== 'buyer') return;
    var existing = qs('#laClient');
    if (existing) existing.remove();
    var host = qs('#msgMount');
    var card = document.createElement('div');
    card.className = 'card gb';
    card.id = 'laClient';
    card.innerHTML = '<div class="top"><h3>Listing Alerts</h3><div class="cact"><a class="btn" href="#/crm/listing-alerts/new/' + h(c.id) + '">New Listing Alert</a><a class="ub" href="#/crm/listing-alerts/c/' + h(c.id) + '">View Listing Alerts</a></div></div><div id="laClientList"><div class="uempty">Loading…</div></div>';
    if (host && host.parentNode) host.parentNode.insertBefore(card, host);
    else {
      var grid = qs('.cgrid');
      if (grid && grid.parentNode) grid.parentNode.insertBefore(card, grid.nextSibling);
    }
    A().api('getListingAlerts', { clientId: c.id }).then(function (d) {
      var rows = d.alerts || [];
      qs('#laClientList').innerHTML = (rows.length ? rows.map(function (a) {
        return '<div class="row"><div class="n"><b>' + h(L().normFilters(a.filters).area) + '</b><small>' + h(a.frequency) + ' · ' + h(L().sendTimeLabel(a.sendTime)) + ' · ' + (a.active ? 'Active' : 'Paused') + '</small></div>' +
          '<div class="cact"><a class="ub" href="#/crm/listing-alerts/a/' + h(a.id) + '">Edit</a></div></div>';
      }).join('') : '<div class="uempty">No Listing Alerts.</div>') + laHistHtml(d.sends || [], d.agent) + laFavHtml(d.favorites || []);
      wireMlsToggle(qs('#laClient'));
      wireFavRemove(function () { mountClient(c); });
    }).catch(function () { qs('#laClientList').innerHTML = '<div class="uempty">No Listing Alerts.</div>'; });
  }

  window.TCListingAlertsUi = { route: route, mountClient: mountClient };
})();

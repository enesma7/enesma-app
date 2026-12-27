/* Buyer Listing Alerts inside CRM. */
(function () {
  'use strict';
  function A() { return window.TCApp; }
  function L() { return window.TCListingAlerts; }
  function h(v) { return A().h(v); }
  function qs(s, r) { return A().qs(s, r); }
  function qsa(s, r) { return A().qsa(s, r); }

  var state = { boot: null, view: 'list', listings: [], map: null, edit: null, clientId: '' };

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
  function laFavHtml(favs) {
    return '<div class="card gb"><h2>Favorite Homes</h2>' +
      ((favs || []).length ? favs.map(function (f) {
        return '<div class="la-fav"><span class="la-heart" aria-hidden="true">&#9829;</span><div><b>' + h(f.address || ('MLS ' + f.mlsId)) + '</b>' +
          '<div>' + h(f.buyerName || '') + (f.price ? ' · ' + h(L().money(f.price)) : '') + '</div>' +
          (f.listingUrl ? '<div><a href="' + h(f.listingUrl) + '" target="_blank" rel="noopener">View Property</a></div>' : '') +
          '</div><button type="button" class="ub red" data-unfav="' + h(f.id) + '">Remove</button></div>';
      }).join('') : '<div class="uempty">No Favorite Homes.</div>') + '</div>';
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
    return A().api('getListingAlerts', clientId ? { clientId: clientId } : {}).then(function (d) { state.boot = d; return d; });
  }

  function list(clientId) {
    A().loading('crm');
    loadBoot(clientId).then(function (d) {
      var rows = d.alerts || [];
      var title = clientId ? 'Listing Alerts' : 'Listing Alerts';
      shell('<a class="link cback" href="' + (clientId ? '#/crm/c/' + h(clientId) : '#/crm') + '">← ' + (clientId ? 'Client' : 'All Clients') + '</a>' +
        '<div class="top"><div><h1>' + title + '</h1>' + (A().crmWsBar ? A().crmWsBar() : '') + '</div>' +
        '<div class="cact"><a class="btn" href="#/crm/listing-alerts/new' + (clientId ? '/' + h(clientId) : '') + '">New Listing Alert</a></div></div>' +
        laFeedHtml(d) +
        (rows.length ? '<div class="la-grid">' + rows.map(function (a) {
          var f = L().normFilters(a.filters);
          return '<div class="card gb la-card"><h3><a href="#/crm/c/' + h(a.clientId) + '">' + h(a.clientName || 'Buyer') + '</a></h3>' +
            '<div>' + h(f.area || '') + '</div>' +
            '<div class="la-meta"><span class="pill ' + (a.active ? 'p-ok' : 'p-miss') + '">' + (a.active ? 'Active' : 'Paused') + '</span>' +
            '<span class="pill p-pend">' + h(a.frequency) + '</span><span class="pill p-pend">' + h(L().sendTimeLabel(a.sendTime)) + '</span></div>' +
            '<div class="cact"><a class="btn" href="#/crm/listing-alerts/a/' + h(a.id) + '">Edit</a>' +
            '<button type="button" class="ub" data-tog="' + h(a.id) + '" data-on="' + (a.active ? '1' : '0') + '">' + (a.active ? 'Pause' : 'Activate') + '</button>' +
            '<button type="button" class="ub red" data-del="' + h(a.id) + '">Delete</button></div></div>';
        }).join('') + '</div>' : '<div class="card gb"><div class="uempty">No Listing Alerts.</div></div>') +
        laFavHtml(d.favorites || []), function () {
        if (A().wireCrmWs) A().wireCrmWs(function () { list(clientId); });
        if (d.unread) A().api('markListingFavoritesRead', {}).catch(function () {});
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
    }).catch(fail);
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
      }).join('') : '<div class="uempty">No Listing Alerts.</div>') + laFavHtml(d.favorites || []);
      wireFavRemove(function () { mountClient(c); });
    }).catch(function () { qs('#laClientList').innerHTML = '<div class="uempty">No Listing Alerts.</div>'; });
  }

  window.TCListingAlertsUi = { route: route, mountClient: mountClient };
})();

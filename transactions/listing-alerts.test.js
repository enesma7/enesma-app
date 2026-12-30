/* Buyer Listing Alerts: IDX filters, locked URLs, templates, demo CRUD, connector gating. */
'use strict';
var assert = require('assert');
var fs = require('fs');
var vm = require('vm');
var window = {};
var context = { window: window, console: console, setTimeout: setTimeout, clearTimeout: clearTimeout, crypto: require('crypto'), Intl: Intl };
vm.createContext(context);
['listing-alerts-logic.js', 'listing-alerts-server.js', 'crm-campaigns-logic.js', 'crm-campaigns-server.js', 'messaging-logic.js', 'messaging-server.js', 'mock.js'].forEach(function (f) {
  vm.runInContext(fs.readFileSync(__dirname + '/' + f, 'utf8'), context, { filename: f });
});
var L = context.window.TCListingAlerts;
var mock = context.window.TC_MOCK;
var html = fs.readFileSync(__dirname + '/index.html', 'utf8');
var app = fs.readFileSync(__dirname + '/app.js', 'utf8');
var ui = fs.readFileSync(__dirname + '/listing-alerts.js', 'utf8');
var gs = fs.readFileSync(__dirname + '/listing-alerts-backend/ListingAlerts.gs', 'utf8');

assert.ok(html.indexOf('listing-alerts.js?v=14') >= 0);
assert.ok(ui.indexOf('data-unfav') >= 0 && ui.indexOf('Remove') >= 0);
assert.ok(gs.indexOf('removeListingFavorite') >= 0);
assert.ok(html.indexOf('listing-alerts-logic.js?v=7') >= 0);
assert.ok(html.indexOf('listing-alerts-server.js?v=6') >= 0);
assert.ok(html.indexOf('listing-alerts.css?v=15') >= 0);
var laCss = fs.readFileSync(__dirname + '/listing-alerts.css', 'utf8');
assert.ok(laCss.indexOf('#laActive h2{margin:0 -22px 0;padding:14px 22px;background:#000007;color:#FBFBFB') >= 0);
assert.ok(laCss.indexOf('#laActive .la-buyer{display:block;margin:0 -12px 8px;padding:12px 14px;background:#000007;color:#FBFBFB;font-size:17px;font-weight:700') >= 0);
assert.ok(ui.indexOf('la-buyer') >= 0 && ui.indexOf('Listing Sent') >= 0 && ui.indexOf('la-mls hidden') >= 0 && ui.indexOf('▾') >= 0);
assert.ok(ui.indexOf('All Statuses') >= 0 && ui.indexOf('All Channels') >= 0 && ui.indexOf('Email & Text') >= 0 && ui.indexOf('laClear') >= 0);
assert.ok(ui.indexOf('data-hist') >= 0 && ui.indexOf('data-heart') >= 0 && ui.indexOf('Hearted Properties') >= 0 && ui.indexOf('No Hearted Properties') >= 0);
assert.ok(ui.indexOf('Hot Buyers') >= 0 && ui.indexOf('la-hot') < 0);
assert.ok(app.indexOf('Lead Source') >= 0 && app.indexOf('Hot Buyers') >= 0 && app.indexOf('crm-hot') >= 0);
assert.ok(gs.indexOf('captureWebsiteLead') >= 0 && gs.indexOf('captureSoldLead') >= 0 && gs.indexOf('SOLD.com') >= 0);
assert.ok(ui.indexOf('id="laHistory"') >= 0 && ui.indexOf('id="laHearted"') >= 0 && ui.indexOf('data-latab') >= 0);
assert.ok(html.indexOf('enesma-idx.enesma.workers.dev') >= 0);
assert.ok(html.indexOf('media.crmls.org') >= 0);
assert.ok(app.indexOf('#/crm/listing-alerts') >= 0);
assert.ok(app.indexOf('+ Add Client') >= 0);
assert.ok(app.indexOf('href="#/crm/listing-alerts">Listing Alerts</a><a class="btn" href="#/crm/messages/campaigns">Messages</a><a class="btn" href="#/crm/campaigns">Campaigns</a>') >= 0);
assert.ok(ui.indexOf('Active Alerts') >= 0 && ui.indexOf('Send History') >= 0 && ui.indexOf('Hearted Homes') >= 0 && ui.indexOf('Hearted Properties') >= 0);
assert.ok(ui.indexOf('+ New Listing Alert') >= 0);
assert.ok(gs.indexOf('trackListingAlertOpen') >= 0 && gs.indexOf('trackListingAlertClick') >= 0);
assert.ok(app.indexOf('TCListingAlertsUi.mountClient') >= 0);
assert.ok(ui.indexOf('List View') >= 0 && ui.indexOf('Map View') >= 0);
assert.ok(ui.indexOf('9:00 AM PT') >= 0 && ui.indexOf('5:00 PM PT') >= 0);
assert.ok(ui.indexOf('Email Connector') >= 0 && ui.indexOf('Twilio') >= 0);
assert.ok(gs.indexOf('getListingAlerts') >= 0 && gs.indexOf('runListingAlertsBatch') >= 0);
assert.ok(gs.indexOf('lastSentListings') >= 0);
var css = fs.readFileSync(__dirname + '/listing-alerts.css', 'utf8');
assert.ok(css.indexOf('.la-home a{text-decoration:none') >= 0);
assert.ok(css.indexOf('grid-template-columns:minmax(0,1fr) 130px 42px 62px 84px 84px 64px 74px') >= 0);
assert.ok(css.indexOf('overflow-wrap:anywhere') >= 0 && css.indexOf('word-break:break-word') >= 0);
assert.ok(gs.indexOf('enesma-idx.enesma.workers.dev') < 0); // URL lives in the shared logic file
assert.ok(fs.readFileSync(__dirname + '/listing-alerts-logic.js', 'utf8').indexOf('https://enesma-idx.enesma.workers.dev') >= 0);

var agent = { firstName: 'Enrique', lastName: 'Esparza', name: 'Enrique Esparza', phone: '(909) 212-2994', email: 'enrique@enesmabroker.com', dre: '01926362', photoUrl: 'https://app.enesmarealty.com/hub/assets/agents/enrique.jpg' };
var filters = L.normFilters({ area: 'Riverside', minPrice: 500000, maxPrice: 900000, minBeds: 3, minBaths: 2, propertyType: 'Single Family', minSqFt: 1400, statuses: ['Active', 'Coming Soon'] });
var queries = L.workerQueries(filters);
assert.ok(queries.some(function (q) { return q.city === 'Riverside' && q.status === 'Active' && q.type === 'Single Family' && q.beds === '3' && q.baths === '2' && q.minPrice === '500000'; }));
assert.ok(queries.some(function (q) { return q.status === 'Coming Soon'; }));
assert.ok(L.idxSearchUrl(queries[0]).indexOf('https://enesma-idx.enesma.workers.dev/search?') === 0);
assert.ok(L.workerQueries({ area: '92506', propertyType: 'Condo/Townhome' }).some(function (q) { return q.city === '92506' && q.type === 'Condo'; }));
assert.ok(L.workerQueries({ area: 'Riverside', propertyType: 'Multi-Family' }).some(function (q) { return q.type === 'Duplex'; }));
assert.ok(L.workerQueries({ area: 'Riverside', propertyType: 'Land' }).some(function (q) { return q.type === 'Land'; }));

var listing = {
  listingId: 'PW26256675', listPrice: 650000, standardStatus: 'Active', city: 'Riverside', postalCode: '92505',
  unparsedAddress: '11771 Hazeldell', bedroomsTotal: 6, bathroomsTotalInteger: 4, livingArea: 1560,
  photos: ['https://media.crmls.org/medias/34f8bc17-ebaa-49e3-99a6-d1acd3d02474.jpg'],
  listOfficeName: 'Maclons Capital Realty', latitude: 33.91, longitude: -117.50, propertySubType: 'Single Family Residence'
};
assert.ok(L.matchesLocal(listing, filters));
assert.ok(!L.matchesLocal(Object.assign({}, listing, { livingArea: 900 }), filters));
assert.strictEqual(L.listingUrl(listing, agent), 'https://www.enesmarealty.com/homes/listing/?mls=PW26256675&agent=enrique-esparza&locked=1');
assert.ok(L.listUrl(filters, agent).indexOf('https://www.enesmarealty.com/homes/?agent=enrique-esparza&locked=1&view=list') === 0);
assert.ok(L.mapUrl(filters, agent).indexOf('view=map') >= 0);
assert.strictEqual(L.homeUrl(agent), 'https://www.enesmarealty.com/enriqueesparza?locked=1');
assert.ok(L.lockedOk(L.listingUrl(listing, agent)));
assert.ok(L.lockedOk(L.listUrl(filters, agent)));
assert.ok(L.lockedOk(L.mapUrl(filters, agent)));

var email = L.emailHtml({ buyerFirstName: 'Jordan', listings: [listing, listing, listing], count: 3, filters: filters, agent: agent, unsubscribeUrl: 'https://example.test/unsub' });
assert.ok(email.indexOf('#000007') >= 0 && email.indexOf('#FBFBFB') >= 0);
assert.ok(email.indexOf('#EAD59E') >= 0 && email.indexOf('assets/email/view-property.png') >= 0);
assert.ok(email.indexOf('Listed by Maclons Capital Realty') >= 0);
assert.ok(email.indexOf('Courtesy of') < 0);
assert.ok(email.indexOf('02452262') < 0);
assert.ok(email.indexOf('assets/email/view-property.png') >= 0 && email.indexOf('alt="View Property"') >= 0);
assert.ok(email.indexOf('assets/email/heart.png') >= 0 && email.indexOf('alt="Heart"') >= 0);
assert.ok(email.indexOf('assets/email/view-list.png') >= 0 && email.indexOf('assets/email/view-map.png') >= 0);
assert.ok(email.indexOf('font-weight:400') >= 0 && email.indexOf('Listed by Maclons Capital Realty') >= 0);
assert.ok(L.favoriteUrl(listing, agent, 'LA1', 'C1', 'tok-1').indexOf('favorite=1&alert=LA1&buyer=C1&token=tok-1') >= 0);
assert.ok(L.tokenOk('tok-1', 'tok-1'));
assert.ok(!L.tokenOk('tok-1', 'tok-2'));
assert.ok(!L.tokenOk('tok-1', ''));
assert.ok(!L.tokenOk('', 'tok-1'));
var tracked = L.emailHtml({ buyerFirstName: 'Jordan', listings: [listing], count: 1, filters: filters, agent: agent, alertId: 'LA1', buyerId: 'C1', token: 'tok-1', sendId: 'LS9', unsubscribeUrl: 'https://example.test/unsub' });
assert.ok(tracked.indexOf('action=trackListingAlertOpen') >= 0 && tracked.indexOf('token=tok-1') >= 0);
assert.ok(tracked.indexOf('action=trackListingAlertClick') >= 0 && tracked.indexOf('sendId=LS9') >= 0);
assert.ok(tracked.indexOf('favorite=1') >= 0 && tracked.indexOf('token=tok-1') >= 0);
assert.ok(L.smsText({ buyerFirstName: 'Jordan', count: 1, filters: filters, agent: agent, token: 'tok-1', sendId: 'LS8' }).indexOf('action=trackListingAlertClick') >= 0);
assert.ok(L.twilioStatusUrl('LS8', 'tok-1').indexOf('action=listingAlertTwilioStatus') >= 0 && L.twilioStatusUrl('LS8', 'tok-1').indexOf('token=tok-1') >= 0);
assert.ok(gs.indexOf('laRequireAlertToken_') >= 0 && gs.indexOf('laTrackOpen_') >= 0);
assert.ok(gs.indexOf("get_('CRM_Listing_Alerts', row.alertId)") >= 0);
assert.ok(L.lockedOk(L.listingUrl(listing, agent)));
assert.ok(email.indexOf('View All Matches (List View)') >= 0);
assert.ok(email.indexOf('View on Map') >= 0);
assert.ok(email.indexOf('Unsubscribe') >= 0);
assert.ok(email.indexOf('Information deemed reliable but not guaranteed. Data provided by CRMLS.') >= 0);
assert.ok(email.indexOf('agent=enrique-esparza') >= 0 && email.indexOf('locked=1') >= 0);
L.assertNoLeak(email);

var sms = L.smsText({ buyerFirstName: 'Jordan', count: 4, filters: filters, agent: agent });
assert.ok(sms.indexOf('Hi Jordan') === 0);
assert.ok(sms.indexOf('4 new homes in Riverside') >= 0);
assert.ok(sms.indexOf('view=list') >= 0 && sms.indexOf('locked=1') >= 0);
assert.ok(sms.indexOf('Enrique Esparza') >= 0);
assert.ok(sms.indexOf('Reply STOP to unsubscribe.') >= 0);
L.assertNoLeak(sms);

assert.deepStrictEqual(L.newOrDrop([listing], {}).map(L.listingId), ['PW26256675']);
assert.deepStrictEqual(L.newOrDrop([listing], { PW26256675: 650000 }), []);
assert.deepStrictEqual(L.newOrDrop([Object.assign({}, listing, { listPrice: 625000 })], { PW26256675: 650000 }).map(L.listingId), ['PW26256675']);
assert.deepStrictEqual(L.newOrDrop([listing], { PW26256675: { mlsId: 'PW26256675', status: 'Active', price: 650000 } }), []);
assert.deepStrictEqual(L.newOrDrop([Object.assign({}, listing, { listPrice: 670000 })], { PW26256675: { mlsId: 'PW26256675', status: 'Active', price: 650000 } }), []);
var nowActive = L.newOrDrop([listing], { PW26256675: { mlsId: 'PW26256675', status: 'Coming Soon', price: 650000 } });
assert.deepStrictEqual(nowActive.map(L.listingId), ['PW26256675']);
assert.strictEqual(nowActive[0].alertBadges.join('|'), 'Now Active');
var back = L.newOrDrop([listing], { PW26256675: { mlsId: 'PW26256675', status: 'Pending', price: 650000 } });
assert.strictEqual(back[0].alertBadges.join('|'), 'Back on Market');
var reduced = L.newOrDrop([Object.assign({}, listing, { listPrice: 625000 })], { PW26256675: { mlsId: 'PW26256675', status: 'Active', price: 650000 } });
assert.strictEqual(reduced[0].alertBadges.join('|'), 'Price Reduced');
var both = L.newOrDrop([Object.assign({}, listing, { listPrice: 625000 })], { PW26256675: { mlsId: 'PW26256675', status: 'Coming Soon', price: 650000 } });
assert.strictEqual(both[0].alertBadges.join('|'), 'Now Active|Price Reduced');
var stored = L.nextSentListings([listing], {}, {});
assert.strictEqual(stored.PW26256675.mlsId, 'PW26256675');
assert.strictEqual(stored.PW26256675.status, 'Active');
assert.strictEqual(stored.PW26256675.price, 650000);
assert.ok(L.emailHtml({ listings: [nowActive[0]], count: 1, filters: filters, agent: agent }).indexOf('Now Active') >= 0);
assert.strictEqual(L.LEAD_SOURCES.join('|'), 'Website|Open House|SOLD.com|Referral|Sphere|Social Media|Other');
var hotNow = new Date('2026-12-27T20:00:00Z');
var hot = L.hotBuyerSignal('C1', [{ buyerId: 'C1', createdAt: '2026-12-26T17:28:00.000Z' }], [{ clientId: 'C1', clickedAt: '2026-12-26T17:25:00.000Z', clickCount: 1 }, { clientId: 'C1', clickedAt: '2026-12-26T17:31:00.000Z', clickCount: 1 }], hotNow);
assert.ok(hot.hot && hot.hearts === 1 && hot.clicks === 2);
assert.strictEqual(hot.tip, 'Hot Buyer · 1 Heart, 2 Clicks');
assert.ok(!L.hotBuyerSignal('C1', [{ buyerId: 'C1', createdAt: '2026-12-01T17:28:00.000Z' }], [{ clientId: 'C1', clickedAt: '2026-12-01T17:25:00.000Z', clickCount: 2 }], hotNow).hot);
assert.ok(!L.hotBuyerSignal('M1', [], [{ clientId: 'M1', clickedAt: '2026-12-26T17:25:00.000Z', clickCount: 1 }], hotNow).hot);
assert.strictEqual(L.sendTimeLabel('09:00'), '9:00 AM PT');
assert.strictEqual(L.sendTimeLabel('17:00'), '5:00 PM PT');
assert.ok(L.inSendWindow({ frequency: 'Instant' }, new Date('2026-12-27T20:00:00Z')));
assert.ok(L.expired({ expirationDate: '2026-12-01' }, new Date('2026-12-27T20:00:00Z')));
assert.ok(!L.expired({ expirationDate: '2026-12-31' }, new Date('2026-12-27T20:00:00Z')));

function call(body) { return mock.call(body); }

call({ action: 'login', email: 'admin@demo.test', password: 'demo' }).then(function (login) {
  var token = login.data.token;
  return call({ action: 'getListingAlerts', token: token }).then(function (boot) {
    assert.ok(boot.ok, boot.error);
    assert.ok(boot.data.connectors.email, 'demo admin mailbox is connected');
    assert.ok(!boot.data.connectors.twilio, 'demo admin Twilio starts disconnected');
    assert.ok(boot.data.buyers.some(function (b) { return b.id === 'C1'; }));
    assert.ok(boot.data.stats && boot.data.stats.activeAlerts >= 1);
    assert.ok((boot.data.alerts || []).some(function (a) { return a.clientId === 'C1' && a.hot && a.hotTip.indexOf('Hot Buyer') === 0; }));
    return call({ action: 'crmBoot', token: token }).then(function (crm) {
      assert.ok(crm.ok, crm.error);
      assert.ok(crm.data.sources.indexOf('SOLD.com') >= 0 && crm.data.sources.indexOf('Social Media') >= 0);
      assert.ok(crm.data.clients.some(function (c) { return c.id === 'C1' && c.hot && c.source === 'Website'; }));
      return call({ action: 'captureSoldLead', token: token, firstName: 'Jordan', lastName: 'Hale', email: 'jordan.hale.sample.client@example.test', phone: '951-555-0142' });
    }).then(function (sold) {
      assert.ok(sold.ok, sold.error);
      assert.strictEqual(sold.data.id, 'C1');
      return call({ action: 'crmGetClient', token: token, id: 'C1' });
    }).then(function (got) {
      assert.ok(got.ok, got.error);
      assert.strictEqual(got.data.client.source, 'SOLD.com');
      return call({ action: 'captureWebsiteLead', token: token, firstName: 'Jordan', lastName: 'Hale', email: 'jordan.hale.sample.client@example.test', phone: '951-555-0142' });
    }).then(function (web) {
      assert.ok(web.ok, web.error);
      assert.strictEqual(web.data.id, 'C1');
      assert.ok((boot.data.sends || []).some(function (s) { return s.channel === 'email' && s.openedAt; }));
      assert.ok((boot.data.sends || []).some(function (s) { return s.channel === 'sms' && s.twilioStatus === 'Delivered' && s.clickedAt; }));
      return call({ action: 'saveListingAlert', token: token, alert: { clientId: 'C1', filters: filters, frequency: 'Daily', sendTime: '09:00', emailOn: true, smsOn: true, active: true } });
    });
  }).then(function (saved) {
    assert.ok(!saved.ok, 'SMS stays blocked until Twilio is connected');
    return call({ action: 'saveListingAlert', token: token, alert: { clientId: 'C1', filters: filters, frequency: 'Weekly', sendTime: '17:00', expirationDate: '2027-06-01', emailOn: true, smsOn: false, active: true } });
  }).then(function (saved) {
    assert.ok(saved.ok, saved.error);
    var id = saved.data.alert.id;
    assert.strictEqual(saved.data.alert.frequency, 'Weekly');
    assert.strictEqual(saved.data.alert.sendTime, '17:00');
    return call({ action: 'previewListingAlert', token: token, alert: { id: id, clientId: 'C1', filters: filters, listings: [listing, listing, listing] } }).then(function (prev) {
      assert.ok(prev.ok, prev.error);
      assert.ok(prev.data.html.indexOf('Listed by') >= 0);
      assert.ok(prev.data.html.indexOf('Heart') >= 0);
      assert.ok(prev.data.html.indexOf('favorite=1') >= 0);
      assert.ok(prev.data.html.indexOf('token=') >= 0);
      assert.ok(prev.data.sms.indexOf('Reply STOP to unsubscribe.') >= 0);
      var alertToken = decodeURIComponent((prev.data.html.match(/token=([^"&]+)/) || [])[1] || '');
      assert.ok(alertToken, 'preview favorite URL includes the alert token');
      return call({ action: 'recordListingFavorite', alertId: id, buyerId: 'C1', mlsId: 'PW26256675', address: '11771 Hazeldell, Riverside', price: 650000, listingUrl: L.listingUrl(listing, agent) }).then(function (missingFav) {
        assert.ok(!missingFav.ok, 'favorite without token is rejected');
        return call({ action: 'recordListingFavorite', alertId: id, buyerId: 'C1', mlsId: 'PW26256675', token: 'wrong-token', address: '11771 Hazeldell, Riverside', price: 650000 });
      }).then(function (badFav) {
        assert.ok(!badFav.ok, 'favorite with a wrong token is rejected');
        return call({ action: 'recordListingFavorite', alertId: id, buyerId: 'C1', mlsId: 'PW26256675', token: alertToken, address: '11771 Hazeldell, Riverside', price: 650000, listingUrl: L.listingUrl(listing, agent) });
      });
    }).then(function (fav) {
      assert.ok(fav.ok, fav.error);
      assert.strictEqual(fav.data.favorite.mlsId, 'PW26256675');
      var favId = fav.data.favorite.id;
      return call({ action: 'previewListingAlert', token: token, alert: { id: id, clientId: 'C1', filters: filters, listings: [listing] } }).then(function (prev2) {
        var alertToken = decodeURIComponent((prev2.data.html.match(/token=([^"&]+)/) || [])[1] || '');
        return call({ action: 'getListingFavorites', token: token, clientId: 'C1' }).then(function (got) {
          assert.ok(got.ok, got.error);
          assert.ok(got.data.favorites.length >= 1);
          assert.ok(got.data.unread >= 1);
          return call({ action: 'removeListingFavorite', alertId: id, buyerId: 'C1', mlsId: 'PW26256675' }).then(function (missingRemove) {
            assert.ok(!missingRemove.ok, 'public un-heart without token is rejected');
            return call({ action: 'removeListingFavorite', alertId: id, buyerId: 'C1', mlsId: 'PW26256675', token: 'wrong-token' });
          }).then(function (badRemove) {
            assert.ok(!badRemove.ok, 'public un-heart with a wrong token is rejected');
            return call({ action: 'removeListingFavorite', alertId: id, buyerId: 'C1', mlsId: 'PW26256675', token: alertToken });
          });
        }).then(function (removed) {
          assert.ok(removed.ok, removed.error);
          return call({ action: 'getListingFavorites', token: token, clientId: 'C1' });
        }).then(function (afterFav) {
          assert.ok(afterFav.ok, afterFav.error);
          assert.strictEqual(afterFav.data.favorites.filter(function (f) { return f.id === favId; }).length, 0);
          return call({ action: 'recordListingFavorite', alertId: id, buyerId: 'C1', mlsId: 'PW26256675', token: alertToken, address: '11771 Hazeldell, Riverside', price: 650000 });
        });
      });
    }).then(function (fav2) {
      assert.ok(fav2.ok, fav2.error);
      return call({ action: 'removeListingFavorite', token: token, id: fav2.data.favorite.id });
    }).then(function (removed2) {
      assert.ok(removed2.ok, removed2.error);
      return call({ action: 'trackListingAlertOpen', sendId: 'LS4' }).then(function (missingOpen) {
        assert.ok(!missingOpen.ok, 'open without token is rejected');
        return call({ action: 'trackListingAlertOpen', sendId: 'LS4', token: 'wrong-token' });
      }).then(function (badOpen) {
        assert.ok(!badOpen.ok, 'open with a wrong token is rejected');
        return call({ action: 'trackListingAlertOpen', sendId: 'LS4', token: 'demo-unsub-LADEMO2' });
      });
    }).then(function (opened) {
      assert.ok(opened.ok, opened.error);
      return call({ action: 'trackListingAlertClick', sendId: 'LS4' }).then(function (missingClick) {
        assert.ok(!missingClick.ok, 'click without token is rejected');
        return call({ action: 'trackListingAlertClick', sendId: 'LS4', token: 'wrong-token' });
      }).then(function (badClick) {
        assert.ok(!badClick.ok, 'click with a wrong token is rejected');
        return call({ action: 'trackListingAlertClick', sendId: 'LS4', token: 'demo-unsub-LADEMO2' });
      });
    }).then(function (clicked) {
      assert.ok(clicked.ok, clicked.error);
      return call({ action: 'listingAlertTwilioStatus', sendId: 'LS2', MessageStatus: 'delivered' }).then(function (missingTw) {
        assert.ok(!missingTw.ok, 'Twilio status without token is rejected');
        return call({ action: 'listingAlertTwilioStatus', sendId: 'LS2', MessageStatus: 'delivered', token: 'wrong-token' });
      }).then(function (badTw) {
        assert.ok(!badTw.ok, 'Twilio status with a wrong token is rejected');
        return call({ action: 'listingAlertTwilioStatus', sendId: 'LS2', MessageStatus: 'delivered', token: 'demo-unsub-LADEMO1' });
      });
    }).then(function (tw) {
      assert.ok(tw.ok, tw.error);
      assert.strictEqual(tw.data.twilioStatus, 'Delivered');
      return call({ action: 'toggleListingAlert', token: token, id: id, active: false });
    }).then(function (tog) {
      assert.ok(tog.ok, tog.error);
      assert.strictEqual(tog.data.alert.active, false);
      return call({ action: 'deleteListingAlert', token: token, id: id });
    }).then(function (del) {
      assert.ok(del.ok, del.error);
      return call({ action: 'getListingAlerts', token: token, clientId: 'C1' });
    }).then(function (after) {
      assert.ok(!after.data.alerts.some(function (a) { return a.id === id; }), 'deleted alerts are removed for good');
    });
  });
}).then(function () {
  console.log('transactions/listing-alerts.test.js: all checks passed');
}).catch(function (e) {
  console.error(e);
  process.exit(1);
});

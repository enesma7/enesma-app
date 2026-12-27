/* Transaction Center · Checklists, C.A.R. Legal Hotline, Office Documents, Policies & Procedures.
   Content comes from the same signed-in hubPrivate / hubFile / hubW9 actions the Agent Hub uses. */
(function () {
  'use strict';
  function A() { return window.TCApp; }
  var CACHE = { content: null, C: { site: {} }, policies: '', files: {} };

  function rewriteHref(href) {
    href = String(href || '').trim();
    if (!href) return '#/office-documents';
    if (href === '#/compliance/transaction-checklists' || href === '#/compliance/checklists') return '#/checklists';
    if (href === '#/compliance/c-a-r-legal-hotline' || href === '#/compliance/legal-hotline') return '#/legal-hotline';
    if (href === '#/compliance/office-documents') return '#/office-documents';
    if (href === '#/compliance/office-policies' || href === '#/office-policies') return '#/office-documents/policies';
    if (href === '#/compliance/w9' || href === '#/w9') return '#/w9';
    if (/^https:\/\/agent\.enesmarealty\.com\/#\/compliance\/office-documents/.test(href)) return '#/office-documents';
    if (/^https:\/\/agent\.enesmarealty\.com\/#\/compliance\/office-policies/.test(href)) return '#/office-documents/policies';
    if (/^https:\/\/agent\.enesmarealty\.com\/#\/compliance\/transaction-checklists/.test(href)) return '#/checklists';
    if (/^https:\/\/agent\.enesmarealty\.com\/#\/file\//.test(href)) return href.replace('https://agent.enesmarealty.com/', '');
    return href;
  }
  function isExternal(href) { return /^https?:|^mailto:|^tel:/i.test(href); }
  function loadPrivate() {
    if (CACHE.content) return Promise.resolve(CACHE);
    return A().api('hubPrivate').then(function (d) {
      var content = (d && d.content) || d || {};
      CACHE.content = content;
      CACHE.C = { site: {} };
      var box = { policies: '', C: CACHE.C };
      if (window.HubPolicy) window.HubPolicy.applyTo(content, box);
      CACHE.policies = box.policies || content.policies || '';
      return CACHE;
    });
  }
  function cards(items, extra) {
    var list = (items || []).slice();
    if (extra) list = extra.concat(list);
    if (!list.length) return '<div class="card gb"><p class="empty">Nothing Here</p></div>';
    return '<div class="res-grid">' + list.map(function (t) {
      var href = rewriteHref(t.href || t.url || '');
      var ext = t.ext || isExternal(href);
      var title = t.title || t.t || t.name || 'Document';
      return '<a class="res-card gb" href="' + A().h(href) + '"' + (ext ? ' target="_blank" rel="noopener"' : '') + '><span class="rule"></span><b>' + A().h(title) + '</b></a>';
    }).join('') + '</div>';
  }
  function heading(title) {
    return '<div class="top"><div><span class="rule"></span><h1>' + A().h(title) + '</h1></div></div>';
  }
  function fail(active, err) {
    A().page(active, heading(active === 'checklists' ? 'Checklists' : active === 'legal' ? 'C.A.R. Legal Hotline' : 'Office Documents') + '<div class="err">' + A().h(err && err.message ? err.message : 'Could Not Load') + '</div>');
  }

  function checklistsView() {
    A().loading('office');
    loadPrivate().then(function (box) {
      A().page('office', '<p class="crumb"><a href="#/office-documents">Office Documents</a></p>' + heading('Checklists') + cards(box.C.site && box.C.site.checklists));
    }).catch(function (e) { fail('office', e); });
  }
  function legalView() {
    A().loading('office');
    loadPrivate().then(function (box) {
      var L = box.C.legal || {};
      var tel = L.tel || '(213) 739-8282';
      var broker = L.brokerTel || '(213) 739-8350';
      var qa = (L.items || []).map(function (it) {
        return '<article class="card gb res-qa"><h2>' + A().h(it.q) + '</h2><div>' + (it.a || '') + '</div></article>';
      }).join('');
      A().page('office', '<p class="crumb"><a href="#/office-documents">Office Documents</a></p>' + heading('C.A.R. Legal') +
        '<div class="card gb hotline-card"><p class="kicker">' + A().h(L.title || 'Member Legal Services') + '</p>' +
        '<a class="tel" href="tel:+12137398282">' + A().h(tel) + '</a>' +
        (L.revised ? '<p>' + A().h(L.revised) + '</p>' : '') +
        '<p>Designated REALTORS®, Broker/Owners, And Office Managers May Also Call <a href="tel:+12137398350">' + A().h(broker) + '</a>.</p></div>' +
        qa);
    }).catch(function (e) { fail('office', e); });
  }
  function officeDocsView() {
    A().loading('office');
    loadPrivate().then(function () {
      var cards4 = [
        { title: 'Checklists', href: '#/checklists' },
        { title: 'W9', href: '#/w9' },
        { title: 'C.A.R. Legal', href: '#/legal-hotline' },
        { title: 'Policies and Procedures', href: '#/office-documents/policies' }
      ];
      A().page('office', heading('Office Documents') + cards(cards4));
    }).catch(function (e) { fail('office', e); });
  }
  function policiesView() {
    A().loading('office');
    loadPrivate().then(function () {
      var html = window.HubPolicy ? window.HubPolicy.present(CACHE.policies, CACHE.content) : (CACHE.policies || '');
      html = String(html || '').replace(/href="#\/file\//g, 'href="#/file/').replace(/href="#\/compliance\/office-documents"/g, 'href="#/office-documents"');
      A().page('office', '<p class="crumb"><a href="#/office-documents">Office Documents</a></p>' + heading('Policies and Procedures') +
        '<div class="card gb policy-doc">' + (html || '<p>Nothing Here</p>') + '</div>');
    }).catch(function (e) { fail('office', e); });
  }
  function fileView(key) {
    A().loading('office');
    function show(f) {
      var isPdf = f.mime === 'application/pdf';
      A().page(pageForFile(), heading(f.name || 'Document') +
        '<div class="card gb res-file">' +
        (isPdf ? '<iframe class="res-frame" title="' + A().h(f.name || 'Document') + '" src="' + A().h(f.url) + '"></iframe>' : '') +
        '<p class="policy-actions">' + (isPdf ? '<a class="btn" href="' + A().h(f.url) + '" target="_blank" rel="noopener">Open</a> ' : '') +
        '<a class="btn' + (isPdf ? ' ub' : '') + '" href="' + A().h(f.url) + '" download="' + A().h(f.name || 'document') + '">Download</a></p></div>');
    }
    if (CACHE.files[key]) return show(CACHE.files[key]);
    A().api('hubFile', { key: key }).then(function (d) {
      var bin = atob(d.base64), bytes = new Uint8Array(bin.length), i;
      for (i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      CACHE.files[key] = { name: d.name, mime: d.mime, url: URL.createObjectURL(new Blob([bytes], { type: d.mime })) };
      show(CACHE.files[key]);
    }).catch(function (e) { fail(pageForFile(), e); });
  }
  function w9View() {
    A().loading('office');
    if (CACHE.files.w9) {
      return A().page('office', '<p class="crumb"><a href="#/office-documents">Office Documents</a></p>' + heading('W9') + '<div class="card gb res-file"><iframe class="res-frame" title="W9" src="' + A().h(CACHE.files.w9.url) + '"></iframe><p class="policy-actions"><a class="btn" href="' + A().h(CACHE.files.w9.url) + '" target="_blank" rel="noopener">Open W9</a> <a class="ub" href="' + A().h(CACHE.files.w9.url) + '" download="ENESMA-Realty-W9.pdf">Download PDF</a></p></div>');
    }
    A().api('hubW9').then(function (d) {
      var bin = atob(d.base64), bytes = new Uint8Array(bin.length), i;
      for (i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      CACHE.files.w9 = { name: 'ENESMA-Realty-W9.pdf', mime: 'application/pdf', url: URL.createObjectURL(new Blob([bytes], { type: 'application/pdf' })) };
      w9View();
    }).catch(function (e) { fail('office', e); });
  }
  function pageForFile() {
    var hs = (location.hash || '').replace(/^#/, '');
    return 'office';
  }

  window.TCResources = {
    route: function (hs) {
      if (hs === '/checklists') return checklistsView();
      if (hs === '/legal-hotline') return legalView();
      if (hs === '/office-documents') return officeDocsView();
      if (hs === '/office-documents/policies' || hs === '/office-policies') return policiesView();
      if (hs === '/w9') return w9View();
      var mf = hs.match(/^\/file\/([A-Za-z0-9._~-]+)$/);
      if (mf) return fileView(mf[1]);
      return false;
    },
    pageFor: function (hs) {
      if (hs === '/checklists' || hs === '/legal-hotline' || hs === '/office-documents' || hs === '/office-documents/policies' || hs === '/office-policies' || hs === '/w9') return 'office';
      if (/^\/file\/[A-Za-z0-9._~-]+$/.test(hs)) return pageForFile();
      return '';
    },
    rewriteHref: rewriteHref
  };
})();

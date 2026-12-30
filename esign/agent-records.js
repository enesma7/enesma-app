/* ENESMA E-Sign · User Records (admin only): onboarding / offboarding envelopes, grouped per person.
 * Loaded before app.js; app.js calls window.ES_REC(ESAPP). Data comes from the E-Sign action "agentRecords".
 * These envelopes never appear in the regular Envelopes or Documents lists. They are kept at least 3 years after the agent
 * leaves; there is no delete here. */
(function () {
  'use strict';
  window.ES_REC = function (A) {
    var h = A.h, add = A.add, clear = A.clear, toast = A.toast, busy = A.busy, errBox = A.errBox, $app = A.$app;
    var PILL = { Active: 'active', Onboarding: 'packet_sent', Offboarding: 'offboarding', Left: 'terminated', Canceled: 'canceled' };
    function ymd(s) { var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(s || '')); return m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : null; }
    function day(s) { var d = ymd(s); return d ? d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) : ''; }
    function keepText(g) { return g.keepUntil ? day(g.keepUntil) : g.agentStatus === 'Left' || g.agentStatus === 'Canceled' ? '—' : 'Active'; }
    function pdf(btn, e, kind) {
      busy(btn, true, 'Preparing…');
      A.api('getEnvelopePdf', { id: e.id, final: kind === 'final', certificate: kind === 'cert' }).then(function (d) {
        busy(btn, false); A.downloadPdf(d.name + (kind === 'cert' ? ' - Certificate' : ' - Signed'), d.pdf);
      }).catch(function (er) { busy(btn, false); toast(er.message); });
    }
    function envRow(e) {
      var signed = (e.recipients || []).filter(function (r) { return r.status === 'signed'; }).length;
      var when = e.status === 'completed' ? 'Completed ' + A.fmt(e.completedAt, false) : e.status === 'voided' ? 'Voided ' + A.fmt(e.voidedAt, false) : 'Sent ' + A.fmt(e.sentAt, false);
      return h('div', { class: 'item' }, h('div', { style: { minWidth: 0 } }, h('div', { class: 't' }, e.name),
        h('div', { class: 'm' }, e.kind + ' · ' + when + ' · ' + signed + ' of ' + (e.recipients || []).length + ' signed')),
        h('div', { class: 'r arec-acts' }, A.badge(e.status),
          h('a', { class: 'btn sm ghost', href: '#/envelope/' + e.id }, 'Open'),
          e.status === 'completed' ? h('button', { class: 'btn sm red', type: 'button', onclick: function (ev) { pdf(ev.currentTarget, e, 'final'); } }, 'Signed PDF') : null,
          e.status === 'completed' ? h('button', { class: 'btn sm ghost', type: 'button', onclick: function (ev) { pdf(ev.currentTarget, e, 'cert'); } }, 'Certificate') : null));
    }
    function shownName(g) { return g.name || 'Unknown agent'; }
    // The line under the name is "Agent · email · DRE#". Team Leader is the Team segment.
    function roleOf(g) {
      var label = String(g.roleLabel || '').trim().toLowerCase(), key = String(g.role || '').trim().toLowerCase();
      if (label === 'team' || label === 'team leader' || key === 'team_leader') return 'team';
      if (label === 'tc' || key === 'tc') return 'tc';
      if (label === 'admin' || key === 'admin') return 'admin';
      return 'agent';
    }
    function sectionsOf(g) {
      if (window.ENESMA_ROLES && ENESMA_ROLES.rosterSections) return ENESMA_ROLES.rosterSections(g);
      return [roleOf(g)];
    }
    function chevron() {
      var s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'), p = document.createElementNS('http://www.w3.org/2000/svg', 'path');
      s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('class', 'arec-chev'); s.setAttribute('aria-hidden', 'true');
      p.setAttribute('d', 'M9 6l6 6-6 6'); p.setAttribute('fill', 'none'); p.setAttribute('stroke', 'currentColor');
      p.setAttribute('stroke-width', '2'); p.setAttribute('stroke-linecap', 'round'); p.setAttribute('stroke-linejoin', 'round');
      s.appendChild(p); return s;
    }
    function card(g) {
      var drop = h('div', { class: 'arec-drop', hidden: true },
        h('div', { class: 'arec-h' }, h('div', null, h('div', { class: 'm' }, [g.roleLabel || 'Agent', g.email, g.dre ? 'DRE# ' + g.dre : ''].filter(Boolean).join(' · '))),
          h('div', null, h('span', { class: 'obp obp-' + (PILL[g.agentStatus] || 'x') }, g.agentStatus), g.isTest ? h('span', { class: 'obp obp-test' }, 'TEST') : null, g.eligible ? h('span', { class: 'obp obp-signed' }, 'Eligible for review') : null)),
        h('dl', { class: 'obkv' }, h('dt', null, 'Date left'), h('dd', null, g.leftAt ? A.fmt(g.leftAt, false) : '—'), h('dt', null, 'Keep until'), h('dd', null, keepText(g)),
          g.fileId ? [h('dt', null, 'Onboarding file'), h('dd', null, h('a', { href: '#/onboarding/' + g.fileId }, g.fileId))] : null),
        h('div', { class: 'list' }, g.envelopes.length ? g.envelopes.map(envRow) : h('div', { class: 'empty' }, 'None yet')));
      var row = h('div', { class: 'arec' });
      var btn = h('button', { class: 'arec-toggle', type: 'button', 'aria-expanded': 'false', onclick: function () {
        var open = btn.getAttribute('aria-expanded') !== 'true';
        btn.setAttribute('aria-expanded', open ? 'true' : 'false');
        drop.hidden = !open; row.classList.toggle('open', open);
      } }, h('span', { class: 'arec-name' }, shownName(g)), chevron());
      add(row, [btn, drop]);
      return row;
    }
    var ROLES = [['agent', 'Agent'], ['team', 'Team'], ['tc', 'TC'], ['admin', 'Admin']];
    A.renderAgentRecords = function () {
      var q = '', role = 'agent', data = null, listEl = h('div');
      function draw() {
        clear(listEl); if (!data) return;
        var rows = data.agents.filter(function (g) {
          if (window.ENESMA_ROLES) { if (!ENESMA_ROLES.listedUnder(g, role)) return false; }
          else if (sectionsOf(g).indexOf(role) < 0 && roleOf(g) !== role) return false;
          return !q || (shownName(g) + ' ' + (g.email || '')).toLowerCase().indexOf(q) >= 0;
        });
        rows.sort(function (a, b) { return shownName(a).localeCompare(shownName(b), 'en', { sensitivity: 'base' }); });
        if (!rows.length) return listEl.appendChild(h('p', { class: 'hint' }, 'None yet'));
        add(listEl, rows.map(card));
      }
      var seg = h('div', { class: 'seg urec-seg', role: 'group', 'aria-label': 'Role' }, ROLES.map(function (s) {
        return h('button', { type: 'button', class: s[0] === role ? 'on' : '', 'aria-pressed': s[0] === role ? 'true' : 'false', onclick: function (e) {
          role = s[0];
          Array.prototype.forEach.call(e.currentTarget.parentNode.children, function (b) { b.className = ''; b.setAttribute('aria-pressed', 'false'); });
          e.currentTarget.className = 'on'; e.currentTarget.setAttribute('aria-pressed', 'true');
          draw();
        } }, s[1]);
      }));
      var search = h('input', { type: 'search', placeholder: 'Search', 'aria-label': 'Search', oninput: function () { q = search.value.toLowerCase(); draw(); } });
      var box = h('div', null, seg, h('div', { class: 'toolbar urec-search', style: { margin: '0 0 8px' } }, search), listEl);
      listEl.appendChild(h('p', { class: 'hint' }, 'None yet'));
      A.api('agentRecords').then(function (d) { data = d; draw(); }).catch(function (e) { clear(listEl).appendChild(errBox(e.message)); });
      return h('section', { class: 'card obs urec' }, h('h2', null, 'User Records'), box);
    };
    A.ROUTES.records = function () {
      if (!A.isAdmin()) return A.go('#/');
      A.clear($app);
      A.add($app, [h('div', { class: 'head' }, h('div', null, h('span', { class: 'rule' }), h('h1', null, 'User Records'))), A.renderAgentRecords()]);
    };
  };
})();

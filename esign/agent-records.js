/* ENESMA E-Sign · Agent Records (admin only): onboarding / offboarding envelopes, grouped per agent.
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
    function card(g) {
      return h('section', { class: 'card obs arec' },
        h('div', { class: 'arec-h' }, h('div', null, h('h2', null, g.name || 'Unknown agent'), h('div', { class: 'm' }, [g.roleLabel || 'Agent', g.email, g.dre ? 'DRE# ' + g.dre : ''].filter(Boolean).join(' · '))),
          h('div', null, h('span', { class: 'obp obp-' + (PILL[g.agentStatus] || 'x') }, g.agentStatus), g.isTest ? h('span', { class: 'obp obp-test' }, 'TEST') : null, g.eligible ? h('span', { class: 'obp obp-signed' }, 'Eligible for review') : null)),
        h('dl', { class: 'obkv' }, h('dt', null, 'Date left'), h('dd', null, g.leftAt ? A.fmt(g.leftAt, false) : '—'), h('dt', null, 'Keep until'), h('dd', null, keepText(g)),
          g.fileId ? [h('dt', null, 'Onboarding file'), h('dd', null, h('a', { href: '#/onboarding/' + g.fileId }, g.fileId))] : null),
        h('div', { class: 'list' }, g.envelopes.length ? g.envelopes.map(envRow) : h('div', { class: 'empty' }, 'None yet')));
    }
    A.ROUTES.records = function () {
      if (!A.isAdmin()) return A.go('#/');
      var q = '', data = null, listEl = h('div');
      function draw() {
        clear(listEl); if (!data) return;
        var rows = data.agents.filter(function (g) { return !q || (g.name + ' ' + g.email + ' ' + g.dre + ' ' + g.agentStatus).toLowerCase().indexOf(q) >= 0; });
        if (!rows.length) return listEl.appendChild(h('div', { class: 'list' }, h('div', { class: 'empty' }, h('b', null, 'None yet'))));
        add(listEl, rows.map(card));
      }
      var search = h('input', { type: 'search', placeholder: 'Search agents', 'aria-label': 'Search', oninput: function () { q = search.value.toLowerCase(); draw(); } });
      add($app, [A.testBar(), h('div', { class: 'head' }, h('div', null, h('span', { class: 'rule' }), h('h1', null, 'Agent Records'))), h('div', { class: 'toolbar' }, search), listEl]);
      listEl.appendChild(h('div', { class: 'loading' }, 'Loading…'));
      A.api('agentRecords').then(function (d) { data = d; draw(); }).catch(function (e) { clear(listEl).appendChild(errBox(e.message)); });
    };
  };
})();

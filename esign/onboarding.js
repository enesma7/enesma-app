/* ENESMA E-Sign · Agent onboarding & offboarding (individual agents). Loaded before app.js; app.js calls window.ES_ONB(ESAPP).
 * Admin:  #/onboarding (list + start with DRE#, split, cap, team, effective date, referral, notes), #/onboarding/<id>
 *         (terms editable until the agent signs, packet status + preview, DRE confirm, offboarding)
 * Agent:  #/intake (own file) → the packet is assembled while the form is open, and Submit opens the
 *         signing view on this screen immediately. Admin can open #/intake/<id> for any file.
 * Signing page: after the packet is fully executed, the Associate-Licensee sees the "Congratulations & Welcome" screen, then an optional
 *         "Connect your accounts" step (Agent Hub → Connections). It is links only: the signature is already saved.
 * Data lives in the Transaction Center (owner-only); E-Sign only proxies through action "ob". */
(function () {
  'use strict';
  window.ES_ONB = function (A) {
    var h = A.h, add = A.add, clear = A.clear, S = A.S, toast = A.toast, busy = A.busy, errBox = A.errBox, $app = A.$app;
    function ob(op, data) { return A.api('ob', { op: op, data: data || {} }); }
    var DRE_LOOKUP = 'https://www2.dre.ca.gov/PublicASP/pplinfo.asp?License_id=';   // DRE public license lookup (checked Dec 4, 2026)
    var HUB_CONNECT_URL = 'https://agent.enesmarealty.com/#/connections';           // Agent Hub → Connections (falls back to the Hub home)
    function dreOk(v) { return /^\d{8}$/.test(String(v || '').replace(/[\s-]/g, '')); }
    function dreLink(dre, label) { return h('a', { class: 'obdre-link', href: DRE_LOOKUP + encodeURIComponent(String(dre || '').replace(/[\s-]/g, '')), target: '_blank', rel: 'noopener' }, label || 'DRE License Lookup'); }
    var STATUS = { invited: 'Invited', intake: 'Intake submitted', packet_sent: 'Out for signature', signed: 'Signed · DRE pending', active: 'Active', offboarding: 'Offboarding', terminated: 'Offboarded', canceled: 'Canceled' };
    var STEPS = [['invited', 'Invite'], ['intake', 'Intake'], ['packet_sent', 'Packet signing'], ['signed', 'DRE affiliation'], ['active', 'Active']];
var ROLES = [['agent', 'Agent'], ['team_leader', 'Team Leader'], ['tc', 'TC'], ['admin', 'Admin']];
    function roleLabel(r) { var m = ROLES.filter(function (x) { return x[0] === r; })[0]; return m ? m[1] : 'Agent'; }
    function pill(st, test) { return [h('span', { class: 'obp obp-' + st }, STATUS[st] || st), test ? h('span', { class: 'obp obp-test' }, 'TEST') : null]; }
    function money(n) { n = Number(n) || 0; return '$' + n.toLocaleString('en-US', { maximumFractionDigits: 2 }); }
    function fld(label, input) { return h('div', { class: 'f' }, h('label', null, label), input); }
    function inp(v, attrs) { return h('input', Object.assign({ type: 'text', value: v == null ? '' : v }, attrs || {})); }
    var SUFFIXES = ['', 'Jr', 'Sr', 'II', 'III', 'IV'];
    function suffixSelect(value, disabled) {
      var v = String(value == null ? '' : value), opts = SUFFIXES.slice();
      if (v && opts.indexOf(v) < 0) opts.push(v);
      return h('select', { disabled: !!disabled }, opts.map(function (s) { return h('option', { value: s, selected: s === v }, s); }));
    }
    function tileName(f) { return [f.firstName, f.lastName].map(function (x) { return String(x || '').trim(); }).filter(Boolean).join(' ') || String(f.name || ''); }
    function legalName(f) { return [f.firstName, f.middleName, f.lastName, f.suffix].map(function (x) { return String(x || '').trim(); }).filter(Boolean).join(' ') || String(f.name || '').trim(); }
    function today() { var d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
    function section(title, sub, body, cls) { return h('section', { class: 'card obs ' + (cls || '') }, h('h2', null, title), sub ? h('p', { class: 'sub' }, sub) : null, body); }

    function canResend(f) { return !f.staff && !f.agentSignedAt && ['invited', 'intake', 'packet_sent'].indexOf(f.status) >= 0; }
    function resendBtn(f, cls) {
      if (!canResend(f)) return null;
      return h('button', { class: cls || 'btn plain sm', type: 'button', onclick: function (e) {
        e.stopPropagation();
        if (!confirm('Resend invitation?')) return;
        var b = e.currentTarget; busy(b, true);
        ob('obResendInvite', { id: f.id }).then(function (r) { busy(b, false); toast(r.sent ? 'Invitation sent' : 'Invitation not sent'); })
          .catch(function (er) { busy(b, false); toast(er.message); });
      } }, 'Resend invitation');
    }

    /* ================= admin list ================= */
    A.ROUTES.onboarding = function (r) {
      if (!A.isAdmin()) return A.go('#/');
      if (r && r.arg) return detail(r.arg);
      A.loading('Loading onboarding…');
      ob('obList').then(function (d) {
        A.clear($app);
        var test = d.files.filter(function (f) { return f.isTest; });
        var rows = d.files.length ? h('div', { class: 'ob-wrap obt-wrap' }, h('table', { class: 'ob-table obt' }, h('thead', null, h('tr', null, ['Name', 'Role', 'Status', 'Plan', 'Started', 'Updated', ''].map(function (x) { return h('th', null, x); }))),
          h('tbody', null, d.files.map(function (f) {
            return h('tr', { onclick: function () { A.go('#/onboarding/' + f.id); }, tabindex: 0, onkeydown: function (e) { if (e.key === 'Enter') A.go('#/onboarding/' + f.id); } },
              h('td', { 'data-l': 'Name' }, h('div', null, h('b', null, tileName(f)), h('div', { class: 'm' }, f.email))), h('td', { 'data-l': 'Role' }, f.roleLabel || roleLabel(f.role)), h('td', { 'data-l': 'Status' }, pill(f.status, f.isTest)),
              h('td', { 'data-l': 'Plan' }, f.staff ? '' : (f.planMode === 'manual' ? 'Manual ' : 'Standard ') + f.splitPct + '/' + (100 - Number(f.splitPct)) + ' · cap ' + money(f.capEffective || f.capBase)),
              h('td', { 'data-l': 'Started' }, A.fmt(f.createdAt, false)), h('td', { 'data-l': 'Updated' }, A.fmt(f.updatedAt, false)),
              h('td', { 'data-l': '', class: 'obt-act', onclick: function (e) { e.stopPropagation(); } }, resendBtn(f, 'btn plain sm')));
          })))) : h('div', { class: 'list' }, h('div', { class: 'empty' }, h('b', null, 'None yet')));
        add($app, [A.testBar(), h('div', { class: 'head' }, h('div', null, h('span', { class: 'rule' }), h('h1', null, 'Agent Onboarding')),
          h('div', { class: 'toolbar', style: { margin: 0 } }, h('button', { class: 'btn red', type: 'button', onclick: function () { startModal(d); } }, 'Start Onboarding'))),
          rows, teamsCard(d), referralCard(d), A.isAdmin() && A.renderAgentRecords ? A.renderAgentRecords() : null]);
      }).catch(function (e) { A.fatal(e, function () { A.ROUTES.onboarding(r); }); });
    };
    function referralCard() {
      var box = h('div', null, h('div', { class: 'loading' }, 'Loading referral counts…'));
      ob('obReferrals').then(function (d) {
        clear(box);
        if (!d.referrals.length) return box.appendChild(h('p', { class: 'hint' }, 'None yet'));
        box.appendChild(h('div', { class: 'ob-wrap' }, h('table', { class: 'ob-table' }, h('thead', null, h('tr', null, ['Referring agent', '$750 credits', '$1,500 credits', 'Cap reduction', 'Pending', 'Removed'].map(function (x) { return h('th', null, x); }))),
          h('tbody', null, d.referrals.map(function (x) { return h('tr', null, h('td', null, x.agentName), h('td', null, x.c750), h('td', null, x.c1500), h('td', null, money(x.reduction)), h('td', null, x.pending), h('td', null, x.removed)); })))));
      }).catch(function (e) { clear(box).appendChild(errBox(e.message)); });
      return section('Referral credits', null, box);
    }
    /** Team dropdown: "None / No team", the Transaction Center teams, and "+ Add a team…". */
    function teamSelect(teams, agents, value, disabled) {
      var sel = h('select', { disabled: !!disabled, 'data-k': 'team' });
      function fill(list, v) {
        clear(sel); add(sel, [h('option', { value: '' }, 'None / No team')].concat(list.map(function (t) { return h('option', { value: t.id, selected: t.id === v }, t.name); }), [h('option', { value: '__add' }, '+ Add a team…')]));
        sel.value = v || '';
      }
      fill(teams || [], value);
      sel.onchange = function () {
        if (sel.value !== '__add') { sel.dataset.v = sel.value; return; }
        sel.value = sel.dataset.v || '';
        addTeamModal(agents, function (r) { fill(r.teams, r.team.id); sel.dataset.v = r.team.id; });
      };
      sel.dataset.v = value || '';
      return sel;
    }
    function addTeamModal(agents, cb) {
      var name = inp('', { maxlength: 80 });
      var lead = h('select', null, h('option', { value: '' }, 'Choose the team leader…'), (agents || []).map(function (a) { return h('option', { value: a.id }, a.name); }));
      var err = h('div'), wrap = h('div', { class: 'obteamadd' }), go = h('button', { class: 'btn', type: 'button' }, 'Add team');
      go.onclick = function () {
        clear(err); busy(go, true, 'Adding…');
        ob('obTeamAdd', { name: name.value, leaderId: lead.value }).then(function (r) { toast('Team “' + r.team.name + '” added.'); wrap.remove(); cb(r); })
          .catch(function (e) { busy(go, false); err.appendChild(errBox(e.message)); });
      };
      add(wrap, [h('div', { class: 'row2' }, fld('Team name', name), fld('Team leader', lead)), err,
        h('div', { class: 'toolbar' }, go, h('button', { class: 'btn plain sm', type: 'button', onclick: function () { wrap.remove(); } }, 'Cancel'))]);
      var host = document.querySelector('.modal .obteamhost') || document.querySelector('.obteamhost');
      if (host) { host.appendChild(wrap); name.focus(); }
    }
    function teamsCard(d) {
      var box = h('div', { class: 'obteamhost' });
      function draw(list) {
        clear(box);
        add(box, [list.length ? h('ul', { class: 'obteams' }, list.map(function (t) { return h('li', null, t.name); })) : h('p', { class: 'hint' }, 'None yet'),
          h('button', { class: 'btn plain sm', type: 'button', onclick: function () { addTeamModal(d.agents, function (r) { d.teams = r.teams; draw(r.teams); }); } }, '+ Add a team')]);
      }
      draw(d.teams || []);
      return section('Teams', null, box);
    }
    /** Shared field set for Start Onboarding and the detail Terms card. */
    function termsFields(f, d, locked) {
      var T = {};
      T.dre = inp(f.dre || '', { inputmode: 'numeric', maxlength: 10, placeholder: '8 digits, e.g. 02123456', disabled: locked, autocomplete: 'off' });
      var look = h('span', { class: 'obdre-look' });
      function drawLook() { clear(look); if (dreOk(T.dre.value)) look.appendChild(dreLink(T.dre.value, 'DRE License Lookup')); }
      T.dre.oninput = drawLook; drawLook();
      T.verified = h('input', { type: 'checkbox', checked: !!f.licenseVerifiedAt, disabled: locked });
      T.split = inp(f.splitPct != null && f.splitPct !== '' ? f.splitPct : 80, { type: 'number', min: 1, max: 100, step: '0.5', disabled: locked });
      T.cap = inp(f.capBase != null && f.capBase !== '' ? f.capBase : 10000, { type: 'number', min: 0, step: 50, disabled: locked });
      T.team = teamSelect(d.teams, d.agents, f.teamId, locked);
      T.eff = inp(f.effectiveDate || today(), { type: 'date', disabled: locked });
      T.ref = h('select', { disabled: locked }, h('option', { value: '' }, 'None'), (d.agents || []).filter(function (a) { return a.id !== f.userId; }).map(function (a) { return h('option', { value: a.id, selected: a.id === f.referredById }, a.name); }));
      T.t750 = h('input', { type: 'checkbox', checked: f.referralTier === '750', disabled: locked }); T.t1500 = h('input', { type: 'checkbox', checked: f.referralTier === '1500', disabled: locked });
      T.t750.onchange = function () { if (T.t750.checked) T.t1500.checked = false; }; T.t1500.onchange = function () { if (T.t1500.checked) T.t750.checked = false; };
      var tiers = h('div', { class: 'obtiers' + (f.referredById ? '' : ' hidden') }, h('label', { class: 'check' }, T.t750, ' $750 cap reduction'), h('label', { class: 'check' }, T.t1500, ' $1,500 cap reduction'));
      T.ref.onchange = function () { tiers.classList.toggle('hidden', !T.ref.value); };
      T.notes = h('textarea', { rows: 3, maxlength: 2000}); T.notes.value = f.brokerNotes || '';
      T.values = function () {
        return { dre: T.dre.value.replace(/[\s-]/g, ''), licenseVerified: T.verified.checked, splitPct: T.split.value, capBase: T.cap.value, teamId: T.team.dataset.v || '', effectiveDate: T.eff.value,
          referredById: T.ref.value, referralTier: T.ref.value ? (T.t750.checked ? '750' : T.t1500.checked ? '1500' : '') : '', brokerNotes: T.notes.value };
      };
      T.check = function (test) {
        var v = T.values();
        if (!dreOk(v.dre)) return 'The DRE license # is 8 digits (leading zeros included).';
        if (!test && !v.licenseVerified) return 'Look up the license on the DRE public lookup and check “Verified”.';
        if (!(Number(v.splitPct) > 0 && Number(v.splitPct) <= 100)) return 'Agent split is a percent from 1 to 100.';
        if (v.capBase === '' || Number(v.capBase) < 0) return 'Enter the annual cap.';
        if (!v.effectiveDate) return 'Choose the effective date.';
        return '';
      };
      T.dom = [
        h('div', { class: 'obdre-box' }, fld('Agent DRE license #', T.dre),
          h('div', { class: 'obdre-row' }, look, h('label', { class: 'check' }, T.verified, h('span', null, 'Verified')))),
        h('div', { class: 'row2' }, fld('Agent split %', T.split), fld('Annual cap ($)', T.cap)),
        h('div', { class: 'row2' }, fld('Team (optional)', T.team), fld('Effective date', T.eff)),
        h('div', { class: 'obref' }, fld('Referred by (optional)', T.ref), tiers),
        fld('Other Terms', T.notes)];
      return T;
    }
    function startModal(d) {
      var first = inp('', { maxlength: 50, autocomplete: 'off' }), middle = inp('', { maxlength: 50, autocomplete: 'off' }), last = inp('', { maxlength: 50, autocomplete: 'off' }), suffix = suffixSelect('', false);
      var email = inp('', { type: 'email', maxlength: 120 }), phone = inp('', { type: 'tel', maxlength: 40 });
      var T = termsFields({}, d || {}, false);
      var role = h('select', { 'data-k': 'role' }, ROLES.map(function (r) { return h('option', { value: r[0] }, r[1]); }));
      var termsWrap = h('div', null, h('h3', { class: 'obh3' }, 'License & terms'), T.dom);
      function staff() { return role.value === 'tc' || role.value === 'admin'; }
      role.onchange = function () { termsWrap.classList.toggle('hidden', staff()); };
      // No test checkbox: the broker's own email address makes it a test (sends only to the broker, creates no user, never published).
      function isTest() { return String(email.value || '').trim().toLowerCase() === String(S.user.email || '').toLowerCase(); }
      var err = h('div'), go = h('button', { class: 'btn red', type: 'button', onclick: submit }, 'Start & Send Invite');
      function submit() {
        clear(err);
        if (!staff()) { var bad = T.check(isTest()); if (bad) { err.appendChild(errBox(bad)); return; } }
        if (role.value === 'admin' && !isTest() && !confirm('Give ' + (first.value || 'this person') + ' admin access?')) return;
        busy(go, true, 'Starting…');
        // Optional. An older Transaction Center that does not read these keys still starts the onboarding.
        var body = Object.assign({ role: role.value, firstName: first.value, middleName: middle.value, lastName: last.value, suffix: suffix.value, email: email.value, phone: phone.value, isTest: isTest() }, staff() ? {} : T.values());
        ob('obStart', body).then(function (r) {
          function done(msg) { A.closeModal(); toast(msg); A.go('#/'); }
          if (!r.file.staff) return done(r.file.isTest ? 'Test onboarding started. Email sent to you only.' : 'Invite sent to ' + r.file.email + '.');
          go.textContent = 'Preparing…';
          return queuePacket(r.file.id, function (m) { go.textContent = m; }).then(function () { done(r.file.isTest ? 'Test packet sent to you only.' : 'Packet sent to ' + r.file.email + '.'); })
            .catch(function (e) { A.closeModal(); toast('Started. The packet is not sent yet: ' + e.message); A.go('#/onboarding/' + r.file.id); });
        }).catch(function (e) { busy(go, false); err.appendChild(errBox(e.message)); });
      }
      A.openModal('Start Onboarding', h('div', { class: 'obstart obteamhost' },
        fld('Role', role),
        h('h3', { class: 'obh3' }, 'Person'),
        h('div', { class: 'obnames' }, fld('First name', first), fld('Middle name', middle), fld('Last name', last), fld('Suffix', suffix)),
        h('div', { class: 'row2' }, fld('Email', email), fld('Mobile phone', phone)),
        termsWrap,
        err, h('div', { class: 'actions' }, go, h('button', { class: 'btn plain', type: 'button', onclick: A.closeModal }, 'Cancel'))), { lg: true });
    }

    /* ================= admin detail ================= */
    function detail(id) {
      A.loading('Loading…');
      ob('obGet', { id: id }).then(function (d) { drawDetail(d); }).catch(function (e) { A.fatal(e, function () { detail(id); }); });
    }
    function stepper(f) {
      var order = ['invited', 'intake', 'packet_sent', 'signed', 'active'], at = order.indexOf(f.status);
      if (f.status === 'offboarding' || f.status === 'terminated') at = 5;
      return h('ol', { class: 'obsteps' }, STEPS.map(function (s, i) { return h('li', { class: i < at ? 'done' : i === at ? 'on' : '' }, h('span', null, i + 1), s[1]); }));
    }
    function drawDetail(d) {
      var f = d.file; clear($app);
      var head = h('div', { class: 'head' }, h('div', null, h('a', { class: 'link', href: '#/onboarding' }, '← All onboardings'), h('span', { class: 'rule' }),
        h('h1', null, legalName(f) || '(no name)'), h('p', { class: 'sub' }, pill(f.status, f.isTest), ' ', f.email, f.folderUrl ? [' · ', h('a', { href: f.folderUrl, target: '_blank', rel: 'noopener' }, 'Agent folder')] : null),
        f.dre ? h('div', { class: 'obdre-hero' }, h('span', { class: 'obdre-k' }, 'DRE#'), h('b', { class: 'obdre-n' }, f.dre), dreLink(f.dre), f.licenseVerifiedAt ? h('span', { class: 'obdre-ok' }, '✓ Verified ' + A.fmt(f.licenseVerifiedAt, false)) : h('span', { class: 'obdre-no' }, 'Not verified')) : null), canResend(f) ? h('div', { class: 'toolbar', style: { margin: '8px 0 0' } }, resendBtn(f, 'btn plain sm')) : null);
      add($app, [A.testBar(),
        head, f.staff ? null : stepper(f), roleCard(f), f.staff ? null : planCard(f, d), f.staff ? null : intakeCard(f, d), packetCard(f, d), f.staff ? null : exhibitCard(f), f.staff ? null : dreCard(f), offboardCard(f), dangerCard(f)]);
    }
    function roleCard(f) {
      var staffNow = !!f.staff, opts = ROLES.filter(function (r) { return staffNow ? (r[0] === 'tc' || r[0] === 'admin') : (r[0] === 'agent' || r[0] === 'team_leader'); });
      var sel = h('select', { disabled: f.status !== 'active' }, opts.map(function (r) { return h('option', { value: r[0], selected: r[0] === f.role }, r[1]); }));
      var save = h('button', { class: 'btn ghost sm', type: 'button', disabled: f.status !== 'active' }, 'Save role');
      save.onclick = function () {
        if (sel.value === f.role) return;
        if (sel.value === 'admin' && !confirm('Give ' + (f.firstName || 'this person') + ' admin access?')) return;
        busy(save, true, 'Saving…'); ob('obSetRole', { id: f.id, role: sel.value }).then(function () { toast('Role saved.'); reload(f.id); }).catch(function (e) { busy(save, false); toast(e.message); });
      };
      return section('Role', null, h('div', { class: 'toolbar' }, sel, save));
    }
    function reload(id) { return ob('obGet', { id: id }).then(drawDetail); }
    function kv(rows) { return h('dl', { class: 'obkv' }, rows.filter(function (r) { return r; }).map(function (r) { return [h('dt', null, r[0]), h('dd', null, r[1] || '—')]; })); }

    function intakeCard(f) {
      var miss = !f.intakeSubmittedAt;
      return section('2 · Agent intake', null, h('div', null,
        kv([['Legal name', legalName(f)], ['Phone', f.phone], ['Mailing address', [f.mailingAddress, f.mailingCity, f.mailingState, f.mailingZip].filter(Boolean).join(', ')],
          ['License', (f.licenseType || '?') + ' · exp ' + (f.licenseExp || '?')], ['MLS ID', f.mlsId], ['Board', f.board],
          !f.referredById ? ['Agent says referred by', f.agentReferral ? f.agentReferral : (miss ? '' : 'Left blank')] : null,
          ['Emergency contact', [f.emergencyFirst, f.emergencyLast].join(' ').trim() + (f.emergencyPhone ? ' · ' + f.emergencyPhone : '')],
          ['Vehicle use', f.drivesClients ? 'Drives clients / branded vehicle · ' + (f.insCarrier || '?') + ' · renews ' + (f.insExpires || '?') + (f.insProof ? ' · proof on file' : ' · NO PROOF') : 'No client driving or branding']]),
        h('div', { class: 'toolbar' }, h('a', { class: 'btn ghost sm', href: '#/intake/' + f.id }, miss ? 'Fill intake' : 'Edit intake'), resendBtn(f, 'btn plain sm'))));
    }

    function planCard(f, d) {
      var locked = !!f.termsLocked;
      var T = termsFields(f, d, locked), err = h('div'), out = h('div', { class: 'obteamhost' });
      T.notes.disabled = ['active', 'offboarding', 'terminated', 'canceled'].indexOf(f.status) >= 0;
      var save = h('button', { class: 'btn', type: 'button', onclick: function () {
        clear(err);
        var v = T.values(), p = { id: f.id, brokerNotes: v.brokerNotes };
        if (!locked) { var bad = T.check(f.isTest); if (bad) { err.appendChild(errBox(bad)); return; } Object.assign(p, v); }
        busy(save, true, 'Saving…');
        ob('obSaveAdmin', p).then(function (r) {
          if (!r.regenerate) { toast(r.termsChanged ? 'Saved. The packet uses these terms.' : 'Saved.'); return reload(f.id); }
          busy(save, true, 'Rebuilding packet…');
          return queuePacket(f.id, function (m) { save.textContent = m; }).then(function () { toast('Saved. Packet rebuilt; ' + f.firstName + ' was emailed the updated version and the old one was deleted.'); reload(f.id); });
        }).catch(function (e) { busy(save, false); err.appendChild(errBox(e.message)); });
      } }, locked ? 'Save Other Terms' : 'Save terms');
      add(out, [T.dom, err, h('div', { class: 'actions' }, save)]);
      return section('1 · License & terms', null, out);
    }

    function exhibitCard(f) {
      if (!f.exhibitBDocId) return null;
      return section('Exhibit B (Google Doc)', null,
        h('div', { class: 'toolbar' }, h('a', { class: 'btn ghost sm', href: f.exhibitBUrl, target: '_blank', rel: 'noopener' }, 'Open the latest copy')));
    }

    function packetCard(f) {
      var out = h('div'), info = h('div'), canBuild = (f.staff ? ['invited', 'packet_sent'] : ['intake', 'packet_sent']).indexOf(f.status) >= 0 && !f.termsLocked;
      var prev = h('button', { class: 'btn ghost', type: 'button' }, 'Preview packet');
      prev.onclick = function () { busy(prev, true, 'Loading…'); clear(info); packetPreview(f.id, info).then(function () { busy(prev, false); }).catch(function (e) { busy(prev, false); info.appendChild(errBox(e.message)); }); };
      var build = h('button', { class: f.status === 'packet_sent' ? 'btn plain' : 'btn red', type: 'button' }, f.status === 'packet_sent' ? 'Rebuild & resend' : 'Build & send packet now');
      build.onclick = function () {
        if (f.status === 'packet_sent' && !confirm('Rebuild the packet from the current terms and intake? ' + f.firstName + ' gets the updated version; the old unsigned packet is deleted.')) return;
        busy(build, true, 'Building…');
        queuePacket(f.id, function (m) { build.textContent = m; }).then(function () { toast('Packet sent to ' + f.firstName + '.'); reload(f.id); }).catch(function (e) { busy(build, false); info.appendChild(errBox(e.message)); });
      };
      var docs = h('ul', { class: 'obdocs' }, (f.staff ? [f.role === 'tc' ? 'TC Confidentiality, IP & Client Data Disclosure' : 'Staff Confidentiality, IP & Client Data Disclosure', 'Policies & Procedures acknowledgment', 'IRS Form W-9'] : ['Independent Contractor Agreement (C.A.R. ICA)', 'Exhibit B (commission terms)', 'Policies & Procedures acknowledgment', 'IRS Form W-9']).map(function (x) { return h('li', null, x); }));
      if (f.status === 'invited' && f.staff) add(out, [docs, h('div', { class: 'toolbar' }, build)]);
      else if (f.status === 'invited') add(out, [docs]);
      else if (f.status === 'intake') add(out, [docs, h('div', { class: 'toolbar' }, build)]);
      else if (f.status === 'packet_sent') add(out, [h('p', null, (f.agentSignedAt ? f.firstName + ' signed ' + A.fmt(f.agentSignedAt) + '. Your countersignature is next (check your email).' : 'Out for signature since ' + A.fmt(f.packetSentAt) + '. ' + f.firstName + ' signs first, then you.')), docs,
        h('div', { class: 'toolbar' }, prev, h('a', { class: 'btn ghost', href: '#/envelope/' + f.packetEnvelopeId }, 'Open envelope'), canBuild ? build : null)]);
      else add(out, [h('p', null, f.signedAt ? 'Signed by both ' + A.fmt(f.signedAt) + '.' : '—'), f.packetEnvelopeId ? h('a', { class: 'btn ghost', href: '#/envelope/' + f.packetEnvelopeId }, 'Open envelope') : null]);
      out.appendChild(info);
      return section('3 · Agreement packet', null, out);
    }

    function dreCard(f) {
      if (['signed', 'active', 'offboarding', 'terminated'].indexOf(f.status) < 0) return section('5 · DRE affiliation & go live', null, h('p', { class: 'hint' }, 'Waiting for signatures'));
      if (f.status !== 'signed') return section('5 · DRE affiliation & go live', null, h('p', null, 'Confirmed ' + (f.dreConfirmedAt || '') + '. ' + (f.isTest ? 'Test agent: profile and roster publish were a dry run.' : 'Profile published on www.enesmarealty.com/agents and the Agent Hub roster.')));
      var date = inp(today(), { type: 'date' }), out = h('div'), go = h('button', { class: 'btn red', type: 'button' }, f.isTest ? 'Confirm (dry run)' : 'Confirm & publish');
      go.onclick = function () {
        busy(go, true, 'Confirming…');
        ob('obConfirmDre', { id: f.id, date: date.value }).then(function (r) {
          clear(out); var p = r.publish || {};
          add(out, [h('p', { class: 'ok' }, 'Active. ' + (p.dryRun ? 'DRY RUN – would publish “' + p.wouldPublish.name + '” (/agents/profile/?a=' + p.wouldPublish.slug + ') to ' + p.to.join(' and ') + '. Nothing was published.' : 'Published as /agents/profile/?a=' + p.slug + '.') )]);
          setTimeout(function () { reload(f.id); }, 2500);
        }).catch(function (e) { busy(go, false); toast(e.message); });
      };
      var due = f.dreDueAt ? new Date(f.dreDueAt) : null;
      add(out, [h('ol', { class: 'obtodo' }, h('li', null, 'In ', h('a', { href: 'https://secure.dre.ca.gov/elicensing/', target: '_blank', rel: 'noopener' }, 'DRE eLicensing'), ', add the affiliation for DRE# ' + (f.dre || '?') + ' under ENESMA (corp DRE# 02452262). Due within 5 days' + (due ? ' (by ' + due.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) + ')' : '') + '.')),
        h('div', { class: 'toolbar' }, fld('DRE confirmed on', date), go)]);
      return section('5 · DRE affiliation & go live', null, out);
    }

    function offboardCard(f) {
      if (['active', 'signed', 'offboarding', 'terminated'].indexOf(f.status) < 0) return null;
      var out = h('div');
      var ck = f.checklist || {}, MAN = [['dre', 'DRE eLicensing: broker discontinuation of affiliation filed (immediately, B&P §10161.8(d))'], ['mls', 'CRMLS / CVAR notified (MLS & lockbox access ended)'], ['exit', 'Exit interview done'], ['brand', 'Agent removed ENESMA branding (website, signs, email signature, voicemail)']];
      if (f.status === 'active' || f.status === 'signed') {
        var reason = h('textarea', { rows: 2, maxlength: 500, placeholder: 'Reason / notes (owner-only)' });
        var go = h('button', { class: 'btn red', type: 'button' }, f.isTest ? 'Run offboarding (dry run)' : 'Offboard agent');
        go.onclick = function () {
          if (!confirm(f.isTest ? 'Run the offboarding checklist as a dry run?' : 'Remove ALL of ' + f.name + '’s access now (Transaction Center, Agent Hub, E-Sign Gmail, Drive shares, rosters)? Their transaction coordinators keep access to open files.')) return;
          busy(go, true, 'Offboarding…');
          ob('obOffboard', { id: f.id, reason: reason.value }).then(function (r) { toast('Access removed. Finish the manual steps.'); drawOff(r); }).catch(function (e) { busy(go, false); toast(e.message); });
        };
        add(out, [          reason, h('div', { class: 'actions' }, go)]);
      } else drawOff({ file: f, log: (ck.auto || []) });
      function drawOff(r) {
        var ff = r.file, c = ff.checklist || {};
        clear(out);
        add(out, [h('h3', null, 'Automatic'), h('ul', { class: 'oblog' }, (r.log || c.auto || []).map(function (l) { return h('li', { class: l.error ? 'bad' : 'good' }, l.dryRun ? h('span', { class: 'obp obp-test' }, 'DRY RUN') : null, ' ' + l.text); }).concat(r.esign ? [h('li', { class: 'good' }, r.esign.dryRun ? h('span', { class: 'obp obp-test' }, 'DRY RUN') : null, ' ' + r.esign.text)] : [])),
          h('h3', null, 'Manual (check when done)'), h('div', null, MAN.map(function (m) {
            var cb = h('input', { type: 'checkbox', checked: !!c[m[0]], disabled: ff.status === 'terminated', onchange: function () { ob('obChecklist', { id: ff.id, key: m[0], done: cb.checked }).then(function (x) { if (x.file.status === 'terminated') { toast('Offboarding complete.'); reload(ff.id); } }).catch(function (e) { toast(e.message); cb.checked = !cb.checked; }); } });
            return h('label', { class: 'check' }, cb, h('span', null, m[1]));
          })), ff.status === 'terminated' ? h('p', { class: 'ok' }, 'Offboarded ' + A.fmt(ff.terminatedAt) + '.') : null]);
      }
      return section('6 · Offboarding', null, out, 'oboff');
    }

    function dangerCard(f) {
      var b = [];
      if (['invited', 'intake', 'packet_sent'].indexOf(f.status) >= 0) b.push(h('button', { class: 'btn plain', type: 'button', onclick: function (e) {
        if (!confirm('Cancel this onboarding? ' + (f.isTest ? '' : 'Their new login is disabled and any packet out for signature is voided.'))) return;
        busy(e.target, true); ob('obCancel', { id: f.id }).then(function () { reload(f.id); }).catch(function (er) { busy(e.target, false); toast(er.message); });
      } }, 'Cancel onboarding'));
      if (f.isTest || (f.status === 'canceled' && !f.agentSignedAt)) b.push(h('button', { class: 'btn red', type: 'button', onclick: function (e) {
        if (!confirm('Delete this ' + (f.isTest ? 'TEST ' : '') + 'onboarding, its packet and its files?')) return;
        busy(e.target, true); ob('obDeleteRecord', { id: f.id }).then(function () { toast('Deleted.'); A.go('#/onboarding'); }).catch(function (er) { busy(e.target, false); toast(er.message); });
      } }, f.isTest ? 'Delete test record' : 'Delete record'));
      return b.length ? h('div', { class: 'toolbar obdanger' }, b) : null;
    }

    /* ================= packet: assembled in the browser from the cached template so Submit can open the signer ================= */
    var stages = {}, packetHold = false, packetKitP = null, w9P = null, stageFlight = null, packetWatch = null, kitFailed = false;
    function winAnsi(s) { return String(s == null ? '' : s).replace(/[\u2018\u2019]/g, "'").replace(/[\u201c\u201d]/g, '"').replace(/[\u2013\u2014]/g, '-').replace(/[^\x20-\x7e\u00a0-\u00ff]/g, ''); }
    function fmtMoney(n) { n = Number(n) || 0; return '$' + n.toFixed(n % 1 ? 2 : 0).replace(/\B(?=(\d{3})+(?!\d))/g, ','); }
    function usDate(iso) { iso = String(iso || ''); return iso.length >= 10 ? iso.slice(5, 7) + '/' + iso.slice(8, 10) + '/' + iso.slice(0, 4) : ''; }
    function packetStamp(f, v) {
      v = v || {};
      var b = f.broker || {}, s = Number(f.splitPct) || 80, cap = Number(f.capBase) || 0;
      var city = [v.mailingCity, [v.mailingState, v.mailingZip].filter(Boolean).join(' ')].filter(Boolean).join(', ');
      var full = [f.firstName, v.middleName, f.lastName, v.suffix].map(function (x) { return String(x || '').trim(); }).filter(Boolean).join(' ');
      var so = v.socials || {};
      return {
        'agent.fullName': full, 'agent.firstName': f.firstName || '', 'agent.lastName': f.lastName || '', 'agent.email': f.email || '', 'agent.phone': v.phone || '',
        'agent.address': v.mailingAddress || '', 'agent.cityStateZip': city, 'agent.addressFull': [v.mailingAddress, city].filter(Boolean).join(', '),
        'agent.dre': f.dre || v.dre || '', 'agent.licenseType': v.licenseType || '', 'agent.isSalesperson': v.licenseType === 'Salesperson' ? 'X' : '', 'agent.isBroker': v.licenseType === 'Broker' ? 'X' : '',
        'agent.otherNames': v.otherNames || 'None', 'agent.mlsId': v.mlsId || '',
        'plan.split': s + '% Agent / ' + (Math.round((100 - s) * 100) / 100) + '% Brokerage', 'plan.cap': fmtMoney(cap),
        'agreement.date': usDate(f.effectiveDate), 'broker.notes': f.brokerNotes || '',
        'broker.name': b.name || '', 'broker.address': b.address || '', 'broker.cityStateZip': b.cityStateZip || '', 'broker.phone': b.phone || '',
        'broker.email': b.email || '', 'broker.dre': b.corpDre || '', 'broker.signer': b.signer || '', 'broker.signerDre': b.signerDre || '',
        'broker.association': v.board || b.association || '', 'team.name': f.teamName || '',
        'ins.baseline': (f.autoIns && f.autoIns.baseline) || '', 'ins.propertyDamage': (f.autoIns && f.autoIns.propertyDamage) || '',
        'exhibit.middle': v.middleName || '', 'exhibit.suffix': v.suffix || '', 'exhibit.birth': usDate(v.birthDate), 'exhibit.shirt': v.shirtSize || '',
        'exhibit.emFirst': v.emergencyFirst || '', 'exhibit.emLast': v.emergencyLast || '', 'exhibit.emPhone': v.emergencyPhone || '', 'exhibit.emEmail': v.emergencyEmail || '',
        'exhibit.ig': so.instagram || '', 'exhibit.tt': so.tiktok || '', 'exhibit.fb': so.facebook || '', 'exhibit.x': so.x || ''
      };
    }
    function stampValue(stamp, key) { key = String(key || '').replace(/^@/, '').trim(); return Object.prototype.hasOwnProperty.call(stamp, key) ? String(stamp[key] || '') : null; }
    function loadPacketKit(intakeToken) {
      if (kitFailed) { var e = new Error('Exhibit B layout is not ready.'); e.code = 'FALLBACK'; return Promise.reject(e); }
      if (packetKitP) return packetKitP;
      packetKitP = A.api('obIntakeAssets', { intakeToken: intakeToken }).then(function (kit) {
        function ready(positions) {
          kit.positions = positions || kit.positions || null;
          if (!kit.positions || !kit.positions.ZQAN || !kit.positions.ZQSP || !kit.ica || !kit.exhibitPdf) { kitFailed = true; packetKitP = null; var e = new Error('Exhibit B layout is not ready.'); e.code = 'FALLBACK'; throw e; }
          return kit;
        }
        if (kit.positions) return ready(kit.positions);
        if (!kit.markerPdf) return ready(null);
        return findMarkers(A.bytesFromB64(kit.markerPdf)).then(function (positions) {
          return A.api('obIntakeExhibitPositions', { intakeToken: intakeToken, positions: positions }).then(function (r) { return ready(r.positions || positions); }).catch(function () { return ready(positions); });
        });
      });
      packetKitP.catch(function () { packetKitP = null; });
      return packetKitP;
    }
    function w9Bytes() {
      if (w9P) return w9P;
      w9P = fetch('assets/onboarding/fw9.pdf').then(function (r) { if (!r.ok) throw new Error('Could not load the IRS W-9.'); return r.arrayBuffer(); }).then(function (b) { return new Uint8Array(b); });
      w9P.catch(function () { w9P = null; });
      return w9P;
    }
    async function findMarkers(bytes) {
      var doc = await pdfjsLib.getDocument({ data: bytes.slice(), isEvalSupported: false, disableFontFace: true, disableAutoFetch: true, disableStream: true }).promise, hits = {}, re = /ZQ(?:EFN|ELN|EPH|EEM|DRE|MLS|BRD|CAP|AN|TM|NT|FN|MN|LN|XS|PH|EM|BD|SH|AD|IG|TT|FB|XH|SP)/g;
      for (var p = 1; p <= doc.numPages; p++) {
        var page = await doc.getPage(p), vp = page.getViewport({ scale: 1 }), tc = await page.getTextContent();
        tc.items.forEach(function (it) {
          if (!it.str) return;
          var m, s = it.str; re.lastIndex = 0;
          while ((m = re.exec(s))) { if (!hits[m[0]]) hits[m[0]] = { page: p, x: it.transform[4] / vp.width, y: 1 - it.transform[5] / vp.height }; }
        });
      }
      return hits;
    }
    function drawAt(page, font, text, hit, cover) {
      text = winAnsi(text); if (!text || !hit) return;
      var W = page.getWidth(), H = page.getHeight(), x = hit.x * W, base = (1 - hit.y) * H, size = 9, maxW = Math.min(cover ? 340 : 240, W - x - 36);
      var first = text.split('\n')[0];
      while (size > 6 && font.widthOfTextAtSize(first, size) > maxW) size -= 0.5;
      if (cover) page.drawRectangle({ x: Math.max(0, x - 1), y: base - 3, width: maxW, height: size + 5, color: PDFLib.rgb(1, 1, 1) });
      var words = text.split(/\s+/), line = '', y = base;
      words.forEach(function (w) {
        var t = line ? line + ' ' + w : w;
        if (font.widthOfTextAtSize(t, size) > maxW && line) { page.drawText(line, { x: x, y: y, size: size, font: font, color: PDFLib.rgb(0, 0, 0.03) }); y -= size + 3; line = w; }
        else line = t;
      });
      if (line) page.drawText(line, { x: x, y: y, size: size, font: font, color: PDFLib.rgb(0, 0, 0.03) });
    }
    async function buildExhibit(kit, stamp) {
      var pos = kit.positions || {};
      if (!pos.ZQAN || !pos.ZQSP) { var e = new Error('Exhibit B layout is not ready.'); e.code = 'FALLBACK'; throw e; }
      var doc = await PDFLib.PDFDocument.load(A.bytesFromB64(kit.exhibitPdf), { ignoreEncryption: true });
      var font = await doc.embedFont(PDFLib.StandardFonts.Helvetica), pages = doc.getPages();
      function put(token, text, cover) { var h = pos[token], page = h && pages[h.page - 1]; if (page && text) drawAt(page, font, text, h, cover); }
      put('ZQAN', 'Agent Name: ' + stamp['agent.fullName'], true);
      put('ZQTM', stamp['team.name'], true);
      put('ZQNT', stamp['broker.notes'], false);
      put('ZQFN', stamp['agent.firstName'], false); put('ZQMN', stamp['exhibit.middle'], false); put('ZQLN', stamp['agent.lastName'], false); put('ZQXS', stamp['exhibit.suffix'], false);
      put('ZQPH', stamp['agent.phone'], false); put('ZQEM', stamp['agent.email'], false); put('ZQBD', stamp['exhibit.birth'], false); put('ZQSH', stamp['exhibit.shirt'], false); put('ZQAD', stamp['agent.addressFull'], true);
      put('ZQIG', stamp['exhibit.ig'], false); put('ZQTT', stamp['exhibit.tt'], false); put('ZQFB', stamp['exhibit.fb'], false); put('ZQXH', stamp['exhibit.x'], false);
      put('ZQDRE', stamp['agent.dre'], true); put('ZQMLS', stamp['agent.mlsId'], false); put('ZQBRD', stamp['broker.association'], false);
      put('ZQEFN', stamp['exhibit.emFirst'], false); put('ZQELN', stamp['exhibit.emLast'], false); put('ZQEPH', stamp['exhibit.emPhone'], false); put('ZQEEM', stamp['exhibit.emEmail'], false);
      put('ZQSP', stamp['plan.split'], true); put('ZQCAP', stamp['plan.cap'], true);
      return await doc.save();
    }
    function drawFit(page, font, text, box, maxSize) {
      text = winAnsi(text); var size = Math.min(maxSize || 10, box.h * 0.8);
      while (size > 5 && font.widthOfTextAtSize(text, size) > box.w - 2) size -= 0.5;
      page.drawText(text, { x: box.x + 1, y: box.y + (box.h - size) / 2 + size * 0.2, size: size, font: font, color: PDFLib.rgb(0, 0, 0.03) });
    }
    function fracBox(page, f) { var W = page.getWidth(), H = page.getHeight(); return { x: f.x * W, y: H - (f.y + f.h) * H, w: f.w * W, h: f.h * H }; }
    async function buildIca(kit, stamp) {
      var doc = await PDFLib.PDFDocument.load(A.bytesFromB64(kit.ica.pdf), { ignoreEncryption: true }), helv = await doc.embedFont(PDFLib.StandardFonts.Helvetica);
      try {
        var form = doc.getForm();
        form.getFields().forEach(function (fl) { var v = stampValue(stamp, fl.getName()); if (v !== null && fl.setText) { try { fl.setText(winAnsi(v)); } catch (e) { } } });
        form.updateFieldAppearances(helv); form.flatten();
      } catch (e1) { }
      var roleMap = {}, pages = doc.getPages(), fields = [];
      (kit.ica.roles || []).forEach(function (r) { roleMap[r.key] = /broker/i.test(r.label || '') && !/associate/i.test(r.label || '') ? 'B' : 'A'; });
      (kit.ica.fields || []).forEach(function (fl) {
        var v = /^@/.test(fl.label || '') ? stampValue(stamp, fl.label) : null;
        if (v !== null && pages[fl.page - 1]) { drawFit(pages[fl.page - 1], helv, v, fracBox(pages[fl.page - 1], fl), 10); return; }
        fields.push({ recipient: roleMap[fl.recipient] || 'A', type: fl.type, page: fl.page, x: fl.x, y: fl.y, w: fl.w, h: fl.h, required: fl.required, label: fl.label || '' });
      });
      return { name: 'Independent Contractor Agreement (C.A.R. ICA)', bytes: await doc.save(), fields: fields };
    }
    async function buildAck(stamp) {
      var doc = await PDFLib.PDFDocument.create(), pg = doc.addPage([612, 792]), sf = await doc.embedFont(PDFLib.StandardFonts.Helvetica), bf = await doc.embedFont(PDFLib.StandardFonts.HelveticaBold);
      var y = 724, gold = PDFLib.rgb(0.835, 0.745, 0.53), st = stamp;
      pg.drawRectangle({ x: 0, y: 770, width: 612, height: 22, color: PDFLib.rgb(0, 0, 0.03) }); pg.drawRectangle({ x: 0, y: 767, width: 612, height: 3, color: gold });
      pg.drawText('ENESMA REALTY', { x: 54, y: 776, size: 10, font: bf, color: PDFLib.rgb(0.98, 0.98, 0.98) });
      pg.drawText(winAnsi('Policies & Procedures Manual – Acknowledgment of Receipt'), { x: 54, y: y, size: 15, font: bf }); y -= 30;
      function para(s, size) {
        var words = winAnsi(s).split(' '), line = ''; size = size || 10.5;
        words.forEach(function (w) { var t = line ? line + ' ' + w : w; if (sf.widthOfTextAtSize(t, size) > 504) { pg.drawText(line, { x: 54, y: y, size: size, font: sf }); y -= size + 5; line = w; } else line = t; });
        if (line) { pg.drawText(line, { x: 54, y: y, size: size, font: sf }); y -= size + 5; } y -= 6;
      }
      para('I, ' + st['agent.fullName'] + ' (DRE# ' + st['agent.dre'] + '), acknowledge that I received access to the ENESMA Realty Policies & Procedures Manual (2026 edition) and its updates in the Agent Hub, that I have read it or will read it before conducting any licensed activity, and that I agree to follow it as a condition of my Independent Contractor Agreement with ' + st['broker.name'] + '.');
      para('In particular I understand that:');
      ['I submit every transaction document to the Transaction Center within 48 hours (Manual §4).', 'I do not perform property management or business opportunity brokerage through ENESMA Realty (§4.5).',
        'If I drive clients or display branded material on a vehicle, I carry at least ' + st['ins.baseline'] + ' / ' + st['ins.propertyDamage'] + ' auto liability with ENESMA Realty as additional insured, give proof before doing so and at every renewal; all other business driving meets the California minimum (§9.6).',
        'I complete broker orientation within 30 days of my effective date; ENESMA Realty provides E&O coverage (§2).', 'Either party may end the affiliation at any time in writing; my access ends and the DRE is notified (§6.8).',
        'The Manual may be updated; updates are announced in the Agent Hub and bind me from their effective date.'].forEach(function (s) { para('-  ' + s, 10); });
      y = Math.min(y, 300);
      pg.drawLine({ start: { x: 54, y: y - 40 }, end: { x: 330, y: y - 40 }, thickness: 0.7 }); pg.drawLine({ start: { x: 380, y: y - 40 }, end: { x: 558, y: y - 40 }, thickness: 0.7 });
      pg.drawText('Associate-Licensee signature', { x: 54, y: y - 52, size: 9, font: sf }); pg.drawText('Date', { x: 380, y: y - 52, size: 9, font: sf });
      pg.drawText(winAnsi(st['agent.fullName']), { x: 54, y: y - 66, size: 10, font: bf });
      return { name: 'Policies & Procedures acknowledgment', bytes: await doc.save(), fields: [
        { recipient: 'A', type: 'signature', page: 1, x: 54 / 612, y: (792 - (y - 40) - 30) / 792, w: 270 / 612, h: 30 / 792 },
        { recipient: 'A', type: 'date', page: 1, x: 380 / 612, y: (792 - (y - 40) - 18) / 792, w: 170 / 612, h: 18 / 792 }] };
    }
    async function buildW9(stamp) {
      var raw = await w9Bytes(), full = await PDFLib.PDFDocument.load(raw, { ignoreEncryption: true }), doc = await PDFLib.PDFDocument.create(), helv = await full.embedFont(PDFLib.StandardFonts.Helvetica);
      var form = full.getForm(), st = stamp;
      function set(name, v) { try { form.getTextField(name).setText(winAnsi(v || '')); } catch (e) { } }
      set('topmostSubform[0].Page1[0].f1_01[0]', st['agent.fullName']);
      set('topmostSubform[0].Page1[0].Address_ReadOrder[0].f1_07[0]', st['agent.address']);
      set('topmostSubform[0].Page1[0].Address_ReadOrder[0].f1_08[0]', st['agent.cityStateZip']);
      try { form.updateFieldAppearances(helv); } catch (e) { }
      form.flatten();
      var copied = await doc.copyPages(full, [0]); doc.addPage(copied[0]);
      function R(x1, y1, x2, y2) { return { x: x1 / 612, y: (792 - y2) / 792, w: (x2 - x1) / 612, h: (y2 - y1) / 792 }; }
      function F(o, r) { Object.keys(r).forEach(function (k) { o[k] = r[k]; }); return o; }
      return { name: 'IRS Form W-9 (Rev. March 2024)', bytes: await doc.save(), fields: [
        F({ recipient: 'A', type: 'text', page: 1, required: false, label: 'Business name (optional)' }, R(59, 636, 576, 650)),
        F({ recipient: 'A', type: 'checkbox', page: 1, required: false, label: 'Individual/sole proprietor' }, R(72, 603, 82, 613)),
        F({ recipient: 'A', type: 'checkbox', page: 1, required: false, label: 'LLC' }, R(72, 589, 82, 599)),
        F({ recipient: 'A', type: 'text', page: 1, required: false, label: 'LLC tax class (C, S or P)' }, R(418, 589, 446, 600)),
        F({ recipient: 'A', type: 'checkbox', page: 1, required: false, label: 'S corporation' }, R(251, 603, 261, 613)),
        F({ recipient: 'A', type: 'checkbox', page: 1, required: false, label: 'C corporation' }, R(179, 603, 189, 613)),
        F({ recipient: 'A', type: 'text', page: 1, required: false, label: 'SSN (or leave blank and give EIN)' }, R(418, 398, 576, 418)),
        F({ recipient: 'A', type: 'text', page: 1, required: false, label: 'EIN' }, R(418, 350, 576, 370)),
        F({ recipient: 'A', type: 'signature', page: 1 }, R(112, 192, 370, 214)),
        F({ recipient: 'A', type: 'date', page: 1 }, R(410, 194, 560, 208))] };
    }
    function exhibitFields(hits, pages) {
      var fields = [], list = hits || [];
      function sigAbove(hit, who) {
        var lineY = hit.y - 34 / hit.H;
        fields.push({ recipient: who, type: 'signature', page: hit.page, x: 0.14, y: Math.max(0, lineY - 6 / hit.H), w: 0.38, h: 30 / hit.H });
        fields.push({ recipient: who, type: 'date', page: hit.page, x: 0.6, y: Math.max(0, lineY + 6 / hit.H), w: 0.25, h: 18 / hit.H });
      }
      var ag = list.filter(function (x) { return x.needle === 'Agent Name'; }).pop(), br = list.filter(function (x) { return x.needle === 'Enrique Esparza'; }).pop();
      if (ag) sigAbove(ag, 'A'); else fields.push({ recipient: 'A', type: 'signature', page: pages, x: 0.14, y: 0.8, w: 0.38, h: 0.04 });
      if (br) sigAbove(br, 'B'); else fields.push({ recipient: 'B', type: 'signature', page: pages, x: 0.14, y: 0.88, w: 0.38, h: 0.04 });
      list.filter(function (x) { return x.needle === 'Initials'; }).forEach(function (x) { fields.push({ recipient: 'A', type: 'initials', page: x.page, x: Math.min(0.9, x.x + 48 / x.W), y: Math.max(0, x.y - 16 / x.H), w: 0.09, h: 20 / x.H, required: true }); });
      return fields;
    }
    async function assemblePacket(kit, stamp) {
      if (!kit || !kit.ica || !kit.exhibitPdf) { var e = new Error('Packet templates are not ready.'); e.code = 'FALLBACK'; throw e; }
      var exhibitBytes = await buildExhibit(kit, stamp);
      var found = await findText(exhibitBytes, ['Agent Name', 'Enrique Esparza', 'Initials']);
      var parts = [await buildIca(kit, stamp), { bytes: exhibitBytes, fields: exhibitFields(found.hits, found.pages) }, await buildAck(stamp), await buildW9(stamp)];
      var doc = await PDFLib.PDFDocument.create(), fields = [], offset = 0;
      for (var i = 0; i < parts.length; i++) {
        var src = await PDFLib.PDFDocument.load(parts[i].bytes, { ignoreEncryption: true }), idx = src.getPageIndices(), cp = await doc.copyPages(src, idx);
        cp.forEach(function (p) { doc.addPage(p); });
        parts[i].fields.forEach(function (x) { var c = {}; Object.keys(x).forEach(function (k) { c[k] = x[k]; }); c.page = x.page + offset; fields.push(c); });
        offset += idx.length;
      }
      doc.setTitle('ENESMA Realty Onboarding Packet – ' + (stamp['agent.fullName'] || ''));
      return { bytes: await doc.save(), pages: offset, fields: fields };
    }
    function slimFields(fields) {
      return (fields || []).slice(0, 80).map(function (f) {
        var o = { recipient: f.recipient, type: f.type, page: f.page, x: Math.round(Number(f.x) * 10000) / 10000, y: Math.round(Number(f.y) * 10000) / 10000, w: Math.round(Number(f.w) * 10000) / 10000, h: Math.round(Number(f.h) * 10000) / 10000 };
        if (typeof f.required === 'boolean') o.required = f.required;
        if (f.label) o.label = f.label;
        return o;
      });
    }
    async function stageStamp(f, intakeToken, stamp, hash) {
      var kit = await loadPacketKit(intakeToken);
      var built = await assemblePacket(kit, stamp);
      var fields = slimFields(built.fields);
      var up = await A.api('obIntakeStage', { intakeToken: intakeToken, pdf: A.b64FromBytes(built.bytes), fields: fields, pages: built.pages, hash: hash });
      stages[hash] = { stageId: up.stageId, fields: fields, pages: built.pages };
      return stages[hash];
    }
    function scheduleStage(f, intakeToken, vals) {
      if (packetHold || kitFailed) return;
      clearTimeout(scheduleStage.t);
      scheduleStage.t = setTimeout(function () {
        if (packetHold) return;
        var stamp = packetStamp(f, vals()), hash = JSON.stringify(stamp);
        if (stages[hash] && stages[hash].stageId) return;
        stageFlight = stageStamp(f, intakeToken, stamp, hash).catch(function () { }).then(function () { stageFlight = null; });
      }, 700);
    }
    async function openIntake(f, intakeToken, v) {
      var stamp = packetStamp(f, v), hash = JSON.stringify(stamp), staged = stages[hash] || null;
      if (!(staged && staged.stageId) && stageFlight) { try { await stageFlight; } catch (e) { } staged = stages[hash] || null; }
      if (!(staged && staged.stageId)) staged = await stageStamp(f, intakeToken, stamp, hash);
      var r = await A.api('obIntakeOpen', { intakeToken: intakeToken, stageId: staged.stageId, fields: staged.fields, pages: staged.pages });
      return r.signUrl || '';
    }

    /* ================= packet (built on the E-Sign server for admin rebuilds; the browser finds the Exhibit B labels) ================= */
    async function findText(bytes, needles) {
      var doc = await pdfjsLib.getDocument({ data: bytes.slice(), isEvalSupported: false, disableFontFace: true, disableAutoFetch: true, disableStream: true }).promise, hits = [];
      for (var p = 1; p <= doc.numPages; p++) {
        var page = await doc.getPage(p), vp = page.getViewport({ scale: 1 }), tc = await page.getTextContent();
        tc.items.forEach(function (it) { needles.forEach(function (n) { if (it.str && it.str.indexOf(n) >= 0) hits.push({ needle: n, page: p, x: it.transform[4] / vp.width, y: 1 - it.transform[5] / vp.height, W: vp.width, H: vp.height }); }); });
      }
      return { hits: hits, pages: doc.numPages };
    }
    function sleep(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
    async function retryNet(fn, n) { for (var i = 0; ; i++) { try { return await fn(); } catch (e) { if (e.code !== 'NET' || i >= (n || 3)) throw e; await sleep(2000 * (i + 1)); } } }
    /** prepare → label positions → queue → poll. Resolves with the status (envelopeId, signUrl for the agent). */
    async function queuePacket(id, onMsg, intakeToken) {
      onMsg = onMsg || function () { };
      onMsg('Preparing…');
      var prep = await retryNet(function () { return intakeToken ? A.api('obIntakePrepare', { intakeToken: intakeToken, embedded: true }) : A.api('obPacketPrepare', { id: id }); }, 3);
      var t = await findText(A.bytesFromB64(prep.pdf), prep.needles || ['Agent Name', 'Enrique Esparza', 'Initials']);
      onMsg('Building…');
      await retryNet(function () { return intakeToken ? A.api('obIntakeQueue', { intakeToken: intakeToken, hits: t.hits, embedded: true }) : A.api('obPacketQueue', { id: id, hits: t.hits }); }, 3);
      for (var i = 0; i < 120; i++) {
        await sleep(i < 30 ? 1000 : 2000);
        var st = await retryNet(function () { return intakeToken ? A.api('obIntakeStatus', { intakeToken: intakeToken }) : A.api('obPacketStatus', { id: id }); }, 5);
        if (st.state === 'ready') return st;
        if (st.state === 'error') throw new Error(st.error || 'The packet could not be built.');
      }
      throw new Error('Still building. Tap Submit intake again in a moment.');
    }
    /** Page thumbnails with every tab drawn on top (agent = red, broker = gold). */
    async function packetPreview(id, box) {
      var d = await A.api('obPacketPreview', { id: id });
      if (d.none) { box.appendChild(h('p', { class: 'hint' }, 'None yet')); return; }
      var doc = await pdfjsLib.getDocument({ data: A.bytesFromB64(d.pdf), isEvalSupported: false }).promise, grid = h('div', { class: 'obthumbs' });
      box.appendChild(h('p', { class: 'hint' }, doc.numPages + ' pages · ' + d.fields.filter(function (x) { return x.who === 'A'; }).length + ' agent tabs (red) · ' + d.fields.filter(function (x) { return x.who === 'B'; }).length + ' broker tabs (gold)'));
      box.appendChild(grid);
      for (var p = 1; p <= doc.numPages; p++) {
        var page = await doc.getPage(p), vp = page.getViewport({ scale: 0.45 }), c = document.createElement('canvas');
        c.width = vp.width; c.height = vp.height;
        await page.render({ canvasContext: c.getContext('2d'), viewport: vp }).promise;
        var wrap = h('div', { class: 'obthumb' }, c, h('span', { class: 'obthumb-n' }, String(p)));
        d.fields.filter(function (x) { return x.page === p; }).forEach(function (x) {
          wrap.appendChild(h('span', { class: 'obtab obtab-' + x.who, title: x.type + (x.label ? ' · ' + x.label : ''), style: { left: x.x * 100 + '%', top: x.y * 100 + '%', width: x.w * 100 + '%', height: x.h * 100 + '%' } }, x.type === 'signature' ? 'Sign' : x.type === 'initials' ? 'Init' : x.type === 'date' ? 'Date' : ''));
        });
        grid.appendChild(wrap);
      }
    }

    /* ================= intake (agent; admin for any file) ================= */
    A.ROUTES.intake = function (r) {
      A.loading('Loading your onboarding…');
      var tok = (A.isIntakeTok && A.isIntakeTok(r.arg)) ? r.arg : '';
      var p = tok ? A.api('obIntakeGet', { intakeToken: tok }) : (r.arg && A.isAdmin() ? ob('obGet', { id: r.arg }) : ob('obMine'));
      p.then(function (d) {
        if (!d.file) { clear($app); return $app.appendChild(h('div', { class: 'auth' }, h('div', { class: 'card' }, h('h1', null, 'No onboarding found')))); }
        intakeForm(d.file, tok);
      }).catch(function (e) { A.fatal(e, function () { A.ROUTES.intake(r); }); });
    };
    function intakeForm(f, intakeToken) {
      clear($app);
      var locked = !A.isAdmin() && ['invited', 'intake'].indexOf(f.status) < 0, I = {}, so = f.socials || {};
      function t(k, label, attrs) { I[k] = inp(f[k], Object.assign({ disabled: locked, maxlength: 150 }, attrs || {})); return fld(label, I[k]); }
      I.suffix = suffixSelect(f.suffix, locked);
      I.licenseType = h('select', { disabled: locked }, ['', 'Salesperson', 'Broker'].map(function (v) { return h('option', { value: v, selected: f.licenseType === v }, v || 'Choose…'); }));
      I.shirtSize = h('select', { disabled: locked }, ['', 'XS', 'S', 'M', 'L', 'XL', '2XL', '3XL'].map(function (v) { return h('option', { value: v, selected: f.shirtSize === v }, v || 'Choose…'); }));
      var S2 = {}; ['instagram', 'tiktok', 'facebook', 'x', 'linkedin', 'youtube', 'zillow', 'website'].forEach(function (k) { S2[k] = inp(so[k] || '', { disabled: locked, maxlength: 300, placeholder: k === 'website' ? 'https://' : '@handle or link' }); });
      var drive = { v: !!f.drivesClients };
      var yes = h('input', { type: 'radio', name: 'drv', checked: drive.v, disabled: locked }), no = h('input', { type: 'radio', name: 'drv', checked: !drive.v && !!f.intakeSubmittedAt, disabled: locked });
      var insBox = h('div', { class: 'obins' + (drive.v ? '' : ' hidden') });
      yes.onchange = no.onchange = function () { drive.v = yes.checked; insBox.classList.toggle('hidden', !drive.v); };
      var proofState = h('span', { class: 'hint' }, f.insProof ? 'Proof on file ✓' : 'No proof uploaded yet');
      var up = h('input', { type: 'file', accept: 'application/pdf,image/jpeg,image/png', disabled: locked, onchange: function () {
        var file = up.files[0]; if (!file) return; if (file.size > 10 * 1024 * 1024) return toast('Choose a file under 10 MB.');
        proofState.textContent = 'Uploading…';
        A.readFile(file).then(function (u8) { return intakeToken ? A.api('obIntakeUpload', { intakeToken: intakeToken, mime: file.type, base64: A.b64FromBytes(u8) }) : ob('obUploadInsurance', { id: f.id, mime: file.type, base64: A.b64FromBytes(u8) }); }).then(function () { proofState.textContent = 'Proof on file ✓ (' + file.name + ')'; f.insProof = true; })
          .catch(function (e) { proofState.textContent = ''; toast(e.message); });
      } });
      var ai = f.autoIns || {};
      add(insBox, [h('p', { class: 'hint' }, 'Required (P&P §9.6, ICA ¶10): at least ' + (ai.baseline || '$100,000 / $300,000') + ' bodily injury and ' + (ai.propertyDamage || '$50,000') + ' property damage, with ' + (ai.additionalInsured || 'ENESMA Realty') + ' named as additional insured. If your carrier can’t add an additional insured, you need a business-use endorsement or a separate policy. Upload the declarations page / endorsement; you’ll be reminded before it renews.'),
        h('div', { class: 'row2' }, t('insCarrier', 'Insurance carrier'), t('insPolicy', 'Policy #')), h('div', { class: 'row2' }, t('insExpires', 'Policy renewal date', { type: 'date' }), fld('Proof of insurance (PDF/JPG/PNG)', up)), proofState]);
      var err = h('div');
      function vals() {
        var v = {}; Object.keys(I).forEach(function (k) { v[k] = I[k].value; }); v.drivesClients = drive.v;
        v.socials = {}; Object.keys(S2).forEach(function (k) { if (S2[k].value.trim()) v.socials[k] = S2[k].value.trim(); }); return v;
      }
      function save(submit, b) {
        clear(err); if (submit && !yes.checked && !no.checked) { err.appendChild(errBox('Answer the vehicle question.')); return; }
        busy(b, true, submit ? 'Submitting…' : 'Saving…');
        var saveP = intakeToken ? A.api('obIntakeSave', { intakeToken: intakeToken, values: vals(), submit: !!submit }) : ob('obSaveIntake', { id: f.id, values: vals(), submit: !!submit });
        saveP.then(function () { busy(b, false); if (submit) done(); else toast('Saved.'); }).catch(function (e) { busy(b, false); err.appendChild(errBox(e.message)); });
      }
      function showQueued(msg) {
        queuePacket(f.id, function (m) { msg.textContent = m; }, intakeToken).then(function (st) {
          var url = String(st.signUrl || ''), hash = url.indexOf('#') >= 0 ? url.slice(url.indexOf('#')) : '';
          if (hash) { A.go(hash); return; }
          msg.textContent = '';
          $app.appendChild(errBox('The packet is not ready to sign yet. Tap Submit intake again.'));
        }).catch(function (e) { msg.textContent = ''; $app.appendChild(errBox(e.message + ' Open your invite link again and tap Submit intake to finish.')); });
      }
      function done() {
        clear($app);
        var msg = h('p', { class: 'sub', 'data-k': 'packet-msg' }, 'Opening your documents…');
        $app.appendChild(h('div', { class: 'done-hero obdone' }, h('div', { class: 'obspin' }), msg));
        if (!(intakeToken && !f.staff)) return showQueued(msg);
        packetHold = true;
        if (packetWatch) { $app.removeEventListener('input', packetWatch); $app.removeEventListener('change', packetWatch); packetWatch = null; }
        openIntake(f, intakeToken, vals()).then(function (url) {
          var hash = String(url || ''), cut = hash.indexOf('#');
          if (cut >= 0) { A.go(hash.slice(cut)); return; }
          msg.textContent = '';
          $app.appendChild(errBox('The packet is not ready to sign yet. Tap Submit intake again.'));
        }).catch(function (e) {
          var fallback = e && (e.code === 'FALLBACK' || /unknown action/i.test(e.message || ''));
          if (fallback) { msg.textContent = 'Preparing…'; return showQueued(msg); }
          msg.textContent = '';
          $app.appendChild(errBox((e && e.message ? e.message : 'Something went wrong.') + ' Open your invite link again and tap Submit intake to finish.'));
        });
      }
      var sv = h('button', { class: 'btn plain', type: 'button', disabled: locked, onclick: function () { save(false, sv); } }, 'Save draft');
      var sb = h('button', { class: 'btn red', type: 'button', disabled: locked, 'data-k': 'intake-submit', onclick: function () { save(true, sb); } }, 'Submit intake');
      add($app, [f.isTest ? h('div', { class: 'obtestbar' }, h('b', null, 'TEST onboarding'), ' · filled by the admin; nothing is published.') : null,
        h('div', { class: 'head' }, h('div', null, h('span', { class: 'rule' }), h('h1', null, 'Complete your onboarding'))),
        locked ? errBox('Your packet is out for signature, so your intake is locked. Contact the broker for changes.') : null,
        section('About you', null, h('div', null,
          h('div', { class: 'obnames' }, fld('Legal first name', inp(f.firstName, { disabled: true })), t('middleName', 'Middle name', { maxlength: 50 }), fld('Legal last name', inp(f.lastName, { disabled: true })), fld('Suffix', I.suffix)),
          h('div', { class: 'row2' }, t('phone', 'Mobile phone', { type: 'tel' }), t('birthDate', 'Birth date', { type: 'date' })),
          h('div', { class: 'row2' }, fld('Shirt size', I.shirtSize), h('div')), t('mailingAddress', 'Mailing address'), h('div', { class: 'row3' }, t('mailingCity', 'City'), t('mailingState', 'State', { maxlength: 2 }), t('mailingZip', 'ZIP', { maxlength: 10 })))),
        section('License & MLS', null, h('div', null, h('div', { class: 'row2' }, f.dre ? fld('DRE license #', inp(f.dre, { disabled: true, 'data-k': 'dre-ro' }), 'Entered by your broker. Wrong number? Tell the broker.') : t('dre', 'DRE license #', { inputmode: 'numeric', maxlength: 10 }), fld('License type', I.licenseType)),
          h('div', { class: 'row2' }, t('licenseExp', 'License expiration', { type: 'date' }), t('mlsId', 'MLS ID')),
          h('div', { class: 'row2' }, t('board', 'Board / Association of REALTORS®', { placeholder: 'CVAR' }), t('otherNames', 'Other names used (ICA ¶2)', { placeholder: 'None' })))),
        !f.referredById ? section('Who referred you? (optional)', null, h('div', { class: 'obrefq' }, t('agentReferral', 'Referred by', { maxlength: 120, placeholder: 'Name (optional)' }))) : null,
        section('Emergency contact', null, h('div', null, h('div', { class: 'row2' }, t('emergencyFirst', 'First name'), t('emergencyLast', 'Last name')), h('div', { class: 'row3' }, t('emergencyRelation', 'Relationship'), t('emergencyPhone', 'Phone', { type: 'tel' }), t('emergencyEmail', 'Email', { type: 'email' })))),
        section('Vehicle & auto insurance', null, h('div', null, h('p', null, h('b', null, 'Will you drive clients or display branded material on your vehicle?')),
          h('div', { class: 'toolbar' }, h('label', { class: 'check' }, yes, ' Yes'), h('label', { class: 'check' }, no, ' No')), insBox)),
        section('Social & website (optional)', 'Shown on your public profile once you’re active. You can change these later in the Agent Hub.', h('div', { class: 'row2 wrap' }, Object.keys(S2).map(function (k) { return fld({ x: 'X', tiktok: 'TikTok', youtube: 'YouTube', linkedin: 'LinkedIn' }[k] || (k[0].toUpperCase() + k.slice(1)), S2[k]); }))),
        err, h('div', { class: 'actions' }, sb, sv)]);
      if (!locked && intakeToken && !f.staff) {
        packetHold = false;
        if (kitFailed) { kitFailed = false; packetKitP = null; }
        loadPacketKit(intakeToken).catch(function () { });
        w9Bytes().catch(function () { });
        if (packetWatch) { $app.removeEventListener('input', packetWatch); $app.removeEventListener('change', packetWatch); }
        packetWatch = function () { if ($app.querySelector('[data-k="intake-submit"]')) scheduleStage(f, intakeToken, vals); };
        $app.addEventListener('input', packetWatch);
        $app.addEventListener('change', packetWatch);
        scheduleStage(f, intakeToken, vals);
      }
    }

    /* ================= welcome screen (signing page) ================= */
    A.welcome = function (X, dl, dc, justSigned) {
      clear($app); $app.className = 'obwelcome-wrap';
      var first = String(X.signer.name || '').split(' ')[0];
      $app.appendChild(h('div', { class: 'obwelcome' },
        h('div', { class: 'obw-card' }, h('div', { class: 'obw-bar' }),
          h('img', { class: 'obw-logo', src: '/hub/assets/logo-white.png', alt: 'ENESMA Realty' }),
          h('p', { class: 'obw-kicker' }, justSigned ? 'Signed · ' + new Date().toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' }) : 'Your onboarding packet is signed'),
          h('h1', null, 'Congratulations', h('br'), h('span', null, '& Welcome to ENESMA Realty')),
          h('p', { class: 'obw-lead' }, (first ? first + ', y' : 'Y') + 'ou’re officially part of the family. We’re proud to have you.'),
          h('div', { class: 'obw-acts' }, X.completed ? [dl, dc] : h('p', { class: 'obw-small' }, 'Your signature is saved. The broker countersigns next; the fully signed copy and Certificate of Completion are emailed to you.')),
          connectStep())));
    };
    /** Optional, after signing. Links only: nothing here touches the packet (the signature is already saved). */
    function connectStep() {
      var box = h('div', { class: 'obw-connect', 'data-k': 'connect' });
      var skip = h('button', { class: 'btn ghost', type: 'button', onclick: function () {
        clear(box); box.classList.add('skipped');
        box.appendChild(h('p', { class: 'obw-small' }, 'No problem. Connect any time in the Agent Hub → your profile → Connections.'));
      } }, 'Skip for now');
      add(box, [h('p', { class: 'obw-kicker' }, 'Optional · next step'), h('h2', null, 'Connect your accounts'),
        h('p', { class: 'obw-small' }, 'Link your tools in the Agent Hub so messages, showings and your assistant work from day one. Takes a few minutes; you can skip it.'),
        h('ul', { class: 'obw-conn-list' }, [['Email', 'send from your own mailbox'], ['Calendar', 'showings & appointments'], ['Twilio', 'business texting & calls'], ['Grok Bot', 'your AI assistant'], ['More', 'in the Agent Hub']].map(function (x) { return h('li', null, h('b', null, x[0]), h('span', null, x[1])); })),
        h('div', { class: 'obw-acts' }, h('a', { class: 'btn red', href: HUB_CONNECT_URL, target: '_blank', rel: 'noopener', 'data-k': 'connect-now' }, 'Connect now'), skip),
        h('p', { class: 'obw-small obw-fine' }, 'Opens the Agent Hub. If Connections isn’t there yet, sign in and choose your profile → Connections.')]);
      return box;
    }
  };
})();

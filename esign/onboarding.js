/* ENESMA E-Sign · Agent onboarding & offboarding (individual agents). Loaded before app.js; app.js calls window.ES_ONB(ESAPP).
 * Admin:  #/onboarding (list + start with DRE#, split, cap, team, effective date, referral, notes), #/onboarding/<id>
 *         (terms editable until the agent signs, packet status + preview, DRE confirm, offboarding)
 * Agent:  #/intake (own file) → the server builds the official packet while the form is open, and Submit opens the
 *         signing view on this screen immediately. Admin can open #/intake/<id> for any file.
 * Signing page: after the packet is fully executed, the Associate-Licensee sees the "Congratulations & Welcome" screen, then an optional
 *         "Connect your accounts" step (Agent Hub → Connections). It is links only: the signature is already saved.
 * Data lives in the Transaction Center (owner-only); E-Sign only proxies through action "ob". */
(function () {
  'use strict';
  window.ES_ONB = function (A) {
    var h = A.h, add = A.add, clear = A.clear, S = A.S, toast = A.toast, busy = A.busy, errBox = A.errBox, $app = A.$app;
    function ob(op, data) { return A.api('ob', { op: op, data: data || {} }); }
    /** Open the agent's signing link. A signed-out agent must not be sent to #/onboarding (that is the broker login). */
    function goToSignUrl(url) {
      var s = String(url || ''), hash = s, n = s.indexOf('#');
      if (n >= 0) hash = s.slice(n);
      if (/^#\/sign\/[A-Za-z0-9_-]{16,}$/.test(hash)) { A.go(hash); return true; }
      return false;
    }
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
    function adminNow() { return !!(A.isAdmin && A.isAdmin()); }
    function planText(f) {
      if (!adminNow() || !f || f.staff) return '';
      return (f.planMode === 'manual' ? 'Manual ' : 'Standard ') + f.splitPct + '/' + (100 - Number(f.splitPct)) + ' · cap ' + money(f.capEffective || f.capBase);
    }
    function fld(label, input, hint) { return h('div', { class: 'f' }, h('label', null, label), input, hint ? h('p', { class: 'hint ob-fld-hint' }, hint) : null); }
    function inp(v, attrs) { return h('input', Object.assign({ type: 'text', value: v == null ? '' : v }, attrs || {})); }
    var SUFFIXES = ['', 'Jr', 'Sr', 'II', 'III', 'IV'];
    /* English is the default language for every agent from onboarding and cannot be removed (Enrique, Dec 22, 2026).
       Agents can only add or remove other languages. The saved value is always 'English' plus the other languages. */
    function splitLanguages(v) {
      var seen = { english: true }, out = [];
      String(v || '').split(/[,;/|]+/).forEach(function (part) {
        var t = part.replace(/\s+/g, ' ').trim(), k = t.toLowerCase();
        if (!t || seen[k]) return; seen[k] = true; out.push(t);
      });
      return out;
    }
    function languagesField(v, disabled) {
      var box = h('div', { class: 'ob-langs' + (disabled ? ' locked' : '') });
      box.appendChild(h('span', { class: 'ob-lang-locked', title: 'English is included by default and cannot be removed.', 'aria-label': 'English (included by default, cannot be removed)' }, h('span', null, 'English'), h('span', { class: 'ob-lang-lock', 'aria-hidden': 'true' }, '\uD83D\uDD12')));
      var others = h('span', { class: 'ob-lang-others' });
      var add = h('input', { type: 'text', class: 'ob-lang-add', maxlength: 60, placeholder: 'Add another language', 'aria-label': 'Add another language', disabled: !!disabled });
      var list = splitLanguages(v);
      function draw() {
        clear(others);
        list.forEach(function (lang, i) {
          var pill = h('span', { class: 'ob-lang-pill' }, h('span', null, lang));
          if (!disabled) pill.appendChild(h('button', { type: 'button', class: 'ob-lang-x', 'aria-label': 'Remove ' + lang, title: 'Remove ' + lang, onclick: function () { list.splice(i, 1); draw(); add.focus(); } }, '\u00d7'));
          others.appendChild(pill);
        });
      }
      function commit() {
        // Do not redraw when nothing was typed, so a click on a remove button is not lost to a blur redraw.
        if (!add.value.trim()) return;
        splitLanguages(add.value).forEach(function (lang) { list.push(lang); });
        add.value = ''; draw();
      }
      add.addEventListener('keydown', function (e) {
        if (e.key === 'Enter' || e.key === ',') { e.preventDefault(); commit(); }
        else if (e.key === 'Backspace' && !add.value && list.length) { list.pop(); draw(); }
      });
      add.addEventListener('blur', commit);
      box.appendChild(others); if (!disabled) box.appendChild(add); draw();
      Object.defineProperty(box, 'value', { get: function () { commit(); return ['English'].concat(list).join(', '); } });
      return box;
    }
    function suffixSelect(value, disabled) {
      var v = String(value == null ? '' : value), opts = SUFFIXES.slice();
      if (v && opts.indexOf(v) < 0) opts.push(v);
      return h('select', { disabled: !!disabled }, opts.map(function (s) { return h('option', { value: s, selected: s === v }, s); }));
    }
    function tileName(f) { return [f.firstName, f.lastName].map(function (x) { return String(x || '').trim(); }).filter(Boolean).join(' ') || String(f.name || ''); }
    function legalName(f) { return [f.firstName, f.middleName, f.lastName, f.suffix].map(function (x) { return String(x || '').trim(); }).filter(Boolean).join(' ') || String(f.name || '').trim(); }
    function today() { var d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
    function section(title, sub, body, cls) { return h('section', { class: 'card obs ' + (cls || '') }, h('h2', null, title), sub ? h('p', { class: 'sub' }, sub) : null, body); }

    /* One stage-aware Resend: intake invite before Submit, e-sign links to whoever has not signed while the packet is out. */
    function canResend(f) { return !f.signedAt && ['invited', 'intake', 'packet_sent'].indexOf(f.status) >= 0 && !(f.staff && f.status !== 'packet_sent'); }
    function resendBtn(f, cls) {
      if (!canResend(f)) return null;
      return h('button', { class: cls || 'btn plain sm', type: 'button', onclick: function (e) {
        e.stopPropagation();
        if (!confirm('Resend?')) return;
        var b = e.currentTarget; busy(b, true);
        ob('obResend', { id: f.id }).then(function (r) { busy(b, false); toast(r.sent ? 'Sent' : 'Not sent'); })
          .catch(function (er) { busy(b, false); toast(er.message); });
      } }, 'Resend');
    }

    /* ================= admin list ================= */
    A.ROUTES.onboarding = function (r) {
      if (!A.isAdmin()) return A.go('#/');
      if (r && r.arg) return detail(r.arg);
      A.loading('Loading onboarding…');
      ob('obList').then(function (d) {
        A.clear($app);
        var test = d.files.filter(function (f) { return f.isTest; });
        var heads = ['Name', 'Role', 'Status'].concat(adminNow() ? ['Plan'] : [], ['Started', 'Updated', '']);
        var rows = d.files.length ? h('div', { class: 'ob-wrap obt-wrap' }, h('table', { class: 'ob-table obt' }, h('thead', null, h('tr', null, heads.map(function (x) { return h('th', null, x); }))),
          h('tbody', null, d.files.map(function (f) {
            return h('tr', { onclick: function () { A.go('#/onboarding/' + f.id); }, tabindex: 0, onkeydown: function (e) { if (e.key === 'Enter') A.go('#/onboarding/' + f.id); } },
              h('td', { 'data-l': 'Name' }, h('div', null, h('b', null, tileName(f)), h('div', { class: 'm' }, f.email))), h('td', { 'data-l': 'Role' }, f.roleLabel || roleLabel(f.role)), h('td', { 'data-l': 'Status' }, pill(f.status, f.isTest)),
              adminNow() ? h('td', { 'data-l': 'Plan' }, planText(f)) : null,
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
      var showSplit = adminNow();
      T.split = showSplit ? inp(f.splitPct != null && f.splitPct !== '' ? f.splitPct : 80, { type: 'number', min: 1, max: 100, step: '0.5', disabled: locked }) : null;
      T.cap = showSplit ? inp(f.capAnnual != null && f.capAnnual !== '' ? f.capAnnual : (f.capBase != null && f.capBase !== '' ? f.capBase : 10000), { type: 'number', min: 0, step: 50, disabled: locked }) : null;
      T.prorate = showSplit ? h('input', { type: 'checkbox', checked: !!f.capProrate, disabled: locked }) : null;
      T.prorateAmt = showSplit ? h('span', { class: 'obcapamt' }) : null;
      T.team = teamSelect(d.teams, d.agents, f.teamId, locked);
      T.eff = inp(f.effectiveDate || today(), { type: 'date', disabled: locked });
      T.ref = h('select', { disabled: locked }, h('option', { value: '' }, 'None'), (d.agents || []).filter(function (a) { return a.id !== f.userId; }).map(function (a) { return h('option', { value: a.id, selected: a.id === f.referredById }, a.name); }));
      T.t750 = h('input', { type: 'checkbox', checked: f.referralTier === '750', disabled: locked }); T.t1500 = h('input', { type: 'checkbox', checked: f.referralTier === '1500', disabled: locked });
      T.t750.onchange = function () { if (T.t750.checked) T.t1500.checked = false; }; T.t1500.onchange = function () { if (T.t1500.checked) T.t750.checked = false; };
      var tiers = h('div', { class: 'obtiers' + (f.referredById ? '' : ' hidden') }, h('label', { class: 'check' }, T.t750, ' $750 cap reduction'), h('label', { class: 'check' }, T.t1500, ' $1,500 cap reduction'));
      T.ref.onchange = function () { tiers.classList.toggle('hidden', !T.ref.value); };
      T.notes = h('textarea', { rows: 3, maxlength: 2000}); T.notes.value = f.brokerNotes || '';
      T.values = function () {
        var v = { dre: T.dre.value.replace(/[\s-]/g, ''), licenseVerified: T.verified.checked, teamId: T.team.dataset.v || '', effectiveDate: T.eff.value,
          referredById: T.ref.value, referralTier: T.ref.value ? (T.t750.checked ? '750' : T.t1500.checked ? '1500' : '') : '', brokerNotes: T.notes.value };
        if (showSplit) { v.splitPct = T.split.value; v.capBase = T.cap.value; v.capProrate = !!(T.prorate && T.prorate.checked); }
        return v;
      };
      T.check = function (test) {
        var v = T.values();
        if (!dreOk(v.dre)) return 'The DRE license # is 8 digits (leading zeros included).';
        if (!test && !v.licenseVerified) return 'Look up the license on the DRE public lookup and check “Verified”.';
        if (showSplit && !(Number(v.splitPct) > 0 && Number(v.splitPct) <= 100)) return 'Agent split is a percent from 1 to 100.';
        if (showSplit && (v.capBase === '' || Number(v.capBase) < 0)) return 'Enter the annual cap.';
        if (!v.effectiveDate) return 'Choose the effective date.';
        return '';
      };
      T.dom = [
        h('div', { class: 'obdre-box' }, fld('Agent DRE license #', T.dre),
          h('div', { class: 'obdre-row' }, look, h('label', { class: 'check' }, T.verified, h('span', null, 'Verified')))),
        showSplit ? h('div', { class: 'row2' }, fld('Agent split %', T.split), fld('Annual cap ($)', T.cap)) : null,
        showSplit ? h('div', { class: 'obcaprow' }, h('label', { class: 'check' }, T.prorate, ' Prorate Cap'), T.prorateAmt) : null,
        h('div', { class: 'row2' }, fld('Team (optional)', T.team), fld('Effective date', T.eff)),
        h('div', { class: 'obref' }, fld('Referred by (optional)', T.ref), tiers),
        fld('Other Terms', T.notes)];
      if (showSplit) {
        function showCap() {
          var annual = Number(T.cap.value);
          var join = T.eff.value || today();
          var amt = T.prorate.checked && window.TCCapYear ? window.TCCapYear.prorateCap(annual, join) : annual;
          T.prorateAmt.textContent = isFinite(amt) && T.cap.value !== '' ? money(amt) : '';
        }
        T.cap.addEventListener('input', showCap);
        T.prorate.addEventListener('change', showCap);
        T.eff.addEventListener('change', showCap);
        T.eff.addEventListener('input', showCap);
        showCap();
      }
      return T;
    }
    function startModal(d) {
      var first = inp('', { maxlength: 50, autocomplete: 'off' }), middle = inp('', { maxlength: 50, autocomplete: 'off' }), last = inp('', { maxlength: 50, autocomplete: 'off' }), suffix = suffixSelect('', false);
      var email = inp('', { type: 'email', maxlength: 120 }), phone = inp('', { type: 'tel', maxlength: 40 });
      var T = termsFields({}, d || {}, false);
      var roleBoxes = ROLES.map(function (r) {
        var input = h('input', { type: 'checkbox', checked: r[0] === 'agent' });
        return { key: r[0], input: input, el: h('label', { class: 'check' }, input, ' ' + r[1]) };
      });
      var role = h('div', { class: 'obtiers' }, roleBoxes.map(function (b) { return b.el; }));
      function selectedRoles() { return roleBoxes.filter(function (b) { return b.input.checked; }).map(function (b) { return b.key; }); }
      function packetRole(list) {
        if (list.indexOf('team_leader') >= 0) return 'team_leader';
        if (list.indexOf('agent') >= 0) return 'agent';
        if (list.indexOf('tc') >= 0) return 'tc';
        return list[0] || 'agent';
      }
      var termsWrap = h('div', null, h('h3', { class: 'obh3' }, 'License & terms'), T.dom);
      function staff() { var s = selectedRoles(); return s.length > 0 && s.indexOf('agent') < 0 && s.indexOf('team_leader') < 0; }
      function syncTerms() { termsWrap.classList.toggle('hidden', staff()); }
      roleBoxes.forEach(function (b) { b.input.onchange = syncTerms; });
      var testBox = h('input', { type: 'checkbox' });
      var err = h('div'), go = h('button', { class: 'btn red', type: 'button', onclick: submit }, 'Start & Send Invite');
      function submit() {
        clear(err);
        var roles = selectedRoles(), test = !!testBox.checked;
        if (!roles.length) { err.appendChild(errBox('Choose at least one role.')); return; }
        if (!staff()) { var bad = T.check(test); if (bad) { err.appendChild(errBox(bad)); return; } }
        if (!test && !String(phone.value || '').trim()) { err.appendChild(errBox('Enter the mobile phone.')); return; }
        if (roles.indexOf('admin') >= 0 && !test && !confirm('Give ' + (first.value || 'this person') + ' admin access?')) return;
        busy(go, true, 'Starting…');
        var body = Object.assign({ role: packetRole(roles), roles: roles, firstName: first.value, middleName: middle.value, lastName: last.value, suffix: suffix.value, email: email.value, phone: phone.value, isTest: test }, staff() ? {} : T.values());
        ob('obStart', body).then(function (r) {
          function done(msg) { A.closeModal(); toast(msg); A.go('#/'); }
          if (!r.file.staff) return done(r.file.isTest ? 'Test onboarding started. Email sent to you only.' : 'Invite sent to ' + r.file.email + '.');
          go.textContent = 'Preparing…';
          return queuePacket(r.file.id, function (m) { go.textContent = m; }).then(function () { done(r.file.isTest ? 'Test packet sent to you only.' : 'Packet sent to ' + r.file.email + '.'); })
            .catch(function (e) { A.closeModal(); toast('Started. The packet is not sent yet: ' + e.message); A.go('#/onboarding/' + r.file.id); });
        }).catch(function (e) { busy(go, false); err.appendChild(errBox(e.message)); });
      }
      A.openModal('Start Onboarding', h('div', { class: 'obstart obteamhost' },
        fld('Roles', role),
        h('h3', { class: 'obh3' }, 'Person'),
        h('div', { class: 'obnames' }, fld('First name', first), fld('Middle name', middle), fld('Last name', last), fld('Suffix', suffix)),
        h('div', { class: 'row2' }, fld('Email', email), fld('Mobile phone', phone)),
        h('label', { class: 'check' }, testBox, ' Test'),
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
      var have = (f.accountRoles && f.accountRoles.length) ? f.accountRoles : ((f.roles && f.roles.length) ? f.roles : [f.role || 'agent']);
      var locked = f.status !== 'active' && f.status !== 'signed';
      var boxes = ROLES.map(function (r) {
        var input = h('input', { type: 'checkbox', checked: have.indexOf(r[0]) >= 0, disabled: locked });
        return { key: r[0], input: input, el: h('label', { class: 'check' }, input, ' ' + r[1]) };
      });
      var save = h('button', { class: 'btn ghost sm', type: 'button', disabled: locked }, 'Save role');
      save.onclick = function () {
        var roles = boxes.filter(function (b) { return b.input.checked; }).map(function (b) { return b.key; });
        if (!roles.length) { toast('Choose at least one role.'); return; }
        var same = roles.slice().sort().join() === have.slice().sort().join();
        if (same) return;
        if (roles.indexOf('admin') >= 0 && have.indexOf('admin') < 0 && !confirm('Give ' + (f.firstName || 'this person') + ' admin access?')) return;
        busy(save, true, 'Saving…'); ob('obSetRole', { id: f.id, roles: roles, role: roles[0] }).then(function () { toast('Role saved.'); reload(f.id); }).catch(function (e) { busy(save, false); toast(e.message); });
      };
      return section('Role', null, h('div', { class: 'toolbar' }, h('div', { class: 'obtiers' }, boxes.map(function (b) { return b.el; })), save));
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
      if (f.isTest || f.qa || (f.status === 'canceled' && !f.agentSignedAt)) b.push(h('button', { class: 'btn red', type: 'button', onclick: function (e) {
        if (!confirm('Delete this ' + ((f.isTest || f.qa) ? 'TEST ' : '') + 'onboarding, its packet and its files?')) return;
        busy(e.target, true); ob('obDeleteRecord', { id: f.id }).then(function () { toast('Deleted.'); A.go('#/onboarding'); }).catch(function (er) { busy(e.target, false); toast(er.message); });
      } }, (f.isTest || f.qa) ? 'Delete test record' : 'Delete record'));
      return b.length ? h('div', { class: 'toolbar obdanger' }, b) : null;
    }

    /* ================= packet: the server builds the official PDF while the form is open; Submit only opens it ================= */
    var packetHold = false, packetWatch = null, warmFlight = null, warmSave = null;
    /* Intake get / save / upload go straight to the Transaction Center (public, invite-token actions), one Apps Script hop instead of two. Falls back to the E-Sign proxy. */
    var TC_DIRECT = (window.ES_CONFIG && window.ES_CONFIG.TC_URL) || 'https://script.google.com/macros/s/AKfycbzYtmzYv74D0yi0sVy-_JaLDYlNLSU795sqhREsqbGYYU1BEDR5KDAB7Du9Mm0Gp4ba/exec';
    function intakeApi(action, params) {
      var body = Object.assign({ action: action }, params || {});
      return fetch(TC_DIRECT, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(body), redirect: 'follow', credentials: 'omit', cache: 'no-store' })
        .then(function (r) { return r.text(); })
        .then(function (t) { return JSON.parse(t); })
        .then(function (j) {
          if (!j || typeof j.ok !== 'boolean') throw Object.assign(new Error('fallback'), { code: 'DIRECT' });
          if (!j.ok) throw Object.assign(new Error(j.error || 'Something went wrong.'), { code: j.code, fields: j.fields, direct: true });
          return j.data || {};
        })
        .catch(function (e) { if (e && e.direct) throw e; return A.api(action, params); });
    }
    function scheduleWarm(f, intakeToken, vals) {
      if (packetHold || f.staff) return;
      clearTimeout(scheduleWarm.t);
      scheduleWarm.t = setTimeout(function () {
        if (packetHold) return;
        var v = vals();
        var sp = warmSave = intakeApi('obIntakeSave', { intakeToken: intakeToken, values: v, submit: false }).catch(function () { });
        sp.then(function () { if (warmSave === sp) warmSave = null; });
        warmFlight = sp.then(function () {
          return A.api('obIntakeWarm', { intakeToken: intakeToken });
        }).catch(function () { }).then(function () { warmFlight = null; });
      }, 800);
    }
    async function openIntake(intakeToken) {
      // Wait only for a pending draft save (so it cannot land after Submit). The server reuses or waits for a matching warm build.
      if (warmSave) { try { await warmSave; } catch (e0) { } }
      var r = await A.api('obIntakeOpen', { intakeToken: intakeToken });
      return r.signUrl || '';
    }
    /* The old browser assembler is intentionally gone. An intake token must not supply the signed PDF. */

    /* ================= packet (admin rebuilds still use prepare / queue / poll) ================= */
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
      var p = tok ? intakeApi('obIntakeGet', { intakeToken: tok }) : (r.arg && A.isAdmin() ? ob('obGet', { id: r.arg }) : ob('obMine'));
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
      I.taxClass = h('select', { disabled: locked }, [['', 'Choose…'], ['individual', 'Individual / sole proprietor'], ['llc_c', 'LLC – taxed as C corporation'], ['llc_s', 'LLC – taxed as S corporation'], ['llc_p', 'LLC – taxed as partnership'], ['s_corp', 'S corporation'], ['c_corp', 'C corporation']].map(function (o) { return h('option', { value: o[0], selected: f.taxClass === o[0] }, o[1]); }));
      I.businessName = inp(f.businessName, { disabled: locked, maxlength: 150 });
      var bizBox = h('div', { class: (f.taxClass && f.taxClass !== 'individual') ? '' : 'hidden' }, fld('Business name (as shown on your tax return)', I.businessName));
      I.taxClass.onchange = function () { bizBox.classList.toggle('hidden', !I.taxClass.value || I.taxClass.value === 'individual'); };
      I.title = inp(f.title || 'Agent', { disabled: locked, maxlength: 80 });
      I.bio = h('textarea', { rows: 6, maxlength: 2500, disabled: locked });
      I.bio.value = f.bio == null ? '' : String(f.bio);
      I.languages = languagesField(f.languages || '', locked);
      var shot = { photoUrl: f.photoUrl || '', photoFileId: f.photoFileId || '', wait: Promise.resolve() };
      var headshot = h('input', { type: 'file', accept: 'image/png', disabled: locked, 'data-k': 'headshot', onchange: function () {
        var file = headshot.files && headshot.files[0]; if (!file) return;
        var type = String(file.type || '').toLowerCase();
        if (type && type !== 'image/png') return toast('Please upload a PNG image.');
        if (file.size > 4 * 1024 * 1024) return toast('Choose a photo under 4 MB.');
        shot.wait = A.readFile(file).then(function (u8) {
          if (!u8 || u8.length < 8 || u8[0] !== 0x89 || u8[1] !== 0x50 || u8[2] !== 0x4E || u8[3] !== 0x47 || u8[4] !== 0x0D || u8[5] !== 0x0A || u8[6] !== 0x1A || u8[7] !== 0x0A) throw new Error('Please upload a PNG image.');
          var body = { mime: 'image/png', base64: A.b64FromBytes(u8) };
          return intakeToken ? intakeApi('obIntakeHeadshot', Object.assign({ intakeToken: intakeToken }, body)) : ob('obUploadHeadshot', Object.assign({ id: f.id }, body));
        }).then(function (r) {
          var saved = (r && r.file) || {};
          shot.photoUrl = (r && r.photoUrl) || saved.photoUrl || '';
          shot.photoFileId = (r && r.photoFileId) || saved.photoFileId || '';
        }).catch(function (e) { toast(e.message); });
      } });
      var S2 = {}; ['instagram', 'tiktok', 'facebook', 'x', 'linkedin', 'youtube', 'zillow', 'website'].forEach(function (k) { S2[k] = inp(so[k] || '', { disabled: locked, maxlength: 300, placeholder: k === 'website' ? 'https://' : '@handle or link' }); });
      var drive = { v: !!f.drivesClients };
      var yes = h('input', { type: 'radio', name: 'drv', checked: drive.v, disabled: locked }), no = h('input', { type: 'radio', name: 'drv', checked: !drive.v && !!f.intakeSubmittedAt, disabled: locked });
      var insBox = h('div', { class: 'obins' + (drive.v ? '' : ' hidden') });
      yes.onchange = no.onchange = function () { drive.v = yes.checked; insBox.classList.toggle('hidden', !drive.v); };
      var proofState = h('span', { class: 'hint' }, f.insProof ? 'Proof on file ✓' : 'No proof uploaded yet');
      var up = h('input', { type: 'file', accept: 'application/pdf,image/jpeg,image/png', disabled: locked, onchange: function () {
        var file = up.files[0]; if (!file) return; if (file.size > 10 * 1024 * 1024) return toast('Choose a file under 10 MB.');
        proofState.textContent = 'Uploading…';
        A.readFile(file).then(function (u8) { return intakeToken ? intakeApi('obIntakeUpload', { intakeToken: intakeToken, mime: file.type, base64: A.b64FromBytes(u8) }) : ob('obUploadInsurance', { id: f.id, mime: file.type, base64: A.b64FromBytes(u8) }); }).then(function () { proofState.textContent = 'Proof on file ✓ (' + file.name + ')'; f.insProof = true; })
          .catch(function (e) { proofState.textContent = ''; toast(e.message); });
      } });
      var ai = f.autoIns || {};
      add(insBox, [h('p', { class: 'hint' }, 'Required (P&P §9.6, ICA ¶10): at least ' + (ai.baseline || '$100,000 / $300,000') + ' bodily injury and ' + (ai.propertyDamage || '$50,000') + ' property damage, with ' + (ai.additionalInsured || 'ENESMA Realty') + ' named as additional insured. If your carrier can’t add an additional insured, you need a business-use endorsement or a separate policy. Upload the declarations page / endorsement; you’ll be reminded before it renews.'),
        h('div', { class: 'row2' }, t('insCarrier', 'Insurance carrier'), t('insPolicy', 'Policy #')), h('div', { class: 'row2' }, t('insExpires', 'Policy renewal date', { type: 'date' }), fld('Proof of insurance (PDF/JPG/PNG)', up)), proofState]);
      var err = h('div');
      function vals() {
        var v = {}; Object.keys(I).forEach(function (k) { v[k] = I[k].value; }); v.drivesClients = drive.v;
        v.title = String(v.title || '').trim() || 'Agent';
        if (shot.photoUrl) v.photoUrl = shot.photoUrl;
        if (shot.photoFileId) v.photoFileId = shot.photoFileId;
        v.socials = {}; Object.keys(S2).forEach(function (k) { if (S2[k].value.trim()) v.socials[k] = S2[k].value.trim(); }); return v;
      }
      function save(submit, b) {
        clear(err); if (submit && !yes.checked && !no.checked) { err.appendChild(errBox('Answer the vehicle question.')); return; }
        if (submit && !I.taxClass.value) { err.appendChild(errBox('Choose your tax classification.')); return; }
        if (submit && I.taxClass.value !== 'individual' && !I.businessName.value.trim()) { err.appendChild(errBox('Enter your business name.')); return; }
        busy(b, true, submit ? 'Submitting…' : 'Saving…');
        var startSave = function () {
        if (submit && intakeToken && A.beacon) A.beacon('obIntakeArm', { intakeToken: intakeToken });
        var saveP = intakeToken ? intakeApi('obIntakeSave', { intakeToken: intakeToken, values: vals(), submit: !!submit }) : ob('obSaveIntake', { id: f.id, values: vals(), submit: !!submit });
        saveP.then(function () { busy(b, false); if (submit) done(); else toast('Saved.'); }).catch(function (e) { busy(b, false); err.appendChild(errBox(e.message)); });
        };
        shot.wait.then(startSave, startSave);
      }
      function showQueued(msg) {
        queuePacket(f.id, function (m) { msg.textContent = m; }, intakeToken).then(function (st) {
          if (goToSignUrl(st && st.signUrl)) return;
          msg.textContent = '';
          $app.appendChild(errBox('The packet is not ready to sign yet. Tap Submit intake again.'));
        }).catch(function (e) { msg.textContent = ''; $app.appendChild(errBox(e.message + ' Open your invite link again and tap Submit intake to finish.')); });
      }
      function done() {
        clear($app);
        if (f.staff) {   // staff packets keep the in-place flow
          var msg = h('p', { class: 'sub', 'data-k': 'packet-msg' }, 'Opening your documents…');
          $app.appendChild(h('div', { class: 'done-hero obdone' }, h('div', { class: 'obspin' }), msg));
          return showQueued(msg);
        }
        packetHold = true;
        if (packetWatch) { $app.removeEventListener('input', packetWatch); $app.removeEventListener('change', packetWatch); packetWatch = null; }
        // Async (invite link, admin record link, signed-in agent): the server builds the packet and emails both signers. No wait here.
        $app.appendChild(h('div', { class: 'done-hero obdone', 'data-k': 'intake-thanks' }, h('h1', null, 'Thank you!'), h('p', { class: 'sub' }, 'Your onboarding documents will be sent to your inbox to e-sign.')));
        var sendNow = function () { return intakeToken ? (A.beacon ? A.beacon('obIntakeSend', { intakeToken: intakeToken }) : A.api('obIntakeSend', { intakeToken: intakeToken })) : A.api('obPacketSend', { id: f.id }); };
        (warmSave ? warmSave.then(sendNow, sendNow) : sendNow()).catch(function () { });
      }
      var sv = h('button', { class: 'btn plain', type: 'button', disabled: locked, onclick: function () { save(false, sv); } }, 'Save draft');
      var sb = h('button', { class: 'btn red', type: 'button', disabled: locked, 'data-k': 'intake-submit', onclick: function () { save(true, sb); } }, 'Submit intake');
      add($app, [f.isTest ? h('div', { class: 'obtestbar' }, h('b', null, 'TEST onboarding'), ' · filled by the admin; nothing is published.') : null,
        h('div', { class: 'head' }, h('div', null, h('span', { class: 'rule' }), h('h1', null, 'Complete your onboarding'))),
        locked ? errBox('Your packet is out for signature, so your intake is locked. Contact the broker for changes.') : null,
        section('About you', null, h('div', null,
          h('div', { class: 'row2' }, fld('Title', I.title), fld('Languages', I.languages, 'English is included for every agent and cannot be removed. Add any other languages you speak.')),
          fld('Bio', I.bio),
          fld('Headshot', headshot),
          h('div', { class: 'obnames' }, fld('Legal first name', inp(f.firstName, { disabled: true })), t('middleName', 'Middle name', { maxlength: 50 }), fld('Legal last name', inp(f.lastName, { disabled: true })), fld('Suffix', I.suffix)),
          h('div', { class: 'row2' }, t('phone', 'Mobile phone', { type: 'tel' }), t('birthDate', 'Birth date', { type: 'date' })),
          h('div', { class: 'row2' }, fld('Shirt size', I.shirtSize), h('div')), t('mailingAddress', 'Mailing address'), h('div', { class: 'row3' }, t('mailingCity', 'City'), t('mailingState', 'State', { maxlength: 2 }), t('mailingZip', 'ZIP', { maxlength: 10 })))),
        section('License & MLS', null, h('div', null, h('div', { class: 'row2' }, f.dre ? fld('DRE license #', inp(f.dre, { disabled: true, 'data-k': 'dre-ro' }), 'Entered by your broker. Wrong number? Tell the broker.') : t('dre', 'DRE license #', { inputmode: 'numeric', maxlength: 10 }), fld('License type', I.licenseType)),
          h('div', { class: 'row2' }, t('licenseExp', 'License expiration', { type: 'date' }), t('mlsId', 'MLS ID')),
          h('div', { class: 'row2' }, t('board', 'Board / Association of REALTORS®'), t('otherNames', 'Other names used (ICA ¶2)')))),
        section('Tax information (IRS W-9)', null, h('div', null, h('div', { class: 'row2' }, fld('Tax classification', I.taxClass), h('div')), bizBox)),
        !f.referredById ? section('Who referred you? (optional)', null, h('div', { class: 'obrefq' }, t('agentReferral', 'Referred by', { maxlength: 120, placeholder: 'Name (optional)' }))) : null,
        section('Emergency contact', null, h('div', null, h('div', { class: 'row2' }, t('emergencyFirst', 'First name'), t('emergencyLast', 'Last name')), h('div', { class: 'row3' }, t('emergencyRelation', 'Relationship'), t('emergencyPhone', 'Phone', { type: 'tel' }), t('emergencyEmail', 'Email', { type: 'email' })))),
        section('Vehicle & auto insurance', null, h('div', null, h('p', null, h('b', null, 'Will you drive clients or display branded material on your vehicle?')),
          h('div', { class: 'toolbar' }, h('label', { class: 'check' }, yes, ' Yes'), h('label', { class: 'check' }, no, ' No')), insBox)),
        section('Social & website (optional)', 'Shown on your public profile once you’re active. You can change these later in the Agent Hub.', h('div', { class: 'row2 wrap' }, Object.keys(S2).map(function (k) { return fld({ x: 'X', tiktok: 'TikTok', youtube: 'YouTube', linkedin: 'LinkedIn' }[k] || (k[0].toUpperCase() + k.slice(1)), S2[k]); }))),
        err, h('div', { class: 'actions' }, sb, sv)]);
      if (!locked && intakeToken && !f.staff) {
        packetHold = false;
        if (packetWatch) { $app.removeEventListener('input', packetWatch); $app.removeEventListener('change', packetWatch); }
        packetWatch = function () { if ($app.querySelector('[data-k="intake-submit"]')) scheduleWarm(f, intakeToken, vals); };
        $app.addEventListener('input', packetWatch);
        $app.addEventListener('change', packetWatch);
        scheduleWarm(f, intakeToken, vals);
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
          h('div', { class: 'obw-acts' }, X.completed ? [dl, dc] : h('p', { class: 'obw-small' }, 'Your signature is saved. When the broker has signed, the fully signed copy and Certificate of Completion are emailed to you.')),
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

/* W-9 SSN / EIN comb on the signing page: digit i centered in printed box i. Digits only, maxlength = digit count. */
(function () {
  'use strict';
  if (typeof document === 'undefined' || typeof MutationObserver === 'undefined') return;
  var COMB = { '(SSN first 3 digits)': 3, '(SSN middle 2 digits)': 2, '(SSN last 4 digits)': 4, '(EIN first 2 digits)': 2, '(EIN last 7 digits)': 7 };
  var MONO = '"Courier New",Courier,monospace';
  var cv = null;
  function digitWidth(font) { if (!cv) cv = document.createElement('canvas'); var g = cv.getContext('2d'); g.font = font; return g.measureText('0').width; }
  function layout(inp) {
    var n = inp._obComb, w = inp.clientWidth; if (!w) return;
    var slot = w / n, fs = inp.clientHeight * 0.62;
    inp.style.fontSize = fs + 'px';
    var dw = digitWidth(fs + 'px ' + MONO);
    if (dw > slot * 0.9) { fs = fs * slot * 0.9 / dw; inp.style.fontSize = fs + 'px'; dw = digitWidth(fs + 'px ' + MONO); }
    inp.style.paddingLeft = Math.max(0, (slot - dw) / 2) + 'px';
    inp.style.letterSpacing = Math.max(0, slot - dw) + 'px';
  }
  function clean(inp) {
    var n = inp._obComb, v = String(inp.value || '').replace(/\D/g, '').slice(0, n);
    if (v !== inp.value) { inp.value = v; inp.dispatchEvent(new Event('input', { bubbles: true })); }
  }
  function setup(inp) {
    var n = COMB[inp.getAttribute('aria-label') || '']; if (!n || inp._obComb) return;
    inp._obComb = n;
    inp.setAttribute('maxlength', String(n)); inp.setAttribute('inputmode', 'numeric'); inp.setAttribute('pattern', '[0-9]*');
    inp.style.fontFamily = MONO; inp.style.padding = '0'; inp.style.textAlign = 'left'; inp.style.boxSizing = 'border-box';
    inp.addEventListener('input', function () { clean(inp); });
    if (typeof ResizeObserver !== 'undefined') { var ro = new ResizeObserver(function () { layout(inp); }); ro.observe(inp); }
    layout(inp); clean(inp);
  }
  function scan(root) { (root || document).querySelectorAll('.sfld input[type=text]').forEach(setup); }
  new MutationObserver(function (muts) {
    muts.forEach(function (m) { Array.prototype.forEach.call(m.addedNodes, function (nd) { if (nd.nodeType !== 1) return; if (nd.matches && nd.matches('.sfld input[type=text]')) setup(nd); if (nd.querySelectorAll) scan(nd); }); });
  }).observe(document.documentElement, { childList: true, subtree: true });
  scan(document);
})();

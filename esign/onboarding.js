/* ENESMA E-Sign · Agent onboarding & offboarding (individual agents). Loaded before app.js; app.js calls window.ES_ONB(ESAPP).
 * Admin:  #/onboarding (list + start with DRE#, split, cap, team, effective date, referral, notes), #/onboarding/<id>
 *         (terms editable until the agent signs, packet status + preview, DRE confirm, offboarding)
 * Agent:  #/intake (own file) → on submit the server builds ONE packet (ICA + Exhibit B + P&P ack + W-9) and the
 *         "Review & sign" button appears on the same screen. Admin can open #/intake/<id> for any file.
 * Signing page: the Associate-Licensee sees the "Congratulations & Welcome" screen, then an optional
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
    function dreLink(dre, label) { return h('a', { class: 'obdre-link', href: DRE_LOOKUP + encodeURIComponent(String(dre || '').replace(/[\s-]/g, '')), target: '_blank', rel: 'noopener' }, label || 'Look up on DRE ↗'); }
    var STATUS = { invited: 'Invited', intake: 'Intake submitted', packet_sent: 'Out for signature', signed: 'Signed · DRE pending', active: 'Active', offboarding: 'Offboarding', terminated: 'Offboarded', canceled: 'Canceled' };
    var STEPS = [['invited', 'Invite'], ['intake', 'Intake'], ['packet_sent', 'Packet signing'], ['signed', 'DRE affiliation'], ['active', 'Active']];
    function pill(st, test) { return [h('span', { class: 'obp obp-' + st }, STATUS[st] || st), test ? h('span', { class: 'obp obp-test' }, 'TEST') : null]; }
    function money(n) { n = Number(n) || 0; return '$' + n.toLocaleString('en-US', { maximumFractionDigits: 2 }); }
    function fld(label, input, hint) { return h('div', { class: 'f' }, h('label', null, label), input, hint ? h('div', { class: 'hint' }, hint) : null); }
    function inp(v, attrs) { return h('input', Object.assign({ type: 'text', value: v == null ? '' : v }, attrs || {})); }
    function today() { var d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
    function section(title, sub, body, cls) { return h('section', { class: 'card obs ' + (cls || '') }, h('h2', null, title), sub ? h('p', { class: 'sub' }, sub) : null, body); }

    /* ================= admin list ================= */
    A.ROUTES.onboarding = function (r) {
      if (!A.isAdmin()) return A.go('#/');
      if (r && r.arg) return detail(r.arg);
      A.loading('Loading onboarding…');
      ob('obList').then(function (d) {
        var test = d.files.filter(function (f) { return f.isTest; });
        var rows = d.files.length ? h('div', { class: 'ob-wrap' }, h('table', { class: 'ob-table obt' }, h('thead', null, h('tr', null, ['Agent', 'Status', 'Plan', 'Started', 'Updated'].map(function (x) { return h('th', null, x); }))),
          h('tbody', null, d.files.map(function (f) {
            return h('tr', { onclick: function () { A.go('#/onboarding/' + f.id); }, tabindex: 0, onkeydown: function (e) { if (e.key === 'Enter') A.go('#/onboarding/' + f.id); } },
              h('td', null, h('b', null, f.name), h('div', { class: 'm' }, f.email)), h('td', null, pill(f.status, f.isTest)),
              h('td', null, (f.planMode === 'manual' ? 'Manual ' : 'Standard ') + f.splitPct + '/' + (100 - Number(f.splitPct)) + ' · cap ' + money(f.capEffective || f.capBase)),
              h('td', null, A.fmt(f.createdAt, false)), h('td', null, A.fmt(f.updatedAt, false)));
          })))) : h('div', { class: 'list' }, h('div', { class: 'empty' }, h('b', null, 'No onboardings yet'), 'Start one to invite a new agent.'));
        add($app, [A.testBar(), h('div', { class: 'head' }, h('div', null, h('span', { class: 'rule' }), h('h1', null, 'Agent Onboarding'),
          h('p', { class: 'sub' }, 'Start (DRE#, split, cap, team, referral) → the agent completes the intake and signs the packet right away → you countersign → DRE affiliation → live on the rosters. Offboarding removes every access.')),
          h('div', { class: 'toolbar', style: { margin: 0 } }, h('button', { class: 'btn red', type: 'button', onclick: function () { startModal(d); } }, 'Start Onboarding'))),
          rows, teamsCard(d), referralCard(d)]);
        if (test.length) $app.appendChild(h('p', { class: 'hint' }, 'TEST files only email you, never create a user, and are never published.'));
      }).catch(function (e) { A.fatal(e, function () { A.ROUTES.onboarding(r); }); });
    };
    function referralCard() {
      var box = h('div', null, h('div', { class: 'loading' }, 'Loading referral counts…'));
      ob('obReferrals').then(function (d) {
        clear(box);
        if (!d.referrals.length) return box.appendChild(h('p', { class: 'sub' }, 'No referral credits yet. Credit a referring agent in an onboarding’s Plan section.'));
        box.appendChild(h('div', { class: 'ob-wrap' }, h('table', { class: 'ob-table' }, h('thead', null, h('tr', null, ['Referring agent', '$750 credits', '$1,500 credits', 'Cap reduction', 'Pending', 'Removed'].map(function (x) { return h('th', null, x); }))),
          h('tbody', null, d.referrals.map(function (x) { return h('tr', null, h('td', null, x.agentName), h('td', null, x.c750), h('td', null, x.c1500), h('td', null, money(x.reduction)), h('td', null, x.pending), h('td', null, x.removed)); })))));
      }).catch(function (e) { clear(box).appendChild(errBox(e.message)); });
      return section('Referral credits', 'Cap-reduction credits per referring agent. A credit turns on when the referred agent signs and comes off if that agent is offboarded.', box);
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
      var name = inp('', { maxlength: 80, placeholder: 'e.g. Inland Empire Team' });
      var lead = h('select', null, h('option', { value: '' }, 'Choose the team leader…'), (agents || []).map(function (a) { return h('option', { value: a.id }, a.name); }));
      var err = h('div'), wrap = h('div', { class: 'obteamadd' }), go = h('button', { class: 'btn', type: 'button' }, 'Add team');
      go.onclick = function () {
        clear(err); busy(go, true, 'Adding…');
        ob('obTeamAdd', { name: name.value, leaderId: lead.value }).then(function (r) { toast('Team “' + r.team.name + '” added.'); wrap.remove(); cb(r); })
          .catch(function (e) { busy(go, false); err.appendChild(errBox(e.message)); });
      };
      add(wrap, [h('div', { class: 'row2' }, fld('Team name', name), fld('Team leader', lead, 'An active agent. Members are managed in Transaction Center → Teams.')), err,
        h('div', { class: 'toolbar' }, go, h('button', { class: 'btn plain sm', type: 'button', onclick: function () { wrap.remove(); } }, 'Cancel'))]);
      var host = document.querySelector('.modal .obteamhost') || document.querySelector('.obteamhost');
      if (host) { host.appendChild(wrap); name.focus(); }
    }
    function teamsCard(d) {
      var box = h('div', { class: 'obteamhost' });
      function draw(list) {
        clear(box);
        add(box, [list.length ? h('ul', { class: 'obteams' }, list.map(function (t) { return h('li', null, t.name); })) : h('p', { class: 'sub' }, 'No teams yet. ENESMA agents are individual unless you pick a team.'),
          h('button', { class: 'btn plain sm', type: 'button', onclick: function () { addTeamModal(d.agents, function (r) { d.teams = r.teams; draw(r.teams); }); } }, '+ Add a team')]);
      }
      draw(d.teams || []);
      return section('Teams', 'Used by the Team field on Start Onboarding and printed in Exhibit B (Team Name). Same list as Transaction Center → Teams.', box);
    }
    /** Shared field set for Start Onboarding and the detail Terms card. */
    function termsFields(f, d, locked) {
      var T = {};
      T.dre = inp(f.dre || '', { inputmode: 'numeric', maxlength: 10, placeholder: '8 digits, e.g. 02123456', disabled: locked, autocomplete: 'off' });
      var look = h('span', { class: 'obdre-look' });
      function drawLook() { clear(look); if (dreOk(T.dre.value)) look.appendChild(dreLink(T.dre.value, 'Look up ' + T.dre.value.replace(/[\s-]/g, '') + ' on the DRE public lookup ↗')); else look.appendChild(h('span', { class: 'hint' }, 'Enter all 8 digits (keep leading zeros) to open the DRE public lookup.')); }
      T.dre.oninput = drawLook; drawLook();
      T.verified = h('input', { type: 'checkbox', checked: !!f.licenseVerifiedAt, disabled: locked });
      T.split = inp(f.splitPct != null && f.splitPct !== '' ? f.splitPct : 80, { type: 'number', min: 1, max: 100, step: '0.5', disabled: locked });
      T.cap = inp(f.capBase != null && f.capBase !== '' ? f.capBase : 10000, { type: 'number', min: 0, step: 50, disabled: locked });
      T.team = teamSelect(d.teams, d.agents, f.teamId, locked);
      T.eff = inp(f.effectiveDate || today(), { type: 'date', disabled: locked });
      T.ref = h('select', { disabled: locked }, h('option', { value: '' }, 'Not referred by an agent / leave blank'), (d.agents || []).filter(function (a) { return a.id !== f.userId; }).map(function (a) { return h('option', { value: a.id, selected: a.id === f.referredById }, a.name); }));
      T.t750 = h('input', { type: 'checkbox', checked: f.referralTier === '750', disabled: locked }); T.t1500 = h('input', { type: 'checkbox', checked: f.referralTier === '1500', disabled: locked });
      T.t750.onchange = function () { if (T.t750.checked) T.t1500.checked = false; }; T.t1500.onchange = function () { if (T.t1500.checked) T.t750.checked = false; };
      var tiers = h('div', { class: 'obtiers' + (f.referredById ? '' : ' hidden') }, h('label', { class: 'check' }, T.t750, ' $750 cap reduction'), h('label', { class: 'check' }, T.t1500, ' $1,500 cap reduction'));
      T.ref.onchange = function () { tiers.classList.toggle('hidden', !T.ref.value); };
      T.notes = h('textarea', { rows: 3, maxlength: 2000, placeholder: 'Optional. Shown to the agent in the signing email.' }); T.notes.value = f.brokerNotes || '';
      T.values = function () {
        return { dre: T.dre.value.replace(/[\s-]/g, ''), licenseVerified: T.verified.checked, splitPct: T.split.value, capBase: T.cap.value, teamId: T.team.dataset.v || '', effectiveDate: T.eff.value,
          referredById: T.ref.value, referralTier: T.ref.value ? (T.t750.checked ? '750' : T.t1500.checked ? '1500' : '') : '', brokerNotes: T.notes.value };
      };
      T.check = function (test) {
        var v = T.values();
        if (!dreOk(v.dre)) return 'The DRE license # is 8 digits (leading zeros included).';
        if (!test && !v.licenseVerified) return 'Look up the license on the DRE public lookup and check “I verified this license”.';
        if (!(Number(v.splitPct) > 0 && Number(v.splitPct) <= 100)) return 'Agent split is a percent from 1 to 100.';
        if (v.capBase === '' || Number(v.capBase) < 0) return 'Enter the annual cap.';
        if (!v.effectiveDate) return 'Choose the effective date.';
        if (v.referredById && !v.referralTier) return 'Pick the $750 or $1,500 referral credit.';
        return '';
      };
      T.dom = [
        h('div', { class: 'obdre-box' }, h('div', { class: 'row2' }, fld('Agent DRE license #', T.dre, 'Required. You verify it before inviting.'), h('div', { class: 'f' }, h('label', null, 'DRE public lookup'), look)),
          h('label', { class: 'check' }, T.verified, h('span', null, 'I verified this license on the DRE public lookup (name matches, license active)'))),
        h('div', { class: 'row2' }, fld('Agent split %', T.split, 'Agent’s share; brokerage gets the rest. Standard 80.'), fld('Annual cap ($)', T.cap, 'Standard $10,000.')),
        h('div', { class: 'row2' }, fld('Team (optional)', T.team, 'Printed in Exhibit B → Team Name.'), fld('Effective date', T.eff, 'Printed in the agreement.')),
        h('div', { class: 'obref' }, fld('Referred by (optional)', T.ref, 'Leave blank and the agent is asked “Who referred you?” on the intake.'), tiers),
        fld('Notes (optional)', T.notes)];
      return T;
    }
    function startModal(d) {
      var st = { test: false };
      var first = inp('', { maxlength: 50, autocomplete: 'off' }), last = inp('', { maxlength: 50 }), email = inp('', { type: 'email', maxlength: 120 }), phone = inp('', { type: 'tel', maxlength: 40 });
      var T = termsFields({}, d || {}, false);
      var testCb = h('input', { type: 'checkbox', onchange: function () {
        st.test = testCb.checked;
        if (st.test) { first.value = first.value || 'Enrique'; last.value = 'Esparza (TEST)'; email.value = S.user.email; email.readOnly = true; if (!T.dre.value) { T.dre.value = '02999999'; T.dre.oninput(); } }
        else { email.readOnly = false; if (last.value === 'Esparza (TEST)') last.value = ''; }
      } });
      var err = h('div'), go = h('button', { class: 'btn red', type: 'button', onclick: submit }, 'Start & Send Invite');
      function submit() {
        clear(err);
        var bad = T.check(st.test); if (bad) { err.appendChild(errBox(bad)); return; }
        busy(go, true, 'Starting…');
        ob('obStart', Object.assign({ firstName: first.value, lastName: last.value, email: email.value, phone: phone.value, isTest: st.test }, T.values())).then(function (r) {
          A.closeModal(); toast(r.file.isTest ? 'Test onboarding started. Invite sent to you only.' : 'Invite sent to ' + r.file.email + '.'); A.go('#/onboarding/' + r.file.id);
        }).catch(function (e) { busy(go, false); err.appendChild(errBox(e.message)); });
      }
      A.openModal('Start Onboarding', h('div', { class: 'obstart obteamhost' },
        h('label', { class: 'check obtestcb' }, testCb, h('span', null, h('b', null, 'Test agent'), ' — uses your email (' + S.user.email + '), sends only to you, creates no user, never published. Delete it when done.')),
        h('h3', { class: 'obh3' }, 'Agent'),
        h('div', { class: 'row2' }, fld('First name', first), fld('Last name', last)), h('div', { class: 'row2' }, fld('Email', email, 'Their login for Agent Hub, Transaction Center and E-Sign.'), fld('Mobile phone', phone)),
        h('h3', { class: 'obh3' }, 'License & terms'), T.dom,
        h('p', { class: 'hint' }, 'The agent gets one email: set a password, complete the intake, then review and sign the packet on the same screen (ICA, Exhibit B, P&P acknowledgment, W-9 in one envelope, pre-filled with these terms). You countersign after them. You can change split, cap, team, referral, effective date and notes until the agent signs; the packet is rebuilt automatically.'),
        err, h('div', { class: 'actions' }, go, h('button', { class: 'btn plain', type: 'button', onclick: A.closeModal }, 'Cancel'))));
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
        h('h1', null, f.name || '(no name)'), h('p', { class: 'sub' }, pill(f.status, f.isTest), ' ', f.email, f.folderUrl ? [' · ', h('a', { href: f.folderUrl, target: '_blank', rel: 'noopener' }, 'Agent folder')] : null),
        f.dre ? h('div', { class: 'obdre-hero' }, h('span', { class: 'obdre-k' }, 'DRE#'), h('b', { class: 'obdre-n' }, f.dre), dreLink(f.dre), f.licenseVerifiedAt ? h('span', { class: 'obdre-ok' }, '✓ Verified ' + A.fmt(f.licenseVerifiedAt, false)) : h('span', { class: 'obdre-no' }, 'Not verified')) : null));
      add($app, [A.testBar(), f.isTest ? h('div', { class: 'obtestbar' }, h('b', null, 'TEST onboarding'), ' · separate from your real broker/admin user, roster entry and AgentProfiles. Emails go only to you. Publishing and access removal are dry runs.') : null,
        head, stepper(f), planCard(f, d), intakeCard(f, d), packetCard(f, d), exhibitCard(f), dreCard(f), offboardCard(f), dangerCard(f)]);
    }
    function reload(id) { return ob('obGet', { id: id }).then(drawDetail); }
    function kv(rows) { return h('dl', { class: 'obkv' }, rows.filter(function (r) { return r; }).map(function (r) { return [h('dt', null, r[0]), h('dd', null, r[1] || '—')]; })); }

    function intakeCard(f) {
      var miss = !f.intakeSubmittedAt;
      return section('2 · Agent intake', miss ? 'Waiting for the agent to submit the intake form. The packet goes out the moment they do.' : 'Submitted ' + A.fmt(f.intakeSubmittedAt), h('div', null,
        kv([['Legal name', f.name], ['Phone', f.phone], ['Mailing address', [f.mailingAddress, f.mailingCity, f.mailingState, f.mailingZip].filter(Boolean).join(', ')],
          ['License', (f.licenseType || '?') + ' · exp ' + (f.licenseExp || '?')], ['MLS ID', f.mlsId], ['Board', f.board],
          !f.referredById ? ['Agent says referred by', f.agentReferral ? h('span', null, f.agentReferral, h('span', { class: 'hint' }, ' · pick the agent under Referred by to give the cap credit')) : (miss ? '' : 'Left blank')] : null,
          ['Emergency contact', [f.emergencyFirst, f.emergencyLast].join(' ').trim() + (f.emergencyPhone ? ' · ' + f.emergencyPhone : '')],
          ['Vehicle use', f.drivesClients ? 'Drives clients / branded vehicle · ' + (f.insCarrier || '?') + ' · renews ' + (f.insExpires || '?') + (f.insProof ? ' · proof on file' : ' · NO PROOF') : 'No client driving or branding']]),
        h('div', { class: 'toolbar' }, h('a', { class: 'btn ghost sm', href: '#/intake/' + f.id }, miss ? 'Fill intake' : 'Edit intake'),
          f.status === 'invited' ? h('button', { class: 'btn plain sm', type: 'button', onclick: function (e) { var b = e.target; busy(b, true); ob('obResendInvite', { id: f.id }).then(function (r) { busy(b, false); toast(r.sent ? 'Invite re-sent.' : 'Invite not sent (mail allowlist).'); }).catch(function (er) { busy(b, false); toast(er.message); }); } }, 'Resend invite') : null)));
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
      } }, locked ? 'Save notes' : 'Save terms');
      add(out, [T.dom, err, h('div', { class: 'actions' }, save, h('span', { class: 'hint' }, 'Effective cap now: ' + money(f.capEffective || f.capBase)))]);
      var sub = locked ? (f.agentSignedAt ? 'Locked: ' + f.firstName + ' signed ' + A.fmt(f.agentSignedAt) + '. Notes stay editable.' : 'Locked.')
        : f.status === 'packet_sent' ? 'Editable until ' + (f.firstName || 'the agent') + ' signs. Saving a change rebuilds the packet and emails them the updated version.' : 'Editable until the agent signs.';
      return section('1 · License & terms', sub, out);
    }

    function exhibitCard(f) {
      if (!f.exhibitBDocId) return null;
      return section('Exhibit B (Google Doc)', 'Filled automatically from the terms and the intake each time the packet is built (DRE#, Team Name, split, cap…).',
        h('div', { class: 'toolbar' }, h('a', { class: 'btn ghost sm', href: f.exhibitBUrl, target: '_blank', rel: 'noopener' }, 'Open the latest copy')));
    }

    function packetCard(f) {
      var out = h('div'), info = h('div'), canBuild = ['intake', 'packet_sent'].indexOf(f.status) >= 0 && !f.termsLocked;
      var prev = h('button', { class: 'btn ghost', type: 'button' }, 'Preview packet');
      prev.onclick = function () { busy(prev, true, 'Loading…'); clear(info); packetPreview(f.id, info).then(function () { busy(prev, false); }).catch(function (e) { busy(prev, false); info.appendChild(errBox(e.message)); }); };
      var build = h('button', { class: f.status === 'packet_sent' ? 'btn plain' : 'btn red', type: 'button' }, f.status === 'packet_sent' ? 'Rebuild & resend' : 'Build & send packet now');
      build.onclick = function () {
        if (f.status === 'packet_sent' && !confirm('Rebuild the packet from the current terms and intake? ' + f.firstName + ' gets the updated version; the old unsigned packet is deleted.')) return;
        busy(build, true, 'Building…');
        queuePacket(f.id, function (m) { build.textContent = m; }).then(function () { toast('Packet sent to ' + f.firstName + '.'); reload(f.id); }).catch(function (e) { busy(build, false); info.appendChild(errBox(e.message)); });
      };
      var docs = h('ul', { class: 'obdocs' }, ['Independent Contractor Agreement (C.A.R. ICA)', 'Exhibit B (commission terms)', 'Policies & Procedures acknowledgment', 'IRS Form W-9'].map(function (x) { return h('li', null, x); }));
      if (f.status === 'invited') add(out, [h('p', { class: 'sub' }, 'Sent automatically the moment ' + (f.firstName || 'the agent') + ' submits the intake: one envelope, agent signs first, then you countersign.'), docs]);
      else if (f.status === 'intake') add(out, [h('p', null, 'Intake is in but no packet is out yet (the agent closed the page early, or a build failed).'), docs, h('div', { class: 'toolbar' }, build)]);
      else if (f.status === 'packet_sent') add(out, [h('p', null, (f.agentSignedAt ? f.firstName + ' signed ' + A.fmt(f.agentSignedAt) + '. Your countersignature is next (check your email).' : 'Out for signature since ' + A.fmt(f.packetSentAt) + '. ' + f.firstName + ' signs first, then you.')), docs,
        h('div', { class: 'toolbar' }, prev, h('a', { class: 'btn ghost', href: '#/envelope/' + f.packetEnvelopeId }, 'Open envelope'), canBuild ? build : null)]);
      else add(out, [h('p', null, f.signedAt ? 'Signed by both ' + A.fmt(f.signedAt) + '.' : '—'), f.packetEnvelopeId ? h('a', { class: 'btn ghost', href: '#/envelope/' + f.packetEnvelopeId }, 'Open envelope') : null]);
      out.appendChild(info);
      return section('3 · Agreement packet', null, out);
    }

    function dreCard(f) {
      if (['signed', 'active', 'offboarding', 'terminated'].indexOf(f.status) < 0) return section('5 · DRE affiliation & go live', 'After both signatures.', h('p', { class: 'sub' }, 'Waiting for the packet to be signed.'));
      if (f.status !== 'signed') return section('5 · DRE affiliation & go live', null, h('p', null, 'Confirmed ' + (f.dreConfirmedAt || '') + '. ' + (f.isTest ? 'Test agent: profile and roster publish were a dry run.' : 'Profile published on www.enesmarealty.com/agents and the Agent Hub roster.')));
      var date = inp(today(), { type: 'date' }), out = h('div'), go = h('button', { class: 'btn red', type: 'button' }, f.isTest ? 'Confirm (dry run)' : 'Confirm & publish');
      go.onclick = function () {
        busy(go, true, 'Confirming…');
        ob('obConfirmDre', { id: f.id, date: date.value }).then(function (r) {
          clear(out); var p = r.publish || {};
          add(out, [h('p', { class: 'ok' }, 'Active. ' + (p.dryRun ? 'DRY RUN – would publish “' + p.wouldPublish.name + '” (/agents/profile/?a=' + p.wouldPublish.slug + ') to ' + p.to.join(' and ') + '. Nothing was published.' : 'Published as /agents/profile/?a=' + p.slug + '.') + (r.welcomeSent ? ' Welcome email sent.' : ' Welcome email skipped (allowlist).'))]);
          setTimeout(function () { reload(f.id); }, 2500);
        }).catch(function (e) { busy(go, false); toast(e.message); });
      };
      var due = f.dreDueAt ? new Date(f.dreDueAt) : null;
      add(out, [h('ol', { class: 'obtodo' }, h('li', null, 'In ', h('a', { href: 'https://secure.dre.ca.gov/elicensing/', target: '_blank', rel: 'noopener' }, 'DRE eLicensing'), ', add the affiliation for DRE# ' + (f.dre || '?') + ' under ENESMA (corp DRE# 02452262). Due within 5 days' + (due ? ' (by ' + due.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) + ')' : '') + '.'),
        h('li', null, 'Confirm here. The agent becomes Active, appears on the www and Agent Hub rosters with a profile page, and gets the welcome email with tools and logins.')),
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
        add(out, [h('p', { class: 'sub' }, 'Removes Transaction Center + Agent Hub login (all sessions), E-Sign Gmail token and sessions, Drive shares, and the www + Agent Hub roster listing. Removes the referral credit this agent generated. Transaction coordinators on their open files keep access. No file transfer: the agent can export their files and clients first.'),
          reason, h('div', { class: 'actions' }, go)]);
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
      if (f.isTest) b.push(h('button', { class: 'btn red', type: 'button', onclick: function (e) {
        if (!confirm('Delete this TEST onboarding and its _Test Drive folder?')) return;
        busy(e.target, true); ob('obPurgeTest', { id: f.id }).then(function () { toast('Test onboarding deleted.'); A.go('#/onboarding'); }).catch(function (er) { busy(e.target, false); toast(er.message); });
      } }, 'Delete test record'));
      return b.length ? h('div', { class: 'toolbar obdanger' }, b) : null;
    }

    /* ================= packet (built on the E-Sign server; the browser only finds the Exhibit B labels) ================= */
    async function findText(bytes, needles) {
      var doc = await pdfjsLib.getDocument({ data: bytes.slice(), isEvalSupported: false }).promise, hits = [];
      for (var p = 1; p <= doc.numPages; p++) {
        var page = await doc.getPage(p), vp = page.getViewport({ scale: 1 }), tc = await page.getTextContent();
        tc.items.forEach(function (it) { needles.forEach(function (n) { if (it.str && it.str.indexOf(n) >= 0) hits.push({ needle: n, page: p, x: it.transform[4] / vp.width, y: 1 - it.transform[5] / vp.height, W: vp.width, H: vp.height }); }); });
      }
      return { hits: hits, pages: doc.numPages };
    }
    function sleep(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
    /** prepare → label positions → queue → poll. Resolves with the status (envelopeId, signUrl for the agent). */
    async function queuePacket(id, onMsg) {
      onMsg = onMsg || function () { };
      onMsg('Preparing your documents…');
      var prep = await A.api('obPacketPrepare', { id: id });
      var t = await findText(A.bytesFromB64(prep.pdf), prep.needles || ['Agent Name', 'Enrique Esparza', 'Initials']);
      await A.api('obPacketQueue', { id: id, hits: t.hits });
      onMsg('Building your packet… (usually under a minute)');
      for (var i = 0; i < 90; i++) {
        await sleep(i < 5 ? 2000 : 4000);
        var st = await A.api('obPacketStatus', { id: id });
        if (st.state === 'ready') return st;
        if (st.state === 'error') throw new Error(st.error || 'The packet could not be built.');
      }
      throw new Error('Still building. We will email the signing link as soon as it is ready.');
    }
    /** Page thumbnails with every tab drawn on top (agent = red, broker = gold). */
    async function packetPreview(id, box) {
      var d = await A.api('obPacketPreview', { id: id });
      if (d.none) { box.appendChild(h('p', { class: 'sub' }, 'No packet out right now.')); return; }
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
      var p = r.arg && A.isAdmin() ? ob('obGet', { id: r.arg }) : ob('obMine');
      p.then(function (d) {
        if (!d.file) { clear($app); return $app.appendChild(h('div', { class: 'auth' }, h('div', { class: 'card' }, h('h1', null, 'No onboarding found'), h('p', { class: 'sub' }, 'There is no open onboarding for ' + (S.user && S.user.email) + '. If you were invited with another email, sign in with that one.')))); }
        intakeForm(d.file);
      }).catch(function (e) { A.fatal(e, function () { A.ROUTES.intake(r); }); });
    };
    function intakeForm(f) {
      clear($app);
      var locked = !A.isAdmin() && ['invited', 'intake'].indexOf(f.status) < 0, I = {}, so = f.socials || {};
      function t(k, label, attrs, hint) { I[k] = inp(f[k], Object.assign({ disabled: locked, maxlength: 150 }, attrs || {})); return fld(label, I[k], hint); }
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
        A.readFile(file).then(function (u8) { return ob('obUploadInsurance', { id: f.id, mime: file.type, base64: A.b64FromBytes(u8) }); }).then(function () { proofState.textContent = 'Proof on file ✓ (' + file.name + ')'; f.insProof = true; })
          .catch(function (e) { proofState.textContent = ''; toast(e.message); });
      } });
      var ai = f.autoIns || {};
      add(insBox, [h('p', { class: 'hint' }, 'Required (P&P §9.6, ICA ¶10): at least ' + (ai.baseline || '$100,000 / $300,000') + ' bodily injury and ' + (ai.propertyDamage || '$50,000') + ' property damage, with ' + (ai.additionalInsured || 'ENESMA Realty') + ' named as additional insured. If your carrier can’t add an additional insured, you need a business-use endorsement or a separate policy. Upload the declarations page / endorsement; you’ll be reminded before it renews.'),
        h('div', { class: 'row2' }, t('insCarrier', 'Insurance carrier'), t('insPolicy', 'Policy #')), h('div', { class: 'row2' }, t('insExpires', 'Policy renewal date', { type: 'date' }), fld('Proof of insurance (PDF/JPG/PNG)', up, null)), proofState]);
      var err = h('div');
      function vals() {
        var v = {}; Object.keys(I).forEach(function (k) { v[k] = I[k].value; }); v.drivesClients = drive.v;
        v.socials = {}; Object.keys(S2).forEach(function (k) { if (S2[k].value.trim()) v.socials[k] = S2[k].value.trim(); }); return v;
      }
      function save(submit, b) {
        clear(err); if (submit && !yes.checked && !no.checked) { err.appendChild(errBox('Answer the vehicle question.')); return; }
        busy(b, true, submit ? 'Submitting…' : 'Saving…');
        ob('obSaveIntake', { id: f.id, values: vals(), submit: !!submit }).then(function (d) { busy(b, false); if (submit) done(d.file); else toast('Saved.'); }).catch(function (e) { busy(b, false); err.appendChild(errBox(e.message)); });
      }
      function done(file) {
        clear($app);
        var msg = h('p', { class: 'sub', 'data-k': 'packet-msg' }, 'Preparing your agreement packet…'), acts = h('div', { class: 'obdone-acts' }), spin = h('div', { class: 'obspin' });
        $app.appendChild(h('div', { class: 'done-hero obdone' }, h('h1', null, 'Thank you, ' + file.firstName + '!'),
          h('p', null, 'Your intake is in. Last step: review and sign your agreement packet (Independent Contractor Agreement, Exhibit B, Policies & Procedures acknowledgment and W-9, all in one envelope).'),
          spin, msg, acts, A.isAdmin() ? h('a', { class: 'btn ghost', href: '#/onboarding/' + file.id }, 'Back to the onboarding') : null));
        queuePacket(file.id, function (m) { msg.textContent = m; }).then(function (st) {
          spin.remove();
          msg.textContent = 'Your packet is ready. We also emailed you the signing link.';
          if (st.signUrl) acts.appendChild(h('a', { class: 'btn red big', href: st.signUrl }, 'Review & sign now'));
        }).catch(function (e) { spin.remove(); msg.textContent = ''; acts.appendChild(errBox(e.message + ' The broker has been notified; you will get the signing link by email.')); });
      }
      var sv = h('button', { class: 'btn plain', type: 'button', disabled: locked, onclick: function () { save(false, sv); } }, 'Save draft');
      var sb = h('button', { class: 'btn red', type: 'button', disabled: locked, onclick: function () { save(true, sb); } }, 'Submit intake');
      add($app, [f.isTest ? h('div', { class: 'obtestbar' }, h('b', null, 'TEST onboarding'), ' · filled by the admin; nothing is published.') : null,
        h('div', { class: 'head' }, h('div', null, h('span', { class: 'rule' }), h('h1', null, 'Welcome to ENESMA Realty'), h('p', { class: 'sub' }, 'Onboarding intake for ' + f.name + '. When you submit, your agreement packet (Independent Contractor Agreement, Exhibit B, Policies & Procedures acknowledgment and W-9) opens right here for e-signature.'))),
        locked ? errBox('Your packet is out for signature, so your intake is locked. Contact the broker for changes.') : null,
        section('About you', null, h('div', null, h('div', { class: 'row2' }, fld('Legal first name', inp(f.firstName, { disabled: true })), fld('Legal last name', inp(f.lastName, { disabled: true }))),
          h('div', { class: 'row2' }, t('middleName', 'Middle name'), t('suffix', 'Suffix', { maxlength: 10 })), h('div', { class: 'row2' }, t('phone', 'Mobile phone', { type: 'tel' }), t('birthDate', 'Birth date', { type: 'date' })),
          h('div', { class: 'row2' }, fld('Shirt size', I.shirtSize), h('div')), t('mailingAddress', 'Mailing address'), h('div', { class: 'row3' }, t('mailingCity', 'City'), t('mailingState', 'State', { maxlength: 2 }), t('mailingZip', 'ZIP', { maxlength: 10 })))),
        section('License & MLS', null, h('div', null, h('div', { class: 'row2' }, f.dre ? fld('DRE license #', inp(f.dre, { disabled: true, 'data-k': 'dre-ro' }), 'Entered by your broker. Wrong number? Tell the broker.') : t('dre', 'DRE license #', { inputmode: 'numeric', maxlength: 10 }), fld('License type', I.licenseType)),
          h('div', { class: 'row2' }, t('licenseExp', 'License expiration', { type: 'date' }), t('mlsId', 'MLS ID', null, 'Your CRMLS / MLS agent ID.')),
          h('div', { class: 'row2' }, t('board', 'Board / Association of REALTORS®', { placeholder: 'CVAR' }), t('otherNames', 'Other names used (ICA ¶2)', { placeholder: 'None' })))),
        !f.referredById ? section('Who referred you? (optional)', 'If another ENESMA agent or someone else referred you, tell us so we can thank them.', h('div', { class: 'obrefq' }, t('agentReferral', 'Referred by', { maxlength: 120, placeholder: 'Name (optional)' }))) : null,
        section('Emergency contact', null, h('div', null, h('div', { class: 'row2' }, t('emergencyFirst', 'First name'), t('emergencyLast', 'Last name')), h('div', { class: 'row3' }, t('emergencyRelation', 'Relationship'), t('emergencyPhone', 'Phone', { type: 'tel' }), t('emergencyEmail', 'Email', { type: 'email' })))),
        section('Vehicle & auto insurance', null, h('div', null, h('p', null, h('b', null, 'Will you drive clients or display branded material on your vehicle?')),
          h('div', { class: 'toolbar' }, h('label', { class: 'check' }, yes, ' Yes'), h('label', { class: 'check' }, no, ' No')), insBox)),
        section('Social & website (optional)', 'Shown on your public profile once you’re active. You can change these later in the Agent Hub.', h('div', { class: 'row2 wrap' }, Object.keys(S2).map(function (k) { return fld({ x: 'X', tiktok: 'TikTok', youtube: 'YouTube', linkedin: 'LinkedIn' }[k] || (k[0].toUpperCase() + k.slice(1)), S2[k]); }))),
        h('p', { class: 'hint' }, 'Your W-9 (taxpayer ID) is part of the signing packet; it is not entered here.'), err, h('div', { class: 'actions' }, sb, sv)]);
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
          h('ol', { class: 'obw-next' }, h('li', null, h('b', null, 'DRE affiliation'), ' – the broker files it with the DRE within 5 days.'), h('li', null, h('b', null, 'Welcome email'), ' – your tools, logins and the Agent Hub arrive as soon as it’s confirmed.'), h('li', null, h('b', null, 'Orientation'), ' – book it with the broker within 30 days.')),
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

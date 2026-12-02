/* ENESMA E-Sign · Agent onboarding & offboarding (individual agents). Loaded before app.js; app.js calls window.ES_ONB(ESAPP).
 * Admin:  #/onboarding (list + start), #/onboarding/<id> (plan, Exhibit B, packet, DRE confirm, offboarding)
 * Agent:  #/intake (own file) · Admin can open #/intake/<id> for any file (test files are filled by the admin).
 * Signing page: the Associate-Licensee sees the "Congratulations & Welcome" screen when done (ESAPP.welcome).
 * Data lives in the Transaction Center (owner-only); E-Sign only proxies through action "ob". */
(function () {
  'use strict';
  window.ES_ONB = function (A) {
    var h = A.h, add = A.add, clear = A.clear, S = A.S, toast = A.toast, busy = A.busy, errBox = A.errBox, $app = A.$app;
    function ob(op, data) { return A.api('ob', { op: op, data: data || {} }); }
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
          h('p', { class: 'sub' }, 'Invite → intake → plan & Exhibit B → packet (Broker signs first, then the agent) → DRE affiliation → live on the rosters. Offboarding removes every access.')),
          h('div', { class: 'toolbar', style: { margin: 0 } }, h('button', { class: 'btn red', type: 'button', onclick: function () { startModal(d); } }, 'Start Onboarding'))),
          rows, referralCard(d)]);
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
    function startModal() {
      var st = { test: false };
      var first = inp('', { maxlength: 50, autocomplete: 'off' }), last = inp('', { maxlength: 50 }), email = inp('', { type: 'email', maxlength: 120 }), phone = inp('', { type: 'tel', maxlength: 40 });
      var testCb = h('input', { type: 'checkbox', onchange: function () {
        st.test = testCb.checked;
        if (st.test) { first.value = first.value || 'Enrique'; last.value = 'Esparza (TEST)'; email.value = S.user.email; email.readOnly = true; }
        else { email.readOnly = false; if (last.value === 'Esparza (TEST)') last.value = ''; }
      } });
      var err = h('div'), go = h('button', { class: 'btn red', type: 'button', onclick: submit }, 'Start & Send Invite');
      function submit() {
        clear(err); busy(go, true, 'Starting…');
        ob('obStart', { firstName: first.value, lastName: last.value, email: email.value, phone: phone.value, isTest: st.test }).then(function (d) {
          A.closeModal(); toast(d.file.isTest ? 'Test onboarding started. Invite sent to you only.' : 'Invite sent to ' + d.file.email + '.'); A.go('#/onboarding/' + d.file.id);
        }).catch(function (e) { busy(go, false); err.appendChild(errBox(e.message)); });
      }
      A.openModal('Start Onboarding', h('div', null,
        h('label', { class: 'check obtestcb' }, testCb, h('span', null, h('b', null, 'Test agent'), ' — uses your email (' + S.user.email + '), sends only to you, creates no user, never published. Delete it when done.')),
        h('div', { class: 'row2' }, fld('First name', first), fld('Last name', last)), fld('Email', email, 'Their login for Agent Hub, Transaction Center and E-Sign.'), fld('Mobile phone', phone),
        h('p', { class: 'hint' }, 'They get an email with a link to the intake form. You set the split, cap and referral credit after intake, before anything is sent for signature.'),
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
        h('h1', null, f.name || '(no name)'), h('p', { class: 'sub' }, pill(f.status, f.isTest), ' ', f.email, f.folderUrl ? [' · ', h('a', { href: f.folderUrl, target: '_blank', rel: 'noopener' }, 'Agent folder')] : null)));
      add($app, [A.testBar(), f.isTest ? h('div', { class: 'obtestbar' }, h('b', null, 'TEST onboarding'), ' · separate from your real broker/admin user, roster entry and AgentProfiles. Emails go only to you. Publishing and access removal are dry runs.') : null,
        head, stepper(f), intakeCard(f), planCard(f, d), exhibitCard(f), packetCard(f), dreCard(f), offboardCard(f), dangerCard(f)]);
    }
    function reload(id) { return ob('obGet', { id: id }).then(drawDetail); }
    function kv(rows) { return h('dl', { class: 'obkv' }, rows.filter(function (r) { return r; }).map(function (r) { return [h('dt', null, r[0]), h('dd', null, r[1] || '—')]; })); }

    function intakeCard(f) {
      var miss = !f.intakeSubmittedAt;
      var lic = f.dre ? h('a', { href: 'https://www2.dre.ca.gov/PublicASP/pplinfo.asp?License_id=' + encodeURIComponent(f.dre), target: '_blank', rel: 'noopener' }, 'Look up DRE# ' + f.dre) : 'No DRE# yet';
      var ver = h('input', { type: 'checkbox', checked: !!f.licenseVerifiedAt, onchange: function () { ob('obVerifyLicense', { id: f.id, verified: ver.checked }).then(function () { toast(ver.checked ? 'License marked verified.' : 'Verification cleared.'); }).catch(function (e) { toast(e.message); ver.checked = !ver.checked; }); } });
      return section('1 · Agent intake', miss ? 'Waiting for the agent to submit the intake form.' : 'Submitted ' + A.fmt(f.intakeSubmittedAt), h('div', null,
        kv([['Legal name', f.name], ['Phone', f.phone], ['Mailing address', [f.mailingAddress, f.mailingCity, f.mailingState, f.mailingZip].filter(Boolean).join(', ')],
          ['DRE license', f.dre ? f.dre + ' · ' + (f.licenseType || '?') + ' · exp ' + (f.licenseExp || '?') : ''], ['MLS ID', f.mlsId], ['Board', f.board],
          ['Emergency contact', [f.emergencyFirst, f.emergencyLast].join(' ').trim() + (f.emergencyPhone ? ' · ' + f.emergencyPhone : '')],
          ['Vehicle use', f.drivesClients ? 'Drives clients / branded vehicle · ' + (f.insCarrier || '?') + ' · renews ' + (f.insExpires || '?') + (f.insProof ? ' · proof on file' : ' · NO PROOF') : 'No client driving or branding']]),
        h('div', { class: 'toolbar' }, h('a', { class: 'btn ghost sm', href: '#/intake/' + f.id }, miss ? 'Fill intake' : 'Edit intake'),
          f.status === 'invited' ? h('button', { class: 'btn plain sm', type: 'button', onclick: function (e) { var b = e.target; busy(b, true); ob('obResendInvite', { id: f.id }).then(function (r) { busy(b, false); toast(r.sent ? 'Invite re-sent.' : 'Invite not sent (mail allowlist).'); }).catch(function (er) { busy(b, false); toast(er.message); }); } }, 'Resend invite') : null),
        h('label', { class: 'check' }, ver, h('span', null, 'License verified on the DRE public lookup (', lic, ')'))));
    }

    function planCard(f, d) {
      var locked = ['signed', 'active', 'offboarding', 'terminated'].indexOf(f.status) >= 0;
      var st = { mode: f.planMode || 'standard', tier: f.referralTier || '' };
      var split = inp(f.splitPct, { type: 'number', min: 1, max: 100, step: '0.5', disabled: locked || st.mode === 'standard' });
      var cap = inp(f.capBase, { type: 'number', min: 0, step: 50, disabled: locked });
      var seg = h('div', { class: 'seg' }, [['standard', 'Standard 80/20'], ['manual', 'Manual split %']].map(function (m) {
        return h('button', { type: 'button', class: st.mode === m[0] ? 'on' : '', disabled: locked, onclick: function () { st.mode = m[0]; Array.prototype.forEach.call(seg.children, function (b, i) { b.className = (i === 0) === (st.mode === 'standard') ? 'on' : ''; }); split.disabled = st.mode === 'standard'; if (st.mode === 'standard') split.value = 80; } }, m[1]);
      }));
      var refSel = h('select', { disabled: locked }, h('option', { value: '' }, 'No referring agent'), d.agents.filter(function (a) { return a.id !== f.userId; }).map(function (a) { return h('option', { value: a.id, selected: a.id === f.referredById }, a.name); }));
      var t750 = h('input', { type: 'checkbox', checked: st.tier === '750', disabled: locked }), t1500 = h('input', { type: 'checkbox', checked: st.tier === '1500', disabled: locked });
      t750.onchange = function () { if (t750.checked) t1500.checked = false; }; t1500.onchange = function () { if (t1500.checked) t750.checked = false; };
      var eff = inp(f.effectiveDate || '', { type: 'date' });
      var notes = h('textarea', { rows: 3, maxlength: 2000, placeholder: 'Shown to the agent in the signing email (e.g. special terms you added to the ICA or Exhibit B).' }, f.brokerNotes || '');
      notes.value = f.brokerNotes || '';
      var save = h('button', { class: 'btn', type: 'button', onclick: function () {
        busy(save, true, 'Saving…');
        var p = { id: f.id, effectiveDate: eff.value, brokerNotes: notes.value };
        if (!locked) Object.assign(p, { planMode: st.mode, splitPct: split.value, capBase: cap.value, referredById: refSel.value, referralTier: refSel.value ? (t750.checked ? '750' : t1500.checked ? '1500' : '') : '' });
        ob('obSaveAdmin', p).then(function (r) { toast('Plan saved.' + (f.exhibitBDocId && !locked ? ' Refill Exhibit B to update the split and cap.' : '')); drawDetail({ file: r.file, agents: d.agents }); })
          .catch(function (e) { busy(save, false); toast(e.message); });
      } }, 'Save plan');
      return section('2 · Plan, split & referral credit', locked ? 'Locked: the agreement is signed.' : 'Set before sending. Exhibit B is filled from these values.', h('div', null,
        fld('Commission plan', seg), h('div', { class: 'row2' }, fld('Agent split %', split, 'Brokerage gets the rest.'), fld('Annual cap ($)', cap, 'Default $10,000.')),
        h('div', { class: 'obref' }, fld('Referring agent (cap-reduction incentive)', refSel), h('div', { class: 'obtiers' }, h('label', { class: 'check' }, t750, ' $750 cap reduction'), h('label', { class: 'check' }, t1500, ' $1,500 cap reduction')),
          h('div', { class: 'hint' }, 'The credit is applied to the referring agent’s cap when this agent signs, and removed if this agent is offboarded.')),
        h('div', { class: 'row2' }, fld('Effective date', eff, 'Defaults to the day the packet is sent.'), h('div')), fld('Broker notes', notes),
        h('div', { class: 'actions' }, save, h('span', { class: 'hint' }, 'Effective cap now: ' + money(f.capEffective || f.capBase)))));
    }

    function exhibitCard(f) {
      var out = h('div');
      function run(refill, b) {
        busy(b, true, refill ? 'Refilling…' : 'Creating…');
        ob('obExhibitB', { id: f.id, refill: !!refill }).then(function () { toast(refill ? 'Exhibit B refilled from the plan and intake.' : 'Exhibit B created in the agent’s Agreements folder.'); reload(f.id); })
          .catch(function (e) { busy(b, false); toast(e.message); });
      }
      var make = h('button', { class: 'btn', type: 'button', onclick: function () { run(false, make); } }, 'Create Exhibit B');
      var refill = h('button', { class: 'btn plain', type: 'button', onclick: function () { if (confirm('Replace the agent’s Exhibit B with a fresh copy filled from the plan and intake? Your manual edits to it are lost.')) run(true, refill); } }, 'Refill from plan & intake');
      if (f.exhibitBDocId) add(out, [h('p', null, 'Filled copy in the agent’s Agreements folder. Edit it freely in Google Docs before sending; the packet uses the latest version.'),
        h('div', { class: 'toolbar' }, h('a', { class: 'btn ghost', href: f.exhibitBUrl, target: '_blank', rel: 'noopener' }, 'Open / edit in Google Docs'), ['signed', 'active', 'offboarding', 'terminated'].indexOf(f.status) < 0 ? refill : null)]);
      else add(out, [h('p', { class: 'sub' }, 'Copies the Exhibit B template, fills agent info, DRE/MLS, emergency contact, split and cap.'), make]);
      return section('3 · Exhibit B', null, out);
    }

    function packetCard(f) {
      var out = h('div'), canSend = ['intake', 'invited', 'packet_sent'].indexOf(f.status) >= 0 && f.status !== 'packet_sent';
      if (f.status === 'packet_sent') add(out, [h('p', null, 'Sent ' + A.fmt(f.packetSentAt) + '. Broker signs first, then the agent.'), h('a', { class: 'btn ghost', href: '#/envelope/' + f.packetEnvelopeId }, 'Open envelope')]);
      else if (!canSend) add(out, [h('p', null, f.signedAt ? 'Signed by both ' + A.fmt(f.signedAt) + '.' : '—'), f.packetEnvelopeId ? h('a', { class: 'btn ghost', href: '#/envelope/' + f.packetEnvelopeId }, 'Open envelope') : null]);
      else {
        var st = { pkt: null }, info = h('div'), prev = h('button', { class: 'btn', type: 'button' }, 'Build & preview packet'), send = h('button', { class: 'btn red', type: 'button', disabled: true }, 'Send for signature');
        prev.onclick = function () {
          clear(info); busy(prev, true, 'Building…');
          buildPacket(f).then(function (p) {
            st.pkt = p; busy(prev, false); send.disabled = false;
            var url = URL.createObjectURL(new Blob([p.bytes], { type: 'application/pdf' }));
            add(info, [h('ul', { class: 'obdocs' }, p.parts.map(function (x) { return h('li', null, h('b', null, x.name), ' · ' + x.pages + ' page' + (x.pages > 1 ? 's' : '') + (x.note ? ' · ' + x.note : '')); })),
              h('p', { class: 'hint' }, p.pages + ' pages · ' + p.fields.filter(function (x) { return x.recipient === 'B'; }).length + ' broker fields · ' + p.fields.filter(function (x) { return x.recipient === 'A'; }).length + ' agent fields.'),
              h('a', { class: 'btn ghost sm', href: url, target: '_blank', rel: 'noopener' }, 'Preview PDF'), p.warn.length ? errBox(p.warn.join(' ')) : null]);
          }).catch(function (e) { busy(prev, false); info.appendChild(errBox(e.message)); });
        };
        send.onclick = function () {
          if (!st.pkt) return;
          busy(send, true, 'Sending…');
          var p = st.pkt, msg = 'Welcome to ENESMA Realty! Please review and sign your Independent Contractor Agreement, Exhibit B, Policies & Procedures acknowledgment and W-9.' + (p.data.file.brokerNotes ? '\n\nNotes from the broker: ' + p.data.file.brokerNotes : '');
          A.api('createEnvelope', { obFileId: f.id, name: 'ENESMA Realty Onboarding – ' + f.name + (f.isTest ? ' (TEST)' : ''), subject: (f.isTest ? '[TEST] ' : '') + 'Your ENESMA Realty onboarding packet', message: msg,
            orderMode: 'sequential', pages: p.pages, pdf: A.b64FromBytes(p.bytes), fields: p.fields,
            recipients: [{ key: 'B', name: p.data.broker.name, email: p.data.broker.email, roleLabel: 'Broker', order: 1 }, { key: 'A', name: f.name, email: f.email, roleLabel: 'Associate-Licensee', order: 2 }] })
            .then(function () { toast('Sent. You sign first (check your email), then ' + f.firstName + '.'); reload(f.id); })
            .catch(function (e) { busy(send, false); toast(e.message); });
        };
        add(out, [h('p', { class: 'sub' }, 'ICA (C.A.R. form from your Onboarding templates, agent fields stamped from intake) + Exhibit B + Policies & Procedures acknowledgment + W-9. Order: Broker → Associate-Licensee.'),
          h('div', { class: 'toolbar' }, prev, send), info]);
      }
      return section('4 · Packet', null, out);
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

    /* ================= packet builder (pdf-lib) ================= */
    function stampValue(stamp, key) { key = String(key || '').replace(/^@/, '').trim(); return Object.prototype.hasOwnProperty.call(stamp, key) ? String(stamp[key] || '') : null; }
    function winAnsi(s) { return String(s).replace(/[\u2018\u2019]/g, "'").replace(/[\u201c\u201d]/g, '"').replace(/[\u2013\u2014]/g, '-').replace(/[^\x20-\x7e\u00a0-\u00ff]/g, ''); }
    function drawFit(page, font, text, box, maxSize) {
      text = winAnsi(text); var size = Math.min(maxSize || 10, box.h * 0.8);
      while (size > 5 && font.widthOfTextAtSize(text, size) > box.w - 2) size -= 0.5;
      page.drawText(text, { x: box.x + 1, y: box.y + (box.h - size) / 2 + size * 0.2, size: size, font: font, color: PDFLib.rgb(0, 0, 0.03) });
    }
    function fracBox(page, f) { var W = page.getWidth(), H = page.getHeight(); return { x: f.x * W, y: H - (f.y + f.h) * H, w: f.w * W, h: f.h * H }; }
    async function icaPart(data, templates, font, bold) {
      var t = templates.filter(function (x) { return x.category === 'onboarding' && /\b(ICA|independent contractor)\b/i.test(x.name); })[0];
      if (!t) {
        if (!data.test) throw new Error('Add the C.A.R. Independent Contractor Agreement as an Onboarding template first (Templates → New Onboarding Template, name it “ICA …”, signer roles “Broker” and “Associate-Licensee”). Agent fields: text fields labeled @agent.fullName, @agent.dre, @agent.address … are stamped from intake.');
        var doc = await PDFLib.PDFDocument.create(), pg = doc.addPage([612, 792]), y = 720, sf = await doc.embedFont(PDFLib.StandardFonts.Helvetica), bf = await doc.embedFont(PDFLib.StandardFonts.HelveticaBold);
        pg.drawText('INDEPENDENT CONTRACTOR AGREEMENT – TEST PLACEHOLDER', { x: 54, y: y, size: 14, font: bf, color: PDFLib.rgb(0.6, 0, 0.03) }); y -= 24;
        ['This page stands in for the C.A.R. ICA (form ICA) in TEST onboardings only.', 'The real packet uses the ICA from your Onboarding templates.', '',
          'Broker: ' + data.stamp['broker.name'] + ', ' + data.stamp['broker.address'] + ', ' + data.stamp['broker.cityStateZip'] + ' · ' + data.stamp['broker.phone'],
          'Associate-Licensee: ' + data.stamp['agent.fullName'] + ' · DRE# ' + data.stamp['agent.dre'] + ' · ' + data.stamp['agent.licenseType'],
          'Address: ' + data.stamp['agent.addressFull'], 'Association: ' + data.stamp['broker.association'] + '   Effective: ' + data.stamp['agreement.date'],
          '¶10 Auto insurance: ' + data.stamp['ins.baseline'] + ' / ' + data.stamp['ins.propertyDamage'] + ', broker as additional insured (agents who drive clients or display branding).',
          '¶16 Binding arbitration: Broker and Associate-Licensee initial below.'].forEach(function (s) { pg.drawText(winAnsi(s), { x: 54, y: y, size: 10, font: sf }); y -= 16; });
        pg.drawText('Broker initials', { x: 54, y: 470, size: 9, font: sf }); pg.drawText('Associate-Licensee initials', { x: 300, y: 470, size: 9, font: sf });
        pg.drawText('Broker signature', { x: 54, y: 380, size: 9, font: sf }); pg.drawText('Associate-Licensee signature', { x: 300, y: 380, size: 9, font: sf });
        return { name: 'ICA (TEST placeholder)', note: 'no ICA template yet', bytes: await doc.save(), fields: [
          { recipient: 'B', type: 'initials', page: 1, x: 54 / 612, y: (792 - 505) / 792, w: 0.12, h: 0.035 }, { recipient: 'A', type: 'initials', page: 1, x: 300 / 612, y: (792 - 505) / 792, w: 0.12, h: 0.035 },
          { recipient: 'B', type: 'signature', page: 1, x: 54 / 612, y: (792 - 425) / 792, w: 0.35, h: 0.05 }, { recipient: 'A', type: 'signature', page: 1, x: 300 / 612, y: (792 - 425) / 792, w: 0.35, h: 0.05 },
          { recipient: 'A', type: 'date', page: 1, x: 300 / 612, y: (792 - 440) / 792, w: 0.2, h: 0.022 }, { recipient: 'B', type: 'date', page: 1, x: 54 / 612, y: (792 - 440) / 792, w: 0.2, h: 0.022 }] };
      }
      var full = (await A.api('getTemplate', { id: t.id, withPdf: true })).template;
      var doc2 = await PDFLib.PDFDocument.load(A.bytesFromB64(full.pdf), { ignoreEncryption: true }), helv = await doc2.embedFont(PDFLib.StandardFonts.Helvetica);
      // AcroForm text fields named @key are filled from intake; everything is flattened (Ethica brokerage fields stay as filled).
      try { var form = doc2.getForm(); form.getFields().forEach(function (fl) { var v = stampValue(data.stamp, fl.getName()); if (v !== null && fl.setText) fl.setText(winAnsi(v)); }); form.updateFieldAppearances(helv); form.flatten(); } catch (e) { }
      var roles = full.roles || [], roleMap = {};
      roles.forEach(function (r) { roleMap[r.key] = /broker/i.test(r.label) && !/associate/i.test(r.label) ? 'B' : 'A'; });
      var pages = doc2.getPages(), out = [];
      (full.fields || []).forEach(function (fl) {
        var v = /^@/.test(fl.label || '') ? stampValue(data.stamp, fl.label) : null;
        if (v !== null) { drawFit(pages[fl.page - 1], helv, v, fracBox(pages[fl.page - 1], fl), 10); return; }
        out.push({ recipient: roleMap[fl.recipient] || 'A', type: fl.type, page: fl.page, x: fl.x, y: fl.y, w: fl.w, h: fl.h, required: fl.required, label: fl.label || '' });
      });
      return { name: 'Independent Contractor Agreement (C.A.R. ICA)', bytes: await doc2.save(), fields: out };
    }
    async function findText(bytes, needles) {
      var doc = await pdfjsLib.getDocument({ data: bytes.slice(), isEvalSupported: false }).promise, hits = [];
      for (var p = 1; p <= doc.numPages; p++) {
        var page = await doc.getPage(p), vp = page.getViewport({ scale: 1 }), tc = await page.getTextContent();
        tc.items.forEach(function (it) { needles.forEach(function (n) { if (it.str && it.str.indexOf(n) >= 0) hits.push({ needle: n, page: p, x: it.transform[4] / vp.width, y: 1 - it.transform[5] / vp.height, W: vp.width, H: vp.height }); }); });
      }
      return { hits: hits, pages: doc.numPages };
    }
    async function exhibitPart(f) {
      var d = await ob('obExhibitB', { id: f.id, pdf: true }), bytes = A.bytesFromB64(d.pdf), t = await findText(bytes, ['Agent Name', 'Enrique Esparza', 'Initials']), fields = [], warn = [];
      function sigAbove(hit, who) {
        var lineY = hit.y - 34 / hit.H;   // the signature lines sit ~24 pt above the label row
        fields.push({ recipient: who, type: 'signature', page: hit.page, x: 0.14, y: Math.max(0, lineY - 6 / hit.H), w: 0.38, h: 30 / hit.H });
        fields.push({ recipient: who, type: 'date', page: hit.page, x: 0.6, y: Math.max(0, lineY + 6 / hit.H), w: 0.25, h: 18 / hit.H });
      }
      var ag = t.hits.filter(function (x) { return x.needle === 'Agent Name'; }).pop(), br = t.hits.filter(function (x) { return x.needle === 'Enrique Esparza'; }).pop();
      if (ag) sigAbove(ag, 'A'); else warn.push('Exhibit B: “Agent Name” line not found; agent signature placed at the end.');
      if (br) sigAbove(br, 'B'); else warn.push('Exhibit B: broker signature line not found.');
      if (!ag) fields.push({ recipient: 'A', type: 'signature', page: t.pages, x: 0.14, y: 0.8, w: 0.38, h: 0.04 });
      if (!br) fields.push({ recipient: 'B', type: 'signature', page: t.pages, x: 0.14, y: 0.88, w: 0.38, h: 0.04 });
      t.hits.filter(function (x) { return x.needle === 'Initials'; }).forEach(function (x) { fields.push({ recipient: 'A', type: 'initials', page: x.page, x: Math.min(0.9, x.x + 48 / x.W), y: x.y - 16 / x.H, w: 0.09, h: 20 / x.H, required: true }); });
      return { name: 'Exhibit B', bytes: bytes, fields: fields, warn: warn };
    }
    async function ackPart(data) {
      var doc = await PDFLib.PDFDocument.create(), pg = doc.addPage([612, 792]), sf = await doc.embedFont(PDFLib.StandardFonts.Helvetica), bf = await doc.embedFont(PDFLib.StandardFonts.HelveticaBold);
      var y = 724, gold = PDFLib.rgb(0.835, 0.745, 0.53);
      pg.drawRectangle({ x: 0, y: 770, width: 612, height: 22, color: PDFLib.rgb(0, 0, 0.03) }); pg.drawRectangle({ x: 0, y: 767, width: 612, height: 3, color: gold });
      pg.drawText('ENESMA REALTY', { x: 54, y: 776, size: 10, font: bf, color: PDFLib.rgb(0.98, 0.98, 0.98) });
      pg.drawText('Policies & Procedures Manual – Acknowledgment of Receipt', { x: 54, y: y, size: 15, font: bf }); y -= 30;
      function para(s, size) {
        var words = winAnsi(s).split(' '), line = ''; size = size || 10.5;
        words.forEach(function (w) { var t = line ? line + ' ' + w : w; if (sf.widthOfTextAtSize(t, size) > 504) { pg.drawText(line, { x: 54, y: y, size: size, font: sf }); y -= size + 5; line = w; } else line = t; });
        if (line) { pg.drawText(line, { x: 54, y: y, size: size, font: sf }); y -= size + 5; } y -= 6;
      }
      para('I, ' + data.stamp['agent.fullName'] + ' (DRE# ' + data.stamp['agent.dre'] + '), acknowledge that I received access to the ENESMA Realty Policies & Procedures Manual (2026 edition) and its updates in the Agent Hub, that I have read it or will read it before conducting any licensed activity, and that I agree to follow it as a condition of my Independent Contractor Agreement with ' + data.stamp['broker.name'] + '.');
      para('In particular I understand that:');
      ['I submit every transaction document to the Transaction Center within 48 hours (Manual §4).', 'I do not perform property management or business opportunity brokerage through ENESMA Realty (§4.5).',
        'If I drive clients or display branded material on a vehicle, I carry at least ' + data.stamp['ins.baseline'] + ' / ' + data.stamp['ins.propertyDamage'] + ' auto liability with ENESMA Realty as additional insured, give proof before doing so and at every renewal; all other business driving meets the California minimum (§9.6).',
        'I complete broker orientation within 30 days of my effective date; ENESMA Realty provides E&O coverage (§2).', 'Either party may end the affiliation at any time in writing; my access ends and the DRE is notified (§6.8).',
        'The Manual may be updated; updates are announced in the Agent Hub and bind me from their effective date.'].forEach(function (s) { para('-  ' + s, 10); });
      y = Math.min(y, 300);
      pg.drawLine({ start: { x: 54, y: y - 40 }, end: { x: 330, y: y - 40 }, thickness: 0.7 }); pg.drawLine({ start: { x: 380, y: y - 40 }, end: { x: 558, y: y - 40 }, thickness: 0.7 });
      pg.drawText('Associate-Licensee signature', { x: 54, y: y - 52, size: 9, font: sf }); pg.drawText('Date', { x: 380, y: y - 52, size: 9, font: sf });
      pg.drawText(winAnsi(data.stamp['agent.fullName']), { x: 54, y: y - 66, size: 10, font: bf });
      return { name: 'Policies & Procedures acknowledgment', bytes: await doc.save(), fields: [
        { recipient: 'A', type: 'signature', page: 1, x: 54 / 612, y: (792 - (y - 40) - 30) / 792, w: 270 / 612, h: 30 / 792 },
        { recipient: 'A', type: 'date', page: 1, x: 380 / 612, y: (792 - (y - 40) - 18) / 792, w: 170 / 612, h: 18 / 792 }] };
    }
    async function w9Part(data) {
      var src = new Uint8Array(await (await fetch('assets/onboarding/fw9.pdf', { cache: 'force-cache' })).arrayBuffer());
      var full = await PDFLib.PDFDocument.load(src), doc = await PDFLib.PDFDocument.create(), helv = await full.embedFont(PDFLib.StandardFonts.Helvetica);
      var form = full.getForm();
      function set(name, v) { try { form.getTextField(name).setText(winAnsi(v || '')); } catch (e) { } }
      set('topmostSubform[0].Page1[0].f1_01[0]', data.stamp['agent.fullName']);
      set('topmostSubform[0].Page1[0].Address_ReadOrder[0].f1_07[0]', data.stamp['agent.address']);
      set('topmostSubform[0].Page1[0].Address_ReadOrder[0].f1_08[0]', data.stamp['agent.cityStateZip']);
      try { form.updateFieldAppearances(helv); } catch (e) { }
      form.flatten();
      var copied = await doc.copyPages(full, [0]); doc.addPage(copied[0]);
      function R(x1, y1, x2, y2) { return { x: x1 / 612, y: (792 - y2) / 792, w: (x2 - x1) / 612, h: (y2 - y1) / 792 }; }
      var F = [
        Object.assign({ recipient: 'A', type: 'text', page: 1, required: false, label: 'Business name (optional)' }, R(59, 636, 576, 650)),
        Object.assign({ recipient: 'A', type: 'checkbox', page: 1, required: false, label: 'Individual/sole proprietor' }, R(72, 603, 82, 613)),
        Object.assign({ recipient: 'A', type: 'checkbox', page: 1, required: false, label: 'LLC' }, R(72, 589, 82, 599)),
        Object.assign({ recipient: 'A', type: 'text', page: 1, required: false, label: 'LLC tax class (C, S or P)' }, R(418, 589, 446, 600)),
        Object.assign({ recipient: 'A', type: 'checkbox', page: 1, required: false, label: 'S corporation' }, R(251, 603, 261, 613)),
        Object.assign({ recipient: 'A', type: 'checkbox', page: 1, required: false, label: 'C corporation' }, R(179, 603, 189, 613)),
        Object.assign({ recipient: 'A', type: 'text', page: 1, required: false, label: 'SSN (or leave blank and give EIN)' }, R(418, 398, 576, 418)),
        Object.assign({ recipient: 'A', type: 'text', page: 1, required: false, label: 'EIN' }, R(418, 350, 576, 370)),
        Object.assign({ recipient: 'A', type: 'signature', page: 1 }, R(112, 192, 370, 214)),
        Object.assign({ recipient: 'A', type: 'date', page: 1 }, R(410, 194, 560, 208))];
      return { name: 'IRS Form W-9 (Rev. March 2024)', bytes: await doc.save(), fields: F };
    }
    async function buildPacket(f) {
      var data = await ob('obPacketData', { id: f.id }), tl = await A.api('listTemplates');
      var doc = await PDFLib.PDFDocument.create(), font = await doc.embedFont(PDFLib.StandardFonts.Helvetica), bold = await doc.embedFont(PDFLib.StandardFonts.HelveticaBold);
      var parts = [await icaPart(data, tl.templates || [], font, bold), await exhibitPart(f), await ackPart(data), await w9Part(data)];
      var fields = [], warn = [], offset = 0;
      for (var i = 0; i < parts.length; i++) {
        var src = await PDFLib.PDFDocument.load(parts[i].bytes, { ignoreEncryption: true }), idx = src.getPageIndices(), cp = await doc.copyPages(src, idx);
        cp.forEach(function (p) { doc.addPage(p); });
        parts[i].fields.forEach(function (x) { fields.push(Object.assign({}, x, { page: x.page + offset })); });
        parts[i].pages = idx.length; offset += idx.length; (parts[i].warn || []).forEach(function (w) { warn.push(w); });
      }
      if (!fields.some(function (x) { return x.recipient === 'B' && x.type === 'signature'; })) throw new Error('The packet has no broker signature field.');
      var bytes = await doc.save();
      return { bytes: bytes, pages: offset, fields: fields, parts: parts.map(function (p) { return { name: p.name, pages: p.pages, note: p.note }; }), warn: warn, data: data };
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
        clear($app); $app.appendChild(h('div', { class: 'done-hero' }, h('h1', null, 'Thank you, ' + file.firstName + '!'), h('p', { class: 'sub' }, 'Your intake is in. The broker reviews it and sends your agreement packet for e-signature. Watch your email.'),
          A.isAdmin() ? h('a', { class: 'btn', href: '#/onboarding/' + file.id }, 'Back to the onboarding') : null));
      }
      var sv = h('button', { class: 'btn plain', type: 'button', disabled: locked, onclick: function () { save(false, sv); } }, 'Save draft');
      var sb = h('button', { class: 'btn red', type: 'button', disabled: locked, onclick: function () { save(true, sb); } }, 'Submit intake');
      add($app, [f.isTest ? h('div', { class: 'obtestbar' }, h('b', null, 'TEST onboarding'), ' · filled by the admin; nothing is published.') : null,
        h('div', { class: 'head' }, h('div', null, h('span', { class: 'rule' }), h('h1', null, 'Welcome to ENESMA Realty'), h('p', { class: 'sub' }, 'Onboarding intake for ' + f.name + '. Your Independent Contractor Agreement, Exhibit B, Policies & Procedures acknowledgment and W-9 are prepared from these answers.'))),
        locked ? errBox('Your packet is out for signature, so your intake is locked. Contact the broker for changes.') : null,
        section('About you', null, h('div', null, h('div', { class: 'row2' }, fld('Legal first name', inp(f.firstName, { disabled: true })), fld('Legal last name', inp(f.lastName, { disabled: true }))),
          h('div', { class: 'row2' }, t('middleName', 'Middle name'), t('suffix', 'Suffix', { maxlength: 10 })), h('div', { class: 'row2' }, t('phone', 'Mobile phone', { type: 'tel' }), t('birthDate', 'Birth date', { type: 'date' })),
          h('div', { class: 'row2' }, fld('Shirt size', I.shirtSize), h('div')), t('mailingAddress', 'Mailing address'), h('div', { class: 'row3' }, t('mailingCity', 'City'), t('mailingState', 'State', { maxlength: 2 }), t('mailingZip', 'ZIP', { maxlength: 10 })))),
        section('License & MLS', null, h('div', null, h('div', { class: 'row2' }, t('dre', 'DRE license #', { inputmode: 'numeric', maxlength: 9 }), fld('License type', I.licenseType)),
          h('div', { class: 'row2' }, t('licenseExp', 'License expiration', { type: 'date' }), t('mlsId', 'MLS ID', null, 'Your CRMLS / MLS agent ID.')),
          h('div', { class: 'row2' }, t('board', 'Board / Association of REALTORS®', { placeholder: 'CVAR' }), t('otherNames', 'Other names used (ICA ¶2)', { placeholder: 'None' })))),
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
          h('div', { class: 'obw-acts' }, X.completed ? [dl, dc] : h('p', { class: 'obw-small' }, 'A fully signed copy is emailed to you with the Certificate of Completion.')))));
    };
  };
})();

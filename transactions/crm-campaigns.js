/* Email campaigns: each agent's own holiday, drip, and monthly sequences. */
(function () {
  'use strict';
  function A() { return window.TCApp; }
  function L() { return window.TCCampLogic; }
  function h(v) { return A().h(v); }
  function qs(s, r) { return A().qs(s, r); }
  function qsa(s, r) { return A().qsa(s, r); }
  var MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  var TYPES = { holiday: 'Holiday', drip: 'Drip', recurring: 'Monthly' };

  function shell(body) {
    A().page('crm', '<div class="camp"><a class="link cback" href="#/crm">← All Clients</a>' + body + '</div>');
  }
  function route(hs) {
    if (!A().canCrm()) { location.hash = '#/'; return; }
    A().loading('crm');
    var edit = String(hs || '').match(/^\/crm\/campaigns\/c\/([A-Za-z0-9_-]+)/);
    if (edit) return editor(edit[1]);
    if (/\/crm\/campaigns\/new$/.test(hs)) return editor('');
    return list();
  }
  function fail(e) {
    if (/unknown action/i.test(e && e.message || '')) {
      shell('<div class="top"><h1>Campaigns</h1></div><div class="card gb"><div class="uempty">Email campaigns turn on after the script update. Nothing is enrolled until that update is deployed.</div></div>');
      return;
    }
    A().failView('crm', e);
  }
  function whenLabel(s, type) {
    if (type === 'drip') return (s.delayDays || 0) + ' day' + ((s.delayDays || 0) === 1 ? '' : 's') + (s.anchor === 'previous' ? ' after the previous email' : ' after enrollment');
    if (type === 'recurring') return 'Day ' + (s.dayOfMonth || 1) + ' of each month';
    if (s.whenKind === 'float') return (L() && L().FLOATS[s.floatKey]) || s.floatKey || 'Holiday';
    if (s.whenKind === 'once') return s.onceDate || 'One time';
    if (s.month && s.day) return MONTHS[(s.month || 1) - 1] + ' ' + s.day;
    return 'Date';
  }
  function nextLabel(c) {
    if (c.waiting) return 'Waiting for your approval';
    if (!c.nextAt) return c.enrolled ? 'No send scheduled' : 'No one enrolled yet';
    var p = /^(\d{4})-(\d{2})-(\d{2})$/.exec(c.nextAt);
    if (!p) return c.nextAt;
    return 'Next ' + MONTHS[+p[2] - 1] + ' ' + (+p[3]) + ', ' + p[1];
  }

  function list() {
    A().api('crmCampaignBoot', {}).then(function (d) {
      var rows = d.campaigns || [], tpls = d.templates || [];
      var mine = rows.filter(function (c) { return c.mine || c.ownerId === d.me; });
      var others = rows.filter(function (c) { return !c.mine && c.ownerId !== d.me; });
      shell('<div class="top"><div><h1>Campaigns</h1>' + (A().crmWsBar ? A().crmWsBar() : '') + '<p class="sub">Holiday, open house, and nurturing email for your own clients. Holidays is added to every new contact in their primary language. Open Houses and Nurturing are added by hand. An email opt-out removes someone from all of them.</p></div>' +
        '<div class="cact"><a class="btn" href="#/crm/campaigns/new">New campaign</a><button type="button" class="ub" id="ccTick">Check due emails</button></div></div>' +
        (d.queued ? '<div class="card gb camp-wait"><b>' + d.queued + '</b> email' + (d.queued === 1 ? '' : 's') + ' waiting for approval. Open the campaign to review them.</div>' : '') +
        '<h2 class="csub">Your campaigns</h2><div class="camp-list" id="ccMine">' + (mine.length ? mine.map(function (c) { return card(c, false); }).join('') : '<div class="card gb"><div class="uempty">No campaigns yet.</div></div>') + '</div>' +
        (others.length ? '<h2 class="csub">Other agents</h2><div class="camp-list">' + others.map(function (c) { return card(c, false); }).join('') + '</div>' : '') +
        (tpls.length ? '<h2 class="csub">Brokerage templates</h2><p class="cmuted">Copy one to make your own. The eight starters are already on your account.</p><div class="camp-list">' + tpls.map(function (c) { return card(c, true); }).join('') + '</div>' : ''));
      if (A().wireCrmWs) A().wireCrmWs(list);
      qsa('[data-pause]').forEach(function (b) {
        b.onclick = function () {
          A().api('crmCampaignPause', { id: b.getAttribute('data-pause'), status: b.getAttribute('data-st') === 'paused' ? 'active' : 'paused' }).then(function () { list(); }).catch(function (e) { A().toast(e.message, 1); });
        };
      });
      qsa('[data-del]').forEach(function (b) {
        b.onclick = function () {
          A().confirmModal('Delete campaign?', 'People are removed from this campaign. Sent emails stay in their notes.', 'Delete', function () {
            return A().api('crmCampaignDelete', { id: b.getAttribute('data-del') }).then(function () { list(); });
          });
        };
      });
      qsa('[data-copy]').forEach(function (b) {
        b.onclick = function () {
          b.disabled = true;
          A().api('crmCampaignCopy', { id: b.getAttribute('data-copy') }).then(function (r) { location.hash = '#/crm/campaigns/c/' + r.campaign.id; }).catch(function (e) { b.disabled = false; A().toast(e.message, 1); });
        };
      });
      var tick = qs('#ccTick');
      if (tick) tick.onclick = function () {
        tick.disabled = true;
        A().api('crmCampaignTick', {}).then(function (r) {
          A().toast((r.sent || 0) + ' sent' + (r.queued ? ', ' + r.queued + ' waiting for approval' : '') + '.');
          list();
        }).catch(function (e) { tick.disabled = false; A().toast(e.message, 1); });
      };
    }).catch(fail);
  }
  function card(c, tpl) {
    var meta = (TYPES[c.type] || c.type) + (c.lang === 'es' ? ' · Spanish' : c.lang === 'en' ? ' · English' : '') + (c.requireApproval ? ' · Approval required' : '') + (c.autoNew ? ' · New contacts' : '');
    return '<article class="card gb camp-card"><div><b>' + h(c.name) + '</b><small>' + h(meta) + (c.status === 'paused' ? ' · Paused' : '') + (c.ownerName && A().isAdmin() && !c.mine ? ' · ' + h(c.ownerName) : '') + '</small>' +
      (tpl ? '' : '<p class="camp-stat"><span><b>' + h(c.enrolled) + '</b> enrolled</span><span><b>' + h(c.sends) + '</b> sent</span><span>' + h(nextLabel(c)) + '</span></p>') +
      '</div><div class="cact">' + (tpl ? '<button type="button" class="btn" data-copy="' + h(c.id) + '">Copy</button>' : '<a class="btn" href="#/crm/campaigns/c/' + h(c.id) + '">Edit</a><button type="button" class="ub" data-pause="' + h(c.id) + '" data-st="' + h(c.status) + '">' + (c.status === 'paused' ? 'Resume' : 'Pause') + '</button><button type="button" class="link" data-del="' + h(c.id) + '">Delete</button>') + '</div></article>';
  }

  function blankStep(type) {
    if (type === 'drip') return { delayDays: 0, anchor: 'enroll', subject: '', body: '', subjectEs: '', bodyEs: '', imageUrl: '', imageAlt: '', whenKind: 'fixed', month: 1, day: 1, floatKey: '', onceDate: '', dayOfMonth: 1 };
    if (type === 'recurring') return { dayOfMonth: 1, subject: '', body: '', subjectEs: '', bodyEs: '', imageUrl: '', imageAlt: '', whenKind: 'fixed', month: 1, day: 1, floatKey: '', onceDate: '', delayDays: 0, anchor: 'enroll' };
    return { whenKind: 'fixed', month: 12, day: 25, floatKey: 'easter', onceDate: '', subject: '', body: '', subjectEs: '', bodyEs: '', imageUrl: '', imageAlt: '', delayDays: 0, anchor: 'enroll', dayOfMonth: 1 };
  }
  function editor(id) {
    var load = id ? A().api('crmCampaignGet', { id: id }) : Promise.resolve({ campaign: { name: '', type: 'drip', lang: '', autoNew: false, requireApproval: false, stopOnReply: false, stopOnClosed: false, status: 'active' }, steps: [blankStep('drip'), blankStep('drip'), blankStep('drip')], queue: [] });
    load.then(function (pack) { draw(pack); }).catch(fail);
  }
  function draw(pack) {
    var c = pack.campaign || {}, steps = (pack.steps && pack.steps.length ? pack.steps : [blankStep(c.type || 'drip')]).map(function (s) { return Object.assign({}, s); });
    var type = c.type || 'drip';
    var me = (A().S && A().S.user) || {};
    var myEmail = me.email || me.username || '';
    shell('<div class="top"><div><h1>' + (c.id ? h(c.name) : 'New campaign') + '</h1><p class="sub">Each step is one email to one person, from your connected mailbox, with the same merge fields as Email All.</p></div></div>' +
      '<div id="ce"></div><form id="cfC" class="card gb camp-edit" novalidate>' +
      '<div class="fgrid"><div class="f w2"><label for="ccN">Name</label><input id="ccN" maxlength="80" value="' + h(c.name || '') + '"></div>' +
      '<div class="f"><label>Type</label><div class="seg" id="ccTy">' + ['holiday', 'drip', 'recurring'].map(function (t) { return '<button type="button" data-ty="' + t + '"' + (type === t ? ' class="on"' : '') + '>' + TYPES[t] + '</button>'; }).join('') + '</div></div>' +
      '<div class="f"><label for="ccL">Language for auto-enroll</label><select id="ccL"><option value=""' + (!c.lang ? ' selected' : '') + '>Any</option><option value="en"' + (c.lang === 'en' ? ' selected' : '') + '>English (includes no language set)</option><option value="es"' + (c.lang === 'es' ? ' selected' : '') + '>Spanish only</option></select></div></div>' +
      '<div class="camp-flags"><label><input type="checkbox" id="ccNew"' + (c.autoNew ? ' checked' : '') + '> Add every new contact</label>' +
      '<label><input type="checkbox" id="ccAp"' + (c.requireApproval ? ' checked' : '') + '> Require my approval before each send</label>' +
      '<label><input type="checkbox" id="ccRe"' + (c.stopOnReply ? ' checked' : '') + '> Stop this drip when the contact replies</label>' +
      '<label><input type="checkbox" id="ccCl"' + (c.stopOnClosed ? ' checked' : '') + '> Stop this drip when status is Closed or Inactive</label></div>' +
      '<div class="f camp-test"><label for="ccTestTo">Send test to</label><input id="ccTestTo" type="email" value="' + h(myEmail) + '"><p class="cmuted">A test goes only to this address, with [TEST] on the subject. It does not enroll anyone and does not email CRM contacts.</p></div>' +
      '<div id="ccSteps"></div><button type="button" class="ub" id="ccAdd">Add email</button>' +
      '<div class="camp-queue" id="ccQ"></div>' +
      '<div class="actions"><button class="btn" id="ccSave" type="submit">Save</button></div></form>');
    function paint() {
      qs('#ccSteps').innerHTML = steps.map(function (s, i) {
        return '<section class="camp-step" data-i="' + i + '"><div class="camp-h"><b>Email ' + (i + 1) + '</b><span>' + h(whenLabel(s, type)) + '</span><button type="button" class="link" data-rm="' + i + '">Remove</button></div>' +
          '<div class="camp-when">' + whenFields(s, i) + '</div>' +
          '<div class="f"><label for="csS' + i + '">Subject</label><input id="csS' + i + '" data-f="subject" maxlength="200" value="' + h(s.subject || '') + '"></div>' +
          '<div class="f"><label for="csB' + i + '">Message</label><textarea id="csB' + i + '" data-f="body" rows="5">' + h(s.body || '') + '</textarea>' + chips() + '</div>' +
          '<div class="f"><label for="csImg' + i + '">Image address</label><input id="csImg' + i + '" data-f="imageUrl" maxlength="500" placeholder="https://" value="' + h(s.imageUrl || '') + '"></div>' +
          '<div class="f"><label for="csAlt' + i + '">Image description</label><input id="csAlt' + i + '" data-f="imageAlt" maxlength="160" value="' + h(s.imageAlt || '') + '"></div>' +
          (s.imageUrl && /^https:\/\//i.test(s.imageUrl) ? '<img class="camp-prev" src="' + h(s.imageUrl) + '" alt="' + h(s.imageAlt || '') + '">' : '') +
          '<div class="camp-testrow"><button type="button" class="ub" data-test="' + i + '">Send test</button></div>' +
          '<details class="camp-es"><summary>Spanish version of this email</summary><div class="f"><label for="csSe' + i + '">Spanish subject</label><input id="csSe' + i + '" data-f="subjectEs" maxlength="200" value="' + h(s.subjectEs || '') + '"></div><div class="f"><label for="csBe' + i + '">Spanish message</label><textarea id="csBe' + i + '" data-f="bodyEs" rows="4">' + h(s.bodyEs || '') + '</textarea></div><p class="cmuted">Used only when the contact’s primary language is Spanish and this version is filled in. The Spanish starter campaigns already send Spanish copy as the main message.</p></details></section>';
      }).join('');
      qsa('[data-rm]').forEach(function (b) {
        b.onclick = function () { read(); if (steps.length === 1) { A().toast('A campaign needs at least one email.', 1); return; } steps.splice(+b.getAttribute('data-rm'), 1); paint(); };
      });
      qsa('.camp-step').forEach(function (box) { wireChips(box, qs('[data-f="body"]', box)); });
      var q = pack.queue || [];
      qs('#ccQ').innerHTML = q.length ? '<h3 class="csub">Waiting for approval</h3>' + q.map(function (r) { return '<label class="camp-q"><input type="checkbox" data-qid="' + h(r.id) + '" checked> ' + h(r.name || 'Contact') + ' · ' + h(r.subject || '') + '</label>'; }).join('') + '<button type="button" class="btn" id="ccOk">Approve and send</button>' : '';
      var ok = qs('#ccOk');
      if (ok) ok.onclick = function () {
        var ids = qsa('[data-qid]').filter(function (x) { return x.checked; }).map(function (x) { return x.getAttribute('data-qid'); });
        ok.disabled = true;
        A().api('crmCampaignApprove', { ids: ids }).then(function (r) {
          var left = r.remaining || 0;
          A().toast((r.sent || 0) + ' sent' + (left ? '. ' + left + ' approved emails will go out on the next runs.' : '.'));
          editor(c.id);
        }).catch(function (e) { ok.disabled = false; A().toast(e.message, 1); });
      };
      qsa('[data-test]').forEach(function (b) {
        b.onclick = function () {
          read();
          var s = steps[+b.getAttribute('data-test')];
          if (!s) return;
          var to = qs('#ccTestTo').value.trim();
          b.disabled = true;
          A().api('crmCampaignSendTest', { to: to, subject: s.subject, body: s.body, imageUrl: s.imageUrl || '', imageAlt: s.imageAlt || '' }).then(function (r) {
            b.disabled = false;
            A().toast('Test sent to ' + (r.to || to) + '.');
          }).catch(function (e) { b.disabled = false; A().toast(e.message, 1); });
        };
      });
      qsa('[data-f="imageUrl"]').forEach(function (el) {
        el.onchange = function () { read(); paint(); };
      });
    }
    function whenFields(s, i) {
      if (type === 'drip') return '<label>Days <input type="number" min="0" max="365" data-f="delayDays" value="' + h(s.delayDays || 0) + '"></label><label><select data-f="anchor"><option value="enroll"' + (s.anchor !== 'previous' ? ' selected' : '') + '>After the contact is enrolled</option><option value="previous"' + (s.anchor === 'previous' ? ' selected' : '') + '>After the previous email</option></select></label>';
      if (type === 'recurring') return '<label>Day of the month <input type="number" min="1" max="31" data-f="dayOfMonth" value="' + h(s.dayOfMonth || 1) + '"></label>';
      var floats = L() ? L().FLOATS : {};
      return '<label><select data-f="whenKind"><option value="fixed"' + (s.whenKind !== 'float' && s.whenKind !== 'once' ? ' selected' : '') + '>Same date every year</option><option value="float"' + (s.whenKind === 'float' ? ' selected' : '') + '>Floating holiday</option><option value="once"' + (s.whenKind === 'once' ? ' selected' : '') + '>One time</option></select></label>' +
        '<label>Month <select data-f="month">' + MONTHS.map(function (m, n) { return '<option value="' + (n + 1) + '"' + ((s.month || 1) === n + 1 ? ' selected' : '') + '>' + m + '</option>'; }).join('') + '</select></label>' +
        '<label>Day <input type="number" min="1" max="31" data-f="day" value="' + h(s.day || 1) + '"></label>' +
        '<label>Holiday <select data-f="floatKey">' + Object.keys(floats).map(function (k) { return '<option value="' + k + '"' + (s.floatKey === k ? ' selected' : '') + '>' + h(floats[k]) + '</option>'; }).join('') + '</select></label>' +
        '<label>Date <input type="date" data-f="onceDate" value="' + h(s.onceDate || '') + '"></label>';
    }
    function read() {
      qsa('.camp-step').forEach(function (box) {
        var i = +box.getAttribute('data-i'), s = steps[i]; if (!s) return;
        qsa('[data-f]', box).forEach(function (el) {
          var k = el.getAttribute('data-f');
          s[k] = el.type === 'number' ? parseInt(el.value, 10) || 0 : el.value;
        });
      });
    }
    paint();
    qsa('#ccTy [data-ty]').forEach(function (b) {
      b.onclick = function () { read(); type = b.getAttribute('data-ty'); qsa('#ccTy button').forEach(function (x) { x.classList.toggle('on', x === b); }); paint(); };
    });
    qs('#ccAdd').onclick = function () { read(); steps.push(blankStep(type)); paint(); };
    qs('#cfC').onsubmit = function (e) {
      e.preventDefault(); read();
      var btn = qs('#ccSave'); btn.disabled = true;
      A().api('crmCampaignSave', {
        id: c.id, name: qs('#ccN').value, type: type, lang: qs('#ccL').value, autoNew: qs('#ccNew').checked,
        requireApproval: qs('#ccAp').checked, stopOnReply: qs('#ccRe').checked, stopOnClosed: qs('#ccCl').checked, status: c.status || 'active', steps: steps
      }).then(function (r) { A().toast('Saved.'); location.hash = '#/crm/campaigns/c/' + r.campaign.id; if (c.id) editor(r.campaign.id); }).catch(function (err) { btn.disabled = false; qs('#ce').innerHTML = '<div class="err">' + h(err.message) + '</div>'; });
    };
  }
  function chips() {
    return '<div class="msg-tools">' + ['first_name', 'last_name', 'full_name', 'agent_name', 'agent_phone', 'property_address', 'city'].map(function (k) {
      var lab = { first_name: 'First name', last_name: 'Last name', full_name: 'Full name', agent_name: 'Your name', agent_phone: 'Your phone', property_address: 'Address', city: 'City' }[k];
      return '<button type="button" class="msg-chip" data-key="' + k + '">' + lab + '</button>';
    }).join('') + '</div>';
  }
  function wireChips(box, el) {
    qsa('[data-key]', box).forEach(function (b) {
      b.onclick = function () {
        if (!el) return;
        var token = '{{' + b.getAttribute('data-key') + '}}';
        var s = el.selectionStart == null ? el.value.length : el.selectionStart;
        var e = el.selectionEnd == null ? s : el.selectionEnd;
        el.value = el.value.slice(0, s) + token + el.value.slice(e);
        try { el.setSelectionRange(s + token.length, s + token.length); } catch (err) { }
        el.focus();
      };
    });
  }
  function bulkAdd(ids, done) {
    A().api('crmBoot', A().isAdmin() ? { agentId: A().S.user.id } : {}).then(function (d) {
      var me = A().S.user.id;
      var camps = (d.emailCampaigns || []).filter(function (c) { return c.ownerId === me; });
      if (!camps.length) { A().toast('No campaigns yet.', 1); return; }
      var m = A().modal('<h2>Add to campaign</h2><p class="sub">' + ids.length + ' selected. Opted-out contacts are left out.</p><div class="campicks">' +
        camps.map(function (c) { return '<label><input type="radio" name="ccB" value="' + h(c.id) + '"> <span>' + h(c.name) + '</span></label>'; }).join('') +
        '</div><div id="ccBe"></div><div class="actions"><button class="btn" id="ccGo" type="button">Add</button></div>');
      qs('#ccGo', m).onclick = function () {
        var pick = qs('input[name="ccB"]:checked', m);
        if (!pick) { qs('#ccBe', m).innerHTML = '<div class="err">Choose a campaign.</div>'; return; }
        this.disabled = true;
        A().api('crmCampaignEnroll', { campaignId: pick.value, clientIds: ids, on: true }).then(function (r) {
          m.close(); A().toast(r.added + ' updated' + (r.skipped ? ', ' + r.skipped + ' left out' : '') + '.');
          A().S.crm = null; if (done) done();
        }).catch(function (e) { qs('#ccGo', m).disabled = false; qs('#ccBe', m).innerHTML = '<div class="err">' + h(e.message) + '</div>'; });
      };
    }).catch(function (e) { A().toast(e.message, 1); });
  }
  window.TCCamp = { route: route, bulkAdd: bulkAdd };
})();

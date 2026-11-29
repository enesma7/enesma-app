/* CRM messaging. Stays on the CRM tab. The mail relay is never shown. */
(function () {
  'use strict';
  function A() { return window.TCApp; }
  function L() { return window.TCMsgLogic; }
  function h(v) { return A().h(v); }
  function qs(s, r) { return A().qs(s, r); }
  function qsa(s, r) { return A().qsa(s, r); }
  var boot = null, off = false, poll = null, bootP = null, packs = {}, packP = {};

  function stop() { if (poll) { clearInterval(poll); poll = null; } }
  function ready() {
    if (boot || off) return Promise.resolve(boot);
    if (A().S && A().S.msgApi === false) { off = true; return Promise.resolve(null); }
    if (bootP) return bootP;
    bootP = A().api('msgBoot', {}).then(function (d) { boot = d; off = false; bootP = null; return d; }).catch(function (e) {
      bootP = null;
      if (/unknown action/i.test(e.message || '')) { off = true; boot = null; return null; }
      throw e;
    });
    return bootP;
  }
  function info(label, text) {
    return '<button type="button" class="msg-i" aria-expanded="false" aria-label="' + h(label) + '">i</button><span class="msg-pop" hidden>' + h(text) + '</span>';
  }
  document.addEventListener('click', function (e) {
    var b = e.target && e.target.closest ? e.target.closest('.msg-i') : null;
    if (!b) return;
    var pop = b.nextElementSibling;
    if (!pop) return;
    var open = pop.hasAttribute('hidden');
    pop.toggleAttribute('hidden', !open);
    b.setAttribute('aria-expanded', open ? 'true' : 'false');
  });
  function phase(name) { return !!(boot && boot.phases && boot.phases[name]); }
  /* Mailbox send is offered only when the office relay is set up and this agent's mailbox is saved and On. */
  function mailboxOn() { return !!(boot && phase('email') && boot.relayConfigured && boot.connectors && boot.connectors.email && boot.connectors.email.enabled); }
  function twilioOn() { return !!(boot && phase('twilio') && boot.connectors && boot.connectors.twilio && boot.connectors.twilio.enabled); }
  function reboot() { boot = null; bootP = null; off = false; return ready(); }
  function nameOf(c) { return A().cName(c); }
  function chip(k, label) { return '<button type="button" class="msg-chip" data-key="' + k + '">' + h(label) + '</button>'; }
  function chips() { return '<div class="msg-tools">' + chip('first_name', 'First name') + chip('last_name', 'Last name') + chip('full_name', 'Full name') + chip('company', 'Company') + '</div>'; }
  function openNative(url) {
    var opened = null;
    try { opened = window.open(url); } catch (e) { opened = null; }
    if (!opened) location.href = url;
  }
  function insertAt(el, token) {
    var s = el.selectionStart == null ? el.value.length : el.selectionStart, e = el.selectionEnd == null ? s : el.selectionEnd;
    el.value = el.value.slice(0, s) + token + el.value.slice(e);
    var n = s + token.length;
    try { el.setSelectionRange(n, n); } catch (err) { }
    el.focus();
  }
  function wireChips(root, el, onchange) {
    qsa('[data-key]', root).forEach(function (b) {
      b.onclick = function () {
        var k = b.getAttribute('data-key');
        if (!k || k === 'null') return;
        insertAt(el, '{{' + k + '}}');
        if (onchange) onchange();
      };
    });
  }
  function nav(tab) {
    return '<div class="msg-switch" role="tablist">' +
      [['', 'Campaigns'], ['templates', 'Templates']].map(function (x) {
        var on = tab === x[0];
        return '<a role="tab" aria-selected="' + on + '" class="' + (on ? 'btn' : 'ub') + '" href="#/crm/messages' + (x[0] ? '/' + x[0] : '') + '">' + x[1] + '</a>';
      }).join('') + '</div>';
  }
  function statusWord(s) {
    return { user_confirmed_sent: 'Sent from your phone', sent: 'Accepted', delivered: 'Delivered', failed: 'Failed', skipped: 'Skipped', canceled: 'Canceled', pending: 'Waiting', send_initiated: 'Sending', prepared: 'Ready', received: 'Received' }[s] || s || '';
  }

  function clientPack(id) {
    if (packs[id]) return Promise.resolve(packs[id]);
    if (packP[id]) return packP[id];
    packP[id] = A().api('msgClient', { clientId: id }).then(function (d) {
      packs[id] = d; delete packP[id]; return d;
    }, function (e) { delete packP[id]; throw e; });
    return packP[id];
  }
  function prefetch(id) {
    var p = ready();
    if (id) clientPack(id);
    return p;
  }
  function rememberLog(id, channel, subject, body, status) {
    var p = packs[id]; if (!p) return;
    p.logs = p.logs || [];
    p.logs.push({ channel: channel, subject: subject || '', body: body || '', status: status || 'user_confirmed_sent', sentAt: new Date().toISOString() });
  }
  function noteLine(text) {
    var feed = qs('#cnotes'); if (!feed || !text) return;
    var empty = qs('.uempty', feed); if (empty) empty.remove();
    var row = document.createElement('div'); row.className = 'ev';
    row.innerHTML = '<small>Just now</small><div class="ntext">' + h(text) + '</div>';
    feed.insertBefore(row, feed.firstChild);
  }
  function bubble(box, channel, subject, body, how) {
    var thread = qs('.msg-thread', box);
    if (!thread) {
      var empty = qs('.msg-empty', box); if (empty) empty.remove();
      thread = document.createElement('div'); thread.className = 'msg-thread';
      box.querySelector('.msg-board').appendChild(thread);
    }
    var wrap = document.createElement('div'); wrap.className = 'msg-row';
    wrap.innerHTML = '<div class="msg-bub">' + (subject ? '<b>' + h(subject) + '</b>' : '') + '<p>' + h(body) + '</p></div>';
    thread.appendChild(wrap);
    var meta = document.createElement('div'); meta.className = 'msg-meta';
    meta.textContent = (channel === 'email' ? 'Email' : 'Text') + ' · ' + (how || 'Sent from your phone') + ' · Just now';
    thread.appendChild(meta);
  }
    function mountClient(c) {
    var box = qs('#msgMount'); if (!box) return;
    var canSend = c.ownerId === A().S.user.id;
    function show(d) { drawFull(box, c, d, canSend && d.canSend); }
    if (packs[c.id] && boot) { show(packs[c.id]); return; }
    if (!qs('.msg-skel', box)) box.innerHTML = '<div class="card gb msg-board"><div class="msg-head"><h3>Messages</h3></div><div class="msg-skel" aria-hidden="true"><i></i><i></i><i></i></div></div>';
    ready().then(function () {
      if (!boot) return drawLocal(box, c, canSend);
      return clientPack(c.id).then(show);
    }).catch(function (e) { box.innerHTML = '<div class="err">' + h(e.message) + '</div>'; });
  }
  function drawLocal(box, c, canSend) {
    box.innerHTML = '<div class="card gb msg-board"><div class="msg-head"><h3>Messages</h3>' + info('About messages', 'History is saved after the script update. You can still open Messages or Mail on this phone.') + '</div>' +
      (canSend ? composeHtml(c, null, true) : '') + '<div class="uempty msg-empty">No saved messages yet.</div></div>';
    if (canSend) wireCompose(box, c, null, true);
  }
  function composeHtml(c, extra, local) {
    extra = extra || {};
    var smsOn = local || phase('native') || (phase('twilio') && boot && boot.connectors.twilio && boot.connectors.twilio.enabled);
    var emOn = local || phase('native') || mailboxOn();
    if (!smsOn && !emOn) return '';
    var ch = smsOn ? 'sms' : 'email';
    var tpl = '';
    if (!local && boot && boot.templates) {
      var mine = boot.templates.filter(function (t) { return t.channel === ch; });
      if (mine.length) tpl = '<div class="f"><label for="msgTpl">Template</label><select id="msgTpl"><option value="">Choose</option>' + mine.map(function (t) { return '<option value="' + h(t.id) + '">' + h(t.name) + '</option>'; }).join('') + '</select></div>';
    }
    return '<form class="msg-compose" id="msgForm" data-ch="' + ch + '"><div>' +
      '<div class="msg-tools" style="margin-bottom:10px"><div class="seg" role="group" aria-label="Channel">' +
      (smsOn ? '<button type="button" data-ch="sms" class="' + (ch === 'sms' ? 'on' : '') + '">Text</button>' : '') +
      (emOn ? '<button type="button" data-ch="email" class="' + (ch === 'email' ? 'on' : '') + '">Email</button>' : '') +
      '</div><span class="pill p-pend" id="msgVia"></span></div>' +
      tpl +
      '<div class="f" id="msgSubWrap"><label for="msgSub">Subject</label><input id="msgSub" maxlength="200"></div>' +
      '<div class="f"><label for="msgBody">Message</label><textarea id="msgBody" maxlength="5000"></textarea></div>' +
      chips() +
      '<label class="msg-perm" id="msgPerm"><input type="checkbox" id="msgOk"> Permission ' + info('Permission', 'A marketing text or email needs a yes on file. One personal message still needs your confirmation that you have permission.') + '</label>' +
      '<div class="msg-dock" id="msgDock"><button class="btn" id="msgGo" type="button">Open Messages</button><button class="ub" id="msgAlt" type="button" hidden></button></div><div id="msgErr"></div></div>' +
      '<div><div class="msg-live" id="msgLive"><small>Preview</small><div class="bub" id="msgPrev"></div><div class="msg-metrics" id="msgMet"></div></div></div></form>';
  }
  function methods(ch) {
    var out = [];
    if (ch === 'email' && mailboxOn()) out.push(['email_connector', boot.connectors.email.sender || 'Mailbox']);
    if (ch === 'sms' && twilioOn()) out.push(['twilio_byo', 'Twilio']);
    if (phase('native') || !boot) out.push(ch === 'sms' ? ['native_device', 'Phone'] : ['native_device', 'Mail app']);
    return out.length ? out : [['native_device', ch === 'sms' ? 'Phone' : 'Mail app']];
  }
  function goLabel(ch, via) { return via === 'native_device' ? (ch === 'sms' ? 'Open Messages' : 'Open Mail') : 'Send'; }
  function wireCompose(box, c, pack, local) {
    var form = qs('#msgForm', box); if (!form) return;
    var ch = form.getAttribute('data-ch'), via = methods(ch)[0][0], armed = false;
    function extra() { return (pack && pack.extra) || {}; }
    function opted(chName) {
      var x = extra();
      return chName === 'sms' ? !!x.smsOptOut : !!x.emailOptOut;
    }
    function paint() {
      var fields = L().person(c, extra());
      var body = L().fill(qs('#msgBody', box).value, fields, {});
      var sub = L().fill(qs('#msgSub', box).value, fields, {});
      var blocked = opted(ch);
      var text = blocked ? ('Opted out of ' + (ch === 'sms' ? 'text' : 'email')) : ((ch === 'email' && sub.text ? sub.text + '\n\n' : '') + (body.text || 'Your message appears here.'));
      qs('#msgPrev', box).textContent = text;
      var g = L().gsm(body.text);
      qs('#msgMet', box).textContent = blocked ? '' : (ch === 'sms' ? (g.chars + ' characters · ' + g.encoding + ' · ' + g.segments + (g.segments === 1 ? ' segment' : ' segments')) : (via === 'email_connector' ? 'From ' + boot.connectors.email.sender + ' · Unsubscribe link added' : 'Opens your mail app'));
      qs('#msgSubWrap', box).style.display = ch === 'email' ? '' : 'none';
      var need = (ch === 'sms' ? extra().smsConsent : extra().emailConsent) !== 'yes';
      qs('#msgPerm', box).style.display = (!local && need && !blocked) ? 'flex' : 'none';
      var opts = methods(ch);
      via = opts.some(function (o) { return o[0] === via; }) ? via : opts[0][0];
      qs('#msgVia', box).textContent = opts.filter(function (o) { return o[0] === via; })[0][1];
      qs('#msgVia', box).style.display = opts.length > 1 && !blocked ? '' : 'none';
      var go = qs('#msgGo', box);
      go.disabled = !!blocked;
      go.textContent = blocked ? 'Opted out' : (armed ? 'I sent it' : goLabel(ch, via));
      var alt = qs('#msgAlt', box), other = opts.filter(function (o) { return o[0] !== via; })[0];
      if (alt) {
        alt.hidden = !!(blocked || armed || !other);
        alt.textContent = other ? goLabel(ch, other[0]) : '';
        alt.setAttribute('data-via', other ? other[0] : '');
      }
      qsa('.seg button', form).forEach(function (b) {
        var offCh = opted(b.getAttribute('data-ch'));
        b.disabled = offCh;
        b.classList.toggle('on', b.getAttribute('data-ch') === ch && !offCh);
      });
      var ht = qs('#cText'), he = qs('#cEmail');
      if (ht) { ht.disabled = opted('sms'); ht.title = opted('sms') ? 'Opted out of text' : 'Text'; }
      if (he) { he.disabled = opted('email'); he.title = opted('email') ? 'Opted out of email' : 'Email'; }
    }
    qsa('.seg button', form).forEach(function (b) {
      b.onclick = function () { ch = b.getAttribute('data-ch'); form.setAttribute('data-ch', ch); armed = false; via = methods(ch)[0][0]; qsa('.seg button', form).forEach(function (x) { x.classList.toggle('on', x === b); }); paint(); };
    });
    qs('#msgVia', box).onclick = function () {
      var opts = methods(ch), i = opts.findIndex(function (o) { return o[0] === via; });
      via = opts[(i + 1) % opts.length][0]; armed = false; paint();
    };
    var altBtn = qs('#msgAlt', box);
    if (altBtn) altBtn.onclick = function () {
      var v = altBtn.getAttribute('data-via'); if (!v) return;
      via = v; armed = false; paint(); qs('#msgGo', box).click();
    };
    qs('#msgBody', box).addEventListener('input', function () { armed = false; paint(); });
    qs('#msgSub', box).addEventListener('input', paint);
    wireChips(form, qs('#msgBody', box), function () { armed = false; paint(); });
    qs('#msgGo', box).onclick = function () {
      var goBtn = qs('#msgGo', box);
      if (goBtn.disabled || opted(ch)) return;
      var err = qs('#msgErr', box);
      var fields = L().person(c, extra());
      var body = L().fill(qs('#msgBody', box).value, fields, {});
      var sub = L().fill(qs('#msgSub', box).value, fields, {});
      if (!body.ok || (ch === 'email' && qs('#msgSub', box).value && !sub.ok)) { err.innerHTML = '<div class="err">Fill every blank. Empty company needs text in the message or a company on the client.</div>'; return; }
      if (!body.text.trim() || body.text.indexOf('{{') >= 0) { err.innerHTML = '<div class="err">Write a message first.</div>'; return; }
      if (!local && qs('#msgPerm', box).style.display !== 'none' && !qs('#msgOk', box).checked) { err.innerHTML = '<div class="err">Confirm permission first.</div>'; return; }
      err.innerHTML = '';
      if (via === 'native_device') {
        if (!armed) {
          var link = ch === 'sms' ? L().smsLink(c.phone, body.text) : L().mailLink(c.email, sub.text, body.text);
          if (!link) { err.innerHTML = '<div class="err">' + (ch === 'sms' ? 'Add a mobile number first.' : 'Add an email address first.') + '</div>'; return; }
          openNative(link);
          if (local) { A().toast(ch === 'sms' ? 'Messages opened.' : 'Mail opened.'); return; }
          armed = true; paint();
          if (!qs('#msgNo', box)) {
            qs('#msgDock', box).insertAdjacentHTML('beforeend', '<button class="ub" id="msgNo" type="button">Not sent</button>');
            qs('#msgNo', box).onclick = function () { armed = false; qs('#msgNo', box).remove(); paint(); };
          }
          return;
        }
        goBtn.disabled = true;
        noteLine((ch === 'email' ? 'Email' : 'Text') + ' sent\n' + body.text.slice(0, 240));
        bubble(box, ch, sub.text, body.text);
        A().api('msgLog', { clientId: c.id, channel: ch, body: qs('#msgBody', box).value, subject: sub.text, confirmed: true }).then(function () {
          rememberLog(c.id, ch, sub.text, body.text);
          A().toast('Saved.'); qs('#msgBody', box).value = ''; armed = false; via = methods(ch)[0][0]; var no = qs('#msgNo', box); if (no) no.remove(); paint();
        }).catch(function (e) { goBtn.disabled = false; err.innerHTML = '<div class="err">' + h(e.message) + '</div>'; });
        return;
      }
      if (ch === 'email' && !String(c.email || '').trim()) { err.innerHTML = '<div class="err">Add an email address first.</div>'; return; }
      if (ch === 'email' && !sub.text.trim()) { err.innerHTML = '<div class="err">Add a subject first.</div>'; return; }
      goBtn.disabled = true; goBtn.textContent = 'Sending…';
      var action = via === 'twilio_byo' ? 'msgSendTwilio' : 'msgSendEmail';
      A().api(action, { clientId: c.id, body: qs('#msgBody', box).value, subject: qs('#msgSub', box).value, confirmed: true }).then(function () {
        noteLine((ch === 'email' ? 'Email sent' + (sub.text ? ': ' + sub.text.slice(0, 80) : '') : 'Text sent') + '\n' + body.text.slice(0, 240));
        bubble(box, ch, sub.text, body.text, 'Sent');
        rememberLog(c.id, ch, sub.text, body.text, 'sent');
        A().toast('Sent.'); qs('#msgBody', box).value = ''; qs('#msgSub', box).value = ''; goBtn.disabled = false; paint();
      }).catch(function (e) { goBtn.disabled = false; paint(); err.innerHTML = '<div class="err">' + h(e.message) + '</div>'; });
    };
    var tplSel = qs('#msgTpl', box);
    if (tplSel) tplSel.onchange = function () {
      var t = (boot.templates || []).filter(function (x) { return x.id === tplSel.value; })[0];
      if (!t) return;
      qs('#msgBody', box).value = t.body || '';
      if (t.subject && qs('#msgSub', box)) qs('#msgSub', box).value = t.subject;
      armed = false; paint();
    };
    paint();
  }
  function thread(logs, extra) {
    var bits = [];
    if (extra && extra.smsOptOut) bits.push('<div class="msg-sys">Opted out of text</div>');
    if (extra && extra.emailOptOut) bits.push('<div class="msg-sys">Opted out of email</div>');
    if (!logs.length && !bits.length) return '<div class="uempty msg-empty">No messages yet.</div>';
    logs.forEach(function (n) {
      var fail = n.status === 'failed', inb = n.status === 'received';
      bits.push('<div class="msg-row' + (inb ? ' msg-in' : '') + '"><div class="msg-bub' + (fail ? ' msg-fail' : '') + '">' + (n.subject ? '<b>' + h(n.subject) + '</b>' : '') + '<p>' + h(n.body) + '</p></div></div><div class="msg-meta' + (inb ? ' msg-in' : '') + '">' + h(n.channel === 'email' ? 'Email' : 'Text') + ' · ' + h(statusWord(n.status)) + ' · ' + h(A().fmtTs(n.sentAt || n.createdAt)) + (n.error ? ' · ' + h(n.error) : '') + '</div>');
    });
    return '<div class="msg-thread">' + bits.join('') + '</div>';
  }
  function consentHtml(x) {
    function sel(id, val) {
      return '<select id="' + id + '">' + ['unknown', 'yes', 'no'].map(function (v) { return '<option value="' + v + '"' + (v === (val || 'unknown') ? ' selected' : '') + '>' + (v === 'unknown' ? 'Unknown' : v === 'yes' ? 'Yes' : 'No') + '</option>'; }).join('') + '</select>';
    }
    return '<div class="msg-consent"><div class="f"><label for="msgCo">Company</label><input id="msgCo" maxlength="80" value="' + h(x.company || '') + '"></div>' +
      '<div class="f"><label for="msgCs">Text consent ' + info('Text consent', 'Yes means they agreed to receive texts. Unknown is not a yes. Bulk texts skip anyone who is not Yes.') + '</label>' + sel('msgCs', x.smsConsent) + '</div>' +
      '<div class="f"><label for="msgCe">Email consent ' + info('Email consent', 'Yes means they agreed to receive email. Bulk email skips anyone who is not Yes.') + '</label>' + sel('msgCe', x.emailConsent) + '</div>' +
      '<div class="msg-checks"><label><input type="checkbox" id="msgOs"' + (x.smsOptOut ? ' checked' : '') + '> Opt out text</label><label><input type="checkbox" id="msgOe"' + (x.emailOptOut ? ' checked' : '') + '> Opt out email</label></div></div>';
  }
  function drawFull(box, c, pack, canSend) {
    var x = pack.extra || {};
    box.innerHTML = '<div class="card gb msg-board"><div class="msg-head"><h3>Messages</h3>' + info('About messages', 'The gold card is the message they will see. Saved history is the list under it. Delivered appears only when Twilio reports it.') + '</div>' +
      (canSend ? consentHtml(x) : '') + (canSend ? composeHtml(c, x, false) : '') + thread(pack.logs || [], x) + '</div>';
    if (canSend) {
      wireCompose(box, c, pack, false);
      function save() {
        if (pack) {
          pack.extra = pack.extra || {};
          pack.extra.company = qs('#msgCo').value;
          pack.extra.smsConsent = qs('#msgCs').value;
          pack.extra.emailConsent = qs('#msgCe').value;
          pack.extra.smsOptOut = qs('#msgOs').checked;
          pack.extra.emailOptOut = qs('#msgOe').checked;
        }
        wireCompose(box, c, pack, false);
        A().api('msgSaveClient', { clientId: c.id, extra: { company: qs('#msgCo').value, smsConsent: qs('#msgCs').value, emailConsent: qs('#msgCe').value, smsOptOut: qs('#msgOs').checked, emailOptOut: qs('#msgOe').checked } })
          .then(function (d) { if (pack) pack.extra = d.extra; A().toast('Saved.'); wireCompose(box, c, pack, false); })
          .catch(function (e) { A().toast(e.message, 1); });
      }
      ['#msgCo', '#msgCs', '#msgCe', '#msgOs', '#msgOe'].forEach(function (id) { var el = qs(id); if (el) el.onchange = save; });
    }
  }

  function shell(tab, body) {
    A().page('crm', '<div class="msg"><a class="link cback" href="#/crm">← All Clients</a><div class="msg-hero"><div><h1>Messaging</h1></div>' + nav(tab) + '</div>' + body + '</div>');
  }
  function route(hs) {
    stop();
    if (!A().canCrm()) { location.hash = '#/'; return; }
    if (hs.indexOf('/connections') >= 0) { location.replace('#/connections'); return; }
    A().loading('crm');
    ready().then(function () {
      if (hs.indexOf('/templates') >= 0) return templates();
      if (hs.indexOf('/connections') >= 0) { location.replace('#/connections'); return; }
      var send = hs.match(/\/s\/([A-Za-z0-9_-]+)/);
      if (send) return sender(send[1]);
      var edit = hs.match(/\/c\/([A-Za-z0-9_-]+)/);
      if (edit) return builder(edit[1]);
      if (/\/new$/.test(hs)) return builder('');
      return campaigns();
    }).catch(function (e) { A().failView('crm', e); });
  }
  function campaigns() {
    if (!boot && !off) return reboot().then(campaigns).catch(function (e) { A().failView('crm', e); });
    if (!boot) return shell('', '<div class="card gb"><div class="uempty">Open a client and use Text or Email. Campaigns appear here after the script update.</div></div>');
    var rows = (boot.campaigns || []).slice().sort(function (a, b) { return String(b.createdAt).localeCompare(String(a.createdAt)); });
    shell('', (phase('bulk') ? '<div class="cact"><a class="btn" href="#/crm/messages/new">New campaign</a></div>' : '') +
      (rows.length ? '<div class="msg-list">' + rows.map(function (c) {
        var pct = c.total ? Math.round(100 * c.done / c.total) : 0;
        return '<a class="card gb msg-card" href="#/crm/messages/s/' + h(c.id) + '"><div><b>' + h(c.name) + '</b><small>' + h(c.channel === 'email' ? 'Email' : 'Text') + ' · ' + h(c.status) + '</small><div class="msg-bar" aria-hidden="true"><i style="width:' + pct + '%"></i></div></div><div class="msg-metrics">' + h(c.done) + ' of ' + h(c.total) + '</div></a>';
      }).join('') + '</div>' : '<div class="card gb"><div class="uempty">No campaigns yet.</div></div>'));
  }
  function templates() {
    if (!boot) return ready().then(function () { if (boot) templates(); else campaigns(); });
    if (!phase('bulk')) return campaigns();
    var rows = boot.templates || [];
    shell('templates', '<div class="cact"><button class="btn" id="mtNew">New template</button></div><div class="msg-list" id="mtList">' +
      (rows.length ? rows.map(function (t) { return '<div class="card gb msg-card"><div><b>' + h(t.name) + '</b><small>' + h(t.channel === 'email' ? 'Email' : 'Text') + '</small></div><div class="cact"><button class="ub" data-id="' + h(t.id) + '">Edit</button><button class="link" data-del="' + h(t.id) + '">Delete</button></div></div>'; }).join('') : '<div class="card gb"><div class="uempty">No templates yet.</div></div>') + '</div>');
    function edit(t) {
      t = t || { channel: 'sms', name: '', subject: '', body: '' };
      var m = A().modal('<h2>' + (t.id ? 'Edit template' : 'New template') + '</h2><div id="te"></div><div class="f"><label>Channel</label><div class="seg"><button type="button" data-c="sms" class="' + (t.channel !== 'email' ? 'on' : '') + '">Text</button><button type="button" data-c="email" class="' + (t.channel === 'email' ? 'on' : '') + '">Email</button></div></div><div class="f"><label for="tn">Name</label><input id="tn" maxlength="60" value="' + h(t.name) + '"></div><div class="f" id="tsw"><label for="ts">Subject</label><input id="ts" maxlength="200" value="' + h(t.subject || '') + '"></div><div class="f"><label for="tb">Message</label><textarea id="tb">' + h(t.body || '') + '</textarea></div>' + chips() + '<div class="msg-live"><small>Preview</small><div class="bub" id="tpv"></div></div><div class="actions"><button class="btn" id="tsave">Save</button></div>', true);
      var ch = t.channel === 'email' ? 'email' : 'sms';
      function sample() {
        var list = (A().S.crm && A().S.crm.clients) || [];
        var c = list.filter(function (x) { return x.ownerId === A().S.user.id; })[0] || list[0];
        return c ? L().person(c, {}) : { first_name: 'Alex', last_name: 'Rivera', full_name: 'Alex Rivera', company: 'ENESMA' };
      }
      function showPrev() {
        var filled = L().fill(qs('#tb', m).value, sample(), {});
        qs('#tpv', m).textContent = filled.text || 'Your message appears here.';
      }
      function sync() { qs('#tsw', m).style.display = ch === 'email' ? '' : 'none'; showPrev(); }
      sync();
      qsa('[data-c]', m).forEach(function (b) { b.onclick = function () { ch = b.getAttribute('data-c'); qsa('.seg button', m).forEach(function (x) { x.classList.toggle('on', x === b); }); sync(); }; });
      wireChips(m, qs('#tb', m), showPrev);
      qs('#tb', m).addEventListener('input', showPrev);
      qs('#tsave', m).onclick = function () {
        A().api('msgSaveTemplate', { id: t.id, channel: ch, name: qs('#tn', m).value, subject: qs('#ts', m).value, body: qs('#tb', m).value }).then(function (r) {
          boot.templates = boot.templates || [];
          var i = -1; boot.templates.forEach(function (x, n) { if (x.id === r.template.id) i = n; });
          if (i >= 0) boot.templates[i] = r.template; else boot.templates.push(r.template);
          m.close(); A().toast('Saved.'); templates();
        }).catch(function (e) { qs('#te', m).innerHTML = '<div class="err">' + h(e.message) + '</div>'; });
      };
    }
    var nw = qs('#mtNew'); if (nw) nw.onclick = function () { edit(null); };
    qsa('[data-id]').forEach(function (b) { b.onclick = function () { edit(rows.filter(function (t) { return t.id === b.getAttribute('data-id'); })[0]); }; });
    qsa('[data-del]').forEach(function (b) { b.onclick = function () { var id = b.getAttribute('data-del'); A().api('msgDeleteTemplate', { id: id }).then(function () { boot.templates = (boot.templates || []).filter(function (t) { return t.id !== id; }); templates(); }); }; });
  }
  /* One place for every connection: user menu → Connections (#/connections). */
  function connShell(body) {
    A().page('connections', '<div class="msg"><div class="msg-hero"><div><h1>Connections</h1></div></div>' + body + '</div>');
  }
  function calCard() {
    return '<div class="card gb msg-sec" id="calC"><h2>Calendar ' + info('Calendar', 'A private link that puts your open follow-ups in Google, Apple or Outlook calendar.') + '</h2><p class="msg-metrics" id="calS">Checking…</p><div class="actions"><button class="btn" type="button" id="calOpen">Calendar feed</button></div></div>';
  }
  function wireCal() {
    var me = A().S.user || {};
    var crmP = A().S.crm ? Promise.resolve(A().S.crm) : A().api('crmBoot', A().isAdmin() ? { agentId: me.id } : {});
    crmP.then(function (d) {
      var st = qs('#calS'); if (st) st.textContent = d && d.feed && d.feed.active ? 'On' : 'Off';
      var b = qs('#calOpen'); if (b) b.onclick = function () { A().feedModal(d); };
    }).catch(function (e) { var st = qs('#calS'); if (st) st.textContent = e.message; });
  }
  function connectionsPage() {
    stop();
    if (!A().canCrm()) { location.hash = '#/'; return; }
    A().loading('connections');
    ready().then(function () { connections(); }).catch(function () { off = true; connections(); });
  }
  function connections() {
    if (!boot && !off) return reboot().then(connections).catch(function (e) { A().failView('connections', e); });
    if (!boot) { connShell('<div class="msg-grid2">' + calCard() + '</div>'); wireCal(); return; }
    var tw = boot.connectors.twilio || {}, em = boot.connectors.email || {};
    var emSaved = !!(em.id && em.sender), twSaved = !!tw.id;
    var emState = emSaved ? ((em.enabled ? 'Connected · ' : 'Off · ') + em.sender + (em.enabled && em.verifiedAt ? ' · Tested' : '')) : 'Not connected';
    var twState = twSaved ? ((tw.enabled ? 'Connected · ' : 'Off · ') + (tw.sender || 'Messaging Service')) : 'Not connected';
    function hideIf(x) { return x ? ' style="display:none"' : ''; }
    function reLink(id, x) { return x ? '<div class="msg-fromname" id="' + id + 'W"><button type="button" class="link" id="' + id + '">Reconnect</button></div>' : ''; }
    var me = A().S.user || {}, myName = String(me.name || ((me.firstName || '') + ' ' + (me.lastName || ''))).trim();
    var emName = (em.config && em.config.fromName) || myName;
    var prov = Object.keys(boot.providers || L().PROVIDERS);
    connShell('<div class="msg-grid2">' + calCard() +
      (phase('twilio') ? '<form class="card gb msg-sec" id="twF"><h2>Twilio ' + info('Twilio', 'Optional. Uses your own Twilio account and stays off until you turn it on. ENESMA is not billed.') + '</h2><p class="msg-metrics">' + h(twState) + '</p>' + reLink('twRe', twSaved) +
      '<details class="msg-how"><summary>Setup steps</summary><ol>' +
      '<li><b>Account</b> Create or sign in to your <a href="https://www.twilio.com/try-twilio" target="_blank" rel="noopener">Twilio account</a>.</li>' +
      '<li><b>Number</b> Buy a local number in Twilio.</li>' +
      '<li><b>A2P 10DLC</b> Register your brand and campaign in Twilio. Carriers can block texts until it is approved, usually a few days. Twilio charges small fees.</li>' +
      '<li><b>Connect</b> Paste your Account SID, Auth Token, and number here. Check Registered once approved.</li>' +
      '<li><b>Replies</b> Save, then copy the Reply link below. In Twilio open your number → Messaging → A message comes in → Webhook, HTTP POST → paste → Save. Replies then show in client history.</li>' +
      '</ol></details>' +
      (boot.twilioHook ? '<div class="f"><label for="twHook">Reply link</label><div class="msg-copy"><input id="twHook" readonly value="' + h(boot.twilioHook) + '"><button class="ub" type="button" id="twCopy">Copy</button></div></div>' : '') + '<div id="twe"></div><label class="msg-perm"><input type="checkbox" id="twOn"' + (tw.enabled ? ' checked' : '') + '> On</label><div id="twCred"' + hideIf(twSaved) + '><div class="f"><label for="twSid">Account SID</label><input id="twSid" value="' + h((tw.config && tw.config.accountSid) || '') + '" autocapitalize="none"></div><div class="f"><label for="twTok">Auth token</label><input id="twTok" type="password" autocomplete="new-password" placeholder="' + (tw.id ? 'Saved' : '') + '"></div><div class="f"><label for="twFrom">From number</label><input id="twFrom" value="' + h(tw.sender || '') + '" placeholder="951-555-0100"></div><div class="f"><label for="twSvc">Messaging Service</label><input id="twSvc" value="' + h((tw.config && tw.config.serviceSid) || '') + '"></div></div><label class="msg-perm"><input type="checkbox" id="twA2p"' + (tw.config && tw.config.a2p ? ' checked' : '') + '> Registered ' + info('Registration', 'US business texting needs your own A2P registration inside Twilio before a bulk text will send.') + '</label><div class="actions"><button class="btn" type="submit">Save</button><button class="ub" type="button" id="twTest">Send test</button></div></form>' : '') +
      (phase('email') ? '<form class="card gb msg-sec" id="emF"><h2>Mailbox ' + info('Mailbox', 'Sends as the mailbox you enter, using that provider’s app password. Your password is saved encrypted and is not shown again.') + '</h2><p class="msg-metrics">' + h(emState) + '</p>' + reLink('emRe', emSaved) + '<div id="eme"></div><label class="msg-perm"><input type="checkbox" id="emOn"' + (em.enabled ? ' checked' : '') + '> On</label><div id="emCred"' + hideIf(emSaved) + '><div class="f"><label for="emP">Provider</label><select id="emP">' + prov.map(function (k) { var p = boot.providers[k]; return '<option value="' + k + '"' + ((em.config && em.config.provider) === k ? ' selected' : '') + '>' + h(p.label) + '</option>'; }).join('') + '</select></div><div class="f"><label for="emFrom">Email</label><input id="emFrom" type="email" value="' + h(em.sender || '') + '"></div><div class="f" id="emHostW"><label for="emHost">Host</label><input id="emHost" value="' + h((em.config && em.config.host) || '') + '"></div><div class="f"><label for="emPw">App password</label><input id="emPw" type="password" autocomplete="new-password" placeholder="' + (em.id ? 'Saved' : '') + '"></div><details class="msg-how" id="emHow"><summary>How to get one</summary><div id="emHowB"></div></details></div><div class="msg-fromname"><span class="msg-metrics" id="emNameShow">From name: ' + h(emName || 'Your name') + '</span> <button type="button" class="link" id="emNameEdit">Edit name</button></div><div class="f" id="emNameW" style="display:none"><label for="emName">From name</label><input id="emName" maxlength="80" value="' + h(emName) + '" placeholder="' + h(myName) + '"></div><div class="f"><label for="emCap">Daily cap</label><input id="emCap" inputmode="numeric" value="' + h((em.config && em.config.dailyCap) || 100) + '"></div><div class="f"><label for="emTo">Test to</label><input id="emTo" type="email" autocapitalize="none" placeholder="' + h((A().S.user && A().S.user.email) || 'Your email') + '"></div><div class="actions"><button class="btn" type="submit">Save</button><button class="ub" type="button" id="emTest">Send test</button></div></form>' : '') +
      '</div>' + (A().isAdmin() ? '<form class="card gb msg-sec" id="phF"><h2>Switches ' + info('Switches', 'Turns a piece off for every agent without changing the rest of the CRM.') + '</h2><div class="msg-picks">' +
        [['native', 'Phone'], ['bulk', 'Campaigns'], ['twilio', 'Twilio'], ['email', 'Mailbox']].map(function (x) { return '<label class="msg-perm"><input type="checkbox" data-ph="' + x[0] + '"' + (phase(x[0]) ? ' checked' : '') + '> ' + x[1] + '</label>'; }).join('') +
        '</div><div class="actions"><button class="btn" type="submit">Save switches</button></div></form>' : ''));
    wireCal();
    var host = qs('#emHostW');
    var HOW = {
      gmail: ['Turn on <a href="https://myaccount.google.com/signinoptions/two-step-verification" target="_blank" rel="noopener">2-Step Verification</a>.', 'Open <a href="https://myaccount.google.com/apppasswords" target="_blank" rel="noopener">myaccount.google.com/apppasswords</a>.', 'Name it <b>ENESMA CRM</b> and tap Create.', 'Copy the 16 letters and paste them here.'],
      yahoo: ['Open <a href="https://login.yahoo.com/account/security" target="_blank" rel="noopener">Account Security</a>.', 'Tap <b>Generate app password</b>, name it ENESMA CRM.', 'Copy it and paste it here.'],
      icloud: ['Two-factor authentication must be on.', 'Open <a href="https://account.apple.com" target="_blank" rel="noopener">appleid.apple.com</a> → Sign-In and Security → App-Specific Passwords.', 'Name it ENESMA CRM, copy it, paste it here.'],
      outlook: ['Open your Microsoft account’s app password page (Security → Advanced security options).', 'Create one, copy it, paste it here.'],
      other: ['Open your email provider’s app password page.', 'Create one for ENESMA CRM, copy it, paste it here.']
    };
    function howPaint() { var b = qs('#emHowB'), k = qs('#emP') ? qs('#emP').value : 'gmail'; if (b) b.innerHTML = '<ol>' + (HOW[k] || HOW.other).map(function (x) { return '<li>' + x + '</li>'; }).join('') + '</ol>'; }
    function hostVis() { if (host) host.style.display = qs('#emP').value === 'other' ? '' : 'none'; howPaint(); }
    if (qs('#emP')) qs('#emP').onchange = hostVis; hostVis();
    ['tw', 'em'].forEach(function (k) {
      var b = qs('#' + k + 'Re'); if (!b) return;
      b.onclick = function () { qs('#' + k + 'Cred').style.display = ''; qs('#' + k + 'ReW').style.display = 'none'; var f = qs('#' + k + 'Cred input, #' + k + 'Cred select'); if (f) f.focus(); };
    });
    var nEdit = qs('#emNameEdit'); if (nEdit) nEdit.onclick = function () { qs('#emNameW').style.display = ''; nEdit.parentNode.style.display = 'none'; qs('#emName').focus(); };
    var twF = qs('#twF'); if (twF) twF.onsubmit = function (e) {
      e.preventDefault();
      A().api('msgSaveConnector', { channel: 'twilio', enabled: qs('#twOn').checked, sender: qs('#twFrom').value, secret: qs('#twTok').value, config: { accountSid: qs('#twSid').value.trim(), serviceSid: qs('#twSvc').value.trim(), a2p: qs('#twA2p').checked, gapSec: 2 } }).then(function () { A().toast('Saved.'); return reboot().then(connections); }).catch(function (err) { qs('#twe').innerHTML = '<div class="err">' + h(err.message) + '</div>'; });
    };
    var twC = qs('#twCopy'); if (twC) twC.onclick = function () {
      var inp = qs('#twHook'); inp.select();
      (navigator.clipboard ? navigator.clipboard.writeText(inp.value) : Promise.reject()).then(function () { A().toast('Copied.'); }, function () { try { document.execCommand('copy'); A().toast('Copied.'); } catch (e) { } });
    };
    var twT = qs('#twTest'); if (twT) twT.onclick = function () { A().api('msgTestConnector', { channel: 'twilio', to: qs('#twFrom').value }).then(function () { A().toast('Test sent.'); }, function (err) { qs('#twe').innerHTML = '<div class="err">' + h(err.message) + '</div>'; }); };
    var emF = qs('#emF'); if (emF) emF.onsubmit = function (e) {
      e.preventDefault();
      var p = boot.providers[qs('#emP').value];
      A().api('msgSaveConnector', { channel: 'email', enabled: qs('#emOn').checked, sender: qs('#emFrom').value, secret: qs('#emPw').value, config: { provider: qs('#emP').value, host: qs('#emP').value === 'other' ? qs('#emHost').value : p.host, port: p.port, secure: p.secure, fromName: qs('#emName').value.trim() || myName, dailyCap: Number(qs('#emCap').value) || 100, gapSec: 8 } }).then(function () { A().toast('Saved.'); return reboot().then(connections); }).catch(function (err) { qs('#eme').innerHTML = '<div class="err">' + h(err.message) + '</div>'; });
    };
    var emT = qs('#emTest'); if (emT) emT.onclick = function () {
      if (emT.disabled) return;
      var to = (qs('#emTo') && qs('#emTo').value.trim()) || '';
      emT.disabled = true; emT.textContent = 'Sending…'; qs('#eme').innerHTML = '';
      A().api('msgTestConnector', { channel: 'email', to: to }).then(function (r) {
        A().toast('Test sent to ' + ((r && r.to) || to || 'you') + '.');
        return reboot().then(connections);
      }, function (err) { emT.disabled = false; emT.textContent = 'Send test'; qs('#eme').innerHTML = '<div class="err">' + h(err.message) + '</div>'; });
    };
    var ph = qs('#phF'); if (ph) ph.onsubmit = function (e) {
      e.preventDefault();
      var phases = {}; qsa('[data-ph]').forEach(function (x) { phases[x.getAttribute('data-ph')] = x.checked; });
      A().api('msgSetPhases', { phases: phases }).then(function () { A().toast('Saved.'); return reboot().then(connections); }).catch(function (err) { A().toast(err.message, 1); });
    };
  }

  var draft = null, crm = null, cursor = 0;
  function builder(id) {
    if (!boot || !phase('bulk')) return campaigns();
    A().api('crmBoot', A().isAdmin() ? { agentId: A().S.user.id } : {}).then(function (d) {
      crm = d;
      var start = id ? A().api('msgCampaign', { id: id }) : Promise.resolve(null);
      return start.then(function (pack) {
        var c = pack ? pack.campaign : { channel: 'sms', provider: 'native_device', name: '', subject: '', body: '', fallbacks: {}, filter: {} };
        if (c.status === 'running' || c.status === 'paused' || c.status === 'completed') { location.hash = '#/crm/messages/s/' + c.id; return; }
        draft = c; cursor = 0; drawBuilder();
      });
    }).catch(function (e) { A().failView('crm', e); });
  }
  function tplLabel(t) { return (t.name || 'Template') + ' · ' + (t.channel === 'email' ? 'Email' : 'Text'); }
  function drawBuilder() {
    var c = draft, groups = (crm.groups || []).filter(function (g) { return g.ownerId === A().S.user.id; });
    var tpls = boot.templates || [];
    shell('', '<div class="msg-steps"><span class="on"><em>1</em> Channel</span><span><em>2</em> People</span><span><em>3</em> Message</span><span><em>4</em> Approve</span></div>' +
      '<div class="card gb msg-sec"><h2>Channel</h2><div class="f"><label for="cn">Name</label><input id="cn" maxlength="80" value="' + h(c.name || '') + '"></div><div class="msg-picks" id="chP"><button type="button" class="ub' + (c.channel !== 'email' ? ' on' : '') + '" data-ch="sms">Text</button><button type="button" class="ub' + (c.channel === 'email' ? ' on' : '') + '" data-ch="email">Email</button></div><div class="msg-picks" id="pvP"></div></div>' +
      '<div class="card gb msg-sec"><h2>People ' + info('People', 'Uses your groups, type, status, and tags. Someone in two groups is counted once. Opted-out people and anyone without consent are left out.') + '</h2><div class="msg-picks" id="grP">' + groups.map(function (g) { return '<button type="button" class="msg-pick" data-g="' + h(g.id) + '">' + h(g.name) + '</button>'; }).join('') + '</div><div class="msg-count" id="cCount"><div><b id="elN">–</b><span id="elS">Counting…</span></div><div><b id="exN">–</b><span id="exS">Counting…</span></div></div><div class="msg-out" id="exL"></div></div>' +
      '<div class="card gb msg-sec"><h2>Message</h2>' + (tpls.length ? '<div class="f"><label for="ctpl">Template</label><select id="ctpl"><option value="">Choose</option>' + tpls.map(function (t) { return '<option value="' + h(t.id) + '">' + h(tplLabel(t)) + '</option>'; }).join('') + '</select></div>' : '') +
      '<div class="f" id="csw"><label for="cs">Subject</label><input id="cs" maxlength="200" value="' + h(c.subject || '') + '"></div><div class="f"><label for="cb">Message</label><textarea id="cb">' + h(c.body || '') + '</textarea></div>' + chips() +
      '<div class="f" id="cfw"><label for="cfb">If company is empty</label><input id="cfb" value="' + h((c.fallbacks && c.fallbacks.company) || '') + '"></div>' +
      '<div class="msg-pager"><button type="button" class="ub" id="cPrevP">Previous</button><span id="cWho"></span><button type="button" class="ub" id="cNextP">Next</button></div><div class="msg-live"><small>Preview</small><div class="bub" id="cPrev"></div><div class="msg-metrics" id="cMet"></div></div></div>' +
      '<div class="msg-dock"><button class="btn" id="cApp">Approve</button></div><div id="cErr"></div>');
    var filter = c.filter || { groupIds: [] };
    filter.groupIds = filter.groupIds || [];
    function providers() {
      var ch = c.channel === 'email' ? 'email' : 'sms';
      var opts = [['native_device', ch === 'sms' ? 'Phone' : 'Mail app']];
      if (ch === 'sms' && twilioOn()) opts.push(['twilio_byo', 'Twilio']);
      if (ch === 'email' && mailboxOn()) opts.unshift(['email_connector', 'Mailbox']);
      if (!opts.some(function (o) { return o[0] === c.provider; })) c.provider = opts[0][0];
      qs('#pvP').innerHTML = '<span class="msg-metrics">Send with</span>' + opts.map(function (o) { return '<button type="button" class="ub' + (c.provider === o[0] ? ' on' : '') + '" data-pv="' + o[0] + '">' + o[1] + '</button>'; }).join('');
      qsa('[data-pv]').forEach(function (b) { b.onclick = function () { c.provider = b.getAttribute('data-pv'); providers(); }; });
      qs('#csw').style.display = ch === 'email' ? '' : 'none';
    }
    qsa('[data-ch]').forEach(function (b) { b.onclick = function () { c.channel = b.getAttribute('data-ch'); if (c.channel === 'sms' && c.provider === 'email_connector') c.provider = 'native_device'; if (c.channel === 'email' && (c.provider === 'twilio_byo' || (c.provider === 'native_device' && mailboxOn()))) c.provider = mailboxOn() ? 'email_connector' : 'native_device'; qsa('[data-ch]').forEach(function (x) { x.classList.toggle('on', x === b); }); providers(); paintLocal(); scheduleCount(); }; });
    qsa('[data-g]').forEach(function (b) {
      var id = b.getAttribute('data-g');
      b.classList.toggle('on', filter.groupIds.indexOf(id) >= 0);
      b.onclick = function () { var i = filter.groupIds.indexOf(id); if (i >= 0) filter.groupIds.splice(i, 1); else filter.groupIds.push(id); b.classList.toggle('on'); scheduleCount(); };
    });
    var reqN = 0, last = null, countMem = {}, countTimer = null;
    function peopleOf() { return (last && last.people) || []; }
    function sampleFields() {
      var people = peopleOf(), p = people.length ? people[cursor % people.length] : null;
      if (p) return L().person({ firstName: p.firstName, lastName: p.lastName }, { company: p.company });
      var list = (crm.clients || []).filter(function (x) { return x.ownerId === A().S.user.id; });
      return list[0] ? L().person(list[0], {}) : { first_name: 'Alex', last_name: 'Rivera', full_name: 'Alex Rivera', company: '' };
    }
    function paintLocal() {
      c.subject = qs('#cs').value; c.body = qs('#cb').value; c.fallbacks = { company: qs('#cfb').value };
      var fields = sampleFields();
      var body = L().fill(c.body, fields, c.fallbacks);
      var sub = L().fill(c.subject, fields, c.fallbacks);
      var shown = (c.channel === 'email' && sub.text ? sub.text + '\n\n' : '') + (body.text || '');
      qs('#cPrev').textContent = shown.trim() ? shown : 'Your message appears here.';
      var g = L().gsm(body.text);
      qs('#cMet').textContent = c.channel === 'sms' ? (g.chars + ' characters · ' + g.encoding + ' · ' + g.segments + (g.segments === 1 ? ' segment' : ' segments')) : '';
      qs('#cfw').style.display = body.missing.indexOf('company') >= 0 ? '' : 'none';
      var people = peopleOf();
      qs('#cWho').textContent = people.length ? ((cursor % people.length) + 1) + ' of ' + people.length : '0 of 0';
    }
    function showCount(p) {
      last = p;
      var people = peopleOf();
      if (cursor >= people.length) cursor = 0;
      qs('#elN').textContent = p.count != null ? p.count : people.length;
      qs('#elS').textContent = 'Eligible';
      qs('#exN').textContent = p.excludedCount != null ? p.excludedCount : (p.excluded || []).length;
      qs('#exS').textContent = 'Left out';
      qs('#exL').innerHTML = (p.excluded || []).slice(0, 8).map(function (x) { return '<div><span>' + h(x.name) + '</span><b>' + h(x.reason) + '</b></div>'; }).join('');
      paintLocal();
    }
    function markCounting() { qs('#elS').textContent = 'Counting…'; qs('#exS').textContent = 'Counting…'; }
    function countKey() { return (c.channel === 'email' ? 'e' : 's') + ':' + filter.groupIds.slice().sort().join('|'); }
    function fetchCount() {
      var mine = ++reqN, key = countKey();
      if (countMem[key]) { showCount(countMem[key]); return; }
      A().api('msgPreview', { channel: c.channel, bulk: true, countsOnly: true, groupIds: filter.groupIds.slice() }).then(function (p) {
        if (mine !== reqN) return;
        countMem[key] = p; showCount(p);
      }).catch(function (e) { if (mine !== reqN) return; qs('#cErr').innerHTML = '<div class="err">' + h(e.message) + '</div>'; });
    }
    function scheduleCount() {
      var key = countKey();
      if (countMem[key]) { showCount(countMem[key]); return; }
      markCounting();
      clearTimeout(countTimer);
      countTimer = setTimeout(fetchCount, 280);
    }
    qs('#cn').oninput = function () { c.name = this.value; };
    ['#cs', '#cb', '#cfb'].forEach(function (id) { qs(id).oninput = paintLocal; });
    var sel = qs('#ctpl');
    if (sel) sel.onchange = function () {
      var id = sel.value;
      var t = (boot.templates || []).filter(function (x) { return x.id === id; })[0];
      if (!t) return;
      qs('#cb').value = t.body || '';
      if (t.subject) qs('#cs').value = t.subject;
      paintLocal();
    };
    wireChips(qs('.msg'), qs('#cb'), paintLocal);
    qs('#cPrevP').onclick = function () { var people = peopleOf(); if (!people.length) return; cursor = (cursor - 1 + people.length) % people.length; paintLocal(); };
    qs('#cNextP').onclick = function () { var people = peopleOf(); if (!people.length) return; cursor = (cursor + 1) % people.length; paintLocal(); };
    qs('#cApp').onclick = function () {
      var btn = this; btn.disabled = true;
      A().api('msgSaveCampaign', { id: c.id, name: qs('#cn').value || 'Campaign', channel: c.channel, provider: c.provider || 'native_device', subject: qs('#cs').value, body: qs('#cb').value, fallbacks: { company: qs('#cfb').value }, groupIds: filter.groupIds }).then(function (s) {
        return A().api('msgApprove', { id: s.campaign.id });
      }).then(function (s) { boot = null; location.hash = '#/crm/messages/s/' + s.campaign.id; }).catch(function (e) { btn.disabled = false; qs('#cErr').innerHTML = '<div class="err">' + h(e.message) + '</div>'; });
    };
    providers(); paintLocal(); scheduleCount();
  }
  function sender(id) {
    function draw(pack) {
      var c = pack.campaign, rs = pack.recipients || [], done = rs.filter(function (r) { return r.status !== 'pending' && r.status !== 'send_initiated'; }).length;
      var cur = rs.filter(function (r) { return r.status === 'pending' || r.status === 'send_initiated'; })[0];
      var pct = rs.length ? Math.round(100 * done / rs.length) : 0;
      var native = c.provider === 'native_device';
      shell('', '<div class="card gb msg-send"><div class="msg-prog"><b>' + (rs.length ? (Math.min(done + (cur ? 1 : 0), rs.length)) : 0) + ' of ' + rs.length + '</b><span class="pill p-pend">' + h(c.channel === 'email' ? 'Email' : 'Text') + '</span></div><div class="msg-bar"><i style="width:' + pct + '%"></i></div>' +
        (cur ? '<div class="msg-now"><small>' + h(cur.address) + '</small><p>' + h((cur.subject ? cur.subject + '\n\n' : '') + cur.body) + '</p></div>' : '<div class="uempty">Campaign ' + h(c.status) + '.</div>') +
        '<div class="msg-metrics" style="margin-top:8px">' + h(done) + ' finished · ' + h(rs.filter(function (r) { return r.status === 'failed'; }).length) + ' failed · ' + h(rs.filter(function (r) { return r.status === 'skipped'; }).length) + ' skipped</div>' +
        '<div class="msg-dock">' + (c.status === 'approved' || c.status === 'paused' ? '<button class="btn" id="sGo">' + (c.status === 'paused' ? 'Resume' : 'Start') + '</button>' : '') +
        (c.status === 'running' && native && cur ? '<button class="btn" id="sOpen">' + (c.channel === 'sms' ? 'Open Messages' : 'Open Mail') + '</button><button class="ub" id="sYes">I sent it</button><button class="ub" id="sSkip">Skip</button>' : '') +
        (c.status === 'running' ? '<button class="ub" id="sPause">Pause</button>' : '') +
        (c.status !== 'completed' && c.status !== 'canceled' ? '<button class="ub red" id="sCancel">Cancel</button>' : '') +
        '</div><div id="sErr"></div></div>');
      function act(op, extra) { return A().api('msgCampaignAct', Object.assign({ id: id, op: op }, extra || {})).then(draw).catch(function (e) { var er = qs('#sErr'); if (er) er.innerHTML = '<div class="err">' + h(e.message) + '</div>'; throw e; }); }
      var go = qs('#sGo'); if (go) go.onclick = function () { act('start'); };
      var pause = qs('#sPause'); if (pause) pause.onclick = function () { act('pause'); };
      var cancel = qs('#sCancel'); if (cancel) cancel.onclick = function () { act('cancel'); };
      var skip = qs('#sSkip'); if (skip) skip.onclick = function () { act('skip'); };
      var open = qs('#sOpen'); if (open && cur) open.onclick = function () {
        var link = c.channel === 'sms' ? L().smsLink(cur.address, cur.body) : L().mailLink(cur.address, cur.subject, cur.body);
        openNative(link);
      };
      var yes = qs('#sYes'); if (yes) yes.onclick = function () {
        if (yes.disabled) return;
        yes.disabled = true;
        act('confirm', { confirmed: true }).catch(function () { if (yes.isConnected) yes.disabled = false; });
      };
      stop();
      if (!native && c.status === 'running') poll = setInterval(function () { A().api('msgCampaignAct', { id: id, op: 'refresh' }).then(draw).catch(function () { }); }, 4000);
    }
    A().api('msgCampaign', { id: id }).then(draw).catch(function (e) { A().failView('crm', e); });
  }
  function publicHash() { return /^#\/unsub\/[^/]+/.test(location.hash); }
  function publicRoute() {
    var tok = location.hash.split('/unsub/')[1] || '';
    document.body.innerHTML = '<div class="unsub"><div class="box gb" style="padding:24px"><h1>Email</h1><p id="uu">Saving your opt-out…</p></div></div>';
    var demo = /demo=1/.test(location.search) || sessionStorage.getItem('tc_demo') === '1' || !(window.TC_CONFIG && window.TC_CONFIG.API_URL);
    var api = demo ? window.TC_MOCK.call({ action: 'msgUnsubscribe', token: tok }) : fetch(window.TC_CONFIG.API_URL, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ action: 'msgUnsubscribe', token: tok }), redirect: 'follow' }).then(function (r) { return r.json(); });
    api.then(function (r) {
      qs('#uu').textContent = r && r.ok ? 'You are opted out of email from this agent.' : ((r && r.error) || 'This link is not valid.');
    }).catch(function () { var n = qs('#uu'); if (n) n.textContent = 'This link is not valid.'; });
  }
  window.TCMsg = { connectionsPage: connectionsPage, route: route, mountClient: mountClient, prefetch: prefetch, publicHash: publicHash, publicRoute: publicRoute, reset: function () { boot = null; off = false; bootP = null; packs = {}; packP = {}; } };
})();

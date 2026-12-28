/* Messaging actions for the demo backend. Apps Script mirrors these rules. */
(function (root) {
  'use strict';
  function create(store, deps) {
    var L = root.TCMsgLogic;
    function fail(msg, code) { deps.Fail(msg, code || 'BAD_REQUEST'); }
    function phase(key) { if (!store.phases || store.phases[key] === false) fail('That part of Messaging is turned off.', 'FORBIDDEN'); }
    function own(u) { return deps.clients(u) || []; }
    function see(u, id) {
      var c = deps.getClient(id);
      if (!c || !deps.canSee(u, c)) fail('Client not found.', 'NOT_FOUND');
      return c;
    }
    function extra(id) { store.extras = store.extras || {}; return store.extras[id] || (store.extras[id] = { smsConsent: 'unknown', emailConsent: 'unknown', smsOptOut: false, emailOptOut: false, company: '' }); }
    function pubConn(c) {
      return { id: c.id, channel: c.channel, enabled: !!c.enabled, label: c.label || '', sender: c.sender || '', status: c.status || 'saved', verifiedAt: c.verifiedAt || '', config: publicConfig(c.config) };
    }
    function publicConfig(cfg) {
      cfg = cfg || {};
      return { provider: cfg.provider || '', host: cfg.host || '', port: cfg.port || '', secure: cfg.secure || '', a2p: !!cfg.a2p, dailyCap: cfg.dailyCap || 100, gapSec: cfg.gapSec || 8, fromName: cfg.fromName || '' };
    }
    function connOf(u, channel) {
      return (store.connectors || []).filter(function (c) { return c.userId === u.id && c.channel === channel && !c.deleted; })[0] || null;
    }
    function secret(id) { return (store.secrets && store.secrets[id]) || ''; }
    function log(row) {
      store.logs = store.logs || [];
      row.id = row.id || deps.nid('ML');
      row.createdAt = row.createdAt || deps.now();
      store.logs.push(row);
      return row;
    }
    function suppress(u, channel, address, reason) {
      store.suppression = store.suppression || [];
      address = channel === 'email' ? L.normEmail(address) : L.e164(address);
      if (!address) return;
      if (store.suppression.some(function (s) { return s.userId === u.id && s.channel === channel && s.address === address; })) return;
      store.suppression.push({ id: deps.nid('MS'), userId: u.id, channel: channel, address: address, reason: reason, createdAt: deps.now() });
    }
    function clearSuppress(u, channel, address) {
      address = channel === 'email' ? L.normEmail(address) : L.e164(address);
      store.suppression = (store.suppression || []).filter(function (s) { return !(s.userId === u.id && s.channel === channel && s.address === address); });
    }
    function specFrom(u, body) {
      return {
        channel: body.channel, bulk: body.bulk !== false, groupIds: body.groupIds || [], types: body.types || [],
        statuses: body.statuses || [], tags: body.tags || [], includeIds: body.includeIds || [], excludeIds: body.excludeIds || [],
        extras: store.extras, suppression: (store.suppression || []).filter(function (s) { return s.userId === u.id; })
      };
    }
    function campaignOwned(u, id) {
      var c = (store.campaigns || []).filter(function (x) { return x.id === id; })[0];
      if (!c || c.userId !== u.id) fail('Campaign not found.', 'NOT_FOUND');
      if (deps.currentWs) {
        var ws = c.workspace === 'office' || c.workspace === 'recruiting' ? c.workspace : 'personal';
        if (ws !== deps.currentWs()) fail('Campaign not found.', 'NOT_FOUND');
      }
      return c;
    }
    function recipients(id) { return (store.recipients || []).filter(function (r) { return r.campaignId === id; }); }
    function unsubUrl(u, email) {
      var tok = L.signToken({ u: u.id, e: L.normEmail(email), exp: Date.now() + 400 * 86400000 }, deps.tokenSecret());
      return deps.publicBase() + '#/unsub/' + tok;
    }

    function agentName(u) { return String(u.name || ((u.firstName || '') + ' ' + (u.lastName || ''))).trim(); }
    function fmtPhone(p) { var d = String(p || '').replace(/\D/g, ''); if (d.length === 11 && d.charAt(0) === '1') d = d.slice(1); return d.length === 10 ? d.slice(0, 3) + '-' + d.slice(3, 6) + '-' + d.slice(6) : String(p || ''); }
    function sigOf(u) {
      var def = { name: agentName(u), title: '', phone: fmtPhone(u.phone), email: deps.userEmail ? deps.userEmail(u) : (u.email || ''), dre: String(u.dre || '').replace(/\D/g, ''), website: '' };
      var dt = def.name ? ('- ' + def.name + ', ENESMA Realty').slice(0, 60) : '';
      var row = (store.signatures || {})[u.id];
      return { email: row ? row.email : def, text: row ? row.text : dt, imageUrl: row ? (row.imageUrl || '') : '', saved: !!row, defaults: { email: def, text: dt } };
    }
    function agentOf(u) { var sg = sigOf(u), n = agentName(u); return { agent_name: n, agent_first_name: u.firstName || n.split(' ')[0] || '', agent_phone: sg.email.phone || fmtPhone(u.phone), agent_email: sg.email.email || '' }; }
    function fieldsFor(u, c, x, channel) { var f = L.person(c, x), a = agentOf(u), k; for (k in a) f[k] = a[k]; f.signature = channel === 'email' ? '' : sigOf(u).text; return f; }
    /* Per-contact Email All / Text All: the contact's address and city win, and a shared fallback cannot fill them. */
    function placeFallbacks(fields, client, fb, perContact) {
      if (perContact) {
        var p = L.placeOf(client), next = Object.assign({}, fb || {});
        delete next.property_address; delete next.city;
        if (p.property_address) fields.property_address = p.property_address;
        if (p.city) fields.city = p.city;
        return next;
      }
      var one = L.placeOf(client);
      if (one.property_address && !fields.property_address) fields.property_address = one.property_address;
      if (one.city && !fields.city) fields.city = one.city;
      return fb || {};
    }
    function markBounced(clientId, address, err) {
      if (!L.emailRecipientError(err)) return;
      var x = extra(clientId);
      x.emailBad = true;
      x.emailBadAddress = L.normEmail(address);
    }
    function badEmails(u) {
      var out = {}, seen = {};
      (store.logs || []).forEach(function (n) {
        if (n.channel === 'email' && n.status === 'failed' && n.clientId && L.emailRecipientError(n.error)) seen[n.clientId + '|' + L.normEmail(n.address)] = 1;
      });
      own(u).forEach(function (c) {
        var addr = L.normEmail(c.email), x = (store.extras && store.extras[c.id]) || {};
        var flagged = x.emailBad && L.normEmail(x.emailBadAddress || addr) === addr;
        if (addr && (flagged || seen[c.id + '|' + addr])) out[c.id] = addr;
      });
      return out;
    }
    function sigLines(u) { var e = sigOf(u).email || {}; return [e.name, e.title, e.phone, e.email, e.dre ? 'DRE# ' + e.dre : '', e.website].filter(function (v) { return String(v || '').trim(); }).join('\n'); }
    function withSig(u, text) { var l = sigLines(u), t = String(text || '').replace(/\s+$/, ''); return l ? t + (/[,:]$/.test(t) ? '\n' : '\n\n') + l : t; }
    function isCo(u) { return !!(deps.isAdmin && deps.isAdmin(u)); }
    function msgBoot(b, u) {
      return {
        phases: { native: store.phases.native !== false, bulk: store.phases.bulk !== false, twilio: store.phases.twilio !== false, email: store.phases.email !== false },
        me: u.id, office: L.OFFICE, relayConfigured: false, providers: L.PROVIDERS,
        connectors: { twilio: (function () { var c = connOf(u, 'twilio'); return c ? pubConn(c) : null; })(), email: (function () { var c = connOf(u, 'email'); return c ? pubConn(c) : null; })() },
        templates: (store.templates || []).filter(function (t) { return (t.userId === u.id || t.scope === 'company') && !t.deleted; }),
        blueprints: (store.blueprints || []).filter(function (p) { return !p.deleted; }),
        canCompany: isCo(u), agent: agentOf(u), signature: sigOf(u), badEmails: badEmails(u),
        campaigns: (store.campaigns || []).filter(function (c) { return c.userId === u.id && (!deps.currentWs || (c.workspace || 'personal') === deps.currentWs() || (!c.workspace && deps.currentWs() === 'personal')); }).map(summary)
      };
    }
    function summary(c) {
      var rs = recipients(c.id);
      return { id: c.id, name: c.name, channel: c.channel, provider: c.provider, status: c.status, approvedAt: c.approvedAt || '', createdAt: c.createdAt, sendAt: c.sendAt || '', series: c.series || '', total: rs.length, done: rs.filter(doneStatus).length };
    }
    function doneStatus(r) { return { user_confirmed_sent: 1, sent: 1, delivered: 1, failed: 1, skipped: 1, canceled: 1 }[r.status]; }
    function msgClient(b, u) {
      var c = see(u, b.clientId || b.id);
      var logs = (store.logs || []).filter(function (n) { return n.clientId === c.id && (n.userId === u.id || deps.isAdmin(u)); }).sort(function (a, d) { return String(a.createdAt).localeCompare(String(d.createdAt)); });
      return { extra: extra(c.id), logs: logs, canSend: c.ownerId === u.id };
    }
    function msgSaveClient(b, u) {
      var c = see(u, b.clientId);
      if (c.ownerId !== u.id) fail('You can update consent on your own clients.', 'FORBIDDEN');
      var x = extra(c.id), p = b.extra || {};
      if (p.company !== undefined) x.company = String(p.company || '').trim().slice(0, 80);
      ['sms', 'email'].forEach(function (ch) {
        var key = ch + 'Consent', opt = ch + 'OptOut';
        if (p[key] && ['unknown', 'yes', 'no'].indexOf(p[key]) >= 0 && p[key] !== x[key]) {
          x[key] = p[key]; x[ch + 'Source'] = 'agent'; x[ch + 'At'] = deps.now();
        }
        if (p[opt] !== undefined) {
          x[opt] = !!p[opt];
          var addr = ch === 'email' ? c.email : c.phone;
          if (x[opt]) suppress(u, ch, addr, 'manual_opt_out'); else clearSuppress(u, ch, addr);
        }
      });
      if (typeof window !== 'undefined' && window.TCCampHooks && (x.emailOptOut || String(x.emailConsent || '').toLowerCase() === 'no')) window.TCCampHooks.onEmailOptOut(c.id);
      return { extra: x };
    }
    function directSend(b, u, channel) {
      var c = see(u, b.clientId);
      if (c.ownerId !== u.id) fail('You can message your own clients.', 'FORBIDDEN');
      if (b.confirmed !== true) fail('Confirm the send before it is saved.');
      var x = extra(c.id);
      if (channel === 'sms' && x.smsOptOut) fail('This person is opted out of text.');
      if (channel === 'email' && x.emailOptOut) fail('This person is opted out of email.');
      var fields = fieldsFor(u, c, x, channel);
      var fb = channel === 'email' ? placeFallbacks(fields, c, b.fallbacks || {}, false) : (b.fallbacks || {});
      var body = L.fill(b.body, fields, fb);
      var subject = L.fill(b.subject || '', fields, fb);
      if (!body.ok || (channel === 'email' && b.subject && !subject.ok)) fail('Fill in every blank before sending.');
      if (!body.text.trim()) fail('Write a message first.');
      if (channel === 'sms') body.text = L.smsBrand(body.text);
      var address = channel === 'email' ? L.soloEmail(c.email) : L.e164(c.phone);
      if (!address) fail(channel === 'email' ? (L.normEmail(c.email) ? 'That email address is not valid.' : 'Add an email address first.') : 'Add a mobile number first.');
      return { c: c, x: x, body: body, subject: subject, address: address };
    }
    function msgSendTwilio(b, u) {
      phase('twilio');
      var d = directSend(b, u, 'sms');
      var conn = connOf(u, 'twilio');
      if (!conn || !conn.enabled) fail('Turn on your Twilio account first.');
      var res = deps.sendTwilio(conn, secret(conn.id), d.address, d.body.text);
      return { log: log({ userId: u.id, clientId: d.c.id, channel: 'sms', method: 'twilio_byo', address: d.address, subject: '', body: d.body.text, status: 'sent', extId: (res && res.sid) || '', sentAt: deps.now() }) };
    }
    function msgSendEmail(b, u) {
      phase('email');
      var d = directSend(b, u, 'email');
      var conn = connOf(u, 'email');
      if (!conn || !conn.enabled) fail('Connect your mailbox first.');
      var imageUrl = String(b.imageUrl || '').trim();
      if (imageUrl && !/^https:\/\/[^\s]+$/i.test(imageUrl)) fail('Use an https image address.');
      var text = withSig(u, d.body.text + (imageUrl ? '\n\n' + imageUrl : '')) + L.footer(unsubUrl(u, d.address), agentName(u));
      var to = L.soloEmail(d.address);
      if (!to) fail('Add one valid email address first.');
      var res;
      try {
        res = deps.sendEmail(conn, secret(conn.id), { to: to, from: conn.sender, fromName: (conn.config && conn.config.fromName) || '', subject: d.subject.text, text: text, imageUrl: imageUrl, imageAlt: String(b.imageAlt || '') });
      } catch (sendErr) {
        markBounced(d.c.id, to, sendErr && sendErr.message);
        throw sendErr;
      }
      return { log: log({ userId: u.id, clientId: d.c.id, channel: 'email', method: 'email_connector', address: d.address, subject: d.subject.text, body: text, status: 'sent', extId: (res && res.id) || '', sentAt: deps.now() }) };
    }
    function msgLog(b, u) {
      phase('native');
      if (b.channel === 'email') fail('Email is sent from your connected mailbox. Connect it under Connections.');
      var c = see(u, b.clientId);
      if (c.ownerId !== u.id) fail('You can message your own clients.', 'FORBIDDEN');
      if (b.confirmed !== true) fail('Confirm the send before it is saved.');
      var channel = b.channel === 'email' ? 'email' : 'sms';
      var x = extra(c.id);
      if (channel === 'sms' && x.smsOptOut) fail('This person is opted out of text.');
      if (channel === 'email' && x.emailOptOut) fail('This person is opted out of email.');
      var fields = fieldsFor(u, c, x, channel);
      var body = L.fill(b.body, fields, b.fallbacks || {});
      var subject = L.fill(b.subject || '', fields, b.fallbacks || {});
      if (!body.ok || (channel === 'email' && b.subject && !subject.ok)) fail('Fill in every blank before sending.');
      if (!body.text.trim()) fail('Write a message first.');
      if (channel === 'sms') body.text = L.smsBrand(body.text);
      var address = channel === 'email' ? L.normEmail(c.email) : L.e164(c.phone);
      if (!address) fail(channel === 'email' ? 'Add an email address first.' : 'Add a mobile number first.');
      var row = log({ userId: u.id, clientId: c.id, campaignId: '', channel: channel, method: 'native_device', address: address, subject: subject.text, body: body.text, status: 'user_confirmed_sent', sentAt: deps.now() });
      return { log: row };
    }
    function msgSaveTemplate(b, u) {
      phase('bulk');
      var t = b.id ? (store.templates || []).filter(function (x) { return x.id === b.id && (x.userId === u.id || x.scope === 'company'); })[0] : null;
      if (b.id && !t) fail('Template not found.', 'NOT_FOUND');
      var co = t ? t.scope === 'company' : b.scope === 'company';
      if (co && !isCo(u)) fail('Only an admin can change company templates. Use Copy to make your own.', 'FORBIDDEN');
      var name = String(b.name || '').trim().slice(0, 60);
      if (!name) fail('Name the template.');
      if (!t) { t = { id: deps.nid('MT'), userId: co ? 'company' : u.id, scope: co ? 'company' : '', createdAt: deps.now() }; store.templates = store.templates || []; store.templates.push(t); }
      if (b.lang === 'en' || b.lang === 'es') t.lang = b.lang;
      t.channel = b.channel === 'email' ? 'email' : 'sms';
      t.name = name; t.subject = String(b.subject || '').slice(0, 200); t.body = String(b.body || '').slice(0, 5000); t.updatedAt = deps.now();
      return { template: t };
    }
    function msgDeleteTemplate(b, u) {
      var t = (store.templates || []).filter(function (x) { return x.id === b.id && (x.userId === u.id || x.scope === 'company'); })[0];
      if (!t) fail('Template not found.', 'NOT_FOUND');
      if (t.scope === 'company' && !isCo(u)) fail('Only an admin can remove company templates.', 'FORBIDDEN');
      t.deleted = true; return {};
    }
    function previewPeople(u, body) {
      var per = body.perContact === true;
      var pack = L.eligible(own(u), specFrom(u, body));
      if (per) pack = L.applyPlaceList(pack, (body.subject || '') + '\n' + (body.body || ''));
      if (body.countsOnly) {
        return {
          rows: [],
          count: pack.eligible.length,
          people: pack.eligible.map(function (p) {
            return { id: p.id, name: p.name, firstName: p.client.firstName || '', lastName: p.client.lastName || '', company: (p.extra && p.extra.company) || '', address: p.client.address || '', city: p.client.city || '' };
          }),
          excluded: pack.excluded.slice(0, 8),
          excludedCount: pack.excluded.length
        };
      }
      var fb0 = body.fallbacks || {};
      var rows = pack.eligible.map(function (p) {
        var fields = fieldsFor(u, p.client, p.extra, body.channel === 'email' ? 'email' : 'sms');
        var fb = per ? placeFallbacks(fields, p.client, fb0, true) : (body.channel === 'email' ? placeFallbacks(fields, p.client, fb0, false) : fb0);
        var msg = L.fill(body.body || '', fields, fb);
        var sub = L.fill(body.subject || '', fields, fb);
        var text = (body.channel === 'email' ? withSig(u, msg.text) : L.smsBrand(msg.text)) + (body.channel === 'email' && body.bulk !== false ? L.footer(unsubUrl(u, p.address), agentName(u)) : '');
        return { id: p.id, name: p.name, address: p.address, subject: sub.text, body: text, missing: msg.missing.concat(body.channel === 'email' ? sub.missing : []), ok: msg.ok && (body.channel !== 'email' || !body.subject || sub.ok) };
      });
      return { rows: rows, excluded: pack.excluded.slice(0, 20), excludedCount: pack.excluded.length, gsm: L.gsm((rows[0] && rows[0].body) || body.body || '') };
    }
    function msgPreview(b, u) { phase('bulk'); return previewPeople(u, b); }
    function msgSaveCampaign(b, u) {
      phase('bulk');
      var c = b.id ? campaignOwned(u, b.id) : null;
      if (c && (c.status === 'running' || c.status === 'paused' || c.status === 'completed')) fail('This campaign is already sending.');
      if (!c) { c = { id: deps.nid('MC'), userId: u.id, status: 'draft', createdAt: deps.now(), workspace: deps.currentWs && deps.currentWs() !== 'personal' ? deps.currentWs() : '' }; store.campaigns = store.campaigns || []; store.campaigns.push(c); }
      if (c.status === 'approved') { c.status = 'draft'; c.approvedAt = ''; store.recipients = (store.recipients || []).filter(function (r) { return r.campaignId !== c.id; }); }
      c.name = String(b.name || 'Campaign').trim().slice(0, 80) || 'Campaign';
      c.channel = b.channel === 'email' ? 'email' : 'sms';
      c.provider = c.channel === 'email' ? 'email_connector' : (b.provider === 'twilio_byo' ? 'twilio_byo' : 'native_device');
      c.subject = String(b.subject || ''); c.body = String(b.body || '');
      c.fallbacks = b.fallbacks || {}; c.filter = { groupIds: b.groupIds || [], types: b.types || [], statuses: b.statuses || [], tags: b.tags || [], includeIds: b.includeIds || [], excludeIds: b.excludeIds || [], perContact: b.perContact === true };
      c.updatedAt = deps.now();
      return { campaign: c };
    }
    function msgApprove(b, u) {
      phase('bulk');
      var c = campaignOwned(u, b.id);
      if (c.status !== 'draft') fail('Approve the campaign once, from a draft.');
      if (c.provider === 'twilio_byo') {
        phase('twilio');
        var tw = connOf(u, 'twilio');
        if (!tw || !tw.enabled) fail('Turn on your Twilio account first.');
        if (!tw.config || !tw.config.a2p) fail('Confirm your Twilio campaign is registered first.');
      }
      if (c.provider === 'email_connector') {
        phase('email');
        var em = connOf(u, 'email');
        if (!em || !em.enabled) fail('Connect your mailbox first.');
      }
      if (!String(c.body || '').trim()) fail('Write a message first.');
      var prev = previewPeople(u, Object.assign({ channel: c.channel, bulk: true, body: c.body, subject: c.subject, fallbacks: c.fallbacks }, c.filter));
      if (!prev.rows.length) fail('Nobody is eligible.');
      var bad = prev.rows.filter(function (r) { return !r.ok; });
      if (bad.length) fail('Fill every blank. ' + bad.length + ' still have an empty field.');
      if (/\{\{/.test(c.body) && prev.rows.some(function (r) { return /\{\{/.test(r.body); })) fail('A placeholder is still in the message.');
      store.recipients = (store.recipients || []).filter(function (r) { return r.campaignId !== c.id; });
      prev.rows.forEach(function (r) {
        store.recipients.push({ id: deps.nid('MR'), campaignId: c.id, clientId: r.id, address: r.address, subject: r.subject, body: r.body, status: 'pending', extId: '', error: '', createdAt: deps.now(), updatedAt: deps.now() });
      });
      c.status = 'approved'; c.approvedAt = deps.now(); c.updatedAt = deps.now(); c.nextAt = c.sendAt && Date.parse(c.sendAt) > Date.now() ? Date.parse(c.sendAt) : 0;
      return { campaign: summary(c) };
    }
    function msgCampaign(b, u) {
      var c = campaignOwned(u, b.id);
      return { campaign: c, summary: summary(c), recipients: recipients(c.id) };
    }
    function current(c) { return recipients(c.id).filter(function (r) { return r.status === 'pending'; })[0] || null; }
    function writeSendLog(u, c, r, status) {
      log({ userId: u.id, clientId: r.clientId, campaignId: c.id, channel: c.channel, method: c.provider === 'twilio_byo' ? 'twilio_byo' : c.provider === 'email_connector' ? 'email_connector' : 'native_device', address: r.address, subject: r.subject, body: r.body, status: status, extId: r.extId || '', error: r.error || '', sentAt: deps.now() });
    }
    function msgCampaignAct(b, u) {
      var c = campaignOwned(u, b.id), op = b.op;
      if (op === 'start') {
        if (c.status !== 'approved' && c.status !== 'paused') fail('Approve the campaign first.');
        c.status = 'running'; c.updatedAt = deps.now();
      } else if (op === 'pause') {
        if (c.status !== 'running') fail('The campaign is not running.');
        c.status = 'paused';
      } else if (op === 'cancel') {
        c.status = 'canceled';
        recipients(c.id).forEach(function (r) { if (r.status === 'pending' || r.status === 'send_initiated') { r.status = 'canceled'; r.updatedAt = deps.now(); } });
      } else if (op === 'skip' || op === 'confirm') {
        if (c.status !== 'running') fail('Start the campaign first.');
        var r = current(c);
        if (!r) { c.status = 'completed'; }
        else if (op === 'skip') { r.status = 'skipped'; r.updatedAt = deps.now(); writeSendLog(u, c, r, 'skipped'); }
        else {
          if (c.provider !== 'native_device') fail('This campaign sends on its own.');
          if (b.confirmed !== true) fail('Confirm the send before it is saved.');
          r.status = 'user_confirmed_sent'; r.confirmedAt = deps.now(); r.updatedAt = deps.now();
          writeSendLog(u, c, r, 'user_confirmed_sent');
        }
        if (!current(c) && c.status === 'running') c.status = 'completed';
      } else if (op === 'refresh') {
        if (c.provider !== 'native_device' && c.status === 'running') pump(u, c, 1);
        poll(u, c);
      } else fail('Unknown step.');
      return msgCampaign(b, u);
    }
    function pump(u, c, limit) {
      var gap = 8, conn = null, sec = '';
      if (c.provider === 'twilio_byo') { conn = connOf(u, 'twilio'); gap = conn && conn.config && conn.config.gapSec != null ? Number(conn.config.gapSec) : 2; sec = secret(conn && conn.id); }
      if (c.provider === 'email_connector') { conn = connOf(u, 'email'); gap = conn && conn.config && conn.config.gapSec != null ? Number(conn.config.gapSec) : 8; sec = secret(conn && conn.id); }
      var n = 0;
      while (n < limit) {
        if (c.nextAt && Date.now() < c.nextAt) break;
        var r = current(c); if (!r) { c.status = 'completed'; break; }
        var x = extra(r.clientId);
        var blocked = (c.channel === 'sms' && x.smsOptOut) || (c.channel === 'email' && x.emailOptOut);
        if (blocked || (store.suppression || []).some(function (s) { return s.userId === u.id && s.address === r.address && s.channel === c.channel; })) {
          r.status = 'skipped'; r.error = 'Opted out'; r.updatedAt = deps.now(); writeSendLog(u, c, r, 'skipped'); continue;
        }
        if (c.provider === 'email_connector') {
          var cap = Number(conn && conn.config && conn.config.dailyCap) || 100;
          var day = new Date().toISOString().slice(0, 10);
          var sentToday = (store.logs || []).filter(function (n) { return n.userId === u.id && n.method === 'email_connector' && String(n.sentAt || '').slice(0, 10) === day && (n.status === 'sent' || n.status === 'delivered'); }).length;
          if (sentToday >= cap) { r.status = 'failed'; r.error = 'Daily cap reached'; r.updatedAt = deps.now(); writeSendLog(u, c, r, 'failed'); continue; }
        }
        if (c.channel === 'email') {
          var to = L.soloEmail(r.address);
          if (!to) { r.status = 'failed'; r.error = 'Bad email'; r.updatedAt = deps.now(); writeSendLog(u, c, r, 'failed'); continue; }
          r.address = to;
        }
        if (c.channel === 'sms') {
          var smsTo = L.e164(r.address);
          if (!smsTo) { r.status = 'failed'; r.error = 'No mobile'; r.updatedAt = deps.now(); writeSendLog(u, c, r, 'failed'); continue; }
          r.address = smsTo;
        }
        r.status = 'send_initiated'; r.updatedAt = deps.now();
        try {
          /* One recipient per message. No cc, no bcc, and no group text, so people cannot see each other. */
          var res = c.provider === 'twilio_byo' ? deps.sendTwilio(conn, sec, r.address, r.body) : deps.sendEmail(conn, sec, { to: r.address, from: conn.sender, fromName: (conn.config && conn.config.fromName) || '', subject: r.subject, text: r.body });
          r.status = 'sent'; r.extId = (res && (res.sid || res.id)) || ''; r.updatedAt = deps.now();
          writeSendLog(u, c, r, 'sent');
        } catch (e) {
          r.status = 'failed'; r.error = e.message || 'Send failed'; r.updatedAt = deps.now();
          if (c.channel === 'email') markBounced(r.clientId, r.address, e.message);
          writeSendLog(u, c, r, 'failed');
        }
        c.nextAt = Date.now() + gap * 1000;
        n++;
      }
    }
    function poll(u, c) {
      if (c.provider !== 'twilio_byo' || !deps.pollTwilio) return;
      var conn = connOf(u, 'twilio'); if (!conn) return;
      var sec = secret(conn.id);
      recipients(c.id).filter(function (r) { return r.status === 'sent' && r.extId; }).forEach(function (r) {
        try {
          var st = deps.pollTwilio(conn, sec, r.extId);
          if (st && st.status === 'delivered') { r.status = 'delivered'; r.deliveredAt = deps.now(); touchLog(r, 'delivered'); }
          else if (st && (st.status === 'failed' || st.status === 'undelivered')) { r.status = 'failed'; r.error = st.error || st.status; touchLog(r, 'failed'); }
        } catch (e) { /* leave sent; delivery is not claimed */ }
      });
      if (deps.inboundTwilio) {
        try {
          (deps.inboundTwilio(conn, sec) || []).forEach(function (m) {
            if (/^(stop|unsubscribe|cancel|end|quit)$/i.test(String(m.body || '').trim())) {
              suppress(u, 'sms', m.from, 'twilio_stop');
              own(u).forEach(function (cl) { if (L.e164(cl.phone) === L.e164(m.from)) extra(cl.id).smsOptOut = true; });
            } else {
              own(u).forEach(function (cl) {
                if (L.e164(cl.phone) === L.e164(m.from) && typeof window !== 'undefined' && window.TCCampHooks) window.TCCampHooks.onReply(cl.id);
              });
            }
          });
        } catch (e2) { /* polling is best-effort */ }
      }
    }
    function touchLog(r, status) {
      (store.logs || []).forEach(function (n) { if (n.extId && n.extId === r.extId) { n.status = status; n.error = r.error || ''; } });
    }
    function msgSaveConnector(b, u) {
      var channel = b.channel === 'email' ? 'email' : 'twilio';
      phase(channel === 'email' ? 'email' : 'twilio');
      var c = connOf(u, channel);
      var sender = channel === 'email' ? L.normEmail(b.sender) : L.e164(b.sender);
      var cfg = b.config || {};
      var nextSecret = b.secret ? String(b.secret) : (c ? secret(c.id) : '');
      if (b.enabled && channel === 'email' && !sender) fail('Enter the mailbox address.');
      if (b.enabled && channel === 'twilio' && !sender && !cfg.serviceSid) fail('Enter the Twilio number or Messaging Service.');
      if (b.enabled && !nextSecret) fail(channel === 'email' ? 'Enter the app password.' : 'Enter the auth token.');
      if (!c) { c = { id: deps.nid('MX'), userId: u.id, channel: channel, createdAt: deps.now() }; store.connectors.push(c); }
      c.enabled = !!b.enabled; c.label = String(b.label || '').slice(0, 60);
      c.sender = sender; c.config = cfg; c.updatedAt = deps.now(); c.status = c.enabled ? 'saved' : 'off';
      if (b.secret) store.secrets[c.id] = String(b.secret);
      return { connector: pubConn(c) };
    }
    function msgTestConnector(b, u) {
      var c = connOf(u, b.channel === 'email' ? 'email' : 'twilio');
      if (!c) fail('Save the connection first.');
      var sec = secret(c.id);
      if (c.channel === 'twilio') deps.sendTwilio(c, sec, L.e164(b.to || c.sender), 'ENESMA test');
      else deps.sendEmail(c, sec, { to: b.to || deps.userEmail(u), from: c.sender, fromName: (c.config && c.config.fromName) || '', subject: 'ENESMA test', text: 'Mailbox test from ENESMA.' });
      c.status = 'saved'; c.verifiedAt = deps.now();
      return { connector: pubConn(c) };
    }
    function msgDeleteConnector(b, u) {
      var c = (store.connectors || []).filter(function (x) { return x.id === b.id && x.userId === u.id; })[0];
      if (!c) fail('Connection not found.', 'NOT_FOUND');
      c.deleted = true; c.enabled = false; delete store.secrets[c.id];
      return {};
    }
    function msgSetPhases(b, u) {
      if (!deps.isAdmin(u)) fail('Admins only.', 'FORBIDDEN');
      ['native', 'bulk', 'twilio', 'email'].forEach(function (k) { if (b.phases && b.phases[k] !== undefined) store.phases[k] = !!b.phases[k]; });
      return { phases: store.phases };
    }
    function msgUnsubscribe(b) {
      var data = L.readToken(b.token, deps.tokenSecret(), Date.now());
      if (!data) fail('This unsubscribe link is not valid.');
      var u = { id: data.u };
      suppress(u, 'email', data.e, 'email_unsubscribe');
      own({ id: data.u }).concat(deps.allClients ? deps.allClients() : []).forEach(function (c) {
        if (c.ownerId === data.u && L.normEmail(c.email) === data.e) {
          extra(c.id).emailOptOut = true;
          if (typeof window !== 'undefined' && window.TCCampHooks) window.TCCampHooks.onEmailOptOut(c.id);
        }
      });
      return { ok: true };
    }
    function msgSaveSignature(b, u) {
      var e = b.email || {}, text = String(b.text || '').trim();
      if (text.length > 60) fail('Keep the text signature to 60 characters.');
      if (e.website && !/^(https?:\/\/)?[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,}(\/[^\s]*)?$/i.test(e.website)) fail('Check the website.');
      store.signatures = store.signatures || {};
      var prev = store.signatures[u.id] || {};
      var img = prev.imageUrl || '';
      if (b.image && b.image.data) {
        if (['image/png', 'image/jpeg', 'image/gif'].indexOf(b.image.mime) < 0) fail('Use a PNG, JPG, or GIF image.');
        if (String(b.image.data).length * 0.75 > 102400) fail('The image is over 100 KB. Use a smaller one.');
        img = 'data:' + b.image.mime + ';base64,' + String(b.image.data).replace(/^data:[^,]*,/, '');
      } else if (b.removeImage) img = '';
      store.signatures[u.id] = { email: { name: String(e.name || '').trim(), title: String(e.title || '').trim(), phone: String(e.phone || '').trim(), email: String(e.email || '').trim(), website: String(e.website || '').trim() }, text: text, imageUrl: img };
      return { signature: sigOf(u), warning: '' };
    }
    function msgStartBlueprint(b, u) {
      phase('bulk');
      var bp = (store.blueprints || []).filter(function (p) { return p.id === b.id || p.key === b.key; })[0];
      if (!bp) fail('Campaign not found.', 'NOT_FOUND');
      if (!(b.groupIds || []).length && !(b.includeIds || []).length) fail('Pick at least one group.');
      if (bp.anchor === 'event' && !b.eventDate) fail('Pick the open house date.');
      var fb = {}, d = b.details || {}, series = deps.nid('MQ'), out = [];
      ['property_address', 'open_house_time', 'appointment_time'].forEach(function (k) { if (d[k]) fb[k] = String(d[k]).trim(); });
      var ev = b.eventDate ? new Date(b.eventDate + 'T00:00:00') : null;
      if (ev) fb.open_house_date = ev.toLocaleDateString(bp.lang === 'es' ? 'es-MX' : 'en-US', { weekday: 'long', month: 'long', day: 'numeric' });
      var tpl = function (k) { return (store.templates || []).filter(function (t) { return t.key === k && !t.deleted; })[0]; };
      bp.steps.forEach(function (s) { var t = tpl(s.template); if (!t) fail('A step template is missing.'); L.detailKeys((t.subject || '') + ' ' + t.body).forEach(function (k) { if (!fb[k]) fail({ property_address: 'Add the property address.', open_house_date: 'Pick the open house date.', open_house_time: 'Add the open house hours.', appointment_time: 'Add the appointment time.' }[k]); }); });
      var today = new Date(); today.setHours(0, 0, 0, 0);
      bp.steps.forEach(function (s, i) {
        var t = tpl(s.template), base = ev || today, at = new Date(base.getTime() + s.day * 86400000 + (bp.anchor === 'event' && s.day === 0 ? 17 : 10) * 3600000).getTime();
        if (bp.anchor !== 'event' && s.day === 0) at = Date.now();
        if (bp.anchor === 'event' && s.day < 0 && Date.now() >= ev.getTime()) { out.push({ step: i + 1, status: 'skipped', error: 'The open house date has passed.' }); return; }
        if (at < Date.now()) at = Date.now();
        var label = (bp.anchor === 'event' && s.day < 0 ? (-s.day) + (bp.lang === 'es' ? ' días antes' : ' days before') : (bp.anchor === 'event' && s.day === 0 ? (bp.lang === 'es' ? 'Mismo día' : 'Same day') : (bp.lang === 'es' ? 'Día ' : 'Day ') + s.day)) + ' · ' + (s.channel === 'email' ? (bp.lang === 'es' ? 'Correo' : 'Email') : (bp.lang === 'es' ? 'Texto' : 'Text'));
        var c = msgSaveCampaign({ name: bp.name + ' · ' + label, channel: s.channel, provider: s.channel === 'email' ? 'email_connector' : 'native_device', subject: t.subject || '', body: t.body, fallbacks: fb, groupIds: b.groupIds || [], includeIds: b.includeIds || [] }, u).campaign;
        c.sendAt = new Date(at).toISOString(); c.series = series; c.step = String(i + 1);
        var r = { id: c.id, step: i + 1, name: c.name, channel: c.channel, provider: c.provider, sendAt: c.sendAt };
        try { r.count = msgApprove({ id: c.id }, u).campaign.total; r.status = c.status; } catch (e) { r.status = 'draft'; r.error = e.message; }
        out.push(r);
      });
      return { series: series, steps: out };
    }
    function msgProcess(b, u) {
      if (b && b.id) return msgCampaignAct({ id: b.id, op: 'refresh' }, u);
      (store.campaigns || []).filter(function (c) { return c.userId === u.id && c.status === 'running' && c.provider !== 'native_device'; }).forEach(function (c) { pump(u, c, 3); poll(u, c); });
      return { ok: true };
    }
    return { msgBoot: msgBoot, msgClient: msgClient, msgSaveClient: msgSaveClient, msgLog: msgLog, msgSendTwilio: msgSendTwilio, msgSendEmail: msgSendEmail, msgSaveTemplate: msgSaveTemplate, msgDeleteTemplate: msgDeleteTemplate, msgPreview: msgPreview, msgSaveCampaign: msgSaveCampaign, msgApprove: msgApprove, msgCampaign: msgCampaign, msgCampaignAct: msgCampaignAct, msgSaveConnector: msgSaveConnector, msgTestConnector: msgTestConnector, msgDeleteConnector: msgDeleteConnector, msgSetPhases: msgSetPhases, msgUnsubscribe: msgUnsubscribe, msgProcess: msgProcess, msgSaveSignature: msgSaveSignature, msgStartBlueprint: msgStartBlueprint };
  }
  root.TCMsgServer = { create: create };
})(typeof window !== 'undefined' ? window : globalThis);

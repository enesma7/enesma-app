/* Demo store for email campaigns. Apps Script mirrors these actions in crm-campaigns-backend/Campaigns.gs. */
(function (root) {
  'use strict';
  var L = root.TCCampLogic;
  if (!L) throw new Error('crm-campaigns-logic.js must load first');

  function create(store, deps) {
    function fail(msg, code) { deps.Fail(msg, code); }
    function now() { return deps.now(); }
    function ymdOf(iso) { return L.todayPT(iso || now()); }
    function campaigns() { return store.campaigns; }
    function stepsOf(id) {
      return store.steps.filter(function (s) { return s.campaignId === id && !s.deleted; }).sort(function (a, b) { return a.ord - b.ord; });
    }
    function rowsOf(clientId) { return store.enrollments.filter(function (r) { return r.clientId === clientId; }); }
    function campWs(c) { var w = String(c && c.workspace || '').toLowerCase(); return w === 'office' || w === 'recruiting' ? w : 'personal'; }
    function clientWs(c) { return campWs(c); }
    function reqWs(b, u) {
      if (deps.workspace) return deps.workspace(b, u);
      return 'personal';
    }
    function liveCamps(ownerId, ws) {
      return campaigns().filter(function (c) { return !c.deleted && c.scope !== 'template' && (!ownerId || c.ownerId === ownerId) && (!ws || campWs(c) === ws); });
    }
    function byId(id) { return campaigns().filter(function (c) { return c.id === id; })[0] || null; }
    function optedOut(c) { return !!(c && deps.optedOut && deps.optedOut(c)); }
    function canSee(user, camp) {
      if (!camp || camp.deleted) return false;
      if (camp.scope === 'template') return true;
      if ((campWs(camp) === 'office' || campWs(camp) === 'recruiting') && !deps.isAdmin(user)) return false;
      if (deps.currentWs && campWs(camp) !== deps.currentWs()) return false;
      return deps.isAdmin(user) || camp.ownerId === user.id;
    }
    function ownerCamps(ownerId, ws) { return liveCamps(ownerId, ws); }

    function cloneSteps(campId, defs) {
      (defs || []).forEach(function (d, i) {
        store.steps.push({
          id: deps.nid('CS'), campaignId: campId, ord: i, deleted: false,
          whenKind: d.whenKind || '', month: d.month || 0, day: d.day || 0, floatKey: d.floatKey || '', onceDate: d.onceDate || '',
          delayDays: d.delayDays || 0, anchor: d.anchor || 'enroll', dayOfMonth: d.dayOfMonth || 1,
          subject: d.subject || '', body: d.body || '', subjectEs: d.subjectEs || '', bodyEs: d.bodyEs || '', imageUrl: d.imageUrl || '', imageAlt: d.imageAlt || ''
        });
      });
    }
    function addCampaign(ownerId, def, scope) {
      var c = {
        id: deps.nid('CC'), ownerId: ownerId, scope: scope || 'agent', templateKey: def.key || '',
        name: def.name, type: def.type, lang: def.lang || '', autoNew: !!def.autoNew,
        requireApproval: !!def.requireApproval, stopOnReply: !!def.stopOnReply, stopOnClosed: !!def.stopOnClosed,
        status: 'active', deleted: false, createdAt: now(), updatedAt: now(),
        workspace: def.workspace || ''
      };
      campaigns().push(c);
      cloneSteps(c.id, def.steps);
      return c;
    }
    function ensureOwner(ownerId, ws) {
      var want = ws || 'personal';
      L.catalog().forEach(function (def) {
        if (campaigns().some(function (c) { return c.ownerId === ownerId && c.scope !== 'template' && c.templateKey === def.key && campWs(c) === want; })) return;
        addCampaign(ownerId, Object.assign({}, def, { workspace: want === 'personal' ? '' : want }), 'agent');
      });
    }
    function ensureTemplates() {
      L.catalog().forEach(function (def) {
        if (campaigns().some(function (c) { return c.scope === 'template' && c.templateKey === def.key; })) return;
        addCampaign('company', def, 'template');
      });
    }
    function ensureAll() {
      ensureTemplates();
      (deps.users ? deps.users() : []).forEach(function (u) {
        if (u && u.active !== false && (u.role === 'admin' || u.role === 'agent')) {
          ensureOwner(u.id, 'personal');
          if (u.role === 'admin') { ensureOwner(u.id, 'office'); ensureOwner(u.id, 'recruiting'); }
        }
      });
    }

    function enrollment(campId, clientId) {
      return store.enrollments.filter(function (r) { return r.campaignId === campId && r.clientId === clientId; })[0] || null;
    }
    function setStatus(row, status, reason) {
      row.status = status; row.stopReason = reason || ''; row.updatedAt = now();
    }
    function activate(camp, client, source) {
      if (!camp || !client) return;
      var row = enrollment(camp.id, client.id);
      if (!row) {
        store.enrollments.push({ id: deps.nid('CE'), campaignId: camp.id, clientId: client.id, ownerId: client.ownerId, status: 'active', stopReason: '', source: source || 'manual', enrolledAt: now(), updatedAt: now() });
        return;
      }
      row.status = 'active'; row.stopReason = ''; row.source = source || row.source; row.updatedAt = now();
      if (!row.enrolledAt) row.enrolledAt = now();
    }
    function deactivate(camp, client, reason) {
      if (!camp || !client) return;
      var row = enrollment(camp.id, client.id);
      if (!row) {
        if (reason === 'removed' || reason === 'opted_out' || reason === 'language') {
          store.enrollments.push({ id: deps.nid('CE'), campaignId: camp.id, clientId: client.id, ownerId: client.ownerId, status: reason === 'opted_out' ? 'stopped' : 'removed', stopReason: reason, source: reason, enrolledAt: '', updatedAt: now() });
        }
        return;
      }
      if (row.status === 'active' || reason === 'removed' || reason === 'opted_out') setStatus(row, reason === 'opted_out' ? 'stopped' : 'removed', reason);
    }
    function applyPlan(client, plan, sourceOn) {
      var map = {};
      ownerCamps(client.ownerId, clientWs(client)).forEach(function (c) { map[c.id] = c; });
      (plan.activate || []).forEach(function (id) { activate(map[id], client, sourceOn); });
      (plan.stop || []).forEach(function (id) { deactivate(map[id], client, 'language'); });
    }
    function holidayCamps(ownerId) {
      var ws = arguments.length > 1 ? arguments[1] : '';
      return ownerCamps(ownerId, ws).filter(function (c) { return L.isHolidayKey(c.templateKey); });
    }
    function syncExplicit(client, ids) {
      var set = {};
      (ids || []).forEach(function (id) { set[id] = 1; });
      ownerCamps(client.ownerId, clientWs(client)).forEach(function (c) {
        if (L.isHolidayKey(c.templateKey)) return;
        if (set[c.id]) activate(c, client, 'manual');
        else if (enrollment(c.id, client.id) && enrollment(c.id, client.id).status === 'active') deactivate(c, client, 'removed');
      });
    }
    function stopClosed(client) {
      var st = String(client.status || '').toLowerCase();
      if (st !== 'closed' && st !== 'inactive') return;
      ownerCamps(client.ownerId, clientWs(client)).forEach(function (c) {
        if (c.type !== 'drip' || !c.stopOnClosed) return;
        var row = enrollment(c.id, client.id);
        if (row && row.status === 'active') setStatus(row, 'stopped', 'status');
      });
    }
    function afterSave(client, info) {
      info = info || {};
      if (!client || client.deleted) return;
      if (info.language !== undefined) client.language = L.normLang(info.language);
      var prev = L.normLang(info.prevLang || '');
      var next = L.normLang(client.language || '');
      var langChanged = !info.isNew && prev !== next;
      if (optedOut(client)) { sealOptOut(client); return; }
      var plan = L.planHolidays({
        lang: client.language, explicit: !!info.explicit, campaignIds: info.campaignIds || [],
        isNew: !!info.isNew, langChanged: langChanged, campaigns: holidayCamps(client.ownerId, clientWs(client)), rows: rowsOf(client.id)
      });
      applyPlan(client, plan, info.isNew ? 'auto_new' : (langChanged ? 'language' : 'manual'));
      if (info.explicit) syncExplicit(client, info.campaignIds || []);
      else if (info.isNew) enrollAutoNew(client);
      if (info.explicit) {
        (plan.stop || []).forEach(function (id) {
          var camp = byId(id);
          if (camp && L.isHolidayKey(camp.templateKey)) deactivate(camp, client, 'removed');
        });
      }
      stopClosed(client);
    }
    function enrollAutoNew(client) {
      var lang = L.normLang(client.language || '');
      ownerCamps(client.ownerId, clientWs(client)).forEach(function (c) {
        if (!c.autoNew || c.status !== 'active' || L.isHolidayKey(c.templateKey)) return;
        if (c.lang && c.lang !== lang) return;
        if (!enrollment(c.id, client.id)) activate(c, client, 'auto_new');
      });
    }
    function sealOptOut(client) {
      ownerCamps(client.ownerId, clientWs(client)).forEach(function (c) {
        var row = enrollment(c.id, client.id);
        if (row && row.status === 'active') setStatus(row, 'stopped', 'opted_out');
      });
      holidayCamps(client.ownerId, clientWs(client)).forEach(function (c) {
        if (!enrollment(c.id, client.id)) deactivate(c, client, 'opted_out');
      });
    }
    function onDelete(client) {
      if (!client) return;
      store.enrollments.forEach(function (r) {
        if (r.clientId === client.id && r.status === 'active') setStatus(r, 'stopped', 'deleted');
      });
    }
    function onReply(clientId) {
      var c = deps.getClient(clientId);
      if (!c) return { stopped: 0 };
      var n = 0;
      ownerCamps(c.ownerId, clientWs(c)).forEach(function (camp) {
        if (camp.type !== 'drip' || !camp.stopOnReply) return;
        var row = enrollment(camp.id, c.id);
        if (row && row.status === 'active') { setStatus(row, 'stopped', 'reply'); n++; }
      });
      return { stopped: n };
    }
    function backfill() {
      ensureAll();
      var added = 0, skippedOptOut = 0, skippedDeleted = 0, already = 0;
      (deps.allClients ? deps.allClients(true) : []).forEach(function (c) {
        if (!c) return;
        if (c.deleted) { skippedDeleted++; return; }
        if (optedOut(c)) { sealOptOut(c); skippedOptOut++; return; }
        var plan = L.planHolidays({ lang: c.language, backfill: true, campaigns: holidayCamps(c.ownerId, clientWs(c)), rows: rowsOf(c.id) });
        if (!plan.activate.length) { already++; return; }
        applyPlan(c, plan, 'backfill');
        added += plan.activate.length;
      });
      return { added: added, skippedOptOut: skippedOptOut, skippedDeleted: skippedDeleted, already: already };
    }

    function activeIds(client) {
      var names = [], ids = [];
      rowsOf(client.id).forEach(function (r) {
        if (r.status !== 'active') return;
        var c = byId(r.campaignId);
        if (!c || c.deleted || c.scope === 'template') return;
        ids.push(c.id); names.push(c.name);
      });
      return { campaignIds: ids, campaignNames: names, language: client.language || '' };
    }
    function sentCount(campId) { return store.sends.filter(function (s) { return s.campaignId === campId && s.status === 'sent'; }).length; }
    function enrolledCount(campId) { return store.enrollments.filter(function (r) { return r.campaignId === campId && r.status === 'active'; }).length; }
    function nextInfo(camp) {
      var today = ymdOf(now());
      var best = '';
      if (camp.type === 'holiday' || camp.type === 'recurring') {
        stepsOf(camp.id).forEach(function (s) {
          var d = camp.type === 'holiday' ? L.nextYearly(s, today) : L.nextMonthly(s.dayOfMonth || 1, today);
          if (d && (!best || d < best)) best = d;
        });
      } else {
        store.enrollments.forEach(function (r) {
          if (r.campaignId !== camp.id || r.status !== 'active') return;
          var due = nextDripDue(camp, r, today);
          if (due && (!best || due < best)) best = due;
        });
      }
      var waiting = store.sends.some(function (s) { return s.campaignId === camp.id && s.status === 'queued'; });
      return { nextAt: best, waiting: waiting };
    }
    function nextDripDue(camp, row, today) {
      var list = stepsOf(camp.id), enrolled = ymdOf(row.enrolledAt || now()), prev = '', i, due = '';
      for (i = 0; i < list.length; i++) {
        var step = list[i];
        var sent = sendRow(row.id, step.id, 'drip');
        if (sent && sent.status === 'sent') { prev = ymdOf(sent.sentAt || sent.dueAt); continue; }
        due = L.dripDate(step, enrolled, prev);
        break;
      }
      return due || '';
    }
    function sendRow(enrollId, stepId, key) {
      return store.sends.filter(function (s) { return s.enrollmentId === enrollId && s.stepId === stepId && s.occurrenceKey === key; })[0] || null;
    }
    function summary(camp, user) {
      var n = nextInfo(camp);
      var owner = deps.userById ? deps.userById(camp.ownerId) : null;
      return {
        id: camp.id, ownerId: camp.ownerId, ownerName: owner ? (owner.name || '') : (camp.scope === 'template' ? 'Brokerage' : ''),
        scope: camp.scope, templateKey: camp.templateKey, name: camp.name, type: camp.type, lang: camp.lang || '',
        autoNew: !!camp.autoNew, requireApproval: !!camp.requireApproval, stopOnReply: !!camp.stopOnReply, stopOnClosed: !!camp.stopOnClosed,
        status: camp.status, enrolled: enrolledCount(camp.id), sends: sentCount(camp.id), nextAt: n.nextAt, waiting: n.waiting,
        mine: camp.ownerId === user.id
      };
    }
    function outSteps(camp) {
      return stepsOf(camp.id).map(function (s) {
        return { id: s.id, ord: s.ord, whenKind: s.whenKind, month: s.month, day: s.day, floatKey: s.floatKey, onceDate: s.onceDate, delayDays: s.delayDays, anchor: s.anchor, dayOfMonth: s.dayOfMonth, subject: s.subject, body: s.body, subjectEs: s.subjectEs, bodyEs: s.bodyEs, imageUrl: s.imageUrl || '', imageAlt: s.imageAlt || '' };
      });
    }

    function crmCampaignBoot(b, u) {
      ensureAll();
      var ws = reqWs(b, u);
      var mine = campaigns().filter(function (c) { return !c.deleted && c.scope !== 'template' && campWs(c) === ws && (deps.isAdmin(u) || c.ownerId === u.id); });
      if (!deps.isAdmin(u)) mine = mine.filter(function (c) { return c.ownerId === u.id; });
      var templates = campaigns().filter(function (c) { return !c.deleted && c.scope === 'template'; });
      return {
        admin: deps.isAdmin(u), me: u.id,
        campaigns: mine.map(function (c) { return summary(c, u); }),
        templates: templates.map(function (c) { return summary(c, u); }),
        queued: store.sends.filter(function (s) { return s.status === 'queued' && (deps.isAdmin(u) || s.ownerId === u.id); }).length
      };
    }
    function crmCampaignGet(b, u) {
      ensureAll();
      var c = byId(b.id);
      if (!canSee(u, c)) fail('Campaign not found.', 'NOT_FOUND');
      var queue = store.sends.filter(function (s) { return s.campaignId === c.id && s.status === 'queued'; }).map(function (s) {
        var client = deps.getClient(s.clientId) || {};
        return { id: s.id, clientId: s.clientId, name: [client.firstName, client.lastName].filter(Boolean).join(' '), subject: s.subject, dueAt: s.dueAt };
      });
      return { campaign: summary(c, u), steps: outSteps(c), queue: queue };
    }
    function cleanStep(raw, i) {
      raw = raw || {};
      var kind = raw.whenKind === 'float' || raw.whenKind === 'once' || raw.whenKind === 'fixed' ? raw.whenKind : 'fixed';
      var imageUrl = L.httpsUrl(raw.imageUrl);
      if (imageUrl === null) fail('Use an https image address.');
      return {
        id: raw.id || deps.nid('CS'), ord: i, deleted: false, whenKind: kind,
        month: Math.min(12, Math.max(0, parseInt(raw.month, 10) || 0)),
        day: Math.min(31, Math.max(0, parseInt(raw.day, 10) || 0)),
        floatKey: L.FLOATS[raw.floatKey] ? raw.floatKey : '',
        onceDate: L.parts(raw.onceDate) ? raw.onceDate : '',
        delayDays: Math.max(0, Math.min(365, parseInt(raw.delayDays, 10) || 0)),
        anchor: raw.anchor === 'previous' ? 'previous' : 'enroll',
        dayOfMonth: Math.min(31, Math.max(1, parseInt(raw.dayOfMonth, 10) || 1)),
        subject: String(raw.subject || '').slice(0, 200),
        body: String(raw.body || '').slice(0, 5000),
        subjectEs: String(raw.subjectEs || '').slice(0, 200),
        bodyEs: String(raw.bodyEs || '').slice(0, 5000),
        imageUrl: imageUrl || '',
        imageAlt: String(raw.imageAlt || '').slice(0, 160)
      };
    }
    function crmCampaignSave(b, u) {
      ensureAll();
      var name = String(b.name || '').trim().slice(0, 80);
      if (!name) fail('Name the campaign.');
      var type = b.type === 'drip' || b.type === 'recurring' || b.type === 'holiday' ? b.type : 'holiday';
      var steps = (b.steps || []).map(cleanStep).filter(function (s) { return String(s.subject).trim() && String(s.body).trim(); });
      if (!steps.length) fail('Add at least one email with a subject and a message.');
      steps.forEach(function (s, i) {
        s.ord = i;
        if (type === 'holiday' && s.whenKind === 'fixed' && (!s.month || !s.day)) fail('Each holiday email needs a month and a day.');
        if (type === 'holiday' && s.whenKind === 'float' && !s.floatKey) fail('Choose the holiday for each floating date.');
        if (type === 'holiday' && s.whenKind === 'once' && !s.onceDate) fail('Each one-time email needs a date.');
      });
      var c = b.id ? byId(b.id) : null;
      if (b.id && !canSee(u, c)) fail('Campaign not found.', 'NOT_FOUND');
      if (c && c.scope === 'template' && !deps.isAdmin(u)) fail('Only an admin can change brokerage templates. Copy it to make your own.', 'FORBIDDEN');
      if (c && c.scope !== 'template' && !deps.isAdmin(u) && c.ownerId !== u.id) fail('Campaign not found.', 'NOT_FOUND');
      var lang = b.lang === 'es' || b.lang === 'en' ? b.lang : '';
      if (!c) {
        c = { id: deps.nid('CC'), ownerId: u.id, scope: 'agent', templateKey: '', createdAt: now(), deleted: false, workspace: reqWs(b, u) === 'personal' ? '' : reqWs(b, u) };
        campaigns().push(c);
      }
      c.name = name; c.type = type; c.lang = lang; c.autoNew = !!b.autoNew; c.requireApproval = !!b.requireApproval;
      c.stopOnReply = !!b.stopOnReply; c.stopOnClosed = !!b.stopOnClosed;
      if (b.status === 'paused' || b.status === 'active') c.status = b.status;
      else if (!c.status) c.status = 'active';
      c.updatedAt = now();
      var keep = {};
      steps.forEach(function (s) { keep[s.id] = 1; s.campaignId = c.id; });
      store.steps.forEach(function (s) { if (s.campaignId === c.id && !keep[s.id]) s.deleted = true; });
      steps.forEach(function (s) {
        var prev = store.steps.filter(function (x) { return x.id === s.id && x.campaignId === c.id; })[0];
        if (prev) Object.keys(s).forEach(function (k) { prev[k] = s[k]; });
        else store.steps.push(s);
      });
      return crmCampaignGet({ id: c.id }, u);
    }
    function crmCampaignDelete(b, u) {
      var c = byId(b.id);
      if (!canSee(u, c) || (c.scope === 'template' && !deps.isAdmin(u)) || (c.scope !== 'template' && !deps.isAdmin(u) && c.ownerId !== u.id)) fail('Campaign not found.', 'NOT_FOUND');
      c.deleted = true; c.updatedAt = now();
      store.enrollments.forEach(function (r) { if (r.campaignId === c.id && r.status === 'active') setStatus(r, 'stopped', 'deleted'); });
      return {};
    }
    function crmCampaignPause(b, u) {
      var c = byId(b.id);
      if (!canSee(u, c) || c.scope === 'template' || (!deps.isAdmin(u) && c.ownerId !== u.id)) fail('Campaign not found.', 'NOT_FOUND');
      c.status = b.paused === false || b.status === 'active' ? 'active' : (c.status === 'paused' ? 'active' : 'paused');
      if (b.status === 'paused' || b.status === 'active') c.status = b.status;
      c.updatedAt = now();
      return { campaign: summary(c, u) };
    }
    function crmCampaignCopy(b, u) {
      ensureAll();
      var src = byId(b.id);
      if (!canSee(u, src)) fail('Campaign not found.', 'NOT_FOUND');
      var copy = addCampaign(u.id, {
        key: '', name: String(src.name).slice(0, 74) + ' copy', type: src.type, lang: src.lang, autoNew: false,
        requireApproval: src.requireApproval, stopOnReply: src.stopOnReply, stopOnClosed: src.stopOnClosed,
        steps: stepsOf(src.id), workspace: campWs(src) === 'personal' ? '' : campWs(src)
      }, 'agent');
      copy.templateKey = '';
      copy.workspace = campWs(src) === 'personal' ? '' : campWs(src);
      return { campaign: summary(copy, u) };
    }
    function crmCampaignEnroll(b, u) {
      var c = byId(b.campaignId || b.id);
      if (!c || c.deleted || c.scope === 'template' || (!deps.isAdmin(u) && c.ownerId !== u.id) || (deps.currentWs && campWs(c) !== deps.currentWs())) fail('Campaign not found.', 'NOT_FOUND');
      var ids = b.clientIds || b.ids || [];
      var on = b.on !== false, added = 0, skipped = 0;
      ids.forEach(function (id) {
        var client = deps.getClient(id);
        if (!client || client.deleted || client.ownerId !== c.ownerId || clientWs(client) !== campWs(c)) { skipped++; return; }
        if (on && optedOut(client)) { skipped++; return; }
        if (on) { activate(c, client, 'manual'); added++; }
        else { deactivate(c, client, 'removed'); added++; }
      });
      return { added: added, skipped: skipped, enrolled: enrolledCount(c.id) };
    }
    function crmCampaignMembers(b, u) {
      ensureAll();
      var key = String(b.templateKey || b.key || '').trim();
      var name = String(b.name || '').trim().toLowerCase();
      var id = String(b.id || b.campaignId || '');
      var list = campaigns().filter(function (c) {
        if (c.deleted || c.scope === 'template') return false;
        if (deps.currentWs && campWs(c) !== deps.currentWs()) return false;
        if (!deps.isAdmin(u) && c.ownerId !== u.id) return false;
        if (b.agentId && c.ownerId !== b.agentId) return false;
        if (id) return c.id === id;
        if (key) return c.templateKey === key;
        if (name) return String(c.name).toLowerCase() === name;
        return false;
      });
      if (!list.length) fail('Campaign not found.', 'NOT_FOUND');
      var contacts = [];
      list.forEach(function (c) {
        store.enrollments.forEach(function (r) {
          if (r.campaignId !== c.id || r.status !== 'active') return;
          var client = deps.getClient(r.clientId);
          if (!client || client.deleted) return;
          contacts.push({ id: client.id, ownerId: client.ownerId, firstName: client.firstName || '', lastName: client.lastName || '', email: client.email || '', phone: client.phone || '', language: L.langLabel(client.language), languageCode: L.normLang(client.language), status: client.status || '', type: client.type || '', campaignId: c.id, campaign: c.name });
        });
      });
      return { campaigns: list.map(function (c) { return summary(c, u); }), contacts: contacts, count: contacts.length };
    }

    function upsertSend(row, step, key, due, subject, body) {
      var s = sendRow(row.id, step.id, key);
      if (s && (s.status === 'sent' || s.status === 'skipped')) return s;
      if (!s) {
        s = { id: deps.nid('CQ'), enrollmentId: row.id, campaignId: row.campaignId, stepId: step.id, clientId: row.clientId, ownerId: row.ownerId, occurrenceKey: key, dueAt: due, status: 'scheduled', approved: false, subject: subject, body: body, imageUrl: step.imageUrl || '', imageAlt: step.imageAlt || '', sentAt: '', error: '' };
        store.sends.push(s);
      }
      s.dueAt = due; s.subject = subject; s.body = body; s.imageUrl = step.imageUrl || ''; s.imageAlt = step.imageAlt || '';
      return s;
    }
    function dueWork(camp, row, today) {
      var client = deps.getClient(row.clientId);
      if (!client || client.deleted) return [];
      var enrolled = ymdOf(row.enrolledAt || today);
      var list = stepsOf(camp.id), out = [], prev = '';
      if (camp.type === 'drip') {
        for (var i = 0; i < list.length; i++) {
          var step = list[i];
          var sent = sendRow(row.id, step.id, 'drip');
          if (sent && (sent.status === 'sent' || sent.status === 'skipped')) { prev = ymdOf(sent.sentAt || sent.dueAt); continue; }
          var due = L.dripDate(step, enrolled, prev);
          if (!due) break;
          if (due > today) break;
          var copy = L.stepCopy(step, client.language);
          out.push(upsertSend(row, step, 'drip', due, copy.subject, copy.body));
          break;
        }
        return out;
      }
      list.forEach(function (step) {
        var due = camp.type === 'holiday' ? L.nextYearly(step, enrolled) : L.nextMonthly(step.dayOfMonth || 1, enrolled);
        if (camp.type === 'holiday') {
          var p = L.parts(today);
          var occ = L.occurrenceInYear(step, p.y);
          if (step.whenKind !== 'once' && occ && occ < enrolled) occ = L.occurrenceInYear(step, p.y + 1);
          if (step.whenKind === 'once') occ = L.parts(step.onceDate) ? step.onceDate : '';
          due = occ;
        } else {
          var cursor = L.nextMonthly(step.dayOfMonth || 1, enrolled);
          var guard = 0;
          while (cursor && cursor < L.addDays(today, -1) && guard < 24) { cursor = L.nextMonthly(step.dayOfMonth || 1, L.addDays(cursor, 1)); guard++; }
          due = cursor;
        }
        if (!L.inWindow(due, today, enrolled)) return;
        var key = due;
        var copy2 = L.stepCopy(step, client.language);
        out.push(upsertSend(row, step, key, due, copy2.subject, copy2.body));
      });
      return out;
    }
    function deliver(user, client, camp, send) {
      if (optedOut(client)) { send.status = 'skipped'; send.error = 'Opted out'; sealOptOut(client); return; }
      if (deps.badEmail && deps.badEmail(client)) { send.status = 'skipped'; send.error = 'Bad email'; return; }
      if (!client.email) { send.status = 'skipped'; send.error = 'No email'; return; }
      if (camp.requireApproval && !send.approved) { send.status = 'queued'; return; }
      try {
        deps.sendEmail(user, client, send.subject, send.body, send.imageUrl || '', send.imageAlt || '');
        send.status = 'sent'; send.sentAt = now(); send.error = '';
        if (deps.addNote) deps.addNote(user, client, 'Campaign "' + camp.name + '" email sent: ' + send.subject);
      } catch (e) {
        var msg = e && e.message || 'Send failed';
        if (/opted out|not valid|bounced|no email|bad email/i.test(msg)) { send.status = 'skipped'; send.error = msg; }
        else { send.status = 'failed'; send.error = msg; }
      }
    }
    function crmCampaignTick(b, u) {
      ensureAll();
      var today = ymdOf(now());
      var sent = 0, queued = 0, skipped = 0, failed = 0, remaining = 0, errors = [];
      var cap = L.SEND_CAP || 40;
      store.enrollments.forEach(function (row) {
        if (row.status !== 'active') return;
        var camp = byId(row.campaignId);
        if (!camp || camp.deleted || camp.scope === 'template' || camp.status !== 'active') return;
        if (u && !deps.isAdmin(u) && camp.ownerId !== u.id) return;
        var owner = deps.userById(camp.ownerId);
        if (!owner) return;
        dueWork(camp, row, today).forEach(function (send) {
          if (send.status === 'sent' || send.status === 'skipped') return;
          var needsSend = !(camp.requireApproval && !send.approved);
          if (needsSend && sent >= cap) { remaining++; return; }
          var client = deps.getClient(send.clientId);
          deliver(owner, client, camp, send);
          if (send.status === 'sent') sent++;
          else if (send.status === 'queued') queued++;
          else if (send.status === 'skipped') skipped++;
          else { failed++; if (send.error && errors.indexOf(send.error) < 0) errors.push(send.error); }
        });
      });
      return { sent: sent, queued: queued, skipped: skipped, failed: failed, remaining: remaining, errors: errors, day: today };
    }
    function fillSample(text, user) {
      var first = String((user && (user.firstName || user.name)) || 'Alex').split(' ')[0];
      return String(text || '').replace(/\{\{\s*first_name\s*\}\}/g, first).replace(/\{\{\s*firstName\s*\}\}/g, first).replace(/\{\{\s*agent_name\s*\}\}/g, (user && user.name) || first);
    }
    function crmCampaignSendTest(b, u) {
      var to = String(b.to || u.email || '').trim();
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(to)) fail('Enter one valid test email address.');
      var imageUrl = L.httpsUrl(b.imageUrl);
      if (imageUrl === null) fail('Use an https image address.');
      var subject = fillSample(b.subject, u);
      var body = fillSample(b.body, u);
      if (!String(subject).trim() || !String(body).trim()) fail('Add a subject and a message first.');
      if (subject.indexOf('[TEST]') !== 0) subject = '[TEST] ' + subject;
      if (!deps.sendTest) fail('Mailbox send is not installed.');
      deps.sendTest(u, to, subject, body, imageUrl || '', String(b.imageAlt || '').slice(0, 160));
      return { ok: true, to: to, subject: subject, test: true };
    }
    function crmCampaignApprove(b, u) {
      var ids = b.ids || (b.id ? [b.id] : []);
      var n = 0;
      ids.forEach(function (id) {
        var s = store.sends.filter(function (x) { return x.id === id; })[0];
        if (!s || (s.status !== 'queued' && s.status !== 'scheduled')) return;
        if (!deps.isAdmin(u) && s.ownerId !== u.id) return;
        s.approved = true; s.status = 'scheduled'; n++;
      });
      var ran = crmCampaignTick(b, u);
      ran.approved = n;
      return ran;
    }

    function decorateBoot(b, u, res) {
      ensureAll();
      res.emailCampaigns = liveCamps(deps.isAdmin(u) ? '' : u.id, reqWs(b, u)).map(function (c) {
        var owner = deps.userById(c.ownerId);
        return { id: c.id, ownerId: c.ownerId, ownerName: owner ? (owner.name || '') : '', name: c.name, templateKey: c.templateKey || '', lang: c.lang || '', autoNew: !!c.autoNew, type: c.type };
      });
    }

    return {
      ensureAll: ensureAll, afterSave: afterSave, onDelete: onDelete, onReply: onReply, sealOptOut: sealOptOut, backfill: backfill,
      activeIds: activeIds, decorateBoot: decorateBoot,
      crmCampaignBoot: crmCampaignBoot, crmCampaignGet: crmCampaignGet, crmCampaignSave: crmCampaignSave,
      crmCampaignDelete: crmCampaignDelete, crmCampaignPause: crmCampaignPause, crmCampaignCopy: crmCampaignCopy,
      crmCampaignEnroll: crmCampaignEnroll, crmCampaignMembers: crmCampaignMembers, crmCampaignTick: crmCampaignTick,
      crmCampaignApprove: crmCampaignApprove, crmCampaignSendTest: crmCampaignSendTest
    };
  }

  root.TCCampServer = {
    create: create,
    install: function (deps) {
      var DB = deps.db();
      if (!DB.camp) DB.camp = { campaigns: [], steps: [], enrollments: [], sends: [] };
      var api = create(DB.camp, deps);
      api.ensureAll();
      api.backfill();
      root.TCCampHooks = {
        afterSave: function (client, info) { return api.afterSave(client, info); },
        onDelete: function (client) { return api.onDelete(client); },
        onReply: function (id) { return api.onReply(id); },
        onEmailOptOut: function (id) { var c = deps.getClient(id); if (c && deps.optedOut(c)) api.sealOptOut(c); },
        clientBits: function (c) { return api.activeIds(c); },
        decorateBoot: function (b, u, res) { api.decorateBoot(b, u, res); },
        backfill: function () { return api.backfill(); }
      };
      root.TCCampApi = api;
    }
  };
})(typeof window !== 'undefined' ? window : (typeof globalThis !== 'undefined' ? globalThis : this));

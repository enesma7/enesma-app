/**
 * ENESMA email campaigns. New file. Do not paste over Code.gs, Crm.gs, or Messaging.gs.
 * Paste crm-campaigns-logic.js into the same project as CrmCampaignLogic.gs first (it sets TCCampLogic).
 * Does not enroll anyone until crmCampaignSeed() is run. crmCampaignBackfill() is a separate, repeatable pass.
 * Sending uses the existing one-recipient mailbox path (MSG_ACTIONS.msgSendEmail). No CC, no BCC.
 */
var CRM_CAMP_TABLES_ = {
  CrmEmailCampaigns: ['id', 'ownerId', 'scope', 'templateKey', 'name', 'type', 'lang', 'autoNew', 'requireApproval', 'stopOnReply', 'stopOnClosed', 'status', 'deleted', 'createdAt', 'updatedAt', 'workspace'],
  CrmEmailSteps: ['id', 'campaignId', 'ord', 'whenKind', 'month', 'day', 'floatKey', 'onceDate', 'delayDays', 'anchor', 'dayOfMonth', 'subject', 'body', 'subjectEs', 'bodyEs', 'deleted', 'imageUrl', 'imageAlt'],
  CrmEmailEnroll: ['id', 'campaignId', 'clientId', 'ownerId', 'status', 'stopReason', 'source', 'enrolledAt', 'updatedAt'],
  CrmEmailSends: ['id', 'enrollmentId', 'campaignId', 'stepId', 'clientId', 'ownerId', 'occurrenceKey', 'dueAt', 'status', 'approved', 'subject', 'body', 'sentAt', 'error', 'imageUrl', 'imageAlt'],
  CrmContactLang: ['id', 'language', 'updatedAt']
};

function crmCampaignSeed() {
  crmCampReady_();
  var n = crmCampEnsureAll_();
  props_().setProperty('CRM_CAMP_SEEDED', '1');
  if (!props_().getProperty('CRM_CAMP_SEEDED_AT')) props_().setProperty('CRM_CAMP_SEEDED_AT', crmCampNow_());
  var refreshed = crmCampRefreshHolidayCopy_();
  Logger.log('Email campaign starters are on every agent account (' + n + ' new campaigns). Christmas and New Year copy refreshed on ' + refreshed + ' steps. Backfill has not run.');
  return { ok: true, created: n, refreshed: refreshed };
}
function crmCampRefreshHolidayCopy_() {
  var n = 0;
  crmCampCamps_().forEach(function (c) {
    if (c.deleted === '1' || (c.templateKey !== 'holidays_en' && c.templateKey !== 'holidays_es')) return;
    var def = TCCampLogic.findDef(c.templateKey);
    if (!def) return;
    crmCampSteps_(c.id).forEach(function (s) {
      var want = null;
      def.steps.forEach(function (d) {
        if (d.whenKind === 'fixed' && +s.month === d.month && +s.day === d.day && (d.month === 1 || d.month === 12) && (d.day === 1 || d.day === 25)) want = d;
      });
      if (!want) return;
      update_('CrmEmailSteps', s, { subject: want.subject, body: want.body, imageUrl: want.imageUrl || '', imageAlt: want.imageAlt || '' });
      n++;
    });
  });
  return n;
}
function crmCampaignBackfill() {
  crmCampReady_();
  if (props_().getProperty('CRM_CAMP_SEEDED') !== '1') throw new Error('Run crmCampaignSeed first.');
  var r = crmCampBackfill_();
  Logger.log('Holiday backfill. Added ' + r.added + '. Skipped opted-out ' + r.skippedOptOut + '. Skipped deleted ' + r.skippedDeleted + '. Already set ' + r.already + '.');
  return r;
}
function crmCampaignInstallTrigger() {
  var have = ScriptApp.getProjectTriggers().some(function (t) { return t.getHandlerFunction() === 'crmCampaignTick'; });
  if (!have) ScriptApp.newTrigger('crmCampaignTick').timeBased().everyMinutes(15).create();
  Logger.log('crmCampaignTick runs every 15 minutes. Holidays wait for approval before they send.');
  return { ok: true, created: !have };
}
function crmCampaignTick() {
  try { return crmCampTick_(null); } catch (e) { console.error(e); return { error: e.message }; }
}

function crmCampNow_() { return typeof nowIso_ === 'function' ? nowIso_() : new Date().toISOString(); }
function crmCampId_(p) { return typeof newId_ === 'function' ? newId_(p) : p + new Date().getTime().toString(36); }
function crmCampOn_(v) { return v === true || v === '1' || v === 1; }
function crmCampBit_(v) { return v ? '1' : ''; }
function crmCampReady_() {
  if (typeof TCCampLogic === 'undefined') throw new Error('Paste CrmCampaignLogic.gs before Campaigns.gs.');
  if (typeof TABLES !== 'undefined') Object.keys(CRM_CAMP_TABLES_).forEach(function (n) { if (!TABLES[n]) TABLES[n] = CRM_CAMP_TABLES_[n]; });
  var ss = ss_(), name;
  for (name in CRM_CAMP_TABLES_) if (CRM_CAMP_TABLES_.hasOwnProperty(name)) crmCampSheet_(ss, name);
  if (typeof CTX !== 'undefined' && CTX && CTX.cache) Object.keys(CRM_CAMP_TABLES_).forEach(function (n) { delete CTX.cache[n]; });
  crmCampInstall_();
}
function crmCampSheet_(ss, name) {
  var cols = CRM_CAMP_TABLES_[name], sh = ss.getSheetByName(name), i;
  if (!sh) {
    sh = ss.insertSheet(name);
    if (sh.getMaxColumns() < cols.length) sh.insertColumnsAfter(sh.getMaxColumns(), cols.length - sh.getMaxColumns());
    sh.getRange(1, 1, sh.getMaxRows(), cols.length).setNumberFormat('@');
    sh.getRange(1, 1, 1, cols.length).setValues([cols]).setFontWeight('bold');
    sh.setFrozenRows(1);
    return;
  }
  if (sh.getMaxColumns() < cols.length) sh.insertColumnsAfter(sh.getMaxColumns(), cols.length - sh.getMaxColumns());
  var width = Math.max(sh.getLastColumn(), cols.length);
  var headers = sh.getRange(1, 1, 1, width).getValues()[0], dirty = false;
  for (i = 0; i < cols.length; i++) {
    if (headers[i] && String(headers[i]) !== cols[i]) throw new Error(name + ' column ' + (i + 1) + ' is "' + headers[i] + '", expected "' + cols[i] + '". Nothing was rewritten.');
    if (!headers[i]) { headers[i] = cols[i]; dirty = true; }
  }
  if (dirty) sh.getRange(1, 1, 1, cols.length).setValues([headers.slice(0, cols.length)]);
}
function crmCampSeeded_() { return props_().getProperty('CRM_CAMP_SEEDED') === '1'; }
function crmCampCamps_() { return all_('CrmEmailCampaigns'); }
function crmCampSteps_(id) { return all_('CrmEmailSteps').filter(function (s) { return s.campaignId === id && s.deleted !== '1'; }).sort(function (a, b) { return (+a.ord) - (+b.ord); }); }
function crmCampRows_(clientId) { return all_('CrmEmailEnroll').filter(function (r) { return r.clientId === clientId; }); }
function crmCampById_(id) { return get_('CrmEmailCampaigns', String(id || '')); }
function crmCampWsOf_(row) {
  if (typeof crmWsOf_ === 'function') return crmWsOf_(row);
  var w = String(row && row.workspace || '').toLowerCase();
  return w === 'office' || w === 'recruiting' ? w : 'personal';
}
function crmCampLive_(ownerId, ws) {
  return crmCampCamps_().filter(function (c) {
    if (c.deleted === '1' || c.scope === 'template') return false;
    if (ownerId && c.ownerId !== ownerId) return false;
    if (ws && crmCampWsOf_(c) !== ws) return false;
    return true;
  });
}
function crmCampUser_(id) { try { return get_('Users', String(id || '')); } catch (e) { return null; } }
function crmCampAdmin_(ctx) { return typeof crmIsAdmin_ === 'function' ? crmIsAdmin_(ctx) : !!(ctx.user && (ctx.user.role === 'admin' || ctx.user.roles && String(ctx.user.roles).indexOf('admin') >= 0)); }
function crmCampLangOf_(c) {
  if (!c) return 'en';
  var direct = TCCampLogic.readLang(c);
  if (direct) return direct;
  var row = null;
  try { row = get_('CrmContactLang', c.id); } catch (e) { row = null; }
  return row && row.language ? TCCampLogic.normLang(row.language) : 'en';
}
function crmCampSetLang_(id, lang) {
  var row = null;
  try { row = get_('CrmContactLang', id); } catch (e2) { row = null; }
  if (!row) insert_('CrmContactLang', { id: id, language: lang, updatedAt: crmCampNow_() });
  else update_('CrmContactLang', row, { language: lang, updatedAt: crmCampNow_() });
}
function crmCampOpted_(c) {
  if (!c) return false;
  var x = null;
  try { x = get_('MsgClients', c.id); } catch (e) { x = null; }
  if (!x) return false;
  return crmCampOn_(x.emailOptOut) || String(x.emailConsent || '').toLowerCase() === 'no';
}
function crmCampBad_(c) {
  if (!c || !c.email) return !c || !c.email;
  var x = null;
  try { x = get_('MsgClients', c.id); } catch (e) { x = null; }
  if (!x || !crmCampOn_(x.emailBad)) return false;
  var bad = String(x.emailBadAddress || c.email).trim().toLowerCase();
  return bad === String(c.email).trim().toLowerCase();
}
function crmCampEnroll_(campId, clientId) {
  var rows = all_('CrmEmailEnroll');
  for (var i = 0; i < rows.length; i++) if (rows[i].campaignId === campId && rows[i].clientId === clientId) return rows[i];
  return null;
}
function crmCampActivate_(camp, client, source) {
  var row = crmCampEnroll_(camp.id, client.id);
  if (!row) insert_('CrmEmailEnroll', { id: crmCampId_('CE'), campaignId: camp.id, clientId: client.id, ownerId: client.ownerId, status: 'active', stopReason: '', source: source || 'manual', enrolledAt: crmCampNow_(), updatedAt: crmCampNow_() });
  else update_('CrmEmailEnroll', row, { status: 'active', stopReason: '', source: source || row.source || '', updatedAt: crmCampNow_(), enrolledAt: row.enrolledAt || crmCampNow_() });
}
function crmCampStop_(camp, client, reason) {
  var row = crmCampEnroll_(camp.id, client.id);
  var status = reason === 'opted_out' ? 'stopped' : 'removed';
  if (!row) {
    if (reason === 'removed' || reason === 'opted_out' || reason === 'language') insert_('CrmEmailEnroll', { id: crmCampId_('CE'), campaignId: camp.id, clientId: client.id, ownerId: client.ownerId, status: status, stopReason: reason, source: reason, enrolledAt: '', updatedAt: crmCampNow_() });
    return;
  }
  if (row.status === 'active' || reason === 'removed' || reason === 'opted_out') update_('CrmEmailEnroll', row, { status: status, stopReason: reason, updatedAt: crmCampNow_() });
}
function crmCampView_(c) {
  return { id: c.id, ownerId: c.ownerId, deleted: c.deleted === '1', status: c.status || '', email: c.email || '', language: crmCampLangOf_(c), firstName: c.firstName || '', lastName: c.lastName || '' };
}
function crmCampHolidays_(ownerId) {
  var ws = arguments.length > 1 ? arguments[1] : '';
  return crmCampLive_(ownerId, ws).filter(function (c) { return TCCampLogic.isHolidayKey(c.templateKey) && c.status !== 'paused'; }).map(function (c) {
    return { id: c.id, templateKey: c.templateKey, deleted: false, status: c.status, scope: c.scope };
  });
}
function crmCampApply_(client, plan, source) {
  var map = {};
  crmCampLive_(client.ownerId, crmCampWsOf_(client)).forEach(function (c) { map[c.id] = c; });
  (plan.activate || []).forEach(function (id) { if (map[id]) crmCampActivate_(map[id], client, source); });
  (plan.stop || []).forEach(function (id) { if (map[id]) crmCampStop_(map[id], client, 'language'); });
}
function crmCampAfterSave_(raw, info) {
  var client = crmCampView_(raw);
  if (!client || client.deleted || !crmCampSeeded_()) return;
  client.workspace = crmCampWsOf_(raw);
  info = info || {};
  if (crmCampOpted_(raw)) { crmCampSealOpt_(raw, client); return; }
  var rows = crmCampRows_(client.id).map(function (r) { return { campaignId: r.campaignId, status: r.status }; });
  var plan = TCCampLogic.planHolidays({
    lang: client.language, explicit: !!info.explicit, campaignIds: info.campaignIds || [], isNew: !!info.isNew,
    langChanged: !info.isNew && TCCampLogic.normLang(info.prevLang || '') !== TCCampLogic.normLang(client.language),
    campaigns: crmCampHolidays_(client.ownerId, client.workspace), rows: rows
  });
  crmCampApply_(client, plan, info.isNew ? 'auto_new' : 'language');
  if (info.explicit) {
    var set = {};
    (info.campaignIds || []).forEach(function (id) { set[id] = 1; });
    crmCampLive_(client.ownerId, client.workspace).forEach(function (c) {
      if (TCCampLogic.isHolidayKey(c.templateKey)) return;
      if (set[c.id]) crmCampActivate_(c, client, 'manual');
      else { var row = crmCampEnroll_(c.id, client.id); if (row && row.status === 'active') crmCampStop_(c, client, 'removed'); }
    });
    (plan.stop || []).forEach(function (id) {
      var camp = crmCampById_(id);
      if (camp && TCCampLogic.isHolidayKey(camp.templateKey)) crmCampStop_(camp, client, 'removed');
    });
  }
  var st = String(raw.status || '').toLowerCase();
  if (st === 'closed' || st === 'inactive') {
    crmCampLive_(client.ownerId, client.workspace).forEach(function (c) {
      if (c.type !== 'drip' || !crmCampOn_(c.stopOnClosed)) return;
      var row = crmCampEnroll_(c.id, client.id);
      if (row && row.status === 'active') update_('CrmEmailEnroll', row, { status: 'stopped', stopReason: 'status', updatedAt: crmCampNow_() });
    });
  }
}
function crmCampSealOpt_(raw, client) {
  client = client || crmCampView_(raw);
  crmCampLive_(client.ownerId, crmCampWsOf_(raw)).forEach(function (c) {
    var row = crmCampEnroll_(c.id, client.id);
    if (row && row.status === 'active') update_('CrmEmailEnroll', row, { status: 'stopped', stopReason: 'opted_out', updatedAt: crmCampNow_() });
    if (TCCampLogic.isHolidayKey(c.templateKey)) crmCampStop_(c, client, 'opted_out');
  });
}
function crmCampOnDelete_(raw) {
  all_('CrmEmailEnroll').forEach(function (r) {
    if (r.clientId === raw.id && r.status === 'active') update_('CrmEmailEnroll', r, { status: 'stopped', stopReason: 'deleted', updatedAt: crmCampNow_() });
  });
}
function crmCampAdd_(ownerId, def, scope) {
  var c = insert_('CrmEmailCampaigns', {
    id: crmCampId_('CC'), ownerId: ownerId, scope: scope || 'agent', templateKey: def.key || '', name: def.name, type: def.type,
    lang: def.lang || '', autoNew: crmCampBit_(def.autoNew), requireApproval: crmCampBit_(def.requireApproval),
    stopOnReply: crmCampBit_(def.stopOnReply), stopOnClosed: crmCampBit_(def.stopOnClosed), status: 'active', deleted: '',
    createdAt: crmCampNow_(), updatedAt: crmCampNow_(), workspace: def.workspace || ''
  });
  (def.steps || []).forEach(function (s, i) {
    insert_('CrmEmailSteps', {
      id: crmCampId_('CS'), campaignId: c.id, ord: String(i), whenKind: s.whenKind || '', month: String(s.month || ''), day: String(s.day || ''),
      floatKey: s.floatKey || '', onceDate: s.onceDate || '', delayDays: String(s.delayDays || 0), anchor: s.anchor || 'enroll', dayOfMonth: String(s.dayOfMonth || 1),
      subject: s.subject || '', body: s.body || '', subjectEs: s.subjectEs || '', bodyEs: s.bodyEs || '', imageUrl: s.imageUrl || '', imageAlt: s.imageAlt || '', deleted: ''
    });
  });
  return c;
}
function crmCampEnsureOwner_(ownerId, ws) {
  var n = 0, want = ws || 'personal';
  TCCampLogic.catalog().forEach(function (def) {
    if (crmCampCamps_().some(function (c) { return c.ownerId === ownerId && c.scope !== 'template' && c.templateKey === def.key && crmCampWsOf_(c) === want; })) return;
    crmCampAdd_(ownerId, Object.assign({}, def, { workspace: want === 'personal' ? '' : want }), 'agent'); n++;
  });
  return n;
}
function crmCampEnsureAll_() {
  var n = 0;
  TCCampLogic.catalog().forEach(function (def) {
    if (!crmCampCamps_().some(function (c) { return c.scope === 'template' && c.templateKey === def.key; })) { crmCampAdd_('company', def, 'template'); n++; }
  });
  all_('Users').forEach(function (u) {
    if (!u || u.active === '0' || u.deleted === '1') return;
    var role = String(u.role || u.roles || '');
    if (role.indexOf('admin') < 0 && role.indexOf('agent') < 0) return;
    n += crmCampEnsureOwner_(u.id, 'personal');
    if (role.indexOf('admin') >= 0) {
      n += crmCampEnsureOwner_(u.id, 'office');
      n += crmCampEnsureOwner_(u.id, 'recruiting');
    }
  });
  return n;
}
function crmCampBackfill_() {
  var added = 0, skippedOptOut = 0, skippedDeleted = 0, already = 0;
  all_('CRM_Clients').forEach(function (raw) {
    if (!raw) return;
    if (raw.deleted === '1') { skippedDeleted++; return; }
    if (crmCampOpted_(raw)) { crmCampSealOpt_(raw); skippedOptOut++; return; }
    var client = crmCampView_(raw);
    var rows = crmCampRows_(client.id).map(function (r) { return { campaignId: r.campaignId, status: r.status }; });
    var plan = TCCampLogic.planHolidays({ lang: client.language, backfill: true, campaigns: crmCampHolidays_(client.ownerId, crmCampWsOf_(raw)), rows: rows });
    if (!plan.activate.length) { already++; return; }
    crmCampApply_(client, plan, 'backfill');
    added += plan.activate.length;
  });
  return { added: added, skippedOptOut: skippedOptOut, skippedDeleted: skippedDeleted, already: already };
}
function crmCampCatchNew_(ownerId) {
  var since = props_().getProperty('CRM_CAMP_SEEDED_AT') || '';
  if (!since || !crmCampSeeded_()) return;
  all_('CRM_Clients').forEach(function (raw) {
    if (!raw || raw.deleted === '1' || raw.ownerId !== ownerId) return;
    if (String(raw.createdAt || '') < since) return;
    if (crmCampRows_(raw.id).some(function (r) { var c = crmCampById_(r.campaignId); return c && TCCampLogic.isHolidayKey(c.templateKey); })) return;
    crmCampAfterSave_(raw, { isNew: true, prevLang: '', explicit: false });
  });
}
function crmCampNames_(clientId) {
  var ids = [], names = [];
  crmCampRows_(clientId).forEach(function (r) {
    if (r.status !== 'active') return;
    var c = crmCampById_(r.campaignId);
    if (!c || c.deleted === '1' || c.scope === 'template') return;
    ids.push(c.id); names.push(c.name);
  });
  return { campaignIds: ids, campaignNames: names };
}
function crmCampSummary_(c, ctx) {
  var enrolled = all_('CrmEmailEnroll').filter(function (r) { return r.campaignId === c.id && r.status === 'active'; }).length;
  var sends = all_('CrmEmailSends').filter(function (s) { return s.campaignId === c.id && s.status === 'sent'; }).length;
  var today = TCCampLogic.todayPT(crmCampNow_()), next = '';
  if (c.type === 'holiday' || c.type === 'recurring') {
    crmCampSteps_(c.id).forEach(function (s) {
      var step = { whenKind: s.whenKind, month: +s.month, day: +s.day, floatKey: s.floatKey, onceDate: s.onceDate, dayOfMonth: +s.dayOfMonth || 1 };
      var d = c.type === 'holiday' ? TCCampLogic.nextYearly(step, today) : TCCampLogic.nextMonthly(step.dayOfMonth, today);
      if (d && (!next || d < next)) next = d;
    });
  }
  var owner = crmCampUser_(c.ownerId);
  return {
    id: c.id, ownerId: c.ownerId, ownerName: owner ? ((owner.firstName || '') + ' ' + (owner.lastName || '')).trim() : (c.scope === 'template' ? 'Brokerage' : ''),
    scope: c.scope, templateKey: c.templateKey, name: c.name, type: c.type, lang: c.lang || '',
    autoNew: crmCampOn_(c.autoNew), requireApproval: crmCampOn_(c.requireApproval), stopOnReply: crmCampOn_(c.stopOnReply), stopOnClosed: crmCampOn_(c.stopOnClosed),
    status: c.status, enrolled: enrolled, sends: sends, nextAt: next, waiting: all_('CrmEmailSends').some(function (s) { return s.campaignId === c.id && s.status === 'queued'; }),
    mine: ctx.user && c.ownerId === ctx.user.id
  };
}
function crmCampSee_(ctx, c) {
  if (!c || c.deleted === '1') return false;
  if (c.scope === 'template') return true;
  if (typeof crmWsMatch_ === 'function' && !crmWsMatch_(c)) return false;
  if ((crmCampWsOf_(c) === 'office' || crmCampWsOf_(c) === 'recruiting') && !crmCampAdmin_(ctx)) return false;
  return crmCampAdmin_(ctx) || c.ownerId === ctx.user.id;
}
function crmCampBoot_(ctx) {
  var ws = typeof crmWsNow_ === 'function' ? crmWsNow_() : 'personal';
  if (typeof crmWsBegin_ === 'function') ws = crmWsBegin_(ctx);
  var mine = crmCampCamps_().filter(function (c) { return c.deleted !== '1' && c.scope !== 'template' && crmCampWsOf_(c) === ws && (crmCampAdmin_(ctx) || c.ownerId === ctx.user.id); });
  var templates = crmCampCamps_().filter(function (c) { return c.deleted !== '1' && c.scope === 'template'; });
  return { admin: crmCampAdmin_(ctx), me: ctx.user.id, campaigns: mine.map(function (c) { return crmCampSummary_(c, ctx); }), templates: templates.map(function (c) { return crmCampSummary_(c, ctx); }), queued: all_('CrmEmailSends').filter(function (s) { return s.status === 'queued' && (crmCampAdmin_(ctx) || s.ownerId === ctx.user.id); }).length };
}
function crmCampDecorate_(ctx, res) {
  if (!res) return res;
  var ws = typeof crmWsNow_ === 'function' ? crmWsNow_() : 'personal';
  var list = crmCampSeeded_() ? crmCampLive_(crmCampAdmin_(ctx) ? '' : ctx.user.id, ws) : [];
  res.emailCampaigns = list.map(function (c) { return { id: c.id, ownerId: c.ownerId, name: c.name, templateKey: c.templateKey || '', lang: c.lang || '', autoNew: crmCampOn_(c.autoNew), type: c.type }; });
  (res.clients || []).forEach(function (c) {
    var bits = crmCampSeeded_() ? crmCampNames_(c.id) : { campaignIds: [], campaignNames: [] };
    c.campaignIds = bits.campaignIds; c.campaignNames = bits.campaignNames;
    c.language = crmCampLangOf_(c) === 'es' ? 'es' : (c.language || '');
  });
  if (res.client) {
    var one = crmCampSeeded_() ? crmCampNames_(res.client.id) : { campaignIds: [], campaignNames: [] };
    res.client.campaignIds = one.campaignIds; res.client.campaignNames = one.campaignNames;
    var lang = crmCampLangOf_(res.client);
    if (!res.client.language) res.client.language = lang === 'es' ? 'es' : '';
  }
  return res;
}

function crmCampTick_(ctx) {
  crmCampReady_();
  if (!crmCampSeeded_()) return { sent: 0, queued: 0, skipped: 0, failed: 0, day: TCCampLogic.todayPT(crmCampNow_()) };
  var today = TCCampLogic.todayPT(crmCampNow_());
  var sent = 0, queued = 0, skipped = 0, failed = 0, remaining = 0;
  var cap = TCCampLogic.SEND_CAP || 40;
  all_('CrmEmailEnroll').forEach(function (row) {
    if (row.status !== 'active') return;
    var camp = crmCampById_(row.campaignId);
    if (!camp || camp.deleted === '1' || camp.scope === 'template' || camp.status !== 'active') return;
    if (ctx && ctx.user && !crmCampAdmin_(ctx) && camp.ownerId !== ctx.user.id) return;
    var raw = null;
    try { raw = get_('CRM_Clients', row.clientId); } catch (e) { raw = null; }
    if (!raw || raw.deleted === '1') return;
    var owner = crmCampUser_(camp.ownerId);
    if (!owner) return;
    crmCampDue_(camp, row, raw, today).forEach(function (send) {
      if (send.status === 'sent' || send.status === 'skipped') return;
      var needsSend = !(crmCampOn_(camp.requireApproval) && !crmCampOn_(send.approved));
      if (needsSend && sent >= cap) { remaining++; return; }
      crmCampDeliver_(owner, raw, camp, send);
      if (send.status === 'sent') sent++;
      else if (send.status === 'queued') queued++;
      else if (send.status === 'skipped') skipped++;
      else failed++;
    });
  });
  return { sent: sent, queued: queued, skipped: skipped, failed: failed, remaining: remaining, day: today };
}
function crmCampSendRow_(enrollId, stepId, key) {
  var rows = all_('CrmEmailSends');
  for (var i = 0; i < rows.length; i++) if (rows[i].enrollmentId === enrollId && rows[i].stepId === stepId && rows[i].occurrenceKey === key) return rows[i];
  return null;
}
function crmCampUpsert_(row, step, key, due, subject, body) {
  var s = crmCampSendRow_(row.id, step.id, key);
  var imageUrl = step.imageUrl || '', imageAlt = step.imageAlt || '';
  if (s && (s.status === 'sent' || s.status === 'skipped')) return s;
  if (!s) {
    s = insert_('CrmEmailSends', { id: crmCampId_('CQ'), enrollmentId: row.id, campaignId: row.campaignId, stepId: step.id, clientId: row.clientId, ownerId: row.ownerId, occurrenceKey: key, dueAt: due, status: 'scheduled', approved: '', subject: subject, body: body, imageUrl: imageUrl, imageAlt: imageAlt, sentAt: '', error: '' });
    return s;
  }
  update_('CrmEmailSends', s, { dueAt: due, subject: subject, body: body, imageUrl: imageUrl, imageAlt: imageAlt });
  s.dueAt = due; s.subject = subject; s.body = body; s.imageUrl = imageUrl; s.imageAlt = imageAlt;
  return s;
}
function crmCampDue_(camp, row, raw, today) {
  var steps = crmCampSteps_(camp.id).map(function (s) {
    return { id: s.id, whenKind: s.whenKind, month: +s.month, day: +s.day, floatKey: s.floatKey, onceDate: s.onceDate, delayDays: +s.delayDays || 0, anchor: s.anchor, dayOfMonth: +s.dayOfMonth || 1, subject: s.subject, body: s.body, subjectEs: s.subjectEs, bodyEs: s.bodyEs, imageUrl: s.imageUrl || '', imageAlt: s.imageAlt || '' };
  });
  var enrolled = TCCampLogic.todayPT(row.enrolledAt || crmCampNow_()), out = [], prev = '', i;
  var lang = crmCampLangOf_(raw);
  if (camp.type === 'drip') {
    for (i = 0; i < steps.length; i++) {
      var sent = crmCampSendRow_(row.id, steps[i].id, 'drip');
      if (sent && (sent.status === 'sent' || sent.status === 'skipped')) { prev = TCCampLogic.todayPT(sent.sentAt || sent.dueAt); continue; }
      var due = TCCampLogic.dripDate(steps[i], enrolled, prev);
      if (!due || due > today) break;
      var copy = TCCampLogic.stepCopy(steps[i], lang);
      out.push(crmCampUpsert_(row, steps[i], 'drip', due, copy.subject, copy.body));
      break;
    }
    return out;
  }
  steps.forEach(function (step) {
    var p = TCCampLogic.parts(today), occ = '';
    if (camp.type === 'holiday') {
      occ = TCCampLogic.occurrenceInYear(step, p.y);
      if (step.whenKind !== 'once' && occ && occ < enrolled) occ = TCCampLogic.occurrenceInYear(step, p.y + 1);
      if (step.whenKind === 'once') occ = step.onceDate || '';
    } else {
      occ = TCCampLogic.nextMonthly(step.dayOfMonth || 1, enrolled);
      var guard = 0;
      while (occ && occ < TCCampLogic.addDays(today, -1) && guard < 24) { occ = TCCampLogic.nextMonthly(step.dayOfMonth || 1, TCCampLogic.addDays(occ, 1)); guard++; }
    }
    if (!TCCampLogic.inWindow(occ, today, enrolled)) return;
    var copy2 = TCCampLogic.stepCopy(step, lang);
    out.push(crmCampUpsert_(row, step, occ, occ, copy2.subject, copy2.body));
  });
  return out;
}
function crmCampDeliver_(owner, raw, camp, send) {
  if (crmCampOpted_(raw)) { update_('CrmEmailSends', send, { status: 'skipped', error: 'Opted out' }); send.status = 'skipped'; crmCampSealOpt_(raw); return; }
  if (!raw.email || crmCampBad_(raw)) { update_('CrmEmailSends', send, { status: 'skipped', error: raw.email ? 'Bad email' : 'No email' }); send.status = 'skipped'; return; }
  if (crmCampOn_(camp.requireApproval) && !crmCampOn_(send.approved)) { update_('CrmEmailSends', send, { status: 'queued' }); send.status = 'queued'; return; }
  try {
    if (typeof MSG_ACTIONS === 'undefined' || !MSG_ACTIONS.msgSendEmail) throw new Error('Mailbox send is not installed.');
    MSG_ACTIONS.msgSendEmail({ user: owner, body: { clientId: raw.id, subject: send.subject, body: send.body, confirmed: true, imageUrl: send.imageUrl || '', imageAlt: send.imageAlt || '' }, cache: {} });
    update_('CrmEmailSends', send, { status: 'sent', sentAt: crmCampNow_(), error: '' });
    send.status = 'sent';
    if (typeof crmAddNoteRow_ === 'function') crmAddNoteRow_({ user: owner }, raw, 'Campaign "' + camp.name + '" email sent: ' + String(send.subject || '').slice(0, 120));
  } catch (e) {
    var msg = e && e.message || 'Send failed';
    var skip = /opted out|not valid|bounced|no email|bad email/i.test(msg);
    update_('CrmEmailSends', send, { status: skip ? 'skipped' : 'failed', error: msg });
    send.status = skip ? 'skipped' : 'failed';
  }
}

function crmCampInstall_() {
  if (crmCampInstall_.done || typeof CRM_ACTIONS === 'undefined' || !CRM_ACTIONS.crmSaveClient) return;
  crmCampInstall_.done = true;
  var save = CRM_ACTIONS.crmSaveClient;
  CRM_ACTIONS.crmSaveClient = function (ctx) {
    var b = ctx.body || {}, prev = b.id ? get_('CRM_Clients', String(b.id)) : null;
    var prevLang = prev ? crmCampLangOf_(prev) : '';
    var res = save(ctx);
    try {
      if (typeof crmWsAfterSave_ === 'function') crmWsAfterSave_(ctx, res);
      var id = (res && (res.id || (res.client && res.client.id))) || b.id;
      var client = id ? get_('CRM_Clients', String(id)) : null;
      if (client && b.client && (b.client.language !== undefined || b.client.primaryLanguage !== undefined || b.client.preferredLanguage !== undefined)) {
        var rawLang = b.client.language !== undefined ? b.client.language : (b.client.primaryLanguage !== undefined ? b.client.primaryLanguage : b.client.preferredLanguage);
        crmCampSetLang_(client.id, TCCampLogic.normLang(rawLang));
      }
      if (client && client.deleted === '1') crmCampOnDelete_(client);
      else if (client) crmCampAfterSave_(client, { isNew: !prev, prevLang: prevLang, explicit: !!(b.client && (b.client.campaigns !== undefined || b.client.campaignIds !== undefined)), campaignIds: (b.client && (b.client.campaigns || b.client.campaignIds)) || [] });
    } catch (e) { console.error(e); }
    return res;
  };
  if (CRM_ACTIONS.crmDeleteClient) {
    var del = CRM_ACTIONS.crmDeleteClient;
    CRM_ACTIONS.crmDeleteClient = function (ctx) {
      var res = del(ctx);
      try { var c = get_('CRM_Clients', String((ctx.body || {}).id || '')); if (c) crmCampOnDelete_(c); } catch (e2) { console.error(e2); }
      return res;
    };
  }
  if (CRM_ACTIONS.crmImportCommit) {
    var commit = CRM_ACTIONS.crmImportCommit;
    CRM_ACTIONS.crmImportCommit = function (ctx) {
      var res = commit(ctx);
      try { crmCampCatchNew_((ctx.body && ctx.body.ownerId) || ctx.user.id); } catch (e3) { console.error(e3); }
      return res;
    };
  }
  ['crmBoot', 'crmGetClient'].forEach(function (name) {
    if (!CRM_ACTIONS[name]) return;
    var base = CRM_ACTIONS[name];
    CRM_ACTIONS[name] = function (ctx) { var res = base(ctx); try { crmCampDecorate_(ctx, res); } catch (e4) { console.error(e4); } return res; };
  });
  if (CRM_ACTIONS.crmExport) {
    var exp = CRM_ACTIONS.crmExport;
    CRM_ACTIONS.crmExport = function (ctx) {
      var res = exp(ctx);
      try { if (res && res.csv && res.csv.indexOf('Primary Language') < 0) res.csv = crmCampCsv_(ctx, res.csv); } catch (e5) { console.error(e5); }
      return res;
    };
  }
  if (typeof MSG_ACTIONS !== 'undefined' && MSG_ACTIONS.msgSaveClient) {
    var ms = MSG_ACTIONS.msgSaveClient;
    MSG_ACTIONS.msgSaveClient = function (ctx) {
      var res = ms(ctx);
      try {
        var extra = res && res.extra;
        if (extra && (extra.emailOptOut || String(extra.emailConsent || '').toLowerCase() === 'no')) {
          var c = get_('CRM_Clients', String((ctx.body || {}).clientId || ''));
          if (c) crmCampSealOpt_(c);
        }
      } catch (e6) { console.error(e6); }
      return res;
    };
  }
  if (typeof MSG_ACTIONS !== 'undefined' && MSG_ACTIONS.msgUnsubscribe) {
    var un = MSG_ACTIONS.msgUnsubscribe;
    MSG_ACTIONS.msgUnsubscribe = function (ctx) {
      var res = un(ctx);
      try {
        var data = ctx && ctx._campUnsub;
        all_('CRM_Clients').forEach(function (c) { if (crmCampOpted_(c)) crmCampSealOpt_(c); });
      } catch (e7) { console.error(e7); }
      return res;
    };
  }
  if (typeof CRM_READ_ACTIONS !== 'undefined') { CRM_READ_ACTIONS.crmCampaignBoot = true; CRM_READ_ACTIONS.crmCampaignGet = true; CRM_READ_ACTIONS.crmCampaignMembers = true; }
  CRM_ACTIONS.crmCampaignBoot = function (ctx) { crmCampReady_(); return crmCampBoot_(ctx); };
  CRM_ACTIONS.crmCampaignGet = function (ctx) { crmCampReady_(); return crmCampGet_(ctx); };
  CRM_ACTIONS.crmCampaignSave = function (ctx) { crmCampReady_(); return crmCampSave_(ctx); };
  CRM_ACTIONS.crmCampaignDelete = function (ctx) { crmCampReady_(); return crmCampDelete_(ctx); };
  CRM_ACTIONS.crmCampaignPause = function (ctx) { crmCampReady_(); return crmCampPause_(ctx); };
  CRM_ACTIONS.crmCampaignCopy = function (ctx) { crmCampReady_(); return crmCampCopy_(ctx); };
  CRM_ACTIONS.crmCampaignEnroll = function (ctx) { crmCampReady_(); return crmCampEnrollApi_(ctx); };
  CRM_ACTIONS.crmCampaignMembers = function (ctx) { crmCampReady_(); return crmCampMembers_(ctx); };
  CRM_ACTIONS.crmCampaignTick = function (ctx) { return crmCampTick_(ctx); };
  CRM_ACTIONS.crmCampaignApprove = function (ctx) { crmCampReady_(); return crmCampApprove_(ctx); };
  CRM_ACTIONS.crmCampaignSendTest = function (ctx) { crmCampReady_(); return crmCampSendTest_(ctx); };
  if (typeof crmWsInstall_ === 'function') crmWsInstall_();
  if (typeof ACTIONS !== 'undefined' && ACTIONS.ping && !ACTIONS.ping._camp) {
    var ping = ACTIONS.ping;
    ACTIONS.ping = function () { var r = ping(); r.features = (r.features || []).concat(['crm_campaigns']); return r; };
    ACTIONS.ping._camp = 1;
  }
}
function crmCampCsv_(ctx, csv) {
  var lines = String(csv).split(/\r?\n/), head = lines[0] || '', emailAt = head.split(',').map(function (h) { return h.replace(/^"|"$/g, '').toLowerCase(); }).indexOf('email');
  if (emailAt < 0) return csv;
  var map = {};
  all_('CRM_Clients').forEach(function (c) {
    if (c.deleted === '1') return;
    if (!crmCampAdmin_(ctx) && c.ownerId !== ctx.user.id) return;
    var bits = crmCampNames_(c.id);
    map[String(c.email || '').trim().toLowerCase()] = (crmCampLangOf_(c) === 'es' ? 'Spanish' : 'English') + '\t' + bits.campaignNames.join('; ');
  });
  return lines.map(function (line, i) {
    if (!line) return line;
    if (i === 0) return line + ',Primary Language,Campaigns';
    var cells = line.split(',');
    var email = String(cells[emailAt] || '').replace(/^"|"$/g, '').trim().toLowerCase();
    var pair = (map[email] || 'English\t').split('\t');
    return line + ',' + pair[0] + ',"' + String(pair[1] || '').replace(/"/g, '""') + '"';
  }).join('\r\n');
}
function crmCampGet_(ctx) {
  var c = crmCampById_((ctx.body || {}).id);
  if (!crmCampSee_(ctx, c)) fail_('Campaign not found.', 'NOT_FOUND');
  var steps = crmCampSteps_(c.id).map(function (s) {
    return { id: s.id, ord: +s.ord, whenKind: s.whenKind, month: +s.month || 0, day: +s.day || 0, floatKey: s.floatKey, onceDate: s.onceDate, delayDays: +s.delayDays || 0, anchor: s.anchor, dayOfMonth: +s.dayOfMonth || 1, subject: s.subject, body: s.body, subjectEs: s.subjectEs, bodyEs: s.bodyEs, imageUrl: s.imageUrl || '', imageAlt: s.imageAlt || '' };
  });
  var queue = all_('CrmEmailSends').filter(function (s) { return s.campaignId === c.id && s.status === 'queued'; }).map(function (s) {
    var client = null; try { client = get_('CRM_Clients', s.clientId); } catch (e) { client = null; }
    return { id: s.id, clientId: s.clientId, name: client ? ((client.firstName || '') + ' ' + (client.lastName || '')).trim() : '', subject: s.subject, dueAt: s.dueAt };
  });
  return { campaign: crmCampSummary_(c, ctx), steps: steps, queue: queue };
}
function crmCampSave_(ctx) {
  var b = ctx.body || {}, name = String(b.name || '').trim().slice(0, 80);
  if (!name) fail_('Name the campaign.');
  var type = b.type === 'drip' || b.type === 'recurring' || b.type === 'holiday' ? b.type : 'holiday';
  var steps = (b.steps || []).filter(function (s) { return String(s.subject || '').trim() && String(s.body || '').trim(); });
  if (!steps.length) fail_('Add at least one email with a subject and a message.');
  var c = b.id ? crmCampById_(b.id) : null;
  if (b.id && !crmCampSee_(ctx, c)) fail_('Campaign not found.', 'NOT_FOUND');
  if (c && c.scope === 'template' && !crmCampAdmin_(ctx)) fail_('Only an admin can change brokerage templates. Copy it to make your own.', 'FORBIDDEN');
  if (c && c.scope !== 'template' && !crmCampAdmin_(ctx) && c.ownerId !== ctx.user.id) fail_('Campaign not found.', 'NOT_FOUND');
  if (!c) c = insert_('CrmEmailCampaigns', { id: crmCampId_('CC'), ownerId: ctx.user.id, scope: 'agent', templateKey: '', name: name, type: type, lang: '', autoNew: '', requireApproval: '', stopOnReply: '', stopOnClosed: '', status: 'active', deleted: '', createdAt: crmCampNow_(), updatedAt: crmCampNow_() });
  update_('CrmEmailCampaigns', c, { name: name, type: type, lang: b.lang === 'es' || b.lang === 'en' ? b.lang : '', autoNew: crmCampBit_(b.autoNew), requireApproval: crmCampBit_(b.requireApproval), stopOnReply: crmCampBit_(b.stopOnReply), stopOnClosed: crmCampBit_(b.stopOnClosed), status: b.status === 'paused' ? 'paused' : (c.status || 'active'), updatedAt: crmCampNow_() });
  var keep = {};
  steps.forEach(function (s, i) {
    var id = s.id || '', prev = null;
    if (id) { try { prev = get_('CrmEmailSteps', id); } catch (e) { prev = null; } }
    if (!prev || prev.campaignId !== c.id) { id = crmCampId_('CS'); prev = null; }
    keep[id] = 1;
    var imageUrl = TCCampLogic.httpsUrl(s.imageUrl);
    if (imageUrl === null) fail_('Use an https image address.');
    var row = { campaignId: c.id, ord: String(i), whenKind: s.whenKind || 'fixed', month: String(s.month || ''), day: String(s.day || ''), floatKey: s.floatKey || '', onceDate: s.onceDate || '', delayDays: String(s.delayDays || 0), anchor: s.anchor === 'previous' ? 'previous' : 'enroll', dayOfMonth: String(s.dayOfMonth || 1), subject: String(s.subject || '').slice(0, 200), body: String(s.body || '').slice(0, 5000), subjectEs: String(s.subjectEs || '').slice(0, 200), bodyEs: String(s.bodyEs || '').slice(0, 5000), imageUrl: imageUrl || '', imageAlt: String(s.imageAlt || '').slice(0, 160), deleted: '' };
    if (prev) update_('CrmEmailSteps', prev, row);
    else insert_('CrmEmailSteps', Object.assign({ id: id }, row));
  });
  crmCampSteps_(c.id).forEach(function (s) { if (!keep[s.id]) update_('CrmEmailSteps', s, { deleted: '1' }); });
  ctx.body = { id: c.id };
  return crmCampGet_(ctx);
}
function crmCampDelete_(ctx) {
  var c = crmCampById_((ctx.body || {}).id);
  if (!crmCampSee_(ctx, c) || (c.scope === 'template' && !crmCampAdmin_(ctx)) || (c.scope !== 'template' && !crmCampAdmin_(ctx) && c.ownerId !== ctx.user.id)) fail_('Campaign not found.', 'NOT_FOUND');
  update_('CrmEmailCampaigns', c, { deleted: '1', updatedAt: crmCampNow_() });
  all_('CrmEmailEnroll').forEach(function (r) { if (r.campaignId === c.id && r.status === 'active') update_('CrmEmailEnroll', r, { status: 'stopped', stopReason: 'deleted', updatedAt: crmCampNow_() }); });
  return {};
}
function crmCampPause_(ctx) {
  var b = ctx.body || {}, c = crmCampById_(b.id);
  if (!crmCampSee_(ctx, c) || c.scope === 'template' || (!crmCampAdmin_(ctx) && c.ownerId !== ctx.user.id)) fail_('Campaign not found.', 'NOT_FOUND');
  var status = b.status === 'paused' || b.status === 'active' ? b.status : (c.status === 'paused' ? 'active' : 'paused');
  update_('CrmEmailCampaigns', c, { status: status, updatedAt: crmCampNow_() });
  c.status = status;
  return { campaign: crmCampSummary_(c, ctx) };
}
function crmCampCopy_(ctx) {
  var src = crmCampById_((ctx.body || {}).id);
  if (!crmCampSee_(ctx, src)) fail_('Campaign not found.', 'NOT_FOUND');
  var copy = crmCampAdd_(ctx.user.id, { key: '', name: String(src.name).slice(0, 74) + ' copy', type: src.type, lang: src.lang, autoNew: false, requireApproval: crmCampOn_(src.requireApproval), stopOnReply: crmCampOn_(src.stopOnReply), stopOnClosed: crmCampOn_(src.stopOnClosed), steps: crmCampSteps_(src.id).map(function (s) { return { whenKind: s.whenKind, month: +s.month, day: +s.day, floatKey: s.floatKey, onceDate: s.onceDate, delayDays: +s.delayDays, anchor: s.anchor, dayOfMonth: +s.dayOfMonth, subject: s.subject, body: s.body, subjectEs: s.subjectEs, bodyEs: s.bodyEs, imageUrl: s.imageUrl || '', imageAlt: s.imageAlt || '' }; }) }, 'agent');
  update_('CrmEmailCampaigns', copy, { templateKey: '' });
  ctx.body = { id: copy.id };
  return { campaign: crmCampSummary_(get_('CrmEmailCampaigns', copy.id), ctx) };
}
function crmCampEnrollApi_(ctx) {
  var b = ctx.body || {}, c = crmCampById_(b.campaignId || b.id);
  if (!c || c.deleted === '1' || c.scope === 'template' || (!crmCampAdmin_(ctx) && c.ownerId !== ctx.user.id)) fail_('Campaign not found.', 'NOT_FOUND');
  var added = 0, skipped = 0, on = b.on !== false;
  (b.clientIds || b.ids || []).forEach(function (id) {
    var raw = null; try { raw = get_('CRM_Clients', String(id)); } catch (e) { raw = null; }
    if (!raw || raw.deleted === '1' || raw.ownerId !== c.ownerId) { skipped++; return; }
    if (on && crmCampOpted_(raw)) { skipped++; return; }
    var client = crmCampView_(raw);
    if (on) crmCampActivate_(c, client, 'manual'); else crmCampStop_(c, client, 'removed');
    added++;
  });
  return { added: added, skipped: skipped, enrolled: all_('CrmEmailEnroll').filter(function (r) { return r.campaignId === c.id && r.status === 'active'; }).length };
}
function crmCampMembers_(ctx) {
  var b = ctx.body || {}, key = String(b.templateKey || b.key || '').trim(), name = String(b.name || '').trim().toLowerCase(), id = String(b.id || b.campaignId || '');
  var list = crmCampCamps_().filter(function (c) {
    if (c.deleted === '1' || c.scope === 'template') return false;
    if (!crmCampAdmin_(ctx) && c.ownerId !== ctx.user.id) return false;
    if (b.agentId && c.ownerId !== b.agentId) return false;
    if (id) return c.id === id;
    if (key) return c.templateKey === key;
    if (name) return String(c.name).toLowerCase() === name;
    return false;
  });
  if (!list.length) fail_('Campaign not found.', 'NOT_FOUND');
  var contacts = [];
  list.forEach(function (c) {
    all_('CrmEmailEnroll').forEach(function (r) {
      if (r.campaignId !== c.id || r.status !== 'active') return;
      var raw = null; try { raw = get_('CRM_Clients', r.clientId); } catch (e) { raw = null; }
      if (!raw || raw.deleted === '1') return;
      contacts.push({ id: raw.id, ownerId: raw.ownerId, firstName: raw.firstName || '', lastName: raw.lastName || '', email: raw.email || '', phone: raw.phone || '', language: TCCampLogic.langLabel(crmCampLangOf_(raw)), languageCode: TCCampLogic.normLang(crmCampLangOf_(raw)), status: raw.status || '', type: raw.type || '', campaignId: c.id, campaign: c.name });
    });
  });
  return { campaigns: list.map(function (c) { return crmCampSummary_(c, ctx); }), contacts: contacts, count: contacts.length };
}
function crmCampApprove_(ctx) {
  var ids = (ctx.body && (ctx.body.ids || (ctx.body.id ? [ctx.body.id] : []))) || [], n = 0;
  ids.forEach(function (id) {
    var s = null; try { s = get_('CrmEmailSends', id); } catch (e) { s = null; }
    if (!s || (s.status !== 'queued' && s.status !== 'scheduled')) return;
    if (!crmCampAdmin_(ctx) && s.ownerId !== ctx.user.id) return;
    update_('CrmEmailSends', s, { approved: '1', status: 'scheduled' });
    n++;
  });
  var ran = crmCampTick_(ctx);
  ran.approved = n;
  return ran;
}
function crmCampSendTest_(ctx) {
  var b = ctx.body || {};
  var to = String(b.to || (ctx.user && ctx.user.email) || '').trim();
  if (!to) fail_('Enter the test email address.');
  var subject = String(b.subject || '').trim();
  var body = String(b.body || '');
  if (!subject || !body.trim()) fail_('Add a subject and a message first.');
  var imageUrl = TCCampLogic.httpsUrl(b.imageUrl);
  if (imageUrl === null) fail_('Use an https image address.');
  var first = String((ctx.user && (ctx.user.firstName || ctx.user.name)) || 'Alex').split(' ')[0];
  var fields = { first_name: first, firstName: first, last_name: (ctx.user && ctx.user.lastName) || '', full_name: first, agent_name: first, agent_phone: '', agent_email: (ctx.user && ctx.user.email) || '' };
  if (typeof msgFields_ === 'function') {
    try { fields = msgFields_(ctx.user.id, { firstName: first, lastName: (ctx.user && ctx.user.lastName) || '', email: to }, {}, 'email'); fields.firstName = first; } catch (e) {}
  }
  function fill(text) {
    if (typeof msgFill_ === 'function') {
      var r = msgFill_(text, fields, {});
      return r && r.text != null ? r.text : String(text || '');
    }
    return String(text || '').replace(/\{\{\s*first_name\s*\}\}/g, first).replace(/\{\{\s*firstName\s*\}\}/g, first);
  }
  if (typeof msgSendCampaignMail_ !== 'function') fail_('Mailbox send is not installed.');
  var sent = msgSendCampaignMail_(ctx.user, { to: to, subject: fill(subject), body: fill(body), imageUrl: imageUrl || '', imageAlt: String(b.imageAlt || '').slice(0, 160), test: true });
  return { ok: true, to: sent.to, subject: sent.subject, test: true };
}
function crmCampaignOnReply(clientId) {
  crmCampReady_();
  var raw = null; try { raw = get_('CRM_Clients', String(clientId || '')); } catch (e) { raw = null; }
  if (!raw) return { stopped: 0 };
  var n = 0;
  crmCampLive_(raw.ownerId).forEach(function (c) {
    if (c.type !== 'drip' || !crmCampOn_(c.stopOnReply)) return;
    var row = crmCampEnroll_(c.id, raw.id);
    if (row && row.status === 'active') { update_('CrmEmailEnroll', row, { status: 'stopped', stopReason: 'reply', updatedAt: crmCampNow_() }); n++; }
  });
  return { stopped: n };
}

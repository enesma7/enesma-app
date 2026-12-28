/**
 * ENESMA CRM workspaces. NEW FILE.
 * Paste after Crm.gs and Messaging.gs. If Campaigns.gs is present, this file re-wraps campaign actions after they install.
 * Does not edit Code.gs or Crm.gs. Existing CRM rows with a blank workspace stay Personal.
 *
 * Scopes:
 *   personal    — each user's own CRM (default)
 *   office      — Brokerage → Office Roster (ENESMA agents)
 *   recruiting  — Brokerage → Recruiting (prospect agents)
 *
 * Office and Recruiting are admin only. Agents never see them. The two brokerage buckets never mix.
 */
var CRM_WS_TABLES_ = ['CRM_Clients', 'CRM_Groups', 'CRM_Reminders', 'CRM_Notes', 'CrmEmailCampaigns', 'MsgCampaigns'];
var CRM_WS_CTX_ = { ws: 'personal', admin: false, userId: '' };
var CRM_WS_ALL_ = null;

function crmWsNorm_(v) {
  var w = String(v || '').toLowerCase();
  if (w === 'office' || w === 'recruiting') return w;
  if (w === 'brokerage') return 'office';
  return 'personal';
}
function crmWsOf_(row) { return crmWsNorm_(row && row.workspace); }
function crmWsNow_() { return crmWsNorm_(CRM_WS_CTX_.ws); }
function crmWsMatch_(row) { return crmWsOf_(row) === crmWsNow_(); }
function crmWsIsBrokerage_(ws) { ws = crmWsNorm_(ws); return ws === 'office' || ws === 'recruiting'; }
function crmWsAdmin_(ctx) {
  if (typeof crmIsAdmin_ === 'function') return crmIsAdmin_(ctx);
  var u = ctx && ctx.user;
  return !!(u && (u.role === 'admin' || u.owner === true || u.owner === '1' || (u.roles && String(u.roles).indexOf('admin') >= 0)));
}
function crmWsWant_(ctx) {
  var b = (ctx && ctx.body) || {};
  var raw = String(b.workspace || b.crmWorkspace || '').toLowerCase();
  var bucket = String(b.bucket || b.crmBucket || '').toLowerCase();
  if (raw === 'office' || raw === 'recruiting') return raw;
  if (raw === 'brokerage') return bucket === 'recruiting' ? 'recruiting' : 'office';
  if (bucket === 'office' || bucket === 'recruiting') return bucket;
  return 'personal';
}
function crmWsBegin_(ctx) {
  crmWsReady_();
  var admin = crmWsAdmin_(ctx);
  var want = crmWsWant_(ctx);
  if (crmWsIsBrokerage_(want) && !admin) fail_('Brokerage CRM is admin only.', 'FORBIDDEN');
  CRM_WS_CTX_ = { ws: admin ? want : 'personal', admin: admin, userId: ctx && ctx.user ? ctx.user.id : '' };
  if (crmWsIsBrokerage_(CRM_WS_CTX_.ws) && ctx && ctx.body) {
    ctx.body.agentId = ctx.user.id;
    if (!ctx.body.ownerId) ctx.body.ownerId = ctx.user.id;
  }
  return CRM_WS_CTX_.ws;
}
function crmWsFail_(msg, code) {
  if (typeof fail_ === 'function') fail_(msg, code || 'FORBIDDEN');
  throw new Error(msg);
}
function crmWsReady_() {
  if (crmWsReady_.done) return;
  crmWsReady_.done = true;
  CRM_WS_TABLES_.forEach(crmWsEnsureCol_);
}
function crmWsEnsureCol_(name) {
  try {
    if (typeof TABLES !== 'undefined' && TABLES[name] && TABLES[name].indexOf('workspace') < 0) TABLES[name].push('workspace');
    if (typeof ss_ !== 'function') return;
    var sh = ss_().getSheetByName(name);
    if (!sh) return;
    var last = Math.max(sh.getLastColumn(), 1);
    var headers = sh.getRange(1, 1, 1, last).getValues()[0];
    var i;
    for (i = 0; i < headers.length; i++) if (String(headers[i] || '') === 'workspace') return;
    sh.getRange(1, last + 1).setValue('workspace').setFontWeight('bold');
    if (typeof TABLES !== 'undefined' && TABLES[name] && TABLES[name].indexOf('workspace') < 0) TABLES[name].push('workspace');
  } catch (e) { console.error(e); }
}
function crmWsStampValue_(ws) {
  ws = crmWsNorm_(ws);
  return ws === 'personal' ? '' : ws;
}
function crmWsStamp_(table, id, ws) {
  if (!id || typeof get_ !== 'function' || typeof update_ !== 'function') return;
  try {
    var row = get_(table, String(id));
    if (!row) return;
    var want = crmWsStampValue_(ws || crmWsNow_());
    if (String(row.workspace || '') === want) return;
    update_(table, row, { workspace: want });
    row.workspace = want;
  } catch (e) { console.error(e); }
}
function crmWsClient_(id) {
  try { return get_('CRM_Clients', String(id || '')); } catch (e) { return null; }
}
function crmWsGuardClient_(id, missing) {
  var c = crmWsClient_(id);
  if (!c || c.deleted === '1' || !crmWsMatch_(c)) crmWsFail_(missing || 'Client not found.', 'NOT_FOUND');
  if (crmWsIsBrokerage_(crmWsOf_(c)) && !CRM_WS_CTX_.admin) crmWsFail_('Brokerage CRM is admin only.', 'FORBIDDEN');
  return c;
}
function crmWsGuardGroup_(id) {
  var g = null;
  try { g = get_('CRM_Groups', String(id || '')); } catch (e) { g = null; }
  if (!g || g.deleted === '1' || !crmWsMatch_(g)) crmWsFail_('Group not found.', 'NOT_FOUND');
  if (crmWsIsBrokerage_(crmWsOf_(g)) && !CRM_WS_CTX_.admin) crmWsFail_('Brokerage CRM is admin only.', 'FORBIDDEN');
  return g;
}
function crmWsFilterBoot_(res) {
  if (!res) return res;
  var ws = crmWsNow_();
  var ids = {};
  res.clients = (res.clients || []).filter(function (c) {
    var raw = crmWsClient_(c.id) || c;
    if (crmWsOf_(raw) !== ws) return false;
    ids[c.id] = 1;
    c.workspace = ws;
    return true;
  });
  res.groups = (res.groups || []).filter(function (g) {
    var raw = null;
    try { raw = get_('CRM_Groups', g.id); } catch (e) { raw = g; }
    return crmWsOf_(raw || g) === ws;
  }).map(function (g) {
    g.workspace = ws;
    g.count = (res.clients || []).filter(function (c) { return (c.groups || []).indexOf(g.id) >= 0; }).length;
    return g;
  });
  res.reminders = (res.reminders || []).filter(function (r) { return ids[r.clientId]; });
  if (res.emailCampaigns) {
    res.emailCampaigns = res.emailCampaigns.filter(function (c) {
      var raw = null;
      try { raw = get_('CrmEmailCampaigns', c.id); } catch (e2) { raw = c; }
      return crmWsOf_(raw || c) === ws;
    });
  }
  res.workspace = ws;
  res.brokerage = crmWsIsBrokerage_(ws);
  return res;
}
function crmWsAfterSave_(ctx, res) {
  var id = (res && (res.id || (res.client && res.client.id))) || (ctx && ctx.body && ctx.body.id);
  if (id) crmWsStamp_('CRM_Clients', id, crmWsNow_());
  if (res && res.client) res.client.workspace = crmWsNow_();
}
function crmWsSnapshotClients_() {
  var out = {};
  try {
    all_('CRM_Clients').forEach(function (c) {
      out[c.id] = { workspace: c.workspace || '', deleted: c.deleted || '', firstName: c.firstName, lastName: c.lastName, phone: c.phone, email: c.email, ownerId: c.ownerId, updatedAt: c.updatedAt, type: c.type, status: c.status, source: c.source, tags: c.tags };
    });
  } catch (e) { }
  return out;
}
function crmWsRepairImport_(before) {
  var ws = crmWsNow_();
  all_('CRM_Clients').forEach(function (c) {
    var prev = before[c.id];
    if (!prev) {
      crmWsStamp_('CRM_Clients', c.id, ws);
      return;
    }
    if (crmWsOf_(prev) === ws) return;
    var changed = prev.firstName !== c.firstName || prev.lastName !== c.lastName || prev.phone !== c.phone || prev.email !== c.email || prev.deleted !== (c.deleted || '');
    if (!changed) return;
    update_('CRM_Clients', c, { firstName: prev.firstName, lastName: prev.lastName, phone: prev.phone, email: prev.email, deleted: prev.deleted, workspace: prev.workspace, updatedAt: prev.updatedAt });
    insert_('CRM_Clients', {
      id: typeof newId_ === 'function' ? newId_('C') : ('C' + new Date().getTime()),
      ownerId: CRM_WS_CTX_.userId || c.ownerId, firstName: c.firstName, lastName: c.lastName, phone: c.phone, email: c.email,
      type: c.type || 'buyer', status: c.status || 'New Lead', source: c.source || '', tags: c.tags || '', groups: '',
      workspace: crmWsStampValue_(ws), deleted: '', createdAt: typeof nowIso_ === 'function' ? nowIso_() : new Date().toISOString()
    });
  });
}
function crmWsWithScopedClients_(fn) {
  if (typeof all_ !== 'function') return fn();
  var orig = all_;
  all_ = function (name) {
    var rows = orig(name);
    if (name === 'CRM_Clients' || name === 'CRM_Groups' || name === 'CRM_Reminders') {
      return rows.filter(function (r) { return crmWsMatch_(r); });
    }
    return rows;
  };
  try { return fn(); } finally { all_ = orig; }
}
function crmWsImportAgents_(ctx) {
  crmWsBegin_(ctx);
  if (!CRM_WS_CTX_.admin) crmWsFail_('Brokerage CRM is admin only.', 'FORBIDDEN');
  if (crmWsNow_() !== 'office') crmWsFail_('Switch to Office Roster first.', 'BAD_REQUEST');
  var have = {};
  all_('CRM_Clients').forEach(function (c) {
    if (c.deleted === '1' || crmWsOf_(c) !== 'office') return;
    var em = String(c.email || '').trim().toLowerCase();
    if (em) have[em] = 1;
  });
  var added = 0, skipped = 0;
  all_('Users').forEach(function (u) {
    if (!u || u.active === '0' || u.deleted === '1') return;
    if (u.id === ctx.user.id) { skipped++; return; }
    var role = String(u.role || u.roles || '');
    if (role.indexOf('agent') < 0 && role.indexOf('team_leader') < 0) { skipped++; return; }
    var email = String(u.email || '').trim();
    var key = email.toLowerCase();
    if (key && have[key]) { skipped++; return; }
    var first = String(u.firstName || '').trim(), last = String(u.lastName || '').trim();
    if (!first && !last) {
      var parts = String(u.name || '').trim().split(/\s+/);
      first = parts[0] || ''; last = parts.slice(1).join(' ');
    }
    if (!first && !last) { skipped++; return; }
    insert_('CRM_Clients', {
      id: typeof newId_ === 'function' ? newId_('C') : ('C' + new Date().getTime() + added),
      ownerId: ctx.user.id, firstName: first, lastName: last, phone: u.phone || '', email: email,
      type: 'buyer', status: 'Active', source: 'ENESMA', tags: 'ENESMA Agent', groups: '',
      workspace: 'office', deleted: '', createdAt: typeof nowIso_ === 'function' ? nowIso_() : new Date().toISOString(),
      updatedAt: typeof nowIso_ === 'function' ? nowIso_() : new Date().toISOString()
    });
    if (key) have[key] = 1;
    added++;
  });
  return { added: added, skipped: skipped };
}

function crmWsWrapCrm_(name, kind) {
  if (typeof CRM_ACTIONS === 'undefined' || !CRM_ACTIONS[name] || CRM_ACTIONS[name]._ws) return;
  var base = CRM_ACTIONS[name];
  var wrapped = function (ctx) {
    crmWsBegin_(ctx);
    var b = ctx.body || {};
    if (kind === 'client' && b.id) crmWsGuardClient_(b.id);
    if ((kind === 'clientId' || kind === 'addReminder' || kind === 'addNote') && b.clientId) crmWsGuardClient_(b.clientId);
    if (kind === 'group' && b.id) crmWsGuardGroup_(b.id);
    if (kind === 'note' && b.id) {
      var n = null;
      try { n = get_('CRM_Notes', String(b.id)); } catch (e) { n = null; }
      if (n) crmWsGuardClient_(n.clientId, 'Note not found.');
    }
    if (kind === 'reminder' && b.id) {
      var r = null;
      try { r = get_('CRM_Reminders', String(b.id)); } catch (e2) { r = null; }
      if (r) crmWsGuardClient_(r.clientId, 'Follow-up not found.');
    }
    if (kind === 'saveClient' && b.id) crmWsGuardClient_(b.id);
    if (kind === 'campaign' || kind === 'campSave' || kind === 'campCopy') {
      var campId = b.id || b.campaignId;
      if (campId) {
        var camp = null;
        try { camp = get_('CrmEmailCampaigns', String(campId)); } catch (e3) { camp = null; }
        if (camp && camp.scope !== 'template' && !crmWsMatch_(camp)) crmWsFail_('Campaign not found.', 'NOT_FOUND');
        if (camp && crmWsIsBrokerage_(crmWsOf_(camp)) && !CRM_WS_CTX_.admin) crmWsFail_('Brokerage CRM is admin only.', 'FORBIDDEN');
      }
      if (kind === 'campaign' && b.clientIds) {
        (b.clientIds || []).forEach(function (id) { crmWsGuardClient_(id); });
      }
    }
    var before = kind === 'import' ? crmWsSnapshotClients_() : null;
    var run = function () { return base(ctx); };
    var res = (kind === 'export' || kind === 'import') ? crmWsWithScopedClients_(run) : run();
    if (kind === 'boot') crmWsFilterBoot_(res);
    if (kind === 'getClient' && res && res.client) {
      crmWsGuardClient_(res.client.id);
      res.client.workspace = crmWsNow_();
    }
    if (kind === 'saveClient') crmWsAfterSave_(ctx, res);
    if (kind === 'saveGroup' && res && res.id) crmWsStamp_('CRM_Groups', res.id, crmWsNow_());
    if (kind === 'addReminder') {
      var rid = res && (res.id || (res.reminder && res.reminder.id));
      if (!rid && b.clientId) {
        try {
          var rems = all_('CRM_Reminders').filter(function (x) { return x.clientId === b.clientId; });
          if (rems.length) rid = rems[rems.length - 1].id;
        } catch (e4) { }
      }
      if (rid) crmWsStamp_('CRM_Reminders', rid, crmWsNow_());
    }
    if (kind === 'addNote') {
      var nid = res && (res.id || (res.note && res.note.id));
      if (nid) crmWsStamp_('CRM_Notes', nid, crmWsNow_());
    }
    if (kind === 'import') crmWsRepairImport_(before);
    if (kind === 'campSave' && res && res.campaign && res.campaign.id) crmWsStamp_('CrmEmailCampaigns', res.campaign.id, crmWsNow_());
    if (kind === 'campCopy' && res && res.campaign && res.campaign.id) crmWsStamp_('CrmEmailCampaigns', res.campaign.id, crmWsNow_());
    if (kind === 'campBoot' && res) {
      var ws = crmWsNow_();
      res.campaigns = (res.campaigns || []).filter(function (c) {
        var raw = null;
        try { raw = get_('CrmEmailCampaigns', c.id); } catch (e5) { raw = c; }
        return crmWsOf_(raw || c) === ws;
      });
    }
    return res;
  };
  wrapped._ws = 1;
  CRM_ACTIONS[name] = wrapped;
}

function crmWsWrapMsg_(name, kind) {
  if (typeof MSG_ACTIONS === 'undefined' || !MSG_ACTIONS[name] || MSG_ACTIONS[name]._ws) return;
  var base = MSG_ACTIONS[name];
  var wrapped = function (ctx) {
    if (name !== 'msgUnsubscribe') crmWsBegin_(ctx);
    var b = (ctx && ctx.body) || {};
    if (b.clientId) crmWsGuardClient_(b.clientId);
    if (b.includeIds) (b.includeIds || []).forEach(function (id) { crmWsGuardClient_(id); });
    if (kind === 'msgCamp' && b.id) {
      var camp = null;
      try { camp = get_('MsgCampaigns', String(b.id)); } catch (e) { camp = null; }
      if (camp && !crmWsMatch_(camp)) crmWsFail_('Campaign not found.', 'NOT_FOUND');
    }
    var res = base(ctx);
    if (name === 'msgBoot' && res) {
      res.campaigns = (res.campaigns || []).filter(function (c) {
        var raw = null;
        try { raw = get_('MsgCampaigns', c.id); } catch (e2) { raw = c; }
        return crmWsOf_(raw || c) === crmWsNow_();
      });
    }
    if ((name === 'msgSaveCampaign' || name === 'msgStartBlueprint') && res) {
      var id = (res.campaign && res.campaign.id) || res.id;
      if (id) crmWsStamp_('MsgCampaigns', id, crmWsNow_());
      (res.steps || []).forEach(function (s) { if (s && s.id) crmWsStamp_('MsgCampaigns', s.id, crmWsNow_()); });
    }
    return res;
  };
  wrapped._ws = 1;
  MSG_ACTIONS[name] = wrapped;
}

function crmWsInstall_() {
  if (typeof CRM_ACTIONS === 'undefined' || !CRM_ACTIONS.crmBoot) return;
  crmWsReady_();
  crmWsWrapCrm_('crmBoot', 'boot');
  crmWsWrapCrm_('crmGetClient', 'getClient');
  crmWsWrapCrm_('crmSaveClient', 'saveClient');
  crmWsWrapCrm_('crmDeleteClient', 'client');
  crmWsWrapCrm_('crmSaveGroup', 'saveGroup');
  crmWsWrapCrm_('crmDeleteGroup', 'group');
  crmWsWrapCrm_('crmAddReminder', 'addReminder');
  crmWsWrapCrm_('crmSetReminderDone', 'reminder');
  crmWsWrapCrm_('crmDeleteReminder', 'reminder');
  crmWsWrapCrm_('crmAddNote', 'addNote');
  crmWsWrapCrm_('crmDeleteNote', 'note');
  crmWsWrapCrm_('crmImportPreview', 'read');
  crmWsWrapCrm_('crmImportCommit', 'import');
  crmWsWrapCrm_('crmExport', 'export');
  crmWsWrapCrm_('crmSaveLender', 'read');
  crmWsWrapCrm_('crmDeleteLender', 'read');
  ['crmCampaignBoot', 'crmCampaignGet', 'crmCampaignSave', 'crmCampaignDelete', 'crmCampaignPause', 'crmCampaignCopy', 'crmCampaignEnroll', 'crmCampaignMembers', 'crmCampaignApprove', 'crmCampaignSendTest'].forEach(function (n) {
    var kind = n === 'crmCampaignBoot' ? 'campBoot' : n === 'crmCampaignSave' ? 'campSave' : n === 'crmCampaignCopy' ? 'campCopy' : 'campaign';
    crmWsWrapCrm_(n, kind);
  });
  if (!CRM_ACTIONS.crmImportAgents) {
    CRM_ACTIONS.crmImportAgents = crmWsImportAgents_;
    CRM_ACTIONS.crmImportAgents._ws = 1;
  }
  ['msgBoot', 'msgClient', 'msgSaveClient', 'msgLog', 'msgSendTwilio', 'msgSendEmail', 'msgPreview', 'msgSaveCampaign', 'msgApprove', 'msgCampaign', 'msgCampaignAct', 'msgStartBlueprint', 'msgDeleteItem'].forEach(function (n) {
    crmWsWrapMsg_(n, n === 'msgCampaign' || n === 'msgApprove' || n === 'msgCampaignAct' ? 'msgCamp' : 'msg');
  });
  if (typeof ACTIONS !== 'undefined' && ACTIONS.ping && !ACTIONS.ping._ws) {
    var ping = ACTIONS.ping;
    ACTIONS.ping = function () {
      var r = ping();
      r.features = (r.features || []).concat(['crm_workspace']);
      return r;
    };
    ACTIONS.ping._ws = 1;
  }
}

crmWsInstall_();

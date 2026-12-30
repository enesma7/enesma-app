/**
 * ENESMA Transaction Center · calendar-year annual cap.
 * ADD as a NEW script file named "Cap". Place it AFTER Onboarding and AgentSplit, and BEFORE Perf (Perf stays last).
 * Code.gs, Cda.gs, EBooks.gs, AgentSplit.gs and Onboarding.gs keep working if this file is not deployed yet:
 * the live frontend still reads capAmount. This file only adds columns and wraps reads.
 *
 * Existing agents have blank capProrate / capAnnual / capFirstYear / capJoinDate. Their stored capAmount stays the cap
 * for every calendar year. New onboardings that check Prorate Cap store the full annual cap and the first-year cap
 * separately. Reads return whichever cap applies to the calendar year (Pacific). Past transactions, executed CDAs
 * and ledger rows are not rewritten.
 *
 * Cap progress is counted from closed files in that calendar year. It is returned on CDA reads. It is not applied
 * to CDA line amounts (same as today: the cap is stored and returned only).
 */
(function () {
  if (typeof TABLES === 'undefined' || !TABLES.EB_Agents) return;
  ['capAnnual', 'capFirstYear', 'capProrate', 'capJoinDate'].forEach(function (c) {
    if (TABLES.EB_Agents.indexOf(c) < 0) TABLES.EB_Agents.push(c);
  });
})();

function capYmd_(v) {
  var s = String(v || '').slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : '';
}
function capPacificYmd_(d) {
  return Utilities.formatDate(d || new Date(), 'America/Los_Angeles', 'yyyy-MM-dd');
}
function capPacificYear_(d) { return Number(capPacificYmd_(d).slice(0, 4)); }
function capMoney_(v) {
  if (v === '' || v === null || v === undefined) return '';
  var n = Number(String(v).replace(/[$,\s]/g, ''));
  return isFinite(n) ? n : '';
}
function capTruthy_(v) { return v === true || v === 1 || v === '1' || v === 'true'; }
/** annual x months remaining / 12, joining month counts as a full month, nearest dollar. */
function capProrate_(annual, joinDate) {
  var cap = Number(annual);
  if (!isFinite(cap) || cap < 0) return '';
  var s = capYmd_(joinDate) || capPacificYmd_();
  var month = Number(s.slice(5, 7));
  if (!(month >= 1 && month <= 12)) return '';
  return Math.round(cap * (12 - month + 1) / 12);
}
function capSameMoney_(a, b) {
  var x = capMoney_(a), y = capMoney_(b);
  if (x === '' && (y === '' || y === null)) return true;
  if (x === '' || y === '' || y === null) return false;
  return Number(x) === Number(y);
}
function capPlanOf_(p, file) {
  p = p || {}; file = file || {};
  var prorate = capTruthy_(p.capProrate);
  var join = capYmd_(p.capJoinDate) || capYmd_(file.capJoinDate) || capYmd_(file.effectiveDate);
  var annual;
  if (!prorate) {
    /* Not prorated: capAmount is the source of truth, including a later edit or a clear.
       Blank falls back to the onboarding file cap, same as before these columns existed. */
    annual = capMoney_(p.capAmount);
    if (annual === '') annual = capMoney_(file.capBase);
  } else {
    annual = capMoney_(p.capAnnual);
    if (annual === '') annual = capMoney_(file.capAnnual);
    if (annual === '') annual = capMoney_(file.capBase);
  }
  var first = capMoney_(p.capFirstYear);
  if (first === '') first = capMoney_(file.capFirstYear);
  if (prorate && first === '' && annual !== '') first = capProrate_(annual, join || capPacificYmd_());
  if (!prorate) first = annual;
  return { capAnnual: annual, capFirstYear: first, capProrate: prorate, capJoinDate: join, capJoinYear: join ? Number(join.slice(0, 4)) : '' };
}
/** After any screen writes capAmount, keep the annual / first-year fields in step.
 *  Prorated: the posted number is the new full annual cap, unless it is the same applicable
 *  amount the form displayed. Posting 5000 back must leave annual 10000 and first year 5000.
 *  A referrer save that posts the annual base is also left alone when that base is unchanged. */
function capSyncPosted_(userId, posted, before) {
  if (!userId || posted === undefined) return null;
  before = before || {};
  var file = capFileForUser_(userId);
  var prorate = capTruthy_(before.capProrate);
  var applicable = capForYear_(before, file, capPacificYear_());
  var annualNow = capMoney_(before.capAnnual);
  if (prorate && (capSameMoney_(posted, applicable) || (annualNow !== '' && capSameMoney_(posted, annualNow)))) return null;
  capEnsureAgentCols_();
  var a = get_('EB_Agents', userId);
  if (!a) return null;
  if (!prorate) {
    var plain = capMoney_(posted);
    update_('EB_Agents', a, { capAnnual: plain === '' ? '' : String(plain), capFirstYear: plain === '' ? '' : String(plain), updatedAt: nowIso_() });
    return capPlanOf_(get_('EB_Agents', userId), file);
  }
  var join = capYmd_(before.capJoinDate) || capYmd_(file && file.capJoinDate) || capYmd_(file && file.effectiveDate) || capPacificYmd_();
  if (capMoney_(posted) === '') {
    update_('EB_Agents', a, { capAmount: '', capAnnual: '', capFirstYear: '', updatedAt: nowIso_() });
    return capPlanOf_(get_('EB_Agents', userId), file);
  }
  var annual = capMoney_(posted);
  var first = capProrate_(annual, join);
  var year = capPacificYear_();
  var shown = Number(String(join).slice(0, 4)) === year ? first : annual;
  update_('EB_Agents', a, {
    capAmount: String(shown),
    capAnnual: String(annual),
    capFirstYear: String(first),
    capProrate: '1',
    capJoinDate: join,
    updatedAt: nowIso_()
  });
  return capPlanOf_(get_('EB_Agents', userId), file);
}
function capForYear_(p, file, year) {
  var plan = capPlanOf_(p, file);
  if (plan.capAnnual === '' && plan.capFirstYear === '') return '';
  year = Number(year);
  if (plan.capProrate && plan.capJoinYear && year === plan.capJoinYear) return plan.capFirstYear;
  return plan.capAnnual === '' ? plan.capFirstYear : plan.capAnnual;
}
function capFileForUser_(userId) {
  if (!userId) return null;
  var rows = [];
  try { rows = all_('AgentFile'); } catch (e) { return null; }
  rows = rows.filter(function (f) {
    return f && f.isTest !== '1' && f.status !== 'canceled' && String(f.userId || '') === String(userId);
  }).sort(function (a, b) { return String(a.updatedAt || a.createdAt || '').localeCompare(String(b.updatedAt || b.createdAt || '')); });
  return rows.length ? rows[rows.length - 1] : null;
}
function capProfile_(userId) {
  var p = {};
  try { p = get_('EB_Agents', userId) || {}; } catch (e) { p = {}; }
  return p;
}
function capTxnYear_(t) {
  if (!t) return capPacificYear_();
  var closed = capYmd_(t.closedAt);
  if (closed) return Number(closed.slice(0, 4));
  var i = t.intake || {};
  var est = capYmd_(t.estimatedClose) || capYmd_(i.estimatedClose) || capYmd_(i.closeDate) || capYmd_(i.closingDate);
  if (est) return Number(est.slice(0, 4));
  return capPacificYear_();
}
function capIsCommercial_(t) {
  var typ = String((t && t.type) || '').toLowerCase();
  var pt = String((t && t.intake && t.intake.propertyType) || '').toLowerCase();
  return typ.indexOf('commercial') >= 0 || pt.indexOf('commercial') >= 0;
}
function capBrokerageOf_(txnId) {
  try {
    var c = typeof cdaExecuted_ === 'function' ? cdaExecuted_(txnId) : null;
    var lines = c && c.data && c.data.lines;
    if (!lines) return 0;
    var sum = 0;
    lines.forEach(function (l) { if (l && l.kind === 'brokerage') sum += Number(l.amount) || 0; });
    return Math.round(sum * 100) / 100;
  } catch (e) { return 0; }
}
/** Read-only. Does not write transactions, CDAs or ledger rows. */
function capProgress_(userId, year, exceptTxnId) {
  year = Number(year);
  var p = capProfile_(userId), file = capFileForUser_(userId);
  var cap = capForYear_(p, file, year);
  var paid = 0;
  var txns = [];
  try { txns = all_('Transactions'); } catch (e) { txns = []; }
  txns.forEach(function (t) {
    if (!t || String(t.agentId) !== String(userId)) return;
    if (exceptTxnId && String(t.id) === String(exceptTxnId)) return;
    if (t.status !== 'Closed') return;
    if (capIsCommercial_(t)) return;
    var closed = capYmd_(t.closedAt);
    if (!closed || Number(closed.slice(0, 4)) !== year) return;
    paid += capBrokerageOf_(t.id);
  });
  paid = Math.round(paid * 100) / 100;
  var capN = cap === '' ? null : Number(cap);
  return {
    year: year,
    capAmount: cap,
    capAnnual: capPlanOf_(p, file).capAnnual,
    capFirstYear: capPlanOf_(p, file).capFirstYear,
    capProrate: capPlanOf_(p, file).capProrate ? '1' : '',
    capJoinDate: capPlanOf_(p, file).capJoinDate,
    paid: paid,
    remaining: capN == null ? '' : Math.max(0, Math.round((capN - paid) * 100) / 100),
    reached: capN != null && paid + 1e-9 >= capN
  };
}
function capApplicable_(userId, year) {
  return capForYear_(capProfile_(userId), capFileForUser_(userId), year);
}
function capEnsureAgentCols_() {
  try {
    var sh = sheet_('EB_Agents');
    var last = Math.max(1, sh.getLastColumn());
    var head = sh.getRange(1, 1, 1, last).getValues()[0].map(String);
    ['capAnnual', 'capFirstYear', 'capProrate', 'capJoinDate'].forEach(function (key) {
      if (head.indexOf(key) >= 0) return;
      var c = head.length + 1;
      if (sh.getMaxColumns() < c) sh.insertColumnsAfter(sh.getMaxColumns(), c - sh.getMaxColumns());
      sh.getRange(1, c).setValue(key);
      head.push(key);
    });
  } catch (e) { console.error('cap columns: ' + (e && e.message || e)); }
}
/** Write the annual cap and, when prorated, the first-year cap. Does not change split or past deals. */
function capSavePlan_(userId, annual, prorate, joinDate) {
  if (!userId) return null;
  capEnsureAgentCols_();
  var cap = capMoney_(annual);
  if (cap === '' || isNaN(cap) || cap < 0) return null;
  var join = capYmd_(joinDate) || capPacificYmd_();
  var on = !!prorate;
  var first = on ? capProrate_(cap, join) : cap;
  var year = capPacificYear_();
  var applicable = on && Number(join.slice(0, 4)) === year ? first : cap;
  var a = get_('EB_Agents', userId) || insert_('EB_Agents', { id: userId, updatedAt: nowIso_() });
  update_('EB_Agents', a, {
    capAmount: String(applicable),
    capAnnual: String(cap),
    capFirstYear: String(first),
    capProrate: on ? '1' : '',
    capJoinDate: on ? join : '',
    updatedAt: nowIso_()
  });
  return capProgress_(userId, year);
}

/* Reads return the cap for the current Pacific calendar year, so January 1 rolls a prorated first year back to the annual cap. */
(function () {
  if (typeof cdaSplit_ === 'function') {
    var baseSplit = cdaSplit_;
    cdaSplit_ = function (userId) {
      var r = baseSplit(userId) || {};
      var cap = capApplicable_(userId, capPacificYear_());
      if (cap !== '') r.capAmount = cap;
      return r;
    };
  }
  if (typeof asResolveSplit_ === 'function') {
    var baseResolve = asResolveSplit_;
    asResolveSplit_ = function (userId) {
      var r = baseResolve(userId) || {};
      var cap = capApplicable_(userId, capPacificYear_());
      if (cap !== '') { r.capAmount = cap; r.capSource = r.capSource || 'profile'; }
      return r;
    };
  }
  if (typeof ebAgents_ === 'function') {
    var baseAgents = ebAgents_;
    ebAgents_ = function () {
      return baseAgents().map(function (a) {
        var cap = capApplicable_(a.id, capPacificYear_());
        if (cap !== '') a.capAmount = cap;
        var plan = capPlanOf_(capProfile_(a.id), capFileForUser_(a.id));
        a.capAnnual = plan.capAnnual;
        a.capFirstYear = plan.capFirstYear;
        a.capProrate = plan.capProrate ? '1' : '';
        a.capJoinDate = plan.capJoinDate;
        return a;
      });
    };
  }
  if (typeof ACTIONS !== 'undefined' && ACTIONS.listUsers) {
    var baseList = ACTIONS.listUsers;
    ACTIONS.listUsers = function (ctx) {
      var out = baseList(ctx);
      var list = Array.isArray(out) ? out : (out && out.users) || [];
      list.forEach(function (pu) {
        if (!pu || !pu.id) return;
        var cap = capApplicable_(pu.id, capPacificYear_());
        if (cap !== '') pu.capAmount = cap;
      });
      return out;
    };
  }
  if (typeof saveAgentSplit_ === 'function') {
    var baseSaveSplit = saveAgentSplit_;
    saveAgentSplit_ = function (userId, splitPct, capAmount, capNote) {
      var before = capProfile_(userId);
      var out = baseSaveSplit(userId, splitPct, capAmount, capNote);
      if (capAmount !== undefined) capSyncPosted_(userId, capAmount, before);
      return out;
    };
  }
  if (typeof ACTIONS !== 'undefined' && ACTIONS.setAgentSplit) {
    var baseSet = ACTIONS.setAgentSplit;
    ACTIONS.setAgentSplit = function (ctx) {
      var out = baseSet(ctx);
      var uid = String((ctx.body && ctx.body.userId) || '');
      var cap = capApplicable_(uid, capPacificYear_());
      if (out && cap !== '') out.capAmount = cap;
      return out;
    };
  }
  if (typeof EB_ACTIONS !== 'undefined' && EB_ACTIONS.ebSaveAgentProfile) {
    var baseEbSave = EB_ACTIONS.ebSaveAgentProfile;
    EB_ACTIONS.ebSaveAgentProfile = function (ctx) {
      var prof = (ctx.body && ctx.body.profile) || {};
      var uid = String(prof.userId || '');
      var before = capProfile_(uid);
      var out = baseEbSave(ctx);
      if (prof.capAmount !== undefined) capSyncPosted_(uid, prof.capAmount, before);
      if (out && out.agent) {
        var cap = capApplicable_(uid, capPacificYear_());
        if (cap !== '') out.agent.capAmount = cap;
      }
      return out;
    };
  }
  if (typeof CDA_ACTIONS !== 'undefined' && CDA_ACTIONS.cdaGet) {
    var baseGet = CDA_ACTIONS.cdaGet;
    CDA_ACTIONS.cdaGet = function (ctx) {
      var out = baseGet(ctx);
      var t = null;
      try { t = get_('Transactions', String(ctx.body.txnId || '')); } catch (e) { t = null; }
      if (!t || !t.agentId) return out;
      var year = capTxnYear_(t);
      var prog = capProgress_(t.agentId, year, t.id);
      if (prog.capAmount !== '') out.capAmount = prog.capAmount;
      out.capYear = prog.year;
      out.capPaid = prog.paid;
      out.capRemaining = prog.remaining;
      out.capReached = prog.reached;
      out.capAnnual = prog.capAnnual;
      if (out.fileAgent && out.fileAgent.id === t.agentId && prog.capAmount !== '') out.fileAgent.capAmount = prog.capAmount;
      if (out.agentDetails && out.agentDetails[t.agentId] && prog.capAmount !== '') out.agentDetails[t.agentId].capAmount = prog.capAmount;
      return out;
    };
  }
  if (typeof CDA_ACTIONS !== 'undefined' && CDA_ACTIONS.cdaLookupAgent) {
    var baseLook = CDA_ACTIONS.cdaLookupAgent;
    CDA_ACTIONS.cdaLookupAgent = function (ctx) {
      var out = baseLook(ctx);
      var t = null;
      try { t = get_('Transactions', String(ctx.body.txnId || '')); } catch (e) { t = null; }
      var id = String((ctx.body && (ctx.body.userId || ctx.body.agentId)) || '');
      if (out && out.agent && id) {
        var year = capTxnYear_(t);
        var cap = capApplicable_(id, year);
        if (cap !== '') out.agent.capAmount = cap;
      }
      return out;
    };
  }
})();

ACTIONS.capStatus = function (ctx) {
  var uid = String((ctx.body && ctx.body.userId) || (ctx.user && ctx.user.id) || '');
  var admin = ctx.role === 'admin';
  if (!admin && (!ctx.user || ctx.user.id !== uid)) fail_('Not allowed.', 'FORBIDDEN');
  var year = Number((ctx.body && ctx.body.year) || capPacificYear_());
  return capProgress_(uid, year, ctx.body && ctx.body.txnId);
};
if (typeof READ_ACTIONS !== 'undefined') READ_ACTIONS.capStatus = true;

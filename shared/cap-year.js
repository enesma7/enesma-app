/* Calendar-year annual cap. Year boundaries are Pacific time.
   Proration, when chosen at onboarding: annual cap x months remaining / 12,
   counting the joining month as a full month, rounded to the nearest dollar. */
(function (root) {
  'use strict';

  function pacificYmd(d) {
    d = d || new Date();
    return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Los_Angeles', year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
  }
  function pacificYear(d) { return Number(pacificYmd(d).slice(0, 4)); }
  function ymd(v) {
    var s = String(v || '').slice(0, 10);
    return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : '';
  }
  function yearOf(v, fallback) {
    var s = ymd(v);
    if (s) return Number(s.slice(0, 4));
    return fallback == null ? pacificYear() : Number(fallback);
  }
  function money(v) {
    if (v === '' || v == null) return '';
    var n = Number(String(v).replace(/[$,\s]/g, ''));
    return isFinite(n) ? n : '';
  }
  function prorateCap(annual, joinDate) {
    var cap = Number(annual);
    if (!isFinite(cap) || cap < 0) return '';
    var s = ymd(joinDate) || pacificYmd();
    var month = Number(s.slice(5, 7));
    if (!(month >= 1 && month <= 12)) return '';
    var months = 12 - month + 1;
    return Math.round(cap * months / 12);
  }
  function truthy(v) { return v === true || v === 1 || v === '1' || v === 'true' || v === 'yes'; }
  function planFrom(profile) {
    profile = profile || {};
    var annual = money(profile.capAnnual);
    if (annual === '') annual = money(profile.capAmount);
    if (annual === '') annual = money(profile.capBase);
    var prorate = truthy(profile.capProrate);
    var join = ymd(profile.capJoinDate) || ymd(profile.effectiveDate) || '';
    var first = money(profile.capFirstYear);
    if (prorate && first === '' && annual !== '') first = prorateCap(annual, join || pacificYmd());
    if (!prorate) first = annual;
    return {
      capAnnual: annual,
      capFirstYear: first,
      capProrate: prorate,
      capJoinDate: join,
      capJoinYear: join ? Number(join.slice(0, 4)) : ''
    };
  }
  /* Existing agents have no prorate fields: the stored cap is the cap for every calendar year. */
  function capForYear(profile, year) {
    var plan = planFrom(profile);
    if (plan.capAnnual === '' && plan.capFirstYear === '') return '';
    year = Number(year);
    if (plan.capProrate && plan.capJoinYear && year === plan.capJoinYear) return plan.capFirstYear;
    return plan.capAnnual === '' ? plan.capFirstYear : plan.capAnnual;
  }
  function txnYear(txn, today) {
    txn = txn || {};
    var closed = ymd(txn.closedAt);
    if (closed) return Number(closed.slice(0, 4));
    var est = ymd(txn.estimatedClose) || ymd(txn.closeDate) || ymd((txn.intake || {}).estimatedClose) || ymd((txn.intake || {}).closeDate);
    if (est) return Number(est.slice(0, 4));
    return pacificYear(today);
  }
  function isCommercial(txn) {
    var t = String((txn && (txn.type || (txn.intake && txn.intake.propertyType))) || '').toLowerCase();
    return t.indexOf('commercial') >= 0;
  }
  /* Progress is brokerage dollars on closed files whose close date falls in that Pacific calendar year.
     The current file is left out so a CDA can see what was already paid before this closing.
     Commercial commission does not count toward the cap. */
  function capProgress(profile, year, deals, exceptTxnId) {
    year = Number(year);
    var cap = capForYear(profile, year);
    var paid = 0;
    (deals || []).forEach(function (d) {
      if (!d || (exceptTxnId && String(d.txnId || d.id) === String(exceptTxnId))) return;
      if (String(d.status || '') !== 'Closed' && d.closed !== true) return;
      if (isCommercial(d)) return;
      if (yearOf(d.closedAt) !== year) return;
      var amt = Number(d.brokerage);
      if (isFinite(amt) && amt > 0) paid += amt;
    });
    paid = Math.round(paid * 100) / 100;
    var capN = cap === '' ? null : Number(cap);
    return {
      year: year,
      capAmount: cap,
      paid: paid,
      remaining: capN == null ? '' : Math.max(0, Math.round((capN - paid) * 100) / 100),
      reached: capN != null && paid + 1e-9 >= capN
    };
  }

  var api = {
    pacificYmd: pacificYmd, pacificYear: pacificYear, prorateCap: prorateCap, planFrom: planFrom,
    capForYear: capForYear, txnYear: txnYear, capProgress: capProgress, isCommercial: isCommercial
  };
  root.TCCapYear = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);

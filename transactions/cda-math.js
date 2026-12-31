/* CDA line math shared by the Transaction Center UI and the demo backend.
 * Editable CDA amounts are recalculated here. Brokerage is a percent of full gross; the $200 compliance fee comes off the primary agent.
 * The agent split comes from the CDA override, the agent record, or the backend's suggested lines. There is no stand-in percent. */
(function (root) {
  'use strict';
  var ADMIN_FEE = 200;
  var BROKER_NAME = 'ENESMA Realty';
  var OFFICE_MAIL = '8311 Haven Ave #150, Rancho Cucamonga, CA 91730';
  var KINDS = ['brokerage', 'primary', 'co_list', 'co_buyer', 'referral_inhouse', 'referral_outside', 'tc_fee', 'admin_fee', 'other', 'credit'];
  var EBOOKS = ['brokerage', 'admin_fee', 'primary', 'co_list', 'co_buyer', 'referral_inhouse'];
  /* CDA UI titles and subtitles use title case. Kind ids stay snake_case. */
  var LABELS = {
    brokerage: 'ENESMA Realty (Brokerage)',
    primary: 'Primary Agent',
    co_list: 'Co-Listing Agent',
    co_buyer: 'Co-Buyer Agent',
    referral_inhouse: 'Referral · In-House Agent',
    referral_outside: 'Referral · Outside',
    tc_fee: 'TC Fee',
    admin_fee: 'Compliance Fee',
    other: 'Other',
    credit: 'Credit / Paying From Closing'
  };
  var AGENT_KINDS = { primary: 1, co_list: 1, co_buyer: 1, referral_inhouse: 1 };
  /* These amounts come out of the primary agent. They are not taken off gross before the split. */
  var DEDUCT_FROM_PRIMARY = { co_list: 1, co_buyer: 1, referral_inhouse: 1, referral_outside: 1, tc_fee: 1, other: 1, credit: 1 };

  function round2(n) { n = Number(n); if (!isFinite(n)) return 0; return Math.round(n * 100) / 100; }
  function num(v) { var n = parseFloat(String(v == null ? '' : v).replace(/[$,%\s]/g, '')); return isNaN(n) ? 0 : n; }
  function blank(kind) { return { kind: kind, amount: '', name: '', agentId: '', vendorId: '', pct: '', note: '' }; }
  function isCdaItem(it) {
    if (!it) return false;
    var code = String(it.code || '');
    if (code === 'P_CDA_COMMISSION_DISBURSEMENT_' || code === 'CDA') return true;
    var title = String(it.baseTitle || it.title || '');
    return /^CDA\b/i.test(title) || /commission disbursement authorization/i.test(title);
  }
  function cloneLine(l) {
    l = l || {};
    var amt = l.amount === '' || l.amount == null ? '' : round2(num(l.amount));
    return { kind: String(l.kind || ''), amount: amt, name: String(l.name || ''), agentId: String(l.agentId || ''), vendorId: String(l.vendorId || ''), pct: l.pct === '' || l.pct == null ? '' : l.pct, note: String(l.note || '') };
  }
  function ensureAdmin(lines, adminFee) {
    var fee = adminFee == null || adminFee === '' ? ADMIN_FEE : round2(num(adminFee));
    var out = (lines || []).map(cloneLine).filter(function (l) { return KINDS.indexOf(l.kind) >= 0; });
    var a = null;
    out.forEach(function (l) { if (l.kind === 'admin_fee' && !a) a = l; });
    if (!a) out.push(Object.assign(blank('admin_fee'), { amount: fee, name: BROKER_NAME, note: OFFICE_MAIL }));
    else { if (a.amount === '' || a.amount == null) a.amount = fee; if (!a.name) a.name = BROKER_NAME; a.note = adminFeeNote(a.note); }
    return out;
  }
  function sumLines(lines) {
    var s = 0;
    (lines || []).forEach(function (l) { if (l.amount === '' || l.amount == null) return; s += round2(num(l.amount)); });
    return round2(s);
  }
  /* Primary is whatever is left of locked gross after every other line. A negative remainder
     or a sum that is not the locked gross is a mismatch, even if the two cancel out. */
  function settlement(lines, gross) {
    var g = round2(num(gross)), others = 0, pri = null;
    (lines || []).forEach(function (l) {
      if (!l) return;
      if (l.kind === 'primary') { if (!pri) pri = l; return; }
      if (l.amount === '' || l.amount == null) return;
      others = round2(others + round2(num(l.amount)));
    });
    var hasPri = !!(pri && pri.amount !== '' && pri.amount != null);
    var primary = hasPri ? round2(num(pri.amount)) : null;
    var sum = sumLines(lines);
    var diff = round2(sum - g);
    var remainder = round2(g - others);
    var under = primary != null && primary < 0;
    return { sum: sum, gross: g, diff: diff, primary: primary, remainder: remainder, others: others, under: under, mismatch: diff !== 0 || under };
  }
  function grossOf(header) { return round2(header && header.totalGross); }
  /* Broker check ENESMA deposits: brokerage, compliance fee, and any other line payable to ENESMA Realty. Agent splits are paid at closing. */
  function enesmaPayable(lines) {
    var total = 0;
    (lines || []).forEach(function (l) {
      var amt = round2(num(l && l.amount));
      if (!(amt > 0)) return;
      var kind = String((l && l.kind) || '');
      if (AGENT_KINDS[kind]) return;
      var name = String((l && l.name) || '').trim().toLowerCase();
      if (kind === 'brokerage' || kind === 'admin_fee' || name === 'enesma realty') total = round2(total + amt);
    });
    return total;
  }
  function finiteSplit(v) {
    if (v === '' || v == null) return null;
    var n = Number(v);
    return isFinite(n) ? n : null;
  }
  /* null when this agent has no split. Callers must not invent a percent. */
  function splitOf(agent) {
    var n = finiteSplit(agent && agent.splitPct);
    if (n == null) return null;
    return { split: n, source: (agent && agent.splitSource) || 'profile' };
  }
  function overridesOf(pack) {
    if (!pack) return {};
    var header = pack.header || {};
    var cda = pack.cda || {};
    var data = cda.data || {};
    return header.overrides || pack.overrides || data.overrides || cda.overrides || {};
  }
  function keepLinesOn(ov) {
    if (!ov) return false;
    var v = ov.keepLines;
    return v === true || v === 1 || v === '1' || v === 'true';
  }
  function feeOf(pack) {
    var ov = overridesOf(pack);
    if (ov && ov.adminFee !== '' && ov.adminFee != null && isFinite(Number(ov.adminFee))) return ov.adminFee;
    if (pack && pack.adminFee != null && pack.adminFee !== '') return pack.adminFee;
    return ADMIN_FEE;
  }
  /* Broker percent baked into the backend's suggested brokerage line, when no agent record has a split. */
  function impliedSplitFromLines(lines, gross) {
    var g = round2(num(gross));
    var pri = null, bro = null;
    (lines || []).forEach(function (l) {
      if (!l) return;
      if (l.kind === 'primary' && !pri) pri = l;
      else if (l.kind === 'brokerage' && !bro) bro = l;
    });
    var fromPct = finiteSplit(pri && pri.pct);
    if (fromPct != null) return fromPct;
    if (!(g > 0) || !bro || bro.amount === '' || bro.amount == null) return null;
    return round2(100 - (round2(num(bro.amount)) / g * 100));
  }
  /* Admin override, then the pack split / agent details / file agent, then the agents list, then the suggested lines. */
  function splitAgentForEdit(pack) {
    pack = pack || {};
    var header = pack.header || {};
    var id = header.agentId || '';
    var ov = overridesOf(pack);
    var details = (pack.agentDetails && id && pack.agentDetails[id]) || null;
    var fileAgent = pack.fileAgent || null;
    if (fileAgent && id && fileAgent.id && fileAgent.id !== id) fileAgent = null;
    var brief = null;
    (pack.agents || []).forEach(function (a) { if (!brief && a && a.id === id) brief = a; });
    function pick(n, source, cap) {
      var base = Object.assign({}, brief || {}, fileAgent || {}, details || {});
      base.id = base.id || id;
      base.name = base.name || header.agentName || '';
      base.splitPct = n;
      base.splitSource = source;
      if (cap !== undefined && cap !== null && (base.capAmount === '' || base.capAmount == null)) base.capAmount = cap;
      return base;
    }
    var ovSplit = finiteSplit(ov.splitPct);
    if (ovSplit != null) return pick(ovSplit, 'override', ov.capAmount);
    var top = finiteSplit(pack.agentSplitPct);
    if (top != null) return pick(top, pack.splitSource && pack.splitSource !== 'missing' ? pack.splitSource : 'profile', pack.capAmount);
    var detN = finiteSplit(details && details.splitPct);
    if (detN != null) return pick(detN, 'profile', details.capAmount);
    var fileN = finiteSplit(fileAgent && fileAgent.splitPct);
    if (fileN != null) return pick(fileN, 'profile', fileAgent.capAmount);
    var briefN = finiteSplit(brief && brief.splitPct);
    if (briefN != null) return pick(briefN, 'profile', brief.capAmount);
    var implied = impliedSplitFromLines(pack.suggested, grossOf(header));
    if (implied != null) return pick(implied, 'suggested');
    return null;
  }
  function usd(n) {
    if (n === '' || n == null) return '';
    var x = round2(num(n)), sign = x < 0 ? '-' : '';
    return sign + '$' + Math.abs(x).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }
  function agentAddress(agent) {
    if (!agent) return '';
    return String(agent.address || agent.w9Address || agent.mailTo || agent.mailingAddress || '').replace(/\s+/g, ' ').trim();
  }
  /* Suggest sometimes stores the fee explanation in admin_fee.note. That text is not a mailing
     address. Mail to is the ENESMA Realty office unless a real address is already stored. */
  function mailToText(v) {
    return String(v == null ? '' : v).split(/\r?\n/).map(function (s) {
      return s.replace(/\s+/g, ' ').replace(/,\s*$/, '').trim();
    }).filter(Boolean).join(', ');
  }
  function adminFeeNote(note) {
    var n = mailToText(note);
    if (!n || /admin fee|compliance fee|per-transaction|per transaction|deducted from/i.test(n)) return OFFICE_MAIL;
    return n;
  }
  /* Brokerage = broker % of the full locked gross. It is not reduced by added payees.
     Outside referral is not taken off gross before that split. Compliance fee and every added
     payee (co-list, co-buyer, in-house referral, outside referral, TC, other, credit)
     come out of the primary agent only.
     $12,600 at 90/10 with a $6,300 outside referral → brokerage $1,260.00, admin $200.00, agent $4,840.00.
     $12,800 at 90/10 with no extras → brokerage $1,280.00, agent $11,320.00, admin $200.00. */
  function rebalanceAmounts(lines, gross, splitPct, adminFee) {
    var g = round2(num(gross));
    var sp = Number(splitPct);
    var known = splitPct !== '' && splitPct != null && isFinite(sp);
    var fee = adminFee == null || adminFee === '' ? ADMIN_FEE : round2(num(adminFee));
    var extras = 0;
    (lines || []).forEach(function (l) {
      if (!l || !DEDUCT_FROM_PRIMARY[l.kind] || l.amount === '' || l.amount == null) return;
      extras = round2(extras + round2(num(l.amount)));
    });
    return {
      gross: g, split: known ? sp : null, extras: extras, admin: fee,
      brokerage: known ? round2(g * (100 - sp) / 100) : '',
      brokerPct: known ? round2(100 - sp) : '',
      primary: known ? round2(g * sp / 100 - fee - extras) : ''
    };
  }
  function applySplitLines(lines, header, agent, adminFee, agents) {
    var gross = grossOf(header), sp = splitOf(agent);
    var fee = adminFee == null || adminFee === '' ? ADMIN_FEE : round2(num(adminFee));
    var out = ensureSkeleton(lines || [], header, fee);
    var bro = null, pri = null, adm = null;
    out.forEach(function (l) {
      if (l.kind === 'brokerage' && !bro) bro = l;
      else if (l.kind === 'primary' && !pri) pri = l;
      else if (l.kind === 'admin_fee' && !adm) adm = l;
    });
    if (!sp) {
      bro.amount = '';
      bro.pct = '';
      if (!bro.name) bro.name = BROKER_NAME;
      if (!String(bro.note || '').trim()) bro.note = OFFICE_MAIL;
      pri.amount = '';
      pri.pct = '';
      if (!pri.agentId) pri.agentId = (header && header.agentId) || (agent && agent.id) || '';
      if (!pri.name) pri.name = (header && header.agentName) || (agent && agent.name) || '';
      if (!String(pri.note || '').trim()) pri.note = agentAddress(agent);
      if (adm.amount === '' || adm.amount == null) adm.amount = fee;
      if (!adm.name) adm.name = BROKER_NAME;
      adm.note = adminFeeNote(adm.note);
      out.forEach(function (l) {
        if (!AGENT_KINDS[l.kind] || l === pri || String(l.note || '').trim() || !l.agentId) return;
        var who = (agents || []).filter(function (a) { return a.id === l.agentId; })[0];
        var mail = agentAddress(who);
        if (mail) l.note = mail;
      });
      var open = out.filter(function (l) { return l !== pri && l !== bro && l !== adm; });
      return [pri, bro, adm].concat(open);
    }
    var plan = rebalanceAmounts(out, gross, sp.split, fee);
    bro.amount = plan.brokerage;
    bro.pct = plan.brokerPct;
    if (!bro.name) bro.name = BROKER_NAME;
    if (!String(bro.note || '').trim()) bro.note = OFFICE_MAIL;
    adm.amount = plan.admin;
    if (!adm.name) adm.name = BROKER_NAME;
    adm.note = adminFeeNote(adm.note);
    pri.amount = plan.primary;
    pri.pct = sp.split;
    if (!pri.agentId) pri.agentId = (header && header.agentId) || (agent && agent.id) || '';
    if (!pri.name) pri.name = (header && header.agentName) || (agent && agent.name) || '';
    if (!String(pri.note || '').trim()) pri.note = agentAddress(agent);
    out.forEach(function (l) {
      if (!AGENT_KINDS[l.kind] || l === pri || String(l.note || '').trim() || !l.agentId) return;
      var who = (agents || []).filter(function (a) { return a.id === l.agentId; })[0];
      var mail = agentAddress(who);
      if (mail) l.note = mail;
    });
    var rest = out.filter(function (l) { return l !== pri && l !== bro && l !== adm; });
    return [pri, bro, adm].concat(rest);
  }
  function fallbackSuggest(header, agent, adminFee) {
    var sp = splitOf(agent);
    var cap = agent && agent.capAmount !== '' && agent.capAmount != null ? agent.capAmount : '';
    if (!sp) return { split: null, source: 'missing', capAmount: cap, lines: applySplitLines([], header, agent, adminFee) };
    return { split: sp.split, source: sp.source, capAmount: cap, lines: applySplitLines([], header, agent, adminFee) };
  }
  function ensureSkeleton(lines, header, adminFee) {
    var out = ensureAdmin(lines, adminFee);
    if (!out.some(function (l) { return l.kind === 'brokerage'; })) out.unshift(Object.assign(blank('brokerage'), { name: BROKER_NAME }));
    if (!out.some(function (l) { return l.kind === 'primary'; })) {
      var at = out.some(function (l) { return l.kind === 'brokerage'; }) ? 1 : 0;
      out.splice(at, 0, Object.assign(blank('primary'), { name: (header && header.agentName) || '', agentId: (header && header.agentId) || '' }));
    }
    return out;
  }
  function linesForEdit(pack) {
    var cda = pack && pack.cda;
    var saved = cda && cda.lines && cda.lines.length;
    var status = cda && cda.status;
    var useSaved = saved && (status === 'draft' || status === 'sent' || status === 'executed');
    var header = pack && pack.header;
    var fee = feeOf(pack);
    if (useSaved && status !== 'draft') return ensureSkeleton(cda.lines, header, fee);
    if (keepLinesOn(overridesOf(pack)) && saved) return ensureSkeleton(cda.lines, header, fee);
    var agent = splitAgentForEdit(pack);
    var seed = saved ? cda.lines : ((pack && pack.suggested) || []);
    if (!splitOf(agent)) {
      if (useSaved) return ensureSkeleton(cda.lines, header, fee);
      return applySplitLines(seed, header, agent, fee, pack && pack.agents);
    }
    return applySplitLines(seed, header, agent, fee, pack && pack.agents);
  }
  function booksLines(lines) {
    var byKey = {};
    (lines || []).forEach(function (l) {
      if (EBOOKS.indexOf(l.kind) < 0) return;
      var amt = round2(num(l.amount));
      if (!(amt > 0)) return;
      if (l.kind === 'brokerage' || l.kind === 'admin_fee') {
        var b = byKey[l.kind] || { kind: l.kind, amount: 0, name: l.name || BROKER_NAME, agentId: '' };
        b.amount = round2(b.amount + amt); if (l.name) b.name = l.name; byKey[l.kind] = b; return;
      }
      if (!l.agentId) return;
      var k = 'agent:' + l.agentId;
      var a = byKey[k] || { kind: l.kind, amount: 0, name: l.name || '', agentId: l.agentId };
      a.amount = round2(a.amount + amt); if (!a.name && l.name) a.name = l.name; byKey[k] = a;
    });
    return Object.keys(byKey).map(function (k) { return byKey[k]; });
  }
  function sideLabel(side, type) {
    var map = { buyer: 'Buyer', seller: 'Seller', both: 'Both sides', tenant: 'Tenant', landlord: 'Landlord' };
    if (map[side]) return map[side];
    if (type === 'listing' || type === 'lease_listing') return 'Seller';
    if (type === 'referral') return 'Referral';
    return side || '';
  }
  function commFilled(i, k) { return i[k] !== undefined && i[k] !== ''; }
  function legacyCommission(i, price) {
    var key = ['commission', 'listingCommission', 'buyerBrokerComp', 'referralFee'].filter(function (k) { return commFilled(i, k); })[0];
    var raw = key ? num(i[key]) : 0;
    var commissionType = key && i[key + 'Type'] === 'amount' ? 'amount' : 'percent';
    return { raw: raw, commissionType: commissionType, totalGross: commissionType === 'amount' ? round2(raw) : round2(price * raw / 100) };
  }
  function oneCommission(i, k, price) {
    var raw = num(i[k]);
    var commissionType = i[k + 'Type'] === 'amount' ? 'amount' : 'percent';
    return { raw: raw, commissionType: commissionType, totalGross: commissionType === 'amount' ? round2(raw) : round2(price * raw / 100) };
  }
  /* Purchase and lease: seller/landlord use the listing side, buyer/tenant the buyer side, both the sum.
     An empty side field keeps the old first-non-empty order. Listing, lease-listing, and referral stay on that order. */
  function sideCommission(t, i, price) {
    var type = (t && t.type) || '', side = (t && t.side) || '';
    if (type !== 'purchase' && type !== 'lease') return legacyCommission(i, price);
    if ((side === 'seller' || side === 'landlord') && commFilled(i, 'listingCommission')) return oneCommission(i, 'listingCommission', price);
    if ((side === 'buyer' || side === 'tenant') && commFilled(i, 'buyerBrokerComp')) return oneCommission(i, 'buyerBrokerComp', price);
    if (side === 'both' && commFilled(i, 'listingCommission') && commFilled(i, 'buyerBrokerComp')) {
      var L = oneCommission(i, 'listingCommission', price), B = oneCommission(i, 'buyerBrokerComp', price);
      var totalGross = round2(L.totalGross + B.totalGross);
      if (L.commissionType === 'percent' && B.commissionType === 'percent') return { raw: round2(L.raw + B.raw), commissionType: 'percent', totalGross: totalGross };
      return { raw: totalGross, commissionType: 'amount', totalGross: totalGross };
    }
    return legacyCommission(i, price);
  }
  function headerFromTxn(t) {
    var i = (t && t.intake) || {};
    var type = (t && t.type) || '';
    var sideAware = type === 'purchase' || type === 'lease';
    var price = sideAware
      ? (num(i.finalPrice) || num(i.purchasePrice) || num(i.listPrice) || num(i.monthlyRent))
      : (num(i.finalPrice) || num(i.purchasePrice) || num(i.salePrice) || num(i.price) || num(i.listPrice) || num(i.monthlyRent));
    var picked = sideCommission(t, i, price);
    var raw = picked.raw;
    var commissionType = picked.commissionType;
    var totalGross = picked.totalGross;
    var street = [i.address || t.address || '', i.unit].filter(Boolean).join(i.unit && /^(apt|unit|ste|suite|#)/i.test(i.unit) ? ' ' : i.unit ? ' #' : '');
    var city = i.city || t.city || '', st = (i.state || 'CA'), zip = i.zip || t.zip || '';
    var line2 = city ? (city + ', ' + st + (zip ? ' ' + zip : '')) : (zip ? st + ' ' + zip : '');
    return {
      address: [street, line2].filter(Boolean).join(', '),
      street: String(street || '').replace(/\s+/g, ' ').trim(),
      city: String(city || '').replace(/\s+/g, ' ').trim(),
      state: String(i.state || '').replace(/\s+/g, ' ').trim(),
      zip: String(zip || '').replace(/\s+/g, ' ').trim(),
      price: round2(price),
      commission: raw,
      commissionType: commissionType,
      totalGross: totalGross,
      escrowNumber: i.escrowNumber || '',
      escrowCompany: i.escrowCompany || '',
      escrowOfficer: i.escrowOfficer || '',
      escrowEmail: i.escrowEmail || '',
      agentId: t.agentId || '',
      agentName: t.agentName || '',
      side: t.side || '',
      type: t.type || ''
    };
  }
  function pdfAmount(n) { return usd(n); }
  function joinBits(list) { return list.filter(Boolean).join('; '); }
  function pdfFields(header, lines) {
    header = header || {}; lines = ensureAdmin(lines, ADMIN_FEE);
    function rows(kind) { return lines.filter(function (l) { return l.kind === kind && (num(l.amount) || l.name); }); }
    var ref = rows('referral_inhouse').concat(rows('referral_outside'));
    var extra = rows('co_list').concat(rows('co_buyer'), rows('other'), rows('credit'));
    var bro = rows('brokerage')[0] || { name: BROKER_NAME, amount: 0, note: '' };
    var ag = rows('primary')[0] || { name: header.agentName || '', amount: 0, note: '' };
    var tc = rows('tc_fee')[0] || { name: '', amount: 0, note: '' };
    var ad = rows('admin_fee')[0] || { name: BROKER_NAME, amount: ADMIN_FEE, note: '' };
    var refAmt = round2(ref.reduce(function (s, l) { return s + num(l.amount); }, 0));
    var extraAmt = round2(extra.reduce(function (s, l) { return s + num(l.amount); }, 0));
    var pct = header.commissionType === 'amount'
      ? (num(header.price) ? round2(num(header.totalGross) / num(header.price) * 100) : '')
      : header.commission;
    var officer = [header.escrowOfficer, header.escrowEmail].filter(Boolean).join(' · ');
    var disbursed = round2(num(bro.amount) + num(ag.amount) + num(tc.amount) + num(ad.amount) + refAmt + extraAmt);
    var otherName = extra.map(function (l) {
      var label = LABELS[l.kind] || l.kind;
      var who = l.name || '';
      return (extra.length > 1 ? label + (who ? ': ' + who : '') + (num(l.amount) ? ' $' + pdfAmount(l.amount) : '') : (who || label));
    }).join('; ');
    return {
      date: (function () {
        var d = String(header.date || '').trim();
        return /^\d{4}-\d{2}-\d{2}$/.test(d) ? d : new Date().toISOString().slice(0, 10);
      })(),
      agent_name: header.agentName || '',
      property_address: header.address || '',
      sales_price: header.price ? usd(header.price) : '',
      commission_pct: pct === '' || pct == null ? '' : String(round2(num(pct))),
      escrow_number: header.escrowNumber || '',
      escrow_company: header.escrowCompany || '',
      escrow_officer: officer,
      agent_represents: sideLabel(header.side, header.type),
      payee1_payee: bro.name || BROKER_NAME,
      payee1_amount: pdfAmount(bro.amount),
      payee1_mail_to: mailToText(bro.note),
      agent_payee: ag.name || header.agentName || '',
      agent_amount: pdfAmount(ag.amount),
      agent_mail_to: mailToText(ag.note),
      tc_fee_payee: tc.name || '',
      tc_fee_amount: pdfAmount(tc.amount),
      tc_fee_mail_to: mailToText(tc.note),
      admin_fee_payee: ad.name || BROKER_NAME,
      admin_fee_amount: pdfAmount(ad.amount || ADMIN_FEE),
      admin_fee_mail_to: adminFeeNote(ad.note),
      referral_payee: joinBits(ref.map(function (l) { return l.name || LABELS[l.kind]; })),
      referral_amount: pdfAmount(refAmt),
      referral_mail_to: joinBits(ref.map(function (l) { return mailToText(l.note); })),
      other_payee: otherName,
      other_amount: pdfAmount(extraAmt),
      other_mail_to: joinBits(extra.map(function (l) { return mailToText(l.note); })),
      total_gross_commission: header.totalGross ? usd(header.totalGross) : '',
      total_disbursed: disbursed ? usd(disbursed) : ''
    };
  }
  /* Three-line signing heading. Uses only street/city/state/ZIP that are actually present. */
  function cdaSignHeading(header) {
    header = header || {};
    function bit(v) { return String(v == null ? '' : v).replace(/\s+/g, ' ').trim(); }
    var street = bit(header.street);
    var place = [bit(header.city), bit(header.state), bit(header.zip)].filter(Boolean).join(' ');
    var lines = ['CDA'];
    if (street) lines.push(street);
    if (place) lines.push(place);
    return lines.join('\n');
  }
  /* Top-left fractions of the CDA signature and date widgets. Each date sits on the date line under its signature. */
  function signRects(pageW, pageH) {
    pageW = pageW || 612; pageH = pageH || 792;
    function box(x, y, w, h) { return { page: 1, x: +(x / pageW).toFixed(4), y: +(y / pageH).toFixed(4), w: +(w / pageW).toFixed(4), h: +(h / pageH).toFixed(4) }; }
    return { agentSig: box(145, 608, 160, 19), agentDate: box(145, 630, 80, 13), brokerSig: box(145, 664, 165, 19), brokerDate: box(145, 686, 80, 13) };
  }

  root.TCCda = {
    ADMIN_FEE: ADMIN_FEE, BROKER_NAME: BROKER_NAME, OFFICE_MAIL: OFFICE_MAIL,
    KINDS: KINDS, EBOOKS_KINDS: EBOOKS, LABELS: LABELS, AGENT_KINDS: AGENT_KINDS, DEDUCT_FROM_PRIMARY: DEDUCT_FROM_PRIMARY,
    round2: round2, num: num, usd: usd, blank: blank, isCdaItem: isCdaItem, cloneLine: cloneLine,
    ensureAdmin: ensureAdmin, sumLines: sumLines, settlement: settlement, rebalanceAmounts: rebalanceAmounts, grossOf: grossOf, enesmaPayable: enesmaPayable, splitOf: splitOf, splitAgentForEdit: splitAgentForEdit, overridesOf: overridesOf, agentAddress: agentAddress, mailToText: mailToText, adminFeeNote: adminFeeNote,
    applySplitLines: applySplitLines, fallbackSuggest: fallbackSuggest, ensureSkeleton: ensureSkeleton, linesForEdit: linesForEdit, booksLines: booksLines,
    sideLabel: sideLabel, headerFromTxn: headerFromTxn, pdfFields: pdfFields, cdaSignHeading: cdaSignHeading, signRects: signRects
  };
})(typeof window !== 'undefined' ? window : globalThis);

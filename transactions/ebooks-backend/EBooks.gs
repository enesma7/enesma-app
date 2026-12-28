/**
 * Paste this file over EBooks.gs in the existing Apps Script project "Transaction Center Backend".
 * Do not create a second Apps Script project. After pasting, Deploy > Manage deployments > Edit > New version.
 *
 * ENESMA Transaction Center 1.6.0 (+1.7.1 CDA approval / escrow check): E-Books (owner-only bookkeeping).
 * Every action here is named eb* and handle_() calls ebGate_() first, so only the owner (Users.owner = '1', acting as admin)
 * can read or write anything. Each action also re-checks with ebOwner_() (defense in depth).
 * Tables (Code.gs TABLES): EB_Entries, EB_Categories, EB_Vendors, EB_Agents. Created empty on first use or by migrate160().
 * Taxpayer IDs are stored encrypted (HMAC keystream keyed by the script secret) plus the last 4 digits; only eb1099 returns them in full.
 * Receipts go to <Transaction Center root>/E-Books/Receipts/<year>/ in the business Drive.
 */
var EB_ACTIONS = {};
var EB_DEFAULT_CATS_ = {
  income: ['Commission Income', 'Referral Income', 'Compliance Fee', 'Other Income'],
  expense: ['Agent Commission', 'Referral Fees Paid', 'Advertising & Marketing', 'MLS/Association Dues', 'E&O Insurance', 'Office/Rent', 'Software & Subscriptions', 'Licensing & Education', 'Auto', 'Meals', 'Professional Fees', 'Bank Fees', 'Utilities', 'Other Expense']
};
var EB_METHODS_ = ['Check', 'ACH/Transfer', 'Wire', 'Credit Card', 'Debit Card', 'Cash', 'Zelle', 'Escrow Disbursement', 'Other'];
var EB_1099_THRESHOLD_ = 600;

function ebGate_(ctx, action) {
  var u = ctx.user;
  if (!u || u.owner !== '1' || u.active !== '1' || ctx.role !== 'admin' || !hasRole_(u, 'admin')) {
    audit_('ebooks_denied', '', '', { action: action });
    fail_('E-Books is only available to the owner.', 'FORBIDDEN');
  }
}
function ebOwner_(ctx) { ebGate_(ctx, String(ctx.body.action || '')); }

/* ---- helpers ---- */
function ebMoney_(v) {
  var n = parseFloat(String(v === undefined || v === null ? '' : v).replace(/[$,\s]/g, ''));
  if (isNaN(n) || !isFinite(n)) return NaN;
  return Math.round(n * 100) / 100;
}
function ebDate_(v) { var s = String(v || ''); if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) fail_('Enter a valid date.', 'BAD_REQUEST'); return s; }
function ebText_(v, max) { return String(v === undefined || v === null ? '' : v).replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max || 200); }
function ebTinDigits_(v) { var d = String(v || '').replace(/\D/g, ''); if (d && d.length !== 9) fail_('A TIN (SSN or EIN) has 9 digits.', 'BAD_REQUEST'); return d; }
function ebKeystream_(id, n) {
  var out = [], i = 0;
  while (out.length < n) { out = out.concat(Utilities.computeHmacSha256Signature('ebtin:' + id + ':' + (i++), secret_(), Utilities.Charset.UTF_8)); }
  return out.slice(0, n);
}
function ebEncTin_(id, digits) {
  if (!digits) return '';
  var b = Utilities.newBlob(digits).getBytes(), k = ebKeystream_(id, b.length);
  return 'v1:' + Utilities.base64EncodeWebSafe(b.map(function (x, i) { return (x ^ k[i]) << 24 >> 24; }));
}
function ebDecTin_(id, enc) {
  if (!enc || String(enc).indexOf('v1:') !== 0) return '';
  var b = Utilities.base64DecodeWebSafe(String(enc).slice(3)), k = ebKeystream_(id, b.length);
  return Utilities.newBlob(b.map(function (x, i) { return (x ^ k[i]) << 24 >> 24; })).getDataAsString();
}
function ebFmtTin_(d) { return d ? (d.slice(0, 3) + '-' + d.slice(3, 5) + '-' + d.slice(5)) : ''; }

function ebIsAdminFeeCat_(c) {
  return c && c.type === 'income' && (c.name === 'Compliance Fee' || c.name === 'Admin Fee' || c.name === 'Transaction/Admin Fees');
}
function ebAdminFeeCat_(cats) {
  return (cats || []).filter(function (c) { return c.type === 'income' && c.name === 'Compliance Fee'; })[0]
    || (cats || []).filter(function (c) { return c.type === 'income' && c.name === 'Admin Fee'; })[0]
    || (cats || []).filter(function (c) { return c.type === 'income' && c.name === 'Transaction/Admin Fees'; })[0];
}
function ebIsAgentPayCat_(c) {
  return c && c.type === 'expense' && (c.name === 'Agent Commission' || c.name === 'Agent Commission Payouts');
}
function ebAgentPayCat_(cats) {
  return (cats || []).filter(function (c) { return c.type === 'expense' && c.name === 'Agent Commission'; })[0]
    || (cats || []).filter(function (c) { return c.type === 'expense' && c.name === 'Agent Commission Payouts'; })[0]
    || (cats || []).filter(function (c) { return c.type === 'expense'; })[0];
}
function ebEnsureCats_() {
  var rows = all_('EB_Categories');
  if (rows.length) return rows;
  var ord = 0, ts = nowIso_();
  ['income', 'expense'].forEach(function (type) {
    EB_DEFAULT_CATS_[type].forEach(function (name) {
      if (type === 'income' && name === 'Compliance Fee' && rows.some(ebIsAdminFeeCat_)) return;
      if (type === 'expense' && name === 'Agent Commission' && rows.some(ebIsAgentPayCat_)) return;
      insert_('EB_Categories', { id: newId_('EC'), type: type, name: name, archived: '', ord: String(ord++), createdAt: ts, updatedAt: ts });
      rows.push({ type: type, name: name });
    });
  });
  return all_('EB_Categories');
}
function ebCatOut_(c) { return { id: c.id, type: c.type, name: c.name, archived: c.archived === '1', ord: Number(c.ord) || 0 }; }
function ebVendorOut_(v) { return { id: v.id, name: v.name, email: v.email, phone: v.phone, address: v.address, tinLast4: v.tinLast4 || '', hasTin: !!v.tinEnc, is1099: v.is1099 === '1', archived: v.archived === '1' }; }
function ebEntryOut_(e) {
  return { id: e.id, type: e.type, date: e.date, amount: Number(e.amount) || 0, categoryId: e.categoryId, payeeType: e.payeeType, payeeId: e.payeeId, payeeName: e.payeeName, method: e.method, memo: e.memo, txnId: e.txnId, source: e.source, importKey: e.importKey, receiptId: e.receiptId ? '1' : '', receiptName: e.receiptName || '', createdAt: e.createdAt, updatedAt: e.updatedAt };
}
function ebLiveEntries_() { return all_('EB_Entries').filter(function (e) { return e.deleted !== '1'; }); }
function ebAgents_() {
  var prof = {}; all_('EB_Agents').forEach(function (a) { prof[a.id] = a; });
  return all_('Users').filter(function (u) { return hasRole_(u, 'agent') || hasRole_(u, 'admin'); }).map(function (u) {
    var p = prof[u.id] || {};
    return { id: u.id, name: displayName_(u) || u.username, email: u.email || u.username, phone: u.phone || '', active: u.active === '1', owner: u.owner === '1', address: p.address || '', tinLast4: p.tinLast4 || '', hasTin: !!p.tinEnc, splitPct: p.splitPct === undefined || p.splitPct === '' ? '' : Number(p.splitPct), capAmount: p.capAmount === undefined || p.capAmount === '' ? '' : Number(p.capAmount), capNote: p.capNote || '' };
  });
}
/** Gross commission (brokerage side) estimated from the intake: % of price/rent, or a flat $ amount. The owner can edit it before import. */
function ebGross_(t) {
  var i = t.intake || {}, base = num_(i.purchasePrice) || num_(i.listPrice) || num_(i.monthlyRent) || 0, total = 0;
  ['commission', 'listingCommission', 'buyerBrokerComp'].some(function (k) {
    if (i[k] === undefined || i[k] === '') return false;
    var v = num_(i[k]); total = i[k + 'Type'] === 'amount' ? v : base * v / 100; return true;
  });
  if (!total && i.referralFee && i.referralFeeType === 'amount') total = num_(i.referralFee);
  return Math.round(total * 100) / 100;
}
function ebTxnTitle_(t) { return [t.address, t.city].filter(function (x) { return x; }).join(', ') || (t.intake && t.intake.clientName) || t.id; }
function ebReceiptFolder_(year) {
  var root = childFolder_(childFolder_(archiveRoot_(), 'E-Books'), 'Receipts');
  return childFolder_(root, String(year || today_().slice(0, 4)));
}

/* ---- actions ---- */
EB_ACTIONS.ebLoad = function (ctx) {
  ebOwner_(ctx);
  if (typeof cdaBackfillAdminFees_ === 'function') cdaBackfillAdminFees_();
  ebBackfillCdaIncome_(ctx);
  var cats = ebEnsureCats_(), us = usersById_(), keys = {};
  var entries = ebLiveEntries_();
  entries.forEach(function (e) { if (e.importKey) keys[e.importKey] = true; });
  var txns = all_('Transactions').filter(function (t) { return t.status === 'Closed'; }).map(function (t) {
    var a = us[t.agentId];
    return { id: t.id, title: ebTxnTitle_(t), type: t.type, side: t.side, closedAt: String(t.closedAt || '').slice(0, 10), retentionUntil: String(t.retentionUntil || '').slice(0, 10), archived: typeof booksReady_ === 'function' ? booksReady_(t) : t.status === 'Closed', booksExcluded: t.booksExcluded === '1', agentId: t.agentId, agentName: a ? (displayName_(a) || a.username) : '', gross: ebGross_(t),
      importedIncome: !!keys['txn:' + t.id + ':income'] || !!keys['cda:' + t.id + ':brokerage'], cdaPosted: !!keys['cda:' + t.id + ':brokerage'], importedPayout: !!keys['txn:' + t.id + ':payout:' + t.agentId] };
  }).sort(function (a, b) { return String(b.closedAt).localeCompare(String(a.closedAt)); });
  return { categories: cats.map(ebCatOut_).sort(function (a, b) { return a.ord - b.ord; }), vendors: all_('EB_Vendors').map(ebVendorOut_), agents: ebAgents_(), entries: entries.map(ebEntryOut_), txns: txns, methods: EB_METHODS_, threshold: EB_1099_THRESHOLD_ };
};

function ebCheckEntry_(p) {
  var type = p.type === 'income' ? 'income' : (p.type === 'expense' ? 'expense' : fail_('Pick Income or Expense.', 'BAD_REQUEST'));
  var amount = ebMoney_(p.amount);
  if (isNaN(amount) || amount <= 0) fail_('Enter an amount greater than $0.', 'BAD_REQUEST');
  if (amount > 100000000) fail_('That amount is too large.', 'BAD_REQUEST');
  var cat = get_('EB_Categories', String(p.categoryId || ''));
  if (!cat || cat.type !== type) fail_('Pick a ' + type + ' category.', 'BAD_REQUEST');
  var pt = p.payeeType === 'agent' || p.payeeType === 'vendor' ? p.payeeType : '', pid = '', pname = ebText_(p.payeeName, 120);
  if (pt === 'agent') { var u = get_('Users', String(p.payeeId || '')); if (!u) fail_('Agent not found.', 'BAD_REQUEST'); pid = u.id; pname = displayName_(u) || u.username; }
  else if (pt === 'vendor') { var v = get_('EB_Vendors', String(p.payeeId || '')); if (!v) fail_('Vendor not found.', 'BAD_REQUEST'); pid = v.id; pname = v.name; }
  var txnId = String(p.txnId || '');
  if (txnId && !get_('Transactions', txnId)) fail_('Linked transaction not found.', 'BAD_REQUEST');
  return { type: type, date: ebDate_(p.date), amount: amount.toFixed(2), categoryId: cat.id, payeeType: pt, payeeId: pid, payeeName: pname, method: ebText_(p.method, 40), memo: ebText_(p.memo, 500), txnId: txnId };
}
EB_ACTIONS.ebSaveEntry = function (ctx) {
  ebOwner_(ctx);
  var p = ctx.body.entry || {}, f = ebCheckEntry_(p), ts = nowIso_(), e;
  if (p.id) {
    e = get_('EB_Entries', String(p.id)); if (!e || e.deleted === '1') fail_('Entry not found.', 'NOT_FOUND');
    f.updatedAt = ts; update_('EB_Entries', e, f); audit_('ebooks_entry_updated', f.txnId, '', { id: e.id });
  } else {
    f.id = newId_('EE'); f.source = 'manual'; f.importKey = ''; f.createdAt = ts; f.createdBy = ctx.user.id; f.updatedAt = ts;
    e = insert_('EB_Entries', f); audit_('ebooks_entry_added', f.txnId, '', { id: e.id });
  }
  return { entry: ebEntryOut_(e) };
};
EB_ACTIONS.ebDeleteEntry = function (ctx) {
  ebOwner_(ctx);
  var e = get_('EB_Entries', String(ctx.body.id || '')); if (!e || e.deleted === '1') fail_('Entry not found.', 'NOT_FOUND');
  update_('EB_Entries', e, { deleted: '1', deletedAt: nowIso_() });   // soft delete; the row (and any receipt file) is kept for records
  audit_('ebooks_entry_deleted', e.txnId, '', { id: e.id });
  return {};
};
EB_ACTIONS.ebUploadReceipt = function (ctx) {
  ebOwner_(ctx);
  var b = ctx.body, e = get_('EB_Entries', String(b.entryId || '')); if (!e || e.deleted === '1') fail_('Entry not found.', 'NOT_FOUND');
  var mime = String(b.mime || ''); if (['application/pdf', 'image/jpeg', 'image/png'].indexOf(mime) < 0) fail_(TC.UPLOAD_TYPE_ERR, 'BAD_REQUEST');
  var bytes = b64ToBytes_(b.base64); if (!bytes.length) fail_('The file is empty.', 'BAD_REQUEST'); if (bytes.length > TC.MAX_FILE_BYTES) fail_('Files must be 20 MB or smaller.', 'BAD_REQUEST');
  var name = safeName_(e.date + ' ' + (e.payeeName || e.type) + ' ' + ebText_(b.name, 100));
  var file = ebReceiptFolder_(e.date.slice(0, 4)).createFile(Utilities.newBlob(bytes, mime, name));
  update_('EB_Entries', e, { receiptId: file.getId(), receiptName: name, receiptMime: mime, updatedAt: nowIso_() });
  audit_('ebooks_receipt_added', e.txnId, '', { id: e.id });
  return { entry: ebEntryOut_(e) };
};
EB_ACTIONS.ebGetReceipt = function (ctx) {
  ebOwner_(ctx);
  var e = get_('EB_Entries', String(ctx.body.entryId || '')); if (!e || !e.receiptId) fail_('No receipt on this entry.', 'NOT_FOUND');
  var blob = DriveApp.getFileById(e.receiptId).getBlob();
  return { name: e.receiptName, mime: e.receiptMime || blob.getContentType(), base64: Utilities.base64Encode(blob.getBytes()) };
};
EB_ACTIONS.ebSaveCategory = function (ctx) {
  ebOwner_(ctx); ebEnsureCats_();
  var p = ctx.body.category || {}, name = ebText_(p.name, 60), ts = nowIso_();
  if (!name) fail_('Enter a category name.', 'BAD_REQUEST');
  var type = p.id ? (get_('EB_Categories', String(p.id)) || fail_('Category not found.', 'NOT_FOUND')).type : (p.type === 'income' ? 'income' : 'expense');
  var dup = all_('EB_Categories').filter(function (c) { return c.type === type && c.id !== p.id && c.name.toLowerCase() === name.toLowerCase(); })[0];
  if (dup) fail_('There is already a ' + type + ' category named ' + dup.name + '.', 'DUPLICATE');
  var c;
  if (p.id) { c = get_('EB_Categories', String(p.id)); update_('EB_Categories', c, { name: name, archived: p.archived ? '1' : '', updatedAt: ts }); }
  else c = insert_('EB_Categories', { id: newId_('EC'), type: type, name: name, archived: '', ord: String(all_('EB_Categories').length), createdAt: ts, updatedAt: ts });
  return { category: ebCatOut_(c) };
};
EB_ACTIONS.ebSaveVendor = function (ctx) {
  ebOwner_(ctx);
  var p = ctx.body.vendor || {}, name = ebText_(p.name, 120), ts = nowIso_(), email = ebText_(p.email, 120);
  if (!name) fail_('Enter the vendor name.', 'BAD_REQUEST');
  if (email && !validEmail_(email)) fail_('Enter a valid email or leave it blank.', 'BAD_REQUEST');
  var f = { name: name, email: email, phone: ebText_(p.phone, 40), address: ebText_(p.address, 250), is1099: p.is1099 ? '1' : '', archived: p.archived ? '1' : '', updatedAt: ts }, v;
  if (p.id) { v = get_('EB_Vendors', String(p.id)); if (!v) fail_('Vendor not found.', 'NOT_FOUND'); }
  else { f.id = newId_('EV'); f.createdAt = ts; v = insert_('EB_Vendors', f); }
  if (p.tin !== undefined && p.tin !== null && String(p.tin) !== '') { var d = ebTinDigits_(p.tin); f.tinEnc = ebEncTin_(v.id, d); f.tinLast4 = d.slice(-4); }
  if (p.clearTin) { f.tinEnc = ''; f.tinLast4 = ''; }
  update_('EB_Vendors', v, f);
  // Keep payee names on entries in sync after a rename.
  ebLiveEntries_().filter(function (e) { return e.payeeType === 'vendor' && e.payeeId === v.id && e.payeeName !== v.name; }).forEach(function (e) { update_('EB_Entries', e, { payeeName: v.name }); });
  return { vendor: ebVendorOut_(v) };
};
EB_ACTIONS.ebSaveAgentProfile = function (ctx) {
  ebOwner_(ctx);
  var p = ctx.body.profile || {}, u = get_('Users', String(p.userId || '')); if (!u) fail_('Agent not found.', 'NOT_FOUND');
  var sp = p.splitPct === '' || p.splitPct === undefined || p.splitPct === null ? '' : ebMoney_(p.splitPct);
  if (sp !== '' && (isNaN(sp) || sp < 0 || sp > 100)) fail_('The split is a percent from 0 to 100.', 'BAD_REQUEST');
  var a = get_('EB_Agents', u.id) || insert_('EB_Agents', { id: u.id, updatedAt: nowIso_() });
  var f = { address: ebText_(p.address, 250), splitPct: sp === '' ? '' : String(sp), updatedAt: nowIso_() };
  if (p.capAmount !== undefined) { var cap = p.capAmount === '' || p.capAmount === null ? '' : ebMoney_(p.capAmount); if (cap !== '' && (isNaN(cap) || cap < 0)) fail_('Enter a valid cap amount.', 'BAD_REQUEST'); f.capAmount = cap === '' ? '' : String(cap); }
  if (p.capNote !== undefined) f.capNote = ebText_(p.capNote, 200);
  if (p.tin !== undefined && p.tin !== null && String(p.tin) !== '') { var d = ebTinDigits_(p.tin); f.tinEnc = ebEncTin_('agent:' + u.id, d); f.tinLast4 = d.slice(-4); }
  if (p.clearTin) { f.tinEnc = ''; f.tinLast4 = ''; }
  update_('EB_Agents', a, f);
  audit_('ebooks_agent_profile', '', '', { userId: u.id });
  return { agent: ebAgents_().filter(function (x) { return x.id === u.id; })[0] };
};
/** Pull closed transactions in: gross commission as income and the agent's payout as an expense to that agent. Never imports a key twice. */
EB_ACTIONS.ebImport = function (ctx) {
  ebOwner_(ctx); var cats = ebEnsureCats_();
  var inc = cats.filter(function (c) { return c.type === 'income' && c.name === 'Commission Income'; })[0] || cats.filter(function (c) { return c.type === 'income'; })[0];
  var pay = ebAgentPayCat_(cats);
  var keys = {}; ebLiveEntries_().forEach(function (e) { if (e.importKey) keys[e.importKey] = true; });
  var added = 0, skipped = 0, ts = nowIso_();
  (ctx.body.items || []).slice(0, 200).forEach(function (it) {
    var t = get_('Transactions', String(it.txnId || '')); if (!t || t.status !== 'Closed') { skipped++; return; }
    if (Object.keys(keys).some(function (k) { return k.indexOf('cda:' + t.id + ':') === 0; })) { skipped++; return; }   // 1.7.1: CDA is the source once approved
    var date = /^\d{4}-\d{2}-\d{2}$/.test(String(it.date || '')) ? it.date : String(t.closedAt || today_()).slice(0, 10);
    var agent = get_('Users', t.agentId), title = ebTxnTitle_(t);
    var add = function (key, type, cat, amount, payeeType, payee, memo) {
      if (keys[key]) { skipped++; return; }
      var a = ebMoney_(amount); if (isNaN(a) || a <= 0) return;
      insert_('EB_Entries', { id: newId_('EE'), type: type, date: date, amount: a.toFixed(2), categoryId: cat.id, payeeType: payeeType, payeeId: payee ? payee.id : '', payeeName: payee ? (displayName_(payee) || payee.username) : ebText_(it.payer, 120), method: 'Escrow Disbursement', memo: memo, txnId: t.id, source: 'import', importKey: key, createdAt: ts, createdBy: ctx.user.id, updatedAt: ts });
      keys[key] = true; added++;
    };
    if (it.gross !== undefined) add('txn:' + t.id + ':income', 'income', inc, it.gross, '', null, 'Gross commission · ' + title);
    if (it.payout !== undefined && agent) add('txn:' + t.id + ':payout:' + agent.id, 'expense', pay, it.payout, 'agent', agent, 'Agent commission payout · ' + title);
  });
  audit_('ebooks_import', '', '', { added: added, skipped: skipped });
  return { added: added, skipped: skipped };
};
/* ---- CDA approval. Agent payout, gross Commission Income, and the compliance fee all use the actual close date. ---- */
function ebActualCloseDate_(t) {
  if (!t || t.status !== 'Closed') return '';
  var d = String(t.closedAt || '').slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(d) ? d : '';
}
function ebCdaIncome_(p) { return p && (p.type === 'income' || String(p.importKey || '').slice(-10) === ':brokerage'); }
function ebCdaBrokerage_(p) { return p && (String(p.importKey || '').slice(-10) === ':brokerage' || String(p.kinds || '') === 'brokerage'); }
function ebCdaGrossCommission_(txnId, brokerageAmount) {
  var bro = 0, agents = 0, seen = {}, c = typeof cdaExecuted_ === 'function' ? cdaExecuted_(txnId) : null;
  if (c && c.data && c.data.lines) {
    c.data.lines.forEach(function (l) {
      var amt = Number(l.amount) || 0; if (!(amt > 0)) return;
      if (l.kind === 'brokerage') bro += amt;
      else if (l.kind === 'primary' || l.kind === 'co_list' || l.kind === 'co_buyer' || l.kind === 'referral_inhouse') agents += amt;
    });
    if (bro > 0 || agents > 0) return Math.round((bro + agents) * 100) / 100;
  }
  bro = Number(brokerageAmount) || 0;
  all_('CDA_Pending').forEach(function (p) {
    if (p.txnId !== txnId || p.payeeType !== 'agent' || p.op === 'remove') return;
    if (p.status === 'rejected' || p.status === 'superseded') return;
    var id = p.payeeId || p.importKey; if (seen[id]) return; seen[id] = true;
    agents += Number(p.amount) || 0;
  });
  ebLiveEntries_().forEach(function (e) {
    var key = String(e.importKey || '');
    if (key.indexOf('cda:' + txnId + ':agent:') !== 0) return;
    var id = e.payeeId || key.slice(key.lastIndexOf(':') + 1); if (seen[id]) return; seen[id] = true;
    agents += Number(e.amount) || 0;
  });
  return Math.round((bro + agents) * 100) / 100;
}
function ebCdaPostAmount_(p) {
  if (!ebCdaBrokerage_(p)) return p.amount;
  return ebCdaGrossCommission_(p.txnId, p.amount).toFixed(2);
}
function ebPostCda_(ctx, p, date, cats, ts, setDate) {
  var inc = cats.filter(function (c) { return c.type === 'income' && c.name === 'Commission Income'; })[0] || cats.filter(function (c) { return c.type === 'income'; })[0];
  var pay = ebAgentPayCat_(cats);
  var t = get_('Transactions', p.txnId), title = t ? ebTxnTitle_(t) : p.txnId;
  var adminFee = String(p.importKey || '').slice(-10) === ':admin_fee' || String(p.kinds || '').indexOf('admin_fee') >= 0;
  var feeCat = ebAdminFeeCat_(cats) || inc;
  var amount = ebCdaPostAmount_(p);
  var memo = (adminFee ? 'Compliance fee' : (ebCdaIncome_(p) ? 'Gross commission earned' : 'Agent commission (' + p.kinds + ')')) + ' · CDA v' + p.version + ' · ' + title;
  var ex = p.replacesEntryId ? get_('EB_Entries', p.replacesEntryId) : null;
  if (!ex || ex.deleted === '1') ex = ebLiveEntries_().filter(function (e) { return e.importKey === p.importKey; })[0] || null;
  var entryId = '';
  if (p.op === 'remove') { if (ex && ex.deleted !== '1') update_('EB_Entries', ex, { deleted: '1', deletedAt: ts }); }
  else if (ex && ex.deleted !== '1') { var patch = { amount: amount, memo: memo, updatedAt: ts }; if (setDate) patch.date = date; update_('EB_Entries', ex, patch); entryId = ex.id; }
  else {
    var e = insert_('EB_Entries', { id: newId_('EE'), type: p.type, date: date, amount: amount, categoryId: (adminFee ? feeCat : (ebCdaIncome_(p) ? inc : pay)).id, payeeType: p.payeeType, payeeId: p.payeeId, payeeName: p.payeeName, method: 'Escrow Disbursement', memo: memo, txnId: p.txnId, source: 'cda', importKey: p.importKey, createdAt: ts, createdBy: ctx.user.id, updatedAt: ts });
    entryId = e.id;
  }
  update_('CDA_Pending', p, { status: 'approved', decidedAt: ts, decidedBy: ctx.user.id, entryId: entryId });
}
/** Post legacy awaiting_deposit income on the escrow closing date. Import keys keep repeats from adding a second row. */
function ebBackfillCdaIncome_(ctx) {
  var cats = ebEnsureCats_(), ts = nowIso_(), n = 0;
  all_('CDA_Pending').forEach(function (p) {
    if (p.status !== 'awaiting_deposit' || !ebCdaIncome_(p) || p.op === 'remove') return;
    var t = get_('Transactions', p.txnId), closeD = ebActualCloseDate_(t);
    if (!closeD) return;
    if (typeof booksReady_ === 'function' && !booksReady_(t)) return;
    ebPostCda_(ctx, p, closeD, cats, ts, true); n++;
  });
  return n;
}
function ebCdaPendingOut_(p, us, txns) {
  var t = txns[p.txnId];
  return { id: p.id, txnId: p.txnId, title: t ? ebTxnTitle_(t) : p.txnId, version: Number(p.version), importKey: p.importKey, op: p.op, replacesEntryId: p.replacesEntryId, type: p.type, payeeType: p.payeeType, payeeId: p.payeeId, payeeName: p.payeeName, amount: Number(p.amount) || 0, kinds: p.kinds, status: p.status, createdAt: p.createdAt };
}
EB_ACTIONS.ebCdaPending = function (ctx) {
  ebOwner_(ctx); if (typeof cdaBackfillAdminFees_ === 'function') cdaBackfillAdminFees_();
  ebBackfillCdaIncome_(ctx);
  var txns = {}; all_('Transactions').forEach(function (t) { txns[t.id] = t; });
  return { pending: all_('CDA_Pending').filter(function (p) { return p.status === 'pending' && (typeof booksReady_ !== 'function' || booksReady_(txns[p.txnId])); }).map(function (p) { return ebCdaPendingOut_(p, null, txns); }) };
};
/** Approve pending CDA rows. Agent payouts, gross Commission Income, and the compliance fee use the file's actual closing date. */
EB_ACTIONS.ebCdaDecide = function (ctx) {
  ebOwner_(ctx); var cats = ebEnsureCats_(), ts = nowIso_(), b = ctx.body, ok = 0, rej = 0, awaiting = 0, missing = 0;
  var approve = b.decision === 'approve'; if (!approve && b.decision !== 'reject') fail_('Pick approve or reject.', 'BAD_REQUEST');
  (b.ids || []).slice(0, 200).forEach(function (id) {
    var p = get_('CDA_Pending', String(id)); if (!p || p.status !== 'pending') return;
    if (typeof booksReady_ === 'function' && !booksReady_(get_('Transactions', p.txnId))) return;
    if (!approve) { update_('CDA_Pending', p, { status: 'rejected', decidedAt: ts, decidedBy: ctx.user.id }); rej++; return; }
    if (p.op === 'remove') { ebPostCda_(ctx, p, '', cats, ts, false); ok++; return; }
    var closeD = ebActualCloseDate_(get_('Transactions', p.txnId));
    if (!closeD) { missing++; return; }
    ebPostCda_(ctx, p, closeD, cats, ts, true); ok++;
  });
  audit_('ebooks_cda_decided', '', '', { approved: ok, rejected: rej, awaitingDeposit: awaiting, missingCloseDate: missing });
  return { approved: ok, rejected: rej, awaitingDeposit: awaiting, missingCloseDate: missing };
};
/** Confirm the broker commission check. depositDate is required. A match compares the amount and does not add a second income row. */
EB_ACTIONS.ebConfirmEscrowCheck = function (ctx) {
  ebOwner_(ctx); var b = ctx.body, t = get_('Transactions', String(b.txnId || '')); if (!t) fail_('Transaction not found.', 'NOT_FOUND');
  var c = cdaExecuted_(t.id); if (!c) fail_('There is no fully executed CDA on this file yet.', 'CONFLICT');
  var depositDate = String(b.depositDate || b.date || '');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(depositDate)) fail_('Enter the date the check was deposited.', 'BAD_REQUEST');
  if (!ebText_(b.checkNumber, 40)) fail_('Enter the check number.', 'BAD_REQUEST');
  var amt = ebMoney_(b.amount); if (isNaN(amt) || amt <= 0) fail_('Enter the check amount.', 'BAD_REQUEST');
  var expected = ebEnesmaPayable_(c), diff = Math.round((amt - expected) * 100) / 100, match = Math.abs(diff) < 0.01;
  var chk = { date: depositDate, depositDate: depositDate, checkNumber: ebText_(b.checkNumber, 40), amount: amt, expected: expected, difference: diff, match: match, cdaVersion: Number(c.version), by: ctx.user.id, at: nowIso_() };
  update_('CDA', c, { escrowCheck: chk, updatedAt: nowIso_() });
  var incomePosted = false;
  if (match) {
    ebBackfillCdaIncome_(ctx);
    var ts = nowIso_();
    ebLiveEntries_().forEach(function (e) {
      var key = String(e.importKey || '');
      if (key !== 'cda:' + t.id + ':brokerage' && key !== 'cda:' + t.id + ':admin_fee') return;
      update_('EB_Entries', e, { date: depositDate, updatedAt: ts }); incomePosted = true;
    });
  }
  audit_('escrow_check_confirmed', t.id, '', chk);
  return { escrowCheck: chk, incomePosted: incomePosted };
};
function ebEnesmaPayable_(c) {
  var lines = (c && c.data && c.data.lines) || [], total = 0;
  var agent = { primary: 1, co_list: 1, co_buyer: 1, referral_inhouse: 1 };
  lines.forEach(function (l) {
    var amt = Number(l && l.amount) || 0; if (!(amt > 0)) return;
    var kind = String((l && l.kind) || '');
    if (agent[kind]) return;
    var name = String((l && l.name) || '').trim().toLowerCase();
    if (kind === 'brokerage' || kind === 'admin_fee' || name === 'enesma realty') total += amt;
  });
  return Math.round(total * 100) / 100;
}
function ebDepositExpected_(t, c) {
  return ebEnesmaPayable_(c);
}
function ebDepositOut_(t, c) {
  var i = t.intake || {}, chk = (c && c.escrowCheck) || {};
  if (typeof chk === 'string') { try { chk = JSON.parse(chk); } catch (e) { chk = {}; } }
  return {
    txnId: t.id, closedAt: String(t.closedAt || '').slice(0, 10), expected: ebDepositExpected_(t, c),
    address: t.address || i.address || '', unit: i.unit || '', city: t.city || i.city || '', state: i.state || '', zip: t.zip || i.zip || '',
    intake: { address: i.address || t.address || '', unit: i.unit || '', city: i.city || t.city || '', state: i.state || '', zip: i.zip || t.zip || '' },
    depositDate: String(chk.depositDate || chk.date || ''), checkNumber: String(chk.checkNumber || ''), amount: chk.amount === undefined || chk.amount === '' ? '' : Number(chk.amount), match: chk.match === true || chk.match === 'true'
  };
}
/** Owner list of closed files with an executed CDA. Pending means no deposit date is stored yet. */
EB_ACTIONS.ebDeposits = function (ctx) {
  ebOwner_(ctx);
  if (typeof cdaBackfillAdminFees_ === 'function') cdaBackfillAdminFees_();
  ebBackfillCdaIncome_(ctx);
  var pending = [], registered = [];
  all_('Transactions').forEach(function (t) {
    if (typeof booksReady_ === 'function' ? !booksReady_(t) : t.status !== 'Closed') return;
    var c = typeof cdaExecuted_ === 'function' ? cdaExecuted_(t.id) : null;
    if (!c) return;
    var row = ebDepositOut_(t, c);
    if (row.depositDate) registered.push(row); else pending.push(row);
  });
  pending.sort(function (a, b) { return String(b.closedAt).localeCompare(String(a.closedAt)); });
  registered.sort(function (a, b) { return String(b.depositDate).localeCompare(String(a.depositDate)); });
  return { pending: pending, registered: registered.slice(0, 20) };
};

/** 1099-NEC worksheet for a calendar year: every agent paid (all expense entries to the agent) and every 1099-eligible vendor. */
EB_ACTIONS.eb1099 = function (ctx) {
  ebOwner_(ctx);
  var year = String(ctx.body.year || ''); if (!/^\d{4}$/.test(year)) fail_('Pick a year.', 'BAD_REQUEST');
  var tot = {};
  ebLiveEntries_().forEach(function (e) {
    if (e.type !== 'expense' || !e.payeeId || String(e.date).slice(0, 4) !== year) return;
    var k = e.payeeType + ':' + e.payeeId; tot[k] = tot[k] || { total: 0, fromTxns: 0, count: 0 };
    tot[k].total += Number(e.amount) || 0; tot[k].count++; if (e.txnId) tot[k].fromTxns += Number(e.amount) || 0;
  });
  var prof = {}; all_('EB_Agents').forEach(function (a) { prof[a.id] = a; });
  var out = [];
  all_('Users').forEach(function (u) {
    var t = tot['agent:' + u.id]; if (!t) return; var p = prof[u.id] || {};
    var tin = ebDecTin_('agent:' + u.id, p.tinEnc);
    out.push({ payeeType: 'agent', id: u.id, name: displayName_(u) || u.username, email: u.email || u.username, address: p.address || '', tin: ebFmtTin_(tin), missingTin: !tin, total: Math.round(t.total * 100) / 100, fromTxns: Math.round(t.fromTxns * 100) / 100, count: t.count });
  });
  all_('EB_Vendors').forEach(function (v) {
    var t = tot['vendor:' + v.id]; if (!t || v.is1099 !== '1') return;
    var tin = ebDecTin_(v.id, v.tinEnc);
    out.push({ payeeType: 'vendor', id: v.id, name: v.name, email: v.email, address: v.address || '', tin: ebFmtTin_(tin), missingTin: !tin, total: Math.round(t.total * 100) / 100, fromTxns: Math.round(t.fromTxns * 100) / 100, count: t.count });
  });
  out.forEach(function (r) { r.over = r.total >= EB_1099_THRESHOLD_; });
  out.sort(function (a, b) { return b.total - a.total; });
  audit_('ebooks_1099_viewed', '', '', { year: year });
  return { year: year, threshold: EB_1099_THRESHOLD_, payees: out, payer: { name: 'ENESMA Realty', email: TC.OWNER_EMAIL } };
};

/** Run once from the editor after pasting 1.6.0 (idempotent): creates the four empty E-Books tabs and the default categories. */
function migrate160() {
  CTX = { body: {}, user: null, cache: {} };
  ['EB_Entries', 'EB_Categories', 'EB_Vendors', 'EB_Agents'].forEach(function (n) { ensureSheet_(n); });
  ebEnsureCats_();
  console.log('E-Books tabs ready.');
}
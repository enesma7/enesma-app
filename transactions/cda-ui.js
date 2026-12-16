/* CDA popup, E-Sign handoff, owner signed-PDF post, and escrow check. Talks to TC 1.8.0. */
(function () {
  'use strict';
  var M = window.TCCda;
  var BROKER = { name: 'Enrique Esparza', email: 'enrique@enesmabroker.com' };

  function app() { return window.TCApp; }
  function unknown(err) { return !!(err && /unknown action/i.test(err.message || '')); }
  function money2(n) { return M.usd(n); }

  function esignUrl() {
    var cfg = window.TC_CONFIG || {};
    return String(cfg.ESIGN_API_URL || (window.ES_CONFIG && window.ES_CONFIG.API_URL) || '').trim();
  }
  function esignCall(action, params, token) {
    var url = esignUrl();
    if (!url) return Promise.reject(new Error('E-Sign is not configured on this Transaction Center.'));
    var body = Object.assign({ action: action }, params || {});
    if (token) body.token = token;
    return fetch(url, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(body), redirect: 'follow', credentials: 'omit', cache: 'no-store' })
      .then(function (r) { return r.json(); }, function () { throw new Error('Could not reach ENESMA E-Sign.'); })
      .then(function (j) { if (!j || !j.ok) { var e = new Error((j && j.error) || 'E-Sign could not do that.'); e.code = j && j.code; throw e; } return j.data; });
  }
  function esignSession() {
    var A = app();
    if (esignSession.tok) return Promise.resolve(esignSession.tok);
    return esignCall('loginWithToken', { tcToken: A.S.token }).then(function (d) { esignSession.tok = d.token; esignSession.user = d.user; return d.token; });
  }

  function agentById(pack, id) {
    if (!pack || !id) return null;
    var brief = ((pack.agents || []).filter(function (a) { return a.id === id; })[0]) || null;
    var det = (pack.agentDetails && pack.agentDetails[id]) || (pack.fileAgent && pack.fileAgent.id === id ? pack.fileAgent : null);
    if (det && brief) return Object.assign({}, brief, det);
    return det || brief;
  }
  function rememberAgent(pack, agent) {
    if (!pack || !agent || !agent.id) return;
    pack.agentDetails = pack.agentDetails || {};
    pack.agentDetails[agent.id] = Object.assign({}, pack.agentDetails[agent.id] || {}, agent);
  }
  function ensureAgentDetails(pack, id) {
    var have = agentById(pack, id);
    if (!id) return Promise.resolve(null);
    if (have && (have.splitPct != null && have.splitPct !== '' || have.mailTo || have.address || have.w9Address)) return Promise.resolve(have);
    var A = app(), txnId = pack && pack.header && pack.header.txnId;
    if (!txnId || !A.api) return Promise.resolve(have);
    return A.api('cdaLookupAgent', { txnId: txnId, userId: id }).then(function (d) {
      if (d && d.agent) rememberAgent(pack, d.agent);
      return agentById(pack, id) || have;
    }).catch(function () { return have; });
  }

  function lineRow(l, i, pack, locked, adminEdit) {
    var A = app(), h = A.h;
    var kind = l.kind;
    var label = M.LABELS[kind] || kind;
    var agents = (pack.agents || []).filter(function (a) { return a.id; });
    var payeeEdit = !!(adminEdit && !locked && (kind === 'brokerage' || kind === 'admin_fee' || kind === 'primary'));
    var nameCell;
    if (kind === 'brokerage' || kind === 'admin_fee') nameCell = '<input data-f="name" value="' + h(l.name || M.BROKER_NAME) + '"' + (payeeEdit ? '' : ' readonly tabindex="-1"') + ' aria-label="' + h(label) + ' payee">';
    else if (kind === 'primary') nameCell = '<input data-f="name" value="' + h(l.name || (pack.header && pack.header.agentName) || '') + '"' + (payeeEdit ? '' : ' readonly tabindex="-1"') + ' aria-label="' + h(label) + '">';
    else if (M.AGENT_KINDS[kind]) {
      nameCell = '<select data-f="agentId" aria-label="' + h(label) + '"><option value="">Choose an ENESMA agent</option>' + agents.map(function (a) {
        return '<option value="' + h(a.id) + '"' + (a.id === l.agentId ? ' selected' : '') + '>' + h(a.name) + '</option>';
      }).join('') + '</select>';
    } else nameCell = '<input data-f="name" value="' + h(l.name || '') + '" maxlength="120" placeholder="Payee name" aria-label="' + h(label) + ' payee"' + (locked ? ' readonly' : '') + '>';
    var books = M.EBOOKS_KINDS.indexOf(kind) >= 0;
    var amtLock = locked || ((kind === 'admin_fee' || kind === 'brokerage') && !adminEdit);
    var shown = l.amount === '' || l.amount == null ? '' : M.usd(l.amount);
    /* Admin Fee mail-to is the office address. A stored street address is kept; the fee description is not. */
    var noteVal = kind === 'admin_fee' ? M.adminFeeNote(l.note) : (l.note || '');
    return '<div class="cda-line" data-i="' + i + '" data-kind="' + h(kind) + '"><div class="cda-k"><b>' + h(label) + '</b>' + (books ? '<small>E-Books</small>' : '<small>CDA only</small>') + (kind !== 'brokerage' && kind !== 'primary' && kind !== 'admin_fee' && kind !== 'tc_fee' && !locked ? '<button type="button" class="link cda-rm">Remove</button>' : '') + '</div>' +
      nameCell +
      '<input data-f="amount" inputmode="decimal" value="' + h(shown) + '" placeholder="$0.00" aria-label="' + h(label) + ' amount"' + (amtLock ? ' readonly' : '') + '>' +
      '<input data-f="note" value="' + h(noteVal) + '" maxlength="250" placeholder="Mail to" aria-label="' + h(label) + ' mail to"' + (locked ? ' readonly' : '') + '></div>';
  }

  function readLines(root) {
    var A = app();
    return A.qsa('.cda-line', root).map(function (row) {
      var kind = row.getAttribute('data-kind');
      var nameEl = row.querySelector('[data-f="name"]');
      var agentEl = row.querySelector('[data-f="agentId"]');
      var agentId = agentEl ? agentEl.value : (kind === 'primary' ? (root._agentId || '') : '');
      var name = nameEl ? nameEl.value.trim() : '';
      if (agentEl && agentEl.selectedOptions && agentEl.selectedOptions[0] && agentId) name = agentEl.selectedOptions[0].textContent.replace(/\s·\s[\d.]+%$/, '').trim();
      var amtRaw = row.querySelector('[data-f="amount"]').value.trim();
      return { kind: kind, amount: amtRaw === '' ? '' : M.round2(M.num(amtRaw)), name: name, agentId: agentId || '', vendorId: '', pct: '', note: row.querySelector('[data-f="note"]').value.trim() };
    });
  }

  function paintTotals(root, header) {
    var A = app(), host = A.qs('.cda-tot', root);
    if (!host) return;
    var s = M.settlement(readLines(root), M.grossOf(header));
    var priTxt = s.primary == null ? '—' : money2(s.primary);
    var title = '', detail, cls;
    if (s.under) {
      cls = 'err';
      title = 'Primary Agent is below $0.00';
      detail = 'Primary Agent is ' + priTxt + '. Lower the other amounts so the Primary Agent stays at $0.00 or more. The locked total gross stays ' + money2(s.gross) + '.';
    } else if (s.diff !== 0) {
      cls = 'err';
      title = 'These amounts do not match';
      detail = 'Lines total ' + money2(s.sum) + '. They must equal the locked total gross of ' + money2(s.gross) + ' before this CDA can be saved.';
    } else {
      cls = 'ok';
      detail = 'Lines equal the locked total gross.';
    }
    host.className = 'cda-tot ' + cls;
    host.setAttribute('role', cls === 'err' ? 'alert' : 'status');
    host.setAttribute('aria-live', cls === 'err' ? 'assertive' : 'polite');
    host.innerHTML = (cls === 'err' ? '<strong class="cda-tot-title">' + A.h(title) + '</strong><span class="cda-pri">Primary Agent ' + A.h(priTxt) + '</span>' : '') +
      '<span class="cda-tot-row"><span>Lines ' + A.h(money2(s.sum)) + '</span><span>Total gross ' + A.h(money2(s.gross)) + '</span></span>' +
      '<span class="cda-tot-msg">' + A.h(detail) + '</span>';
    root._mismatch = !!s.mismatch;
    root._mismatchMsg = s.mismatch ? (title ? title + '. ' + detail : detail) : '';
    ['#cdaSave', '#cdaSend'].forEach(function (id) {
      var b = A.qs(id, root);
      if (b) b.disabled = !!s.mismatch;
    });
    if (typeof root._afterTotals === 'function') root._afterTotals();
  }

  // The blank CDA form comes from the TC API (hubFile, signed-in only) when the backend offers it, so the form
  // does not have to be a public file. Older backends: the static copy.
  function cdaFormBytes(A) {
    var f = (A.S.pingData && A.S.pingData.features) || [];
    var fromStatic = function () {
      return fetch('../forms/cda.pdf', { cache: 'no-store' }).then(function (r) {
        if (!r.ok) throw new Error('Could not open the CDA form.');
        return r.arrayBuffer();
      });
    };
    if (f.indexOf('hub_files') < 0) return fromStatic();
    return A.api('hubFile', { key: 'cda' }).then(function (d) {
      var bin = atob(d.base64), bytes = new Uint8Array(bin.length);
      for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      return bytes.buffer;
    }, function () { throw new Error('Could not open the CDA form.'); });
  }

  function fillPdf(header, lines) {
    var A = app();
    var fields = M.pdfFields(header, lines);
    return cdaFormBytes(A).then(function (buf) {
      return A.loadPdfLib().then(function (Lib) { return Lib.PDFDocument.load(buf); });
    }).then(function (doc) {
      var form = doc.getForm();
      Object.keys(fields).forEach(function (name) {
        try { form.getTextField(name).setText(fields[name] == null ? '' : String(fields[name])); } catch (e) { /* field missing on this PDF build */ }
      });
      try { form.updateFieldAppearances(); } catch (e2) { }
      try { form.flatten(); } catch (e3) { }
      return doc.save();
    });
  }

  function ownerUser() {
    var A = app(), s = A.S.user || {};
    if (s.owner) return Promise.resolve({ name: A.uName ? A.uName(s) : (s.name || BROKER.name), email: s.email || BROKER.email });
    if (!A.isAdmin()) return Promise.resolve(BROKER);
    return A.api('listUsers').then(function (users) {
      var o = (users || []).filter(function (u) { return u.owner && u.active !== false; })[0];
      if (!o) return BROKER;
      return { name: A.uName(o), email: o.email || o.username || BROKER.email };
    }, function () { return BROKER; });
  }
  function agentEmail(header, pack) {
    var onFile = agentById(pack, header && header.agentId);
    if (onFile && onFile.email) return Promise.resolve(String(onFile.email).trim());
    var A = app(), s = A.S.user || {};
    if (s.id && header.agentId && s.id === header.agentId) return Promise.resolve(s.email || '');
    if (!A.isAdmin()) return Promise.resolve(s.email && !header.agentId ? s.email : '');
    return A.api('listUsers').then(function (users) {
      var u = (users || []).filter(function (x) { return x.id === header.agentId; })[0];
      return u ? (u.email || u.username || '') : '';
    }, function () { return ''; });
  }
  function emailOk(s) { return /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(String(s || '').trim()); }

  function sendEnvelope(header, lines, agent, broker, txnId) {
    var A = app();
    return fillPdf(header, lines).then(function (bytes) {
      var b64 = A.bytesToB64(bytes);
      return esignSession().then(function (tok) {
        return A.loadPdfLib().then(function (Lib) {
          return Lib.PDFDocument.load(bytes).then(function (doc) {
            var p = doc.getPages()[0].getSize();
            return { b64: b64, rects: M.signRects(p.width, p.height), pages: doc.getPageCount() };
          });
        }).then(function (pdf) {
          var r = pdf.rects;
          function fld(type, who, box, label) { return { type: type, recipient: who, page: box.page, x: box.x, y: box.y, w: box.w, h: box.h, required: true, label: label }; }
          var fields = [fld('signature', 'agent', r.agentSig, 'Agent signature'), fld('date', 'agent', r.agentDate, 'Date'), fld('signature', 'owner', r.brokerSig, 'Broker signature'), fld('date', 'owner', r.brokerDate, 'Date')];
          var heading = M.cdaSignHeading(header);
          return esignCall('createEnvelope', {
            name: heading,
            subject: 'Please sign: CDA',
            message: '',
            orderMode: 'sequential',
            pages: pdf.pages || 1,
            templateId: '',
            tcTxnId: txnId || '',
            fields: fields,
            pdf: pdf.b64,
            recipients: [
              { key: 'agent', name: agent.name, email: agent.email, roleLabel: 'Agent', order: 1 },
              { key: 'owner', name: broker.name, email: broker.email, roleLabel: 'Broker', order: 2 }
            ]
          }, tok);
        });
      });
    });
  }

  function pullSigned(txnId, envelopeId) {
    var A = app();
    return esignSession().then(function (tok) {
      return esignCall('getEnvelope', { id: envelopeId }, tok).then(function (d) {
        var env = d.envelope || d;
        if (!env || env.status !== 'completed') return { waiting: true, status: env && env.status };
        return esignCall('getEnvelopePdf', { id: envelopeId, final: true }, tok).then(function (pdf) {
          var b64 = String(pdf.pdf || pdf.base64 || '');
          return A.api('cdaOnSigned', { txnId: txnId, envelopeId: envelopeId, base64: b64, name: (pdf.name || 'CDA-signed.pdf') }).then(function (out) { return { signed: true, out: out }; });
        });
      });
    });
  }

  function open(itemId) {
    var A = app(), t = A.S.txn && A.S.txn.txn;
    if (!t) return;
    var m = A.modal('<h2>Commission Disbursement Authorization</h2><div class="loading"><span class="spin"></span> Loading CDA…</div>', true);
    A.api('cdaGet', { txnId: t.id }).then(function (pack) {
      pack = pack || {};
      if (A.S.txn && A.S.txn.txn.id === t.id) A.S.txn.cdaPack = pack;
      draw(m, t, itemId, pack);
    }, function (err) {
      if (unknown(err)) {
        var header = M.headerFromTxn(t);
        var sug = M.fallbackSuggest(header, null, M.ADMIN_FEE);
        draw(m, t, itemId, { cda: null, executed: null, versions: [], header: header, suggested: sug.lines, adminFee: M.ADMIN_FEE, agents: [], escrowCheck: null, lineKinds: M.KINDS, eBooksKinds: M.EBOOKS_KINDS, offline: true, suggestMeta: sug });
        return;
      }
      A.qs('.box', m).innerHTML = '<button class="close" aria-label="Close">×</button><h2>CDA</h2><div class="err">' + A.h(err.message) + '</div>';
      A.qs('.close', m).onclick = m.close;
    });
  }

  function draw(m, txn, itemId, pack) {
    var A = app(), h = A.h, header = pack.header || {};
    var cda = pack.cda, status = (cda && cda.status) || '';
    var locked = status === 'sent' || status === 'executed';
    var adminEdit = !locked && (!!pack.canOverride || !!(A.isAdmin && A.isAdmin()));
    var ov0 = M.overridesOf(pack);
    var linesTouched = !!(ov0 && (ov0.keepLines === true || ov0.keepLines === 1 || ov0.keepLines === '1' || ov0.keepLines === 'true'));
    var lines = M.linesForEdit(pack);
    var primary = lines.filter(function (l) { return l.kind === 'primary'; })[0];
    if (primary) { if (!primary.agentId) primary.agentId = header.agentId || ''; if (!primary.name) primary.name = header.agentName || ''; }
    var bro = lines.filter(function (l) { return l.kind === 'brokerage'; })[0];
    if (bro && !bro.name) bro.name = M.BROKER_NAME;
    var shown = Object.assign({}, header);
    if (adminEdit) {
      ['street', 'city', 'state', 'zip', 'price', 'commission', 'commissionType', 'totalGross', 'escrowNumber', 'escrowCompany', 'escrowOfficer', 'escrowEmail', 'agentName', 'side', 'date'].forEach(function (k) {
        if (ov0[k] !== undefined && ov0[k] !== null && ov0[k] !== '') shown[k] = ov0[k];
      });
      if (!shown.state) {
        var stateMatch = String(shown.address || '').match(/,\s*([A-Z]{2})\s+\d{5}(?:-\d{4})?\s*$/);
        if (stateMatch) shown.state = stateMatch[1];
      }
    }
    var splitInfo = M.splitOf(M.splitAgentForEdit(pack));
    var agentName0 = String(header.agentName || '').trim() || 'this agent';

    function pctDigits(n) {
      var x = M.round2(n);
      if (!isFinite(x)) return '';
      return x.toFixed(2).replace(/\.?0+$/, '');
    }
    function commissionPair(src) {
      src = src || {};
      var price = M.round2(M.num(src.price));
      var type = src.commissionType === 'amount' ? 'amount' : 'percent';
      var comm = src.commission !== '' && src.commission != null ? M.round2(M.num(src.commission)) : '';
      var hasGross = src.totalGross !== '' && src.totalGross != null;
      var dollars = hasGross ? M.round2(M.num(src.totalGross)) : (comm === '' ? 0 : (type === 'amount' ? comm : M.round2(price * comm / 100)));
      var pct = price > 0 ? M.round2(dollars / price * 100) : (type === 'percent' ? comm : '');
      return { price: price, dollars: dollars, pct: pct };
    }
    function commissionLabel(pair) {
      if (!pair) return '—';
      var money = pair.dollars === '' || pair.dollars == null ? '' : M.usd(pair.dollars);
      var pct = pair.pct === '' || pair.pct == null ? '' : pctDigits(pair.pct);
      if (money && pct !== '') return money + ' · ' + pct + '%';
      return money || (pct !== '' ? pct + '%' : '—');
    }
    function headerBits() {
      var rows = [
        ['Property', header.address], ['Sales price', header.price ? money2(header.price) : '—'],
        ['Commission', commissionLabel(commissionPair(header))], ['Agent', header.agentName],
        ['Representation', M.sideLabel(header.side, header.type)],
        ['Escrow #', header.escrowNumber], ['Escrow company', header.escrowCompany],
        ['Escrow officer', header.escrowOfficer], ['Escrow email', header.escrowEmail]
      ];
      return '<dl class="cda-lock">' + rows.map(function (r) { return '<div><dt>' + h(r[0]) + '</dt><dd>' + h(r[1] || '—') + '</dd></div>'; }).join('') + '</dl>';
    }
    function adminFields() {
      function moneyVal(v) { return v === '' || v == null ? '' : M.usd(v); }
      function inp(id, label, value, mode) {
        var extra = mode === 'date' ? ' type="date"' : (mode === 'money' || mode === 'num' ? ' inputmode="decimal"' : '');
        var val = mode === 'money' ? moneyVal(value) : (value == null ? '' : value);
        return '<label>' + h(label) + '<input id="' + id + '"' + extra + ' value="' + h(val) + '" aria-label="' + h(label) + '"></label>';
      }
      var sides = [['buyer', 'Buyer'], ['seller', 'Seller'], ['both', 'Both sides'], ['tenant', 'Tenant'], ['landlord', 'Landlord']];
      if (shown.side && !sides.some(function (s) { return s[0] === shown.side; })) sides.push([shown.side, M.sideLabel(shown.side, shown.type) || shown.side]);
      var ct = shown.commissionType === 'amount' ? 'amount' : 'percent';
      return '<div class="cda-ov">' +
        inp('ovStreet', 'Street', shown.street) + inp('ovCity', 'City', shown.city) + inp('ovState', 'State', shown.state) + inp('ovZip', 'ZIP', shown.zip) +
        inp('ovPrice', 'Sales price', shown.price, 'money') +
        '<label>Commission<span class="cda-comm"><input id="ovComm" inputmode="decimal" value="' + h(commissionLabel(commissionPair(shown))) + '" aria-label="Commission"><span class="seg" role="group" aria-label="Commission type"><button type="button" data-ct="percent"' + (ct === 'percent' ? ' class="on"' : '') + '>%</button><button type="button" data-ct="amount"' + (ct === 'amount' ? ' class="on"' : '') + '>$</button></span></span></label>' +
        inp('ovAgent', 'Agent', shown.agentName) +
        '<label>Representation<select id="ovSide" aria-label="Representation">' + sides.map(function (s) { return '<option value="' + h(s[0]) + '"' + (s[0] === shown.side ? ' selected' : '') + '>' + h(s[1]) + '</option>'; }).join('') + '</select></label>' +
        inp('ovEscrow', 'Escrow #', shown.escrowNumber) + inp('ovEscrowCo', 'Escrow company', shown.escrowCompany) + inp('ovOfficer', 'Escrow officer', shown.escrowOfficer) + inp('ovEmail', 'Escrow email', shown.escrowEmail) +
        inp('ovDate', 'CDA date', shown.date || '', 'date') +
        '</div>';
    }
    var ver = cda && cda.version ? ' · v' + cda.version : '';
    var stLabel = { draft: 'Draft', sent: 'Out for signature', executed: 'Signed' }[status] || (status ? status : 'New');
    var executedNote = pack.executed && status !== 'executed' ? '<div class="ok">Latest signed CDA is v' + h(pack.executed.version || '') + '. This draft does not replace it until it is signed again. Books keep the latest fully signed CDA.</div>' : '';
    var html = '<h2>Commission Disbursement Authorization</h2><p class="sub">' + h(stLabel + ver) + (pack.offline ? ' · backend 1.7.1 is not on this server yet. You can review the form; saving needs that update.' : '') + '</p>' + executedNote +
      '<h3 class="cda-h">From the file' + (adminEdit ? '' : ' <small>Locked</small>') + '</h3>' + (adminEdit ? adminFields() : headerBits()) +
      (adminEdit ? '<div class="err" id="cdaSplitMiss"' + (splitInfo ? ' hidden' : '') + '>Split missing for ' + h(agentName0) + '.</div>' : '') +
      '<div id="cdaErr"></div>' +
      '<div class="cda-lines" id="cdaLines">' + lines.map(function (l, i) { return lineRow(l, i, pack, locked, adminEdit); }).join('') + '</div>' +
      (locked ? '' : '<div class="cda-add"><button type="button" class="ub" data-add="co_list">+ Co-Listing Agent</button><button type="button" class="ub" data-add="co_buyer">+ Co-Buyer Agent</button><button type="button" class="ub" data-add="referral_inhouse">+ In-House Referral</button><button type="button" class="ub" data-add="referral_outside">+ Outside Referral</button><button type="button" class="ub" data-add="tc_fee">+ TC Fee</button><button type="button" class="ub" data-add="other">+ Other</button><button type="button" class="ub" data-add="credit">+ Credit</button></div>') +
      '<div class="cda-foot"><div class="cda-tot" role="status" aria-live="polite"></div>' +
      '<div class="cda-sign" id="cdaSign"></div>' +
      '<div class="actions" id="cdaActs"></div></div>';
    A.qs('.box', m).innerHTML = '<button class="close" aria-label="Close">×</button>' + html;
    A.qs('.close', m).onclick = m.close;
    var box = A.qs('.box', m);
    box._agentId = header.agentId || '';
    box._linesBox = A.qs('#cdaLines', m);
    box._commType = shown.commissionType === 'amount' ? 'amount' : 'percent';
    box._afterTotals = lockSend;

    function amountInput(kind) { var row = A.qs('.cda-line[data-kind="' + kind + '"]', box); return row ? row.querySelector('[data-f="amount"]') : null; }
    function liveSplit() {
      var info = M.splitOf(M.splitAgentForEdit(pack));
      return info ? info.split : null;
    }
    function liveAdminFee() {
      if (ov0.adminFee !== '' && ov0.adminFee != null && isFinite(Number(ov0.adminFee))) return M.round2(M.num(ov0.adminFee));
      return pack.adminFee != null && pack.adminFee !== '' ? pack.adminFee : M.ADMIN_FEE;
    }
    function readOverrides() {
      function raw(id) { var el = A.qs('#' + id, box); return el ? el.value.trim() : ''; }
      function money(id) { var s = raw(id); return s === '' ? '' : M.round2(M.num(s)); }
      var street = raw('ovStreet'), city = raw('ovCity'), state = raw('ovState'), zip = raw('ovZip');
      var cityLine = [city, state].filter(Boolean).join(', ');
      if (zip) cityLine = cityLine ? (cityLine + ' ' + zip) : zip;
      var linesNow = readLines(box);
      function payee(kind) { var row = linesNow.filter(function (l) { return l.kind === kind; })[0]; return row ? row.name : ''; }
      var comm = shownCommission(false);
      return {
        street: street, city: city, state: state, zip: zip,
        address: [street, cityLine].filter(Boolean).join(', '),
        price: money('ovPrice'),
        commission: comm.commission,
        commissionType: comm.type,
        totalGross: comm.dollars,
        escrowNumber: raw('ovEscrow'), escrowCompany: raw('ovEscrowCo'), escrowOfficer: raw('ovOfficer'), escrowEmail: raw('ovEmail'),
        agentName: raw('ovAgent'), side: raw('ovSide'), date: raw('ovDate'),
        keepLines: !!linesTouched,
        payeeNames: { brokerage: payee('brokerage'), primary: payee('primary'), admin_fee: payee('admin_fee') }
      };
    }
    function shownCommission(fromPrice) {
      var priceEl = A.qs('#ovPrice', box), el = A.qs('#ovComm', box);
      var price = priceEl ? M.round2(M.num(priceEl.value)) : 0;
      var type = box._commType === 'amount' ? 'amount' : 'percent';
      var raw = el ? el.value.trim() : '';
      var dollars = 0, pct = '';
      if (raw.indexOf('·') >= 0) {
        var bits = raw.split('·');
        var shownDollars = M.round2(M.num(bits[0]));
        var shownPct = M.round2(M.num(bits[1]));
        if (fromPrice && type === 'percent') { pct = shownPct; dollars = M.round2(price * pct / 100); }
        else if (fromPrice) { dollars = shownDollars; pct = price > 0 ? M.round2(dollars / price * 100) : ''; }
        else { dollars = shownDollars; pct = shownPct; }
      } else if (raw === '') {
        dollars = 0; pct = 0;
      } else if (type === 'amount') {
        dollars = M.round2(M.num(raw));
        pct = price > 0 ? M.round2(dollars / price * 100) : '';
      } else {
        pct = M.round2(M.num(raw));
        dollars = M.round2(price * pct / 100);
      }
      return { price: price, dollars: dollars, pct: pct, type: type, commission: type === 'percent' ? pct : dollars };
    }
    function paintCommission(editing, fromPrice) {
      var el = A.qs('#ovComm', box);
      if (!el) return;
      var pair = shownCommission(!!fromPrice);
      if (editing) el.value = pair.type === 'amount' ? String(pair.dollars) : (pair.pct === '' ? '' : String(pair.pct));
      else el.value = commissionLabel(pair);
    }
    function viewHeader() {
      if (!adminEdit) return header;
      var ov = readOverrides();
      return Object.assign({}, header, {
        street: ov.street, city: ov.city, state: ov.state, zip: ov.zip, address: ov.address,
        price: ov.price, commission: ov.commission, commissionType: ov.commissionType, totalGross: ov.totalGross,
        escrowNumber: ov.escrowNumber, escrowCompany: ov.escrowCompany, escrowOfficer: ov.escrowOfficer, escrowEmail: ov.escrowEmail,
        agentName: ov.agentName, side: ov.side, date: ov.date
      });
    }
    function lockSend() {
      var miss = liveSplit() == null;
      var note = A.qs('#cdaSplitMiss', box);
      var name = String((viewHeader().agentName || header.agentName || '')).trim() || 'this agent';
      if (note) { note.hidden = !miss; note.textContent = 'Split missing for ' + name + '.'; }
      var send = A.qs('#cdaSend', box);
      if (send && miss) send.disabled = true;
    }
    function balancePrimary() {
      var hdr = viewHeader();
      var sp = liveSplit();
      if (sp == null || linesTouched) { paintTotals(box, hdr); return; }
      var plan = M.rebalanceAmounts(readLines(box), M.grossOf(hdr), sp, liveAdminFee());
      var broIn = amountInput('brokerage');
      var input = amountInput('primary');
      var admIn = amountInput('admin_fee');
      if (broIn && document.activeElement !== broIn) broIn.value = plan.brokerage === '' ? '' : M.usd(plan.brokerage);
      if (admIn && document.activeElement !== admIn && !admIn.readOnly) admIn.value = plan.admin === '' ? '' : M.usd(plan.admin);
      if (input && !input.readOnly && document.activeElement !== input) input.value = plan.primary === '' ? '' : M.usd(plan.primary);
      paintTotals(box, hdr);
    }
    function formatAmount(input) {
      if (!input || input.readOnly) return;
      var raw = input.value.trim();
      input.value = raw === '' ? '' : M.usd(raw);
    }
    function holdLine(row, field) {
      if (!adminEdit || !row) return;
      var kind = row.getAttribute('data-kind');
      if ((field === 'amount' || field === 'name') && (kind === 'brokerage' || kind === 'admin_fee' || kind === 'primary')) linesTouched = true;
    }
    function onLineEdit(e) {
      var row = e.target && e.target.closest && e.target.closest('.cda-line');
      if (!row) return;
      holdLine(row, e.target.getAttribute('data-f'));
      if (e.target.getAttribute('data-f') === 'agentId') {
        var note = row.querySelector('[data-f="note"]');
        ensureAgentDetails(pack, e.target.value).then(function (who) {
          var mail = M.agentAddress(who);
          if (note && !note.value.trim() && mail) note.value = mail;
        });
      }
      if (e.target.getAttribute('data-f') === 'amount' && row.getAttribute('data-kind') !== 'primary') balancePrimary();
      else paintTotals(box, viewHeader());
    }
    box.addEventListener('input', onLineEdit);
    box.addEventListener('change', function (e) {
      if (e.target && e.target.getAttribute && e.target.getAttribute('data-f') === 'amount') onLineEdit(e);
    });
    box.addEventListener('focusout', function (e) {
      if (e.target && e.target.getAttribute && e.target.getAttribute('data-f') === 'amount') formatAmount(e.target);
      if (e.target && e.target.closest && e.target.closest('.cda-line') && e.target.closest('.cda-line').getAttribute('data-kind') !== 'primary') balancePrimary();
    });
    A.qsa('.cda-rm', box).forEach(function (b) { b.onclick = function () { b.closest('.cda-line').remove(); balancePrimary(); }; });
    A.qsa('[data-add]', box).forEach(function (b) {
      b.onclick = function () {
        var kind = b.getAttribute('data-add');
        if ((kind === 'tc_fee' || kind === 'referral_inhouse' || kind === 'referral_outside') && A.qs('.cda-line[data-kind="' + kind + '"]', box)) { A.toast('That row is already on the CDA.', 1); return; }
        var row = document.createElement('div');
        row.innerHTML = lineRow(M.blank(kind), A.qsa('.cda-line', box).length, pack, false, adminEdit);
        var node = row.firstChild;
        A.qs('#cdaLines', box).appendChild(node);
        var rm = node.querySelector('.cda-rm'); if (rm) rm.onclick = function () { node.remove(); balancePrimary(); };
        var amt = node.querySelector('[data-f="amount"]'); if (amt) amt.focus();
        balancePrimary();
      };
    });
    if (adminEdit) {
      var commEl = A.qs('#ovComm', box);
      if (commEl) {
        commEl.addEventListener('focus', function () { paintCommission(true); commEl.select(); });
        commEl.addEventListener('blur', function () {
          paintCommission(false);
          if (!linesTouched) balancePrimary();
          else paintTotals(box, viewHeader());
        });
      }
      box.addEventListener('input', function (e) {
        if (!e.target || !e.target.id || e.target.id.indexOf('ov') !== 0) return;
        var id = e.target.id;
        if (id === 'ovPrice') paintCommission(false, true);
        if (!linesTouched && (id === 'ovComm' || id === 'ovPrice')) balancePrimary();
        else paintTotals(box, viewHeader());
      });
      A.qsa('[data-ct]', box).forEach(function (b) {
        b.onclick = function () {
          var el = A.qs('#ovComm', box);
          var pair = shownCommission(false);
          var editing = el && document.activeElement === el;
          box._commType = b.getAttribute('data-ct');
          A.qsa('[data-ct]', box).forEach(function (x) { x.classList.toggle('on', x === b); });
          if (el) el.value = editing ? (box._commType === 'amount' ? String(pair.dollars) : (pair.pct === '' ? '' : String(pair.pct))) : commissionLabel(pair);
          paintTotals(box, viewHeader());
        };
      });
    }
    paintTotals(box, viewHeader());

    var acts = A.qs('#cdaActs', m);
    function err(msg) { A.qs('#cdaErr', m).innerHTML = msg ? '<div class="err">' + h(msg) + '</div>' : ''; }
    function saveBody(linesOut) {
      if (!adminEdit) return { txnId: txn.id, lines: linesOut };
      var overrides = readOverrides();
      return { txnId: txn.id, lines: linesOut, overrides: overrides };
    }
    function payloadLines() {
      balancePrimary();
      var hdr = viewHeader();
      var linesOut = M.ensureAdmin(readLines(box), liveAdminFee());
      var bad = linesOut.filter(function (l) { return l.kind === 'referral_inhouse' && M.num(l.amount) > 0 && !l.agentId; })[0]
        || linesOut.filter(function (l) { return (l.kind === 'co_list' || l.kind === 'co_buyer') && M.num(l.amount) > 0 && !l.agentId; })[0];
      if (bad) { err('Choose the ENESMA agent for ' + (M.LABELS[bad.kind] || bad.kind) + '.'); return null; }
      var s = M.settlement(linesOut, M.grossOf(hdr));
      if (s.under) { err('Primary Agent is ' + money2(s.primary) + '. Lower the other amounts so the Primary Agent stays at $0.00 or more. The locked total gross stays ' + money2(s.gross) + '.'); return null; }
      if (s.diff !== 0) { err('Lines total ' + money2(s.sum) + '. They must equal the locked total gross of ' + money2(s.gross) + ' before this CDA can be saved.'); return null; }
      err('');
      return linesOut;
    }
    if (!locked && !pack.offline) {
      acts.innerHTML = '<button type="button" class="ub" id="cdaSave">Save Draft</button><button type="button" class="btn" id="cdaSend">Send for E-Sign</button>';
      A.qs('#cdaSave', m).onclick = function () {
        var linesOut = payloadLines(); if (!linesOut) return;
        var b = this; b.disabled = true;
        A.api('cdaSaveDraft', saveBody(linesOut)).then(function () { m.close(); A.toast('CDA draft saved.'); A.refresh(); }, function (e) {
          b.disabled = false;
          if (e.code === 'CONFLICT') err('This CDA was sent or signed. Use Revise CDA before saving changes.');
          else err(e.message);
        });
      };
      A.qs('#cdaSend', m).onclick = function () { startSend(payloadLines()); };
    } else if (pack.offline) {
      acts.innerHTML = '<p class="sub">Saving and E-Sign start once Transaction Center 1.7.1 is deployed.</p>';
    }
    if (status === 'sent' || status === 'executed') {
      var rev = document.createElement('button'); rev.type = 'button'; rev.className = 'ub'; rev.id = 'cdaRev'; rev.textContent = 'Revise CDA';
      acts.appendChild(rev);
      rev.onclick = function () { revise(pack); };
    }
    paintTotals(box, viewHeader());
    if (status === 'sent') renderSent(pack);
    if (status === 'executed') renderExecuted(pack);

    function startSend(linesOut) {
      if (!linesOut || liveSplit() == null) return;
      err('');
      var sendBtn = A.qs('#cdaSend', m);
      if (sendBtn) sendBtn.disabled = true;
      var host = A.qs('#cdaSign', m);
      host.innerHTML = '<div class="loading"><span class="spin"></span> Sending for signature…</div>';
      function fail(msg) { host.innerHTML = ''; if (sendBtn) sendBtn.disabled = false; err(msg); lockSend(); }
      var hdr = viewHeader();
      Promise.all([agentEmail(header, pack), ownerUser()]).then(function (pair) {
        var ae = String(pair[0] || '').trim();
        var broker = pair[1] || {};
        var be = String(broker.email || '').trim();
        var bn = String(broker.name || '').trim();
        var missing = [];
        if (!emailOk(ae)) missing.push('agent email');
        if (!emailOk(be)) missing.push('broker email');
        if (missing.length) {
          fail('This CDA cannot be sent. The ' + missing.join(' and the ') + (missing.length > 1 ? ' are' : ' is') + ' not on file.');
          return;
        }
        return A.api('cdaSaveDraft', saveBody(linesOut)).then(function () {
          if (A.DEMO) return { envelope: { id: 'demo-' + txn.id } };
          return sendEnvelope(hdr, linesOut, { name: hdr.agentName || header.agentName || 'Agent', email: ae }, { name: bn || BROKER.name, email: be }, txn.id);
        }).then(function (env) {
          var id = (env.envelope && env.envelope.id) || env.id;
          if (!id) throw new Error('E-Sign did not return an envelope.');
          var sent = { txnId: txn.id, envelopeId: id };
          if (adminEdit) { var overrides = readOverrides(); sent.overrides = overrides; }
          return A.api('cdaMarkSent', sent);
        }).then(function () {
          m.close();
          A.toast(A.DEMO ? 'Demo: CDA marked sent. The owner records the signed PDF from this file.' : 'CDA sent for signature.');
          A.refresh();
        }, function (e) {
          if (e.code === 'CONFLICT') fail('This CDA was already sent or signed. Revise it before sending again.');
          else if (e.code === 'GMAIL') {
            host.innerHTML = '';
            if (sendBtn) sendBtn.disabled = false;
            lockSend();
            var pop = A.modal('<p>Connect your email in the Agent Hub to send for e-signing.</p><div class="actions"><button type="button" class="btn" id="cdaHubOpen">Open Connections</button><button type="button" class="ub" id="cdaHubClose">Close</button></div>');
            A.qs('#cdaHubOpen', pop).onclick = function () { window.location.assign('https://agent.enesmarealty.com/?open=connections'); };
            A.qs('#cdaHubClose', pop).onclick = pop.close;
          } else fail(e.message);
        });
      }, function (e) { fail(e.message); });
    }
    function revise() {
      var reason = window.prompt('Why is this CDA being revised? The previous signature request is voided. The latest fully signed CDA stays on the books until the new one is signed.');
      if (!reason || !String(reason).trim()) return;
      A.api('cdaRevise', { txnId: txn.id, reason: String(reason).trim() }).then(function () { A.toast('CDA reopened as a new draft.'); m.close(); A.refresh(); }, function (e) { err(e.message); });
    }
    function renderSent(p) {
      var env = (p.cda && p.cda.envelopeId) || '';
      var host = A.qs('#cdaSign', m);
      var owner = A.S.user && (A.S.user.owner || A.isAdmin());
      host.innerHTML = '<p class="sub">Out for signature' + (env ? ' · envelope ' + h(env) : '') + '.</p>' +
        (owner ? '<button type="button" class="btn" id="cdaPull">' + (A.DEMO ? 'Demo: Record Signed PDF' : 'Check E-Sign and File the Signed PDF') + '</button>' : '<p class="sub">When both have signed, the owner files the signed PDF on this checklist.</p>');
      var pull = A.qs('#cdaPull', m);
      if (!pull) return;
      pull.onclick = function () {
        pull.disabled = true; err('');
        var done = function (msg) { m.close(); A.toast(msg); A.refresh(); };
        if (A.DEMO) {
          A.api('cdaOnSigned', { txnId: txn.id, envelopeId: env || ('demo-' + txn.id), base64: 'JVBERi0xLjEK', name: 'CDA-signed.pdf' }).then(function () { done('Signed CDA filed. Checklist compliance review is still pending. Owner amount approval in E-Books is separate.'); }, function (e) { pull.disabled = false; err(e.message); });
          return;
        }
        pullSigned(txn.id, env).then(function (r) {
          if (r.waiting) { pull.disabled = false; err('E-Sign is not finished yet' + (r.status ? ' (' + r.status + ').' : '.')); return; }
          done('Signed CDA filed on the checklist. Compliance review is still pending. This did not approve the checklist item. Owner amount approval in E-Books is separate.');
        }, function (e) { pull.disabled = false; err(e.message || 'The signed PDF could not be filed on the checklist.'); });
      };
      if (owner && !A.DEMO && env) {
        pullSigned(txn.id, env).then(function (r) {
          if (r.signed) { m.close(); A.toast('Signed CDA filed on the checklist. Compliance review is still pending. This did not approve the checklist item.'); A.refresh(); }
        }, function (e) { err(e.message || 'The signed PDF could not be filed on the checklist.'); });
      }
    }
    function renderExecuted(p) {
      var host = A.qs('#cdaSign', m);
      var q = p.cda && (p.cda.queued || p.queued);
      host.innerHTML = '<div class="ok">Fully signed. The PDF is on this checklist item for compliance review and is not approved by filing. Owner amount approval, in E-Books, is the separate step that records brokerage and ENESMA agent amounts.' + (q ? ' ' + h(q) + ' queued.' : '') + '</div>';
    }
  }

  function escrowHtml() {
    var A = app();
    if (!A || !A.S.txn || !A.S.user || !A.S.user.owner) return '';
    var t = A.S.txn.txn;
    if (!t || t.status !== 'Closed') return '';
    var p = A.S.txn.cdaPack;
    if (!p) return '';
    var executed = p.executed || (p.cda && p.cda.status === 'executed' ? p.cda : null);
    if (!executed) return '';
    var expected = M.grossOf(p.header);
    var chk = p.escrowCheck || {};
    var h = A.h;
    var prior = chk.date ? '<p class="' + (chk.match ? 'ok' : 'err') + '">Last confirmation ' + h(chk.date) + ' · check ' + h(chk.checkNumber || '') + ' · ' + money2(chk.amount) + (chk.match ? ' · match' : ' · mismatch ' + money2(chk.difference || 0)) + '.</p>' : '';
    return '<div class="card gb cda-esc" id="cdaEsc"><h3>Broker Commission Check</h3><p class="sub">Confirm the commission check against the signed CDA total gross of <b>' + money2(expected) + '</b>. Brokerage commission and the admin fee are recorded only after you enter the date that check was deposited, and only for those approved amounts. Agent commission amounts are not dated from this deposit.</p>' + prior +
      '<div id="cdaEscErr"></div><div class="cda-who"><label>Date deposited<input type="date" id="escDate" value="' + h(chk.depositDate || '') + '"></label><label>Check #<input id="escNum" value="' + h(chk.checkNumber || '') + '" maxlength="40"></label><label>Amount<input id="escAmt" inputmode="decimal" value="' + h(chk.amount != null && chk.amount !== '' ? chk.amount : '') + '" placeholder="0.00"></label></div>' +
      '<p id="escLive" class="sub"></p><button type="button" class="btn" id="escGo">Confirm Deposit</button></div>';
  }
  function wireEscrow(root) {
    var A = app(), box = A.qs('#cdaEsc', root);
    if (!box) return;
    var expected = M.grossOf(A.S.txn.cdaPack && A.S.txn.cdaPack.header);
    function live() {
      var amt = A.qs('#escAmt', box).value.trim();
      var host = A.qs('#escLive', box);
      if (!amt) { host.textContent = ''; return; }
      var diff = M.round2(M.num(amt) - expected);
      host.textContent = diff === 0 ? 'Match. This check equals the signed CDA total gross.' : 'Mismatch ' + money2(diff) + ' versus the signed CDA. Books stay open until it matches.';
    }
    A.qs('#escAmt', box).oninput = live; live();
    A.qs('#escGo', box).onclick = function () {
      var date = A.qs('#escDate', box).value, num = A.qs('#escNum', box).value.trim(), amt = A.qs('#escAmt', box).value.trim();
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !num || !(M.num(amt) > 0)) { A.qs('#cdaEscErr', box).innerHTML = '<div class="err">Enter the date the check was deposited, the check number, and the amount.</div>'; return; }
      var b = this; b.disabled = true;
      A.api('ebConfirmEscrowCheck', { txnId: A.S.txn.txn.id, depositDate: date, checkNumber: num, amount: amt }).then(function (d) {
        var c = (d && d.escrowCheck) || {};
        A.toast(c.match ? (d.incomePosted ? 'Brokerage income recorded on the deposit date.' : 'Deposit date saved. Brokerage income is recorded when the signed CDA amount is approved.') : 'Recorded. The check does not match the CDA, so brokerage income was not recorded.');
        A.refresh();
      }, function (e) { b.disabled = false; A.qs('#cdaEscErr', box).innerHTML = '<div class="err">' + A.h(e.message) + '</div>'; });
    };
  }

  function mountPending(host) {
    var A = app();
    if (!host) return;
    host.innerHTML = '<div class="loading"><span class="spin"></span> Checking CDA approvals…</div>';
    A.api('ebCdaPending').then(function (d) {
      var rows = (d && d.pending) || [];
      if (!rows.length) { host.innerHTML = '<p class="sub">No signed-CDA amounts are waiting for approval.</p>'; return; }
      var h = A.h;
      host.innerHTML = '<h2 class="ebh2">Owner Amount Approval</h2><p class="sub">This is not checklist compliance review. Compliance review is the separate Approve or Reject step on the CDA checklist item. Approving here records the latest signed CDA amounts: each ENESMA agent amount on the actual escrow closing date, with no agent deposit date. If that closing date is missing, the agent amount stays unrecorded. Brokerage income stays off the books until the check deposit date is confirmed. TC fee, admin fee, outside referral, other, and credits are not here.</p>' +
        '<div class="ebtable"><table class="ebt" id="cdaPendTbl"><thead><tr><th></th><th>File</th><th>Op</th><th>Payee</th><th>Kind</th><th class="r">Amount</th></tr></thead><tbody>' +
        rows.map(function (r) {
          return '<tr data-id="' + h(r.id) + '"><td><input type="checkbox" class="cdaP" checked aria-label="Include"></td><td>' + h(r.title || r.txnId || '') + '</td><td>' + h(r.op || '') + '</td><td>' + h(r.payeeName || r.name || '—') + '</td><td>' + h(r.kind || r.importKey || '') + '</td><td class="r">' + money2(r.amount) + '</td></tr>';
        }).join('') + '</tbody></table></div><div class="ebbar"><button type="button" class="btn" id="cdaAp">Approve Selected</button><button type="button" class="ub" id="cdaRj">Reject Selected</button></div>';
      function ids() { return A.qsa('#cdaPendTbl tbody tr', host).filter(function (tr) { return A.qs('.cdaP', tr).checked; }).map(function (tr) { return tr.getAttribute('data-id'); }); }
      function decide(decision) {
        var list = ids(); if (!list.length) { A.toast('Select at least one row.', 1); return; }
        A.api('ebCdaDecide', { ids: list, decision: decision }).then(function (res) {
          res = res || {};
          var parts = [];
          if (decision === 'reject') parts.push('Rejected ' + (res.rejected || 0) + '.');
          else {
            if (res.approved) parts.push('Recorded ' + res.approved + ' commission amount' + (res.approved === 1 ? '' : 's') + '.');
            if (res.awaitingDeposit) parts.push('Brokerage income waits for the deposit date.');
            if (res.missingCloseDate) parts.push('Agent commission was not recorded. The actual escrow closing date is missing.');
            if (!parts.length) parts.push('Nothing new was recorded.');
          }
          return A.ebAfter(parts.join(' '));
        }, function (e) { A.toast(e.message, 1); });
      }
      A.qs('#cdaAp', host).onclick = function () { decide('approve'); };
      A.qs('#cdaRj', host).onclick = function () { decide('reject'); };
      var txnIds = {};
      rows.forEach(function (r) { if (r.txnId) txnIds[r.txnId] = 1; });
      A.qsa('.ebim tr[data-id]').forEach(function (tr) {
        if (!txnIds[tr.getAttribute('data-id')]) return;
        var c = A.qs('.imC', tr); if (c) { c.checked = false; c.disabled = true; }
        tr.classList.add('done');
      });
    }, function (err) {
      host.innerHTML = unknown(err) ? '' : '<div class="err">' + A.h(err.message) + '</div>';
    });
  }

  window.TCCdaUi = { open: open, escrowHtml: escrowHtml, wireEscrow: wireEscrow, mountPending: mountPending };
})();

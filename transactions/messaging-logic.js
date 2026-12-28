/* Pure messaging rules shared by the demo server and the tests.
   The Apps Script file keeps the same rules. No network. */
(function (root) {
  'use strict';
  var GSM = '@£$¥èéùìòÇ\nØø\rÅåΔ_ΦΓΛΩΠΨΣΘΞ ÆæßÉ !"#¤%&\'()*+,-./0123456789:;<=>?¡ABCDEFGHIJKLMNOPQRSTUVWXYZÄÖÑÜ§¿abcdefghijklmnopqrstuvwxyzäöñüà';
  var EXT = '^{}\\[~]|€';
  var KEYS = { first_name: 1, last_name: 1, full_name: 1, company: 1, agent_name: 1, agent_first_name: 1, agent_phone: 1, agent_email: 1, signature: 1, property_address: 1, city: 1, open_house_date: 1, open_house_time: 1, appointment_time: 1 };
  var OPTIONAL = { signature: 1 };
  /* Shared blanks an agent types once (open house, appointment). property_address stays here for event campaigns.
     Email All and Text All do not use it: that address and city come from each contact. */
  var DETAILS = { property_address: 'Property address', open_house_date: 'Open house date', open_house_time: 'Open house hours', appointment_time: 'Appointment time' };
  var STATES = { AL: 1, AK: 1, AZ: 1, AR: 1, CA: 1, CO: 1, CT: 1, DE: 1, DC: 1, FL: 1, GA: 1, HI: 1, ID: 1, IL: 1, IN: 1, IA: 1, KS: 1, KY: 1, LA: 1, ME: 1, MD: 1, MA: 1, MI: 1, MN: 1, MS: 1, MO: 1, MT: 1, NE: 1, NV: 1, NH: 1, NJ: 1, NM: 1, NY: 1, NC: 1, ND: 1, OH: 1, OK: 1, OR: 1, PA: 1, RI: 1, SC: 1, SD: 1, TN: 1, TX: 1, UT: 1, VT: 1, VA: 1, WA: 1, WV: 1, WI: 1, WY: 1 };
  var ALIAS = { firstname: 'first_name', lastname: 'last_name', fullname: 'full_name', first: 'first_name', last: 'last_name', name: 'full_name' };
  var OFFICE = { name: 'ENESMA Realty', address: '8311 Haven Ave #150, Rancho Cucamonga, CA 91730' };
  var PROVIDERS = {
    gmail: { label: 'Gmail', host: 'smtp.gmail.com', port: 465, secure: 'tls' },
    yahoo: { label: 'Yahoo', host: 'smtp.mail.yahoo.com', port: 465, secure: 'tls' },
    icloud: { label: 'iCloud', host: 'smtp.mail.me.com', port: 587, secure: 'starttls' },
    outlook: { label: 'Outlook', host: 'smtp-mail.outlook.com', port: 587, secure: 'starttls' },
    other: { label: 'Other', host: '', port: 465, secure: 'tls' }
  };

  function bytesOf(str) {
    var s = String(str == null ? '' : str), out = [], i, c;
    for (i = 0; i < s.length; i++) {
      c = s.charCodeAt(i);
      if (c < 128) out.push(c);
      else if (c < 2048) out.push(192 | (c >> 6), 128 | (c & 63));
      else if (c >= 0xD800 && c <= 0xDBFF && i + 1 < s.length) {
        var cp = 0x10000 + ((c & 0x3FF) << 10) + (s.charCodeAt(++i) & 0x3FF);
        out.push(240 | (cp >> 18), 128 | ((cp >> 12) & 63), 128 | ((cp >> 6) & 63), 128 | (cp & 63));
      } else out.push(224 | (c >> 12), 128 | ((c >> 6) & 63), 128 | (c & 63));
    }
    return out;
  }
  function rotr(n, x) { return (x >>> n) | (x << (32 - n)); }
  function sha256(data) {
    var K = [
      0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
      0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
      0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
      0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
      0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
      0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
      0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
      0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2
    ];
    var H = [0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19];
    var len = data.length, bitHi = Math.floor((len * 8) / 0x100000000), bitLo = (len * 8) >>> 0;
    var pad = len + 1 + 8, blocks = Math.ceil(pad / 64) * 64, buf = new Uint8Array(blocks);
    buf.set(data); buf[len] = 0x80;
    var view = new DataView(buf.buffer);
    view.setUint32(blocks - 8, bitHi); view.setUint32(blocks - 4, bitLo);
    var w = new Uint32Array(64), i, j, a, b, c, d, e, f, g, h, s0, s1, t1, t2, ch, maj;
    for (i = 0; i < blocks; i += 64) {
      for (j = 0; j < 16; j++) w[j] = view.getUint32(i + j * 4);
      for (j = 16; j < 64; j++) {
        s0 = rotr(7, w[j - 15]) ^ rotr(18, w[j - 15]) ^ (w[j - 15] >>> 3);
        s1 = rotr(17, w[j - 2]) ^ rotr(19, w[j - 2]) ^ (w[j - 2] >>> 10);
        w[j] = (w[j - 16] + s0 + w[j - 7] + s1) >>> 0;
      }
      a = H[0]; b = H[1]; c = H[2]; d = H[3]; e = H[4]; f = H[5]; g = H[6]; h = H[7];
      for (j = 0; j < 64; j++) {
        s1 = rotr(6, e) ^ rotr(11, e) ^ rotr(25, e);
        ch = (e & f) ^ ((~e) & g);
        t1 = (h + s1 + ch + K[j] + w[j]) >>> 0;
        s0 = rotr(2, a) ^ rotr(13, a) ^ rotr(22, a);
        maj = (a & b) ^ (a & c) ^ (b & c);
        t2 = (s0 + maj) >>> 0;
        h = g; g = f; f = e; e = (d + t1) >>> 0; d = c; c = b; b = a; a = (t1 + t2) >>> 0;
      }
      H[0] = (H[0] + a) >>> 0; H[1] = (H[1] + b) >>> 0; H[2] = (H[2] + c) >>> 0; H[3] = (H[3] + d) >>> 0;
      H[4] = (H[4] + e) >>> 0; H[5] = (H[5] + f) >>> 0; H[6] = (H[6] + g) >>> 0; H[7] = (H[7] + h) >>> 0;
    }
    var out = new Uint8Array(32), p = new DataView(out.buffer);
    for (i = 0; i < 8; i++) p.setUint32(i * 4, H[i]);
    return out;
  }
  function concat(a, b) { var o = new Uint8Array(a.length + b.length); o.set(a); o.set(b, a.length); return o; }
  function hmac(keyStr, msgStr) {
    var key = bytesOf(keyStr), msg = bytesOf(msgStr);
    if (key.length > 64) key = sha256(key);
    var i = new Uint8Array(64), o = new Uint8Array(64), n;
    for (n = 0; n < 64; n++) { var b = key[n] || 0; i[n] = b ^ 0x36; o[n] = b ^ 0x5c; }
    return sha256(concat(o, sha256(concat(i, msg))));
  }
  function b64url(bytes) {
    var s = '', i, alpha = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
    for (i = 0; i < bytes.length; i += 3) {
      var n = (bytes[i] << 16) | ((bytes[i + 1] || 0) << 8) | (bytes[i + 2] || 0);
      s += alpha[(n >> 18) & 63] + alpha[(n >> 12) & 63] + (i + 1 < bytes.length ? alpha[(n >> 6) & 63] : '=') + (i + 2 < bytes.length ? alpha[n & 63] : '=');
    }
    return s.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }
  function b64bytes(s) {
    s = String(s || '').replace(/-/g, '+').replace(/_/g, '/');
    while (s.length % 4) s += '=';
    var alpha = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/', out = [], i, n;
    for (i = 0; i < s.length; i += 4) {
      n = (alpha.indexOf(s[i]) << 18) | (alpha.indexOf(s[i + 1]) << 12) | ((s[i + 2] === '=' ? 0 : alpha.indexOf(s[i + 2])) << 6) | (s[i + 3] === '=' ? 0 : alpha.indexOf(s[i + 3]));
      out.push((n >> 16) & 255);
      if (s[i + 2] !== '=') out.push((n >> 8) & 255);
      if (s[i + 3] !== '=') out.push(n & 255);
    }
    return out;
  }
  function hex(bytes) { return Array.prototype.map.call(bytes, function (b) { return (b < 16 ? '0' : '') + b.toString(16); }).join(''); }
  function randomBytes(n) {
    var a = new Uint8Array(n), i;
    if (root.crypto && root.crypto.getRandomValues) root.crypto.getRandomValues(a);
    else for (i = 0; i < n; i++) a[i] = Math.floor(Math.random() * 256);
    return a;
  }
  function seal(plain, keyStr) {
    var nonce = randomBytes(16), nonceB64 = b64url(nonce), data = bytesOf(plain), out = [], off = 0, counter = 0, block, i;
    while (off < data.length) {
      block = hmac(keyStr, nonceB64 + ':' + counter);
      for (i = 0; i < block.length && off < data.length; i++, off++) out.push(data[off] ^ block[i]);
      counter++;
    }
    var cipherB64 = b64url(out);
    var mac = b64url(hmac(keyStr, nonceB64 + '.' + cipherB64));
    return nonceB64 + '.' + cipherB64 + '.' + mac;
  }
  function openSeal(token, keyStr) {
    var p = String(token || '').split('.');
    if (p.length !== 3) return '';
    var mac = b64url(hmac(keyStr, p[0] + '.' + p[1]));
    if (mac !== p[2]) return '';
    var data = b64bytes(p[1]), out = [], off = 0, counter = 0, block, i;
    while (off < data.length) {
      block = hmac(keyStr, p[0] + ':' + counter);
      for (i = 0; i < block.length && off < data.length; i++, off++) out.push(data[off] ^ block[i]);
      counter++;
    }
    var s = '', j, c, u;
    for (j = 0; j < out.length;) {
      c = out[j];
      if (c < 128) { s += String.fromCharCode(c); j++; }
      else if (c < 224) { s += String.fromCharCode(((c & 31) << 6) | (out[j + 1] & 63)); j += 2; }
      else if (c < 240) { s += String.fromCharCode(((c & 15) << 12) | ((out[j + 1] & 63) << 6) | (out[j + 2] & 63)); j += 3; }
      else { u = ((c & 7) << 18) | ((out[j + 1] & 63) << 12) | ((out[j + 2] & 63) << 6) | (out[j + 3] & 63); u -= 0x10000; s += String.fromCharCode(0xD800 + (u >> 10), 0xDC00 + (u & 1023)); j += 4; }
    }
    return s;
  }
  function signToken(payload, secret) {
    var body = b64url(bytesOf(JSON.stringify(payload)));
    return body + '.' + b64url(hmac(secret, body));
  }
  function readToken(token, secret, nowMs) {
    var p = String(token || '').split('.');
    if (p.length !== 2) return null;
    if (b64url(hmac(secret, p[0])) !== p[1]) return null;
    var json = openUtf(b64bytes(p[0]));
    var data; try { data = JSON.parse(json); } catch (e) { return null; }
    if (!data || data.exp < nowMs) return null;
    return data;
  }
  function openUtf(arr) {
    var s = '', j = 0, c, u;
    while (j < arr.length) {
      c = arr[j];
      if (c < 128) { s += String.fromCharCode(c); j++; }
      else if (c < 224) { s += String.fromCharCode(((c & 31) << 6) | (arr[j + 1] & 63)); j += 2; }
      else if (c < 240) { s += String.fromCharCode(((c & 15) << 12) | ((arr[j + 1] & 63) << 6) | (arr[j + 2] & 63)); j += 3; }
      else { u = ((c & 7) << 18) | ((arr[j + 1] & 63) << 12) | ((arr[j + 2] & 63) << 6) | (arr[j + 3] & 63); u -= 0x10000; s += String.fromCharCode(0xD800 + (u >> 10), 0xDC00 + (u & 1023)); j += 4; }
    }
    return s;
  }
  function digits(v) {
    var d = String(v == null ? '' : v).replace(/\D/g, '');
    if (d.charAt(0) === '1' && d.length === 11) d = d.slice(1);
    return d;
  }
  function e164(v) { var d = digits(v); return d.length === 10 ? '+1' + d : ''; }
  function normEmail(v) { return String(v || '').trim().toLowerCase(); }
  /* One mailbox only. Commas, semicolons, and anything that is not a single address are rejected. */
  function soloEmail(v) {
    var s = normEmail(v);
    if (!s || s.indexOf(',') >= 0 || s.indexOf(';') >= 0) return '';
    return /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(s) ? s : '';
  }
  /* Being in the CRM is email-marketing consent. Only an explicit No is a refusal.
     Unknown and blank stay stored as they are and are treated as yes here. Opt-out is a separate check. */
  function emailAllows(extra) {
    return String(extra && extra.emailConsent || '').trim().toLowerCase() !== 'no';
  }
  /* Being in the CRM is text consent for a mass text. Only an explicit No is a refusal.
     Unknown and blank stay stored as they are and are treated as yes here. STOP / opt-out is a separate check. */
  function smsAllows(extra) {
    return String(extra && extra.smsConsent || '').trim().toLowerCase() !== 'no';
  }
  function emailRecipientError(msg) {
    var s = String(msg || '');
    if (!s || /password|daily (mailbox )?limit|relay|not configured|opted out|cap reached/i.test(s)) return false;
    return /bounce|undeliver|user unknown|mailbox (unavailable|not found|full)|invalid (recipient|address|mailbox)|recipient (rejected|address rejected)|address rejected|no such user|5\d\d/i.test(s);
  }
  function smsLink(phone, body) {
    var n = e164(phone);
    if (!n) return '';
    return 'sms:' + n + '?&body=' + encodeURIComponent(body || '');
  }
  function mailLink(email, subject, body) {
    if (!normEmail(email)) return '';
    return 'mailto:' + normEmail(email) + '?subject=' + encodeURIComponent(subject || '') + '&body=' + encodeURIComponent(body || '');
  }
  function person(c, extra) {
    extra = extra || {};
    var first = String((c && c.firstName) || '').trim();
    var last = String((c && c.lastName) || '').trim();
    return { first_name: first, last_name: last, full_name: [first, last].filter(Boolean).join(' '), company: String(extra.company || (c && c.company) || '').trim() };
  }
  /* Contact Address → { property_address, city }.
     A separate city field wins and the Address field is the street.
     Otherwise the Address is split on commas or line breaks:
       "123 Main St, Rialto" → street 123 Main St, city Rialto
       "123 Main St, Rialto, CA 91730" → street 123 Main St, city Rialto
       "123 Main St, Rialto CA 91730" → street 123 Main St, city Rialto
       "123 Main St, Apt 4, Rialto, CA" → street 123 Main St, Apt 4, city Rialto
     A last piece that is a 2-letter state (optional ZIP) means the piece before it is the city.
     A last piece with no digits ("Rialto") is the city. A piece with a digit ("Apt 4") stays in the street.
     One line with no comma ("400 Sample St") is the whole property address and city stays empty. */
  function placeOf(c) {
    var explicit = String((c && c.city) || '').trim();
    var raw = String((c && c.address) || '').replace(/\r\n/g, '\n').replace(/[ \t]+\n/g, '\n').trim();
    if (explicit) return { property_address: raw, city: explicit };
    if (!raw) return { property_address: '', city: '' };
    var parts = raw.split(/\s*(?:,|\n)\s*/).map(function (s) { return s.trim(); }).filter(Boolean);
    if (parts.length < 2) return { property_address: raw, city: '' };
    var last = parts[parts.length - 1], city = '', street = parts;
    var stateOnly = last.match(/^([A-Za-z]{2})(?:\s+\d{5}(?:-\d{4})?)?$/);
    if (stateOnly && STATES[stateOnly[1].toUpperCase()]) {
      city = parts[parts.length - 2];
      street = parts.slice(0, -2);
    } else {
      var both = last.match(/^(.+?)\s+([A-Za-z]{2})(?:\s+\d{5}(?:-\d{4})?)?$/);
      if (both && STATES[both[2].toUpperCase()] && both[1] && !/\d/.test(both[1])) {
        city = both[1].trim();
        street = parts.slice(0, -1);
      } else if (!/\d/.test(last)) {
        city = last;
        street = parts.slice(0, -1);
      }
    }
    city = String(city || '').replace(/\s+\d{5}(?:-\d{4})?$/, '').trim();
    var line = street.join(', ').trim();
    if (!city) return { property_address: raw, city: '' };
    return { property_address: line, city: city };
  }
  function placeNeeds(text) {
    var need = { property_address: 0, city: 0 };
    String(text || '').replace(/\{\{\s*([a-z0-9_]+)\s*\}\}/gi, function (_, rawKey) {
      var k = ALIAS[rawKey.toLowerCase()] || rawKey.toLowerCase();
      if (k === 'property_address' || k === 'city') need[k] = 1;
      return '';
    });
    return need;
  }
  /* Drop people whose own address or city cannot fill a token the message uses. */
  function applyPlaceList(pack, text) {
    var need = placeNeeds(text);
    if (!need.property_address && !need.city) return pack;
    var eligible = [], excluded = (pack.excluded || []).slice();
    (pack.eligible || []).forEach(function (p) {
      var place = placeOf(p.client);
      if (need.property_address && !place.property_address) { excluded.push({ id: p.id, name: p.name, reason: 'No address' }); return; }
      if (need.city && !place.city) { excluded.push({ id: p.id, name: p.name, reason: 'No city' }); return; }
      eligible.push(p);
    });
    return { eligible: eligible, excluded: excluded };
  }
  function fill(text, fields, fallbacks) {
    var missing = [], seen = {};
    var out = String(text == null ? '' : text).replace(/\{\{\s*([a-z0-9_]+)\s*\}\}/gi, function (_, raw) {
      var k = ALIAS[raw.toLowerCase()] || raw.toLowerCase();
      if (!KEYS[k]) return '';
      var rawV = (fields && fields[k] != null && fields[k] !== '') ? fields[k] : (fallbacks && fallbacks[k]);
      var v = rawV == null ? '' : String(rawV).trim();
      if (v === 'null' || v === 'undefined') v = '';
      if (!v) { if (!OPTIONAL[k] && !seen[k]) { missing.push(k); seen[k] = 1; } return ''; }
      return v;
    });
    out = out.replace(/[ \t]+$/, '');
    return { text: out, missing: missing, ok: !missing.length && out.indexOf('{{') < 0 };
  }
  /* Campaign-level blanks (address, dates) a template uses, in order. */
  function detailKeys(text) {
    var out = [];
    String(text || '').replace(/\{\{\s*([a-z0-9_]+)\s*\}\}/gi, function (_, k) { k = k.toLowerCase(); if (DETAILS[k] && out.indexOf(k) < 0) out.push(k); return ''; });
    return out;
  }
  function gsm(text) {
    var s = String(text || ''), i, units = 0, uni = false, ch;
    for (i = 0; i < s.length; i++) {
      ch = s.charAt(i);
      if (GSM.indexOf(ch) >= 0) units++;
      else if (EXT.indexOf(ch) >= 0) units += 2;
      else { uni = true; break; }
    }
    if (uni) units = s.length;
    var seg = uni ? (units <= 70 ? (units ? 1 : 0) : Math.ceil(units / 67)) : (units <= 160 ? (units ? 1 : 0) : Math.ceil(units / 153));
    return { encoding: uni ? 'Unicode' : 'GSM-7', chars: units, segments: seg };
  }
  function footer(unsub, agentName) {
    return '\n' + OFFICE.name + '\nUnsubscribe: ' + (unsub || '');
  }
  /* SMS sign-off: typed "ENESMA Realty" only (no image). Added once when the body does not already end with it. */
  function smsBrand(text) {
    var t = String(text == null ? '' : text).replace(/\s+$/, ''), brand = OFFICE.name;
    if (!t) return t;
    var re = new RegExp('(?:^|[\\s,])' + brand.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '$');
    return re.test(t) ? t : t + '\n' + brand;
  }
  function hasTag(c, tag) {
    var want = String(tag || '').toLowerCase();
    return (c.tags || []).some(function (t) { return String(t).toLowerCase() === want; });
  }
  function groupTokens(v) {
    if (Array.isArray(v)) return v.map(function (x) { return String(x).trim(); }).filter(Boolean);
    return String(v || '').split(/[,;|]/).map(function (s) { return s.trim(); }).filter(Boolean);
  }
  function inGroup(c, id) {
    var want = String(id).trim().toLowerCase();
    if (!want) return false;
    return groupTokens(c && c.groups).some(function (g) { return g.toLowerCase() === want; });
  }
  function eligible(clients, spec) {
    spec = spec || {};
    var channel = spec.channel === 'email' ? 'email' : 'sms';
    var bulk = spec.bulk !== false;
    var suppressed = {};
    (spec.suppression || []).forEach(function (s) { if (s.channel === channel) suppressed[s.address] = s.reason || 'opt-out'; });
    var list = (clients || []).filter(function (c) { return c && !c.deleted; });
    if (spec.includeIds && spec.includeIds.length) {
      var want = {};
      spec.includeIds.forEach(function (id) { want[id] = 1; });
      list = list.filter(function (c) { return want[c.id]; });
    }
    if (spec.groupIds && spec.groupIds.length) list = list.filter(function (c) { return spec.groupIds.some(function (g) { return inGroup(c, g); }); });
    if (spec.types && spec.types.length) list = list.filter(function (c) { return spec.types.indexOf(c.type) >= 0; });
    if (spec.statuses && spec.statuses.length) list = list.filter(function (c) { return spec.statuses.indexOf(c.status) >= 0; });
    if (spec.tags && spec.tags.length) list = list.filter(function (c) { return spec.tags.some(function (t) { return hasTag(c, t); }); });
    var drop = {};
    (spec.excludeIds || []).forEach(function (id) { drop[id] = 1; });
    var seen = {}, eligible = [], excluded = [];
    list.forEach(function (c) {
      if (seen[c.id]) return;
      seen[c.id] = 1;
      var extra = (spec.extras && spec.extras[c.id]) || {};
      var name = [c.firstName, c.lastName].filter(Boolean).join(' ') || 'Client';
      if (drop[c.id]) { excluded.push({ id: c.id, name: name, reason: 'Excluded' }); return; }
      var address = channel === 'email' ? soloEmail(c.email) : e164(c.phone);
      if (!address) {
        var rawEmail = normEmail(c.email);
        excluded.push({ id: c.id, name: name, reason: channel === 'email' ? (rawEmail ? 'Bad email' : 'No email') : 'No mobile' });
        return;
      }
      if (suppressed[address] || (channel === 'email' ? extra.emailOptOut : extra.smsOptOut)) { excluded.push({ id: c.id, name: name, reason: 'Opted out' }); return; }
      if (bulk && channel === 'email' && !emailAllows(extra)) { excluded.push({ id: c.id, name: name, reason: 'No consent' }); return; }
      if (bulk && channel !== 'email' && !smsAllows(extra)) { excluded.push({ id: c.id, name: name, reason: 'No consent' }); return; }
      eligible.push({ id: c.id, name: name, address: address, client: c, extra: extra });
    });
    return { eligible: eligible, excluded: excluded };
  }

  root.TCMsgLogic = {
    OFFICE: OFFICE, PROVIDERS: PROVIDERS, sha256: sha256, hex: hex, hmac: hmac, b64url: b64url,
    seal: seal, openSeal: openSeal, signToken: signToken, readToken: readToken,
    digits: digits, e164: e164, normEmail: normEmail, soloEmail: soloEmail, emailAllows: emailAllows, smsAllows: smsAllows, emailRecipientError: emailRecipientError,
    smsLink: smsLink, mailLink: mailLink, person: person, placeOf: placeOf, placeNeeds: placeNeeds, applyPlaceList: applyPlaceList,
    fill: fill, DETAILS: DETAILS, detailKeys: detailKeys, gsm: gsm, footer: footer, smsBrand: smsBrand, eligible: eligible
  };
})(typeof window !== 'undefined' ? window : globalThis);

// GAS runtime mock v2: several .gs files in one vm, shared Drive across projects, DocumentApp tables, Drive shares.
const vm = require('vm'), fs = require('fs'), crypto = require('crypto');
const signed = buf => Array.from(buf, b => b > 127 ? b - 256 : b);
const unsigned = arr => Buffer.from(Array.from(arr, b => b & 255));
const toBuf = (v) => typeof v === 'string' ? Buffer.from(v, 'utf8') : unsigned(v);
function makeDrive() {
  const D = { files: {}, folders: {}, docs: {}, shares: {}, seq: 1, docPdf: {} };
  D.newId = p => p + (D.seq++).toString(36).padStart(5, '0') + crypto.randomBytes(5).toString('hex');
  return D;
}
function makeEnv(opts) {
  const D = opts.drive, owner = opts.owner || 'enrique@enesmabroker.com';
  const state = { sheets: opts.sheets || {}, props: {}, mails: [], cache: {}, triggers: [], fetches: [] };
  class Blob { constructor(bytes, mime, name) { this.bytes = typeof bytes === 'string' ? signed(Buffer.from(bytes, 'utf8')) : Array.from(bytes); this.mime = mime; this.name = name; }
    getBytes() { return this.bytes.slice(); } getDataAsString() { return unsigned(this.bytes).toString('utf8'); } getName() { return this.name; } setName(n) { this.name = n; return this; } getContentType() { return this.mime; } }
  const shareApi = id => ({
    removeViewer: e => { D.shares[id] = (D.shares[id] || []).filter(x => x.email !== e); }, removeEditor: e => { D.shares[id] = (D.shares[id] || []).filter(x => x.email !== e); },
    addViewer: e => { (D.shares[id] = D.shares[id] || []).push({ email: e, role: 'reader' }); }, getViewers: () => (D.shares[id] || []).map(x => ({ getEmail: () => x.email })), getEditors: () => [],
    setSharing: () => {}, getSharingAccess: () => 'PRIVATE'
  });
  function fileObj(id) {
    const f = D.files[id]; if (!f) throw new Error('No file ' + id);
    return Object.assign({ isTrashed: () => !!f.trashed, getId: () => id, getBlob: () => new Blob(f.bytes, f.mime, f.name), setTrashed: v => { f.trashed = v; }, moveTo: d => { f.parent = d.getId(); }, getName: () => f.name, setName: n => { f.name = n; }, getUrl: () => 'https://drive/' + id, getMimeType: () => f.mime,
      getParents: () => { let done = false; return { hasNext: () => !done && !!f.parent, next: () => { done = true; return folderObj(f.parent); } }; },
      makeCopy: (name, folder) => { const nid = D.newId('doc'); D.files[nid] = Object.assign({}, f, { name, parent: folder.getId(), trashed: false }); if (D.docs[id]) D.docs[nid] = JSON.parse(JSON.stringify(D.docs[id])); return fileObj(nid); },
      getAs: mime => { if (D.docs[id]) return new Blob(signed(D.docPdf[id] || D.docPdfDefault), 'application/pdf', f.name + '.pdf'); return new Blob(f.bytes, mime, f.name); } }, shareApi(id));
  }
  function iter(list, fn) { let i = 0; return { hasNext: () => i < list.length, next: () => fn(list[i++]) }; }
  function folderObj(id) {
    const fo = D.folders[id]; if (!fo) throw new Error('No folder ' + id);
    return Object.assign({ getName: () => fo.name, setName: n => { fo.name = n; }, isTrashed: () => !!fo.trashed, setTrashed: v => { fo.trashed = v; }, moveTo: dest => { fo.parent = dest.getId(); }, getId: () => id, getUrl: () => 'https://drive/folder/' + id,
      getParents: () => iter(fo.parent ? [fo.parent] : [], folderObj),
      createFile: blob => { const fid = D.newId('file'); D.files[fid] = { bytes: blob.bytes, mime: blob.mime, name: blob.name, parent: id }; return fileObj(fid); },
      createFolder: name => { const nid = D.newId('fold'); D.folders[nid] = { name, parent: id }; return folderObj(nid); },
      getFoldersByName: name => iter(Object.keys(D.folders).filter(k => D.folders[k].parent === id && D.folders[k].name === name && !D.folders[k].trashed), folderObj),
      getFilesByName: name => iter(Object.keys(D.files).filter(k => D.files[k].parent === id && D.files[k].name === name), fileObj),
      getFiles: () => iter(Object.keys(D.files).filter(k => D.files[k].parent === id), fileObj), getFolders: () => iter(Object.keys(D.folders).filter(k => D.folders[k].parent === id), folderObj) }, shareApi(id));
  }
  function search(q, pool, fn) { const m = /'([^']+)' in readers/.exec(q); if (m) return iter(Object.keys(pool).filter(k => (D.shares[k] || []).some(x => x.email === m[1])), fn);
    const t = (/title contains '([^']*)'/.exec(q) || [])[1] || ''; return iter(Object.keys(pool).filter(k => pool[k].name.indexOf(t) >= 0), fn); }
  function sheetObj(ss, name) { const sh = ss.tabs[name];
    const range = (r, c, nr, nc) => { const R = {
      getValues: () => { const out = []; for (let i = 0; i < (nr || 1); i++) { const row = sh.rows[r - 1 + i] || []; const o = []; for (let j = 0; j < (nc || 1); j++) o.push(row[c - 1 + j] === undefined ? '' : row[c - 1 + j]); out.push(o); } return out; },
      setValues: v => { v.forEach((row, i) => { sh.rows[r - 1 + i] = sh.rows[r - 1 + i] || []; row.forEach((x, j) => { sh.rows[r - 1 + i][c - 1 + j] = String(x); }); }); return R; },
      setValue: v => { sh.rows[r - 1] = sh.rows[r - 1] || []; sh.rows[r - 1][c - 1] = String(v); return R; },
      setNumberFormat: () => R, setFontWeight: () => R, setNote: () => R, clearContent: () => R, protect: () => ({ setDescription: () => ({}), removeEditors: () => {}, setWarningOnly: () => {} }) }; return R; };
    return { getName: () => name, getLastRow: () => sh.rows.length, getLastColumn: () => Math.max(0, ...sh.rows.map(r => r.length)), getMaxRows: () => Math.max(1000, sh.rows.length), getMaxColumns: () => sh.cols, insertColumnsAfter: (a, n) => { sh.cols += n; },
      appendRow: row => { sh.rows.push(row.map(String)); }, setFrozenRows: () => {}, getRange: range, deleteRow: n => { sh.rows.splice(n - 1, 1); },
      getDataRange: () => range(1, 1, Math.max(1, sh.rows.length), Math.max(1, ...sh.rows.map(x => x.length))), protect: () => { const P = { setDescription: () => P, removeEditors: () => P, setWarningOnly: () => P, addEditor: () => P, getEditors: () => [], canDomainEdit: () => false, setDomainEdit: () => P, remove: () => {} }; return P; }, hideSheet: () => {}, getProtections: () => [] }; }
  function ssObj(id) { const ss = state.sheets[id];
    return { getId: () => id, getUrl: () => 'https://sheets/' + id, getSheetByName: n => ss.tabs[n] ? sheetObj(ss, n) : null,
      insertSheet: n => { ss.tabs[n] = { rows: [], cols: 26 }; return sheetObj(ss, n); }, getSheets: () => Object.keys(ss.tabs).map(n => sheetObj(ss, n)), deleteSheet: s => { delete ss.tabs[s.getName()]; } }; }
  const tz = (d, pattern, zone) => {
    const parts = {}; new Intl.DateTimeFormat('en-US', { timeZone: zone, year: 'numeric', month: 'short', weekday: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', second: '2-digit', hour12: true, timeZoneName: 'short' }).formatToParts(d).forEach(p => parts[p.type] = p.value);
    const num = {}; new Intl.DateTimeFormat('en-US', { timeZone: zone, month: '2-digit', day: '2-digit', year: 'numeric', hour: '2-digit', hour12: false, minute: '2-digit', second: '2-digit' }).formatToParts(d).forEach(p => num[p.type] = p.value);
    return pattern.replace(/EEE|MMMM|MMM|MM|dd|d|yyyy|HH|h|mm|ss|a|z|XXX/g, t => ({ EEE: parts.weekday, MMMM: parts.month, MMM: parts.month, MM: num.month, dd: num.day, d: parts.day, yyyy: parts.year, HH: num.hour, h: parts.hour, mm: parts.minute, ss: parts.second, a: parts.dayPeriod, z: parts.timeZoneName, XXX: '-08:00' })[t]);
  };
  function tableObj(t) { return { getNumRows: () => t.length, getRow: r => ({ getNumCells: () => t[r].length, getCell: c => cellObj(t, r, c) }), getCell: (r, c) => cellObj(t, r, c) }; }
  function cellObj(t, r, c) { return { getText: () => t[r][c], setText: v => { t[r][c] = String(v); } }; }
  const hmac = (alg, v, k) => signed(crypto.createHmac(alg, toBuf(k)).update(toBuf(v)).digest());
  const ctx = {
    console, Logger: { log: () => {} },
    Utilities: { getUuid: () => crypto.randomUUID(), Charset: { UTF_8: 'utf8' }, DigestAlgorithm: { SHA_256: 'sha256', MD5: 'md5', SHA_1: 'sha1' }, MacAlgorithm: { HMAC_SHA_256: 'sha256' },
      base64Encode: b => toBuf(b).toString('base64'), base64EncodeWebSafe: b => toBuf(b).toString('base64').replace(/\+/g, '-').replace(/\//g, '_'),
      base64Decode: s => signed(Buffer.from(String(s), 'base64')), base64DecodeWebSafe: s => signed(Buffer.from(String(s).replace(/-/g, '+').replace(/_/g, '/'), 'base64')),
      computeDigest: (alg, v) => signed(crypto.createHash(alg || 'sha256').update(toBuf(v)).digest()),
      computeHmacSha256Signature: (v, k) => hmac('sha256', v, k), computeHmacSignature: (alg, v, k) => hmac(alg || 'sha256', v, k),
      newBlob: (b, m, n) => new Blob(b, m, n), formatDate: (d, zone, p) => tz(d, p, zone), sleep: () => {}, parseCsv: () => [] },
    SpreadsheetApp: { openById: id => { if (!state.sheets[id]) throw new Error('no ss ' + id); return ssObj(id); }, getActive: () => null, flush: () => {}, ProtectionType: { SHEET: 1, RANGE: 2 },
      create: n => { const id = D.newId('ss'); state.sheets[id] = { name: n, tabs: { Sheet1: { rows: [], cols: 26 } } }; D.files[id] = { name: n, bytes: [], mime: 'sheet', parent: null }; return ssObj(id); } },
    DocumentApp: { openById: id => { const doc = D.docs[id]; if (!doc) throw new Error('no doc'); return { getBody: () => ({ getTables: () => doc.tables.map(tableObj) }), saveAndClose: () => {} }; } },
    DriveApp: { getFolderById: id => folderObj(id), getFileById: id => fileObj(id), createFolder: n => { const id = D.newId('fold'); D.folders[id] = { name: n, parent: null }; return folderObj(id); },
      getFoldersByName: n => iter(Object.keys(D.folders).filter(k => D.folders[k].name === n), folderObj), getRootFolder: () => folderObj('ROOT'),
      searchFolders: q => search(q, D.folders, folderObj), searchFiles: q => search(q, D.files, fileObj), Access: { PRIVATE: 'PRIVATE', ANYONE_WITH_LINK: 'A' }, Permission: { VIEW: 'VIEW', EDIT: 'EDIT', NONE: 'NONE' } },
    MailApp: { sendEmail: function (o) { if (typeof o === "string") o = { to: arguments[0], subject: arguments[1], body: arguments[2] }; state.mails.push(Object.assign({ from: owner, project: opts.name }, o)); opts.onMail && opts.onMail(Object.assign({ project: opts.name }, o)); }, getRemainingDailyQuota: () => 100 },
    Session: { getEffectiveUser: () => ({ getEmail: () => owner }), getActiveUser: () => ({ getEmail: () => owner }), getScriptTimeZone: () => 'America/Los_Angeles' },
    CacheService: { getScriptCache: () => ({ get: k => (k in state.cache ? state.cache[k] : null), put: (k, v) => { state.cache[k] = String(v); }, remove: k => { delete state.cache[k]; },
      getAll: ks => { const o = {}; ks.forEach(k => { if (k in state.cache) o[k] = state.cache[k]; }); return o; }, putAll: m => { Object.assign(state.cache, m); }, removeAll: ks => ks.forEach(k => delete state.cache[k]) }) },
    PropertiesService: { getScriptProperties: () => ({ getProperty: k => (k in state.props ? state.props[k] : null), setProperty: (k, v) => { state.props[k] = String(v); }, deleteProperty: k => { delete state.props[k]; }, getProperties: () => Object.assign({}, state.props), getKeys: () => Object.keys(state.props) }) },
    LockService: { getScriptLock: () => ({ waitLock: () => {}, tryLock: () => true, releaseLock: () => {} }) },
    ContentService: { createTextOutput: s => ({ s, setMimeType() { return this; } }), MimeType: { JSON: 'json', TEXT: 'text' } },
    ScriptApp: { getOAuthToken: () => 'tok', getProjectTriggers: () => state.triggers.map(t => ({ getHandlerFunction: () => t.fn, _t: t })), deleteTrigger: t => { state.triggers = state.triggers.filter(x => x !== t._t); },
      newTrigger: fn => { const t = { fn }; const b = { timeBased: () => b, after: ms => { t.after = ms; return b; }, everyDays: () => b, atHour: () => b, inTimezone: () => b, everyMinutes: () => b, everyHours: () => b, create: () => { state.triggers.push(t); if (t.after && opts.onOneOff) opts.onOneOff(fn); return t; } }; return b; } },
    UrlFetchApp: { fetch: (url, o) => {
      o = o || {};
      const rec = { url: url, method: String(o.method || 'get').toLowerCase(), payload: o.payload, contentType: o.contentType, headers: o.headers || {}, muteHttpExceptions: !!o.muteHttpExceptions };
      state.fetches.push(rec);
      if (url.indexOf('pdf-lib') >= 0) { const src = fs.readFileSync('/tmp/pdf-lib.min.js', 'utf8'); return { getContentText: () => src, getResponseCode: () => 200 }; }
      const perm = /https:\/\/www\.googleapis\.com\/drive\/v3\/files\/([^/?]+)\/permissions/.exec(url);
      if (perm && rec.method === 'post') {
        const fileId = decodeURIComponent(perm[1]);
        if (!D.files[fileId] && !D.folders[fileId] && !D.docs[fileId]) return { getResponseCode: () => 404, getContentText: () => '{"error":{"message":"file not found"}}' };
        if (/sendNotificationEmail=true/.test(url) || !/sendNotificationEmail=false/.test(url)) {
          return { getResponseCode: () => 400, getContentText: () => '{"error":{"message":"sendNotificationEmail must be false"}}' };
        }
        const body = JSON.parse(String(o.payload || '{}'));
        if (body.type && body.type !== 'user') return { getResponseCode: () => 400, getContentText: () => '{"error":{"message":"only user permissions are allowed"}}' };
        const email = String(body.emailAddress || body.value || '').toLowerCase();
        const role = body.role === 'reader' || body.role === 'writer' ? (body.role === 'writer' ? 'writer' : 'reader') : '';
        if (!email || !role) return { getResponseCode: () => 400, getContentText: () => '{"error":{"message":"bad permission"}}' };
        const existing = (D.shares[fileId] || []).some(x => x.email === email);
        if (existing) return { getResponseCode: () => 409, getContentText: () => '{"error":{"message":"already exists"}}' };
        (D.shares[fileId] = D.shares[fileId] || []).push({ email: email, role: role });
        return { getResponseCode: () => 200, getContentText: () => JSON.stringify({ id: 'perm-' + email, type: 'user', role: role, emailAddress: email }) };
      }
      if (opts.fetch) return opts.fetch(url, o);
      return { getContentText: () => '{}', getResponseCode: () => 404 }; } }
  };
  ctx.globalThis = ctx;
  vm.createContext(ctx);
  for (const f of opts.files) vm.runInContext(fs.readFileSync(f, 'utf8'), ctx, { filename: f.split('/').pop() });
  return { ctx, state, post: body => JSON.parse(ctx.doPost({ postData: { contents: JSON.stringify(body) } }).s), unsigned, signed };
}
module.exports = { makeEnv, makeDrive, unsigned, signed };

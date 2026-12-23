/**
 * ENESMA Realty · Transaction Center large file uploads.
 *
 * ADD as a NEW script file named "Uploads" in the existing Transaction Center Apps Script project,
 * AFTER CalendarSync (or the last add-on) and BEFORE Perf. Perf must stay last.
 * Nothing in Code.gs is edited. This file adds actions on ACTIONS / READ_ACTIONS and wraps
 * ping, getFile, and upload.
 *
 * Why: checklist / storage / packet uploads currently send the whole PDF as base64 in one
 * Apps Script POST. The browser and the live upload action both stop at 20 MB, and a 25–100 MB
 * disclosure package cannot fit in that request even if the cap were raised (base64 adds ~33%,
 * and Apps Script POST / response limits sit near 50 MB).
 *
 * What this does:
 *  1. uploadBegin starts a Google Drive resumable session owned by the script. The session URI
 *     never goes to the browser.
 *  2. The browser sends 2.5 MB chunks. Each chunk is PUT to Drive. The script never holds the
 *     whole file in memory.
 *  3. uploadFinish files the document through the existing upload action (same access checks,
 *     folders, checklist status, and audit), then swaps in the large Drive file.
 *  4. getFileChunk returns large documents in pieces so they can be opened after upload.
 *
 * Deploy a new version of the existing web app. Ping then includes "large_upload".
 */
var UP = {
  FEATURE: 'large_upload',
  MAX: 150 * 1024 * 1024,
  CHUNK: 2560 * 1024,
  INLINE_MAX: 20 * 1024 * 1024,
  SESS_TTL: 21600,
  TINY_PDF: 'JVBERi0xLjEKMSAwIG9iago8PC9UeXBlL0NhdGFsb2cvUGFnZXMgMiAwIFI+PgplbmRvYmoKMiAwIG9iago8PC9UeXBlL1BhZ2VzL0tpZHNbMyAwIFJdL0NvdW50IDE+PgplbmRvYmoKMyAwIG9iago8PC9UeXBlL1BhZ2UvUGFyZW50IDIgMCBSL01lZGlhQm94WzAgMCA2MTIgNzkyXT4+CmVuZG9iagp0cmFpbGVyCjw8L1Jvb3QgMSAwIFI+PgpzdGFydHhyZWYKMTEwCiUlRU9GCg=='
};

(function () {
  if (typeof ACTIONS === 'undefined' || typeof ACTIONS.upload !== 'function' || typeof ACTIONS.getFile !== 'function') return;

  var basePing = ACTIONS.ping;
  if (typeof basePing === 'function') {
    ACTIONS.ping = function (ctx) {
      var r = basePing(ctx);
      r.features = (r.features || []).concat([UP.FEATURE]);
      return r;
    };
  }

  var origUpload = ACTIONS.upload;
  var origGetFile = ACTIONS.getFile;

  ACTIONS.upload = function (ctx) {
    var b64 = String((ctx.body && ctx.body.base64) || '');
    var size = Math.floor(b64.replace(/\s/g, '').length * 3 / 4);
    if (size > UP.INLINE_MAX) fail_('File is larger than 20 MB. Use the large-file upload.', 'FILE_TOO_LARGE');
    return origUpload(ctx);
  };

  ACTIONS.getFile = function (ctx) {
    var d = typeof get_ === 'function' ? get_('Documents', ctx.body && ctx.body.docId) : null;
    var size = d ? upDocSize_(d) : 0;
    if (size > UP.INLINE_MAX) fail_('This file is too large to open in one piece.', 'FILE_CHUNKED');
    return origGetFile(ctx);
  };

  ACTIONS.uploadBegin = function (ctx) { return upBegin_(ctx); };
  ACTIONS.uploadChunk = function (ctx) { return upChunk_(ctx); };
  ACTIONS.uploadFinish = function (ctx) { return upFinish_(ctx, origUpload); };
  ACTIONS.uploadAbort = function (ctx) { return upAbort_(ctx); };
  ACTIONS.getFileChunk = function (ctx) { return upGetFileChunk_(ctx); };

  if (typeof READ_ACTIONS !== 'undefined') READ_ACTIONS.getFileChunk = true;
})();

function upCache_() { return CacheService.getScriptCache(); }
function upKey_(id) { return 'tcup:' + id; }
function upNow_() { return typeof nowIso_ === 'function' ? nowIso_() : new Date().toISOString(); }
function upId_() { return typeof newId_ === 'function' ? newId_('UP') : ('UP' + Utilities.getUuid().replace(/-/g, '').slice(0, 16)); }

function upSaveSess_(s) {
  upCache_().put(upKey_(s.id), JSON.stringify(s), UP.SESS_TTL);
  return s;
}
function upLoadSess_(ctx) {
  var id = String((ctx.body && ctx.body.uploadId) || '');
  if (!/^UP[A-Za-z0-9_-]{8,40}$/.test(id)) fail_('Upload session not found. Try the upload again.', 'NOT_FOUND');
  var raw = upCache_().get(upKey_(id));
  if (!raw) fail_('This upload expired. Try again.', 'UPLOAD_EXPIRED');
  var s;
  try { s = JSON.parse(raw); } catch (e) { fail_('This upload expired. Try again.', 'UPLOAD_EXPIRED'); }
  if (!s || s.userId !== ctx.user.id) fail_('Upload session not found. Try the upload again.', 'NOT_FOUND');
  return s;
}
function upDropSess_(id) { try { upCache_().remove(upKey_(id)); } catch (e) { } }

function upIsAdmin_(ctx) {
  var u = ctx.user || {};
  if (ctx.role === 'admin' || u.role === 'admin' || u.owner === '1' || u.owner === true) return true;
  return typeof hasRole_ === 'function' && hasRole_(u, 'admin');
}

function upSeeTxn_(ctx, txnId) {
  if (typeof ACTIONS.getTransaction === 'function') {
    ACTIONS.getTransaction({ user: ctx.user, role: ctx.role, body: { id: txnId }, cache: ctx.cache || {}, session: ctx.session || null });
    return get_('Transactions', txnId);
  }
  var t = get_('Transactions', txnId);
  if (!t) fail_('Transaction not found.', 'NOT_FOUND');
  if (upIsAdmin_(ctx) || t.agentId === ctx.user.id || t.tcId === ctx.user.id) return t;
  fail_('Transaction not found.', 'NOT_FOUND');
}

function upDocSize_(d) {
  var n = Number(d && d.size);
  if (n > 0) return n;
  var fid = upDriveId_(d);
  if (!fid) return 0;
  try { return DriveApp.getFileById(fid).getSize(); } catch (e) { return 0; }
}

function upDriveId_(row) {
  if (!row) return '';
  var prefer = ['fileId', 'driveFileId', 'driveId', 'blobId', 'file'];
  var i, k, v;
  for (i = 0; i < prefer.length; i++) {
    k = prefer[i]; v = String(row[k] || '');
    if (/^[A-Za-z0-9_-]{20,}$/.test(v)) return v;
  }
  var cols = (typeof TABLES !== 'undefined' && TABLES.Documents) ? TABLES.Documents : Object.keys(row);
  for (i = 0; i < cols.length; i++) {
    k = cols[i]; v = String(row[k] || '');
    if (/file|drive|blob/i.test(k) && /^[A-Za-z0-9_-]{20,}$/.test(v)) return v;
  }
  return '';
}
function upDriveKey_(row) {
  var prefer = ['fileId', 'driveFileId', 'driveId', 'blobId', 'file'];
  var i, k, v, id = upDriveId_(row);
  if (!id) return '';
  for (i = 0; i < prefer.length; i++) if (String(row[prefer[i]] || '') === id) return prefer[i];
  var cols = (typeof TABLES !== 'undefined' && TABLES.Documents) ? TABLES.Documents : Object.keys(row);
  for (i = 0; i < cols.length; i++) {
    k = cols[i]; v = String(row[k] || '');
    if (v === id) return k;
  }
  return '';
}

function upToken_() { return ScriptApp.getOAuthToken(); }
function upHeader_(res, name) {
  var h = res.getHeaders() || {}, want = String(name).toLowerCase(), k;
  for (k in h) if (Object.prototype.hasOwnProperty.call(h, k) && String(k).toLowerCase() === want) return h[k];
  return '';
}

function upDriveBegin_(name, mime) {
  var res = UrlFetchApp.fetch('https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&supportsAllDrives=true', {
    method: 'post',
    contentType: 'application/json; charset=UTF-8',
    headers: { Authorization: 'Bearer ' + upToken_(), 'X-Upload-Content-Type': mime || 'application/pdf' },
    payload: JSON.stringify({ name: name || 'upload.pdf', mimeType: mime || 'application/pdf' }),
    muteHttpExceptions: true
  });
  var code = res.getResponseCode();
  var loc = upHeader_(res, 'Location');
  if ((code !== 200 && code !== 201) || !loc) fail_('Could not start the Drive upload. Try again.', 'UPSTREAM');
  return loc;
}

function upDrivePut_(uri, bytes, start, total) {
  var end = start + bytes.length - 1;
  var res = UrlFetchApp.fetch(uri, {
    method: 'put',
    contentType: 'application/pdf',
    headers: { 'Content-Range': 'bytes ' + start + '-' + end + '/' + total },
    payload: bytes,
    muteHttpExceptions: true
  });
  var code = res.getResponseCode();
  if (code === 308) return { done: false };
  if (code === 200 || code === 201) {
    var json = {};
    try { json = JSON.parse(res.getContentText() || '{}'); } catch (e) { json = {}; }
    if (!json.id) fail_('Drive did not return the uploaded file. Try again.', 'UPSTREAM');
    return { done: true, fileId: json.id };
  }
  fail_('Drive rejected part of the upload (' + code + '). Try again.', 'UPSTREAM');
}

function upDriveRange_(fileId, start, end) {
  var res = UrlFetchApp.fetch('https://www.googleapis.com/drive/v3/files/' + encodeURIComponent(fileId) + '?alt=media&supportsAllDrives=true', {
    method: 'get',
    headers: { Authorization: 'Bearer ' + upToken_(), Range: 'bytes=' + start + '-' + end },
    muteHttpExceptions: true
  });
  var code = res.getResponseCode();
  if (code !== 200 && code !== 206) fail_('Could not read that document. Try again.', 'UPSTREAM');
  return res.getBlob().getBytes();
}

function upTrash_(fileId) {
  if (!fileId) return;
  try { DriveApp.getFileById(fileId).setTrashed(true); } catch (e) { }
}

function upPdfHead_(bytes) {
  var i, n = Math.min(bytes.length - 4, 1024);
  for (i = 0; i < n; i++) if (bytes[i] === 0x25 && bytes[i + 1] === 0x50 && bytes[i + 2] === 0x44 && bytes[i + 3] === 0x46) return true;
  return false;
}

function upBytes_(b64) {
  var s = String(b64 || '').replace(/\s/g, '');
  if (!s) fail_('Empty upload chunk.');
  return Utilities.base64Decode(s);
}

function upBegin_(ctx) {
  var b = ctx.body || {};
  var size = Number(b.size);
  if (!(size > 0)) fail_('Empty file.');
  if (size > UP.MAX) fail_('File is larger than 150 MB.');
  var name = String(b.name || 'file.pdf').slice(0, 150);
  if (!/\.pdf$/i.test(name)) name += '.pdf';
  upSeeTxn_(ctx, b.txnId);
  var t = get_('Transactions', b.txnId);
  if (t && (t.status === 'Closed' || t.status === 'Cancelled') && !upIsAdmin_(ctx)) fail_('This file is ' + t.status + '.');
  var sess = {
    id: upId_(),
    userId: ctx.user.id,
    txnId: String(b.txnId || ''),
    itemId: String(b.itemId || ''),
    name: name,
    mime: 'application/pdf',
    size: size,
    pages: b.pages || '',
    kind: String(b.kind || 'file'),
    sourceDocId: String(b.sourceDocId || ''),
    pageRange: String(b.pageRange || ''),
    miscTitle: b.miscTitle ? String(b.miscTitle).slice(0, 80) : '',
    uri: upDriveBegin_(name, 'application/pdf'),
    received: 0,
    fileId: '',
    createdAt: upNow_()
  };
  upSaveSess_(sess);
  return { uploadId: sess.id, chunkSize: UP.CHUNK, size: size };
}

function upChunk_(ctx) {
  var lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    var s = upLoadSess_(ctx);
    if (s.fileId) return { uploadId: s.id, received: s.size, done: true };
    var offset = Number(ctx.body.offset);
    if (!(offset >= 0) || offset !== Math.floor(offset)) fail_('Upload chunk offset is invalid.');
    var bytes = upBytes_(ctx.body.base64);
    if (bytes.length > UP.CHUNK + 1024) fail_('Upload chunk is too large.');
    if (offset + bytes.length > s.size) fail_('Upload chunk is past the end of the file.');
    if (offset < s.received) return { uploadId: s.id, received: s.received, done: false };
    if (offset > s.received) fail_('Upload chunk arrived out of order. Resume from ' + s.received + '.', 'UPLOAD_OFFSET');
    if (offset === 0 && !upPdfHead_(bytes)) fail_('Only PDF files can be uploaded.');
    var put = upDrivePut_(s.uri, bytes, offset, s.size);
    s.received = offset + bytes.length;
    if (put.done) s.fileId = put.fileId;
    upSaveSess_(s);
    return { uploadId: s.id, received: s.received, done: !!s.fileId };
  } finally {
    try { lock.releaseLock(); } catch (e) { }
  }
}

function upFinish_(ctx, origUpload) {
  var s = upLoadSess_(ctx);
  if (s.received !== s.size) fail_('The upload is incomplete (' + s.received + ' of ' + s.size + ' bytes).');
  if (!s.fileId) fail_('Drive has not finished saving this file. Try again.', 'UPSTREAM');
  var largeId = s.fileId;
  var body = {
    txnId: s.txnId,
    itemId: s.itemId,
    name: s.name,
    mime: 'application/pdf',
    base64: UP.TINY_PDF,
    kind: s.kind || 'file',
    pages: s.pages || '',
    sourceDocId: s.sourceDocId || '',
    pageRange: s.pageRange || ''
  };
  if (s.miscTitle) body.miscTitle = s.miscTitle;
  var saved = ctx.body;
  var out;
  ctx.body = body;
  try { out = origUpload(ctx); }
  catch (e) { upTrash_(largeId); upDropSess_(s.id); throw e; }
  finally { ctx.body = saved; }
  try {
    upSwapDrive_(out && out.doc && out.doc.id, largeId, s.size, s.name);
  } catch (e2) {
    upTrash_(largeId);
    upDropSess_(s.id);
    fail_('The file reached Drive but could not be attached to this transaction. ' + ((e2 && e2.message) || 'Try again.'), 'UPLOAD_ATTACH');
  }
  if (out && out.doc) out.doc.size = s.size;
  upDropSess_(s.id);
  return out;
}

function upSwapDrive_(docId, largeId, size, name) {
  if (!docId) fail_('Upload did not create a document record.', 'UPLOAD_ATTACH');
  var row = get_('Documents', docId);
  if (!row) fail_('Upload did not create a document record.', 'UPLOAD_ATTACH');
  var key = upDriveKey_(row);
  var oldId = upDriveId_(row);
  if (!key || !oldId) fail_('Could not find the stored Drive file for this document.', 'UPLOAD_ATTACH');
  var large = DriveApp.getFileById(largeId);
  var old = DriveApp.getFileById(oldId);
  var parents = old.getParents();
  if (parents.hasNext()) {
    var folder = parents.next();
    try { large.moveTo(folder); }
    catch (e) { folder.addFile(large); try { DriveApp.getRootFolder().removeFile(large); } catch (e2) { } }
  }
  try { large.setName(old.getName() || name); } catch (e3) { }
  var patch = { size: size };
  patch[key] = largeId;
  update_('Documents', row, patch);
  try { old.setTrashed(true); } catch (e4) { }
}

function upAbort_(ctx) {
  var s;
  try { s = upLoadSess_(ctx); } catch (e) { return { aborted: true }; }
  upTrash_(s.fileId);
  upDropSess_(s.id);
  return { aborted: true };
}

function upGetFileChunk_(ctx) {
  var d = get_('Documents', ctx.body && ctx.body.docId);
  if (!d || ((d.removed === '1' || d.removed === true) && !upIsAdmin_(ctx))) fail_('Document not found.', 'NOT_FOUND');
  upSeeTxn_(ctx, d.txnId);
  var size = upDocSize_(d);
  var fid = upDriveId_(d);
  if (!fid) fail_('Document not found.', 'NOT_FOUND');
  var offset = Number(ctx.body.offset || 0);
  var length = Number(ctx.body.length || UP.CHUNK);
  if (!(offset >= 0) || offset !== Math.floor(offset)) fail_('Download offset is invalid.');
  if (!(length > 0) || length > UP.CHUNK) length = UP.CHUNK;
  if (offset >= size) return { name: d.name, mime: d.mime || 'application/pdf', size: size, offset: offset, base64: '', done: true };
  var end = Math.min(size, offset + length) - 1;
  var bytes = upDriveRange_(fid, offset, end);
  return {
    name: d.name,
    mime: d.mime || 'application/pdf',
    size: size,
    offset: offset,
    base64: Utilities.base64Encode(bytes),
    done: end + 1 >= size
  };
}

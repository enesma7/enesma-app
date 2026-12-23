/* Apps Script Uploads.gs harness: resumable Drive chunks, finish swap, chunked download.
   Run: node transactions/uploads-backend/uploads.test.js */
'use strict';
var assert = require('assert');
var fs = require('fs');
var path = require('path');
var vm = require('vm');
var crypto = require('crypto');

function asBytes(input) {
  if (Buffer.isBuffer(input)) return Array.from(input);
  if (typeof input === 'string') return Array.from(Buffer.from(input, 'binary'));
  return Array.from(input);
}
function fromBytes(arr) { return Buffer.from(asBytes(arr).map(function (b) { return b < 0 ? b + 256 : b; })); }

var cache = {};
var files = {};
var seq = 0;
var sessions = {};
var docs = {};
var txns = { T1: { id: 'T1', agentId: 'U2', tcId: '', status: 'Active' } };
var users = { U2: { id: 'U2', role: 'agent', active: '1' } };

function makeFile(id, name, bytes, parent) {
  files[id] = { id: id, name: name, bytes: Buffer.from(bytes), parent: parent || 'ROOT', trashed: false };
  return driveFile(id);
}
function driveFile(id) {
  return {
    getId: function () { return id; },
    getName: function () { return files[id].name; },
    setName: function (n) { files[id].name = n; },
    getSize: function () { return files[id].bytes.length; },
    setTrashed: function (v) { files[id].trashed = !!v; },
    getParents: function () {
      var done = false;
      return { hasNext: function () { return !done; }, next: function () { done = true; return driveFolder(files[id].parent); } };
    },
    moveTo: function (folder) { files[id].parent = folder.getId(); }
  };
}
function driveFolder(id) {
  return {
    getId: function () { return id; },
    addFile: function (f) { files[f.getId()].parent = id; },
    removeFile: function () {}
  };
}

var sandbox = {
  console: console,
  CacheService: { getScriptCache: function () { return {
    get: function (k) { return cache[k] || null; },
    put: function (k, v) { cache[k] = String(v); },
    remove: function (k) { delete cache[k]; }
  }; } },
  LockService: { getScriptLock: function () { return { waitLock: function () {}, releaseLock: function () {} }; } },
  ScriptApp: { getOAuthToken: function () { return 'tok'; } },
  Utilities: {
    getUuid: function () { return crypto.randomUUID(); },
    base64Encode: function (v) { return fromBytes(v).toString('base64'); },
    base64Decode: function (s) { return Array.from(Buffer.from(String(s || ''), 'base64')).map(function (b) { return b > 127 ? b - 256 : b; }); }
  },
  DriveApp: {
    getFileById: function (id) { if (!files[id] || files[id].trashed) throw new Error('missing'); return driveFile(id); },
    getRootFolder: function () { return driveFolder('ROOT'); }
  },
  UrlFetchApp: {
    fetch: function (url, opt) {
      opt = opt || {};
      if (String(url).indexOf('uploadType=resumable') >= 0) {
        var sid = 'SESS' + (++seq);
        sessions[sid] = { bytes: Buffer.alloc(0), name: JSON.parse(opt.payload).name };
        return { getResponseCode: function () { return 200; }, getHeaders: function () { return { Location: 'https://upload.example/' + sid }; }, getContentText: function () { return ''; } };
      }
      if (String(url).indexOf('https://upload.example/') === 0) {
        var sid2 = url.split('/').pop(), sess = sessions[sid2];
        var range = String(opt.headers['Content-Range'] || '');
        var m = /bytes (\d+)-(\d+)\/(\d+)/.exec(range);
        var chunk = fromBytes(opt.payload);
        sess.bytes = Buffer.concat([sess.bytes, chunk]);
        if (Number(m[2]) + 1 >= Number(m[3])) {
          var fid = 'FILE' + String(++seq).padStart(20, '0');
          makeFile(fid, sess.name, sess.bytes, 'ROOT');
          return { getResponseCode: function () { return 200; }, getHeaders: function () { return {}; }, getContentText: function () { return JSON.stringify({ id: fid }); } };
        }
        return { getResponseCode: function () { return 308; }, getHeaders: function () { return {}; }, getContentText: function () { return ''; } };
      }
      if (String(url).indexOf('alt=media') >= 0) {
        var id = decodeURIComponent(url.split('/files/')[1].split('?')[0]);
        var rg = String(opt.headers.Range || '').replace('bytes=', '').split('-');
        var slice = files[id].bytes.subarray(Number(rg[0]), Number(rg[1]) + 1);
        return { getResponseCode: function () { return 206; }, getBlob: function () { return { getBytes: function () { return Array.from(slice); } }; }, getContentText: function () { return slice.toString('binary'); } };
      }
      throw new Error('unexpected fetch ' + url);
    }
  },
  TABLES: { Documents: ['id', 'txnId', 'fileId', 'size', 'name', 'mime', 'removed'] },
  READ_ACTIONS: {},
  ACTIONS: {
    ping: function () { return { version: '1.13.21', features: ['tc'] }; },
    getTransaction: function (ctx) {
      if (!txns[ctx.body.id]) { var e = new Error('Transaction not found.'); e.code = 'NOT_FOUND'; throw e; }
      return { txn: txns[ctx.body.id] };
    },
    upload: function (ctx) {
      var b = ctx.body;
      var raw = Buffer.from(String(b.base64 || ''), 'base64');
      var fid = 'FILE' + String(++seq).padStart(20, '0');
      makeFile(fid, b.name, raw, 'FOLDER1');
      var id = 'D' + (++seq);
      docs[id] = { id: id, txnId: b.txnId, itemId: b.itemId || '', fileId: fid, size: raw.length, name: b.name, mime: 'application/pdf', removed: '' };
      return { doc: { id: id, name: b.name, size: raw.length } };
    },
    getFile: function (ctx) {
      var d = docs[ctx.body.docId];
      return { name: d.name, mime: d.mime, base64: files[d.fileId].bytes.toString('base64') };
    }
  },
  get_: function (table, id) {
    if (table === 'Transactions') return txns[id] || null;
    if (table === 'Documents') return docs[id] || null;
    if (table === 'Users') return users[id] || null;
    return null;
  },
  update_: function (table, row, patch) { Object.assign(row, patch); return row; },
  fail_: function (msg, code) { var e = new Error(msg); e.code = code || 'ERR'; throw e; }
};

vm.createContext(sandbox);
vm.runInContext(fs.readFileSync(path.join(__dirname, 'Uploads.gs'), 'utf8'), sandbox);

var ping = sandbox.ACTIONS.ping({});
assert.ok(ping.features.indexOf('large_upload') >= 0);

var ctx = { user: users.U2, role: 'agent', body: {}, cache: {}, session: null };
var payload = Buffer.concat([Buffer.from('%PDF-1.1\n'), Buffer.alloc(3000, 0x61), Buffer.from('\n%%EOF\n')]);

ctx.body = { txnId: 'T1', itemId: 'I1', name: 'big.pdf', size: payload.length, kind: 'file', pages: 2 };
var begin = sandbox.ACTIONS.uploadBegin(ctx);
assert.ok(begin.uploadId);
assert.strictEqual(begin.chunkSize, 2560 * 1024);

var mid = 1500;
ctx.body = { uploadId: begin.uploadId, offset: 0, base64: payload.subarray(0, mid).toString('base64') };
var c1 = sandbox.ACTIONS.uploadChunk(ctx);
assert.strictEqual(c1.received, mid);
ctx.body = { uploadId: begin.uploadId, offset: mid, base64: payload.subarray(mid).toString('base64') };
var c2 = sandbox.ACTIONS.uploadChunk(ctx);
assert.strictEqual(c2.received, payload.length);
assert.strictEqual(c2.done, true);

ctx.body = { uploadId: begin.uploadId };
var fin = sandbox.ACTIONS.uploadFinish(ctx);
assert.ok(fin.doc.id);
assert.strictEqual(fin.doc.size, payload.length);
var stored = docs[fin.doc.id];
assert.strictEqual(stored.size, payload.length);
assert.ok(files[stored.fileId].bytes.equals(payload), 'stored Drive file is the large PDF, not the placeholder');
assert.strictEqual(files[stored.fileId].parent, 'FOLDER1');

ctx.body = { docId: fin.doc.id };
var smallGet = sandbox.ACTIONS.getFile(ctx);
assert.strictEqual(Buffer.from(smallGet.base64, 'base64').length, payload.length);

stored.size = 21 * 1024 * 1024;
assert.throws(function () { sandbox.ACTIONS.getFile(ctx); }, /too large/);
stored.size = payload.length;
ctx.body = { docId: fin.doc.id, offset: 0, length: 100 };
var g1 = sandbox.ACTIONS.getFileChunk(ctx);
assert.strictEqual(Buffer.from(g1.base64, 'base64').length, 100);
assert.strictEqual(g1.done, false);
ctx.body = { docId: fin.doc.id, offset: 100, length: payload.length };
var g2 = sandbox.ACTIONS.getFileChunk(ctx);
assert.strictEqual(g2.done, true);
var joined = Buffer.concat([Buffer.from(g1.base64, 'base64'), Buffer.from(g2.base64, 'base64')]);
assert.ok(joined.equals(payload));

ctx.body = { txnId: 'T1', name: 'x.pdf', size: 151 * 1024 * 1024 };
assert.throws(function () { sandbox.ACTIONS.uploadBegin(ctx); }, /150 MB/);

console.log('uploads.test.js ok');

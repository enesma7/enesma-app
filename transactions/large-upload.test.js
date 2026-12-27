/* Large Transaction Center uploads: chunked path, 20 MB legacy cap, cache versions.
   Run: node transactions/large-upload.test.js */
'use strict';
var assert = require('assert');
var fs = require('fs');
var vm = require('vm');

var app = fs.readFileSync(__dirname + '/app.js', 'utf8');
var html = fs.readFileSync(__dirname + '/index.html', 'utf8');
var css = fs.readFileSync(__dirname + '/app.css', 'utf8');
var mockSrc = fs.readFileSync(__dirname + '/mock.js', 'utf8');
var gs = fs.readFileSync(__dirname + '/uploads-backend/Uploads.gs', 'utf8');

assert.ok(html.indexOf('app.js?v=104') >= 0);
assert.ok(html.indexOf('app.css?v=86') >= 0);
assert.ok(app.indexOf("'mock.js?v=56'") >= 0);
assert.ok(app.indexOf("indexOf('large_upload')") >= 0);
assert.ok(app.indexOf("api('uploadBegin'") >= 0);
assert.ok(app.indexOf("api('uploadChunk'") >= 0);
assert.ok(app.indexOf("api('uploadFinish'") >= 0);
assert.ok(app.indexOf("api('getFileChunk'") >= 0);
assert.ok(app.indexOf('function chunkUpload') >= 0);
assert.ok(app.indexOf('function sendDoc') >= 0);
assert.ok(app.indexOf('UP_LARGE_MAX = 150 * 1024 * 1024') >= 0);
assert.ok(app.indexOf('bytes.length > 8 * 1024 * 1024') >= 0, 'large PDFs skip pdf-lib rewrite');
assert.ok(css.indexOf('.uprog{') >= 0);
assert.ok(html.indexOf('googleapis.com') < 0, 'browser still talks only to Apps Script');
assert.ok(gs.indexOf('uploadType=resumable') >= 0);
assert.ok(gs.indexOf("FEATURE: 'large_upload'") >= 0);
assert.ok(gs.indexOf('BEFORE Perf') >= 0);
assert.ok(mockSrc.indexOf("'large_upload'") >= 0);

function b64(buf) { return Buffer.from(buf).toString('base64'); }
function pdfOf(n) {
  var head = Buffer.from('%PDF-1.1\n');
  var body = Buffer.alloc(Math.max(0, n - head.length - 6), 0x20);
  return Buffer.concat([head, body, Buffer.from('\n%%EOF\n')]);
}

var window = { TC_CONFIG: {} };
var context = {
  window: window,
  console: console,
  setTimeout: setTimeout,
  clearTimeout: clearTimeout,
  atob: function (s) { return Buffer.from(s, 'base64').toString('binary'); },
  btoa: function (s) { return Buffer.from(s, 'binary').toString('base64'); }
};
vm.createContext(context);
vm.runInContext(mockSrc, context);
var mock = context.window.TC_MOCK;

function call(body) { return mock.call(body); }

call({ action: 'login', email: 'agent', password: 'demo' }).then(function (login) {
  assert.ok(login.ok, login.error);
  var token = login.data.token;
  return call({ action: 'dashboard', token: token }).then(function (dash) {
    assert.ok(dash.ok, dash.error);
    var txn = (dash.data.transactions || dash.data.items || dash.data.list || []).filter(function (t) { return t.status !== 'Closed' && t.status !== 'Cancelled'; })[0];
    if (!txn) {
      var keys = Object.keys(dash.data);
      throw new Error('No open demo transaction. dashboard keys: ' + keys.join(','));
    }
    return call({ action: 'getTransaction', token: token, id: txn.id }).then(function (got) {
      assert.ok(got.ok, got.error);
      var item = got.data.items.filter(function (i) { return i.active && i.code !== 'CDA' && i.code !== 'P_CDA_COMMISSION_DISBURSEMENT_'; })[0];
      var small = pdfOf(1200);
      return call({ action: 'upload', token: token, txnId: txn.id, itemId: item.id, name: 'small.pdf', mime: 'application/pdf', base64: b64(small), kind: 'file' }).then(function (up) {
        assert.ok(up.ok, up.error);
        var tooBig = Buffer.alloc(21 * 1024 * 1024, 0x41);
        tooBig.write('%PDF-1.1');
        return call({ action: 'upload', token: token, txnId: txn.id, itemId: item.id, name: 'too-big.pdf', mime: 'application/pdf', base64: b64(tooBig), kind: 'file' }).then(function (bad) {
          assert.strictEqual(bad.ok, false);
          assert.ok(/20 MB/.test(bad.error));
          var big = pdfOf(3 * 1024 * 1024 + 123);
          return call({ action: 'uploadBegin', token: token, txnId: txn.id, itemId: item.id, name: 'packet.pdf', mime: 'application/pdf', size: big.length, kind: 'file', pages: 1 }).then(function (begin) {
            assert.ok(begin.ok, begin.error);
            var chunk = begin.data.chunkSize, offset = 0;
            function send() {
              if (offset >= big.length) return Promise.resolve();
              var part = big.subarray(offset, Math.min(big.length, offset + chunk));
              var at = offset;
              offset += part.length;
              return call({ action: 'uploadChunk', token: token, uploadId: begin.data.uploadId, offset: at, base64: b64(part) }).then(function (ch) {
                assert.ok(ch.ok, ch.error);
                assert.strictEqual(ch.data.received, offset);
                return send();
              });
            }
            return send().then(function () {
              return call({ action: 'uploadFinish', token: token, uploadId: begin.data.uploadId });
            }).then(function (fin) {
              assert.ok(fin.ok, fin.error);
              assert.strictEqual(fin.data.doc.size, big.length);
              return call({ action: 'getFile', token: token, docId: fin.data.doc.id }).then(function (gf) {
                assert.ok(gf.ok, gf.error);
                var round = Buffer.from(gf.data.base64, 'base64');
                assert.strictEqual(round.length, big.length);
                assert.strictEqual(round.slice(0, 5).toString(), '%PDF-');
                return call({ action: 'getTransaction', token: token, id: txn.id });
              }).then(function (again) {
                var stored = again.data.documents.filter(function (d) { return d.id === fin.data.doc.id; })[0];
                assert.ok(stored);
                assert.strictEqual(stored.size, big.length);
              });
            });
          });
        });
      });
    });
  });
}).then(function () {
  console.log('large-upload.test.js ok');
}).catch(function (e) {
  console.error(e);
  process.exit(1);
});

// PNG-only agent headshot checks for TC and E-Sign Onboarding.gs.
// Run: node esign/onboarding-backend/headshot-png.test.js
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const assert = require('assert');

function fnSource(src, name) {
  const start = src.indexOf('function ' + name + '(');
  assert(start >= 0, 'missing ' + name);
  let i = src.indexOf('{', start);
  let depth = 0;
  for (; i < src.length; i++) {
    const c = src[i];
    if (c === '{') depth++;
    else if (c === '}') {
      depth--;
      if (depth === 0) return src.slice(start, i + 1);
    }
  }
  throw new Error('unclosed ' + name);
}

function loadRequire(file) {
  const src = fs.readFileSync(file, 'utf8');
  new Function(src);
  const ctx = {
    fail_: function (msg) { throw new Error(msg); },
    Utilities: {
      base64Decode: function (s) { return Array.from(Buffer.from(String(s), 'base64')); }
    }
  };
  vm.createContext(ctx);
  vm.runInContext(fnSource(src, 'obPngHeadshotBytes_') + '\n' + fnSource(src, 'obRequirePngHeadshot_'), ctx);
  return ctx.obRequirePngHeadshot_;
}

const png = Buffer.from([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A, 0x00, 0x00, 0x00, 0x0D]);
const jpeg = Buffer.from([0xFF, 0xD8, 0xFF, 0xE0, 0x00, 0x10, 0x4A, 0x46, 0x49, 0x46]);
const files = [
  path.join(__dirname, '..', '..', 'transactions/onboarding-backend/Onboarding.gs'),
  path.join(__dirname, 'Onboarding.gs')
];

files.forEach(function (file) {
  const requirePng = loadRequire(file);
  const ok = requirePng({ mime: 'image/png', base64: png.toString('base64') });
  assert.strictEqual(ok.length, png.length, path.basename(path.dirname(file)) + ' accepts a PNG');
  assert.throws(function () { requirePng({ mime: 'image/jpeg', base64: jpeg.toString('base64') }); }, /Please upload a PNG image\./);
  assert.throws(function () { requirePng({ mime: 'image/webp', base64: png.toString('base64') }); }, /Please upload a PNG image\./);
  assert.throws(function () { requirePng({ mime: 'image/png', base64: jpeg.toString('base64') }); }, /Please upload a PNG image\./);
  assert.throws(function () { requirePng({ mime: 'image/png', base64: '' }); }, /Please upload a PNG image\./);
});

console.log('headshot-png.test.js: all checks passed');

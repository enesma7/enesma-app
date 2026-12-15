// Profile syndication: social URLs, id/email match, merge, dedupe, bio newlines.
// Run: node transactions/onboarding-backend/profile-syndication.test.js
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const assert = require('assert');

const src = fs.readFileSync(path.join(__dirname, 'Onboarding.gs'), 'utf8');
new Function(src);

function fnSource(name) {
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

const socialStart = src.indexOf('/* PROFILE_SOCIAL_START */');
const socialEnd = src.indexOf('/* PROFILE_SOCIAL_END */');
assert(socialStart >= 0 && socialEnd > socialStart, 'social block');
const names = ['obLine_', 'obText_', 'obBlank_', 'obProfileSheet_', 'obProfileLocate_', 'obProfileRead_', 'obProfileUpsert_',
  'obProfileRows_', 'obUserIdByEmail_', 'obRepairBackup_', 'obRepairProfiles_v1121'];
const keysLine = src.split('\n').find(function (line) { return line.indexOf('var OB_SOCIAL_KEYS =') === 0; });
assert(keysLine, 'social keys');

function makeSheet(values) {
  return {
    values: values,
    frozen: 0,
    getDataRange: function () {
      var self = this;
      return { getValues: function () { return self.values.map(function (row) { return row.slice(); }); } };
    },
    getLastRow: function () { return this.values.length; },
    getRange: function (r, c) {
      var self = this;
      return {
        setFontWeight: function () { return this; },
        setNumberFormat: function () { return this; },
        setValue: function (v) {
          while (self.values.length < r) self.values.push([]);
          while (self.values[r - 1].length < c) self.values[r - 1].push('');
          self.values[r - 1][c - 1] = v;
          return this;
        },
        setValues: function (rows) {
          for (var i = 0; i < rows.length; i++) {
            for (var j = 0; j < rows[i].length; j++) {
              while (self.values.length < r + i) self.values.push([]);
              while (self.values[r + i - 1].length < c + j) self.values[r + i - 1].push('');
              self.values[r + i - 1][c + j - 1] = rows[i][j];
            }
          }
          return this;
        }
      };
    },
    deleteRow: function (r) { this.values.splice(r - 1, 1); },
    appendRow: function (row) { this.values.push(row.slice()); },
    setFrozenRows: function (n) { this.frozen = n; }
  };
}

function world(profileValues, userRows) {
  const sheets = { AgentProfiles: makeSheet(profileValues.map(function (row) { return row.slice(); })) };
  const users = {};
  (userRows || []).forEach(function (u) { users[u.id] = u; });
  const logs = [];
  const ctx = {
    console: { log: function (m) { logs.push(String(m)); }, error: function () {} },
    ss_: function () {
      return {
        getSheetByName: function (name) { return sheets[name] || null; },
        insertSheet: function (name) {
          sheets[name] = makeSheet([[]]);
          return sheets[name];
        }
      };
    },
    get_: function (table, id) {
      if (table !== 'Users') return null;
      return users[id] || null;
    },
    all_: function (table) {
      if (table !== 'Users') return [];
      return Object.keys(users).map(function (id) { return users[id]; });
    },
    cellOut_: function (v) { return v == null ? '' : v; },
    obNow_: function () { return '2026-12-14T00:00:00.000Z'; },
    JSON: JSON,
    String: String,
    Object: Object,
    RegExp: RegExp
  };
  vm.createContext(ctx);
  vm.runInContext(keysLine + '\n' + src.slice(socialStart, socialEnd) + '\n' + names.map(fnSource).join('\n'), ctx);
  ctx._sheets = sheets;
  ctx._logs = logs;
  return ctx;
}

function rowMap(sheet) {
  const vals = sheet.values;
  const head = vals[0];
  return vals.slice(1).map(function (row, i) {
    const o = { _sheetRow: i + 2 };
    head.forEach(function (h, c) { if (h) o[h] = row[c]; });
    return o;
  });
}

const bare = world([['id', 'email']], []);
assert.strictEqual(bare.obSocialUrl_('instagram', '@name'), 'https://www.instagram.com/name/');
assert.strictEqual(bare.obSocialUrl_('instagram', 'name'), 'https://www.instagram.com/name/');
assert.strictEqual(bare.obSocialUrl_('instagram', 'instagram.com/name'), 'https://www.instagram.com/name/');
assert.strictEqual(bare.obSocialUrl_('instagram', 'https://www.instagram.com/name/'), 'https://www.instagram.com/name/');
assert.strictEqual(bare.obSocialUrl_('instagram', 'https://@name'), 'https://www.instagram.com/name/', 'profileSave must not keep https://@handle');
assert.strictEqual(bare.obSocialUrl_('instagram', 'https://example.com/custom'), 'https://example.com/custom');
assert.strictEqual(bare.obSocialUrl_('instagram', 'not a url'), '');
assert.strictEqual(bare.obSocialUrl_('facebook', 'facebook.com/enesma'), 'https://www.facebook.com/enesma');
assert.strictEqual(bare.obSocialUrl_('facebook', 'https://www.facebook.com/profile.php?id=99'), 'https://www.facebook.com/profile.php?id=99');
assert.strictEqual(bare.obSocialUrl_('linkedin', 'linkedin.com/in/enrique-esparza'), 'https://www.linkedin.com/in/enrique-esparza/');
assert.strictEqual(bare.obSocialUrl_('linkedin', 'name'), 'https://www.linkedin.com/in/name/');
assert.strictEqual(bare.obSocialUrl_('x', '@enesma'), 'https://x.com/enesma');
assert.strictEqual(bare.obSocialUrl_('twitter', 'twitter.com/enesma'), 'https://x.com/enesma');
assert.strictEqual(bare.obSocialUrl_('tiktok', '@name'), 'https://www.tiktok.com/@name');
assert.strictEqual(bare.obSocialUrl_('tiktok', 'tiktok.com/@name'), 'https://www.tiktok.com/@name');
assert.strictEqual(bare.obSocialUrl_('youtube', '@name'), 'https://www.youtube.com/@name');
assert.strictEqual(bare.obSocialUrl_('youtube', 'youtube.com/@name'), 'https://www.youtube.com/@name');
assert.strictEqual(bare.obSocialUrl_('youtube', 'https://www.youtube.com/channel/UCabcdef'), 'https://www.youtube.com/channel/UCabcdef');
assert.strictEqual(bare.obSocialUrl_('youtube', 'https://youtu.be/abcdefghijk'), 'https://youtu.be/abcdefghijk');
assert.strictEqual(bare.obSocialUrl_('zillow', 'zillow.com/profile/Enrique-Esparza'), 'https://www.zillow.com/profile/Enrique-Esparza');
assert.strictEqual(bare.obSocialUrl_('zillow', 'Enrique-Esparza'), 'https://www.zillow.com/profile/Enrique-Esparza');
assert.strictEqual(bare.obSocialUrl_('website', 'enriqueesparza.com'), 'https://enriqueesparza.com');
assert.strictEqual(bare.obSocialUrl_('website', 'https://enriqueesparza.com/about'), 'https://enriqueesparza.com/about');
assert.strictEqual(bare.obSocialUrl_('website', '@name'), '');
assert.strictEqual(bare.obSocialUrl_('website', 'http://enriqueesparza.com'), 'https://enriqueesparza.com');
assert.strictEqual(bare.obText_('Hello\n\nWorld', 2500), 'Hello\n\nWorld');
assert.strictEqual(bare.obText_('Hello\r\n\r\nWorld', 2500), 'Hello\n\nWorld');
assert(/obSocialUrl_\(k, v\[k\]\)/.test(src.slice(src.indexOf('ACTIONS.profileSave'), src.indexOf('ACTIONS.emailChangeStart'))), 'profileSave uses the normalizer');
assert(/k === 'bio' \? obText_\(v\[k\], 2500\)/.test(src), 'bio keeps newlines');
assert(/update_\('Users', pu, \{ phone: p\.phone \}\)/.test(src), 'intake phone syncs to Users');

const match = world([
  ['id', 'email', 'bio', 'title'],
  ['', 'Ana@Example.com', 'Kept bio', '']
], [{ id: 'U-ANA', email: 'ana@example.com' }]);
const read = match.obProfileRead_('U-ANA');
assert.strictEqual(read.id, 'U-ANA', 'read backfills a missing id');
assert.strictEqual(read.bio, 'Kept bio');
assert.strictEqual(read._row, 2);
assert.strictEqual(match._sheets.AgentProfiles.values[1][0], 'U-ANA');
match.obProfileUpsert_('U-ANA', { email: 'ana@example.com', bio: '', title: 'Agent', instagram: '@ana' });
assert.strictEqual(match._sheets.AgentProfiles.values.length, 2, 'email match does not append a duplicate');
const after = rowMap(match._sheets.AgentProfiles)[0];
assert.strictEqual(after.id, 'U-ANA');
assert.strictEqual(after.bio, 'Kept bio', 'blank bio does not wipe');
assert.strictEqual(after.title, 'Agent');
assert.strictEqual(after.instagram, 'https://www.instagram.com/ana/');
match.obProfileUpsert_('U-ANA', { bio: 'Hello\n\nWorld' });
assert.strictEqual(rowMap(match._sheets.AgentProfiles)[0].bio, 'Hello\n\nWorld');
assert.strictEqual(match._sheets.AgentProfiles.values.length, 2);

const fresh = world([['id', 'email']], [{ id: 'U-NEW', email: 'new@example.com' }]);
fresh.obProfileUpsert_('U-NEW', { email: 'new@example.com', bio: 'First\n\nSecond' });
fresh.obProfileUpsert_('U-NEW', { email: 'new@example.com', title: '' });
assert.strictEqual(fresh._sheets.AgentProfiles.values.length, 2);
assert.strictEqual(rowMap(fresh._sheets.AgentProfiles)[0].bio, 'First\n\nSecond');
assert.strictEqual(rowMap(fresh._sheets.AgentProfiles)[0].title || '', '');

const repair = world([
  ['id', 'email', 'instagram', 'bio', 'title', 'website', 'linkedin'],
  ['DUP-A', 'enrique@enesmabroker.com', '@enesma', '', '', '', ''],
  ['', 'ENRIQUE@ENESMABROKER.COM', '', 'Owner bio', 'Broker / Owner', 'enriqueesparza.com', ''],
  ['', 'enrique@enesmabroker.com', '', '', '', '', 'linkedin.com/in/enrique'],
  ['', 'realtorlilia1@gmail.com', 'liliahandle', 'Hello\n\nThere', 'Agent', '', '']
], [{ id: 'U-ENRIQUE', email: 'enrique@enesmabroker.com', username: 'enrique@enesmabroker.com' }]);
const first = repair.obRepairProfiles_v1121();
assert.strictEqual(first.changed, true);
assert.ok(first.log.some(function (line) { return line.indexOf('kept enrique row 4') >= 0; }), 'keeps sheet row 4');
const left = rowMap(repair._sheets.AgentProfiles);
assert.strictEqual(left.length, 2, 'two duplicate rows removed');
const kept = left.filter(function (o) { return String(o.email).toLowerCase() === 'enrique@enesmabroker.com'; })[0];
const lilia = left.filter(function (o) { return o.email === 'realtorlilia1@gmail.com'; })[0];
assert.ok(kept, 'enrique row remains');
assert.strictEqual(kept.id, 'U-ENRIQUE');
assert.strictEqual(kept.instagram, 'https://www.instagram.com/enesma/');
assert.strictEqual(kept.bio, 'Owner bio');
assert.strictEqual(kept.title, 'Broker / Owner');
assert.strictEqual(kept.website, 'https://enriqueesparza.com');
assert.strictEqual(kept.linkedin, 'https://www.linkedin.com/in/enrique/');
assert.strictEqual(lilia.instagram, 'https://www.instagram.com/liliahandle/');
assert.strictEqual(lilia.bio, 'Hello\n\nThere');
const backup = repair._sheets.ProfileRepairBackup;
assert.ok(backup && backup.values.length > 1, 'backup tab');
assert.deepStrictEqual(backup.values[0], ['repairedAt', 'sourceRow', 'action', 'email', 'snapshot']);
const backupRows = backup.values.slice(1).map(function (row) { return JSON.parse(row[4]); });
assert.ok(backupRows.some(function (snap) { return snap.instagram === '@enesma'; }), 'backup is the pre-change row');
assert.ok(backupRows.some(function (snap) { return snap.email === 'realtorlilia1@gmail.com' && snap.instagram === 'liliahandle'; }));
const backupCount = backup.values.length;
const second = repair.obRepairProfiles_v1121();
assert.strictEqual(second.changed, false);
assert.strictEqual(second.log.length, 1);
assert.strictEqual(String(second.log[0]), 'no changes');
assert.strictEqual(repair._sheets.ProfileRepairBackup.values.length, backupCount, 'second run does not append another backup');
assert.strictEqual(rowMap(repair._sheets.AgentProfiles).length, 2);

const saveSlice = src.slice(src.indexOf('ACTIONS.profileSave'), src.indexOf('ACTIONS.emailChangeStart'));
assert(!saveSlice.includes("'https://' +"), 'profileSave does not build https://@handle');
assert(src.includes('function obRepairProfiles_v1121()'), 'repair function takes no parameters');
assert(!/function obRepairProfiles_v1121\([^)]+\)/.test(src), 'repair function arguments');

const patchSrc = fs.readFileSync(path.join(__dirname, 'ROSTERPUBLIC-PATCH-1.0.4.md'), 'utf8');
const patchBlocks = [];
patchSrc.replace(/```javascript\n([\s\S]*?)```/g, function (_, body) { patchBlocks.push(body); return _; });
assert.strictEqual(patchBlocks.length, 8, 'patch has eight function bodies');
const patchCtx = {};
vm.createContext(patchCtx);
vm.runInContext(patchBlocks.join('\n'), patchCtx);
assert.strictEqual(patchCtx.rosterText_('Hello\n\nWorld'), 'Hello\n\nWorld');
['instagram', 'facebook', 'linkedin', 'x', 'tiktok', 'youtube', 'zillow', 'website'].forEach(function (key) {
  ['@name', 'name', 'https://@name', 'https://example.com/custom'].forEach(function (sample) {
    assert.strictEqual(patchCtx.rosterSocialUrl_(key, sample), bare.obSocialUrl_(key, sample), key + ' ' + sample);
  });
});
const merged = patchCtx.rosterMergeFields_({ bio: 'Keep\n\nMe', title: '' }, { bio: '', title: 'Agent', instagram: '@name' });
assert.strictEqual(merged.bio, 'Keep\n\nMe');
assert.strictEqual(merged.title, 'Agent');
assert.strictEqual(merged.instagram, '@name');
const index = patchCtx.rosterProfileIndex_([
  { rows: [{ id: '1', email: 'a@b.com', bio: 'Hello\n\nThere', instagram: '' }] },
  { rows: [{ id: '1', email: 'a@b.com', bio: '', instagram: '@name' }] }
]);
assert.strictEqual(index.byId['1'].bio, 'Hello\n\nThere');
assert.strictEqual(index.byId['1'].instagram, '@name');
const user = patchCtx.rosterMergedUser_({ id: '1', email: 'a@b.com', bio: '', title: 'Broker / Owner' }, index);
assert.strictEqual(user.bio, 'Hello\n\nThere');
assert.strictEqual(user.title, 'Broker / Owner');
const links = patchCtx.rosterLinks_({ instagram: '@name' });
assert.strictEqual(links.length, 1);
assert.strictEqual(links[0].label, 'Instagram');
assert.strictEqual(links[0].href, 'https://www.instagram.com/name/');
assert.strictEqual(patchCtx.rosterHttp_('enriqueesparza.com'), 'https://enriqueesparza.com');

console.log('profile-syndication.test.js: all checks passed');

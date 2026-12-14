# RosterPublic 1.0.4 patch

Paste into the live **RosterPublic** script (1.0.3). Do not replace the rest of that file.

Set `ROSTER_VERSION = '1.0.4';`

Replace these functions: `rosterText_`, `rosterHttp_`, `rosterLinks_`, `rosterProfileIndex_`, `rosterMergedUser_`.

Add these functions: `rosterBlank_`, `rosterMergeFields_`, `rosterSocialUrl_`.

`rosterText_` keeps paragraph breaks. `rosterLinks_` and `rosterHttp_` write canonical https social and website URLs. `rosterProfileIndex_` and `rosterMergedUser_` merge one field at a time, and a blank value does not replace a stored value.

## Replace `rosterText_`

```javascript
function rosterText_(value) {
  var s = String(value == null ? '' : value).replace(/\r\n?/g, '\n');
  s = s.replace(/[ \t\f\v]+/g, ' ');
  s = s.replace(/ *\n */g, '\n');
  return s.replace(/^\n+|\n+$/g, '');
}
```

## Add `rosterBlank_`

```javascript
function rosterBlank_(value) {
  return String(value == null ? '' : value).replace(/\s/g, '') === '';
}
```

## Add `rosterMergeFields_`

```javascript
function rosterMergeFields_(base, extra) {
  var merged = {};
  Object.keys(base || {}).forEach(function (key) { merged[key] = base[key]; });
  Object.keys(extra || {}).forEach(function (key) {
    if (!key || key.charAt(0) === '_') return;
    if (!rosterBlank_(merged[key]) || rosterBlank_(extra[key])) return;
    merged[key] = extra[key];
  });
  return merged;
}
```

## Add `rosterSocialUrl_`

```javascript
function rosterSocialUrl_(platform, raw) {
  var OB_SOCIAL_KEYS = ['instagram', 'tiktok', 'facebook', 'x', 'linkedin', 'youtube', 'zillow', 'website'];
  var OB_SOCIAL_RESERVED_ = {
    instagram: { p: 1, reel: 1, reels: 1, stories: 1, explore: 1, accounts: 1, direct: 1 },
    facebook: { watch: 1, share: 1, sharer: 1, groups: 1, pages: 1, photo: 1, photos: 1, dialog: 1, login: 1, help: 1, privacy: 1, marketplace: 1, gaming: 1, stories: 1, reel: 1, reels: 1, profile: 1 },
    x: { home: 1, share: 1, intent: 1, search: 1, i: 1, hashtag: 1, explore: 1, settings: 1, messages: 1, compose: 1 },
    tiktok: { t: 1, share: 1, login: 1, explore: 1, following: 1, live: 1 },
    youtube: { watch: 1, playlist: 1, shorts: 1, embed: 1, feed: 1, results: 1, premium: 1, account: 1, redirect: 1 },
    linkedin: { feed: 1, login: 1, signup: 1, jobs: 1, school: 1, messaging: 1, search: 1 },
    zillow: { homes: 1, professionals: 1, mortgage: 1, rentals: 1, homedetails: 1 }
  };
  function obLine_(v, max) { return String(v === null || v === undefined ? '' : v).replace(/[\u0000-\u001f\u007f<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max || 200); }
  function obHttpsPass_(raw) {
    var s = String(raw == null ? '' : raw).trim();
    if (!/^https:\/\/[^\s<>"']+$/i.test(s)) return '';
    var host = s.replace(/^https:\/\//i, '').split(/[/?#]/)[0].split(':')[0];
    if (!host || host.indexOf('@') >= 0 || host.indexOf('.') < 0 || !/^[a-z0-9.-]+$/i.test(host)) return '';
    return s;
  }
  function obSocialHandleOk_(key, handle) {
    if (!handle || /\s/.test(handle) || handle.length > 100) return false;
    if (key === 'instagram') return /^[A-Za-z0-9._]{1,30}$/.test(handle) && !/^\.+$/.test(handle);
    if (key === 'x') return /^[A-Za-z0-9_]{1,15}$/.test(handle);
    if (key === 'tiktok') return /^[A-Za-z0-9._]{1,24}$/.test(handle);
    if (key === 'youtube') return /^[A-Za-z0-9._-]{3,30}$/.test(handle);
    if (key === 'facebook') return /^[A-Za-z0-9.]{1,50}$/.test(handle);
    if (key === 'linkedin') return /^[A-Za-z0-9-]{3,100}$/.test(handle);
    if (key === 'zillow') return /^[A-Za-z0-9._-]{2,80}$/.test(handle);
    return false;
  }
  function obWebsiteUrl_(original) {
    var s = String(original || '').trim();
    if (!s || (/^@/.test(s) && s.indexOf('.') < 0)) return '';
    var pass = obHttpsPass_(s);
    if (pass) return pass;
    if (/^http:\/\//i.test(s)) return obHttpsPass_('https://' + s.replace(/^http:\/\//i, ''));
    var bare = s.replace(/^\/+/, '');
    if (/^[a-z0-9][a-z0-9.-]*\.[a-z]{2,}([\/?#][^\s]*)?$/i.test(bare)) return obHttpsPass_('https://' + bare);
    return '';
  }
  var key = String(platform || '').toLowerCase();
  if (key === 'twitter') key = 'x';
  var original = obLine_(raw, 500);
  if (!original) return '';
  if (key === 'website') return obWebsiteUrl_(original);
  if (OB_SOCIAL_KEYS.indexOf(key) < 0) return obHttpsPass_(original);
  var pass = obHttpsPass_(original);
  var work = original.replace(/^https?:\/\/@+/i, '').replace(/^@+/, '');
  work = work.replace(/^https?:\/\//i, '').replace(/^www\./i, '').split('#')[0];
  if (key === 'facebook') {
    var fbid = original.match(/[?&]id=(\d+)/i);
    if (fbid && /facebook\.com|fb\.com/i.test(original)) return 'https://www.facebook.com/profile.php?id=' + fbid[1];
  }
  if (key === 'youtube' && /youtu\.be\//i.test(original)) {
    var shortId = work.match(/youtu\.be\/([A-Za-z0-9_-]+)/i);
    if (shortId) return 'https://youtu.be/' + shortId[1];
  }
  if (key === 'youtube') {
    var ypath = work.match(/(?:^|youtube\.com\/|m\.youtube\.com\/)(channel\/[A-Za-z0-9_-]+|c\/[A-Za-z0-9._-]+|user\/[A-Za-z0-9._-]+)/i);
    if (!ypath && /^(channel|c|user)\//i.test(work)) ypath = work.match(/^((?:channel|c|user)\/[A-Za-z0-9._-]+)/i);
    if (ypath) return 'https://www.youtube.com/' + ypath[1].replace(/\/$/, '');
    var yat = work.match(/(?:^|youtube\.com\/)@([A-Za-z0-9._-]{3,30})/i);
    if (yat && obSocialHandleOk_('youtube', yat[1])) return 'https://www.youtube.com/@' + yat[1];
  }
  if (key === 'linkedin') {
    var li = work.match(/(?:linkedin\.com\/)?(in|company|pub)\/([A-Za-z0-9%-]+)/i);
    if (li && obSocialHandleOk_('linkedin', li[2])) return 'https://www.linkedin.com/' + li[1].toLowerCase() + '/' + li[2] + '/';
  }
  if (key === 'zillow') {
    var z = work.match(/(?:zillow\.com\/)?profile\/([A-Za-z0-9._-]+)/i);
    if (z && obSocialHandleOk_('zillow', z[1])) return 'https://www.zillow.com/profile/' + z[1];
  }
  var hosts = {
    instagram: 'instagram\\.com',
    facebook: 'facebook\\.com|fb\\.com|fb\\.me|m\\.facebook\\.com',
    x: 'x\\.com|twitter\\.com|mobile\\.twitter\\.com',
    tiktok: 'tiktok\\.com',
    youtube: 'youtube\\.com|m\\.youtube\\.com',
    linkedin: 'linkedin\\.com',
    zillow: 'zillow\\.com'
  };
  var handle = '', hm = work.match(new RegExp('(?:' + hosts[key] + ')/@?([^/?#\\s]+)', 'i'));
  if (hm) handle = hm[1];
  else if (work.indexOf('/') < 0 && work.indexOf('?') < 0 && work.indexOf(' ') < 0) handle = work;
  handle = String(handle || '').replace(/^@+/, '').replace(/\/+$/, '');
  var reserved = OB_SOCIAL_RESERVED_[key] || {};
  if (handle && !reserved[handle.toLowerCase()] && obSocialHandleOk_(key, handle)) {
    if (key === 'instagram') return 'https://www.instagram.com/' + handle + '/';
    if (key === 'facebook') return 'https://www.facebook.com/' + handle;
    if (key === 'x') return 'https://x.com/' + handle;
    if (key === 'tiktok') return 'https://www.tiktok.com/@' + handle;
    if (key === 'youtube') return 'https://www.youtube.com/@' + handle;
    if (key === 'linkedin') return 'https://www.linkedin.com/in/' + handle + '/';
    if (key === 'zillow') return 'https://www.zillow.com/profile/' + handle;
  }
  if (pass) return pass;
  var http = original.match(/^http:\/\/(\S+)$/i);
  if (http) { var up = obHttpsPass_('https://' + http[1]); if (up) return up; }
  return '';
}
```

## Replace `rosterHttp_`

```javascript
function rosterHttp_(url) {
  var u = rosterText_(url).replace(/\n/g, '');
  if (/^mailto:/i.test(u)) return u;
  return rosterSocialUrl_('website', u);
}
```

## Replace `rosterLinks_`

```javascript
function rosterLinks_(row) {
  var out = [];
  var seen = {};
  function add(label, href) {
    var key = String(label || '').toLowerCase();
    if (key === 'twitter') key = 'x';
    if (key === 'facebook' || key === 'instagram' || key === 'tiktok' || key === 'x' || key === 'linkedin' || key === 'youtube' || key === 'zillow') href = rosterSocialUrl_(key, href);
    else href = rosterHttp_(href);
    label = rosterText_(label).replace(/\n/g, ' ').replace(/^\s+|\s+$/g, '');
    if (!href || !label || seen[href]) return;
    seen[href] = true;
    out.push({ label: label, href: href });
  }
  ['facebook', 'instagram', 'tiktok', 'x', 'linkedin', 'youtube', 'zillow'].forEach(function (key) {
    var label = key === 'x' ? 'X' : key.charAt(0).toUpperCase() + key.slice(1);
    add(label, row[key]);
  });
  return out;
}
```

## Replace `rosterProfileIndex_`

```javascript
function rosterProfileIndex_(tables) {
  var byId = {}, byEmail = {};
  (tables || []).forEach(function (table) {
    table.rows.forEach(function (row) {
      var id = rosterText_(row.id).replace(/\n/g, '').toLowerCase();
      var email = rosterText_(row.email).replace(/\n/g, '').toLowerCase();
      if (id) byId[id] = byId[id] ? rosterMergeFields_(byId[id], row) : row;
      if (email) byEmail[email] = byEmail[email] ? rosterMergeFields_(byEmail[email], row) : row;
    });
  });
  return { byId: byId, byEmail: byEmail };
}
```

## Replace `rosterMergedUser_`

```javascript
function rosterMergedUser_(user, index) {
  if (!index) return user;
  var id = rosterText_(user.id).replace(/\n/g, '').toLowerCase();
  var email = rosterText_(user.email).replace(/\n/g, '').toLowerCase();
  var extra = index.byId[id] || index.byEmail[email];
  if (!extra) return user;
  return rosterMergeFields_(user, extra);
}
```

/* Office Policies HTML comes from hubPrivate. Copied from Agent Hub so Transaction Center can render the same manual. */
(function (root, factory) {
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.HubPolicy = api;
})(typeof window !== 'undefined' ? window : (typeof globalThis !== 'undefined' ? globalThis : this), function () {
  var PART = /^policies(\d*)$/;
  var DOC_EXPORT = /^https?:\/\/docs\.google\.com\/document\/(?:u\/\d+\/)?d\/[^/?#"' ]+\/export(?:[/?#]|$)/i;
  var MARKER = 'UNDERPROMISE &amp; OVERDELIVER</p>';

  function policyPartRank(key) {
    var m = PART.exec(key);
    if (!m) return null;
    if (m[1] === '') return -1;
    var n = parseInt(m[1], 10);
    return n >= 0 ? n : null;
  }
  function isPart(key) { return policyPartRank(key) !== null; }
  function assemble(content) {
    var parts = [];
    Object.keys(content || {}).forEach(function (k) {
      var rank = policyPartRank(k);
      var v = content[k];
      if (rank === null || typeof v !== 'string') return;
      parts.push({ rank: rank, key: k, value: v });
    });
    if (!parts.length) return null;
    parts.sort(function (a, b) {
      if (a.rank !== b.rank) return a.rank - b.rank;
      if (a.key < b.key) return -1;
      if (a.key > b.key) return 1;
      return 0;
    });
    return parts.map(function (p) { return p.value; }).join('');
  }
  function applyTo(rows, target) {
    var c = rows || {};
    var assembled = assemble(c);
    if (assembled !== null) target.policies = assembled;
    var dest = target.C;
    Object.keys(c).forEach(function (k) {
      var v = c[k];
      if (isPart(k) && typeof v === 'string') return;
      if (k === 'policies') {
        if (assembled === null) target.policies = v;
        return;
      }
      if (k.indexOf('site.') === 0) {
        dest.site = dest.site || {};
        dest.site[k.slice(5)] = v;
        return;
      }
      dest[k] = v;
    });
    return target;
  }
  function esc(s) {
    return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }
  function isDocExport(href) {
    return typeof href === 'string' && DOC_EXPORT.test(href.trim());
  }
  function usablePdfHref(content) {
    var href = content && content.policiesPdfHref;
    if (typeof href !== 'string') return '';
    href = href.trim();
    if (!href || isDocExport(href)) return '';
    if (/^https:\/\/[^\s"'<>]+$/i.test(href)) return href;
    if (/^#\/file\/[A-Za-z0-9._~-]+$/.test(href)) return href;
    return '';
  }
  function hrefsIn(block) {
    var out = [];
    var re = /href\s*=\s*(?:"([^"]*)"|'([^']*)')/gi;
    var m;
    while ((m = re.exec(block))) out.push((m[1] || m[2] || '').replace(/&amp;/g, '&'));
    return out;
  }
  function stripUnusablePdfButtons(html) {
    return String(html || '').replace(/<p class="policy-actions">[\s\S]*?<\/p>/gi, function (block) {
      var hrefs = hrefsIn(block);
      var doc = false, other = false;
      hrefs.forEach(function (href) {
        if (isDocExport(href)) doc = true;
        else if (href) other = true;
      });
      if (doc && !other) return '';
      return block;
    }).replace(/<a\b[^>]*href\s*=\s*(?:"([^"]*)"|'([^']*)')[^>]*>\s*Download PDF\s*<\/a>/gi, function (full, dq, sq) {
      var href = (dq || sq || '').replace(/&amp;/g, '&');
      return isDocExport(href) ? '' : full;
    });
  }
  function present(html, content) {
    var doc = stripUnusablePdfButtons(typeof html === 'string' ? html : '');
    var href = usablePdfHref(content);
    if (!href) return doc;
    if (/<p class="policy-actions">/i.test(doc)) return doc;
    var ext = /^https?:/i.test(href);
    var btn = '<p class="policy-actions"><a class="btn" href="' + esc(href) + '"' +
      (ext ? ' target="_blank" rel="noopener"' : '') + '>Download PDF</a></p>';
    var at = doc.indexOf(MARKER);
    if (at !== -1) return doc.slice(0, at + MARKER.length) + btn + doc.slice(at + MARKER.length);
    return btn + doc;
  }
  return { assemble: assemble, applyTo: applyTo, present: present, isPart: isPart, usablePdfHref: usablePdfHref };
});

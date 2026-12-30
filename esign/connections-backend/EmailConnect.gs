/**
 * ENESMA Realty · E-Sign Email Connector.
 *
 * ADD as a NEW script file named "EmailConnect" AFTER GoogleConnect (and Onboarding).
 * Existing Google OAuth sessions keep sending through Gmail. If Google is not connected,
 * E-Sign uses the unified Email Connector mailbox on Transaction Center (Gmail app password,
 * Yahoo, iCloud, Outlook / Hotmail / MSN) through the shared relay.
 *
 * Nothing in Code.gs is edited. Status stays on the existing `gmail` object so older pages keep working.
 */
function ecSig_(userId, op, ts) {
  var sec = props_().getProperty('CDA_HOOK_SECRET') || '';
  if (!sec) return '';
  return Utilities.base64EncodeWebSafe(Utilities.computeHmacSha256Signature(String(userId) + '|' + String(op) + '|' + String(ts), sec, Utilities.Charset.UTF_8)).replace(/=+$/, '');
}

function ecTc_(payload) {
  if (typeof tcCall_ !== 'function') return { ok: false };
  try { return tcCall_(payload) || { ok: false }; } catch (e) { return { ok: false, error: e && e.message }; }
}

function ecMailbox_(userId) {
  var ts = String(Date.now()), sig = ecSig_(userId, 'status', ts);
  if (!sig) return { connected: false };
  var r = ecTc_({ action: 'connEmailHook', op: 'status', userId: String(userId), ts: ts, sig: sig });
  return (r && r.ok && r.data) ? r.data : { connected: false };
}

function ecHtmlText_(html) {
  return String(html || '').replace(/<style[\s\S]*?<\/style>/gi, ' ').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/\s+/g, ' ').trim();
}

function ecAttach_(attachments) {
  if (!attachments || !attachments.length) return [];
  var out = [];
  attachments.forEach(function (a) {
    if (!a) return;
    var name = String(a.name || a.fileName || 'attachment.pdf');
    var mime = String(a.mimeType || a.type || 'application/pdf');
    var b64 = a.base64 || a.data || '';
    if (!b64 && a.bytes && typeof bytesToB64_ === 'function') b64 = bytesToB64_(a.bytes);
    if (!b64 && a.getBytes) { try { b64 = Utilities.base64Encode(a.getBytes()); } catch (e) { b64 = ''; } }
    if (b64) out.push({ name: name, mime: mime, base64: String(b64) });
  });
  return out;
}

(function () {
  var baseStatus = typeof gmailStatus_ === 'function' ? gmailStatus_ : null;
  gmailStatus_ = function (user) {
    var st = baseStatus ? baseStatus(user) : { connected: false, email: '', connectedAt: '', error: '', configured: false };
    st = st || { connected: false };
    if (st.connected) {
      st.provider = st.provider || 'google';
      st.source = st.source || 'google';
      st.connector = 'email';
      return st;
    }
    var box = user && user.id ? ecMailbox_(user.id) : { connected: false };
    if (box && box.connected) {
      return {
        connected: true,
        email: box.email || '',
        connectedAt: st.connectedAt || '',
        error: '',
        configured: true,
        email_ok: true,
        calendar: !!st.calendar,
        calendarNeedsReconnect: !!st.calendarNeedsReconnect,
        provider: box.provider || 'mailbox',
        source: 'mailbox',
        connector: 'email',
        legacy: false
      };
    }
    st.provider = st.provider || '';
    st.source = st.source || '';
    st.connector = 'email';
    return st;
  };
})();

(function () {
  if (typeof requireGmail_ !== 'function') return;
  var base = requireGmail_;
  requireGmail_ = function (user) {
    var st = typeof gmailStatus_ === 'function' ? gmailStatus_(user) : null;
    if (st && st.connected) return user;
    return base(user);
  };
})();

(function () {
  if (typeof gmailSend_ !== 'function') return;
  var base = gmailSend_;
  gmailSend_ = function (userId, fromName, fromEmail, to, subject, html, attachments, replyTo) {
    var rec = typeof gmailRec_ === 'function' ? gmailRec_(userId) : null;
    if (rec && rec.rt && !rec.error) return base.apply(this, arguments);
    var ts = String(Date.now()), sig = ecSig_(userId, 'send', ts);
    if (!sig) fail_('Connect Your Email in Agent Hub, then Connections.', 'GMAIL');
    var r = ecTc_({
      action: 'connEmailHook', op: 'send', userId: String(userId), ts: ts, sig: sig,
      to: to, fromName: fromName, subject: subject, html: html, text: ecHtmlText_(html),
      attachments: ecAttach_(attachments), replyTo: replyTo || ''
    });
    if (!r || !r.ok) fail_((r && r.error) || 'Connect Your Email in Agent Hub, then Connections.', (r && r.code) || 'GMAIL');
    return true;
  };
})();

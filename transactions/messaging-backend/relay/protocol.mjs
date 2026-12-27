/** SMTP dialogue planner. The Worker speaks these lines over port 465 or 587. */
export function smtpPlan(opts) {
  const user = String(opts.username || '');
  const pass = String(opts.password || '');
  const auth = Buffer.from('\u0000' + user + '\u0000' + pass, 'utf8').toString('base64');
  const secure = opts.secure === 'starttls' ? 'starttls' : 'tls';
  const port = Number(opts.port) || (secure === 'starttls' ? 587 : 465);
  return { host: String(opts.host || ''), port: port, secure: secure, auth: auth };
}

export function smtpData(mail) {
  const from = String(mail.from || '').trim();
  const to = String(mail.to || '').trim();
  const name = String(mail.fromName || '').replace(/[\r\n]+/g, ' ').trim();
  const subject = '=?UTF-8?B?' + Buffer.from(String(mail.subject || ''), 'utf8').toString('base64') + '?=';
  const text = String(mail.text || '').replace(/\r?\n/g, '\r\n').replace(/^\./gm, '..');
  const fromHdr = name ? '"' + name.replace(/"/g, '') + '" <' + from + '>' : '<' + from + '>';
  const attachments = Array.isArray(mail.attachments) ? mail.attachments.filter(function (a) { return a && a.base64; }) : [];
  if (mail.html || attachments.length) {
    // Plain text + HTML (signature image). Base64 parts: no long lines, no dot-stuffing surprises.
    const boundary = 'enesma-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
    const mixed = 'enesma-mix-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
    const b64 = (v) => Buffer.from(String(v || ''), 'utf8').toString('base64').replace(/.{1,76}/g, '$&\r\n').replace(/\r\n$/, '');
    const wrap = (v) => String(v || '').replace(/\s+/g, '').replace(/.{1,76}/g, '$&\r\n').replace(/\r\n$/, '');
    const alt = [
      '--' + boundary,
      'Content-Type: text/plain; charset=UTF-8',
      'Content-Transfer-Encoding: base64',
      '',
      b64(mail.text),
      '--' + boundary,
      'Content-Type: text/html; charset=UTF-8',
      'Content-Transfer-Encoding: base64',
      '',
      b64(mail.html || mail.text),
      '--' + boundary + '--'
    ];
    if (!attachments.length) {
      return [
        'From: ' + fromHdr,
        'To: <' + to + '>',
        'Subject: ' + subject,
        'MIME-Version: 1.0',
        'Content-Type: multipart/alternative; boundary="' + boundary + '"',
        '',
        alt.join('\r\n'),
        '.'
      ].join('\r\n');
    }
    const parts = [
      'From: ' + fromHdr,
      'To: <' + to + '>',
      'Subject: ' + subject,
      'MIME-Version: 1.0',
      'Content-Type: multipart/mixed; boundary="' + mixed + '"',
      '',
      '--' + mixed,
      'Content-Type: multipart/alternative; boundary="' + boundary + '"',
      '',
      alt.join('\r\n')
    ];
    attachments.forEach(function (a) {
      const name = String(a.name || 'attachment.pdf').replace(/[\r\n"]/g, '');
      parts.push('--' + mixed);
      parts.push('Content-Type: ' + String(a.mime || 'application/pdf') + '; name="' + name + '"');
      parts.push('Content-Transfer-Encoding: base64');
      parts.push('Content-Disposition: attachment; filename="' + name + '"');
      parts.push('');
      parts.push(wrap(a.base64));
    });
    parts.push('--' + mixed + '--');
    parts.push('.');
    return parts.join('\r\n');
  }
  return [
    'From: ' + fromHdr,
    'To: <' + to + '>',
    'Subject: ' + subject,
    'MIME-Version: 1.0',
    'Content-Type: text/plain; charset=UTF-8',
    'Content-Transfer-Encoding: 8bit',
    '',
    text,
    '.'
  ].join('\r\n');
}

export function canon(body) {
  var fields = ['ts', 'host', 'port', 'secure', 'username', 'from', 'fromName', 'to', 'subject', 'text', 'password'];
  var s = fields.map(function (k) { return body[k] == null ? '' : String(body[k]); }).join('\n');
  // Optional HTML part (Apps Script sends it only when MSG_RELAY_HTML = 1, i.e. after this Worker is deployed).
  if (body.html) s += '\n' + String(body.html);
  if (body.attachments && body.attachments.length) s += '\n' + JSON.stringify(body.attachments);
  return s;
}
export function allowedPort(port) {
  return port === 465 || port === 587;
}

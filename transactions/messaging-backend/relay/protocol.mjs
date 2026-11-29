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
  return fields.map(function (k) { return body[k] == null ? '' : String(body[k]); }).join('\n');
}
export function allowedPort(port) {
  return port === 465 || port === 587;
}

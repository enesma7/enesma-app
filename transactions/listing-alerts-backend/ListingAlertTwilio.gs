/**
 * ENESMA Buyer Listing Alerts · Twilio status callback.
 * NEW FILE. Append after Messaging.gs. Do not replace Messaging.gs.
 * Wraps msgTwilioSend_ so a fifth argument can set StatusCallback.
 */
(function () {
  if (typeof msgTwilioSend_ !== 'function' || msgTwilioSend_._listingAlertTwilio) return;
  var base = msgTwilioSend_;
  msgTwilioSend_ = function (conn, token, to, body, statusCallback) {
    if (!statusCallback) return base(conn, token, to, body);
    var cfg = (conn && conn.config) || {}, sid = cfg.accountSid;
    if (!sid || !token) fail_('Enter the Twilio Account SID and auth token.');
    var payload = { To: to, Body: body, StatusCallback: statusCallback };
    if (cfg.serviceSid) payload.MessagingServiceSid = cfg.serviceSid;
    else payload.From = typeof msgE164_ === 'function' ? msgE164_(conn.sender) : conn.sender;
    var res = UrlFetchApp.fetch('https://api.twilio.com/2010-04-01/Accounts/' + encodeURIComponent(sid) + '/Messages.json', {
      method: 'post', muteHttpExceptions: true,
      headers: { Authorization: 'Basic ' + Utilities.base64Encode(sid + ':' + token) },
      payload: payload
    });
    var json = {};
    try { json = JSON.parse(res.getContentText() || '{}'); } catch (e) {}
    if (res.getResponseCode() >= 300) fail_(json.message || 'Twilio did not accept the message.', 'UPSTREAM');
    return { sid: json.sid || '', status: json.status || 'queued' };
  };
  msgTwilioSend_._listingAlertTwilio = 1;
})();

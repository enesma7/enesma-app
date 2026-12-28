# Messaging 1.9.0 — paste into the live 1.8.3 script

Do not create a second Apps Script project. Do not run `setup()`. Do not paste over Code.gs, Crm.gs, or Cda.gs. `Messaging.gs` is a new file. `migrate190` only adds empty tabs and fills blank header cells. It does not rewrite client rows.

The find/replace lines below are copied from `Code-1.8.0.gs` (the Code.gs text as of 1.8.0). Live 1.8.2 added `'close_approval'` to the start of the ping feature list and `declineClose` next to `approveClose`. Live 1.8.3 appended spouse fields in Crm.gs. Leave those. Only the six edits in this file, plus the new `Messaging.gs`, are for messaging.

`Code-patch.diff` is the same six edits against the 1.8.0 file.

## 1. New file

In the existing Transaction Center project: **+ → Script → name it Messaging**. Paste all of `transactions/messaging-backend/Messaging.gs`. Save.

## 2. Code.gs — version

Find this exact line:

```javascript
  VERSION: '1.8.0',
```

If the live file already says `1.8.2` or `1.8.3` from the close-approval and spouse updates, change that version string instead. Replace with:

```javascript
  VERSION: '1.9.0',
```

## 3. Code.gs — unsubscribe needs no sign-in

Find:

```javascript
var PUBLIC_ACTIONS = { cdaSignedHook: true, login: true, ping: true, requestPasswordCode: true, resetPasswordWithCode: true, verifyLoginOtp: true, resendLoginOtp: true };
```

Replace with:

```javascript
var PUBLIC_ACTIONS = { cdaSignedHook: true, login: true, ping: true, requestPasswordCode: true, resetPasswordWithCode: true, verifyLoginOtp: true, resendLoginOtp: true, msgUnsubscribe: true };
```

## 4. Code.gs — router

Find these two lines together (they are still the 1.8.0 router; 1.8.1–1.8.3 did not change them):

```javascript
  var isCda = typeof CDA_ACTIONS !== 'undefined' && own.call(CDA_ACTIONS, action);   // 1.7.1 CDA actions live in Cda.gs
  var fn = isCda ? CDA_ACTIONS[action] : isMeb ? MEB_ACTIONS[action] : own.call(ACTIONS, action) ? ACTIONS[action] : (isCrm ? CRM_ACTIONS[action] : (isEb && typeof EB_ACTIONS !== 'undefined' && own.call(EB_ACTIONS, action) ? EB_ACTIONS[action] : null));
```

Replace with:

```javascript
  var isCda = typeof CDA_ACTIONS !== 'undefined' && own.call(CDA_ACTIONS, action);   // 1.7.1 CDA actions live in Cda.gs
  var isMsg = typeof MSG_ACTIONS !== 'undefined' && own.call(MSG_ACTIONS, action);
  var fn = isMsg ? MSG_ACTIONS[action] : isCda ? CDA_ACTIONS[action] : isMeb ? MEB_ACTIONS[action] : own.call(ACTIONS, action) ? ACTIONS[action] : (isCrm ? CRM_ACTIONS[action] : (isEb && typeof EB_ACTIONS !== 'undefined' && own.call(EB_ACTIONS, action) ? EB_ACTIONS[action] : null));
```

Find:

```javascript
    if (isCrm) crmGate_(ctx, action);   // CRM: agents (own clients), agent+TC users in either view (own clients), the admin; never TC-only
```

Replace with:

```javascript
    if (isCrm) crmGate_(ctx, action);   // CRM: agents (own clients), agent+TC users in either view (own clients), the admin; never TC-only
    if (isMsg && action !== 'msgSetPhases') crmGate_(ctx, action);
```

Find:

```javascript
  if (READ_ACTIONS[action] || (isCrm && CRM_READ_ACTIONS[action])) return { ok: true, data: fn(ctx) };
```

Replace with:

```javascript
  if (READ_ACTIONS[action] || (isCrm && CRM_READ_ACTIONS[action]) || (isMsg && typeof MSG_READ_ACTIONS !== 'undefined' && MSG_READ_ACTIONS[action])) return { ok: true, data: fn(ctx) };
```

## 5. Code.gs — ping

In 1.8.0 the ping line ends with this exact text:

```javascript
.concat(typeof CRM_ACTIONS !== 'undefined' ? ['crm', 'crm_tc', 'crm_lender'].concat(typeof crmBirthdayReady_ === 'function' && crmBirthdayReady_() ? ['crm_birthday'] : []) : []) }; };
```

Replace that ending with:

```javascript
.concat(typeof CRM_ACTIONS !== 'undefined' ? ['crm', 'crm_tc', 'crm_lender'].concat(typeof crmBirthdayReady_ === 'function' && crmBirthdayReady_() ? ['crm_birthday'] : []) : []).concat(typeof MSG_ACTIONS !== 'undefined' ? messagingFeatures_() : []) }; };
```

1.8.2 inserted `'close_approval'` right after `'tc'` on that same line. 1.8.3 may also list `crm_spouse` and `crm_note_delete`. Keep those words. Only add the `.concat(typeof MSG_ACTIONS ...)` before `}; };`.

## 6. Tabs

In the script editor run **migrate190** once. It creates `MsgClients`, `MsgConnectors`, `MsgTemplates`, `MsgCampaigns`, `MsgRecipients`, `MsgLogs`, and `MsgSuppression` if they are missing, and it fills blank header cells only. If a header is already a different name, it stops and changes nothing.

Sent texts and emails are also written to `CRM_Notes`, so they show on the client’s existing notes list.

## 7. Deploy

**Deploy → Manage deployments → edit the existing web app → New version → Deploy.** Description: `Messaging 1.9.0`. Execute as Me. Anyone. The `/exec` URL stays the same. Do not edit `transactions/config.js`.

Ping must report `1.9.0` and `messaging`. Until that deploy, the website still opens Messages and Mail and does not save history.

## 8. Mail worker (optional, free plan only)

From `transactions/messaging-backend/relay`:

```bash
npx wrangler login
npx wrangler deploy
npx wrangler secret put RELAY_KEY
```

Stay on Workers Free. Do not enable Workers Paid. The worker speaks SMTP only on port 465 (implicit TLS) and port 587 (STARTTLS), through `cloudflare:sockets`. Port 25 is not used.

In Apps Script → Project Settings → Script properties:

- `MSG_RELAY_URL` = the workers.dev URL
- `MSG_RELAY_KEY` = the same secret

The script signs each request with HMAC-SHA256 of a timestamp plus the message. The key is not sent to the browser. If these two properties are empty, mailbox send returns `Mailbox sending is not configured. Use Open Mail on the phone.` Phone email still works.

## 9. Tonight’s check

Sign in, open CRM, open your own client.

1. **Text** opens Messages. Come back and tap **I sent it**. The line shows under Messages and as a note.
2. **Email** opens Mail the same way.
3. Build a text campaign for one group. Unknown and blank text consent count as yes. People with no mobile number, text consent No, or an opt-out / STOP are left out. Each text is filled from that contact and sent to that one number. Approve once, then Start.
4. Leave Twilio off. **Send test** uses your own Twilio account.
5. Leave Mailbox off until step 8. Then connect your own Gmail, Yahoo, iCloud, or Outlook app password and send the test to yourself.

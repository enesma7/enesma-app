# Put Messaging on the live script

Do this in the Google account that already owns Transaction Center. Do not make a second script, a second spreadsheet, or a second website. Agents keep using https://app.enesmarealty.com/transactions/ and the CRM tab.

## 1. Add the file

1. Open https://script.google.com and open the existing Transaction Center project.
2. Click **+** next to Files and choose **Script**. Name it `Messaging`.
3. Delete the placeholder and paste the entire file `transactions/messaging-backend/Messaging.gs` from this pull request. Save.

## 2. Let the existing router call it

In the function that already handles `doPost` (the same place `crmBoot` is dispatched), after the user is known and before the “unknown action” error, add:

```javascript
if (messagingOwns_(body.action)) {
  return messagingDispatch_(body.action, body, user);
}
```

Use the same success and error JSON you already return for CRM actions. `messagingDispatch_` returns the data object, or throws an Error with `.message` and `.code`.

`msgUnsubscribe` must run with no sign-in. Skip the sign-in check when `body.action === 'msgUnsubscribe'`.

In `ping`, add the feature names from `messagingFeatures_()` to the array you already return:

```javascript
features: features.concat(messagingFeatures_())
```

If a person’s role is stored as `userId` instead of `id`, that is already accepted.

## 3. Create the new tabs

1. In the script editor, choose the function **setupMessaging** and click **Run**.
2. Approve the consent screen if asked. This adds empty tabs (`MsgExtra`, `MsgConnectors`, `MsgTemplates`, `MsgCampaigns`, `MsgRecipients`, `MsgLogs`, `MsgSuppression`) and a 5-minute timer. It does not delete or rewrite client rows.
3. Read the log. It names the client tab it found. If that name is wrong, set script property `MSG_CLIENT_SHEET` to the real tab name and run `setupMessaging` again.
4. If the project is not bound to a spreadsheet, set script property `TC_SPREADSHEET_ID` to the existing Transaction Center spreadsheet id and run `setupMessaging` again.

The client tab must have a header row with columns the script can read: an id, an owner id (`ownerId` or `agentId`), a first name, and a phone or email. Groups and tags can be comma-separated. Run this only after you have looked at that header row.

## 4. Publish a new version of the same web app

1. **Deploy → Manage deployments**.
2. Edit the deployment whose URL is already in `transactions/config.js` (it ends in `/exec`).
3. **Version → New version**. Description: `Messaging`.
4. Keep **Execute as: Me** and **Who has access: Anyone**.
5. Deploy. The URL must not change. Do not edit `config.js`.

Until this deploy, the website still opens Messages and Mail on the phone, and it does not try to save history.

## 5. Optional mailbox plumbing

Connected mailboxes send through a private worker. Agents never see it. Phone mail keeps working if you skip this.

1. Create a free Cloudflare account. Stay on the Workers Free plan. Do not turn on Workers Paid.
2. From `transactions/messaging-backend/relay` run `npx wrangler login` and `npx wrangler deploy`.
3. Run `npx wrangler secret put RELAY_KEY` and paste a long random string.
4. In Apps Script, Project Settings → Script properties:
   - `MSG_RELAY_URL` = the workers.dev URL from the deploy
   - `MSG_RELAY_KEY` = the same string
5. Do not put that URL or key in the website.

Free plan limits: 100,000 requests a day, and outbound mail ports 465, 587, and 2525. Port 25 is blocked. Gmail, Yahoo, iCloud, and Outlook presets use 465 or 587. If Cloudflare refuses those ports on the free plan, leave the two properties blank. Agents still use Open Mail. Do not upgrade the plan.

## 6. Try it with your own phone and email

Sign in at https://app.enesmarealty.com/transactions/ and open CRM.

1. Open your own client. Use **Text**. The phone’s Messages app should open with the number and the text. Come back and tap **I sent it**. The line appears under Messages only after that tap.
2. Use **Email**. Your mail app should open. Tap **I sent it** only after you send it.
3. Set Text consent to Yes on two test contacts you own. Leave one as Unknown. Open **Messaging → New campaign**, choose Text and Phone, approve, then Start. Each Open Messages is one person. Confirm before the next one.
4. Twilio stays off. Turn it on only with your own Twilio SID, token, and number. **Send test** bills that Twilio account, so skip it if you do not want a charge. Bulk Twilio also asks you to tick **Registered** after you finish A2P inside Twilio.
5. Mailbox stays off until step 5. Then connect your own Gmail, Yahoo, iCloud, or Outlook address with an app password from that provider, and send the test to yourself.
6. On a client you do not own, Text and Email stay hidden. You can still read history.
7. Switches at the bottom of Connections (admin only) turn Phone, Campaigns, Twilio, or Mailbox off without touching the rest of the CRM.

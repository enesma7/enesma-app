# Email campaigns — paste into the live Transaction Center script

Do not create a second Apps Script project. Do not run `setup()`. Do not paste over `Code.gs`, `Crm.gs`, or `Cda.gs`. Replace the existing `Messaging.gs` with `transactions/messaging-backend/Messaging.gs` from this pull request. That file now keeps the plain-text body escaped, places an optional https image under the body and above the signature, and keeps a stored HTML signature from being escaped.

Nothing in this folder enrolls contacts or sends email until the three functions below are run by hand, after Enrique approves. Deploying the web app alone does not backfill and does not start the timer.

The website already shows Campaigns, Primary language, and the contact filter. Those screens call the new actions. Until this script is deployed they show “turns on after the script update.”

## 1. New file: CrmCampaignLogic

In the existing Transaction Center project: **+ → Script → name it CrmCampaignLogic**. Paste all of `transactions/crm-campaigns-logic.js`. Save.

That file only holds dates, the eight starter definitions, and the Holiday language rule. It does not read or write sheets.

## 2. New file: Campaigns

**+ → Script → name it Campaigns**. Paste all of `transactions/crm-campaigns-backend/Campaigns.gs`. Save.

`Campaigns.gs` adds its actions onto `CRM_ACTIONS`, so the existing CRM router picks them up. No `Code.gs` edit. It wraps `crmSaveClient`, `crmDeleteClient`, `crmImportCommit`, `crmBoot`, `crmGetClient`, `crmExport`, and the messaging opt-out save. Those wraps do not enroll anyone until step 4 has been run.

## 3. Deploy the web app

**Deploy → Manage deployments → edit the existing web app → New version → Deploy.**

Execute as **Me**. Who has access: **Anyone**. The `/exec` URL stays the same. Do not edit `transactions/config.js`.

Description: `Email campaigns`.

Ping should include `crm_campaigns`. The Campaigns page loads. Starter campaigns are not created yet, and no contact is enrolled.

## 4. Create the eight campaigns (no enrollment yet)

In the script editor, select **crmCampaignSeed** and run it once.

If the eight campaigns already exist, running it again does not duplicate them. It does refresh the Christmas and New Year emails on the Holidays starters to the approved copy and image addresses.

It creates these eight campaigns on every active agent and admin account, plus the same eight as brokerage templates:

- Holidays (English) — new contacts whose primary language is English or blank, approval required before each send
- Holidays (Spanish) — new contacts whose primary language is Spanish, approval required
- Open Houses (English) and Open Houses (Spanish) — manual only
- Nurturing Buyer (English), Nurturing Buyer (Spanish), Nurturing Seller (English), Nurturing Seller (Spanish) — manual only

Running it again does not create a second copy. It does not enroll existing contacts.

## 5. Backfill Holidays

Select **crmCampaignBackfill** and run it once.

For every contact who is not deleted and not opted out of email (`emailOptOut` or email consent `no`), it enrolls the Holidays campaign that matches primary language. A blank language is English. It does not enroll Open Houses or Nurturing. It does not put back someone who was already removed, including someone an opt-out already sealed.

Running it again adds nobody who already has a Holidays row. The log line is `Added N. Skipped opted-out …. Skipped deleted …. Already set ….`.

## 6. Turn on the timer

Select **crmCampaignInstallTrigger** and run it once.

It adds one time-driven trigger, `crmCampaignTick`, every 15 minutes. The trigger sends due drip and monthly steps from each agent’s connected mailbox, one person per email, no CC and no BCC. Holidays are queued for that agent’s approval instead of sending. Opted-out addresses, missing addresses, and bad addresses are skipped and not retried. A step that already sent is not sent again. Each run sends at most 40 emails, then stops so the script stays inside the 6 minute limit. The next 15 minute run continues the approved emails that are still waiting, without sending a row twice. A batch of about 640 finishes across those later runs.

**Send test** on a step emails only the address in the test box. The subject starts with `[TEST]`. It does not enroll a contact and it does not email anyone in the CRM. Each send is also written as a note on the contact (the mailbox send writes one, and the campaign name is written as well).

## What “live” means

After steps 3–6:

- A new contact from the form, CSV import, the CRM API, or a referral that saves through `crmSaveClient` is enrolled in Holidays (English) or Holidays (Spanish) from Primary language, unless the save explicitly clears campaigns or the person is opted out of email.
- Changing Primary language moves the contact from one Holidays campaign to the other.
- Opting out of email, or email consent `No`, removes the contact from every campaign. That wins over the Holidays default.
- Deleting a contact removes their enrollments.
- A drip can be set to stop on a reply (`crmCampaignOnReply`) or when status becomes Closed or Inactive. The eight starters ship with those switches off.
- An assistant can read `crmCampaignMembers` with `templateKey` `holidays_en`, `holidays_es`, `open_houses_en`, `open_houses_es`, `nurture_buyer_en`, `nurture_buyer_es`, `nurture_seller_en`, or `nurture_seller_es`. The same names are columns on CRM export and on `crmBoot` / `crmGetClient`.

## Do not

- Do not run `crmCampaignSeed`, `crmCampaignBackfill`, or `crmCampaignInstallTrigger` until Enrique approves this pull request.
- The website and the script are deployed separately. The website can ship first; the buttons stay quiet until the script is deployed.

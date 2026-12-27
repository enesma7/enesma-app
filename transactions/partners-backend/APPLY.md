# Preferred Partners — paste into the live Transaction Center script

Do not create a second Apps Script project. Do not run `setup()`. Do not paste over `Code.gs`.

**Do not deploy this file until Apple App Store and Google Play approve Agent Hub v1.0.**

## 1. New file: PreferredPartners

In the existing Transaction Center project: **+ → Script → name it PreferredPartners**. Paste all of `transactions/partners-backend/PreferredPartners.gs`. Save.

Place **PreferredPartners** after the other add-on files and **before `Perf`**. Perf must stay last.

The first `getPreferredPartners` call creates the `Preferred_Partners` tab on spreadsheet `1NYqdm4aPNcl2yVaMDMQJcoaxQLF2mCPfECBpCKReop4` and seeds the four starting partners when the tab is missing or empty.

## 2. Deploy later

When Agent Hub v1.0 is approved: **Deploy → Manage deployments → edit the existing web app → New version → Deploy.**

Execute as **Me**. Who has access: **Anyone**. The `/exec` URL stays the same.

Until that deploy, Transaction Center falls back to the four seeded partners.

# Buyer Listing Alerts — do not deploy yet

Platform v2 PRs stay unmerged until Apple App Store and Google Play approve Agent Hub v1.0. Do not paste these files into the live Transaction Center Apps Script project until that hold lifts. Do not run `listingAlertsInstallTrigger` until Enrique approves.

## 1. New file: ListingAlertsLogic

In the existing Transaction Center project: **+ → Script → name it ListingAlertsLogic**. Paste all of `transactions/listing-alerts-logic.js`. Save.

That file maps CRMLS IDX filters, builds locked agent URLs, and renders the email and SMS templates. It does not read or write sheets.

## 2. New file: ListingAlerts

**+ → Script → name it ListingAlerts**. Paste all of `transactions/listing-alerts-backend/ListingAlerts.gs`. Save.

Place the file after `Messaging.gs` and `Campaigns.gs`. `Perf.gs` stays last.

The file adds a `CRM_Listing_Alerts` tab the first time a Listing Alert action runs. It does not rewrite client rows.

## 3. Public unsubscribe

Add `listingAlertUnsubscribe` to `PUBLIC_ACTIONS` in `Code.gs` so the email Unsubscribe link works without sign-in.

## 4. Deploy the web app

**Deploy → Manage deployments → edit the existing web app → New version → Deploy.**

Execute as **Me**. Who has access: **Anyone**. The `/exec` URL stays the same.

Ping should include `crm_listing_alerts`.

## 5. Turn on the timer

Select **listingAlertsInstallTrigger** and run it once. `runListingAlertsBatch` then checks every 15 minutes. It skips paused and expired alerts, sends Instant alerts when new listings or price drops appear, and sends Daily / Every 3 Days / Weekly alerts in the `9:00 AM PT` or `5:00 PM PT` hour.

## Do not

- Do not deploy this script while the Platform v2 hold is in place.
- Email sends only through the agent's connected Email Connector. Text sends only through the agent's connected Twilio account.

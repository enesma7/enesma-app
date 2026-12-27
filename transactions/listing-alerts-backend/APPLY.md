# Buyer Listing Alerts — do not deploy yet

Platform v2 PRs stay unmerged until Apple App Store and Google Play approve Agent Hub v1.0. Do not paste these files into the live Transaction Center Apps Script project until that hold lifts. Do not run `listingAlertsInstallTrigger` until Enrique approves.

## 1. New file: ListingAlertsLogic

In the existing Transaction Center project: **+ → Script → name it ListingAlertsLogic**. Paste all of `transactions/listing-alerts-logic.js`. Save.

That file maps CRMLS IDX filters, builds locked agent URLs, and renders the email and SMS templates. It does not read or write sheets.

## 2. New file: ListingAlerts

**+ → Script → name it ListingAlerts**. Paste all of `transactions/listing-alerts-backend/ListingAlerts.gs`. Save.

Place the file after `Messaging.gs` and `Campaigns.gs`. `Perf.gs` stays last.

The file adds `CRM_Listing_Alerts`, `CRM_Listing_Favorites`, and `CRM_Listing_Alert_Notices` tabs the first time a Listing Alert action runs. It does not rewrite client rows. When a buyer hearts a listing, `recordListingFavorite` stores the favorite, writes the buyer timeline, and emails the agent from the connected Email Connector.

## 3. Public unsubscribe

Add `listingAlertUnsubscribe`, `recordListingFavorite`, `removeListingFavorite`, `trackListingAlertOpen`, `trackListingAlertClick`, and `listingAlertTwilioStatus` to `PUBLIC_ACTIONS` in `Code.gs` so the email Unsubscribe, Heart, open pixel, click, and Twilio delivery links work without sign-in. A buyer un-heart and an agent Remove both permanently delete the favorite row and do not send an agent alert.

## 4. Deploy the web app

**Deploy → Manage deployments → edit the existing web app → New version → Deploy.**

Execute as **Me**. Who has access: **Anyone**. The `/exec` URL stays the same.

Ping should include `crm_listing_alerts`.

## 5. Turn on the timer

Select **listingAlertsInstallTrigger** and run it once. `runListingAlertsBatch` then checks every 15 minutes. It skips paused and expired alerts, and it never repeats a listing whose MLS status and price are unchanged. It re-alerts when a previously sent listing changes status, including Coming Soon to Active or Back on Market after Pending / Under Contract, or when the price drops. Instant alerts send on each run. Daily / Every 3 Days / Weekly alerts send in the `9:00 AM PT` or `5:00 PM PT` hour.

## Do not

- Do not deploy this script while the Platform v2 hold is in place.
- Email sends only through the agent's connected Email Connector. Text sends only through the agent's connected Twilio account.

# Email Connector (Phase 2) — do not deploy yet

Platform v2 PRs stay unmerged until Apple App Store and Google Play approve Agent Hub v1.0. Do not paste these files into the live Apps Script projects until that hold lifts.

## Transaction Center

1. Add a new file **EmailConnector** after `Connections` (and after `GrokBotConnector` / `CalendarSync` if those are already installed) and **before `Perf`**.
2. Paste `EmailConnector.gs`.
3. `CDA_HOOK_SECRET` must already match E-Sign.
4. Deploy a new version of the existing web app. `ping` then lists `email_connector`.

## E-Sign

1. Add a new file **EmailConnect** after `GoogleConnect`.
2. Paste `EmailConnect.gs`.
3. Deploy a new version of the existing web app.

Existing Google OAuth sessions keep sending through Gmail. Yahoo, iCloud, Outlook, Hotmail, and MSN send through the same CRM mailbox relay already saved in Agent Hub → My Profile → Connections.

## Relay attachments

`transactions/messaging-backend/relay` accepts optional `attachments` (`[{name, mime, base64}]`) so E-Sign completion mail can carry PDFs. Deploy the Worker only after the hold lifts.

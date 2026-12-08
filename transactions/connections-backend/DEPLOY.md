# Deploy: Agent Hub Connections (do NOT merge/deploy until Enrique has done the "You must do" list)

## You must do yourself (Enrique)

1. **Google Cloud console → the OAuth client E-Sign already uses**
   * Project number `1094664310302`, client `1094664310302-8argucbvh7e3g3s79m0j2vl6bf214e0t.apps.googleusercontent.com`.
   * *Data access / Scopes* (`https://console.cloud.google.com/auth/scopes?project=1094664310302`): add `https://www.googleapis.com/auth/calendar.events` (keep `gmail.send`).
   * *Clients* (`https://console.cloud.google.com/auth/clients?project=1094664310302`) → the web client → Authorized redirect URIs: add `https://agent.enesmarealty.com/` (keep the existing E-Sign URI). JavaScript origins are not used (the code exchange happens in Apps Script).
   * *Library*: enable the Google Calendar API (`https://console.cloud.google.com/apis/library/calendar-json.googleapis.com?project=1094664310302`).
   * *Audience / publishing status*: `gmail.send` and `calendar.events` are sensitive scopes. If the app is **Testing**, Google expires refresh tokens after 7 days; for agents with other-domain addresses it must be **In production** (Google may require re-verification after adding a scope). Existing connections keep working for email meanwhile.
2. **Twilio**: nothing to set up for the brokerage. Each agent creates their own Twilio account (and registers their own A2P 10DLC / buys their own number) and links it in Hub → Connections. No `TWILIO_*` Script Properties are used any more; delete them if present.
3. **Cloudflare**: deployed already (free plan): `https://enesma-hub-connector.enesma.workers.dev`. No secrets. In the **Transaction Center** Script Properties set `HUB_MCP_URL = https://enesma-hub-connector.enesma.workers.dev/mcp`. To redeploy: `cd transactions/connections-backend/mcp-worker && WRANGLER_CACHE_DIR=/tmp/wrangler-cache npx wrangler deploy`.
4. Decide who may use the Grok Bot connector (everyone with a Hub login can generate a key for **their own data** only).

## Order (each is a new version of the existing deployment; roll back by deploying the previous version)

1. **Transaction Center project**: new files `Connections` then `GrokBotConnector`, after `Onboarding`, before `Perf`. `CONN_ENC_KEY` is generated on first use. Run `connPurgeMessageCopies` once from the Apps Script editor to clear message bodies stored before this change (tables are otherwise created on first use). Deploy → Manage deployments → new version of the existing web app.
   * Calendar sync: add `CalendarSync.gs` as a new file **after** `GrokBotConnector` and **before** `Perf`, then deploy a new version of the same web app. Do not run `setup()`. Optional Script Property `ESIGN_API_URL` (defaults to the E-Sign `/exec` URL already in `transactions/config.js`). `CDA_HOOK_SECRET` must already match E-Sign.
2. **E-Sign project**: new file `GoogleConnect` after `Onboarding`. New version of the existing deployment. `GoogleConnect` wraps `finishFiledEnvelope_` itself (uses the existing `TC_API_URL` and `CDA_HOOK_SECRET` properties, which E-Sign already has for CDA); nothing to edit by hand. Check that a `document.signed` event arrives after the first real completed envelope.
   * Calendar sync: paste the updated `GoogleConnect.gs` over the existing file (it now writes follow-ups to the connected account's primary calendar) and deploy a new version. No new OAuth scope. The Calendar API must be enabled on the same Google Cloud project (step 1 above).
3. **Hub** (`enesma-agent-hub` PR): merge → GitHub Pages. Needs steps 1–2 first, or the tab shows "not installed yet" rows.
4. **enesma-app** frontends (this PR: `transactions/`, `esign/`): merge after the Hub so the "Managed in Agent Hub" links land on a working tab.
5. Smoke test: sign in as a test agent → Connections → Connect Google (Gmail + Calendar boxes ticked) → Generate Grok Bot key → add the connector in Grok Bot → ask "list my newest leads".

## Rollback
Redeploy the previous Apps Script versions; the Hub tab hides rows it can't load. Revoke any issued keys by deleting the `AgentConn` rows with key `grokkey`. The Worker can be deleted in Cloudflare without affecting anything else.

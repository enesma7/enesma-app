# Deploy: Agent Hub Connections (do NOT merge/deploy until Enrique has done the "You must do" list)

## You must do yourself (Enrique)

1. **Google Cloud console → the OAuth client E-Sign already uses**
   * *Data access / Scopes*: add `https://www.googleapis.com/auth/calendar.events` (keep `gmail.send`).
   * *Clients → your web client → Authorized redirect URIs*: add `https://agent.enesmarealty.com/` (keep the existing E-Sign URI).
   * *Audience / publishing status*: `gmail.send` and `calendar.events` are sensitive scopes. If the app is **Testing**, Google expires refresh tokens after 7 days; for agents with other-domain addresses it must be **In production** (Google may require re-verification after adding a scope). Existing connections keep working for email meanwhile.
2. **Twilio** (once, for the brokerage): create/upgrade the ENESMA account, buy a number per agent when they ask, register A2P 10DLC. Put in the **Transaction Center** Script Properties: `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN` (optional `TWILIO_MESSAGING_SERVICE_SID`, `TWILIO_A2P_REGISTERED=1`). Never paste them anywhere else.
3. **Cloudflare** (free plan is fine): `cd transactions/connections-backend/mcp-worker && npx wrangler deploy`, then set Transaction Center Script Property `HUB_MCP_URL = https://<worker>.workers.dev/mcp`. (A custom domain such as `connect.enesmarealty.com` is nicer; optional.)
4. Decide who may use the Grok Bot connector (everyone with a Hub login can generate a key for **their own data** only).

## Order (each is a new version of the existing deployment; roll back by deploying the previous version)

1. **Transaction Center project**: new files `Connections` then `GrokBotConnector`, after `Onboarding`, before `Perf`. Run nothing manually (tables are created on first use). Deploy → Manage deployments → new version of the existing web app.
2. **E-Sign project**: new file `GoogleConnect` after `Onboarding`. New version of the existing deployment. `GoogleConnect` wraps `finishFiledEnvelope_` itself (uses the existing `TC_API_URL` and `CDA_HOOK_SECRET` properties, which E-Sign already has for CDA); nothing to edit by hand. Check that a `document.signed` event arrives after the first real completed envelope.
3. **Hub** (`enesma-agent-hub` PR): merge → GitHub Pages. Needs steps 1–2 first, or the tab shows "not installed yet" rows.
4. **enesma-app** frontends (this PR: `transactions/`, `esign/`): merge after the Hub so the "Managed in Agent Hub" links land on a working tab.
5. Smoke test: sign in as a test agent → Connections → Connect Google (Gmail + Calendar boxes ticked) → Generate Grok Bot key → add the connector in Grok Bot → ask "list my newest leads".

## Rollback
Redeploy the previous Apps Script versions; the Hub tab hides rows it can't load. Revoke any issued keys by deleting the `AgentConn` rows with key `grokkey`. The Worker can be deleted in Cloudflare without affecting anything else.

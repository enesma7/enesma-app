# Agent Hub · Connections (Transaction Center + E-Sign add-ons)

One place per agent — **Agent Hub → My Profile → Connections** — for every account the ENESMA tools use. Each tool shows the account read-only (lock icon, "Managed in Agent Hub, then Connections") and never has its own connect / disconnect / change-account control.

| File | Project | What it does |
|---|---|---|
| `Connections.gs` | Transaction Center | Phase 1: `AgentConn` sheet, `connList`, CRM mailbox + calendar-feed controls for the Hub, each agent's own Twilio account (validate, pick number, test text, disconnect), message-copy scrub, Grok Bot setup mark + setup-script link, `connRevokeAll_`, offboarding hooks. |
| `GrokBotConnector.gs` | Transaction Center | Phase 2: per-agent API key, `hubApi` (11 scoped tools), optional signed webhook, event hooks. |
| `mcp-worker/` | Cloudflare Worker | Tiny MCP / JSON adapter in front of `hubApi` (Apps Script cannot read an `Authorization` header). Holds no secrets. |
| `../../esign/connections-backend/GoogleConnect.gs` | E-Sign | One Google connection = `gmail.send` + `calendar.events`; Hub return URL; Google-side revoke; `document.signed` notify. |
| `test/` + `*.test.js` | – | Real-source Apps Script tests, MCP tests, and two headless-Chrome end-to-end runs that also write the review screenshots. |

## How each tool connected before → now

| Tool / account | Before | Now |
|---|---|---|
| Google email (E-Sign sends from the agent's Gmail) | Button on the E-Sign connect + profile pages (`gmailStart`, return to `/esign/`) | Hub → Connections → **Connect Google**. E-Sign page is read-only. Same OAuth client and refresh token store (E-Sign Script Properties `GMAIL_<userId>`). |
| Google Calendar | not connected anywhere | Same Google consent adds `calendar.events`. CRM follow-ups sync to the **primary** calendar of that Google account (create, update, done, delete, and existing open follow-ups). The account must match the agent's ENESMA login. The private ICS feed stays a separate subscription. |
| CRM mailbox (app password through the ENESMA relay) | Form on the Transaction Center Connections page | Form in the Hub row, same `msgSaveConnector` code path; TC page is read-only. |
| CRM calendar feed (ICS link) | Modal on the CRM Calendar card | Hub row (`Turn on / New link / Turn off`, link shown once). TC card is read-only. |
| Texting (Twilio) | Each agent pasted their **own** Twilio SID / token / number into the CRM | Still their **own** account, now entered in Hub → Connections: Account SID + Auth Token (validated against Twilio, token masked afterwards) → pick a number from *their* account → **Connect**. **Send test text** goes to the agent's own phone only. No brokerage Twilio, no request, no assignment. The CRM form is closed (`msgSaveConnector` for Twilio → `FORBIDDEN`). |
| Grok Bot | Onboarding setup script only | Hub row: setup-script link, "Mark as set up", **Generate Grok Bot key**, connector address, optional webhook. |
| Phone apps / native Phone Text | Use the device's own SMS app, no connection UI | Unchanged; there was nothing to lock. |

## Grok Bot connector (phase 2)

* **Key**: `ehk_GK<14>_<40>`, one per agent, shown **once**; only an HMAC hash is stored. Regenerate replaces (old dies at once). Disconnect, offboarding and a disabled account revoke it. 60 calls/minute/key. Last-used time drives the row's "Connected".
* **Endpoint**: Cloudflare Worker `https://<worker>/mcp` (MCP streamable-HTTP, stateless JSON-RPC, `Authorization: Bearer ehk_…`) and `POST /v1/call {tool,args}`. The Worker forwards the key in a POST body to Apps Script `hubApi`, which does all auth + scoping.
* **Tools** (own data only, no delete, no send): `get_profile`, `update_profile` (text fields; name/DRE locked), `list_transactions`, `get_transaction` (dates, price, status — no free-text notes), `list_leads`, `get_lead`, `add_lead_note`, `update_lead_status`, `add_followup`, `complete_followup`, `list_calendar`.
* **Webhook** (optional): agent pastes a public `https://` URL (no localhost / private IPs / `.internal`). Events `lead.created`, `document.signed`, `transaction.status_changed`. Header `X-ENESMA-Signature: sha256=<hex HMAC-SHA256(secret, timestamp + "." + body)>` and `X-ENESMA-Timestamp`. Secret `whsec_…` shown once, stored sealed.
* **Unverified**: how Grok Bot's *Add custom connector* screen and routine webhooks look. The Hub labels those steps "unverified" and invents no click-paths.

## Security notes

* Secrets stay in Apps Script (Google client secret, Google refresh tokens, key hashes, webhook secrets sealed with `msgSeal_`). An agent's Twilio Auth Token is sealed per agent with `CONN_ENC_KEY` (Script Property, generated on first use, never logged or returned) in that agent's own `MsgConnectors` row. The browser only ever receives status; the API key and webhook secret are shown once and held in page memory only.
* Every `hubApi` tool resolves the user from the key and filters by that user id; another agent's lead / transaction / follow-up returns *not found* (tests cover read and write).
* A Hub login token is **not** an API key and an API key is **not** a login (`hubApi` is the only action a key can call).
* OAuth: fixed redirect allow-list, single-use `state`, wrong Google account refused, `gmail.send` mandatory, no `gmail.readonly` (restricted scope) requested.
* Offboarding (`obOffboard` / `obCancel` wrappers + E-Sign `obRevokeGmail`): mailbox, Twilio credentials, feed token, key, webhook cleared; Google token revoked **at Google**. Test-agent offboarding is a dry run.
* `enesma7@gmail.com` stays blocked as a business sender.

## No brokerage accounts, no message copies

* Every connection is the agent's own: Google (own Gmail + calendar), CRM mailbox (own app password), calendar feed (own link), Twilio (own account + number), Grok Bot (own key). Not connected → the tool shows the lock "Managed in Agent Hub, then Connections" and does not send. The only brokerage-owned piece is the Google OAuth app (client ID / secret) and the Cloudflare adapter.
* E-Sign's script-owner mailbox fallback is closed (`GMAIL_REQUIRED` forced on by `GoogleConnect.gs`). System notices such as sign-in codes remain outside Connections.
* ENESMA stores only Transaction Center data, compliance documents and e-sign envelopes. Email/text bodies, inbox contents, Twilio message logs and calendar events stay in the agent's own accounts: `MsgLogs`, finished `MsgRecipients` / `MsgCampaigns` and CRM activity notes keep metadata only (who, when, channel, status). Run `connPurgeMessageCopies()` once (Apps Script editor) to clear copies stored before this change. The Worker has no storage and no logging.

## Known limits

* `lead.created` fires for leads saved through `crmSaveClient`; bulk import and other write paths do not emit it yet.
* `document.signed` depends on the E-Sign wrapper of `finishFiledEnvelope_` (see esign DEPLOY).
* `esign/onboarding.js` (offboarding confirmation text) belongs to the onboarding work and was not touched; it does not yet mention Hub connections.

## Tests

```
node transactions/connections-backend/connections.test.js          # TC + E-Sign real sources, in memory
node transactions/connections-backend/mcp-worker/mcp.test.mjs
node transactions/connections-backend/test/hub-e2e.js              # real Hub in Chrome, writes screenshots to $SHOTS
node transactions/connections-backend/test/lock-e2e.js             # read-only tool pages in Chrome
node transactions/messaging.test.js
```
The first, third and fourth need the Apps Script sources (`Code.gs` …) that live in the Apps Script projects, not in this repo; set `TC_BACKEND_DIR`, `ONBOARDING_GS`, `ESIGN_BACKEND_DIR`, `ESIGN_ONBOARDING_GS`, `ROSTER_GS` (and `HUB_DIR` for the Hub checkout). They skip with exit 0 when the sources are missing.

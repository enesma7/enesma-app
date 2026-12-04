# Welcome email 1.10.2 — replace the Onboarding file in the live TC project

Do not create a second Apps Script project. Do not change the web app `/exec` URL.
Do **not** change the Agent Bot Setup Script Google Doc to “anyone with the link.”
General access must stay **Restricted**.

Live source to paste: `/workspace/onboarding-build/deploy/TC-Onboarding.gs`
(same text as `transactions/onboarding-backend/Onboarding.gs` in enesma7/enesma-app#66)

## 1. Transaction Center

1. Open the existing Transaction Center Apps Script project (deployment `AKfycbzYtmzY…Gp4ba`).
2. Open the existing script file **Onboarding** (after `RosterPublic`, before `Perf`).
3. Replace its entire contents with `TC-Onboarding.gs`. Save.
4. Deploy → Manage deployments → pencil on the **existing** web app → Version: **New version** → Deploy. The URL must not change.
5. Verify: `curl -sL $TC --data '{"action":"ping"}'` → `"version":"1.10.2"` and `"onboarding"` still in features.

No new script file. No new trigger. Drive and UrlFetchApp are already used; this version calls Drive API `permissions.create` with `sendNotificationEmail=false` (Advanced Drive service if enabled, otherwise `UrlFetchApp` + `ScriptApp.getOAuthToken()`). If Google prompts for a scope, approve it, then deploy a new version.

## 2. What this version does

- Welcome email header uses the official black wordmark at `https://app.enesmarealty.com/hub/assets/logo-black.png` (same folder as the red logo). Other onboarding emails are unchanged.
- The DRE eLicensing section is short and step-by-step: a one-line intro, the Open DRE eLicensing button (no helper caption), five brief steps, and the closing line “Once you submit, your responsible broker will certify your transfer request.”
- Getting started now starts with “1. Set up your Agent Hub password”: a Set Up Your Password button to https://agent.enesmarealty.com (the Hub has no forgot-password deep link) and short steps that use the Hub’s real sign-in labels. A Tutorials section heading, styled like Getting started with the same gold underline, sits after the password steps and above the tutorial and setup-script buttons. Red buttons, the gold button, the gold section underlines, and the card’s top accent use the official ENESMA gradients from the Hub tokens (`linear-gradient(90deg, #EF0207, #9A0007)` and `linear-gradient(90deg, #EAD59E, #D5BE87)`), with the solid brand colors as the Outlook fallback. The platforms line is “Use the same email and password on every ENESMA platform:” with the five title-only links.
- The platforms list under the sign-in sentence has all five titles as clickable links (Agent Hub, Transaction Center, E-Sign, Phone apps, Policies & Procedures Manual) with no visible website addresses.
- Welcome email (sent after Confirm DRE): Getting started buttons for the Agent Hub tutorial and the Grok Bot Setup Script; DRE eLicensing steps with a button to https://secure.dre.ca.gov/elicensing/.
- Right before that email, a **real** onboarding shares the setup script doc (`19qnQwOY504PD5qZ7jR0-Z2Ie8FYBzVIZjpOIBkIX_Eo`) as **Viewer** with the agent’s email, with **no** Google notification. Test onboardings never share, even with the owner address.
- Offboarding removes that Viewer access (current and, on login-email change, the previous address is transferred then later removed).
- Frontend PRs are not required; this is backend-only.

## 3. How to verify without mailing a real agent

Use **Test agent** on https://app.enesmarealty.com/esign/#/onboarding. That path emails only `enrique@enesmabroker.com` and must **not** share the setup script. Or render `obWelcomeHtml_` in the Apps Script editor against a dummy file (do not `MailApp.sendEmail` to an outside address).

## Rollback

Manage deployments → pencil → previous version → Deploy (same URL). Then restore the previous Onboarding.gs text if you also want the file to match.

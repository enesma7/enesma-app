# Onboarding 1.11: broker terms up front, one packet right after the intake

**Versions:** Transaction Center **1.11.0** (`Onboarding` file) · E-Sign **1.5.0** (`Onboarding` file) · front end `esign/onboarding.js` (`?v=2`).

## What changed
- **Start Onboarding** (broker) asks for everything up front.
  - Required: the agent's **DRE license #**, which must be exactly 8 digits with leading zeros kept. It comes with a live link to the DRE public lookup and an "I verified this license" checkbox, which is required for real onboardings.
  - Also required: **Split %**, **Annual cap** and **Effective date**.
  - Optional: **Team** (the Transaction Center Teams list, default "None / No team", plus "+ Add a team…"), **Referred by** (an agent plus the $750/$1,500 credit) and **Notes**.
- **Agent:** gets one email (set password → complete intake → sign). When they submit the intake, E-Sign builds **one envelope** right away: C.A.R. ICA (Onboarding template), Exhibit B, P&P acknowledgment and IRS W-9.
  - Every tab is placed, and the broker's terms are pre-filled.
  - **Review & sign now** appears on the same screen, and the signing email goes out as a backup.
  - The agent signs first and the broker countersigns.
- **Referral:** if the broker left Referred by blank, the intake shows an optional "Who referred you?" field. The answer is saved on the record (`agentReferral`), shown to the broker, and not printed in the agreement.
- **Edits:** split, cap, team, referral, effective date, DRE# and notes stay editable until the agent signs.
  - A change rebuilds the packet, and the agent gets "Updated: …".
  - The old unsigned packet is **deleted**.
  - Once the agent signs, the terms are locked. Notes stay editable.
- **Auto-delete:** a canceled, voided or replaced onboarding packet that **nobody signed** is deleted. That covers the envelope and recipient rows, the PDF, signature images and its Drive packet folder.
  - One audit line is kept: `ob_packet_deleted` (envelope id, agent, canceled date, reason).
  - Signed or completed packets are never deleted.
  - Existing canceled packets are **not** touched. Count them with the read-only `obCountCanceledPackets`.
- **After signing:** the agent sees the welcome screen and then an optional **Connect your accounts** step.
  - "Connect now" opens https://agent.enesmarealty.com/#/connections. If that route isn't live yet, the Hub home opens.
  - "Skip for now" closes the step.
  - The step only contains links: the signature is already saved and the terms lock has already fired.

## Deploy (in this order, back to back)
1. **E-Sign → Templates:** make sure an **Onboarding** template named "ICA …" exists, built from the C.A.R. Independent Contractor Agreement.
   - It needs the signer roles **Broker** and **Associate-Licensee**.
   - Text fields labeled `@agent.fullName`, `@agent.dre`, … are stamped automatically.
   - A real Start is refused until this template exists (test onboardings work without it).
2. **Transaction Center** Apps Script:
   - Replace the `Onboarding` file with `transactions/onboarding-backend/Onboarding.gs`.
   - Then go to Deploy → Manage deployments → edit the existing web app → **New version** (same /exec URL).
   - Optional: in the `AgentFile` sheet, type the headers `agentReferral` and `agentSignedAt` in the two columns after `updatedAt`. The script writes those columns either way.
3. **E-Sign** Apps Script:
   - Replace the `Onboarding` file (last in the list, after Code, Seal, Forge) with `esign/onboarding-backend/Onboarding.gs`.
   - Then go to Deploy → Manage deployments → **New version** of the existing deployment.
4. **Front end:** merge this PR into `main`. GitHub Pages publishes `esign/onboarding.js`, `esign/onboarding.css` and `esign/index.html` in about a minute.
5. **Count existing canceled packets (read-only):** in the E-Sign editor, run `obCountCanceledPackets` and open the log. It deletes nothing.

Both scripts already use CacheService, UrlFetch, triggers and Drive. **Exception — Transaction Center needs the Google Docs scope** (see below).

### Transaction Center: add the `documents` OAuth scope (required for Exhibit B)
Exhibit B is filled with `DocumentApp` (`obFillExhibitB_`). The TC manifest lists explicit `oauthScopes` without `https://www.googleapis.com/auth/documents`, so `DocumentApp.openById` throws, `DriveApp.makeCopy` leaves an unfilled "Exhibit B – …" copy in the agent's Agreements folder, and packet prep shows "Something went wrong". With this fix the error reads "Exhibit B could not be filled: … not authorized to edit Google Docs …" (code `SETUP`) until the scope is in place.
1. TC Apps Script → Project Settings → check **Show "appsscript.json" manifest file in editor**.
2. Open `appsscript.json` and **add** `"https://www.googleapis.com/auth/documents"` to `oauthScopes`. Keep every scope already there (do not paste over the live list). Also make sure `"https://www.googleapis.com/auth/script.external_request"` is present, because `UrlFetchApp` is used (Messaging, setup-script sharing). Save.
3. Re-authorize as the owner (enrique@enesmabroker.com): Google shows an authorization prompt for the new Google Docs permission when you next run a function in the editor or deploy; approve it.
4. Deploy → Manage deployments → edit the existing web app → **New version** (same /exec URL). The web app runs as the deployer, so the new scope only takes effect after steps 3–4.
5. Unfilled Exhibit B copies from failed attempts can be trashed by the owner; the next Build & send makes a fresh filled copy (`refill: true`).

## Tests
- `node esign/onboarding.test.js`: static contract checks in the repo.
- End-to-end (GAS mock with the real .gs sources, plus Chrome) on the build box: `backend.test.js` and `ui.test.js`.

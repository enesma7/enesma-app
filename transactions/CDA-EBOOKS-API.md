# CDA API (1.7.1) — POST {action, token, ...}

Transaction Center calls these actions on `TC_CONFIG.API_URL`. Apps Script 1.7.1 implements them. The browser renders the CDA PDF and creates the E-Sign envelope itself, then tells Transaction Center the envelope id.

| action | who | body | returns |
|---|---|---|---|
| cdaLookupAgent | session + file access | txnId, userId | `{ agent: { id, name, splitPct, capAmount } }` plus address/mailTo only if that agent is the file owner or already a CDA payee |
| cdaGet | agent/TC/admin with txn access (read) | txnId | {cda, executed, versions[], header(locked), suggested[], adminFee, agents[{id,name,splitPct,capAmount}], escrowCheck, lineKinds, eBooksKinds} |
| cdaSaveDraft | same | txnId, lines[] | {cda} (409 if latest is sent/executed → use cdaRevise) |
| cdaMarkSent | same | txnId, envelopeId, allowMismatch? | {cda status:'sent'} |
| cdaOnSigned | owner/admin | txnId, envelopeId, base64 (PDF), name? | {cda executed, docId, itemStatus, queued} |
| cdaSignedHook | public, HMAC | txnId, envelopeId, ts(ms), sig, base64, name? | same |
| cdaRevise | txn access | txnId, reason | {cda new draft version+1} |
| setAgentSplit | admin | userId, splitPct, capAmount?, capNote? | split row |
| createUser | admin | + splitPct?, capAmount?, capNote? | (onboarding invite Split field) |
| ebCdaPending | owner | – | {pending[]} |
| ebCdaDecide | owner | ids[], decision approve\|reject, date? | {approved, rejected} |
| ebDeposits | owner | – | {pending[], registered[]} |
| ebConfirmEscrowCheck | owner | txnId, date, checkNumber, amount | {escrowCheck{expected,difference,match}} |
| ebSaveAgentProfile | owner | profile{…, capAmount, capNote} | existing + cap |

**Line** `{kind, amount, name?, agentId?, vendorId?, pct?, note?}`; kinds: brokerage, primary, co_list, co_buyer, referral_inhouse (agentId required), referral_outside, tc_fee, admin_fee (auto $200 if omitted), other, credit.
Only brokerage + primary/co_list/co_buyer/referral_inhouse reach E-Books.

**Header (locked):** address, price, commission, commissionType, totalGross, escrowNumber/Company/Officer/Email, agentId/Name, side, type.

**Statuses:** draft → sent → executed → superseded (older executed) ; sent → void on revise.

**importKey:** `cda:<txnId>:brokerage`, `cda:<txnId>:agent:<userId>`; pending ops add|update|remove; approve updates existing entry in place.

**Frontend flow:** checklist item P_CDA_COMMISSION_DISBURSEMENT_ → "CDA" button → popup (cdaGet, prefill suggested) → Save (cdaSaveDraft) → Send for E-Sign sends immediately. There is no signer form. The envelope uses the agent email on the file or user profile and the owner email on file, agent first and broker second (`orderMode: "sequential"`). If either email is missing, the popup shows one error and does not send. Then cdaMarkSent. On completion the owner session calls cdaOnSigned with the final PDF. "Revise CDA" → cdaRevise(reason) → edit → resend.
My E-Books commission `basis`: cda | paid | cda_pending | split | pending.

HMAC (v1.8.0): web-safe base64 HMAC-SHA256(CDA_HOOK_SECRET, `${txnId}|${envelopeId}|${ts}|${sha256hex(pdfBytes)}`). Reused (envelopeId, ts) pairs are rejected. Older signatures that omit the PDF hash are no longer accepted.

Legacy note (replaced): base64url(no pad) HMAC-SHA256(CDA_HOOK_SECRET, `${txnId}|${envelopeId}|${ts}`).

## Frontend notes (this repo)

- Checklist codes that open the popup: `P_CDA_COMMISSION_DISBURSEMENT_` and `CDA` (lease and referral files). Button label is **CDA** until a draft, sent, or executed version exists, then **Revise CDA**.
- Locked header fields are not inputs. Editable amounts and the PDF money fields use US dollars with a `$` and two decimals (`$11,320.00`).
- The popup does **not** use a “subtract admin, then split” suggestion. Brokerage is the broker percent of the **full** `totalGross`. Primary agent is the agent percent of the full gross **minus** the **$200** compliance fee. Added co-agent, referral, TC, other, and credit amounts also reduce the primary agent so the lines stay equal to total gross. Example, gross `$12,800.00` at 90/10: brokerage `$1,280.00`, agent `$11,320.00`, compliance fee `$200.00`. Server `suggested` amounts that use the old formula are replaced on an editable CDA. The example-split explanation is not shown in the popup.
- Save and send are refused unless the lines equal locked total gross. There is no mismatch override.
- Brokerage **Mail to** defaults to `8311 Haven Ave #150, Rancho Cucamonga, CA 91730`. Primary, co-list, co-buyer, and in-house referral mail-to use that agent’s W-9 address when `agents[].address` (or `w9Address` / `mailingAddress`) is present, and stay blank when it is not. Outside referral and other are not given the office address.
- Compliance Fee starts at `adminFee` from `cdaGet` (default 200) when the line is omitted. The signed line amount is what E-Books queues. Payee is ENESMA Realty. Mail to is the office address `8311 Haven Ave #150, Rancho Cucamonga, CA 91730` unless a real mailing address is already stored. The standard per-transaction fee description is not shown.
- Referral is one line: **Outside** (`referral_outside`) or **In-house** (`referral_inhouse` + `agentId`). Co-listing and co-buyer lines use the same agent list.
- The filled PDF is `forms/cda.pdf`. Amount fields are written as `$1,280.00`. AcroForm fields are the existing six rows (`payee1` brokerage, `agent` primary, `tc_fee`, `admin_fee`, `referral`, `other`). Co-list, co-buyer, other, and credit amounts are itemized in the popup and combined onto the PDF **Other** row. E-Books uses the structured lines, not that combined row. Signature widgets are left blank; E-Sign places agent signature then owner signature (`orderMode: "sequential"`).
- E-Sign URL is `TC_CONFIG.ESIGN_API_URL`. The Transaction Center session calls `loginWithToken`, then `createEnvelope`, then `cdaMarkSent`. When the owner opens a sent CDA and the envelope is `completed`, the owner session calls `getEnvelopePdf` and `cdaOnSigned`. Until an E-Sign hook exists, that owner post is how the signed PDF lands on the checklist.
- `ebCdaPending` / `ebCdaDecide` are the owner approval queue on the E-Books ledger, one batch per closed and archived file. Open files do not show pending amounts. Approving records the batch on the file’s actual escrow closing date (`closedAt` after the file is Closed and archived). It does not ask for a deposit date and does not use the estimated close date. If `closedAt` is missing, those rows stay pending and the response includes `missingCloseDate`. Commission Income is the full gross commission: the brokerage amount plus every ENESMA agent commission in the batch, under import key `cda:<txnId>:brokerage`. The Compliance Fee income row is the signed CDA compliance fee line, under its existing category and import key `cda:<txnId>:admin_fee`. Agent payout expenses stay `Agent Commission` (lookups also accept the legacy name `Agent Commission Payouts`), payee type agent, linked to the agent user id for 1099-NEC. `awaiting_deposit` remains only for legacy income rows. Loading the ledger or the approval queue posts those legacy rows the same way, dated `closedAt`, marks them approved, and sets `entryId`. Repeating that load does not add a second income row. TC fee, outside referral, other, and credit never enter that queue. Intake-% import stays for files with no signed CDA. My E-Books uses `basis: "cda_pending"` until the owner approves, then `basis: "cda"`, and still shows only that agent’s own commission.
- Onboarding invite (E-Sign) and Transaction Center **Add user** send `splitPct`, `capAmount`, and `capNote` on `createUser`. The invite form defaults Split % to **90**. Cap stays blank. Payees → Edit agent saves cap through `ebSaveAgentProfile`. User → Edit saves through `setAgentSplit`.
- `ebDeposits` lists owner deposit cards. `pending` is each Closed file with an executed CDA and no stored deposit date. `registered` is the recent files that already have a deposit date. Each row includes the address parts, `closedAt`, and `expected`, the amount payable to ENESMA Realty: brokerage plus the compliance fee plus any other CDA line payable to ENESMA Realty. Agent splits are not part of that check.
- `ebConfirmEscrowCheck` asks for the date the broker commission check was deposited (`depositDate`). The amount is compared with the amount payable to ENESMA Realty on the signed CDA, not the CDA total gross. A match stores the deposit, does not add a second income row, and updates the already posted Commission Income and Compliance Fee dates to that deposit date. A mismatch stores the comparison and does not change income dates. Confirming again does not add a second row. Legacy `awaiting_deposit` income rows, if any remain, are posted on `closedAt` through the same import keys before those dates are updated. The Broker Commission Check card is no longer on the transaction checklist. Owner registration lives on the E-Books Deposits tab.
- Demo mode (`?demo=1`) implements the same actions in `mock.js`. It does not call live E-Sign; Send records a demo envelope and the owner can post a demo signed PDF through `cdaOnSigned`.


## Agent roster (1.8.0)

`cdaGet.agents` is `{ id, name }` only. Split, cap, and mailing address for the file’s agent and existing CDA payees are in `agentDetails` / `fileAgent`. Use `cdaLookupAgent` when the user picks another payee: it returns split/cap, and address only if that person is already on this file’s CDA.

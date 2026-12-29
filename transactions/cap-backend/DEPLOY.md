# Calendar-year cap — add Cap.gs (do not deploy from this pull request)

Do not create a second Apps Script project. Do not change the web app `/exec` URL.
Do not paste over `Code.gs`, `Cda.gs`, `EBooks.gs`, `AgentSplit.gs`, or `Onboarding.gs` except the Onboarding file named below.

The live Transaction Center keeps working with the current frontend if only the frontend is published: the new checkbox is ignored until the backend files below are deployed. Deploy the backend before relying on proration.

## Order

1. Replace the existing script file **Onboarding** with `transactions/onboarding-backend/Onboarding.gs` from this pull request (version 1.13.23). This stores Prorate Cap on the onboarding file. It still writes `capAmount` the way the current live frontend expects.
2. Add a **new** script file named **Cap**. Paste `transactions/cap-backend/Cap.gs`. Place it after Onboarding and AgentSplit, and before Perf. Perf stays last.
3. Deploy → Manage deployments → pencil on the existing web app → New version → Deploy. The URL must not change.
4. Verify: `GET` the `/exec` URL returns the Transaction Center API banner. An admin `obStart` with Prorate Cap unchecked stores the entered cap. Checked, a July effective date on 10000 stores first-year 5000 and annual 10000.

No new trigger. Existing agents are not rewritten.

## Rollback

Manage deployments → previous version. Then remove the Cap file and restore the previous Onboarding text if you also want the source to match.

# Personal / Brokerage CRM — paste into the live Transaction Center script

Do not create a second Apps Script project. Do not run `setup()`. Do not paste over `Code.gs`, `Crm.gs`, or `Cda.gs`.

## 1. New file: CrmWorkspace

In the existing Transaction Center project: **+ → Script → name it CrmWorkspace**. Paste all of `transactions/crm-workspace-backend/CrmWorkspace.gs`. Save.

Place the file **after** `Crm.gs` and `Messaging.gs`. `Perf.gs` stays last.

The file adds a `workspace` column on the CRM tabs the first time a CRM action runs. Blank stays Personal. `office` is Brokerage → Office Roster. `recruiting` is Brokerage → Recruiting. It does not rewrite existing client rows.

## 2. Replace Campaigns and Messaging if those files changed

Paste `transactions/crm-campaigns-backend/Campaigns.gs` over the existing Campaigns file.
Paste `transactions/messaging-backend/Messaging.gs` over the existing Messaging file.

Those updates keep campaign enrollment and bulk outreach inside Office Roster or Recruiting. `CrmWorkspace.gs` still refuses Brokerage access for non-admins if those files are not updated yet.

## 3. Deploy the web app

**Deploy → Manage deployments → edit the existing web app → New version → Deploy.**

Execute as **Me**. Who has access: **Anyone**. The `/exec` URL stays the same.

Ping should include `crm_workspace`. The Personal / Brokerage switch appears for admins only. Inside Brokerage, Office Roster and Recruiting stay separate.

## Do not

- Do not give agents the Brokerage switch. The script refuses Office Roster and Recruiting reads and writes unless the signed-in user is an admin.
- The website and the script are deployed separately. Until this script is deployed, the switch stays hidden.

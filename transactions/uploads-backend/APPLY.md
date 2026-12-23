# Large file uploads — paste into the live Transaction Center script

Do not create a second Apps Script project. Do not run `setup()`. Do not paste over `Code.gs`, `Crm.gs`, `Cda.gs`, `Messaging.gs`, or `Perf.gs`.

The website can ship first. Until this script is deployed, ping does not include `large_upload` and the browser keeps the current 20 MB path.

## 1. New file: Uploads

In the existing Transaction Center project: **+ → Script → name it Uploads**. Paste all of `transactions/uploads-backend/Uploads.gs`. Save.

Place **Uploads** after the other add-on files (`Onboarding`, `Connections`, `GrokBotConnector`, `CalendarSync`, …) and **before `Perf`**. Perf must stay last.

This file adds `uploadBegin`, `uploadChunk`, `uploadFinish`, `uploadAbort`, and `getFileChunk`. It wraps `ping`, `upload`, and `getFile`. No `Code.gs` edit.

Drive and UrlFetchApp are already used by this project. If Google asks for a Drive scope, approve it.

## 2. Deploy

**Deploy → Manage deployments → edit the existing web app → New version → Deploy.**

Execute as **Me**. Who has access: **Anyone**. The `/exec` URL stays the same. Do not edit `transactions/config.js`.

Description: `Large file uploads`.

Ping must include `large_upload`. After that, agents can upload PDF packages up to 150 MB. Files over 20 MB open through chunked download.

## Rollback

Manage deployments → pencil → previous version → Deploy (same URL). Then remove the Uploads file if you also want the project to match.

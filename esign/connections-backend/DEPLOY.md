# E-Sign: GoogleConnect.gs (Agent Hub Connections)

1. Apps Script (E-Sign project) → add a new file **GoogleConnect** after `Code`, `Seal`, `Forge`, `Onboarding`. Paste `GoogleConnect.gs`. Nothing else is edited.
2. Script Properties (optional): `GOOGLE_HUB_REDIRECT_URI` (default `https://agent.enesmarealty.com/`).
3. Google Cloud console: see `transactions/connections-backend/DEPLOY.md` (calendar.events scope + the Hub redirect URI).
4. Deploy → Manage deployments → **New version** of the existing web app (same URL). Roll back by redeploying the previous version. When `GoogleConnect.gs` changes (including CRM follow-up sync to the connected account's primary calendar), paste the updated file over the existing one and deploy a new version. No new OAuth scope.
5. Hosted pages in this PR (`esign/app.js`, `app.css`, `index.html`) show the Google account read-only; the OAuth return page code was removed there (the Hub handles the return).

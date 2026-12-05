# Transaction Center Onboarding 1.13.6 — middle name and suffix

Do not edit `Code.gs`. Do not create a second Apps Script project. Do not change the web app `/exec` URL.

E-Sign does not change. Leave E-Sign `Onboarding.gs` at **1.7.2**. Do not deploy E-Sign for this.

The paste source is `1.13.6-middle-name-suffix.gs` in this folder (the same functions as `Onboarding.gs` at 1.13.6).

## Apply

1. Open the existing Transaction Center Apps Script project.
2. Open the existing script file **Onboarding** (after `RosterPublic`, before `Perf`).
3. Set the version line to `TC.VERSION = '1.13.6';`
4. **Add** these functions next to `obName_` / `obShortName_` (they are new):
   - `obSuffix_`
   - `obWriteUserIdentity_`
   - `obSyncIdentity_`
5. **Replace** these existing functions with the copies in `1.13.6-middle-name-suffix.gs`:
   - `obOut_`
   - `ACTIONS.obStart`
   - `obApplyIntake_`
   - `obPublishProfile_`
   - `ACTIONS.profileGet`
6. Save.
7. Deploy → Manage deployments → pencil on the **existing** web app → Version: **New version** → Deploy. The URL must not change.
8. Verify: `curl -sL "$TC" --data '{"action":"ping"}'` returns `"version":"1.13.6"` and `"onboarding"` is still in `features`.

No new script file in the Apps Script project. No new trigger. No new OAuth scope. The Users columns `middleName` and `suffix` are added by header after the existing columns the first time a real onboarding is saved. `Users.name` stays First Last.

Do not replace `obInviteHtml_` or `obInviteText_`. `1.13.6-middle-name-suffix.gs` does not include them. The live invite stays as it is today: the body line is "Fill out your information and e-sign your agreement packet." and the button is "Start Onboarding". `Onboarding.gs` in this repo uses that same wording, so pasting the whole file does not put back "Complete your information and Sign the Onboarding Documents." or the "ONBOARDING" button.

## Rollback

Manage deployments → pencil → previous version → Deploy (same URL).

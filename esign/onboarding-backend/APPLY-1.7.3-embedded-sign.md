# E-Sign Onboarding 1.7.3 — sign the packet on this screen

Do not edit `Code.gs`. Do not create a second Apps Script project. Do not change the web app `/exec` URL.

The Transaction Center stays **1.13.6**. Do not deploy TC for this. Do not replace `obInviteHtml_` or `obInviteText_` (they are not in this paste). The live invite stays: body line "Fill out your information and e-sign your agreement packet." and button "Start Onboarding".

The paste source is `1.7.3-embedded-sign.gs` in this folder (the same functions as `esign/onboarding-backend/Onboarding.gs` at 1.7.3).

## Apply

1. Open the existing E-Sign Apps Script project.
2. Open the existing script file **Onboarding** (last, after Code, Seal, Forge).
3. Set `ES.VERSION = '1.7.3';`
4. **Add** `obArmPacket_` and `obCreateEmbedded_`.
5. **Replace** `ACTIONS.obIntakePrepare`, `ACTIONS.obIntakeQueue`, `ACTIONS.obPacketPrepare`, `ACTIONS.obPacketQueue`, `obPacketRun`, and `obBuildAndSend_` with the copies in `1.7.3-embedded-sign.gs`.
6. Save.
7. Deploy → Manage deployments → pencil on the **existing** web app → Version: **New version** → Deploy. The URL must not change.
8. Verify: `curl -sL "$ES" --data '{"action":"ping"}'` returns `"version":"1.7.3"` and `"onboarding"` is still in `features`.

No new script file. No new trigger. No new OAuth scope.

## What it does

The queue call sends `embedded: true`. `obCreateEmbedded_` builds the envelope through the existing `createEnvelope` and drops only the Gmail/MailApp send that happens inside that call. Regular envelopes still email. The completed-copy email and the broker's countersign mail are sent later, outside that call, and still go out.

Prepare arms the build trigger as soon as Exhibit B is ready, so the phone's tab search overlaps the trigger wait instead of delaying it. The front end then opens `#/sign/…` on the same screen.

## Rollback

Manage deployments → pencil → previous version → Deploy (same URL).

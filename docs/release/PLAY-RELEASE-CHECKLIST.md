# Rafiq — Google Play public-release checklist

**Status:** preparation only. No Play Console listing, production project, billing or signing key has been created. Every ☐ that says *owner* needs Tech Bokra's decision or action.
**Checked against Google's published requirements on 2026-12-11** (links at the end). Re-check before submission; Play policies change.

## A. Account and track
- ☐ *owner* — Choose the developer account type. A **personal** account created after 13 Nov 2023 must run a **closed test with ≥ 12 testers opted in for 14 continuous days** before it can apply for production. An **organization** account needs a D-U-N-S number but has no such test requirement. Tech Bokra's legal status decides which is possible.
- ☐ *owner* — If personal: recruit 15–20 testers (margin for drop-outs), ship one stable build to the closed track and leave it for the 14 days. Tester invitations need owner approval (standing rule).
- ☐ Internal testing track for Omar's acceptance (does not count toward the 14 days).

## B. Technical requirements
- ☑ Target API: new apps must target Android 16 (API 36) since 31 Aug 2026 — Rafiq builds with `targetSdk 36` (Expo SDK 56 / RN 0.85), `minSdk 24`.
- ☐ Release build is an **AAB** signed with the upload key; Play App Signing holds the app key (see `APP-SIGNING-KEYS.md`).
- ☐ Production Firebase project and `google-services.json` for `com.techbokra.rafiq` (not `.dev`) — needs approval (see `PRODUCTION-FIREBASE.md`).
- ☐ `configureAudioRelease('production')` + `npm run release-gate` passes: only `approved` recitations ship. **Today zero are approved → the gate fails by design.**
- ☐ Permissions declared and justified: `RECORD_AUDIO` (self-recitation, local only), `POST_NOTIFICATIONS` (optional reminder), `FOREGROUND_SERVICE_MEDIA_PLAYBACK` (lock-screen playback), `SCHEDULE_EXACT_ALARM` only if used (verify the manifest; prefer inexact alarms to avoid the exact-alarm declaration).
- ☐ Foreground-service type declaration form in Play Console (media playback).
- ☐ No debug/dev endpoints, Firebase emulator mode or test accounts in the release build.

## C. Store listing and policy
- ☐ App name, short and full description in Arabic (and English), screenshots from the release build, feature graphic, icon.
- ☐ Category: Education. Contact email and website (`rafiq.tech-bokra.com`, after publishing).
- ☐ **Privacy policy URL** (site draft `privacy.html`, owner to approve and publish).
- ☐ **Data safety form** (draft in `DATA-SAFETY-DRAFT.md`).
- ☐ **Account deletion:** in-app path ✅ (v0.4.0) and a web resource ✅ draft (`delete-account.html`) — both must be live before submission; enter the URL in the Data deletion section.
- ☐ **Target audience and content** (assessment in `TARGET-AUDIENCE.md`). Decision needed before the form.
- ☐ Content rating questionnaire (IARC): educational, no user-generated public content, no chat, no ads.
- ☐ Ads declaration: *No ads*. In-app purchases: none.
- ☐ Government app / news / health declarations: not applicable.
- ☐ Quran content sources page (`sources.html`) published, matching the release catalogue.

## D. Quality gates before production
- ☐ Release acceptance criteria met (`RELEASE-ACCEPTANCE.md`), including physical-device acceptance by Omar.
- ☐ Accessibility review items closed or accepted (`ACCESSIBILITY-REVIEW.md`).
- ☐ Scholarly review of Quran text display and any Tajweed content (`SCHOLARLY-REVIEW-CHECKLIST.md`). Tajweed stays gated until signed.
- ☐ Pre-launch report (Play Console) reviewed: crashes, accessibility warnings.

## Sources
- Account deletion requirement: https://support.google.com/googleplay/android-developer/answer/13327111
- Target API level: https://support.google.com/googleplay/android-developer/answer/11926878
- Testing requirement for new personal accounts: https://support.google.com/googleplay/android-developer/answer/14151465

# RAFIQ-09 — Phase 6 report: internal beta stabilization (Rafiq 0.3.1)

**Date:** 2026-12-10
**Branches:**
- `feature/phase6-stabilization`, merged into `feature/foundation-completion` through PR #14 (`f8f2d57`);
- follow-up PR #15 (`bda3f7d`).

**Nothing is merged into `main`.**

**Environment:** `rafiq-dev-techbokra` (Spark), synthetic accounts only.
- No changes to WIF, deployment permissions, billing or production.
- No paid services.
- No tester invitations.

**Scope kept:** individual learner only.
- No teacher, circle or guardian functionality.
- No automated Quran assessment.
- Tajweed content still gated pending qualified review.

> **Emulator and CI results in this report are not physical-device certification.** Recording quality, speaker routing, Bluetooth, interruptions and permission recovery on a real phone are still pending Omar's test (§4).

## 0. Summary

| Deliverable | Status | Where |
|---|---|---|
| v0.3.1 | ✅ Android APK **0.3.1 (117)** on App Distribution, release `0a4aj9m89i1p0`, no testers (the earlier build 116 is superseded). Web and admin portals deployed. | §6 |
| Regression test evidence | ✅ 119 core unit tests; 28 rules emulator tests; 11 live e2e on the dev project; Android emulator e2e (2 flows); audio availability 9/9 and content 9/9 | §5 |
| Updated live dev portals | ✅ https://rafiq-dev-techbokra.web.app · https://rafiq-dev-techbokra-admin.web.app | — |
| Accessible APK for Omar | ✅ The owner downloads it from the Firebase console and sends it directly. No GitHub and no invitation needed. | `docs/APK-DOWNLOAD-ar.md` |
| Arabic device checklist | ✅ preserved, with 0.3.1 items appended (§9–11) | `docs/RAFIQ-08-device-checklist-ar.md` |
| Next-release designs (no implementation) | ✅ | `docs/NEXT-RELEASE-DESIGNS.md` |
| This report | ✅ | — |

## 1. Ayah-level revision

**Problem.** In 0.3.0, ayahs memorized in ayah mode were reviewed only once their whole page was complete. Two cases were never reviewed at all:
- a completed short surah on an unfinished page, such as An-Nas on page 604;
- the first ayahs of a long surah.

**Change.**
- **Surah review units.** For each surah with memorized ayahs, the ayahs whose pages are not tracked form one review unit (`DailyTasks.surahReview`). Ayahs on tracked pages are left to page review, so **nothing is reviewed twice**.
  - Example: Al-Baqarah 1–7 with page 2 already tracked gives a unit of 6–7 only.
- **Schedule.**
  - While a unit is recent (within `recentDays` of its last memorization), it is a "ربط قريب".
  - After that it follows its own spaced schedule (`review: {rStage, rNext, rLast, rCount, rLapses}` on the surah doc), with the same ratings and transitions as pages.
  - Units share the daily far-review cap with pages.
  - A surah worked on today is not reviewed today. Its warm-up is dropped if the unit is already due.
- **Data and compatibility.**
  - Sessions gain `surahRatings`.
  - Memorizing more ayahs keeps the existing review history.
  - Docs written before 0.3.1 default to a schedule starting one interval after `updatedOn`.
  - Nothing is migrated or rewritten.
- **Rules.**
  - `surahRatings` must be a map (≤ 40 entries, good/hard/forgot).
  - The session's `reviewDone` counter must include them.
  - A surah doc's `review` may change only through `reviewedOk`. It requires that:
    - memorization fields are unchanged and the count goes up by exactly 1;
    - `rLast` is the session date and later than the previous review, and `rNext` is after `rLast`;
    - the stage and lapse transitions match the rating.
  - Memorization updates must carry the review unchanged.
  - The production rules compiler accepted the ruleset.
- **UI on Android and web.** The review card lists surah units («الناس ١–٦» with ربط قريب / مراجعة), each with listening and the three self-ratings. History shows «مراجعة سور».
- **Tests.**
  - 10 unit tests: completed short surah; partial page; schedule and transitions; no duplicates; today exclusion; shared cap; session writes; rejections; history kept; legacy default.
  - 2 rules emulator tests: the review path is denied for forged updates and allowed for valid ones; memorization keeps the schedule.
  - 1 live e2e: An-Nas memorized yesterday is due today; its review is accepted by the live rules, and a forged schedule is denied.

## 2. Guest progress and account isolation

**Problem.** In 0.3.0 the app imported guest progress automatically on sign-in. On a shared device, the next person to sign in could receive the previous person's guest progress. Loads were not tied to an account, so stale data could appear under another account.

**Change.** A single controller in core, `packages/core/src/learnerSession.ts`, is used by both the Android and web stores.

- **One owner at a time** (the device guest or one account). Every load carries an epoch. A result that arrives after the owner changed is discarded.
- **Saves are guarded.** `guardedRepo` refuses a write addressed to a previous owner, or made while the data on screen is not the current owner's. A screen that still holds the old uid cannot write into the new account.
- **Explicit import.**
  - After sign-in, if the device holds guest progress the account lacks, Rafiq shows what would be added and what already exists («… موجودة في حسابك من قبل وستبقى كما هي»).
  - The learner chooses «نقل إلى حسابي» or «احتفظ به على الجهاز فقط».
  - The import is create-only. Existing progress and an existing plan are never overwritten.
  - An offer is bound to the account it was computed for and cannot be applied to another.
- **After a confirmed import,** the guest data is archived under a local backup key and the guest space is reset. It can never be offered to, or imported into, another account on the same device.
- **0.3.0 upgrade.** Guest data that 0.3.0 had already auto-imported is archived at start-up and is not offered again.
- **Sign-out** returns to an empty guest space immediately; the account data is hidden at once.
- **Recordings per owner.**
  - Android: `rafiq-recordings/<owner>/`. 0.3.0 recordings move into the guest folder.
  - Web: in-memory takes keyed by owner.
- **Screen continuity.** The "More" sub-screen is kept by the shell, so after signing in the learner returns to the account screen.
- **Tests.**
  - 10 multi-account / shared-device unit tests:
    - no automatic import;
    - archive after import, so a second account is offered nothing;
    - decline keeps data local;
    - legacy archive;
    - an offer is not applicable to another account;
    - stale load discarded on a concurrent switch;
    - saves refused during a switch;
    - sign-out hides data synchronously;
    - nothing to add means no offer;
    - the facade refuses old-uid writes.
  - 2 live e2e: offer before any write, then create on confirm; a second account on the same device gets no offer and cannot read the first account.
  - Android emulator e2e: sign-up shows the offer card, which is tapped. Screenshot: `docs/screenshots/phase6/android/v3-15b-import-offer.png`.

## 3. Quran audio integrity and rights

**Availability is now separate from content.**
- The existing check (`audio-verify.mjs`) proves the files exist and that the folders are aligned.
- The new check (`audio-content.mjs`) downloads 15 representative ayahs per reciter, analyses them on the runner and deletes them. Nothing is uploaded or re-hosted. It checks:
  - full decode;
  - non-silence;
  - distinct content (sha256);
  - duration per Arabic letter against the reciter's median (catches a wrong-ayah file);
  - teaching-edition duration ratio;
  - basmala detection with chromaprint fingerprints, against a negative control.

**Results** (CI run 48566209817, real recordings): **9/9 sources pass.**
- **Basmala:** no source has it at the start of its ayah-1 files. Similarities were 0.47–0.69, against controls of 0.51–0.62. Synthetic positive controls scored 0.988. Prepending the reciter's 1:1 is therefore correct for all nine, including the teaching editions. A source that does include it would get `includesBasmala: true`, which the player respects (unit-tested).
- **Husary Muallim 2:282:** 2 damaged MP3 frames, but it decodes completely (338.5 of 338.5 s). Reported as a warning.
- **Teaching editions:** Husary Muallim runs 1.22× its murattal; Minshawi with children 1.86×.
- The content check is now an enforcing CI gate.

**Rights are recorded per source, and attribution or "non-commercial" is not treated as permission** (`docs/AUDIO-SOURCES.md` §3).
- **EveryAyah sources** (4) are `unverified`: no published licence, rights holders unknown.
- **Quran.Foundation sources** (5) are `host-terms-pending`. According to QF's Developer Terms (updated 2026-11-19), direct audio URLs are QF content even without the API, and the licence is tied to a registered account. QF also states that it does not clear reciters' rights.
- **None is `approved`.**

**Release gating.**
- A production build calls `configureAudioRelease('production')`. `ayahUrl` then refuses any unapproved source, and the reciter list shows only allowed sources (today, none: «التلاوات غير متاحة في هذا الإصدار بعد»).
- `npm run release-gate` (in `packages/core`) with `RAFIQ_RELEASE=production` fails while any source is unapproved. The dev CI reports its state on every run, and today it is blocked, as expected.
- The admin portal shows each source's rights status.

**QF registration requirements for Tech Bokra:** `docs/QURAN-FOUNDATION-REGISTRATION.md`.
- **Missing items:** homepage, privacy policy, terms of use and support contact.
- **Open question for QF:** direct CDN streaming versus API-issued URLs. Option (b) would need a server and therefore Blaze, which requires owner approval.

**Public dev portal review.**
- It already sent `X-Robots-Tag: noindex, nofollow`. 0.3.1 adds `robots.txt` (Disallow all) to both portals.
- **Found and fixed:** the student portal sent `Permissions-Policy: microphone=()`, which blocked the web recorder on the live site. It is now `microphone=(self)` on the student web only; the admin portal still disallows the microphone. This was deployed, but no automated test covers the web microphone. Please confirm once in a desktop browser.
- **Recommendation.** While rights are unresolved, the portal still streams unapproved sources to anyone who has the link. Options:
  - (a) **keep it unlisted and noindex** (current state). Acceptable for a small internal beta.
  - (b) **require sign-in for listening on the web dev portal**, limiting audio to test accounts. This changes guest mode on the web.
  - (c) deploy dev previews to **expiring Firebase preview channels** instead of the live site. This is free, but it changes the deploy workflow.
  I recommend (a) for now, and (b) or (c) if the link starts circulating beyond testers. **Owner decision.**

## 4. Physical-device readiness

- **APK for Omar without GitHub.** The owner downloads 0.3.1 from the Firebase console (App Distribution → Releases) and sends the file directly, by WhatsApp as a document or by Drive shared with Omar only. Arabic install steps and a ready-to-send message are in `docs/APK-DOWNLOAD-ar.md`.
  - **Why not a public link:** that would distribute unapproved audio publicly.
  - An App Distribution invite link remains an option that needs owner approval. **No invitations were sent.**
- **Checklist.** `RAFIQ-08-device-checklist-ar.md` is preserved. New sections:
  - §9 — ayah and short-surah review;
  - §10 — explicit import and shared-device account switching;
  - §11 — recording quality, speaker versus earpiece routing, wired headset unplug, Bluetooth playback and recording source, incoming call during recitation and recording, backgrounding, and microphone permission denial then recovery. Each item asks for the phone model and Android version.
- **When Omar's results arrive,** the review will cover each §11 item against the implementation:
  - `recorder.tsx`: permission flow, `waitUntilActive`, AppState stop-and-save;
  - `audio.tsx`: single player, interruption pause, no auto-resume.
  Fixes will go into a 0.3.2 list before any next-release feature.

## 5. Regression evidence

| Suite | Result | Where |
|---|---|---|
| Core unit tests (engine, data, session controller, audio, rights, release gate) | **119 passed**; production gate blocked as designed | `packages/core/test/` (CI: web-preview build) |
| Firestore rules, emulator | **28 passed** (ayah 9, incl. 2 new review tests; student 11; firestore 6; grant-role 2) | `firebase/tests/` (CI: foundation checks) |
| Rules production compile and deploy | ✅ compiled and released | web-preview deploy-dev, run 48568023323 |
| Live e2e on the dev project | **11 passed**, incl. 3 new (explicit import, shared device, ayah revision); passed again after PR #15 | runs 48568023323 and 48571895687 |
| Android emulator e2e (API 34, real audio and microphone path) | **2 flows passed** on APK 0.3.1 (116), and again on (117) | runs 48568023426 and 48571895621; screenshots (from 117) in `docs/screenshots/phase6/android/` |
| Audio availability | 9/9 verified, alignFail 0 | audio-verify |
| Audio content | 9/9; 1 warning (Husary Muallim 2:282 damaged frames, fully decodable) | run 48566209817 |

**CI note.** A standalone emulator run (48568023346) failed because it picked the newest existing APK, which was still 0.3.0, before the 0.3.1 build finished. PR #15 makes push-triggered e2e skip when the same commit runs the APK workflow, which tests its own fresh APK.

## 6. Release

- **Android, current build to send to Omar: 0.3.1 (117).**
  - App Distribution release `0a4aj9m89i1p0`.
  - APK sha256 `cee28d295cbda264f0d3839ad149826a9469bfa72c726dc57cf2ea0bde39414b`.
  - No testers. The release notes are the first section of `apps/mobile/RELEASE_NOTES.md`.
  - (117) contains PR #15: bidi isolation of the email in the import question. A long synthetic test email still wraps mid-address; this is cosmetic.
- **Android, superseded build:** 0.3.1 (116), release `1de8qfp4qene0`, sha256 `463dc4c3…bfe9`.
- **Web and admin:** deployed from `feature/foundation-completion`. The admin portal shows "رفيق ٠٫٣٫١" and the per-source rights column.

## 7. Next release (design only; not started)

`docs/NEXT-RELEASE-DESIGNS.md`:
1. **Background and lock-screen playback.** Uses the expo-audio background mode plus lock-screen controls, which Android requires for sustained playback. Recording stays foreground-only.
2. **User-requested offline downloads.** Gated per source by a new `rights.offline` field; disabled until a source is cleared.
3. **Offline memorization with an account.** A per-account outbox, idempotent replay and an honest date rule.
4. **Local daily reminders.** Uses `expo-notifications`, off by default, with no server.

## 8. Decisions needed from the owner

1. **Send 0.3.1 to Omar.** By direct file (recommended), or approve an App Distribution invite.
2. **Quran.Foundation registration.** Who signs for Tech Bokra; the homepage, privacy policy, terms and support contact still need to be created.
3. **Rights for the EveryAyah sources** (Husary murattal and teaching edition, Minshawi teaching edition, Tablawi). Write to the rights holders, or plan licensed alternatives.
4. **Dev portal exposure.** Keep it unlisted (a), gate listening by sign-in (b), or use expiring preview channels (c).
5. **Confirm the web recorder** works on the live portal in a desktop browser after the microphone permission fix.

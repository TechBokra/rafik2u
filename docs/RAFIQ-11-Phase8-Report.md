# RAFIQ-11 — Phase 8: Release Readiness & Product Validation

**Date:** 2026-12-11 · **Branches:** `feature/foundation-completion` (integration), `feature/v0.4` (not merged) · **Main:** untouched · **Production, billing, DNS, WIF:** unchanged.

## Summary
- **Account deletion** is complete on Android and web:
  - in-app path, a public deletion page, and an owner-run email procedure;
  - resumable, and freezes writes from other devices;
  - live tests pass against the deployed dev rules.
- **v0.4.0 is validated by automated tests**, on the emulator for background playback, lock-screen controls and reminders, and against live dev Firestore for offline sync and deletion.
  - **It is not merged.** That waits for Omar's physical-device results.
- **Website draft** carries the new positioning and a deletion page; legal and contact details are editable from one config. It is not published, and DNS is unchanged.
- **Rights:** the King Fahd Complex has a public free-use offer, so it can serve as the licensed fallback. Two candidate reciters are recorded as **not approved**. No correspondence was sent.
- **Release preparation:** Play checklist, Data safety draft, audience assessment, production Firebase plan with costs, signing plan, accessibility review, scholarly checklist and acceptance criteria are written. Nothing was created and no billing was enabled.

## A. v0.4.0 validation
| Area | Result | Evidence |
|---|---|---|
| Foundation merged into `feature/v0.4` | Clean; 154 core tests pass | foundation checks on v0.4 |
| Browser microphone on the deployed dev site, incl. **denied permission** | **9/9 pass** | web-preview run 48741708063 (live-e2e) |
| Live sync, concurrency, guest import, account isolation | 13 passed, 2 skipped (phase-specific) | same run |
| Offline outbox: multi-day sessions keep original dates; conflicts kept until resolved; account switching; restart | Pass (live, web SDK on dev Firestore + unit tests) | live-core on v0.4 (7fbecf3: success) |
| Background playback + lock-screen metadata (emulator, API 34) | Media session PLAYING with surah/ayah metadata; still playing 20 s after Home | android-preview `emulator-v04` |
| Locked playback (90 s), lock-screen pause → play | Pass | `emulator-v04`, run 48755302350 |
| Reminders scheduled, restored after reboot, app state after restart | Pass (alarm count 0 → >0; restored after reboot) | `emulator-v04` |
| Real system permission prompt → allow; learner blocks notifications in Android Settings → app explains, reminders cancelled (56 → 0 alarm entries) | Pass | same run — **13/13 emulator checks** |
| Physical device | **Not done — Omar.** Checklist: `docs/RAFIQ-11-device-checklist-v04-ar.md` | — |

**Problems found and fixed**
- *The live deletion test failed once, only because of timing.* The test ran 4 s after the rules deploy, before Firestore applied the new rules. A rerun passed. CI now waits 60 s after deploying rules (PR #22), and the next deploy passed with deletion included.
- *The emulator script misread Android 14's playback state* (`PLAYING(3)`), and its alarm count included unrelated alarms. Both are fixed; reminders are now judged against a baseline.
- *The 5-ayah test passage ended before the 200 s lock check.* The passage is now repeated 10× and checked after 90 s.
- *The notification-denial test was invalid.* Maestro's `launchApp` grants every permission by default, so the "denied" flow ran with notifications allowed. An app-side permission change made while investigating was reverted once this was found.
  - The flows now answer the real Android prompt (allow) and block notifications through Android Settings (deny).
- *App hardening kept:* reminder sync logs its result; if listing scheduled reminders fails, all of them are cancelled; a permission error shows the denial notice instead of failing silently.

**Limitation that needs an owner decision**
- **Why the internal APK is guest-only:** a Firebase-connected v0.4 APK can only be built on the integration branch, because WIF is limited to it. The internal v0.4 APK is therefore the guest-mode preview. With it Omar can check playback, the lock screen and reminders (sections 1–2 of his checklist), but not the account items (sections 3–5).
- **Options:**
  - **(a)** after Omar passes sections 1–2, merge v0.4 into the *integration* branch (not main) so the dev APK includes it, then he completes sections 3–5 before any release; or
  - **(b)** approve a temporary WIF extension to `feature/v0.4`.
  - Recommended: **(a)**.

## B. Account deletion
- **Design:**
  - re-authenticate with the password, then write a tombstone; from that point all writes are frozen;
  - delete the server data, re-listing until empty;
  - delete the auth user, then clean the device;
  - every step is journaled, so an interruption resumes where it stopped;
  - other devices clean up and sign out on their next contact.
- **No paid services:** no Cloud Functions and no Blaze.
- **Security:** no cross-account marking or deletion; admin/tester claims grant nothing; tombstones cannot be removed or re-stamped.
- **Tests:** rules 8, scripts 3, core 7, and the live end-to-end test (interrupted → second device frozen → resumed → auth user gone → other account intact).
- **Runbook:** `docs/ACCOUNT-DELETION.md`, covering the email-request verification and the purge of leftover tombstones.

## Internal APK (v0.4.0, guest-mode preview)
- Artifact `rafiq-android-preview-internal`, run 48755302350 (expires 2027-01-10): `com.techbokra.rafiq.dev`, versionName 0.4.0, versionCode 1, targetSdk 36, sha256 `ba2c43de…6eb4f2`.
- **Install note:** this build has versionCode 1, but the 0.3.2 dev build on the phone has versionCode 118. Android will not install it over that build, so Omar must uninstall the existing dev app first (guest data on that phone is lost).
- Not uploaded to App Distribution; no testers invited.

## C. Website (preview: claude.ai artifact "Rafiq website preview", owner-only)
- Positioning sentence as specified; all "non-profit" wording removed.
- New `delete-account.html`, linked from privacy, terms and support.
- `site/config.json` holds every legal and contact detail; blanks render visibly. `RAFIQ_SITE_FINAL=1` refuses to build with blanks and is the only way to remove the draft banner and noindex.
- Reviewed at 390 px and 1366 px with no horizontal overflow.
- Merged to integration (PR #21). Not published.

## D. Quran content rights
| Priority | Party | Finding | Status |
|---|---|---|---|
| 1 | King Fahd Complex | The Complex publicly offers its recitation recordings for free general use in apps and websites (approved by the Minister). Ayah-by-ayah murattal files are available, but **no teaching edition** | Candidates: M. Ayyoub, A. Al-Huthify. Final L5 ready. Contact address **not verified** (no address on the site could be retrieved) |
| 2 | Quran.Foundation | `info@quran.foundation` is official; registration fields are prepared | Owner registers and accepts the terms |
| 3 | EveryAyah | Site not reachable from this environment | Provenance unverified |
| 4 | NMA / Sono Cairo | NMA official site verified; Sono Cairo is one of its companies | No direct channel; route L1 via the NMA |
| 5 | Heirs | Only if the producer requires it | — |

Source-level gates are unchanged: the production release gate still fails, because nothing is approved.

**Path to a first approved reciter:**
1. The owner reads the Complex's page and records the decision.
2. The owner sends L5 through the official channel.
3. Hosting is decided after a cost check.

## E. Public release preparation (`docs/release/`)
- **Play checklist:**
  - target API 36 is met;
  - a personal developer account would need a 12-tester, 14-day closed test;
  - the deletion web page must be live.
- **Production Firebase:** the Spark free tier runs out at about 100 daily users, at about 500 reads per user per day.
  - Estimated costs: about $4/month at 1,000 daily users, about $45–50/month at 10,000.
  - An incremental-sync change could cut reads by about 85 %.
- **Other documents:**
  - Data safety draft;
  - target-audience assessment (recommends accounts for ages 13+, with children using guest mode; needs counsel);
  - signing plan (Play App Signing plus an upload key in the vault);
  - accessibility review (3 high or medium fixes before release);
  - scholarly checklist;
  - acceptance criteria and scope freeze.

## F. Scope freeze
Recorded in `docs/release/RELEASE-ACCEPTANCE.md`. Excluded: teachers, circles, guardian management, AI assessment, ads, monetization, iOS.

## Owner actions
1. Omar runs the v0.4 device checklist, sections 1–2 on the internal APK.
2. Choose (a) or (b) for the account sections.
3. Fill `site/config.json`.
4. Decide on the Complex's offer and send L5 yourself.
5. Register with Quran.Foundation.
6. Decide the developer-account type and the audience option.
7. Decide on the production Firebase project and budget (no rush; nothing has been created).

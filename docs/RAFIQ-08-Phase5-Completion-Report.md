# RAFIQ-08 — Phase 5 completion report: Rafiq 0.3.0, a personal memorization & revision companion

**Date:** 2026-12-10
**Branches:** `feature/phase5-learner`, merged into `feature/foundation-completion` through PR #6 (`7850df0`) plus fix PRs #7, #8 and #9. **Nothing is merged into `main`.**
**Environment:** `rafiq-dev-techbokra` (Spark), synthetic accounts only. No WIF, environment, billing or production change.

## 0. Summary

| Deliverable | Status | Where |
|---|---|---|
| Updated roadmap (individual learner) | ✅ | `docs/ROADMAP.md` |
| Mobile UX + visual identity | ✅ | §1; `packages/design-tokens/brand/`; UX preview artifact |
| Functional Android APK v0.3.0 | ✅ built and on App Distribution (no testers): 0.3.0 (114), release `1pe6vhl2rbfb0`; latest 0.3.0 (115) from run 48553887810 (CI-only changes, emulator e2e passed again) | `docs/APK-DOWNLOAD-ar.md` |
| Updated student web portal | ✅ live | https://rafiq-dev-techbokra.web.app |
| Updated admin portal | ✅ live | https://rafiq-dev-techbokra-admin.web.app |
| Audio and microphone functional test results | ✅ emulator / CI (physical device pending) | §3, §4, §7 |
| Regression and security test results | ✅ | §7 |
| Arabic physical-device checklist for Omar | ✅ | `docs/RAFIQ-08-device-checklist-ar.md` |
| APK download instructions | ✅ | `docs/APK-DOWNLOAD-ar.md` |
| Teachers and circles archived | ✅ PR #5 retitled "ARCHIVED CONCEPT", comment added, not merged; no teacher or circle UI anywhere; rules still deny | — |

## 1. Branding and UX (A)
- **Identity.** The mark is original: an open mushaf beneath a pointed arch with an eight-point star, in green (#164638) and gold (#E9D5A7). From it come:
  - the launcher icon;
  - the Android adaptive icon (scaled to the safe zone);
  - the splash lockup «رفيق — رفيقك في حفظ القرآن ومراجعته»;
  - web favicons.
  Sources and the renderer are in `packages/design-tokens/brand/` (`render.py`).
- **Type.** UI font: IBM Plex Sans Arabic. Quran text: Amiri Quran. Both are SIL OFL 1.1 and bundled, so no third-party font requests are made.
- **Navigation.** Four tabs: **اليوم · المصحف · تقدّمي · المزيد**. The Home screen is built around **«رحلتك اليوم»**: the steps, today's new ayahs and reviews, the surah being memorized with its progress bar, the next surah, and the streak.
- **Onboarding without an account.** Welcome → goal (Juz ʿAmma, Tabārak, Al-Baqarah, or the whole Quran) → daily amount and days → reciter (with samples) → start.
- **Wording.** Developer terminology is gone from the learner UI: no project IDs, "scope" or "intervals". Advanced settings sit behind «إعدادات متقدمة». The tester security checks are under المزيد ← أدوات المختبرين, only in Firebase-connected dev builds.
- **Previews.**
  - Working web UX preview (guest mode, runs in the browser): https://claude.ai/artifact/KpnyxVvaaoCkUeJrQ11Vg2
  - Web screenshots: `docs/screenshots/phase5/web-*.png`
  - Android emulator screenshots: §4.

## 2. Memorization and revision (D)
- **Ayah-based daily targets** (1–20 ayahs a day), surah by surah in goal order. A session can continue into the next surah when one is finished, with up to 3 segments. Completing a surah is celebrated and the next one is announced. A page joins the existing spaced-review system **only when all its ayahs are memorized**. Page mode is unchanged.
- **Guided session:** استمع → احفظ → سمّع (text hidden, optional recording) → أكّد. Partial progress is allowed ("حفظت حتى الآية …"). The optional «ربط» warm-up covers what is already memorized of the current surah. Review uses the existing self-ratings (متقن / فيه تردد / نسيت), with listening on each page.
- **The tested engine is preserved.** All 63 page-mode tests still pass unchanged. There are 17 new tests: the daily target is never exceeded, start date and rest days, partial sessions, segment validation, surah completion and progression, page completion by ayahs, inventory interplay, summaries, and plan back-compatibility.
- **Data compatibility.** Older plans default to page mode with 5 ayahs. Sessions and days add optional fields only, and 0.2.x documents remain valid.
- **New Firestore data:** `users/{uid}/surahs/{n}`, writable only in the same commit as a session that lists exactly that segment. The rules were simplified once for the production rules compiler (PR #7), with the same guarantees. There are 7 new emulator tests.

## 3. Quran listening (B)
- **Catalogue, Egyptian reciters first:**
  1. Al-Husary, teaching edition (المعلّم) — the default
  2. Al-Husary, murattal
  3. Al-Minshawi, murattal
  4. Al-Minshawi, teaching edition with children
  5. Abdul Basit, murattal
  6. Abdul Basit, mujawwad
  7. Al-Minshawi, mujawwad
  8. Al-Tablawi
  9. Alafasy (Kuwait)
- **Verification** (`audio-verify.yml`, every change): 9/9 verified.
  - Each of the 114 surahs has its last-ayah file, and no file exists for ayah count + 1. That's 0 alignment failures for every reciter.
  - MIME type is audio/mpeg.
  - Durations are sane: 2:282 runs 145–391 s, against 6–13 s for 108:1.
  - The app's catalogue may only contain verified folders.
- **Rights.** Details are in `docs/AUDIO-SOURCES.md`.
  - Audio is streamed and never re-hosted. Reciter and source are credited at every player.
  - Use is non-commercial and educational. Quran.Foundation's terms allow in-app use with attribution and no rehosting. EveryAyah publishes no explicit licence.
  - **Owner actions:** register with Quran.Foundation, and confirm with EveryAyah (or move those reciters to the Quran.Foundation host).
- **Playback.**
  - Ayah, page, whole surah, or tap-an-ayah in the mushaf.
  - Repeat each ayah (1/3/5/7/10) and the passage (1/2/3).
  - The basmala comes before ayah 1, except Al-Fatiha and At-Tawbah.
  - The playing ayah is highlighted; alignment holds by construction, since one file is one ayah.
  - One app-wide player, so recitations never overlap.
- **Errors and interruptions.** One silent retry, then «تعذّر تحميل التلاوة… تأكد من الاتصال» with a retry button; an ayah is never skipped. A 20 s timeout counts as a failure. Leaving the app or a phone call pauses playback; background playback is deferred (§8).
- **Tests.** 7 unit tests for the catalogue, URLs, playlist (basmala, repetition, clamping) and the queue state machine (end, retry then error, interruption, jump), shared by Android and web.

## 4. Self-recitation (C)
**Investigation of Omar's failed test.** The 0.2 recorder had several defects:
1. Android's permission dialog briefly moves the app out of the `active` state. The code then returned **silently**, so the first tap after «Allow» recorded nothing and showed no message. This is the most likely cause.
2. Recordings sat in the cache folder and were deleted when leaving the screen.
3. Some outcomes (denied, permanently denied, failed start) showed nothing.
4. Recording mode wasn't switched off before playback, which can route audio to the earpiece on some devices.

**Fixes** (`apps/mobile/src/recorder.tsx`):
- Wait until the app is active again before starting.
- Every outcome gets a message, plus «فتح الإعدادات» when the permission is permanently denied.
- Recording mode is switched off before playback.
- Recordings are kept in a private app folder and listed in «تسجيلاتي».
- Re-recording replaces the old take only after the new one is saved.
- Delete removes one recording, or all of them.
- 3-minute limit; recording stops safely if the app is left.

**Privacy.** Recordings are never uploaded; Firebase has no path for them. On the web the recorder keeps the take in memory only, and it is discarded when the page closes. There is no automated scoring.

**Emulator verification** (strict: no second tap allowed):
- The first tap after granting the microphone starts recording.
- Record ~3 s → «حُفظ التسجيل» → play back → re-record → delete → «حُذف التسجيل» → record again → confirm.
- «تسجيلاتي» lists the recording.

Run and screenshots: §7.

## 5. Guest experience (E)
- No account is needed to read, listen, memorize or record. Progress is stored on the device (Android: a private JSON file written atomically; web: localStorage). Corrupt storage reads as empty and never crashes.
- **Sync requires an account.** On sign-up or sign-in, local progress is merged **create-only**:
  - pages and surahs that are not yet in the account are created;
  - the local plan is used only if the account has none;
  - nothing in the cloud is overwritten.
- The local copy stays on the device and is marked as imported. Local session history and recordings never leave the device.
- **Guarantees.** Unit tests cover the import and no-overwrite logic. Rules allow import documents create-only with no future dates (emulator tests). Live e2e checks the import, that a second import is a no-op, and that the progress is visible on another device.
- **Two bugs found by the emulator e2e and fixed:**
  1. Clearing data on account switch unmounted the open screen (PR #8).
  2. Loading the account before the import briefly showed onboarding (PR #9). The import now runs before the first cloud load.

## 6. Tajweed (F)
- Module structure plus four **draft** lessons (noon sakinah and tanween, meem sakinah, ghunnah and qalqalah, madd) in `packages/core/src/tajweed.ts`.
- **Learners can't rely on unreviewed content.** A lesson is visible only when approved with a named reviewer, qualification and date. Until then learners see «قيد المراجعة» titles and no content. The admin **المحتوى** tab shows the drafts for review.
- Examples are references into the canonical text. A test checks that every example word occurs in its ayah; the first run caught a normalisation error, which is now fixed.
- The canonical text is unchanged. Every display-only transformation is listed in `docs/QURAN-TEXT-TRANSFORMS.md`. No automated Tajweed assessment is claimed. Governance is in `docs/TAJWEED-CONTENT.md`.

## 7. Test evidence
| Check | Result | Run |
|---|---|---|
| Core unit tests (engine, ayah mode, guest/import, audio, Tajweed, Quran index vs dataset) | **91/91** | CI `Rafiq foundation checks` on every commit |
| Firestore rules emulator (profile/roles, student journey, ayah/import) | **26/26** | e.g. run on `e8a1505` |
| Quran data + font verify; HarfBuzz shaping of all 6,236 ayahs | sha ok; **0 missing glyphs** | web build job |
| Typecheck web/admin/mobile; Vite builds; Android preview APK (native) | ✅ | each commit |
| Audio sources (9 reciters × 114 surahs alignment + durations) | **9/9 verified** | `audio-verify.yml` |
| Live web e2e on `rafiq-dev-techbokra` after deploy | **8/8** (web↔web sync, daily target, retry/duplicate, stale snapshot, inventory, live rule denials, guest→account import, no-overwrite re-import, ayah sync) | run 48542973927 |
| Android emulator e2e, dev APK 0.3.0 against live dev | **passed end to end** (§7.1) | run 48548766411, job `android-e2e / emulator` |

### 7.1 Android emulator e2e (API 34, x86_64, real dev APK, live Firebase)
- **Steps:** guest onboarding → listening (the repetition indicator appears only after the basmala file has played to the end) → strict microphone checks → confirm → recordings list → mushaf page playback («يُتلى الآن» only while playing) → progress → account creation with import → web checks → web raises the target → the app continues the surah → web confirms.
- **Result: ✅ passed** (run 48548766411, dev APK from the same run, live `rafiq-dev-techbokra`). Every step passed:
  - **Audio.** Session listening reached the ayah repetitions, which requires the basmala file to finish playing. Mushaf page playback reported «يُتلى الآن», shown only while actually playing.
  - **Microphone, strict.** The first tap right after granting the permission started recording; no second tap was allowed. Record → «حُفظ التسجيل» → play → re-record → delete → «حُذف التسجيل» → record again. «تسجيلاتي» showed «على هذا الجهاز فقط».
  - **Guest → account.** Sign-up showed «نُقل تقدّمك…». The web check read An-Nas 1–5 in the new account.
  - **Web → Android.** Web raised the target to 8. The relaunched app offered An-Nas 6, then Al-Falaq 1–2. Both were saved (`client: android`). The web check found An-Nas completed, Al-Falaq at 2, and `newAyahsDone = 3`. The synthetic account was deleted.
- **Bugs this test found and fixed before release:** the account screen was unmounted after sign-up (PR #8), and an empty account briefly showed onboarding before the import (PR #9).
- **Screenshots** from the emulator run (APK 0.3.0, 17 steps): `docs/screenshots/phase5/android/` and the contact sheets `android-sheet-1.png` (onboarding → recording) and `android-sheet-2.png` (saved → account import). Runs 48552601783 and 48553887804 repeated the full flow with screenshot export; both passed.
- **Emulator caveat:** the emulator's microphone and speaker are virtual. This proves the recording and playback logic, permissions and file handling, but not real audio quality or device routing. That's in Omar's checklist.

## 7.2 Security note fixed during this phase
The App Distribution CLI prints a signed binary download link (valid for 1 hour) into the build log. This repository is public, so that link is now masked (PR #12). Links printed by earlier runs have already expired.

## 8. Known limits and next steps
- **Physical-device testing is pending Omar** (`docs/RAFIQ-08-device-checklist-ar.md`). Emulator results are not a substitute: real microphones, speaker routing and Bluetooth still need a check.
- Background and lock-screen playback, playback speed, and offline downloads are deferred (roadmap).
- Rights confirmation for EveryAyah-hosted reciters, and Quran.Foundation registration (owner).
- Tester invitations are still waiting for confirmed e-mails; nothing has been sent.
- The Tajweed lessons need a qualified reviewer.
- Mixing 0.2.x and 0.3.0 clients on the same account on the same day: 0.2.x ignores ayah-mode data. Upgrade both devices.

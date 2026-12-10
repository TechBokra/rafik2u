# RAFIQ-07 — Phase 4 report: first functional student journey

- **Branch:** `feature/student-journey`, merged into `feature/foundation-completion` through PR #4 (merge commit `917f726`) after the Phase 4 review corrections passed CI. **Nothing is merged into `main`**; PRs #2 and #3 are untouched.
- **Environment:** `rafiq-dev-techbokra` (Spark), synthetic data only.
- **Status:** release **0.2.1** is live on the dev portals and built as a Firebase-connected APK through the existing authorized pipeline. No WIF or GitHub Environment permission was extended. Corrections and their evidence are in §9.

## 1. What a student can do now (web and Android, same data)

| # | Capability | State | Notes |
|---|---|---|---|
| 1 | Sign in / create a test account; display name | ✅ Implemented | Firebase Auth. Roles come only from server-granted claims |
| 2 | Quran navigation on a verified text | ✅ Implemented | Hafs, Madani 604 pages, surah jump, juz shown. See §2 |
| 3 | Memorization goal and configurable review plan | ✅ Implemented | Presets (Juz ʿAmma, Tabārak, al-Baqarah, whole Quran) plus every parameter editable. Defaults are **placeholders** until Omar's discovery session |
| 4 | Daily tasks: new pages, recent review («الربط»), far review | ✅ Implemented | Far review uses spaced intervals or a fixed cycle; caps per day; study days |
| 5 | Session completion and progress tracking | ✅ Implemented | Self-rating (متقن / فيه تردد / نسيت). Partial sessions allowed. Page map, streak, lapses, history |
| 6 | Persistent Firestore records synchronized between mobile and web | ✅ Implemented | One shared data contract (`packages/core/studentData.ts`); atomic batch per session |
| 7 | Arabic RTL responsive UI with shared design tokens | ✅ Implemented | `packages/design-tokens` used by web, admin and Android |
| 8 | Admin visibility for testing | ✅ Implemented | Admin → «الطلاب»: read-only plan, progress map and sessions for any student. Rules deny all admin writes |
| — | Typed-text practice | Placeholder | Text comparison only; needs teacher review |
| — | Teachers, circles, assignments, assessments | Planned | Design in RAFIQ-06, awaiting review |
| — | Automated recitation assessment | Not in scope | Not introduced, per constraints |

## 2. Quran text source and verification

- **Text:**
  - `quran-json@3.1.2`, King Fahd Complex Uthmani text (Hafs, Madani mushaf), as published by the Noble Qur'an Encyclopedia (quranenc.com), CC BY-SA 4.0.
  - The npm package integrity (sha512) is recorded in `packages/quran-text/data/MANIFEST.json`.
- **Independent metadata:** `quran-meta@7.1.0` (MIT), cross-checked by its authors against several published sources.
- **Automated verification** (`packages/quran-text/scripts/build-data.mjs`):
  - 114 surahs and 6,236 ayahs.
  - Every surah's ayah count matches the independent metadata, and the names match.
  - Arabic script only.
  - Golden checks on al-Fātiḥa 1 and 7, al-Baqarah 1 and 255, al-Ikhlāṣ 1, an-Nās 6.
  - The basmala appears only in al-Fātiḥa 1.
  - 604 page and 30 juz boundaries are strictly increasing.
- **Tamper detection:**
  - The committed data is pinned by sha256 (`bdb90db0…8d0a`).
  - CI runs `npm run verify` on every build, which rebuilds the file from the pinned sources and fails if it differs.
- **Navigation tests:**
  - Pages partition all 6,236 ayahs with no gaps.
  - Known page numbers match the printed mushaf: 2:255 → p.42, al-Kahf → p.293, Yā-Sīn → p.440, al-Mulk → p.562.
- **Still required:** a qualified Quran teacher must review the text display and page mapping before any educational reliance. This is also recorded in the app («يحتاج مراجعة معلم مؤهل»).

## 3. Firestore data model and security

| Path | Who | Validation |
|---|---|---|
| `users/{uid}` | owner (admin: read) | `displayName` ≤ 80 chars, server `createdAt`; no role fields |
| `users/{uid}/plan/active` | owner (admin: read) | Full schema: page range 1–604, pace 0–5, study days, review settings bounded; server `updatedAt` |
| `users/{uid}/pages/{1..604}` | owner (admin: read) | Created only at stage 0; history only moves forward (one review per write, `memorizedAt` fixed, counters never decrease, dates consistent); no delete |
| `users/{uid}/sessions/{id}` | owner create-only (admin: read) | Immutable; ≤ 5 new pages, ≤ 70 ratings; server `createdAt` |
| `users/{uid}/days/{date}` | owner (admin: read) | ID equals date; counters only grow |
| everything else | nobody | Deny by default (teacher/circle paths stay closed until RAFIQ-06 is approved) |

**Emulator tests: 18/18 pass in CI** (run 48489743397). They include:
- forged progress,
- skipped review counts,
- history rewrites,
- cross-user and unauthenticated access,
- admin write attempts,
- a teacher claim with no grant,
- an atomic batch where one bad document rejects the whole session.

**Unit tests:** 46 pass, covering the memorization engine, Quran navigation and text comparison.

Progress is **self-reported** by the student. It is not trusted for assessment; teacher assessment is part of RAFIQ-06.

## 4. Builds and previews

| Item | Status |
|---|---|
| Foundation checks (legacy app, mobile typecheck/bundle, rules emulator tests) | ✅ green on every commit of the branch |
| Web/admin build + Quran data verify + core tests | ✅ green (job `build`) |
| Android preview APK 0.2.1 (native build with the bundled font) | ✅ run 48502811114 (versionName 0.2.1) |
| Android **Firebase-connected** APK 0.2.1 + App Distribution upload (no testers) | ✅ run 48504298808, job `apk` |
| Live dev portals + rules updated to 0.2.1 | ✅ run 48504298363, job `deploy-dev` → https://rafiq-dev-techbokra.web.app and https://rafiq-dev-techbokra-admin.web.app |
| Live web↔web e2e on the dev project | ✅ run 48504298363, job `live-e2e`, 5/5 (§9.3) |
| Android emulator e2e (dev APK ↔ web) | ✅ run 48509587594, job `android-e2e / emulator` (§9.4) |
| Shareable demo preview (offline, labelled demo data) | ✅ https://claude.ai/artifact/KpnyxVvaaoCkUeJrQ11Vg2 (private until shared) |

Screenshots are in `docs/screenshots/phase4/`: onboarding, today, mushaf, saved session, progress, plan, phone-width today, and admin students.

## 5. How it went live (resolved)

As the owner directed, no deployment permission was extended. The WIF condition and the `firebase-dev` environment still allow only `feature/foundation-completion` and `main`, and `setup-wif-dev.sh` no longer mentions `feature/student-journey`. After the corrections passed CI, PR #4 was merged into `feature/foundation-completion`, and that push deployed through the already-approved path.

## 6. Release process (Workstream A)

- `docs/RELEASE.md` describes the process.
- **versionName** comes from `apps/mobile/package.json` (now 0.2.1).
- **versionCode** is `100 + CI run number`.
- **Release notes** are the top section of `apps/mobile/RELEASE_NOTES.md`.
- On push, the APK is uploaded with no testers. Distribution goes to `rafiq-internal` only after the tester emails are confirmed.
- **Owner download (direct):** Firebase console → project `rafiq-dev-techbokra` → App Distribution → Releases → **0.2.1** → **Download** (no invitation needed for project owners). Alternatively: GitHub → Actions → "Rafiq Android dev APK (Firebase-connected)" → latest run on `feature/foundation-completion` → artifact `rafiq-android-dev-firebase` (APK + `apk-report.md` with SHA-256).
- **Testers:** no invitations have been sent. The `rafiq-internal` group is distributed to only after the owner confirms the tester e-mails (dispatch with `distribute=true`).

## 7. Known limitations

- **Mushaf font.** Resolved in 0.2.1: Amiri Quran is bundled on web and Android (§9.2). A visual check on a real device is still pending the owner.
- **Reading position.** The mushaf is shown page by page as continuous text. It does not reproduce the printed line layout.
- **Reset.** There is no "reset my progress" yet; deletes are intentionally denied.
- **Offline use** works through the Firestore cache, but has not been tested on a device yet.

## 8. Open decisions for Omar

These are in addition to RAFIQ-06 §6.

1. **Default technique.**
   - Memorization unit: page, half page or lines.
   - Typical pace for beginners.
   - Recent-review window, which is 5 days today.
   - Far-review method (spaced vs fixed cycle) and the intervals.
2. **Self-rating labels and meaning.** Is the three-level scale right? Should «نسيت» force re-memorizing the page?
3. **Study days default.** Today it is all days except Friday.
4. **Weekly or periodic tests.** Should a «اختبار» task type be part of the student plan before teacher features exist?
5. **Direction defaults** for Juz ʿAmma, and whether students may memorize out of order.
6. **Should the mushaf follow the printed 15-line layout** (needs a line-level dataset and font), or is continuous text acceptable for the MVP?

## 9. Phase 4 review corrections (release 0.2.1) — evidence

All corrections ship in commits `6144208` and `3da6034` (PR #4), merged as `917f726`.

### 9.1 Student journey

| # | Correction | Implementation | Regression evidence |
|---|---|---|---|
| 1 | Completing a session never generates extra mandatory new pages | `buildDailyTasks`: new quota = `newPagesPerDay − pages memorized today (origin 'new')`; inventory pages never count | core test "after memorizing today's page, no further new page appears today" (web and Android share the engine); live e2e §9.3 step 2 |
| 2 | Plan start date respected | `started = today ≥ startDate`; nothing is due before it | core tests "no tasks before the start date", "tasks start on the start date" |
| 3 | Daily far-review limit | `farCapRemaining = maxReviewPerDay − far reviews done today` | core test "caps far review and reduces the cap after a partial session" |
| 4 | Partial sessions | Each save counts what was done; the rest of the day stays available; `day.completed` only when everything is done | core tests "with a 2-page target, a partial session leaves exactly one page", "…marks completion only when the whole day is done…"; rules test "partial sessions accumulate the day counters correctly" |
| 5 | Retries / duplicate submissions | Client session id (`^s[0-9a-z]{18,30}$`) kept across retries; the transaction reads the session first → `duplicate: true` and no writes; rules forbid session updates | core tests "generates valid, distinct session ids", "a double-tapped page is counted once"; rules test "duplicate submission (retry with same id) cannot double-count" (day stays 1, page 603 not written); live e2e §9.3 step 2 |
| 6 | Concurrent web/mobile writes and stale snapshots | Firestore transaction re-reads day and touched pages and rebuilds the writes from fresh state; rules require `reviews + 1`, increasing `lastReviewed`, and day counters = previous + this session | core test "a stale client cannot review a page already reviewed today"; rules test "transactions from two devices — the stale one is rejected"; live e2e §9.3 step 3 |
| 7 | Firestore validation | Study days (0–6, unique, non-empty), review intervals (1–365, non-decreasing, ≤10), page ids (1–604, doc id = field), ratings (`good/hard/forgot` with matching stage/lapse transition), session ↔ day ↔ page consistency via `getAfter` in the same commit | `firebase/tests/student.test.mjs` (12 tests) + profile/role suites: 19/19 in CI run 48502811035 |
| 8 | Self-reported vs teacher-validated | `assessment: 'self'` required by rules on every session; «تقييم ذاتي» labels on web and Android; progress views state the data is self-reported; teacher assessments are a separate collection (RAFIQ-06) | rules test rejects `assessment: 'teacher'` from a student; live e2e §9.3 step 5 |
| 9 | Initial memorization inventory | Web `Inventory` page and Android Inventory screen (after the first plan, and later from the menu); pages tagged `origin: 'inventory'`, scheduled from tomorrow, at most `maxReviewPerDay` per day | core tests "creates far-review pages spread under the daily cap…", "skips pages already in progress", "chunks inventory writes…"; rules test "inventory: already-memorized pages can be declared, but not with history or a session link"; live e2e §9.3 step 4 |

### 9.2 Quran font (Android and web)

- **Font:** Amiri Quran Regular v1.003 (Khaled Hosny), **SIL Open Font License 1.1**. Bundling and redistribution in an app are permitted; `OFL.txt` ships next to the font in `packages/quran-text/fonts/`, and the attribution is shown in web Reader and Android Settings → About.
- **Integrity:** SHA-256 `6814dda5…9d3a6` is pinned and checked in CI (`check-font.mjs`).
- **Uthmani marks:** the KFGQPC text encodes open tanween as U+0657/U+065E/U+0656 (6,643 occurrences). Amiri Quran has no glyph for U+065E, so a **display-only** mapping to the standard open-tanween code points U+08F0–U+08F2 is applied (`toDisplayText`). The stored text and its SHA-256 are unchanged.
- **Coverage:** a cmap check covers all 73 code points used after mapping. **HarfBuzz shaping of all 6,236 ayahs with the bundled font: 0 missing glyphs** (before the mapping: 1,807). This runs in CI on every web build.
- **Page boundaries:** rendering checked on mushaf pages 2 (Al-Baqarah start), 176 (sajdah mark) and 604 (last page); screenshots in `docs/screenshots/phase4/p4-font-*.png`. Page and ayah boundaries come from the verified data (unchanged sha `bdb90db0…8d0a`).
- **Android:** embedded through the `expo-font` config plugin (`AmiriQuran-Regular`). Shaping on a physical device still needs the owner's visual check (RAFIQ-05 §0.3).

### 9.3 Live verification on `rafiq-dev-techbokra` (web clients)

Job `live-e2e` of run 48504298363 ran right after the deploy, using the shipped `studentRepo` code, two independent web clients, and a fresh random synthetic account that is deleted at the end. Result: **5/5 passed**.
1. Device A creates a plan → device B reads it.
2. A completes the day (page 604) → B sees it; no extra new page is generated; a retry with the same session id returns `duplicate`, and `newDone` stays 1.
3. B commits from a stale snapshot → rejected by the transaction; counters are unchanged.
4. B declares an inventory (3 pages; 604 skipped) → synced to A; nothing is added to today.
5. Live rules deny: a forged page, an orphan session, a self-assigned role, a cross-user read, and a student-written teacher assessment.

### 9.4 Android ↔ web (emulator, dev APK)

`.github/workflows/android-e2e.yml` installs the Firebase-connected dev APK on an API-34 emulator and drives it with Maestro: sign-up → plan → inventory → memorize page 604 → mushaf → progress. Web checks run in between:
- **Android → web:** the session saved in the app is read from a web client (`client: 'android'`).
- **Web → Android:** web raises the daily target to 2 → the app offers page 603 → it is saved → web sees `newDone = 2, completed`.

Screenshots (`android-00` … `android-08`) and JSON results are uploaded as the `rafiq-android-e2e` artifact of each run.

**Result — run 48509587594** (APK 0.2.1, versionCode 111, sha256 `bd167354…6cd7`, API-34 x86_64 emulator, live `rafiq-dev-techbokra`):
- Android: sign-up → plan (Juz ʿAmma) → inventory screen («تصريح ذاتي» label asserted) → today → page 604 memorized → «أحسنت…» → mushaf → progress: all steps passed.
- Web check 1 ✅: the Android session (`client: 'android'`, page 604) is read from a web client; web raises the target to 2 pages.
- Android, app relaunched: page 603 is offered and saved ✅.
- Web check 2 ✅: `newDone = 2`, `completed = true`, two Android sessions. The synthetic account is deleted at the end.

**Bug found by this test and fixed in the same release:** after the first plan was saved, the inventory screen kept the plan screen's scroll position, so its title was off-screen. Each tab now opens at the top (`5e3a846`).

This is an emulator run. **It is not a substitute for the owner's physical-device check** (RAFIQ-05 §0.3), which is still pending.

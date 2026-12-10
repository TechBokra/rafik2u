# RAFIQ-07 — Phase 4 report: first functional student journey

- **Branch:** `feature/student-journey`, a draft PR stacked on `feature/foundation-completion`. PRs #2 and #3 are untouched.
- **Environment:** `rafiq-dev-techbokra` (Spark), synthetic data only.
- **Status:** built and tested in CI and in a browser. **Live deployment of this branch is waiting for owner approval** (see §5).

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
| Android preview APK 0.2.0 (native build, signature + package checks) | ✅ run 48491038794 |
| Android **Firebase-connected** APK 0.2.0 + App Distribution upload | ⏸ blocked by the `firebase-dev` environment branch gate (by design) — §5 |
| Live dev portals updated to Phase 4 | ⏸ same gate — §5 |
| Shareable demo preview (offline, labelled demo data) | ✅ https://claude.ai/artifact/KpnyxVvaaoCkUeJrQ11Vg2 (private until shared) |

Screenshots are in `docs/screenshots/phase4/`: onboarding, today, mushaf, saved session, progress, plan, phone-width today, and admin students.

## 5. Approval needed to go live with this branch

Deploying from `feature/student-journey` needs two security-boundary changes. The owner must approve them; they were deliberately not made automatically:

1. **Google side.** Re-run `firebase/scripts/setup-wif-dev.sh` (commit `d3f7871`) in Cloud Shell. It adds `refs/heads/feature/student-journey` to the WIF attribute condition.
2. **GitHub side.** Add `feature/student-journey` to Settings → Environments → `firebase-dev` → deployment branches.

The alternative is to merge into `feature/foundation-completion` after review, which deploys through the already-approved path.

## 6. Release process (Workstream A)

- `docs/RELEASE.md` describes the process.
- **versionName** comes from `apps/mobile/package.json` (now 0.2.0).
- **versionCode** is `100 + CI run number`.
- **Release notes** are the top section of `apps/mobile/RELEASE_NOTES.md`.
- On push, the APK is uploaded with no testers. Distribution goes to `rafiq-internal` only after the tester emails are confirmed.
- **Owner download today:** Firebase console → App Distribution → Releases → **Download**. Release 0.1.0 (1) is there now; 0.2.0 will appear after §5.

## 7. Known limitations

- **Mushaf font.** The Uthmani marks of the KFGQPC text need a Quran font. The web loads Amiri Quran from Google Fonts. On Android the system Arabic font is used; **verify rendering on a real device** (checklist item). Bundling a Quran font is a follow-up if needed.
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

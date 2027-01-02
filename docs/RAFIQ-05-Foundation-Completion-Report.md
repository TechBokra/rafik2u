# RAFIQ-05 — Foundation completion report

Branch: `feature/foundation-completion` (stacked on `feature/mobile-firebase-foundation`, PR #2).
Base commit reviewed: `fa318d0`. Legacy prototype baseline: `14ea16c` — **unchanged** (`git diff 14ea16c HEAD -- src server server.ts package.json bun.lock …` is empty).

## 0. Phase 3 — development environment and operational validation (2026-12-10)

**Status: development environment deployed and verified end to end. Physical-device testing is PENDING (owner).**

| Deliverable | Result | Evidence |
|---|---|---|
| Firebase dev project | `rafiq-dev-techbokra` (no. 309082429155), Spark plan, no billing, Analytics and Gemini off | Firebase console |
| Authentication | Email/Password enabled. Authorized domains: `localhost`, `rafiq-dev-techbokra.web.app`, `.firebaseapp.com`, `rafiq-dev-techbokra-admin.web.app` | console |
| Firestore | `(default)`, europe-west1, Standard edition. Repo rules deployed (deny by default) | run 48422386727 log: "released rules firestore.rules" |
| Apps registered | Web `1:309082429155:web:ab91df51974687a55a57d6`; Android `com.techbokra.rafiq.dev` = `1:309082429155:android:020b5ccea73aba705a57d6` | `config/firebase-dev.json` |
| Student/Teacher URL | **https://rafiq-dev-techbokra.web.app** | deployed and tested live |
| Admin URL | **https://rafiq-dev-techbokra-admin.web.app** | deployed and tested live |
| Keyless CI (WIF) | Pool `github` / provider `github-oidc` ACTIVE. Condition pins repo ID, owner ID, `firebase-dev` environment, and the branches `feature/foundation-completion` and `main`. Deployer SA has **0 keys** | `firebase/scripts/setup-wif-dev.sh`; Cloud Shell output |
| GitHub `firebase-dev` environment | Deployment branches limited to `feature/foundation-completion` and `main` | repo Settings → Environments |
| Web deploy workflow | ✅ [run 48422386727](https://github.com/TechBokra/rafik2u/actions/runs/48422386727) (attempt 3 re-verified after the branch restriction) | |
| Live security tests | ✅ 17/17 before role grants; ✅ 9/9 after; ✅ 5/5 UI flows | `docs/evidence/phase3-live-security-tests.md` |
| Firebase-connected dev APK | ✅ [run 48422386546](https://github.com/TechBokra/rafik2u/actions/runs/48422386546). Details below | |
| App Distribution | Release **0.1.0 (1)** uploaded. Group `rafiq-internal` exists and is **empty**; **no invitations sent** | run log: "uploaded new release 0.1.0 (1) successfully" |
| Quran text accuracy | Uthmani dotless yā' issue fixed. 14 regression tests (26 core tests total) | `packages/core/test/quranText.test.ts` |
| Physical Android device test | **PENDING — owner** | checklist §0.3 |

Dev APK details:
- sha256 `fc94d0367977c127653ada5b1cae4e553c529d5076e9660d27362f978fb800fc`
- 73 MB
- targetSdk 36
- label «رفيق DEV»
- built from commit `949d874`

### 0.1 Issues found during Phase 3 and how they were fixed

1. **`invalid_target` (run 48420340775).** The WIF pool and provider did not exist yet: the first Cloud Shell run stopped at "no active account". The owner authorized Cloud Shell, and the script then created them.
2. **`iam.serviceAccounts.getAccessToken` denied.** The SA binding named one exact OIDC subject that did not match GitHub's `sub` claim. It was replaced by a `principalSet` bound to the immutable repository ID. Environment and branch are still enforced by the provider condition.
3. **firebase-tools "Failed to authenticate".** firebase-tools hides token-minting errors. Fixed by minting the access token in the auth step (`token_format: access_token`), which also surfaced issue 2.
4. **`workflow_dispatch` only works from the default branch.** Dev deploys and the APK upload now run on **push** to `feature/foundation-completion`. No PR was merged. The upload on push attaches no testers; distributing to `rafiq-internal` stays a manual dispatch once the workflow is on `main` and the testers are confirmed.
5. **No stored config.** `google-services.json` is fetched at build time via WIF (`firebase apps:sdkconfig`). It is never committed and is removed after the build.

### 0.2 Installing the dev APK (internal testers only)

- **Now (repo members):** open the run page above → *Artifacts* → `rafiq-android-dev-firebase` → unzip → copy `rafiq-dev-firebase.apk` to the phone → allow "Install unknown apps" for the file manager → install. The artifact is kept until 2027-01-08.
- **After testers are confirmed:** add their emails to `rafiq-internal` in App Distribution. Then distribute release 0.1.0 (1) to that group from the console, or run the workflow with `distribute = true`. Testers get an email invite → the Firebase App Tester app → install.
- The APK is signed with the Expo template debug keystore. It is for internal use only and not for any store.

### 0.3 Real-device acceptance checklist (to be completed by the owner)

Record the device model, Android version and APK sha256 for each run.

1. Installs without warnings other than "unknown sources"; the icon label reads «رفيق DEV».
2. Launches with no crash; the whole layout is right-to-left Arabic; the tabs switch.
3. «الاتصال» tab → create a new test account (`…@example.com`) → «تم إنشاء الحساب» → roles show «طالب».
4. Save a display name → read it back.
5. «اختبار العزل: محاولة منح نفسي صلاحية معلم» → must show **✓ رُفضت … كما هو متوقع**.
6. «اختبار العزل: قراءة ملف مستخدم آخر» → must show **✓ رُفضت … كما هو متوقع**. Any **✗** result is a security defect: stop and report it.
7. Sign out → sign in again → «استعادة كلمة المرور» sends an email to an inbox you control.
8. «الصوت» tab → microphone permission prompt appears only on request → record and play back a short clip. This checks only that the audio path works; it is not a recitation assessment.
9. Airplane mode → actions show a readable error and the app does not crash.

### 0.3b Status after Phase 5 (2026-12-10)
- Release **0.3.0** is live on the dev portals and on App Distribution with no testers. It was integrated through PRs #6–#12 into this branch; nothing went to `main`.
- **Product direction:** an individual learner companion. Teachers and circles are archived (PR #5 is not merged), and the rules still deny those paths.
- Deploy permissions are unchanged. Details are in `docs/RAFIQ-08-Phase5-Completion-Report.md`.

### 0.3a Status after Phase 4 review (2026-12-10)

- **Integration:** PR #4 (student journey and review corrections) merged into this branch as `917f726`. Nothing is merged into `main`. PRs #2 and #3 are still open. PR #5 (RAFIQ-06 v2 teacher/circle design) is an open draft.
- **Deploy permissions unchanged:** WIF and the `firebase-dev` environment still allow only this branch and `main`.
- **Live on dev:** web + admin portals and Firestore rules at release 0.2.1. Firebase-connected APK 0.2.1 uploaded to App Distribution with **no testers**.
- **Automated live checks:** `live-e2e` (web, after every deploy) and `android-e2e.yml` (dev APK on an emulator, after every APK build). Both use only random synthetic accounts and need no secrets. Details are in RAFIQ-07 §9.
- **Tester invitations:** still waiting for confirmed e-mails. Physical-device results are still pending the owner.

### 0.4 Remaining items and governance

- **Physical device results:** pending until the owner provides them.
- **Tester emails:** pending. No invitations will be sent before the confirmed list arrives.
- **Quran comparison engine:** a qualified Quran teacher must review its rules and the regression cases before it is used for any educational assessment. It compares **typed text only** and makes no recitation or memorization-assessment claims.
- **Temporary Kotlin metadata workaround:** still in place (see §2).
- **Synthetic accounts:** `rafiq.qa.{student,teacher,admin}@example.com` remain in the dev project for re-testing. Delete or reset them from the console when no longer needed.
- **PRs:** #2 and #3 stay open for final review. Nothing has been merged to `main`.

## 1. Status at a glance (foundation, superseded by §0 where they differ)

| Deliverable | Status | Evidence |
|---|---|---|
| Lockfiles committed, CI uses `npm ci` | Done | `apps/mobile`, `apps/web`, `apps/admin`, `packages/core`, `firebase` all have `package-lock.json` |
| Android APK workflow failure (`tools` package) | Fixed | `setup-android` limited to `platform-tools` |
| Internal preview APK | Built and statically validated | Run 48411942554: `assembleRelease` OK, `apksigner verify` OK, package `com.techbokra.rafiq.dev` asserted, artifact `rafiq-android-preview-internal` (≈37 MB zip, kept 30 days) |
| APK installed and run on a real device or emulator | **Not done** | No device test has been run yet. No native Android validation is claimed. |
| Expo SDK dependency alignment | Done | `npx expo install --check` passes in CI |
| Firestore rules security tests | Done | 8/8 pass on the Firestore and Auth emulators (run 48411942176) |
| Shared packages (`core`, `shared-types`, `design-tokens`) | Done | 12/12 vitest tests. Mobile, web and admin all consume them. |
| Student/Teacher web portal (`apps/web`) | Built | Arabic RTL, demo / emulator / dev modes |
| Admin web portal (`apps/admin`) | Built | Arabic RTL. Claims-gated. No role-granting UI. |
| Firebase Hosting dev URLs | Done (Phase 3) | See §0 |
| Firebase dev project (Auth, Firestore, rules) | Done (Phase 3) | See §0 |
| App Distribution | Configured (Phase 3); invitations pending | See §0 |
| Interim previews | Available | Demo-mode builds published as private claude.ai artifacts. The owner can share them. |

## 2. What changed

### CI / build
- `android-preview.yml`
  - Fixed the obsolete SDK `tools` package.
  - Added npm cache and `npm ci`.
  - Added `expo install --check`.
  - Added APK validation: aapt2 badging and apksigner.
  - Gave the artifact a stable name and 30-day retention.
- `rafiq-foundation.yml`: switched to `npm ci`. It now also runs for the new branch and for PRs into `feature/mobile-firebase-foundation`.
- `web-preview.yml` (new) runs:
  - core typecheck and tests
  - typecheck and build for both portals
  - a credential-pattern scan of the bundles
  - an optional, manual, dev-only deploy. That job is gated by a `firebase-dev` environment, a `rafiq-dev*` project-name check, and a secret.

### Android Kotlin workaround (temporary)
Firebase BoM 35.2.0, pulled in by `@react-native-firebase` 27.2.0, ships `firebase-auth` 25.0.0 compiled with Kotlin 2.4 metadata. The Expo SDK 56 / RN 0.85 Kotlin toolchain cannot read that metadata.

`apps/mobile/plugins/withKotlinMetadataCompat.js` adds `-Xskip-metadata-version-check` to the Kotlin tasks of the `react-native-firebase*` modules only.

**Remove it** once Expo accepts Kotlin ≥ 2.3, or once the BoM is pinned to a release built with older Kotlin. Then verify auth on a device.

### Shared packages
- **`packages/core`**
  - `rolesFromClaims` reads roles only from boolean `teacher` / `admin` ID-token claims.
  - `resolveFirebaseEnv` fails closed:
    - The emulator host must be local.
    - Dev mode accepts only `rafiq-dev*` projects. Any name containing `prod` falls back to demo.
  - Spaced-review schedule: 1/3/7/14/30 days, the same intervals as the legacy app.
  - Demo fixtures, each flagged `isDemo`.
  - The legacy juz metadata and Quran **text** diff engine, copied unchanged with a provenance header. The legacy files stay in place.
- **`packages/shared-types`**: domain types.
- **`packages/design-tokens`**: one palette, spacing and type scale. The mobile theme now re-exports it.
- **`packages/web-shared`** (in addition to the requested structure): the Firebase web session and RTL UI kit that both portals share.

Shared code is consumed through TS `paths`, Vite aliases and a Metro resolver. That way the legacy root `package.json` and `bun.lock` stay untouched. Move to npm workspaces after the legacy app moves to `apps/legacy`.

### Security
- `firestore.rules` is unchanged: deny by default, and `users/{uid}` is owner-only with only `displayName` and `createdAt` allowed.
- New tests:
  - teacher/admin claims do not bypass deny-by-default
  - `roles`, `isAdmin`, `teacher`, `admin` and `claims` fields are rejected, including through merge writes
  - over-length names are rejected
- `firebase/scripts/grant-role.mjs` is the only way to grant teacher or admin. It:
  - refuses non-`rafiq-dev*` and `*prod*` projects
  - requires `--confirm` for hosted projects
  - refuses to mix emulator and project modes
  - is tested on the Auth emulator (grant and revoke)
- Hosting headers: `noindex`, `nosniff`, `X-Frame-Options: DENY`, and a restrictive `Permissions-Policy`.
- No credentials in the repo. `google-services.json` is generated from the synthetic `demo-rafiq` example in CI and is git-ignored.

### Web portals
- Arabic RTL with a shared visual identity.
- An environment banner is always visible.
- Every fictional data block carries a «بيانات تجريبية» badge, and demo personas carry «شخصية تجريبية».
- An «حالة المنصة» page lists each feature as available, placeholder or planned.
- The practice page states that it is a **text** comparison, not a recitation assessment.
- Admin shows a "no permission" screen to non-admin claims and documents the CLI role flow.
- Headless Chromium checks: RTL confirmed and zero console errors across the student, teacher, practice, admin overview and admin security views.

## 3. Unresolved issues and findings
1. **Kotlin metadata workaround.** See above. It is temporary tech debt.
2. **Legacy text-diff false positive — FIXED in Phase 3.** «شيء» typed with ي is flagged against the Uthmani «شَىْءٍ». The engine was copied unchanged. Fix it in `packages/core` with a test before relying on it, and review with a teacher.
3. **APK signing.** The APK is signed with the Expo template debug keystore. That is fine for internal testers only. A release keystore (EAS credentials or a secured CI secret) is needed before any store track.
4. **Firebase-connected behaviour.**
   - The release APK runs in preview mode: the emulator panel is `__DEV__`-only.
   - A dev-project mobile build needs the real dev `google-services.json`, delivered through CI secrets.
5. **Bundle size.** Each portal bundle is about 800 KB of minified JavaScript, mostly the Firebase SDK. Lazy-load auth and Firestore later.
6. **`expo-system-ui` warning.** Prebuild warns that `userInterfaceStyle` needs `expo-system-ui`. This is cosmetic.
7. **Juz metadata review.** The juz metadata and review intervals must be reviewed by a qualified teacher before learners use them.

## 4. Steps that need Tech Bokra (historical — steps 1–4 completed in Phase 3; 5–6 remain: testers, device test)
1. Create the dev Firebase project under the Tech Bokra account:
   - Name it `rafiq-dev-<suffix>` on the Spark plan, with no billing.
   - Enable Email/Password Auth.
   - Create a Firestore database.
   - Add a second Hosting site named `<project>-admin`.
2. Add a GitHub Actions service-account credential:
   - Create a deploy-only service account for **that project only**, with Firebase Hosting Admin and Firebase Rules Admin roles.
   - Store it as the secret `FIREBASE_SERVICE_ACCOUNT_RAFIQ_DEV` in the `firebase-dev` environment.
   - Prefer Workload Identity Federation over a JSON key.
3. Add repository variables: `RAFIQ_DEV_PROJECT_ID`, `RAFIQ_DEV_WEB_API_KEY`, `RAFIQ_DEV_WEB_APP_ID` (the public web config).
4. Run **Rafiq web previews** with `deploy = true`. The run summary prints:
   - `https://<project>.web.app` (Student/Teacher)
   - `https://<project>-admin.web.app` (Admin)
5. App Distribution:
   - Register the Android app `com.techbokra.rafiq.dev` in the dev project.
   - Confirm tester emails or a group name.
   - Then add a distribution step that uploads the CI APK to that group only.
6. Install the APK on at least one physical Android device. Record the device, OS version and results for launch, RTL layout, tab navigation and microphone permission.

## 5. Next steps (after the deliverables above are validated)
- Device validation checklist and screenshots.
- Remove the Kotlin workaround.
- Fix the diff-engine finding.
- Lazy-load Firebase in the portals.
- Plan the root workspace migration (`apps/legacy`).
- Do not start circles, assignments or recitation features until the foundation is signed off.

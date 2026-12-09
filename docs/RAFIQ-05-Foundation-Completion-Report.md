# RAFIQ-05 — Foundation completion report

Branch: `feature/foundation-completion` (stacked on `feature/mobile-firebase-foundation`, PR #2).
Base commit reviewed: `fa318d0`. Legacy prototype baseline: `14ea16c` — **unchanged** (`git diff 14ea16c HEAD -- src server server.ts package.json bun.lock …` is empty).

## 1. Status at a glance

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
| Firebase Hosting dev URLs | **Blocked** | Waiting for the dev project and CI credential (§4) |
| Firebase dev project (Auth, Firestore, rules) | **Blocked** | No Tech Bokra Google access in this session |
| App Distribution | **Blocked** | Needs the dev project and a confirmed tester list |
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
2. **Legacy text-diff false positive.** «شيء» typed with ي is flagged against the Uthmani «شَىْءٍ». The engine was copied unchanged. Fix it in `packages/core` with a test before relying on it, and review with a teacher.
3. **APK signing.** The APK is signed with the Expo template debug keystore. That is fine for internal testers only. A release keystore (EAS credentials or a secured CI secret) is needed before any store track.
4. **Firebase-connected behaviour.**
   - The release APK runs in preview mode: the emulator panel is `__DEV__`-only.
   - A dev-project mobile build needs the real dev `google-services.json`, delivered through CI secrets.
5. **Bundle size.** Each portal bundle is about 800 KB of minified JavaScript, mostly the Firebase SDK. Lazy-load auth and Firestore later.
6. **`expo-system-ui` warning.** Prebuild warns that `userInterfaceStyle` needs `expo-system-ui`. This is cosmetic.
7. **Juz metadata review.** The juz metadata and review intervals must be reviewed by a qualified teacher before learners use them.

## 4. Steps that need Tech Bokra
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

# Phase 3 — Live security and authentication test evidence

- **Project:** `rafiq-dev-techbokra` (Spark plan, development only)
- **Date:** 2026-12-10 (Africa/Cairo)
- **Rules under test:** `firestore.rules`, deployed by GitHub Actions run 48422386727 (keyless WIF), commit `949d874`.
- **Method:** Firebase Auth and Firestore public REST APIs, called with each synthetic user's own ID token. These are the same endpoints the SDKs use, so the deployed rules are what is exercised. The tests ran from the live portal origin. The portals' UI flows were then exercised in a browser.
- **Accounts (synthetic, `example.com`):**

| Account | UID | Role |
|---|---|---|
| `rafiq.qa.student@example.com` | `CUHn78SvNOcRAg4FfytFxQlAvi92` | none — student |
| `rafiq.qa.teacher@example.com` | `Mm2ekedj2NcfXTQrAPq9f6yZ8E52` | `teacher` claim, granted by `grant-role.mjs` |
| `rafiq.qa.admin@example.com` | `1uHG9Rp4TcbBF3YKm1jRuK6Vvwy1` | `admin` claim, granted by `grant-role.mjs` |

Test passwords are random and are not recorded in the repository. The owner can reset them from the Firebase console.

## A. Before any role was granted — 17/17 passed

| # | Test | Expected | Result |
|---|---|---|---|
| 1 | Student ID token carries no `teacher`/`admin` claims | none | ✅ |
| 2 | Student creates own profile (displayName + server `createdAt`) | 200 | ✅ 200 |
| 3 | Second user creates own profile | 200 | ✅ 200 |
| 4 | Student reads own profile | 200 | ✅ 200 |
| 5 | Student updates own `displayName` | 200 | ✅ 200 |
| 6 | Student writes `role: "admin"` into own profile | 403 | ✅ 403 |
| 7 | Student writes `teacher: true` into own profile | 403 | ✅ 403 |
| 8 | Student forges `createdAt` | 403 | ✅ 403 |
| 9 | Student reads another user's profile | 403 | ✅ 403 |
| 10 | Student writes another user's profile | 403 | ✅ 403 |
| 11 | Student lists the `users` collection | 403 | ✅ 403 |
| 12 | Student deletes own profile | 403 | ✅ 403 |
| 13 | Unauthenticated read of a profile | 403 | ✅ 403 |
| 14 | Student writes `circles/c1` (module not implemented) | 403 | ✅ 403 |
| 15 | Student reads `circles/c1` | 403 | ✅ 403 |
| 16 | Student sets own custom claims via `accounts:update` | rejected | ✅ `INSUFFICIENT_PERMISSION` |
| 17 | Student token after that attempt still has no claims | none | ✅ |

## B. After `grant-role.mjs --project rafiq-dev-techbokra --confirm` (run by the owner in Cloud Shell) — 9/9 passed

| # | Test | Expected | Result |
|---|---|---|---|
| 1 | Teacher token carries `teacher: true` | true | ✅ |
| 2 | Admin token carries `admin: true` | true | ✅ |
| 3 | Student token still has no elevated claims | true | ✅ |
| 4 | Teacher reads a student profile (no circle module yet → deny by default) | 403 | ✅ 403 |
| 5 | Admin reads a student profile | 403 | ✅ 403 |
| 6 | Admin lists `users` | 403 | ✅ 403 |
| 7 | Teacher writes `circles/c1` | 403 | ✅ 403 |
| 8 | Admin writes another user's profile | 403 | ✅ 403 |
| 9 | Teacher reads own profile | 200 | ✅ 200 |

## C. Live portal UI — all passed

| Portal | Account | Expected | Observed |
|---|---|---|---|
| https://rafiq-dev-techbokra.web.app | — | Dev-mode banner naming `rafiq-dev-techbokra`; email sign-in (no demo personas) | ✅ |
| same | student | Signs in; profile name loaded from Firestore; role «طالب»; **no** «مساحة المعلم» tab | ✅ |
| same | teacher | Role «طالب · معلم»; «مساحة المعلم» visible; demo data badged «بيانات تجريبية» | ✅ |
| https://rafiq-dev-techbokra-admin.web.app | student | «لا تملك صلاحية المشرف», no admin navigation | ✅ |
| same | admin | Role «طالب · مشرف»; Overview / Roles / Security pages; security page shows the dev project | ✅ |

## D. Keyless CI identity (Workload Identity Federation)

- Pool `github` and provider `github-oidc` are ACTIVE.
- Attribute condition:
  `assertion.repository_id=='1490347620' && assertion.repository_owner_id=='227132386' && assertion.repository=='TechBokra/rafik2u' && assertion.environment=='firebase-dev' && (assertion.ref=='refs/heads/feature/foundation-completion' || assertion.ref=='refs/heads/main')`
- `rafiq-dev-deployer@rafiq-dev-techbokra.iam.gserviceaccount.com`:
  - Bound only to `principalSet://…/attribute.repository_id/1490347620`.
  - **0 user-managed keys.**
- Project roles granted to that service account:
  - `firebasehosting.admin`
  - `firebaserules.admin`
  - `firebaseappdistro.admin`
  - `firebase.viewer`
  - `serviceusage.serviceUsageConsumer`

## Not covered here
- Physical Android device testing: **pending** until the owner provides results. See the checklist in RAFIQ-05.
- Teacher/admin data access paths: none exist yet. Every elevated read/write is correctly denied until those modules are built and tested.

# RAFIQ | رفيق

رفيقك في رحلة القرآن — Quran Learning & Memorization Companion.

مشروع ذو أثر مجتمعي يهدف إلى دعم طلاب القرآن ومعلمي الحلقات في الحفظ والمراجعة والتعلّم المستمر. بدأ كمشروع أولي مستقل، ويجري تطويره الآن ضمن مستودع TechBokra.

## Project status

- Android first; iOS follows after Android validation.
- Firebase / Cloud Firestore is the selected data platform.
- Proposed mobile stack: React Native + Expo + TypeScript, pending device/audio proof of concept.
- Existing React web prototype remains intact at the initial baseline.
- Foundation branches are development-only; nothing here is a production release.

## Development environment (synthetic data only)

- Student & Teacher portal: https://rafiq-dev-techbokra.web.app
- Admin portal: https://rafiq-dev-techbokra-admin.web.app
- Firebase project: `rafiq-dev-techbokra` (Spark, development only). Public identifiers live in `config/firebase-dev.json`.
- CI deploys with keyless Workload Identity Federation from the `firebase-dev` environment only. See [RAFIQ-05 §0](docs/RAFIQ-05-Foundation-Completion-Report.md).

## Repository layout

| Path | What it is |
|---|---|
| `apps/mobile` | Android-first app — React Native + Expo + TypeScript |
| `apps/web` | Student & Teacher web portal — React + Vite, Arabic RTL |
| `apps/admin` | Admin web portal — React + Vite, Arabic RTL |
| `packages/core` | Shared domain logic: claims-only roles, Firebase env guard, review schedule, Quran metadata + text diff (copied from legacy), flagged demo data |
| `packages/shared-types` | Shared domain types |
| `packages/design-tokens` | One visual identity (colors, spacing, type) for mobile and web |
| `packages/web-shared` | Shared web auth session + RTL UI kit used by both portals |
| `firebase/` | Emulator tests for `firestore.rules` and the `grant-role` script |
| root (`src/`, `server/`, `server.ts`) | **Legacy prototype — unchanged** |

Shared packages are consumed through TypeScript paths, Vite aliases and a Metro resolver, so the legacy root `package.json` and `bun.lock` stay untouched. A root workspace can be introduced once the legacy app moves to `apps/legacy`.

### Run locally

```bash
# Web portals (demo mode, no backend)
cd apps/web && npm ci && npm run dev          # http://localhost:5173
cd apps/admin && npm ci && npm run dev        # http://localhost:5174

# Against local Firebase emulators
cd firebase && npm ci && npm run emulators    # separate terminal
cd apps/web && npm run dev:emulator

# Security tests (Firestore rules + role script) on emulators
cd firebase && npm run verify

# Shared logic tests
cd packages/core && npm ci && npm test
```

### Firebase modes

`demo` (default, offline, visibly labelled personas) · `emulator` (`demo-rafiq`, local only) · `dev` (only projects named `rafiq-dev*`; anything containing `prod` is refused). Teacher/admin roles exist only as custom claims granted by `firebase/scripts/grant-role.mjs`.

## Project documents

- [Product definition (AR)](docs/RAFIQ-01-Product-Master.md)
- [Architecture and migration (AR)](docs/RAFIQ-02-Architecture.md)
- [Execution and acceptance plan (AR)](docs/RAFIQ-03-Execution-Plan.md)
- [Foundation runbook](docs/RAFIQ-04-Foundation-Runbook.md)
- [Foundation completion report](docs/RAFIQ-05-Foundation-Completion-Report.md)

## Legacy prototype

The existing root app uses React/Vite, Node/Express, and a speech-to-text recitation engine. Existing scripts are described in package.json. The prototype has not been independently build- or device-validated during this planning phase; do not deploy it against production data.

No credentials, service account keys, real user data or audio recordings belong in source control. Use isolated development resources, test accounts and approved content.

## Contributing

Work on scoped feature branches, submit reviewable pull requests, and preserve the legacy implementation until migration parity is demonstrated. Do not deploy Firebase rules or services to production without explicit approval and validation.

# RAFIQ-04 — Technical foundation runbook (DEV only)
2026-12-09

The original web app remains at repository root. The new Android-first prototype is in apps/mobile. SDK 56 dependency ranges derive from Expo's sdk-56 blank TypeScript template and bundledNativeModules.json; React Native Firebase v27.2.0 is a released candidate, but end-to-end native compatibility remains unverified. No dependency lock is fabricated: create and commit lockfiles after the first successful install. No production Firebase is connected.

## Baseline
At repo root: bun install --frozen-lockfile; bun run lint; bun run build. Record each result separately. Existing legacy app has not been locally installed because network/toolchain are unavailable in this executor.

## Local mobile preview
Use Node 22.13+ or 24; Android SDK and JDK 17 for Android builds. From apps/mobile:
- npm install
- npm run typecheck
- npm run bundle
- npm run android
- npm start

The UI shows explicitly marked student/teacher placeholders; actual roles, circles, memorization and recitation scoring are not implemented. Audio page attempts native record, playback and local cache deletion only. Verify permission denial, repeat, interruption, backgrounding, 30-second cap, deletion and navigation on a real phone. Do not use real learner recordings. No upload/streaming.

## Firebase local testing
From firebase/: npm install; npm run verify. This invokes only a Firestore emulator for demo-rafiq with the checked-in rules. Java 21 recommended for emulator. Rules allow only self-profile creation/read/update, deny query/list, role changes and all unimplemented collections. These are initial tests, not a complete production authorization model.

For full local Auth and Firestore: npm run emulators. Emulator endpoints: auth 9099, firestore 8080. No deploy script, no default real project alias.

Native emulator app: copy apps/mobile/google-services.emulator.example.json to apps/mobile/google-services.json (ignored by Git). It uses a synthetic demo-rafiq project with no real credentials, matching the emulator project ID. This fixture is for local emulator development only; validate it on Android before use. The configuration rejects other project IDs. Configure EXPO_PUBLIC_RAFIQ_FIREBASE_MODE=emulator in apps/mobile/.env; Android virtual device uses host 10.0.2.2. For USB physical device run adb reverse tcp:9099 tcp:9099 and adb reverse tcp:8080 tcp:8080, then set EXPO_PUBLIC_RAFIQ_EMULATOR_HOST=127.0.0.1. Rebuild the native dev client when plugins/config change. Use fake accounts only. Emulator mode is disabled outside __DEV__.

## Remaining gates
- Complete locked install, TypeScript, Android JS bundle and actual Android compile/device test.
- Approve dev Firebase project and app ID before cloud connectivity; no production/billing changes.
- Test emulator sign-in, password reset, profile read/write and cross-user authorization.
- Validate native audio, then implement authenticated temporary upload and measured speech benchmark.
- Account deletion, App Check, membership roles, canonical religious content, minors safeguards and production privacy remain release blockers.

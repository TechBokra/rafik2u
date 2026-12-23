# RAFIQ-14 — selective integration plan for `feature/v0.4`

**Status:** plan only. Nothing from v0.4 is integrated in RAFIQ-14. `feature/v0.4` stays as the reference branch and is not merged, rebased or deleted.

## 1. Where v0.4 stands against the current baseline (`2af8015`)
- v0.4 branched from `5840b91`. Since then the integration branch gained 34 commits: RAFIQ-12 (isolated audio playback, ward/extra UX) and RAFIQ-13 (Google sign-in, separate Android variant). v0.4 has 13 commits that are not on the baseline.
- **Already on the baseline, byte-identical:** `firestore.rules` (deletion tombstone), `packages/core/src/accountDeletion.ts`, `packages/web-shared/src/accountDeletion.ts`, the deletion rules and script tests (merged earlier via PR #20).
- **Only on v0.4:** `core/outbox.ts` (+ tests), `core/reminders.ts` (+ tests), `mobile/reminders.ts`, mobile and web deletion screens and device cleanup, background/lock-screen playback, the server-only reads in both repos, the v0.4 emulator flows.
- **Conflicts:** `apps/mobile/src/audio.tsx` (v0.4 lock-screen code vs RAFIQ-12's isolated players); `apps/mobile/src/store.tsx` (v0.4 outbox and deletion wiring vs RAFIQ-13 Google sign-in); `apps/mobile/app.config.js` (v0.4 plugins vs the Google variant config).
- **Conclusion:** a direct merge would silently drop or mis-merge RAFIQ-12/13 behaviour. Each feature is **re-applied on the current integration branch as its own PR**, using v0.4 as the source and its tests as the acceptance bar.

## 2. Order and plan per feature

| Order | Feature | Why this position | Work | Tests that must pass | Device items (Omar) |
|---|---|---|---|---|---|
| 1 | **Daily reminders** | Self-contained; no data-path change | Port `core/reminders.ts`, `mobile/reminders.ts` incl. the hardening commit `8a8b0ce` (logged sync, cancel-all fallback, visible permission error); `expo-notifications` plugin; reminder screen in More | core reminder tests; v0.4 emulator flows 11–13 and 13a, with Maestro `permissions` set explicitly (Maestro grants every permission by default — learned in v0.4) | Reminder arrives; none on a completed day; restored after reboot; refused permission explained |
| 2 | **Background audio and lock-screen playback** | Touches the audio engine that passed Omar's tests 4–5 | Re-implement on RAFIQ-12's per-occurrence players: only the active player calls `setActiveForLockScreen`; stale callbacks still rejected; `enableBackgroundPlayback` in app config; recording stops when the app leaves the foreground; settings toggle | Existing audio unit tests; v0.4 emulator checks (media session PLAYING with metadata, 90 s locked, lock-screen pause/play) | Omar tests 4–5 again plus background/lock screen |
| 3 | **Account deletion (Android + web UI), with Google re-authentication** | Required before a public Play release; core and rules already live | Port mobile `DeleteAccountScreen`, `localCleanup.ts`, store wiring; web `#delete-account` page. **New:** re-authentication by provider: password accounts keep the password check; Google accounts re-authenticate with a fresh Google credential (Android: new `GoogleSignin.signIn` → `reauthenticateWithCredential`; web: `reauthenticateWithPopup`). Cancelled picker = nothing deleted. Accounts with both providers can use either. Change `DeletionBackend.reauthenticate(password?)` to `reauthenticate(method)` | Existing 7 core + 8 rules + 3 script tests; new core tests for provider selection and Google cancellation; live deletion test (password); Auth-emulator test with a fake Google credential | Delete a **test** Google account; interrupt and resume; other device signs out |
| 4 | **Offline outbox and reliable sync** | Highest risk: changes the core save path; benefits from RAFIQ-14's crash-safe storage | Port `core/outbox.ts`, `loadServer` (server-only reads) in mobile `repo.ts` and `web-shared/studentRepo.ts`, store wiring. Outbox keys per uid (`rafiq.outbox.v1.<uid>`) stored via the new atomic file storage. Re-check against the guest-transfer journal and Google account switching | 10 outbox unit tests; live `outbox` phase (multi-day offline, original dates, conflicts kept until resolved, account switching, restart); RAFIQ-14 atomic-storage tests | Omar's v0.4 checklist §3–4 on the Google variant |

Each PR targets `feature/foundation-completion`, is reviewed before merge, and is followed by its device items before the next PR starts.

## 3. Rules for the integration
- No change to production, signing identities, Firebase configuration or WIF.
- Keep both Android packages (`com.techbokra.rafiq.dev`, `com.techbokra.rafiq.dev.google`) installable side by side without uninstalling.
- Emulator and CI results are recorded as such, never as device certification.
- After all four features: a combined device round, then the 0.4.0 version bump.

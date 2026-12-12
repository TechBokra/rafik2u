# Rafiq — release acceptance criteria (updated Phase 8)

Two different gates. **Emulator and CI results never count as physical-device certification.**

## Gate 1 — v0.4.0 internal release (merge `feature/v0.4` → integration)
| # | Criterion | Evidence | Status |
|---|---|---|---|
| 1 | Unit and rules tests green (core 154, rules incl. deletion 8 + scripts 3) | CI `foundation checks` | ✅ |
| 2 | Live tests against deployed dev rules: sync, concurrency, import, isolation, offline outbox, **account deletion** | `live-core` on v0.4 (rerun after rules propagation) | ✅ |
| 3 | Browser microphone regression incl. denied permission | `web-preview` live-e2e (9/9) | ✅ |
| 4 | Emulator: background playback, lock-screen controls, reminders, reboot, denied notifications | `android-preview` → `emulator-v04` (run 48755302350, 13/13) | ✅ emulator only |
| 5 | **Omar's physical-device results** reviewed: offline days + sync, conflict resolution, account switching, app restarts, reminders, lock screen, account deletion | `RAFIQ-08-device-checklist-ar.md` filled by Omar | ☐ **blocking merge** |
| 6 | No silent loss of progress: offline sessions stay until confirmed or explicitly resolved; original dates kept | unit + live outbox tests; Omar's check | ✅ tests / ☐ device |

## Gate 2 — public release (Play production)
| Area | Criterion |
|---|---|
| Content rights | ≥ 1 recitation `approved` with written evidence on file (preferably a teaching edition); release gate passes with only approved sources; sources page matches |
| Scholarly | `SCHOLARLY-REVIEW-CHECKLIST.md` §1, §2 and §4 signed; Tajweed lessons visible only when §3 signed |
| Legal & site | Owner-approved privacy policy, terms, deletion page, support contact, published at `rafiq.tech-bokra.com`; site built with `RAFIQ_SITE_FINAL=1` |
| Play | Every item in `PLAY-RELEASE-CHECKLIST.md`; Data safety matches the build; target audience decided |
| Infrastructure | Production Firebase project approved and created; rules deployed; budget/cap decision recorded; read optimization done or Blaze enabled |
| Signing | Upload key generated and stored per `APP-SIGNING-KEYS.md`; Play App Signing enrolled |
| Accessibility | `ACCESSIBILITY-REVIEW.md` A1–A3 fixed; device TalkBack pass |
| Quality | Physical devices: at least one low-end Android (≤ 3 GB RAM, Android 10–12) and one recent (Android 15–16); closed test with no crash or data-loss reports open |
| Scope | Only the frozen v0.4 scope (below) |

## Scope freeze after v0.4.0
Not in this stage: teachers, circles, guardian-management platform, AI recitation assessment, advertising, monetization, iOS implementation. Work after v0.4.0 is limited to release readiness, fixes, rights, accessibility and the read-cost optimization.

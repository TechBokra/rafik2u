# RAFIQ-10 — Phase 7 report: 0.3.2 stabilization, v0.4.0 preview, release readiness

**Date:** 2026-12-10.

**Guardrails held throughout:**
- **Never touched:** production, billing, WIF, deployment permissions, `main`.
- **Never done:** inviting testers, accepting agreements, or sending external correspondence.

> Emulator and CI results are **not** physical-device certification. Omar's device test of 0.3.x is still pending.

## Track A — 0.3.2 stabilization (merged: PR #17 → `feature/foundation-completion`)

### Changes
| Item | What changed | Evidence |
|---|---|---|
| **Disjoint ranges in ayah review** | `uncoveredRanges()` returns exact disjoint segments. A tracked page between memorized ranges is reviewed only as a page, so there are no duplicate revision assignments. The UI plays each segment. | 5 new unit tests (e.g. Al-Baqarah 1–24 with page 3 tracked → 1–5 and 17–24) |
| **Guest import during account switches** | The import is journaled with the guest data: claim → import → commit → finalize (compare-and-swap). See below. | 7 failure-injection tests |
| **Browser microphone coverage** | A Playwright test against the **deployed** portal checks: Permissions-Policy on both portals, the policy the browser actually enforces, record → playback → delete, and the guidance shown on denial. It was proven to fail on 0.3.1's `microphone=()`. | live job, run 48580667764 |
| **Unapproved audio on the public dev portal** | Playback requires a server-granted `tester`/`admin` custom claim. No new Firestore write path was added. Guests see a notice, no audio URL is ever formed, and the browser test proves no request reaches an audio host. Reading, memorizing and recording stay open. | unit tests + browser e2e + emulator `grant-role` test |

**Journaled import behaviour:**
- A switch mid-import never redirects the import.
- A failed import is never offered to another account; the same account is offered «إكمال النقل».
- Guest work done during the import is never reset.
- Archive or reset failures are retried at start-up.
- A double confirmation runs only one import.

### Results
- **Core:** 133 tests.
- **Rules emulator:** passed, plus the `tester` claim case.
- **Live e2e:** 11/11.
- **Browser:** all app checks passed. The denial case timed out because CI's headless Chromium ignores `--deny-permission-prompts`, so it now rejects `getUserMedia` deterministically. That fix is on `fix/mic-denied-e2e` (7/7 locally) and is **waiting for a PR**: GitHub's API returns HTTP 500 for every PR-creation request from this session.
- **APK 0.3.2 (118):** App Distribution release `7d94nmie55sdg`, sha256 `addfbbd9…f786`. No testers invited.
- **Android emulator e2e:** passed.

**Owner action — granting a tester access to listen on the web portal:**
`cd firebase && npm run grant-role -- --project rafiq-dev-techbokra --uid <UID> --role tester --confirm`
This needs approved operator credentials. The tester then signs in again.

## Track A — v0.4.0 development preview (branch `feature/v0.4`, not merged)

| Feature | Implementation | Evidence |
|---|---|---|
| **Background and lock-screen playback** | Uses expo-audio background mode plus lock-screen play/pause with surah, ayah and reciter shown. It is a setting, on by default. Recording never runs in the background. | Native build succeeds (preview APK run 48601584641). **No device test yet** |
| **Optional local reminders** | Uses expo-notifications, local only. Off by default; the permission is asked only when the learner enables it. Schedules one-shot reminders for the next 28 study days, skips a completed day, and is rebuilt on every change. | 4 schedule tests. **No device test yet** |
| **Offline memorization and revision with an account** | A per-account durable outbox (see below). | 9 unit tests + **2 live tests on the real dev Firestore**: two offline days replayed with their original dates and accepted by the live rules; a conflict kept after repeated syncs |
| **Offline audio downloads** | Not built: no recitation source has verified permission. | — |

**How the outbox works:**
- The session is written to the device **before** any network attempt.
- Sessions replay in order with their **original date** through the idempotent transactional commit.
- A lost reply is recognised on replay, so a session is never saved twice.
- **Nothing is discarded automatically.** A conflict waits in «المزيد ← المزامنة» for the learner to choose: save what still applies, retry, or discard.
- An account's offline copy is removed on sign-out only if nothing is pending.

**Finding fixed by the live test:** Firestore reads answer from the local cache while offline. The outbox now decides "online" with **server-only reads** (`getDocsFromServer`). A regression test covers it.

## Track B — official site and release readiness (branch `site/rafiq-website`, not merged)

**Website preview** (private link): https://claude.ai/artifact/Gjv7uNPC8g5bwBK2TRt17F
- **Pages:** home, privacy, terms, support and sources & rights. Arabic first, with English summaries on the legal pages.
- **Exposure:** no dev-portal links and no audio. A visible draft banner and `noindex` stay until approval.
- **Accuracy:** the privacy policy matches the implemented data handling; there are no analytics, ads or trackers in the code.
- **Blanks for the owner:** legal name and address, contact emails, response times, deletion period, governing law, and minimum age or guardian consent.
- **Not yet published.** No DNS or hosting has been configured for `rafiq.tech-bokra.com`.

**Documents:**
- `docs/AUDIO-RIGHTS-REGISTER.md` — per-recitation register, likely rights holders (to confirm), and licensed alternatives;
- `docs/drafts/rights-letters.md` — letters L1–L6 (National Media Authority/Sono Cairo, heirs, EveryAyah, Quran.Foundation, King Fahd Complex, a living reciter). **Not sent;**
- `docs/QURAN-FOUNDATION-REGISTRATION.md` — updated: direct CDN streaming is covered by the terms, so no backend is needed; the registration fields are prepared;
- `docs/PRODUCTION-READINESS.md` — five gates to a public release.

## Blockers and decisions for the owner
1. **GitHub PR creation** returns HTTP 500 for this session. Please open, or allow me to retry, the PRs for `fix/mic-denied-e2e`, `site/rafiq-website` and (when ready for review) `feature/v0.4`.
2. **Quran.Foundation registration** and acceptance of its terms.
3. **Approve and send letters L1–L6**, and choose a fallback if the Egyptian permissions fail.
4. **Fill the website blanks** (legal review recommended); then hosting and DNS for `rafiq.tech-bokra.com`.
5. **Grant `tester` claims** to the accounts that should hear recitations on the web dev portal.
6. **In-app account deletion** is required before Google Play. It needs a rules change; planned for the next release.
7. **Omar's device results** for 0.3.2, before v0.4.0 goes to devices.

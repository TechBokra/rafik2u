# RAFIQ-03 — Execution & Acceptance Plan
Version: 0.1 (working draft) | 2026-12-09

## Delivery rules

- main remains the legacy reference until an approved PR. Small scoped branches/PRs; no production deployment.
- Each task has scope, acceptance tests and a dependency; no placeholder counted as implemented.
- A real Android device and a controlled Firebase development project are required before claiming mobile validation.
- Current status: source baseline inspected; full build and device tests not yet verified.
- No real student data until security, content, privacy and age/consent gates pass.

## Phase 0 — Foundation

| ID | Task | Acceptance |
|---|---|---|
| FND-01 | Baseline and product direction | Source SHA, scope, decisions and pending decisions documented |
| FND-02 | Build/toolchain check | Clean checkout, install locked dependencies, existing build/typecheck results recorded |
| FND-03 | Architecture decision record | RN/Expo provisional; document migration and criteria for audio spike |
| FND-04 | Firebase DEV | Project ID supplied/created under owner control; emulator config; no prod deployment |
| FND-05 | CI | Build/typecheck/test in PR; dependency lock; no secrets |
| FND-06 | Native skeleton | Android development build on device, Arabic RTL navigation |
| FND-07 | Audio spike | Record, playback, authenticated sample upload, cancellation/denied permission, reconnect trial |

Gate: FND-06/07 actual device test determines final mobile stack. Do not claim Firebase connected until configuration is verified.

## Phase 1 — Identity & data

| ID | Task | Acceptance |
|---|---|---|
| AUTH-01 | Firebase Auth | Sign in/out, reset flow, session handling and test users |
| SEC-01 | Roles and membership | deny defaults; user cannot self-approve teacher role |
| SEC-02 | Emulator rules suite | cross-user and cross-circle reads/writes denied; authorized flows pass |
| PRIV-01 | Privacy and retention | permissions, no default audio retention, account deletion; age/consent controls approved before minors |

## Phase 2 — Quran and memorization

| ID | Task | Acceptance |
|---|---|---|
| QUR-01 | Canonical Quran dataset | source, version, reference IDs, surah/ayah counts, specialist approval |
| QUR-02 | Reader | RTL, large fonts, offline access; consistent verse IDs |
| MEM-01 | Extract domain logic | deterministic unit tests against reference behavior |
| MEM-02 | Study plan and review | offline progress, sync, duplicate-event prevention |
| MEM-03 | Today screen | actual activity drives progress; no sample metrics in production |

## Phase 3 — Learning circles

| ID | Task | Acceptance |
|---|---|---|
| CIR-01 | Teacher registration/approval | admin approval required for teacher privileges (pending policy approval) |
| CIR-02 | Circle and invitation | join only authorized circle; expiration/revocation; no discoverable child directory |
| CIR-03 | Assignments | individualized or group, approved verse range, due date |
| CIR-04 | Submissions and assessment | student submits; teacher evaluates; automated and teacher assessment separate |
| CIR-05 | Teacher dashboard | correct counts, scoped access, removal and revocation tested |

## Phase 4 — Voice and learning

| ID | Task | Acceptance |
|---|---|---|
| VOI-01 | Recitation API | verify ID token, authoritative reference, request quotas, safe logging |
| VOI-02 | Batch practice | record/send/evaluate/retry, transient audio removal confirmed |
| VOI-03 | Accuracy benchmark | specialist-labelled correct/incorrect/noisy examples; with/without hints; measured error metrics |
| VOI-04 | Streaming | native capture, interruptions and reconnect, timeouts, measured device performance |
| VOI-05 | Release flag | switch off if accuracy/cost/safety unacceptable; no unvalidated tajweed claims |
| LRN-01 | Supporting learning content | only reviewed versioned modules; defer full library until later |

## Phase 5 — Pilot

- Recruit consenting adults first unless child protection gates are satisfied; target 3–5 teachers and 30–50 students subject to availability.
- Test cheap/older Android devices, weak networks, offline/online sync, permission denial, app close/resume, account switch, large font, RTL and accessibility.
- Track weekly retention, assignment completion, task completion time, teacher feedback, STT error metrics and usage cost.
- Monitor incidents and define rollback. Publish only after acceptance by product, technical and content reviewers.

## Immediate sequence

1. Commit foundation documents for review.
2. Confirm product decisions and DEV project ownership/permissions.
3. Create scoped foundation branch for tooling, baseline build and Android spike.
4. Run emulator and device gates; then implement data model and core student journey before circles.
5. Keep founder involved in decisions, tests and implementation tasks.

No production resources, secrets, real user records or paid service activation are part of this documentation-only change.

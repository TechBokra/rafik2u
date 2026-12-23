# Rafiq — Google Play Data safety: draft answers

**Draft for owner review — not submitted.** It must match the published privacy policy and the release build exactly. Re-verify against the final build (dependencies can add collection, e.g. Firebase SDK device identifiers).

## 1. Overview answers
| Question | Draft answer | Basis |
|---|---|---|
| Does the app collect or share any required user data types? | **Yes — collects; does not share** | Optional account stores plan/progress in Firestore |
| Is all user data encrypted in transit? | **Yes** | Firebase SDKs use TLS |
| Do you provide a way for users to request that their data is deleted? | **Yes** — in-app and web (`delete-account.html`) | v0.4.0 deletion flow |
| Account creation | Users can create an account (email + password). Account is **optional**; guest mode works without one | |
| Data deletion URL | `https://rafiq.tech-bokra.com/delete-account.html` (after publishing) | |

## 2. Data types (only when the learner creates an account)

| Data type (Play category) | Collected? | Shared? | Optional? | Purpose | Notes |
|---|---|---|---|---|---|
| Personal info → **Email address** | Yes | No | Yes (account optional) | Account management | Firebase Authentication |
| Personal info → **Name** | Yes | No | Yes | App functionality (greeting) | Display name the user types; may be a nickname |
| App activity → **Other user-generated content / in-app actions** | Yes | No | Yes | App functionality (sync plan and progress across devices) | Plan settings, memorized pages/ayahs, review schedule, day and session history |
| Audio → **Voice or sound recordings** | **No** | No | — | — | Recordings stay on the device; never uploaded. Processed only locally → not "collected" in Play's definition |
| Device or other IDs | **Verify** | No | — | Firebase may process an installation/instance ID for Auth | Confirm from the final dependency list; no analytics or advertising SDK is included |
| Location, contacts, photos, financial, health, messages, web history | No | — | — | — | |
| Crash logs / diagnostics | **No** (no Crashlytics or analytics) | — | — | — | If crash reporting is added later, update this form first |

## 3. Security practices section
- Data encrypted in transit: yes.
- Users can request deletion: yes.
- Committed to Play Families Policy: **only if** the owner decides the app targets children (see `TARGET-AUDIENCE.md`).
- Independent security review: no.

## 4. Consistency checks before submission
- ☐ Privacy policy lists the same data, the same purposes and the deletion paths.
- ☐ Guest mode stores nothing on servers (true today: guest data is local only).
- ☐ Reminders are local notifications; no push service, no FCM token collected (true today: `expo-notifications` local scheduling only).
- ☐ Audio streaming requests go to the recitation host (e.g. Quran.Foundation CDN), which receives the IP address and requested file like any web request — mention the host in the privacy policy (already in the draft's third-parties section).

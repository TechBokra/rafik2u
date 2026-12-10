# Rafiq — technical designs for the next release (after 0.3.1)

**Status: design only. Nothing here is implemented.** Following the Phase 6 instruction, none of these start until the 0.3.1 corrections are accepted after Omar's physical-device results.

**Constraints that hold throughout:**
- Firebase Spark plan with no paid services.
- Expo SDK 56 / RN 0.85.
- Existing architecture: core logic is pure and shared, with thin platform shells.
- Recordings stay local.
- No automated assessment.

---

## 1. Background and lock-screen playback

**Goal.** Listening continues when the screen locks or the learner switches apps, with play/pause on the lock screen and in the notification.

**Platform facts** (expo-audio, current docs):
- The config plugin's `enableBackgroundPlayback: true` adds the Android media-playback foreground service and the `FOREGROUND_SERVICE_MEDIA_PLAYBACK` permission. On iOS it adds the `audio` background mode.
- `setAudioModeAsync({ shouldPlayInBackground: true, interruptionMode: 'doNotMix' })` configures the session.
- On Android, **`player.setActiveForLockScreen(true, metadata)` is required for sustained background playback**. Without it the OS stops audio after about 3 minutes.
- Audio stops automatically when headphones or Bluetooth disconnect, which is the desired behaviour.

**Design.**
- `apps/mobile/src/audio.tsx` (PlayerProvider) already owns the single app-wide player and the pure `queueReducer`. Two changes are needed:
  1. On `load`, call `setActiveForLockScreen(true, { title: 'سورة X — آية N', artist: reciter.nameAr, albumTitle: 'رفيق' })`, and update the metadata on every `advance`.
  2. On `stop`/`ended`, call `setActiveForLockScreen(false)`.
- **Lock-screen next/previous:** expo-audio exposes seek buttons, but not queue next/prev. The single-file-per-ayah design needs next = advance the queue. **Option A** (lower risk): play/pause only on the lock screen. **Option B:** the newer `expo-media-session` module (owns audio focus and media controls). Evaluate it only once it is stable for SDK 56. **Recommendation: A.**
- **The recorder must not run in the background.** Recording stays foreground-only. When the app backgrounds while recording, the current `AppState` handling stops and saves the clip. Keep that.
- **Preference:** «متابعة التلاوة عند قفل الشاشة» (default **on** for listening, never for recording).
- **Interruptions:** calls and other apps pause playback, with no automatic resume. The learner taps play. This avoids surprise audio.

**Tests:** pure tests for the metadata builder. On the emulator, a Maestro flow: lock the screen, wait 4 minutes, check that the player status is still `playing`. On a physical device: the checklist §11 items.
**Cost/risk:** no services. The foreground-service declaration needs a Play Console declaration at store release.

## 2. User-requested offline audio downloads (subject to permissions)

**Gate first.** A source can be downloaded only if its rights record allows it. Add `rights.offline: 'allowed' | 'not-allowed' | 'unknown'`. Every source is `unknown` today, so **the feature ships disabled** until at least one source is cleared.
- QF's terms allow user-requested downloads in private storage, with credit and deletion when required, but only for a **registered** app (QURAN-FOUNDATION-REGISTRATION.md).
- EveryAyah sources need explicit permission.

**Design.**
- **Unit of download:** one surah for one reciter, downloaded only on an explicit tap («تنزيل للاستماع دون اتصال»). There are no automatic or background bulk downloads.
- **Storage:** Android `Paths.document/rafiq-audio/<reciterId>/<SSS>/<SSSAAA>.mp3`, which is private app storage, never shared or media storage. Web: not offered in this release, because the Cache API with eviction is not "private storage" in the same sense.
- **Manifest** `rafiq-audio/manifest.json`: `{ reciterId, surah, files: [{ayah, bytes, sha256}], downloadedAt, lastValidatedAt, sourceBase }`.
- **Playback resolution:** `ayahUrl()` stays pure. A platform `resolveAudio(item)` returns a local `file://` URI when the manifest has a valid file, and otherwise the streaming URL.
- **Revalidation:** when online, at most every 7 days (QF's sync expectation), check that the source is still in the catalogue and still allowed. If a source is withdrawn or its rights change, delete its files and tell the learner.
- **Management screen:** «التنزيلات» lists per-surah size, total size, credit («التلاوة: … — المصدر: …») and delete or delete-all buttons. A storage cap (default 500 MB) is shown before each download.
- **Integrity:** compare size and sha256 after download. Delete partial files on failure, and allow resume by re-download.

**Tests:** pure manifest logic (expiry, revalidation decisions, cap), resolver fallbacks, and a guard test that `downloadAllowed()` is false for every source today.

## 3. Offline memorization and revision

**Today:**
- **Guest mode** is fully offline (local repo).
- **Account mode** reads from the Firestore cache. However, `commitSession` uses a **transaction**, and transactions need the server, so saving a session offline fails. The learner sees «تعذّر الحفظ… أعد المحاولة» and nothing is lost, because `sessionId` makes retries idempotent.

**Design: an outbox for account mode.**
1. On commit, a failure caused by being offline puts `{ sessionId, uid, date, input, createdAt }` into a per-account local outbox (`rafiq.outbox.<uid>`, using the same KeyValue layer). Separating per account keeps shared devices safe, the same principle as 0.3.1.
2. The UI applies the session **optimistically**: core `buildSessionWrites()` runs on the cached snapshot, and the projected snapshot is shown with a small «بانتظار المزامنة» badge.
3. On reconnect (NetInfo / `online` event) and at app start, replay the outbox in order through the existing transactional `commitSession(…, sessionId)`. A duplicate is success. A rejection because the work is no longer due (`not due` / `not today`) means another device already did it: drop the item and refresh. Any other error keeps the item for retry.
4. **Date rule (proposed):** a session is saved with the date it was done (`date` in the outbox item). Today the rules accept only today's date (± time-zone slack); the proposal is to accept yesterday as well. A replay older than that is shown to the learner as «لم تُحفظ جلسة …» rather than silently re-dated. This keeps the honest-record principle.
5. **Sign-out** with a non-empty outbox warns the learner. The outbox is not deleted silently and never replays into another account. Its key includes the uid, and the learnerSession owner check guards it.

**Rules impact:** the past-date window for session docs needs a small change plus emulator tests.
**Tests:** outbox replay ordering, duplicate handling, account isolation of outboxes, and the projection matching the server result.

## 4. Local daily reminders

**Design.**
- Use `expo-notifications` **local scheduled notifications** only. There is no push server, no FCM and no cost.
- **Settings:** off by default. The learner turns it on and picks a time («ذكّرني بورد اليوم الساعة …»).
- **Permissions:** Android 13+ asks for `POST_NOTIFICATIONS` at that moment, with an explanation screen first. If the learner refuses, show how to enable it later.
- **Schedule:** one repeating weekly trigger per study day in the plan (`WEEKLY`, weekday + hour + minute). There are no exact alarms, so `SCHEDULE_EXACT_ALARM` is not needed.
- **Content:** fixed, gentle text: «ورد اليوم بانتظارك — بضع دقائق مع القرآن». No streak pressure or guilt wording.
- **No redundant reminders:**
  - when today's day becomes complete, cancel today's instance and re-arm next week's;
  - re-schedule on app start, plan change, or sign-in/out;
  - reminders are per-device and not synced.
- **Shared devices:** reminder settings are per owner (guest or account). Signing out cancels the account's reminders.
- **Web:** not in this release.

**Tests:** a pure schedule builder (plan + time → triggers; complete-today → skip), and an emulator check that notifications are scheduled after permission.

---

## Suggested order and size
1. Background playback (small; high value for listening). Ships with Option A.
2. Local reminders (small).
3. Offline memorization outbox (medium; needs a rules change and tests).
4. Offline downloads (medium; **blocked on audio rights**).

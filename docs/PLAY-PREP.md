# Google Play preparation (draft, updated 2 Jan 2027)

The same material, kept current, is in the web admin dashboard → «Google Play» (source: `packages/core/src/playStore.ts`; listing text in `docs/store/listing-ar.md`).

Status: **preparation only.** Nothing has been submitted to Play, no Play Console form has been filled, and no store build exists. Each item marked **owner** needs the owner's account or decision.

## 1. Permissions in the Android build

From `apps/mobile/app.config.js` and the plugins it loads (expo-audio 56, expo-notifications 56). Checked against plugin source, not against a merged manifest: confirm with `aapt dump permissions` on the next signed build.

| Permission | Added by | Why Rafiq needs it |
|---|---|---|
| `RECORD_AUDIO` | expo-audio | Recording the learner's own recitation when they press record. Recordings stay on the device. |
| `MODIFY_AUDIO_SETTINGS` | expo-audio | Audio routing for playback and recording. |
| `FOREGROUND_SERVICE`, `FOREGROUND_SERVICE_MEDIA_PLAYBACK` | expo-audio (`enableBackgroundPlayback: true`) | Recitation keeps playing with the screen locked (0.6 "background play"). |
| `POST_NOTIFICATIONS` | expo-notifications | Local notifications the learner turns on: follow-up times, daily ayah/hadith/advice, the surprise quiz. No push, no FCM. |
| `RECORD_AUDIO` + speech-service package visibility | expo-speech-recognition | Experimental «التسميع بالكتابة»: on-device recognition only. |
| `RECEIVE_BOOT_COMPLETED` | expo-notifications | Keeps scheduled reminders after a phone restart. |
| `INTERNET` | React Native | Sync, sign-in, streaming recitation. |

Not requested: background recording (`enableBackgroundRecording: false`), location, contacts, camera, exact alarms.

`expo-dev-client` (a development tool) is left out when `EXPO_PUBLIC_RAFIQ_RELEASE=production` (done 23 Dec 2026). Internal builds keep it.

## 2. Foreground service declaration (Play Console → App content → Foreground service permissions)

Type: **Media playback** (`mediaPlayback`).

Draft text for the form:
> Rafiq plays Quran recitation chosen by the user (an ayah, a page, or a memorization passage with repeats). Playback continues when the screen is locked or the user switches apps, and stops when the passage ends or the user presses stop. A media notification with play/pause controls is shown while it plays. The service is only started by the user pressing play.

Play also asks for a short **video** showing the feature: start a passage, lock the screen, show playback continuing and the media notification. **Owner:** record it on a phone with the signed build.

## 3. Data safety form (draft answers)

| Question | Draft answer | Basis |
|---|---|---|
| Data collected | Email address and user ID (account); app activity: memorization plan, progress, sessions, exam results | Firebase Auth + Firestore (`docs/RAFIQ-02-Architecture.md`) |
| Audio recordings | **Not collected**: recorded and kept on the device only | Recorder writes to app storage; no upload path |
| Shared with third parties | No | Firebase is a processor for the app |
| Encrypted in transit | Yes | HTTPS/TLS (Firebase) |
| Users can request deletion | Yes, inside the app (More → Account → Delete account) and on the web | 0.7 batch 3 |
| Data used for ads | No | No ads SDK |

Guest mode keeps everything on the device. **Owner:** confirm before submitting, and publish the privacy policy URL (required).

## 4. Signing fingerprints (Google sign-in, Play App Signing)

Google sign-in on Android needs the **SHA-1** of every certificate that signs a build users install, registered in the Firebase project of that build:

1. **Upload key** (the owner's key in Cloud Shell). Its SHA-256 is known: `3ffb6cd3…4d5357`. Its SHA-1 is not in the repository. **Owner**, in Cloud Shell:
   `keytool -list -v -keystore <keystore> -alias <alias>` → copy the `SHA1:` line.
2. **Play App Signing key.** Play re-signs the app with its own key, so after the first upload copy the SHA-1 from Play Console → Test and release → App integrity → App signing.
3. Add both SHA-1 values to the **production** Firebase project's Android app (not `rafiq-dev-techbokra`), then download its new `google-services.json`.

SHA-1 values are not secrets, but the keystore and its passwords are: never paste them anywhere.

## 5. Still open before any store release
- Production Firebase project and its rules deployment (owner).
- Privacy policy page and support email (owner).
- Live deletion test on the dev deploy, and deleting a test Google account on a phone.
- ~~Rights for the recitation sources in the production channel~~ — MP3Quran approved by the owner on 2 Jan 2027; production builds carry MP3Quran reciters only (`docs/AUDIO-RIGHTS-REGISTER.md`).
- Production package ID (owner decision; permanent after the first upload).
- Store listing text and screenshots.

# RAFIQ-12 — Founder feedback / 0.3.3 internal candidate

Source: Omar's physical-device checklist for 0.3.2 (119), 11 December 2026. Identifying details and the original report are not committed.

| Feedback | Implementation / follow-up |
| --- | --- |
| Splash not seen | Do not add an artificial startup delay. Verify cold launch and onboarding on a fresh install separately. |
| Amount/days unclear | Display selected amount, day count and select-all option. |
| Recitation and highlighted ayah mismatch | Each queue occurrence has a distinct platform player and generation; reject stale callbacks; highlight only confirmed playback. Device validation of audio file content and visual alignment still required. |
| Partial memorization and next day | Clear selected end and saved segment, scroll to the next segment after save, home shows exact new and previous review ranges. Rollover on midnight/foreground. Regression test: 1–3, then 4–5, then optional 6, next day next surah + review. |
| After completing ward allow more | Explicit optional extra work, one contiguous segment (up to five ayahs) or one page at a time, daily ceiling 40 ayahs/10 pages; unchanged plan; ordinary quota still enforced. Writes use existing session/progress/day shape. Extra is disallowed before the required ward and review are done. |
| Account import confirmation unclear | Explain explicit transfer choice, preserve account and guest history. |
| Repeated microphone permission | Request only on recording, no repeated prompt after denial in the same app lifetime, recovery through Settings; OS can revoke permissions. |
| Automatic recitation correction | Future research only, qualified scholarly review and reliable assessment needed. No audio uploaded. |

## Acceptance
- Existing Firebase rules unchanged; test core, rules, both web portals and guest Android artifact.
- On physical Android, separately check real files (Al-Nas and Al-Falaq in default reciter and one other reciter), five repeated ayahs, change reciter mid-play, pause/resume, offline retry and return from background.
- Start with a test plan of five ayahs: confirm three, then two. Check two remaining immediately, then no extra unless explicitly chosen. Test the extra passage and verify next day advances from the actual saved progress. Check matching progress on web and phone.
- Keep APK package and signer compatible with build 119; never require uninstall as a routine update. Google Android authentication needs a stable private signing certificate and dedicated follow-up, not the publicly shared template debug key.
- Verify recording permission, the denied case and recording/playing again. Do not treat automated emulator evidence as physical-device certification.

No production, app distribution invitations, billing, claims or WIF changes. Teacher/circle concepts, iOS, monetization, AI assessment and v0.4 integration remain outside this candidate.

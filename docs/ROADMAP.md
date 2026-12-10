# Rafiq — product roadmap (individual learner focus)

**Vision:** a personal Quran memorization and revision companion with a positive community impact. Core loop: **Listen → Memorize → Self-recite → Review → Progress.**
**Platforms:** Android first; student web portal alongside; iOS later (same Expo codebase). The admin portal covers administration, content and operations.

## Done
| Release | What |
|---|---|
| 0.1 (Phase 1–3) | Monorepo; isolated dev Firebase (Spark) with keyless deploys (WIF); deny-by-default rules; verified Quran text |
| 0.2.x (Phase 4) | First student journey: plans, page-based memorization and spaced review, sync web↔Android, inventory, idempotent sessions, bundled Quran font |
| **0.3.0 (Phase 5)** | Brand identity; redesigned journey UX; guest mode + safe import; verified reciters (Egyptian first) with repetition; self-recitation recording (local only, mic bug fixed); ayah-based targets with surah progression; Tajweed module (gated); admin content review |

## Next (proposed, pending Omar's input)
1. **Omar's device test of 0.3.0** → fix list (checklist: `docs/RAFIQ-08-device-checklist-ar.md`).
2. **Listening polish:** lock-screen/background playback (needs a media-session service), playback speed, pause between repetitions, an A–B loop within one ayah.
3. **Offline:** user-requested download of a surah's audio, stored privately on the device (allowed by the Quran.Foundation terms; EveryAyah permission to confirm).
4. **Memorization methods** (configurable, teacher-reviewed): "3×3" cumulative linking, gradual hiding of words, warm-up linking with the previous page.
5. **Tajweed lessons live** once a named, qualified reviewer approves them; example audio from the catalogue.
6. **Reminders:** a daily local notification at a chosen time (no server).
7. **Community impact (light, private by default):** optional shareable milestone cards (e.g. "أتممت جزء عمّ"). No social feed.
8. **iOS build** once Android is stable on real devices.
9. **Production readiness:** separate production Firebase project (needs owner approval and the billing decision), privacy policy, store listing.

## Explicitly out of scope (for now)
Teachers, circles and guardians (archived concept, PR #5); messaging/social features; Hadith; AI or automated recitation and Tajweed assessment; monetization; paid services.

## Decisions needed from Omar
- Default reciter and edition (currently Al-Husary, teaching edition), and which reciters to keep.
- Default daily amount (5 ayahs) and whether to show the "ربط" warm-up every day.
- Who reviews the Tajweed content.
- Wording and tone of the home screen and onboarding (Egyptian vs neutral Arabic).

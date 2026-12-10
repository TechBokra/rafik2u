# Rafiq — product roadmap (individual learner focus)

**Vision:** a personal Quran memorization and revision companion with a positive community impact. Core loop: **Listen → Memorize → Self-recite → Review → Progress.**
**Platforms:** Android first; student web portal alongside; iOS later (same Expo codebase). The admin portal covers administration, content and operations.

## Done
| Release | What |
|---|---|
| 0.1 (Phase 1–3) | Monorepo; isolated dev Firebase (Spark) with keyless deploys (WIF); deny-by-default rules; verified Quran text |
| 0.2.x (Phase 4) | First student journey: plans, page-based memorization and spaced review, sync web↔Android, inventory, idempotent sessions, bundled Quran font |
| 0.3.0 (Phase 5) | Brand identity; redesigned journey UX; guest mode + safe import; verified reciters (Egyptian first) with repetition; self-recitation recording (local only, mic bug fixed); ayah-based targets with surah progression; Tajweed module (gated); admin content review |
| **0.3.1 (Phase 6)** | Internal beta stabilization: ayah-level revision (partial pages, short surahs); explicit guest import and account isolation on shared devices; audio content verification and per-source rights with a production release gate (RAFIQ-09) |

## Next (proposed, pending Omar's input)
1. **Omar's device test of 0.3.1** → fix list (checklist: `docs/RAFIQ-08-device-checklist-ar.md`, including the 0.3.1 additions). The items below start only after this.
2. **Audio rights** (owner): Quran.Foundation registration and permissions per source (`docs/AUDIO-SOURCES.md` §3, `docs/QURAN-FOUNDATION-REGISTRATION.md`). This blocks any public release and offline downloads.
3. **Listening polish:** background/lock-screen playback (designed in `docs/NEXT-RELEASE-DESIGNS.md` §1), playback speed, pause between repetitions, an A–B loop within one ayah.
4. **Offline:** saving sessions offline with an account (outbox, §3 of the designs); user-requested audio downloads in private storage (§2), **only for sources whose rights allow it**.
5. **Memorization methods** (configurable, teacher-reviewed): "3×3" cumulative linking, gradual hiding of words, warm-up linking with the previous page.
6. **Tajweed lessons live** once a named, qualified reviewer approves them; example audio from the catalogue.
7. **Reminders:** a daily local notification at a chosen time, with no server (designs §4).
8. **Community impact (light, private by default):** optional shareable milestone cards (e.g. "أتممت جزء عمّ"). No social feed.
9. **iOS build** once Android is stable on real devices.
10. **Production readiness:** separate production Firebase project (needs owner approval and the billing decision), privacy policy, store listing.

## Explicitly out of scope (for now)
Teachers, circles and guardians (archived concept, PR #5); messaging/social features; Hadith; AI or automated recitation and Tajweed assessment; monetization; paid services.

## Decisions needed from Omar
- Default reciter and edition (currently Al-Husary, teaching edition), and which reciters to keep.
- Default daily amount (5 ayahs) and whether to show the "ربط" warm-up every day.
- Who reviews the Tajweed content.
- Wording and tone of the home screen and onboarding (Egyptian vs neutral Arabic).

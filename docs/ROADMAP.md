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

## Done since 0.3.1
| Release | What |
|---|---|
| 0.3.4–0.5.0 | Device-feedback fixes, guest-transfer safety, exact ayah-level memorized coverage, written quiz with deterministic correction |
| 0.6.0 | Comprehensive exam (all question types, by opening words, which-surah, timer); hifz discoverability; daily reminder; lock-screen listening; speed; gradual word hiding |
| 0.7 batch 1 | Fixes from the 0.6.0 reviews; preloaded next ayah; cross-surah passage listening; khatma; missed exam ayahs on Today; R1 research engine |

## Work plan (updated 23 Dec 2026)
This plan includes the Mahyay team's lessons (`claude/` project doc, 23 Dec).

**Owner decision, 21 Dec:** no more phone review rounds until the website beta test, which uses the dev link with a small group. Work faster.

### A. Content foundation (before the website beta)
1. **One page index for the whole app, from the King Fahd Complex 1421H print.**
   - Built from the QUL layout (CC BY 4.0), with its SHA-256 pinned.
   - quran-meta differed from this print on 25 pages.
   - Done in 0.7.
2. **Licence register and in-app sources.**
   - `docs/CONTENT-LICENSES.md`, with a hash for every file.
   - The «عن رفيق» page reads its sources list from one shared place.
   - Done in 0.7.
3. **Quran text provenance — done in 0.7 (owner decision, 23 Dec): Tanzil Uthmani, the same pinned file as Mahyay.** Pause marks are not in this edition; a file with marks can replace it later after the same checks.
   *Notes from before the switch:*
   - The current text comes from the `quran-json` package (a repackaging of QuranEnc; deprecated; its licence statements conflict).
   - Move to **Tanzil Uthmani with pause marks**. The copy in Mahyay has no pause marks, so it needs a download from tanzil.net. Alternatively, confirm QuranEnc's terms.
   - The build script for the Tanzil switch is ready. It separates the basmala prefix, including the shadda variant in 95:1 and 97:1.
   - The switch also needs:
     - re-checking the font and the written-quiz tests against the new encoding (sukun forms, U+06DF/06E3/06EA/06EB);
     - Aṣ-Ṣāffāt 130 counts as two words in Tanzil.
### B. Memorization value
4. **Mutashabihat and similar ayahs** (QUL, CC BY 4.0, vendored). *Self-recitation card done in 0.7; review notes and quiz distractors next.*
   - Shown in self-recitation only after the text is revealed.
   - A "beware of confusing it with…" note in long-range review.
   - Hard distractors in «من أي سورة؟».
5. **Khatma formula — done in 0.7:**
   - daily portion = remaining pages ÷ remaining days, rounded up (spreads any delay);
   - pages read today do not shrink today's target;
   - consecutive khatmas wrap after page 604;
   - optional split over the five prayers.
6. **Numbers become settings**, not constants: exam sizes, hide levels, khatma options, repetitions.
### C. Audio
7. **MP3Quran as a second audio source.**
   - Its site states that all rights are open to any visitor or developer.
   - It serves full-surah files plus per-ayah timing, so playback seeks within the surah file.
   - The producers' rights in the original recordings stay a separate question, recorded in the audio rights register.
   - **Needs:** mp3quran.net allowed in this workspace's network settings, so it can be tested.
8. Quran.Foundation registration and the per-source permissions (owner) stay in place for the existing sources.
### D. Website beta (dev link, small group)
9. Merge to `feature/foundation-completion` → dev web at rafiq-dev-techbokra.web.app, plus a short checklist for the testers.
### E. Before any store or public release
10. Account deletion in the app (v0.4 integration step 3) — **built in 0.7 batch 3** (Android + web, password or Google re-authentication, resumable, device cleanup). Live deletion test runs on the dev deploy after merge; deleting a test Google account on a phone is still to do.
11. Play Console: foreground-service declaration and video for lock-screen playback.
12. SHA-1 fingerprints for Google sign-in (upload key + Play App Signing).
13. Production Firebase project, budget and privacy policy (owner decisions).
### F. Research
14. **R1 hidden mushaf with on-device recognition.**
    - Plan: `docs/research/RAFIQ-R1-Hidden-Mushaf-Recognition.md`.
    - Next step: a browser prototype behind a hidden route.
    - No accuracy claims; no uploads.

## Explicitly out of scope (for now)
Teachers, circles and guardians (archived concept, PR #5); messaging/social features; Hadith; AI or automated recitation and Tajweed assessment; monetization; paid services.

## Decisions needed from Omar
- Default reciter and edition (currently Al-Husary, teaching edition), and which reciters to keep.
- Default daily amount (5 ayahs) and whether to show the "ربط" warm-up every day.
- Who reviews the Tajweed content.
- Wording and tone of the home screen and onboarding (Egyptian vs neutral Arabic).

**23 Dec 2026 (batch 3, continued):** R1 browser lab built at `#r1` (research only, not measured yet). Play preparation drafted in `docs/PLAY-PREP.md` (permissions, foreground-service text, data-safety draft, SHA-1 steps); the owner items there are still open.

**23 Dec 2026 (afternoon):** 0.7.0 tester round sent to Omar and Abdelrahman (web R1 lab + Android preview build; replies expected 24–25 Dec). Pause marks added from Tanzil's marks edition of the same release (display only; `docs/CONTENT-LICENSES.md`). Store builds no longer include the development client. Open: an intermittent browser-test failure after the khatma reload (the test now prints what the page shows when it happens).

# Quran text: canonical source and every display-only transformation

**Canonical text:** `packages/quran-text/data/quran-hafs.json`, Hafs ʿan ʿĀṣim, Madani mushaf, 604 pages, 114 surahs, 6236 ayahs.
- Source: KFGQPC Uthmani text via quranenc.com (`quran-json@3.1.2`, CC BY-SA 4.0), cross-checked against `quran-meta@7.1.0`.
- SHA-256: `bdb90db0e8c46d43c6f39641cb6b84a06ee18bf52f2bd37bc9a51ed2674d8d0a`, verified on every CI run (`npm run verify`).

**Rule:** the stored text is never modified. Anything below happens only at display or matching time, on a copy, and is listed here. Adding a transformation requires an entry in this file and a test.

| # | Where | What | Why | Scope | Test |
|---|---|---|---|---|---|
| 1 | `toDisplayText()` in `packages/quran-text/src/index.ts` | U+0657 → U+08F0, U+065E → U+08F1, U+0656 → U+08F2 (6,643 occurrences) | KFGQPC writes open tanween with code points that the bundled Amiri Quran font doesn't draw; U+08F0–08F2 are the standard open-tanween code points the font supports | Display only (web, Android, admin) | `check-font.mjs` (exactly 3 code points change, nothing else); HarfBuzz: 6236 ayahs, 0 missing glyphs |
| 2 | Highlighting the playing ayah (web `.ayah.on`, Android `Text` style) | Background colour on the whole ayah | Shows which ayah the audio is reciting | Display only | Each audio file = one ayah (`audio-verify.yml`) |
| 3 | Self-recitation step («النص مخفي») | The passage is replaced by a neutral placeholder | Recite from memory | Display only; the text is not changed, just not shown | — |
| 4 | Ayah number markers ﴿١﴾ | Added between ayahs in the UI font, outside the Quran text | Navigation | Display only | — |
| 5 | Basmala heading before ayah 1 (not Al-Fatiha, At-Tawbah) | Shows the text of 1:1 above the surah | Mushaf convention | Display only | — |
| 6 | `lettersOnly()` in `packages/core/src/tajweed.ts` | Removes diacritics, reads the dagger alef as alef, unifies alef/yeh forms | **Matching only**: checks that a Tajweed example word occurs in its ayah. The result is never displayed | Tests and the admin review screen | `tajweed.test.ts` (also checks the stored text is untouched) |

There is no other transformation, no automated recitation or Tajweed assessment, and no text is generated or paraphrased as Quran.

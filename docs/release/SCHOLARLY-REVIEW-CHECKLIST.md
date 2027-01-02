# Rafiq — Quran text and Tajweed scholarly review checklist

**For:** a qualified reviewer chosen by Omar (ijāzah in Hafs ʿan ʿĀṣim, or equivalent recognized qualification). The reviewer signs each section; the signed copy is kept with the release record. Nothing here is self-certified by the development team.

**Reviewer:** ⟦name⟧ · **Qualification:** ⟦ijāzah / institution⟧ · **Date:** ⟦⟧ · **Build reviewed:** ⟦version, device⟧

## 1. Quran text (all builds)
| # | Check | How | Signed |
|---|---|---|---|
| T1 | The text is the Madani mushaf, Hafs ʿan ʿĀṣim, from the KFGQPC source, unchanged | Compare the SHA-256 in `QURAN-TEXT-TRANSFORMS.md` with CI; spot-check pages | ☐ |
| T2 | Rendering: every ayah displays with correct letters, harakāt, sukūn shapes, shadda, small letters (ۥ ۦ), madd sign, waqf marks | Review a sample: Al-Fātiḥa; Al-Baqara 1–20, 255, 282; Yā-Sīn 1–12; Juzʾ ʿAmma in full; pages with sajda marks | ☐ |
| T3 | Open tanween (تنوين متتابع) shows correctly after the display-only code-point mapping (transformation #1) | Pages containing 2:19, 4:10, 79:1–5 etc. | ☐ |
| T4 | Ayah numbers, surah headings and the basmala placement (none before At-Tawba; 1:1 counted in Al-Fātiḥa) | Surah starts across the mushaf | ☐ |
| T5 | Page boundaries match the 604-page Madani mushaf | 20 random pages vs the printed mushaf | ☐ |
| T6 | Waqf (stop) signs and sajda marks appear where the printed mushaf has them | Sample pages | ☐ |
| T7 | Hidden-text self-recitation replaces the text with a neutral placeholder and never shows partial or altered text | Self-recitation step | ☐ |
| T8 | Highlighting during audio marks the **correct ayah** for the playing file | Listen to 10 ayahs across 3 surahs per approved reciter | ☐ |
| T9 | Ayah-level memorization splits never cut an ayah; revision starts and ends on ayah boundaries | Today/plan screens | ☐ |

## 2. Recitations (each approved reciter)
| # | Check | Signed |
|---|---|---|
| R1 | Riwāya is Hafs ʿan ʿĀṣim (or labelled correctly if another) | ☐ |
| R2 | File-to-ayah mapping correct for the sample (incl. basmala handling at surah starts) | ☐ |
| R3 | Recording quality adequate for learning (no clipping, cuts mid-word) | ☐ |
| R4 | Attribution shown matches the source's requirements | ☐ |

## 3. Tajweed lessons (gated — shown to learners only after this section is signed per lesson)
| # | Check | Signed |
|---|---|---|
| J1 | Rule definitions correct for Hafs from al-Shāṭibiyyah at the chosen level (Tuḥfat al-Aṭfāl / al-Jazariyya) | ☐ per lesson |
| J2 | Madd counts stated match the chosen ṭarīq | ☐ |
| J3 | Every example points to the right word in the right ayah (CI already verifies the word exists) | ☐ |
| J4 | No statement implies the app assesses recitation | ☐ |

## 4. Product wording
| # | Check | Signed |
|---|---|---|
| W1 | Arabic UI wording about the Quran, memorization and revision is respectful and accurate | ☐ |
| W2 | Nothing presents app output as a ruling or ijāza; teacher review is recommended where appropriate | ☐ |

Record the signed outcome by updating `review` in `packages/core/src/tajweed.ts` (lessons) and the release record (text, recitations).

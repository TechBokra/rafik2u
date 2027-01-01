# Content licence register (Rafiq)

Every content file shipped in the app has a row here. Each row gives the source, the licence as read on the source's own page, the SHA-256 of the committed file, and what was done to it.

Rule (adopted 23 Dec 2026, from the Mahyay team's lessons):
- No file is added before its licence has been read on its source page.
- The row is written in the same commit as the file.
- The file's hash is pinned in a test or build script, so a silent upstream change fails the build.
- Sources are listed in the app under «عن رفيق» (`CONTENT_SOURCES_AR` in `packages/core`).

The rows were copied from the Mahyay repository (`TechBokra/mahyay`, `content/LICENSES.md`, commit 63248d1), which recorded each licence from its source page in December 2026. **Check the licence again before taking a newer version of any file.**

## Text and Mushaf data

| File | Source | Licence | SHA-256 | Processing | Status |
|---|---|---|---|---|---|
| `packages/quran-text/sources/tanzil-quran-uthmani.txt` → `data/quran-hafs.json` | [Tanzil Quran Text (Uthmani 1.1)](https://tanzil.net/), Copyright (C) 2007-2026 Tanzil Project. Same file as Mahyay | CC BY 3.0 with [Tanzil terms](https://tanzil.net/docs/Text_License): verbatim copies only, credit Tanzil, link tanzil.net, keep the notice | `bf4f57b968d03f4131c070b1e285da9be0e0a108a21c910e872801ca273312c8` | Copied verbatim with its notice, which is also kept in `data/MANIFEST.json`. The basmala prefix of ayah 1 (surahs 2–8, 10–114) is separated for display; no character is changed. This edition has no pause marks; they come from the marks edition below | In use since 0.7. It replaced `quran-json@3.1.2` (a QuranEnc repackaging with inconsistent licence statements, deprecated) |
| `packages/quran-text/sources/tanzil-quran-uthmani-marks.txt` → `data/pause-marks.json` | Same Tanzil release, downloaded from tanzil.net on 23 Dec 2026 with «Include pause marks» (Uthmani, text with aya numbers, no sajdah/rub-el-hizb/tatweel options) | Same as above | `54ea3b2f689f39dec2808361fec957f62a965ae029dcde7f9f21d65a844448e5` | Copied verbatim. The build checks that removing the standalone mark tokens gives the pinned text exactly (all 6,236 ayahs) and that the notice is identical. The 4,364 marks (ۖ ۗ ۘ ۙ ۚ ۛ ۜ) are stored as positions, apart from the canonical text, and are used for display only | Added in 0.7 (Mushaf and passage display). The same download without marks matched the pinned text file byte for byte, so both are the same release |
| `packages/quran-text/sources/qul-madani-lines-1421.tsv` | [Digital Khatt (KFGQPC V2 1421H print) layout, QUL / Tarteel](https://qul.tarteel.ai/resources/mushaf-layout/digital-khatt-kfgqpc-v2-1421h-print-layout), converted by Mahyay's `tools/quran/build_madani_layout.py` | CC BY 4.0 | `2e990f9a7b189b9b734157377cac9d0be5b7516c705b49134633fc898a44b993` | Only the first ayah line of each page is used, to build the page index | In use since 0.7. It replaced quran-meta's page index, which differed from the 1421H print on 25 pages |
| `packages/quran-text/sources/qul-mutashabihat.json` | [Mutashabihat ul Quran, QUL](https://qul.tarteel.ai/resources/mutashabihat/mutashabihat-ul-quran) | CC BY 4.0 | `1ea1c32b57831b65de59e486ff7722ceadd56680c3bb7bcc4c4c4e5783c5ff56` | Word positions converted to Tanzil numbering by Mahyay; 6 entries past the end of their ayah were dropped | Added for the 0.7 mutashabihat feature |
| `packages/quran-text/sources/qul-similar-ayah.json` | [Similar Ayah, QUL](https://qul.tarteel.ai/resources/similar-ayah/similar-ayah) | CC BY 4.0 | `ca9764c0c8572f2ab4e09ff14ce9515d7135891aa9a7eb91dc9bf673fc5e8cd2` | Word positions in Tanzil numbering | Added for the 0.7 similar-ayah feature |
| `packages/quran-text/fonts/AmiriQuran-Regular.ttf` | Amiri Quran | SIL OFL 1.1 (`fonts/OFL.txt`) | — | — | In use |

**Word numbering:**
- QUL-derived files use Tanzil word numbering. In ayah 1 of every surah except al-Fatiha and at-Tawbah, this counts the 4 basmala words, so subtract 4 there.
- Aṣ-Ṣāffāt 130 («إِلْ يَاسِينَ») is two words in Tanzil.

## Audio
See `docs/AUDIO-RIGHTS-REGISTER.md`.

Candidate source: MP3Quran. Its privacy page states: «جميع الحقوق متاحة للجميع و يحق لأي زائر أو مطور استخدام اي مادة أو رابط من الموقع».
- It publishes full-surah files with per-ayah timing (`/api/v3/ayat_timing`).
- The statement covers MP3Quran's own grant only. The original producer's rights in a recording (for example Egyptian Radio) are a separate question.

## Not usable (as of Dec 2026)
- QUL recitations and word timings ("personal use").
- KFGQPC QCF fonts (written permission needed).
- Quranic Corpus morphology (GPL with extra terms).

## Mushaf reading aids (added 2 Jan 2027, from Mahyay)

Copied from Mahyay (TechBokra/mahyay, same owner), whose team reviewed the licences; the rows below mirror Mahyay's `content/LICENSES.md`. Built by `packages/quran-text/scripts/build-content.mjs`, which pins each file's SHA-256 and checks every reference against the Quran index. The texts are shown as written; nothing is mixed into the Quran text.

| File (in `packages/quran-text/sources/content/`) | Source | Licence | Use |
| --- | --- | --- | --- |
| `tafsircenter-mukhtasar-ar.jsonl` (6,236 ayahs) | «المختصر في التفسير», Tafsir Center for Quranic Studies — Hugging Face `tafsircenter/tafsir-mcp-data` at dbbfa775 (quran.db, QuranTafseer.Mukhtasarar), via Mahyay | CC BY 4.0 (commercial use allowed) | Ayah panel → التفسير. Credit shown under the text |
| `qul-wajiz-wahidi-ar.jsonl` (1,510 entries) | «الوجيز في تفسير الكتاب العزيز», al-Wahidi (d. 468 AH) — QUL `qul-wajiz-wahidi`, via Mahyay (HTML tags removed there) | Public domain per the QUL resource page | Ayah panel → التفسير → الوجيز. «لم يعلّق الواحدي على هذه الآية» where no entry exists |
| `tafsircenter-surah-info.jsonl` (114) | Surah stats and aims (surah_stats, surahGoals), Tafsir Center, same dataset | CC BY 4.0 | Ayah panel → عن السورة |
| `tanzil-metadata-quarters.json` | Quran Metadata 1.0, Copyright (C) 2008-2009 Tanzil.info (quarterStarts, sajdas), via Mahyay `core:content` | CC BY 3.0 | Page header: juz, hizb and quarter starts |

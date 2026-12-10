# Rafiq — Quran audio sources, rights and verification

**Status:** in use from release 0.3.0 (development). Audio is **streamed** ayah by ayah from the original hosts. Rafiq does not re-host, modify or upload recordings. The reciter and source are credited wherever audio plays.

## 1. Catalogue (Egyptian reciters first)

| id | Reciter | Edition | Country | Host | Folder |
|---|---|---|---|---|---|
| `husary-muallim` *(default)* | Mahmoud Khalil Al-Husary | Teaching edition (المعلّم) | EG | EveryAyah.com | `everyayah.com/data/Husary_Muallim_128kbps/` |
| `husary` | Mahmoud Khalil Al-Husary | Murattal | EG | EveryAyah.com | `everyayah.com/data/Husary_128kbps/` |
| `minshawi-murattal` | Mohamed Siddiq Al-Minshawi | Murattal | EG | Quran.Foundation | `verses.quran.foundation/Minshawi/Murattal/mp3/` |
| `minshawi-teacher` | Mohamed Siddiq Al-Minshawi | Teaching, with children repeating | EG | EveryAyah.com | `everyayah.com/data/Minshawy_Teacher_128kbps/` |
| `abdulbasit-murattal` | Abdul Basit Abdul Samad | Murattal | EG | Quran.Foundation | `verses.quran.foundation/AbdulBaset/Murattal/mp3/` |
| `abdulbasit-mujawwad` | Abdul Basit Abdul Samad | Mujawwad | EG | Quran.Foundation | `verses.quran.foundation/AbdulBaset/Mujawwad/mp3/` |
| `minshawi-mujawwad` | Mohamed Siddiq Al-Minshawi | Mujawwad | EG | Quran.Foundation | `verses.quran.foundation/Minshawi/Mujawwad/mp3/` |
| `tablawi` | Mohamed Mahmoud Al-Tablawi | Murattal | EG | EveryAyah.com | `everyayah.com/data/Mohammad_al_Tablaway_128kbps/` |
| `alafasy` | Mishary Rashid Alafasy | Murattal | KW | Quran.Foundation | `verses.quran.foundation/Alafasy/mp3/` |

Mahmoud Ali Al-Banna was also verified, but only a 32 kbps set exists, so it is left out on quality grounds.

## 2. Verification (automated, `.github/workflows/audio-verify.yml`)

For every catalogue entry, CI checks the following from GitHub's network, with no credentials:
1. `001001.mp3` returns 200 with an audio MIME type.
2. **Alignment:** for each of the 114 surahs, the file for the last ayah exists and the file for ayah count + 1 does **not** (228 requests per reciter). The counts come from the verified Hafs dataset.
3. **Duration sanity** (ffprobe): 2:282, the longest ayah, runs over 45 s and over 5 × the length of 108:1.
4. The app's catalogue (`packages/core/src/audio.ts`) may only contain verified folders. Otherwise the job fails.

Each file is exactly one ayah, so the ayah highlighted on screen is, by construction, the one playing. The basmala before ayah 1 (except Al-Fatiha and At-Tawbah) uses the reciter's recording of 1:1, the usual convention for ayah-by-ayah sets.

## 3. Rights and attribution

- **Reciters' recordings** remain the property of their owners (reciters, their estates, and the broadcasters or labels that produced them). Al Quran Cloud, which serves the same files, says the recitations are not its own and that it holds no rights to them. It also says personal and educational use is generally fine, while commercial use may lead the owners to ask for removal.
- **Quran.Foundation (Quran.com):** its Developer Terms let developers use the APIs and content inside their own apps. Apps must credit Quran.Foundation and the original creators, must not rehost or redistribute, and may only store content privately, on the user's device, for user-requested downloads.
- **EveryAyah.com:** a long-standing public source of ayah-by-ayah files. Its terms page wasn't reachable during this review, so no explicit licence was found. We treat it the same way: streaming only, attribution, personal and educational non-commercial use.
- **What Rafiq does:** free, non-commercial, educational use. Audio is streamed and never re-hosted. The reciter and host are shown with every player («التلاوة: الشيخ … — المصدر: …») and on the About screen. Monetization is out of scope.

**Owner actions before any public release:**
1. Register a Quran.Foundation developer account and accept its terms for Rafiq.
2. Write to EveryAyah (or move those reciters to Quran.Foundation-hosted equivalents) to confirm permission.
3. Decide whether an offline-download feature is wanted. That needs the private-storage rules above.

The King Fahd Complex audio offers a clear free licence for apps, but its reciters aren't Egyptian. It's an option if a fully licensed set becomes a requirement.

## 4. Runtime behaviour

- Foreground playback only, with no background audio. Leaving the app, a call, or losing audio focus pauses playback.
- A failed load or a 20 s load timeout gets one silent retry, then a visible message and a «إعادة المحاولة» button. An ayah is never skipped silently.
- Repetition: each ayah 1–20×, the passage 1–20× (the UI offers 1/3/5/7/10 and 1/2/3). The session player and the mushaf share one app-wide player, so two recitations can never overlap.
- Recordings of the learner (self-recitation) are separate; see the recordings section in RAFIQ-08.

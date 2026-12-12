# Rafiq — Quran audio sources, rights and verification

**Status:** internal testing only (0.3.0 – 0.3.1). No source is approved for a production release yet (§3). Audio is **streamed** ayah by ayah from the original hosts. Rafiq does not re-host, modify or upload recordings. The reciter and source are credited wherever audio plays.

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

## 2. Verification — availability is not content

Two separate CI checks run in `.github/workflows/audio-verify.yml`, with no credentials.

**2a. Availability and layout** (`e2e/scripts/audio-verify.mjs`). This proves the files exist where the app expects them:
1. `001001.mp3` returns 200 with an audio MIME type.
2. **Folder alignment:** for each of the 114 surahs, the last ayah's file exists and the file for ayah count + 1 does **not** (228 requests per reciter).
3. **Duration sanity:** 2:282 runs over 45 s and over 5 × the length of 108:1.
4. The app's catalogue may only contain folders that passed. Otherwise the job fails.

These checks only show that a file *is there*. They do not show what the file contains.

**2b. Content of a representative sample** (`e2e/scripts/audio-content.mjs`, new in 0.3.1). For each catalogue reciter, CI downloads 15 ayahs: short and long ones, the first ayahs of several surahs, and the last juz'. It analyses them on the runner, then deletes them. Nothing is uploaded or re-hosted.

| Check | How | Catches |
|---|---|---|
| Decodes completely | `ffmpeg -v error -f null` | truncated or corrupt files |
| Not silent | `volumedetect` mean > −50 dB, max > −25 dB | placeholder or silent files |
| Distinct content | sha256 differs across the sample | one file served for several ayahs |
| Fits the ayah text | seconds per Arabic letter within ×2.6 of the reciter's median | a file holding the wrong ayah |
| Basmala | chromaprint fingerprint of the opening of 4:1, 6:1, 18:1, 67:1, 112:1, 114:1 compared with 1:1. A match must clear max(0.8, control + 0.12), where the control is the opening of 2:255. | ayah-1 files that already include the basmala |
| Teaching editions | median duration ratio against the same reciter's murattal | mislabelled teaching sets |

**Basmala handling.** By default the app plays the reciter's 1:1 before ayah 1, except for Al-Fatiha (where the basmala is ayah 1) and At-Tawbah (which has none). A source whose ayah-1 files already begin with the basmala gets `includesBasmala: true` in the catalogue, and the app then does not prepend 1:1 (unit-tested). The content check compares each source's measured result with its flag.

- For **teaching editions** (Husary Muallim, Minshawi with children), the 1:1 file includes the teaching repetitions. Prepending it is therefore longer than a plain basmala, but it is still a correct recitation.
- The detector was checked locally on synthetic audio: same opening 0.988 against unrelated audio ≤ 0.81, and a wrong flag was caught. Real recordings are measured in CI.
- **Measured on 2026-12-10 (CI run 48566209817):** 9/9 sources pass.
  - **Basmala:** none of the nine sources has the basmala at the start of its ayah-1 files. Every similarity was 0.47–0.69, against controls of 0.51–0.62. The catalogue flags (`includesBasmala` unset) therefore match, and prepending 1:1 is correct for all nine.
  - **Damaged frames:** Husary Muallim 2:282 has 2 damaged MP3 frames but decodes completely (338.5 of 338.5 s). This is reported as a warning.
  - **Teaching editions:** Husary Muallim runs 1.22× its murattal (slower, with pauses), and Minshawi with children 1.86× (repetition).
- The content check is a failing gate by default. The repository variable `AUDIO_CONTENT_ENFORCE=0` would make it report-only.

## 3. Rights — recorded per source; attribution or "non-commercial" is not permission

Each source has its own rights record in code (`rights` in `packages/core/src/audio.ts`). It is shown in the admin portal and enforced at release time:

- `unverified` — no licence or permission on file. Internal testing only.
- `host-terms-pending` — the host publishes developer terms that could cover use, but Tech Bokra has not registered or accepted them, and the rights to the recordings themselves are not cleared. Internal testing only.
- `approved` — written permission or a licence is on file for this exact source. This needs who approved it, the date, and an evidence reference. Only approved sources may ship in a production release.

| Source (id) | Host | Status | Who holds the rights | What is missing for production |
|---|---|---|---|---|
| `husary-muallim` | EveryAyah | unverified | Reciter's estate / original producer (Egyptian Radio or the label); EveryAyah publishes no licence | Written permission from the rights holder, or a licensed equivalent |
| `husary` | EveryAyah | unverified | same | same |
| `minshawi-teacher` | EveryAyah | unverified | same | same |
| `tablawi` | EveryAyah | unverified | same | same |
| `minshawi-murattal` | Quran.Foundation | host-terms-pending | QF hosts the file; QF states that it does not claim the reciters' rights | (1) QF Developer Console account and acceptance of the Developer Terms by Tech Bokra; (2) confirmation of the recording's rights |
| `abdulbasit-murattal` | Quran.Foundation | host-terms-pending | same | same |
| `abdulbasit-mujawwad` | Quran.Foundation | host-terms-pending | same | same |
| `minshawi-mujawwad` | Quran.Foundation | host-terms-pending | same | same |
| `alafasy` | Quran.Foundation | host-terms-pending | same; the reciter's own site may also offer terms | same |

**Quran.Foundation Developer Terms (last updated 2026-11-19), as they affect Rafiq:**
- Recordings on QF audio hosts, including `verses.quran.foundation`, count as QF Content even when fetched by direct URL rather than through the API.
- The licence is tied to the developer's account and credentials. Rafiq currently streams these files without an account, which is acceptable for internal testing at most.
- No rehosting. Server-side copies may be kept for at most one week.
- User-requested offline downloads are allowed in private app storage, with credit, and must be deleted when required.
- Credit both Quran.Foundation and the reciter.
- A public privacy policy and terms of use are required.
- QF reserves rights only in what it owns and does not clear reciters' rights.

The registration steps are in `docs/QURAN-FOUNDATION-REGISTRATION.md`.

**Other options for a cleared set.** The King Fahd Complex offers its murattal recordings for free general use in apps, inside and outside Saudi Arabia. Its page has no formal licence text and no named reciters, so written confirmation is still advisable. Its reciters are not Egyptian.

**How the rules are enforced:**
1. `configureAudioRelease('production')` makes `ayahUrl` refuse any source that is not approved, so a production build cannot even form the URL.
2. The reciter list shows only the sources allowed for the build.
3. `npm run release-gate` (in `packages/core`) with `RAFIQ_RELEASE=production` fails while any catalogue source is unapproved. The dev-preview CI shows the gate's state on every run; it is expected to block today.
4. Dev builds (`internal`) keep the full verified catalogue for testing.

**Public dev portal (0.3.2: actual access control, not just noindex).** The student web portal is reachable by anyone with the link, so its build runs in `allowlist` audio mode (`configureAudioAccess`).
- **Who may listen:** only accounts that carry the server-granted `tester` (or `admin`) custom claim. The owner grants it with `firebase/scripts/grant-role.mjs --role tester --confirm`, using approved operator credentials. Users cannot assign it to themselves, and no new Firestore write path was added.
- **Everyone else:** guests and other accounts see a notice instead of the listen buttons, and the app never forms an audio URL for them. `ayahUrl` throws, which is unit-tested. The browser e2e checks that a guest session makes no request to any Quran audio host.
- **Still open to everyone:** reading, memorizing and recording.
- **Limits:**
  - This is a portal-level control. The audio files themselves stay public on their hosts, which Rafiq does not control.
  - A newly granted claim takes effect after the tester signs in again, or within about an hour when the ID token refreshes.
- **Android:** internal APKs are distributed privately to named testers, so they keep `open` access.

## 4. Runtime behaviour

- Foreground playback only, with no background audio. Leaving the app, a call, or losing audio focus pauses playback.
- A failed load or a 20 s load timeout gets one silent retry, then a visible message and a «إعادة المحاولة» button. An ayah is never skipped silently.
- Repetition: each ayah 1–20×, the passage 1–20× (the UI offers 1/3/5/7/10 and 1/2/3). The session player and the mushaf share one app-wide player, so two recitations can never overlap.
- Recordings of the learner (self-recitation) are separate; see the recordings section in RAFIQ-08.

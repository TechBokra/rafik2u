# Rafiq — audio rights and permissions register

**Purpose:** a single record of the permission status of every recitation Rafiq uses or might use. It must match `rights` in `packages/core/src/audio.ts`, which the production release gate enforces.
**Rule:** a recitation moves to `approved` only with written permission (or a licence) on file for that exact recording, recording **who approved it, when, and the evidence reference**. Attribution, "free", or "non-commercial use" are not permission.
**Status date:** 2026-12-11. **Nothing has been sent or accepted on Tech Bokra's behalf.**

## 1. Current catalogue (all internal testing only)

| # | Catalogue id | Recording | Host Rafiq streams from | Original producer / likely rights holders *(to confirm)* | Status | What is needed | Draft letter |
|---|---|---|---|---|---|---|---|
| 1 | `husary-muallim` | Al-Husary — *al-Mushaf al-Muʿallim* (teaching edition) | EveryAyah.com | Egyptian Radio (now the National Media Authority, الهيئة الوطنية للإعلام) and its distributor Sono Cairo (صوت القاهرة); the reciter's heirs | **unverified** | Written permission from the producer/distributor for per-ayah streaming in a free app; confirm whether the heirs must also consent; confirm the provenance of EveryAyah's copy | L1, L2, L3 |
| 2 | `husary` | Al-Husary — murattal (Egyptian Radio, 1960–61) | EveryAyah.com | as above | **unverified** | as above | L1, L2, L3 |
| 3 | `minshawi-teacher` | Al-Minshawi — teaching edition with children | EveryAyah.com | Producer to identify (Egyptian Radio / Sono Cairo or another label); the reciter's heirs | **unverified** | Identify the producer; then as above | L1, L2, L3 |
| 4 | `tablawi` | Al-Tablawi — murattal | EveryAyah.com | Egyptian Radio / Sono Cairo (to confirm); the reciter's heirs | **unverified** | as above | L1, L2, L3 |
| 5 | `minshawi-murattal` | Al-Minshawi — murattal | Quran.Foundation | QF hosts the file but does not clear reciter rights. Underlying recording: Egyptian Radio (1965 murattal project) / Sono Cairo (to confirm) | **host-terms-pending** | (a) Tech Bokra registers with QF and the owner accepts the Developer Terms; (b) recording-level permission or QF's confirmation of its licence for this file | L4, then L1 |
| 6 | `minshawi-mujawwad` | Al-Minshawi — mujawwad | Quran.Foundation | as above (producer to identify) | **host-terms-pending** | as above | L4, L1 |
| 7 | `abdulbasit-murattal` | Abdul Basit — murattal | Quran.Foundation | Egyptian Radio (1965 murattal project) / Sono Cairo (to confirm); heirs | **host-terms-pending** | as above | L4, L1, L2 |
| 8 | `abdulbasit-mujawwad` | Abdul Basit — mujawwad | Quran.Foundation | producer to identify; heirs | **host-terms-pending** | as above | L4, L1, L2 |
| 9 | `alafasy` | Mishary Alafasy — murattal | Quran.Foundation | The reciter (living) and his own publishing channels | **host-terms-pending** | QF registration + permission from the reciter's office (often granted for non-commercial apps, but **must be in writing**) | L4, L6 |

**Excluded from the catalogue:** Al-Banna (verified technically but only 32 kbps; and the same rights questions apply).

## 2. Quran.Foundation obligations (applies to rows 5–9)

These come from the QF Developer Terms and FAQ. They cover direct CDN streaming whether or not the API is used.
1. Register a Tech Bokra account in the Developer Console. The owner reviews and accepts the terms; Claude does not.
2. Credit Quran.Foundation **and** the reciter wherever QF audio plays. Rafiq already shows «التلاوة: … — المصدر: Quran.Foundation (Quran.com)».
3. Do not rehost QF files. Server copies may be kept for at most one week. User-requested offline downloads are allowed only under the conditions in the terms (private app storage, credited, deleted when required).
4. Publish a privacy policy and terms of use. Drafts are in `site/` for owner review.
5. There is no need for a paid backend for direct streaming.

The registration checklist is in `docs/QURAN-FOUNDATION-REGISTRATION.md`.

## 3. Licensed fallback — King Fahd Complex (priority 1, Phase 8)

**Evidence on file (public, 2026-12-11):**
- The Complex's page `qurancomplex.gov.sa/en/?p=3979` states that, with the approval of the Minister of Islamic Affairs, it offers the digital copies of the recitations on that page for free general use in computer apps, broadcasting, websites, and the public and private sectors, inside and outside Saudi Arabia. It adds a disclaimer of responsibility for technical errors from using the copies. It states no attribution or non-modification conditions and gives no request procedure.
- The murattal listing `qurancomplex.gov.sa/en/category/moratal` offers ayah-by-ayah downloads for: Khalid Al-Muhanna (Hafs), Mohammed Ayyoub (Hafs), Ali Al-Huthify (Hafs, Qaloon, Shu'bah), Maher Al-Muaiqly (Hafs). All are murattal. **No teaching (muʿallim) edition is offered there.**

**Proposed catalogue rows (not yet in `audio.ts`; status `published-general-permission` → owner decision):**

| # | Candidate id | Recording | Host | Why | Status |
|---|---|---|---|---|---|
| K1 | `kfgqpc-ayyoub` | Mohammed Ayyoub — murattal, Hafs | Complex download (would need self-hosting or an approved host) | Slow, clear murattal — the closest to a teaching pace among the offered recordings | candidate — owner to approve |
| K2 | `kfgqpc-huthify` | Ali Al-Huthify — murattal, Hafs | as above | Imam of al-Masjid an-Nabawi; per-ayah files | candidate — owner to approve |

**Before marking any K-row `approved`:** (1) owner reads the source page and records the decision and date in §5; (2) send L5 (asks the Complex to confirm the scope covers a free app's per-ayah streaming and offline download, and any attribution wording); (3) decide hosting — the Complex offers downloads, not a streaming CDN, so serving needs Firebase Hosting/Storage within the free tier or another approved host (cost check required; no paid service without approval).

**Teaching edition gap:** none of the licensed fallbacks provides a muʿallim edition. The preferred teaching editions (Al-Husary, Al-Minshawi with children) remain gated on L1/L2. Option: K1 with Rafiq's own repeat/slow controls as the interim teaching aid.

## 4. Official contact channels (verification status)

| Party | Channel found | Verified from | Status |
|---|---|---|---|
| King Fahd Complex | Website lists "Working Hours and Contact Information" and "Contact Us" pages, but no address was retrievable | qurancomplex.gov.sa | **Not verified** — owner to open the site's contact page and record the address |
| Quran.Foundation | `info@quran.foundation` (general inquiries); developer status inquiries per the Connected Apps page | quran.foundation home page; api-docs.quran.foundation | **Verified (official site)** |
| National Media Authority (Maspero) | Official site `maspero.eg`; it lists Sono Cairo among its companies | maspero.eg "about" page | Site verified; **no email/form recorded yet** |
| Sono Cairo | Government-owned; under the NMA | NMA about page; encyclopaedic sources | **No direct channel verified** — route L1 through the NMA |
| EveryAyah.com | Site not reachable from this environment | — | **Not verified** |
| Heirs | — | — | Only if the producer says heirs must consent (L2) |

## 5. Other licensed alternatives

| Option | What it offers | Open points |
|---|---|---|
| A **living reciter's own** permission (e.g. Alafasy, or a contemporary Egyptian qari) | Direct written permission is usually simpler than archival radio rights | Per-reciter letter (L6) |
| **Commissioned recording** for teaching | Full rights owned or licensed by Tech Bokra; can be designed for memorization | Cost and time — an owner decision; the no-paid-services rule applies |

## 6. Change log

| Date | Recording | Change | By | Evidence |
|---|---|---|---|---|
| 2026-12-10 | all | Register created; all `unverified` / `host-terms-pending` | Claude (prepared for owner) | — |
| 2026-12-11 | K1, K2 | Added as candidates from the Complex's published free-use offer; **not approved** | Claude (prepared for owner) | qurancomplex.gov.sa/en/?p=3979; …/category/moratal |

## 7. Draft letters (not sent)

These are in `docs/drafts/rights-letters.md`. Each needs the owner's approval, the sender's name and contact details, and **must be sent by Tech Bokra, not by Claude**.

- **L1** — National Media Authority / Sono Cairo (Arabic)
- **L2** — Reciters' heirs (Arabic template)
- **L3** — EveryAyah.com (English): provenance of its files
- **L4** — Quran.Foundation (English): registration and recording rights
- **L5** — King Fahd Complex (Arabic): written confirmation of the free-use offer
- **L6** — A living reciter's office (Arabic/English template)

## MP3Quran (added 23 Dec 2026, 0.7)
- **Source:** https://www.mp3quran.net. One file per surah under `https://cdn.mp3quran.net/audio/<folder>/SSS.mp3`. Per-ayah timing comes from `https://www.mp3quran.net/api/v3/ayat_timing?surah=S&read=R` (milliseconds; ayah 0 is the basmala or opening). The server supports byte ranges, so seeking works.
- **Statement on the site** (privacy page, section «الحقوق»): «جميع الحقوق متاحة للجميع و يحق لأي زائر أو مطور استخدام اي مادة أو رابط من الموقع». The page does not address commercial use explicitly.
- **Status:** `approved` since 2 Jan 2027 — **owner decision** («اعتمد MP3Quran», Tech Bokra, in the Rafiq project chat). Evidence: the statement above (MP3Quran's own grant). Residual risk, accepted by the owner: the rights of each recording's original producer or estate are not separately cleared. Before 2 Jan 2027 the status was `host-terms-pending`.
- **Reciters in the app** (timing id → folder, read from the API on 23 Dec 2026):

  | Timing id | Folder | Reciter |
  |---|---|---|
  | 112 | muhammad-minshawi/r1 | Minshawi, murattal |
  | 114 | muhammad-minshawi/r3 | Minshawi, muallim |
  | 118 | mahmoud-husary/r1 | Husary, murattal |
  | 53 | abdulbasit-abdulsamad/r3 | Abdul Basit, murattal |
  | 121 | mahmoud-banna/r1 | Al-Banna, murattal |
  | 106 | muhammad-tablawi/r1 | Tablawi, murattal |
  | 123 | mishary-alafasy/r1 | Alafasy, murattal |
- The Mahyay team asked MP3Quran for written confirmation (no reply yet). Nothing has been sent from Rafiq.

### «الاستماع» — whole surahs from the MP3Quran catalogue (added 2 Jan 2027)
- The reciter list comes from `https://www.mp3quran.net/api/v3/reciters?language=ar` at run time (cached 7 days); files play from MP3Quran's servers (`*.mp3quran.net`, https only).
- Basis: MP3Quran's statement on its privacy page that any visitor or developer may use any material or link from the site. Producers' and reciters' rights are not separately cleared.
- Gate: approved with the rest of MP3Quran on 2 Jan 2027 (owner decision). `fullSurahListeningAllowed()` is now true in every build, and on the web MP3Quran reciters play for everyone; Quran.Foundation and EveryAyah sources stay internal/allow-listed and are left out of production builds.

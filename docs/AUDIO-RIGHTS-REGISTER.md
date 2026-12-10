# Rafiq — audio rights and permissions register

**Purpose:** a single record of the permission status of every recitation Rafiq uses or might use. It must match `rights` in `packages/core/src/audio.ts`, which the production release gate enforces.
**Rule:** a recitation moves to `approved` only with written permission (or a licence) on file for that exact recording, recording **who approved it, when, and the evidence reference**. Attribution, "free", or "non-commercial use" are not permission.
**Status date:** 2026-12-10. **Nothing has been sent or accepted on Tech Bokra's behalf.**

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

## 3. Licensed alternatives, if Egyptian permissions cannot be established

| Option | What it offers | Open points |
|---|---|---|
| **King Fahd Complex** recitations | The Complex states its murattal recordings are offered for free general use in apps | No formal licence text and no reciter list on the public page; confirm in writing (L5). The reciters are not Egyptian |
| A **living reciter's own** permission (e.g. Alafasy, or a contemporary Egyptian qari) | Direct written permission is usually simpler than archival radio rights | Per-reciter letter (L6) |
| **Commissioned recording** for teaching (e.g. a qualified Egyptian teacher records a murattal or teaching edition for Rafiq) | Full rights owned or licensed by Tech Bokra; can be designed for memorization | Cost and time — an owner decision; the no-paid-services rule applies |

## 4. Change log

| Date | Recording | Change | By | Evidence |
|---|---|---|---|---|
| 2026-12-10 | all | Register created; all `unverified` / `host-terms-pending` | Claude (prepared for owner) | — |

## 5. Draft letters (not sent)

These are in `docs/drafts/rights-letters.md`. Each needs the owner's approval, the sender's name and contact details, and **must be sent by Tech Bokra, not by Claude**.

- **L1** — National Media Authority / Sono Cairo (Arabic)
- **L2** — Reciters' heirs (Arabic template)
- **L3** — EveryAyah.com (English): provenance of its files
- **L4** — Quran.Foundation (English): registration and recording rights
- **L5** — King Fahd Complex (Arabic): written confirmation of the free-use offer
- **L6** — A living reciter's office (Arabic/English template)

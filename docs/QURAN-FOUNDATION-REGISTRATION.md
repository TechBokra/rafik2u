# Quran.Foundation registration — what Tech Bokra needs to prepare

**Purpose:** use Quran.Foundation-hosted recitations in Rafiq beyond internal testing.
**Status:** not registered. Nothing has been submitted or accepted on Tech Bokra's behalf.
**Sources:** the QF Developer Terms (last updated 2026-11-19) and the Connected Apps onboarding guide at api-docs.quran.foundation, both read on 2026-12-10. Re-check them before submitting, because QF can change them.

> Registration covers **QF's own terms only**. QF states that it does not clear reciters' rights. Each recitation still needs its own rights confirmation before production (see AUDIO-SOURCES.md §3). Registration alone does not move any source to `approved`.

## 1. Who registers and accepts

- **Account owner:** a Tech Bokra representative who has authority to bind the company. The terms bind the organisation when accepted on its behalf. Recommended: the product owner, using a company email address rather than a personal one.
- **Accepting the terms is a legal decision.** Claude has not accepted anything and will not. The owner should read the full Developer Terms first.

## 2. What to prepare before opening the Developer Console

| Item | Requirement | Rafiq status |
|---|---|---|
| App name | as shown to users | «رفيق — Rafiq» |
| Owner / organisation | legal name | Tech Bokra — to confirm |
| Homepage | public website | **missing** (the dev portal is not suitable) |
| Privacy policy | public URL, must meet QF's privacy requirements | **missing** — needs drafting (covers accounts, Firestore progress, local-only recordings, no analytics) |
| Terms of use | public URL | **missing** |
| Support contact | public page or monitored email | **missing** |
| Icon | square, at least 512×512 px, with alt text, rights held | available (`apps/mobile/assets/icon.png`; check the size) |
| Listing text (only if listed) | English title ≤ 40 characters, description ≤ 160, optional tagline ≤ 60 | to write |
| Official destination | website, App Store or Google Play link | **missing** until a store release |
| Category | primary plus up to 2 secondary ("Audio" is one option) | suggested: Memorization / Audio |
| Content and rights (private) | sources, attribution approach, licences | from AUDIO-SOURCES.md §3 |
| Integration | production APIs, scopes, sign-in setup, AI disclosure | Rafiq needs Content (audio) only; no QF user sign-in; no AI |
| Business and operations | commercial model, technical and incident contacts, update process | free, non-commercial, no ads; contacts to name |
| Declarations | accuracy, rights, acceptance of terms | owner |

## 3. Steps (as QF describes them)

1. Create the app in the **Developer Console** and receive **prelive** (testing) credentials.
2. In App Settings, fill in the homepage, privacy policy and terms URLs. Redirect URIs are only needed for QF user sign-in, which Rafiq does not use.
3. Build and test against **prelive**.
4. When ready, request **production** scopes. According to QF, a backend app has the default production Content read scopes, and other requests are reviewed within about 24 hours.
5. Listing on Quran.com/apps is **optional** and reviewed separately (about 3 weeks). An "Integrated App" that is registered but not listed is enough for Rafiq.

## 4. Obligations Rafiq must meet once registered

- **Attribution:** credit Quran.Foundation **and** the reciter wherever QF audio plays. Rafiq already shows «التلاوة: الشيخ … — المصدر: Quran.Foundation (Quran.com)».
- **No rehosting** of audio files. Server-side copies may be kept for one week at most. Rafiq streams and keeps no server copies.
- **Offline downloads** (a planned feature, see NEXT-RELEASE-DESIGNS.md) are allowed only when all of these hold:
  - the user asked for them;
  - they sit in private app storage;
  - they are credited;
  - they are deleted when required.
- **Security:**
  - TLS 1.2+;
  - least-privilege access and secret rotation;
  - report incidents within 24 hours;
  - keep the client secret **off devices and out of the repository**. A Client Credentials token would have to be obtained server-side. Rafiq has no server (Spark plan), so this needs a design decision before production (see §5).
- **Termination:** if access is revoked, Rafiq must stop using QF content and delete cached copies.

## 5. Direct CDN streaming — settled

**Resolved (Phase 7).** QF's official FAQ confirms that direct CDN streaming is covered by the Developer Terms, whether or not the API is used.
- Rafiq keeps streaming directly from the device. **No backend, Cloud Functions or Blaze plan is needed** for audio.
- What remains before public release:
  1. the owner registers Tech Bokra and accepts the terms;
  2. the public privacy policy and terms are published (drafts: `site/`);
  3. **recording-level rights are confirmed for each recitation.** QF does not clear reciters' rights; see `docs/AUDIO-RIGHTS-REGISTER.md` and letter L4 in `docs/drafts/rights-letters.md`.

## 6. What the owner fills in on registration (prepared)

| Field | Prepared value |
|---|---|
| App name | رفيق — Rafiq |
| Homepage | https://rafiq.tech-bokra.com (proposed; site in `site/`, not yet published) |
| Privacy policy | https://rafiq.tech-bokra.com/privacy.html |
| Terms of use | https://rafiq.tech-bokra.com/terms.html |
| Support | https://rafiq.tech-bokra.com/support.html, plus the approved support email |
| Description (≤160) | Free, non-commercial Quran memorization companion: daily plan, ayah-by-ayah memorization, spaced revision and private self-recitation. By Tech Bokra. |
| Commercial model | Free; no ads, no payments, no data sales |
| Integration | Content (audio CDN) only; no QF user sign-in; no AI |
| Contacts | technical and incident contacts — **owner to name** |

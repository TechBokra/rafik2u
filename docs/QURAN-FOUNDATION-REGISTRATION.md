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

## 5. Open technical question for Tech Bokra

QF's licence is tied to credentials, but Rafiq currently fetches **public CDN URLs directly** from the device, without an API token.

Before production, ask QF which of these they expect:
- **(a)** Direct CDN streaming is acceptable for a registered app, with the app ID declared in the listing. This adds no backend and no cost.
- **(b)** Audio URLs must come from the Audio API with a token. That needs a small server-side token exchange. On Firebase this means Cloud Functions, which require the Blaze (paid) plan, so it needs owner approval under the no-paid-services rule.

Suggested message to QF: *"Rafiq is a free, non-commercial Quran memorization app (Android + web). It streams ayah-by-ayah audio from verses.quran.foundation, credits Quran.Foundation and the reciter, never rehosts files, and keeps no server copies. Is direct CDN streaming acceptable for a registered Integrated App, or must audio URLs be obtained through the Audio API?"*

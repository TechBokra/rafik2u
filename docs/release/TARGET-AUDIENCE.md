# Rafiq — target audience and children's privacy assessment

**Purpose:** prepare the owner's decision for Play's *Target audience and content* form and the privacy policy's age clause. Not legal advice; a lawyer should confirm the final position for Egypt and any other launch countries.

## 1. Facts about the product today
- Learners of all ages memorize the Quran; children are a real and likely audience, and parents may install it for them.
- Guest mode (no account) works fully offline and keeps everything on the device.
- An optional account collects an email address, a name and memorization progress.
- No ads, no analytics, no chat, no public profiles, no user-to-user contact, no purchases.
- Microphone recordings never leave the device.
- **Out of scope by decision:** guardian/parent management, teachers and circles.

## 2. Options

| Option | Play target audience | What it requires | Effect |
|---|---|---|---|
| **A. General audience, 13+ for accounts** (recommended for the first release) | 13+ (and 18+) age groups; listing not designed to appeal primarily to children | Privacy policy: accounts are for 13+ (or the age the lawyer sets); children use guest mode; no age gate data stored | Simplest. Guest mode remains available to anyone. Must avoid child-directed marketing in the listing (cartoon-heavy art, "for kids") |
| B. Mixed audience including children | Includes under-13 groups | Play **Families policy**: child-appropriate content and ads (none here), compliant SDKs only, a neutral age screen before account creation, no collection from children without verifiable parental consent where the law requires it | Account creation must be blocked or parent-consented for children. Needs a parental-consent design — currently out of scope |
| C. Designed for children | Children only | All of B plus Teacher Approved / Families requirements | Not appropriate before guardian features exist |

## 3. Recommendation (for owner approval)
- Option **A** for v1: accounts 13+; children use guest mode (no data collected). Neutral wording in the listing.
- Add a neutral age question **only if** the owner chooses B later; do not ask for a birth date now (it would itself be collected data).
- The Muʿallim (teaching) edition with children's voices is content, not targeting; listing art should still avoid being "primarily child-directed" under A.
- Fill `minAge` in `site/config.json` once decided; the privacy policy shows it.

## 4. Open questions for counsel
- Egypt's Personal Data Protection Law (Law 151 of 2020) and its executive regulations: the age at which a child's data needs guardian consent, and whether Rafiq's processing needs a licence or registration with the data protection centre.
- Other launch countries (if any): COPPA (US, under 13), GDPR-K (EU, 13–16 by country).

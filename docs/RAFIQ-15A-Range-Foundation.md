# RAFIQ-15A — common ayah coverage foundation

Base: integration branch at `466a4f4192e0810362d58b5da8dc009e06e92f1e` (RAFIQ-14 / 0.3.4). This is a **pure core slice**, not a new APK or a deployed web feature.

## Coverage contract
- Use inclusive, globally numbered Hafs ayah IDs from the existing verified index (1..6236). Do not edit Quran text or its normalizer.
- Store canonical, strictly validated, sorted non-overlapping and non-adjacent ranges; union is idempotent. A full Quran is represented by one range, not 6,236 records.
- A gap is not memorized: Al-Baqarah 1–5 and 17–24 must remain two ranges. Split to surah references only for presentation.
- Coverage represents **self-declared memorized material**, not measured mastery, review completion, or today's assigned work.
- Existing plan/page/surah progress, reviews, local state, transfer and Firestore rules are untouched in this PR. No destructive migration, no production changes.

## Follow-on acceptance for 15B
1. Choose a versioned, bounded inventory storage contract; validate ranges at read/write, preserve owner isolation, local-first, and no duplicate or stale overwrite. Presence of a legacy plan must not be required. For paths that union old and new coverage, legacy page records and valid prefix surah progress may be converted with the index; never assume a gap is memorized. Existing review records stay distinct. No automatic destructive conversion.
2. Add an atomic, idempotent repository action with an explicit self-declaration, persist it on both clients, and include the new inventory in guest-account transfer decisions without exposing conflicts to other accounts. Test concurrent updates, restart, legacy records, failed writes, corruption, absence of a plan, sign-out and account switch.
3. Add a shared free-memory selection journey on web and Android (surah or ayah range, prior memorization including whole Quran, optional plan). Use the common coverage in summaries and review task selection without double counting, and preserve page/ayah-plan behavior.
4. Confirm daily reading, inventory, reviews and assessment remain separate. Do not mark a full-Quran self-declaration as completed reviews or mastered Quran. No teacher/circles or audio AI in this slice.
5. Run workspace typecheck and tests, Firestore emulator rules and privacy tests upon data-contract changes, Android APK and browser E2E. No merge to main, no production release, no billing/signing changes.

## Evidence
Independent local Node runtime smoke test: range fixtures, invalid inputs, coverage of 604 pages and 114 surahs across 6,236 ayahs, and 2,000 deterministic sample comparisons to a per-ayah set oracle passed. Vitest cases committed for CI; full workspace checks must still run and are not claimed by the local test.

# RAFIQ-14 — architecture proposal: free memorization and assessment (design only)

**Status:** proposal for review. Nothing here is implemented in RAFIQ-14. Automatic assessment is still outside the approved scope; adopting any part of this needs an owner decision.

## 1. Omar's requests
1. Memorize freely: no onboarding questions and no plan. The learner picks what to memorize.
2. Any surah or ayah range.
3. Missing-word questions and other question types.
4. Written recitation, without depending on the microphone.
5. Audio recitation.
6. Automatic correction of written and audio answers. **Omar marks this as the most important.**
7. Full exam results, with the memorization errors identified.
8. Targeted revision of what was answered wrongly.

## 2. What the current model can and cannot hold

| Concept today | Limit | Consequence |
|---|---|---|
| `MemorizationPlan` (scope, direction, quota) is required before the home screen | No plan → onboarding | Free mode needs a plan-optional path |
| `SurahProgress.done` = ayahs **1..done** of a surah (a prefix) | Cannot store "Al-Baqara 255" or "Yā-Sīn 1–12 and 30–40" | Non-contiguous memory needs a new structure |
| `PageProgress` per page | Page granularity only | Fine for page learners; not for ranges |
| Session ratings (`good/hard/forgot`) | Self-assessment only, per page or surah | No place for question-level results or error locations |
| Firestore rules validate exact key sets (`hasOnly`) | Old clients rewrite whole documents | Adding a field to an existing document risks old clients dropping it |

## 3. Proposed model (backward compatible)

### 3.1 Ayah ranges as the common unit
- `AyahRange = { from: AyahId; to: AyahId }`, where `AyahId` is the global index 1–6236 from `@rafiq/quran-text`. A range never crosses a surah boundary, so it always maps back to (surah, ayah).
- A `RangeSet` is a sorted, merged list of ranges. It supports union, difference and contains in O(n), so non-contiguous selections such as "2:255, 2:284–286, 36:1–12" are first-class.
- The existing prefix model maps losslessly: `SurahProgress(done = k)` equals the range `[surahStart, surahStart + k − 1]`.

### 3.2 New data, old documents untouched
- **New subcollection** `users/{uid}/memory/{rangeId}`: one document per memorized range, with `{ from, to, origin: 'free' | 'plan' | 'inventory', addedOn, review }`.
  - Old clients never read or write it, so they cannot drop it.
  - `SurahProgress` and `PageProgress` keep their meaning and are still written by plan learning.
- **Effective memory** = union(prefixes from `surahs`, pages from `progress`, ranges from `memory`), computed in core. Every screen reads it through one function, replacing the many direct `done` reads, so the three sources cannot disagree.
- **Free mode** = a snapshot with `plan: null` plus a "choose what to memorize" home. The guided session already works on an `AyahSegment`, so a free range reuses the listen → memorize → recite → confirm steps.
- Onboarding becomes optional: a "set a plan" call to action, not a gate.

### 3.3 Attempts: self-assessed vs automatically assessed
Every check of memory is an **attempt**, stored separately from memory status:

```
Attempt { id, at, ranges: RangeSet, kind: 'self' | 'quiz' | 'written' | 'audio',
          engine?: { name, version }, result: { score?, items: ItemResult[] },
          confidence?: number, applied: boolean }
ItemResult { question: QuestionRef, correct: boolean | null, errors: ErrorRef[], confidence?: number }
```
- **Labels:** the UI always says «تقييم ذاتي» or «تصحيح آلي (نص)» / «تصحيح آلي (صوت — تقديري)».
- **No silent overrides:** an automatic result never replaces a self-assessment; both are kept.
- **What drives review:** the schedule only uses evidence that is *certain*. That means self-ratings and exact written or quiz checks. Uncertain audio results are shown but never lower the stage on their own.
- **Idempotent writes:** attempts carry client-generated ids, like `sessionId` today. Progress is updated in a transaction that records the attempt id, so a retried or duplicated attempt is a no-op. The existing `commitSession` duplicate detection is the template, and it fits the v0.4 outbox unchanged.

## 4. Shared assessment engine (`packages/core/src/assessment/`, pure TypeScript, Android and web)

| Part | Design |
|---|---|
| **Question generators** | Deterministic, from a seed and a RangeSet: missing word(s) (cloze), next ayah, previous ayah, complete the ayah, ayah order, first word of an ayah, surah of an ayah. Each question stores **references** (ayah id, word index), never copied or edited Quran text |
| **Text integrity** | The hidden word is rendered as a blank by the display layer; the stored ayah is untouched. A test asserts that for every generated question, re-inserting the answer reproduces the canonical ayah byte-for-byte (same SHA-256 as `QURAN-TEXT-TRANSFORMS.md`) |
| **Written answers** | Reuse `compareAyahWithCharacterDiff`: it compares against the canonical Uthmani text without penalizing missing tashkeel, spacing or waqf marks, and classifies substitution / deletion / insertion / transposition / keyboard variant. Results are exact, so written correction can be fully automatic and reliable |
| **Error taxonomy** | Word missing, word added, word substituted, letter-level error, ayah skipped, ayah order, ayah from another place (a similar verse, *mutashābihāt*). Each error points to (ayah id, word index) |
| **Exams** | `Exam = { ranges, questions[], answers[], results[] }`. The result screen lists every error with its location and the correct text, plus a score per range |
| **Targeted revision** | Errors become review items at ayah or word level ("راجع أخطاءك"), scheduled with the existing spaced-review logic; an ayah leaves the list after a correct answer on a later day |
| **Arabic input** | Keyboard variants (ى/ي, ة/ه, hamza forms) are already handled as `keyboard_variant`, not counted as errors |

## 5. Audio recitation and speech recognition (highest uncertainty)
- **Accuracy:** general Arabic speech recognition is not trained on recitation (madd, ghunna, waqf, tajweed pace). It confuses similar words, and it cannot judge tajweed. Any audio result is an **estimate**: per-word confidence must be shown, and low-confidence words must be marked «لم نتأكد», never counted as errors.
- **Options:**

| Option | Accuracy for recitation | Privacy | Cost / device |
|---|---|---|---|
| Android system speech recognizer | Low; not Quran-tuned; may send audio to Google | Depends on the device's offline mode | Free; varies by phone |
| Cloud Quran-tuned ASR service | Best available | **Uploads audio** — breaks today's rule "recordings never leave the device" | Paid; vendor terms |
| On-device model (e.g. a Quran-tuned Whisper variant) | Medium–good | Audio stays on the device | 40–150 MB download; slow on low-end phones such as the Redmi Note 14C |

- **Recommendation:** treat audio as a research track after written correction ships.
  - Run it on-device only, with explicit opt-in.
  - Never upload audio without a separate owner decision and privacy-policy change.
  - Have a qualified reviewer judge the accuracy claims.
  - Never present results as tajweed assessment or *ijāza*.

## 6. Privacy
- Recordings stay local (unchanged).
- Written answers stay local; only the attempt results (error positions, scores) sync, so no free-text answers are stored in the cloud.
- New collections get deny-by-default rules and authorization tests, like every collection today.

## 7. Suggested phases (each needs approval)
1. **P1 — Free memorization.**
   - Plan-optional home; pick any surah or range, including non-contiguous ones; `memory` subcollection; effective-memory function; review of free ranges.
   - No assessment yet.
2. **P2 — Questions and written recitation with exact automatic correction.**
   - Generators, the written path via the existing diff engine, error display, targeted revision.
   - Delivers Omar's most important request without speech recognition.
3. **P3 — Exams.** Full exam over chosen ranges, result report, error history.
4. **P4 — Audio recitation (research).** On-device prototype, accuracy study with a qualified reviewer, then a separate decision.

## 8. Risks
- **Old clients:** the memory subcollection avoids the whole-document overwrite problem; v0.3.x clients simply don't see free ranges.
- **Review load:** combining three memory sources could double-schedule an ayah. Computing effective memory once in core, with tests on overlapping sources, prevents this.
- **Scope rule:** today's rule "No AI recitation assessment" covers P4 and arguably P2. P2 is deterministic text comparison, not AI, but the owner should state explicitly that it is allowed.

# Tajweed module — content governance

**Status (0.3.0):** structure and **draft** content for four lessons (noon sakinah and tanween, meem sakinah, ghunnah and qalqalah, madd). **None is approved**, so learners see only the lesson titles with «قيد المراجعة», and no lesson content.

## Rules
1. **Only reviewed content reaches learners.** A lesson is visible only when `review.status === 'approved'` **and** it names the reviewer, their qualification (e.g. an ijāzah in Hafs) and the review date (`isLearnerVisible`). A unit test enforces this.
2. **The Quran text is never copied or changed.** Examples are references (surah, ayah, word). The admin review screen shows the canonical ayah with the referenced word. A unit test checks every example word against the verified text; one wrong reference fails CI.
3. **No automated assessment.** Rafiq doesn't listen to or grade tajweed. The UI says so.
4. **Drafts are clearly marked:** «مسودة — غير مراجَعة» in admin, «قيد المراجعة» for learners.

## How a lesson is approved
1. A qualified teacher reviews the draft in the admin portal (**المحتوى** tab), with each rule, definition and example shown against the canonical ayah.
2. Corrections and the approval go into `packages/core/src/tajweed.ts` through a Pull Request: `review: { status: 'approved', reviewer, qualification, reviewedOn }`.
3. CI must pass: the example checks plus the visibility tests.
4. The lesson then appears in the student web portal and the Android app.

## Open decisions for Omar
- Who will review: name and ijāzah.
- Which reference text to follow (e.g. Tuḥfat al-Aṭfāl / al-Jazariyyah level), and the madd counts to teach for Hafs from al-Shāṭibiyyah.
- Whether lessons should include audio from the reciter catalogue (possible: an example is just a surah:ayah reference).

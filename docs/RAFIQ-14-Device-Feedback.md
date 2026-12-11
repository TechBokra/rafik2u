# RAFIQ-14 — Omar's physical-device results (0.3.3 Google Sign-in, build 101)

**Device:** Redmi Note 14C · **Android:** 16 · **Build:** 0.3.3 (101), package `com.techbokra.rafiq.dev.google` · **Tested:** 11 December 2026, on a real phone, by Omar.
**Recorded:** 2026-12-11. Answers are copied as written. The tester's account details are not recorded here.

## Status by item

The status column follows the owner's rule: an item is **passed** only when Omar marked it «ناجح». A blank answer or «مش عارف» is **not verified**, never passed.

| # | Test (from the checklist) | Omar's answer (verbatim) | Status |
|---|---|---|---|
| 1 | Install the new build beside the old one | ناجح | Passed |
| 2 | Logo, start screen, Arabic, button clarity | ناجح | Passed |
| 3 | Start without an account; An-Nas, 5 ayahs a day | ناجح | Passed |
| 4 | Play an ayah and a passage, change reciter, repeat; highlight matches audio | ناجح | Passed |
| 5 | Pause/resume, change screen, replay; no overlapping audio | ناجح | Passed |
| 6 | Record during self-recitation: first permission, play, re-record, delete | ناجح | Passed |
| 7 | Confirm ayahs 1–3 only; 4–5 should appear as remaining, not 1–3 again | لا | **Failed** |
| 8 | Confirm 4–5; today complete, extra optional not forced | ناجح | Passed |
| 9 | Optional ayah 6; Al-Falaq shown as next surah, no new ward forced today | ناجح | Passed |
| 10 | Review what was memorized on the progress and review screen; close and reopen, progress remains | لا — «المكان مش موجود اصلا» | **Failed (could not find the screen)**; persistence after restart therefore not verified by Omar |
| 11 | Google sign-in with a personal account; account picker; signed in without error | ناجح | Passed |
| 12 | After sign-in, offer to move guest progress; choose «نقل إلى حسابي»; no loss or duplication | لا — «المكان مش موجود او انا مش لقيه» | **Failed (offer not found)** |
| 13 | Same Google account on the web app on another device; same progress and plan | (blank) — «مش عارف» | **Not verified** |
| 14 | Change the daily target on the web, reopen the app; new value shown | (blank) — «مش عارف» | **Not verified** |
| 15 | Sign out and back in; progress returns; account data separate from guest | ناجح | Passed |
| 16 | Cancel the Google account picker; back to the app, no loss, no false success | (blank) — «مش عارف» | **Not verified** |
| 17 | Internet lost while listening, then restored; clear message, retry without skipping | ناجح | Passed |
| 18 | Performance, navigation speed, Quran text, font and colours; easy to use? | به مشكلة — «في تنقل بس مش سريع» | **Usability issue (slow navigation)** |
| 19 | Next day: new ward and review of the previous, no repetition or loss | ناجح | **Reported passed — needs independent next-day verification** (the recorded test date is the release date, 11 December) |

## Omar's overall assessment (verbatim)
- Will I use Rafiq daily? «نعم»
- "Three things I liked" / "three biggest problems": left blank.
- Recommend this build for the next test: not answered.

## Omar's notes (verbatim, as written)
> عايز اضيف اختيار ما تريد ان تحفظ و يكون من غير اسئلة  ده الشخص و الي يختاره
> كمان نضيف تنوع الأسئلة بمعني نجيب اية من المطلوب  و نشيل كلمة كلمتين و هاكذا و ايضا لا تربط التسميع بالصوت اضف ايضا إمكانية الكتابة
> و عاز اضيف التصحيح عند التسجيل او كتابة ل تاكد من الحفظ بمعني عندما اتمم التسميع او الكتابة  يتم تصحيح مع تصحيح المتحان كامل              ]ماحوظة الطلب الخير اهم واحد[

Meaning, for the design work (`docs/RAFIQ-14-Assessment-Architecture.md`):
1. Choose what to memorize freely, without the onboarding questions.
2. Varied questions: show an ayah with one or two words removed, and similar.
3. Do not tie self-recitation to audio; also allow writing.
4. Correction after recording or writing, and a full exam with correction. **Omar marks this last request as the most important.**

## Totals
- Passed: 11 (1, 2, 3, 4, 5, 6, 8, 9, 11, 15, 17)
- Failed or usability issue: 4 (7, 10, 12, 18)
- Not verified: 3 (13, 14, 16)
- Reported passed, awaiting independent verification: 1 (19)

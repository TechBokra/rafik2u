# Rafiq Android — internal release notes

Newest first. CI uses the first section as the App Distribution release notes.
Synthetic test data only — not for real students.

## 0.7.2 (in progress)
- Owner decisions, 2 Jan 2027 (second round):
  - MP3Quran approved for release (owner decision; evidence and residual risk in docs/AUDIO-RIGHTS-REGISTER.md). Its reciters play for everyone, whole-surah listening is on in every build, and production builds carry MP3Quran reciters only.
  - Notifications (Android, local only): follow-up times the learner sets for memorization or review; «آية وحكمة اليوم» from a list of 78 (ayahs by reference, hadiths from al-Bukhari/Muslim or graded by al-Tirmidhi with their sources, and short advice); a surprise quiz at a random time each day (three questions from what is memorized). The surprise quiz also appears as a home card on the web and Android.
  - Developer message after Tech Bokra: a gift from Omar Tamer El-Shafei to the soul of his grandfather Ibrahim Mostafa El-Helw. A link to Tech Bokra's «محياي» app in More.
  - Web admin dashboard rebuilt: overview, users (read-only), app settings (home announcement and feature switches, `config/app`, admin-only writes, rules tests), content, recitations and rights, Google Play (listing within limits, data safety, permissions, content rating, release steps), security.
- Owner review, 2 Jan 2027:
  - Home: today's text first (in turn: al-Qamar 17, «اقرأ وارتقِ» — Abu Dawud 1464, al-Tirmidhi 2914 — and «خيركم من تعلّم القرآن وعلّمه» — al-Bukhari 5027), with the Hijri and Gregorian date; «المزيد ← التاريخ الهجري» moves the Hijri date a day back or forward (as in Mahyay).
  - Goals on the first screen: «أبدأ الحفظ», «أتابع حفظي وأراجعه» (declare what is memorized, then continue), «أتعهّد ما حفظت» (review only: pages a day over the scope, round length shown). Scope as in Mahyay: juz 'Amma, Tabarak, chosen juz, chosen surahs, or the whole Quran. New optional plan fields `mode`, `juzs`, `surahs`, `revisePagesPerDay` (Firestore rules and rules tests updated).
  - Listening inside the Mushaf: «تلاوة» (continuous, to the end of the page or one ayah) or «تلقين» (each ayah 1–10 times, optional silence to repeat), ⏮ ⏭, reciter choice, and the page follows the recited ayah. Full-surah listening stays in «الاستماع».
  - Quiz: levels (سهل / متوسط / متقن), quick choices (الكلمة التالية، اختر الآية التالية، رتّب الآيات)، أسئلة المتشابهات (from QUL similar ayahs; identical refrains are skipped), «من أي سورة؟» kept, a grade with the percentage, review of every mistake, «أعد الأخطاء فقط», exam history with the trend (on the device).

## 0.7.1
- «التسميع بالكتابة (تجريبي)» (Omar item 5, batch F): while reciting with the ayahs hidden (exact ward, and surah practice on Android), what the device hears appears as text, then a word count against the passage. Android uses `expo-speech-recognition` with `requiresOnDeviceRecognition` and the Arabic offline pack (offers to download it); the web only runs where Chrome can recognise on the device (`processLocally`) and otherwise says it is unavailable. Audio and text are never saved or sent, and nothing is graded. Privacy page updated.
- «ختمتي» (Omar item 10, batch E): the khatma card now shows pages read of 604, the start date and the plan length; «قرأت حتى صفحة» with «سجّل»; «عدّل الخطة» (days, keeping the start and the pages read; never ending before today); «احذف الخطة» with a confirmation.
- Memorization plan (Omar item 10, batch D; rules ported from Mahyay's plan engine M06): a specific juz (in pages), any daily amount (1–20 ayahs or 1–5 pages), and what happens after a missed study day — «أؤخّر موعد الإتمام», «أوزّع ما فاتني» (up to half a dose extra per study day) or «أعوّضه في أيام الراحة» (up to one dose). The daily portion follows the rule, and the plan screen shows the expected finish in Gregorian and Hijri (Umm al-Qura where the device supports it, otherwise marked «تقريبًا») and what was missed. The button reads «ابدأ الخطة». Firestore rules accept the new optional `catchUp` field (rules test added).
- «الاستماع» (Omar item 10, batch C): whole surahs by any reciter in MP3Quran's catalogue (read from its public API and cached for a week), with «ابحث عن قارئ» (tolerant of hamza forms and word order) and a choice of riwaya (Hafs first). Same release gate as the other MP3Quran sources: internal builds and allow-listed web accounts only.
- Mushaf (Omar item 10, batch B; content reviewed by the Mahyay team): index with «السور» and «الأجزاء» tabs and start pages; «استكمل القراءة» on the home screen; page header with surah, juz and hizb, and quarter starts (۞ ربع الحزب…); ornamental frame; «ضع علامة»; «نص متصل» (the whole surah); swipe (and arrow keys on the web) between pages; slightly larger Quran text. Tapping an ayah opens: listen from here, highlight (kept on the device), tafsir «المختصر» (Tafsir Center, CC BY 4.0) and «الوجيز» (al-Wahidi, public domain), look-alike ayahs, and «عن السورة» (order, revelation, type, counts, aim).
- From Omar's 0.7.0 review (batch A):
  - Home: the hadith «خيركم من تعلّم القرآن وعلّمه» (Bukhari 5027) at the top, then one button per page of the app.
  - Exam result as a percentage, with the number of wrong questions and which ones.
  - The Tajweed section is removed.
  - Quizzes no longer show the surah name or ayah numbers while a question is open; they appear with the answer. «من أي سورة؟» uses up to three look-alike surahs.
  - End of a new-memorization segment: a required question «هل أتممت حفظك أم تبقّى لديك بعض الآيات؟». Ayahs left are typed (e.g. ٣-٥) and are not recorded, so the next portion starts with them, then continues to the next surah in the chosen direction.
  - First launch: the customization questions come first, with a small «تخطٍّ». More → «تخصيص رحلة جديدة» repeats the same questions and ends with «هل أنت واثق من تغيير طريقة الحفظ؟». What was memorized before is kept.
- Store builds (`EXPO_PUBLIC_RAFIQ_RELEASE=production`) no longer include the development client.
- Pause marks (علامات الوقف ۖ ۗ ۚ ۛ …) in the Mushaf and passage display, from Tanzil's marks edition of the same release. Display only: hidden recitation, quiz correction and checksums use the canonical text without them.

## 0.7.0 — tester round (23 Dec 2026)
- Quran text from Tanzil Uthmani 1.1; one page index (1421H print) across the app.
- Khatma with a daily portion and five-prayer split; missed exam ayahs come back in the next exam.
- Look-alike ayahs (mutashabihat) after revealing the text; harder «من أي سورة؟» choices.
- More reciters (MP3Quran, played ayah by ayah); smoother playback with preloading.
- Settings for exam length, khatma days and reminder time; account deletion in the app.
- More → «تجربة: المصحف الخفي (بحث)» opens the R1 browser lab (internal builds only).

### Details — batch 3
- «من أي سورة؟»: two of the wrong choices come from surahs that contain look-alike ayahs (QUL similar-ayah), so the question tests real confusion, not easy elimination.
- Daily-ward review: «انتبه للمتشابهات» appears after revealing the text, as in self-recitation.
- Numbers become settings: any exam length (3–50), any khatma length (3–365 days), any reminder time (hour and 15-minute steps).
- Account deletion inside the app (Android + web; required by Google Play): type «احذف», verify with the password or a fresh Google sign-in, then the account is frozen, its cloud data and login are deleted, and this device's copies (archives, exam results, khatma, recordings) are removed. Resumable after an interruption; a cancelled Google picker deletes nothing. Device progress saved before signing in is kept.
- Research (not for learners): hidden R1 lab on the web at #r1 — the text stays hidden and words appear as the on-device recognizer hears them; an end board lists words heard differently. Audio never leaves the browser; no accuracy is claimed.
- R1 lab for testers: they say whether they recited correctly or made deliberate mistakes (ground truth), the screen stays on while listening, and the report is sent from the phone's share sheet. It holds no audio.
- Browser test: the reload step no longer assumes which tab opens first (it caused an intermittent CI failure).

### Details — batches 1–2, from the 0.6.0 device reviews (Omar, Abdelrahman, 20 Dec)
- Smoother recitation: the next ayah is preloaded while the current one plays (Android and web). Pauses recorded inside a reciter's own files (e.g. Al-Minshawi murattal) remain.
- Mushaf: «استمع لمقطع تختاره» — from surah/ayah to surah/ayah by number, across surahs, with the listening repeat settings.
- Hidden self-recitation shows where the passage starts and ends (first words … last words).
- «من أي سورة؟»: listen to the ayah from the chosen reciter, or type the surah name (tolerant spelling) instead of choosing.
- Progress tab: summary memoized; the page map shows the first 60 pages with «عرض كل الصفحات» (a whole-Quran plan drew 604 tiles each visit).
- «عن رفيق»: dedication requested by Omar.
- Khatma (Today): choose 7/10/15/30/60 days; today's portion = pages left ÷ days left (rounded up), so a missed day spreads over the remaining days; reading today never shrinks today's portion; the rest of the portion is split over the five prayers; open it in the Mushaf, listen to it, mark it read. Local per account/guest (Android file, web browser storage).
- Linking memorization and testing: ayahs missed in any exam (including «اختبرني الآن» after memorizing) are listed on Today with «اختبرني فيها الآن» until answered correctly.
- Quran text now from Tanzil (Uthmani 1.1, verbatim, CC BY 3.0) instead of a deprecated QuranEnc repackaging; page index from the King Fahd Complex 1421H print (QUL layout, CC BY 4.0) — 25 pages had different boundaries. Pause marks are not in this edition.
- New reciter source MP3Quran (7 editions: Minshawi murattal and muallim, Husary, Abdul Basit, Al-Banna, Tablawi, Alafasy): one file per surah with per-ayah timing; consecutive ayahs play from the same file without gaps, each ayah seeks to its start, repetition seeks back. Rights: host statement only, producers not cleared (internal testing).
- «انتبه للمتشابهات»: after revealing the text in self-recitation, repeated phrases and where else they occur, plus look-alike ayahs (QUL, CC BY 4.0).
- «عن رفيق» lists every content source and licence from one shared list; docs/CONTENT-LICENSES.md pins each file by SHA-256.
- Fix found by the new test: Today could crash on a cold start if a card read Mushaf pages before the Quran text finished loading.

## 0.6.0 — Review fixes, comprehensive exam, reminders and lock-screen listening
- Test Yourself («اختبرني»): new comprehensive exam — 5, 10 or 20 questions spread over everything memorized, mixing every type (written by the ayah's opening words, missing word, next/previous, and the new «من أي سورة؟»). Optional time per question (60/120 s). Result by type, a list of ayahs to review, and «اختبرني فيها مجددًا». Results stay on the device and never change the ward or memorized records. Single-type practice is still available.
- Hifz tab: every memorized segment is listed with a «سمّع» button (hidden-text self-recitation); a numbered guide explains adding several separate ranges before confirming; adding an existing range says it will not be counted twice. Same on web.
- Android: optional daily reminder (local notification, off by default, permission asked only when turned on; every day in free mode, study days with a goal). Listening continues with the screen locked, with lock-screen controls (setting on by default; recording never runs in the background). Settings: More → «التذكير اليومي والاستماع».
- Ayahs answered wrongly in an exam are carried into the next exams (up to half of the questions) until answered correctly (Omar's decision, 19 Dec). Still local; the ward is unchanged.
- Memorize → listen → test: after saving a new segment in the daily ward, «اختبرني الآن في …» opens a short exam on exactly that segment (Android + web).
- Gradual word hiding in self-recitation: with the text shown, «أخفِ كلمات أكثر» covers the last quarter, then the last half, then all but the first word, then everything (and back). Pause marks stay; the canonical text is unchanged (Android + web).
- Listening speed: slower / normal / faster (0.75×, 1×, 1.25×) on Android and web.
- Own-recording playback: full playback audio mode (loudspeaker), waits for the file to load and starts from 0; if nothing plays within 2.5 s, a visible message instead of silence (Abdelrahman's report).
- Includes everything in 0.5.1 below.

## 0.5.1 — Fixes from the 0.5.0 device reviews
- Keyboard: the answer field (and any text field) is scrolled above the keyboard; the keyboard no longer hides what you type (Android 15+ edge-to-edge).
- Test Yourself: «تخطَّ إلى سؤال آخر» is available before answering, on Android and web («سؤال آخر» after checking is unchanged).
- Microphone: the first time the permission is granted, Rafiq explains once that choosing «أثناء استخدام التطبيق» stops Android from asking again (Android repeats the question each session after «هذه المرة فقط»; an app cannot prevent that).

## 0.5.0 — Written learner practice
- Separate Test Yourself tab on Android and learner web: full written ayah, missing word, next/previous ayah, from saved coverage or a selected surah.
- Comparison uses the existing shared orthography-aware Quran text engine, exact reference and word-level differences; no audio or tajweed assessment.
- Session-only attempts/matches; no account required and no effect on daily progress or mastery. No schema change.

## 0.4.1 — Omar learner usability review
- Direct Hifz tab and prominent whole-Quran/surah choices; tap ayah range selection.
- Separate self-recitation, manual progressive reveal, clear self-ratings and actual per-surah progress.
- No compulsory account, no automated recitation claims; existing development data remains untouched.

## 0.4.0 — Unified learner ward (RAFIQ-15)
- Optional plan, free start, whole Quran or precise disjoint memorized ayah ranges.
- Daily ward uses exact coverage for review and excludes already covered verses from new work. Page targets can continue a partial page without opening another prematurely.
- Practice, reveal/hide Quran text, audio when permitted, local recording and self-assessment; no automated recitation assessment claim.
- Exact guest and cloud sessions persist atomically; review and new learning remain separate from self-declared coverage. Explicit guest transfer checks merged evidence before archive.
- Android and learner web share the engine. Legacy plan-only users can opt into the unified ward; after activation, update all devices because old builds cannot write legacy sessions for that account.
- Review intervals and capacity are provisional development settings (1/3/7 days by self-rating; one capacity unit about 20 ayahs), pending teacher review.
- Dev release only, with no new testers invited. Physical device checks and licensed audio remain release gates for any production release.

## 0.3.4 — Device feedback and stabilization (RAFIQ-14)
- Partial memorization (Omar test 7): after confirming part of the ward, Rafiq now says exactly what was saved and what remains, e.g. «حُفظ: الناس ١–٣. المتبقي من ورد اليوم: الناس ٤–٥.» The confirm button names the range, and both the session and home cards are titled «المتبقي من ورد اليوم». On the emulator the scheduling was already correct (4–5 was offered after saving 1–3), but the screen did not say what had been saved or what remained.
- Progress and review (test 10): the «التقدّم» tab (new icon) opens a screen titled «التقدّم والمراجعة». Ayah learners now see how many ayahs they have memorized instead of «٠ صفحات», plus a review card with «ابدأ المراجعة». Home has a «عرض التقدّم والمراجعة» button.
- Moving guest progress into an account (test 12):
  - Each surah on the device is compared with the account: missing in the account (transferred with your consent), the same, already further along in the account, or **further along on the device**.
  - The last case is never called «موجود في حسابك». It is listed by name («الناس: على الجهاز ٥ آيات، وفي الحساب ٣»).
  - Such progress is never overwritten in the account and never discarded. It stays on the device until you choose «الاحتفاظ بتقدّم الحساب فقط».
  - After a transfer that could not carry everything, the guest space is no longer emptied.
  - The status is always shown in «المزيد ← الحساب», and a dismissed offer can be brought back.
- Google sign-in (test 16): closing the account picker shows «أُلغي اختيار الحساب. لم يتغيّر شيء». The guest progress is untouched.
- Guest progress storage:
  - Writes are crash-safe (temporary file, backup, then replace) and recover from an interrupted write.
  - Reads and writes are queued, so they cannot interfere.
  - Data that exists but cannot be read, or that comes from an incompatible version, is never treated as empty or overwritten; the app reports a loading problem instead.
  - Existing files are read unchanged.
- Navigation (test 18): not changed yet. On the test emulator a tab switch takes 33–83 ms, and an attempted change (keeping tabs loaded) did not make it faster, so it was withdrawn. The app now logs switch times so the slowness can be measured on a real phone.
- Not in this build: v0.4 features (background playback, reminders, offline account saving, in-app account deletion), and the new free-memorization and assessment features (design only).

## 0.3.3 — Founder device feedback (RAFIQ-12)
- Isolated audio occurrences; reject late status/error/finish callbacks, highlight only confirmed playback.
- Clearer partial memorization and next-day revision; refresh the ward across midnight and app resume.
- Optional extra practice after completing the ward, without changing the saved daily target.
- Avoid repeated microphone permission requests after denial; explicit Settings recovery.
- Keep account/guest progress, existing app identity and signing unchanged. No Android Google login claim yet.

## 0.3.2 — تثبيت إضافي (development)
- Review of ayahs: when a fully reviewed page sits between memorized ayahs of the same surah, the surah review now lists the exact ranges (e.g. «البقرة ١–٥، البقرة ١٧–٢٤») and never repeats the ayahs of that page.
- Moving device progress into an account is now resumable and safe: if the connection drops, nothing is lost, the progress is never offered to a different account, and the next sign-in to the same account offers «إكمال النقل». If you keep practising without an account while a move is running, that new work is kept.
- Web portal (internal): your own recordings are tested automatically in a browser; Quran recitations play only for approved test accounts until audio rights are approved. Reading, memorizing and recording stay open to everyone.

## 0.3.1 — تثبيت النسخة التجريبية الأولى (development)
- Review of ayahs and short surahs: ayahs memorized in ayah mode are now reviewed even when their page is not complete (e.g. An-Nas, or the first ayahs of a long surah), on their own spaced schedule, sharing the daily review limit, never twice (pages already tracked are reviewed as pages). Existing history is kept.
- Moving progress into an account is now always your choice: after signing in, Rafiq shows what it would add and asks «نقل إلى حسابي» or «احتفظ به على الجهاز فقط». Nothing in the account is ever overwritten. After moving, the device's guest progress is archived so it cannot be offered to another account.
- Safer shared devices: switching accounts or signing out never shows or saves another account's data; saving waits until the right account has loaded; recordings are kept separately for each account and for the guest.
- After signing in, the app returns to the screen you were on.
- Audio sources: each now has its own rights record; internal testing only until permissions are approved.
- Not in this build (planned): background/lock-screen listening, offline downloads, offline saving with an account, reminders.

## 0.3.0 — رفيقك الشخصي في الحفظ والمراجعة (development)
- New look: original Rafiq logo, app icon and splash screen; simpler navigation (اليوم · المصحف · تقدّمي · المزيد) and plain-language wording.
- Start without an account: reading, listening, memorizing and recording all work on the device. Create an account later to sync with the web; your local progress is moved into the account without overwriting anything.
- Today's journey: listen → memorize → recite to yourself (text hidden) → confirm, then review. Partial progress is saved.
- Listen to the Quran with Egyptian reciters first (Al-Husary incl. the teaching edition, Al-Minshawi, Abdul Basit, Al-Tablawi, plus Al-Afasy): ayah by ayah, repeat each ayah, repeat a passage, whole page or whole surah; the playing ayah is highlighted; clear message and retry when there is no connection.
- Self-recitation recording fixed (the first tap after allowing the microphone now records); record, listen, re-record and delete. Recordings stay on your phone only.
- Memorize by ayahs (e.g. 5 a day) surah by surah, with a clear move to the next surah, or by pages as before. Daily review continues as before.
- Tajweed section prepared; lessons appear only after review by a qualified teacher.

## 0.2.1 — Phase 4 review corrections (development)
- Daily target respected: finishing a session never adds extra mandatory new pages; nothing is due before the plan's start date; far review is capped per day; partial sessions are saved and the rest of the day stays available.
- Safe sync between phone and web: each session has an id and is saved in one transaction. Retries and double taps are not counted twice, and a stale screen is asked to reload instead of overwriting newer progress.
- New "what I already memorized" step (initial inventory) after the first plan, also available later; those pages enter review from tomorrow, a few per day.
- All progress and ratings are labelled self-reported (تقييم ذاتي) — not teacher-validated.
- Quran text now renders with the bundled Amiri Quran font (SIL OFL 1.1, see Settings → About) on every device; all Uthmani marks are covered.
- Stricter server rules for plans, study days, review intervals, page ids, ratings and session/day consistency.
- Each tab now opens at the top (it used to keep the previous tab's scroll position).

## 0.2.0 — student journey (development)
- Sign in / create a test account, display name.
- Memorization plan with configurable scope, direction, daily pace, study days, recent and far review (spaced or cycle). Presets: Juz Amma, Juz Tabarak, Al-Baqarah, whole Quran.
- Today: new pages + recent and far review with self-rating (متقن / فيه تردد / نسيت); progress is saved to Firestore and syncs with the web portal.
- Mushaf reader: verified Hafs text, 604 pages, surah list.
- Progress map, streak, session history.
- More → on-device security checks (each must show ✓ rejected).
- Known limits: no teacher/circle features yet; no automated recitation assessment; Quran text and review defaults await qualified teacher review.

## 0.1.0 — foundation
- Firebase-connected shell: sign-in, profile, isolation checks, audio permission test.

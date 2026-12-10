# Rafiq Android — internal release notes

Newest first. CI uses the first section as the App Distribution release notes.
Synthetic test data only — not for real students.

## 0.4.0 — development preview (not for Omar's 0.3.x device test)
- Listening continues with the screen locked or in another app, with play/pause on the lock screen (setting «متابعة التلاوة مع قفل الشاشة», on by default). Recording never runs in the background.
- Optional daily reminder at a time you choose, only on study days, and not on a day you already completed. Local to the phone; no server. Off by default.
- With an account and no connection, sessions are saved on the phone and uploaded automatically later, with their real date. If another device changed your plan meanwhile, the session waits in «المزيد ← المزامنة» until you decide: save what still applies, retry, or discard. Nothing is deleted on its own.
- Offline audio downloads are not included: no recitation source has verified permission yet.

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

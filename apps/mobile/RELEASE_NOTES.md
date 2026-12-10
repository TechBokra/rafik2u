# Rafiq Android — internal release notes

Newest first. CI uses the first section as the App Distribution release notes.
Synthetic test data only — not for real students.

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

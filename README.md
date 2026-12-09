# RAFIQ | رفيق

رفيقك في رحلة القرآن — Quran Learning & Memorization Companion.

مشروع ذو أثر مجتمعي يهدف إلى دعم طلاب القرآن ومعلمي الحلقات في الحفظ والمراجعة والتعلّم المستمر. بدأ كمشروع أولي مستقل، ويجري تطويره الآن ضمن مستودع TechBokra.

## Project status

- Android first; iOS follows after Android validation.
- Firebase / Cloud Firestore is the selected data platform.
- Proposed mobile stack: React Native + Expo + TypeScript, pending device/audio proof of concept.
- Existing React web prototype remains intact at the initial baseline.
- This planning branch is documentation-only; it is not a production release.

## Project documents

- [Product definition (AR)](docs/RAFIQ-01-Product-Master.md)
- [Architecture and migration (AR)](docs/RAFIQ-02-Architecture.md)
- [Execution and acceptance plan (AR)](docs/RAFIQ-03-Execution-Plan.md)

## Legacy prototype

The existing root app uses React/Vite, Node/Express, and a speech-to-text recitation engine. Existing scripts are described in package.json. The prototype has not been independently build- or device-validated during this planning phase; do not deploy it against production data.

No credentials, service account keys, real user data or audio recordings belong in source control. Use isolated development resources, test accounts and approved content.

## Contributing

Work on scoped feature branches, submit reviewable pull requests, and preserve the legacy implementation until migration parity is demonstrated. Do not deploy Firebase rules or services to production without explicit approval and validation.

# Quran display font

- **Font:** Amiri Quran Regular, version 1.003.
  - © 2010–2022 The Amiri Quran Project Authors (https://github.com/aliftype/amiri).
  - Licensed under the **SIL Open Font License 1.1** (`OFL.txt`). Bundling it in apps is permitted; the licence must accompany it.
- **Obtained from:** `@expo-google-fonts/amiri-quran@0.4.1`, which repackages the Google Fonts release.
- **sha256:** `6814dda5c41a412ce873da0551b11fa924d01f79592e6294b702911e49b9d3a6` (see `npm run verify:font`).
- **Used by:**
  - the web portals: bundled, no third-party font request;
  - the Android app: embedded with the `expo-font` config plugin.
- **Coverage:**
  - `scripts/check-font.mjs` verifies that the font has a glyph for every code point of the verified text, after `toDisplayText()`.
  - It runs in CI.

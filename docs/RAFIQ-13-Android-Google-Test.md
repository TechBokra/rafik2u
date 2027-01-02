# RAFIQ-13 — Android Google test variant

Owner approved a fresh side-by-side install on 2026-12-11. The established `com.techbokra.rafiq.dev` package remains available for 0.3.3 upgrades and existing local data (no uninstall required). The new `com.techbokra.rafiq.dev.google` variant points only to `rafiq-dev-techbokra`. Existing accounts and server-granted roles are unchanged; guests can continue to use the app. The OAuth client uses the newly registered SHA-1/SHA-256, never the shared Expo debug certificate.

The dedicated RSA-3072 PKCS12 test key and password were generated in the owner's private Google Cloud Shell home (`~/.rafiq-dev-google-signing`, mode 0700, files mode 0600), not in GitHub. Owner should back up the encrypted keystore and password separately to the company vault. This is NOT the production/Play signing key. Do not print, copy into a conversation, or commit the signing material. The SHA-256 certificate fingerprint is public: `3ffb6cd39535f23e5fbfe2d9bf0979c7ee5b8ba890081056b808e807394d5357`.

CI builds a clearly identified intermediate APK on the already-approved integration branch. It must not be installed or distributed until re-signed and verified against this exact fingerprint. The CI job does not receive the private key, does not upload to App Distribution, and does not invite testers. Download the intermediate artifact from the successful Actions run; match its SHA-256. In the owner's private Cloud Shell, use the official Android SDK build-tools `apksigner` (not jarsigner):

```sh
set -euo pipefail
umask 077
SIGNDIR="$HOME/.rafiq-dev-google-signing"
apksigner sign --ks "$SIGNDIR/rafiq-google.p12" --ks-key-alias rafiq-google \
  --ks-pass "file:$SIGNDIR/password" \
  --out rafiq-google-signed.apk rafiq-google-INTERMEDIATE.apk
apksigner verify --verbose --print-certs rafiq-google-signed.apk
aapt dump badging rafiq-google-signed.apk | grep "package: name='com.techbokra.rafiq.dev.google'"
apksigner verify --print-certs rafiq-google-signed.apk | grep -i '3ffb6cd39535f23e5fbfe2d9bf0979c7ee5b8ba890081056b808e807394d5357'
```

Only after these checks, upload the signed APK to the new Firebase app `1:309082429155:android:ed6d49abfa55325f5a57d6` (no groups/invites unless approved). Keep the original guest progress intact. A first sign-in should show a Google account picker; cancellation should leave guest state untouched. Existing email accounts must use the same UID and keep tester claims; a new Google account must be a normal learner. Test sign-out and another account, guest import consent, sync, and loss of network. No passwords or tokens in evidence. A physical Google-capable phone is required for final validation.

Before any public release: integrate Google re-authentication into the account deletion flow (currently the mobile deletion UI is on v0.4), confirm the Play signing plan and data safety/legal requirements; no teacher/circles or automatic assessment expansion.

The 0.3.3 (121) live Android emulator caught an inherited scroll offset after onboarding (`start-today` was above the visible viewport). The new candidate remounts the scroll view on onboarding completion, account switch and More sub-screen changes. Keep the existing first-run automated assertion; do not mask the defect by scrolling in the test. Build 121 is not the accepted release.

## Signed internal release evidence — 2026-12-11

- CI source: `c1221ebc1ec0c5e7b74e21858b333838e5fa1606`, run 48777804851, intermediate SHA-256 `8c8236b55bc98d42c3d4dda745dd44bfc4cf5c70cf21296cfe534db5334f9054` verified in owner Cloud Shell.
- The installed apksigner reads password files sequentially; when the PKCS12 key and store use the same password omit `--key-pass` (default), avoiding EOF. No secret was displayed or moved.
- Signed APK: `Rafiq-0.3.3-Google-101.apk`, 77,739,581 bytes, package `com.techbokra.rafiq.dev.google`, version 0.3.3 (101), SHA-256 `5e73d648cae2f22538978126a78580e03edc4ef7c905607a15a75b9a8568e9c2`. v2/v3 verified, signer SHA-1 and SHA-256 match registered certificates.
- App Distribution upload succeeded, confirmed in Firebase Console for Rafiq Google Sign-in Test, release 0.3.3 (101); no testers invited. Owner download verified byte-for-byte by SHA-256. Standard dev APK 0.3.3 (122) remains available unchanged.
- Standard Android emulator integration run 48844818344 passed; physical Google sign-in on the signed variant remains pending. Do not represent it as a production release or completed device authentication test.

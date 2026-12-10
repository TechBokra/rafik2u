# Rafiq — internal Android release process (development)

Google Play publishing is **out of scope** for now. Internal builds go through Firebase App Distribution on `rafiq-dev-techbokra` only.

## Versioning
- **versionName:** `apps/mobile/package.json` → `version` (semver). Bump it in the PR that changes user-visible behaviour.
- **versionCode:** `100 + GITHUB_RUN_NUMBER` of the "Rafiq Android dev APK" workflow. It always increases, so a newer build always installs over an older one.
- **Release notes:** the top `## x.y.z` section of `apps/mobile/RELEASE_NOTES.md`. CI appends the build number, branch and commit.

## Steps
1. Update `version` in `apps/mobile/package.json` and add a section at the top of `RELEASE_NOTES.md`.
2. Merge or push to an approved branch. CI then:
   - builds the APK, connected to the dev project with keyless WIF,
   - validates its signature and package,
   - uploads it to App Distribution **without testers**.
3. Check the release in the console: App Distribution → Releases (the owner can **Download** the APK there).
4. Distribute to testers in one of two ways:
   - Console → release → *Add testers* → group `rafiq-internal` → *Distribute*.
   - Or run the workflow with `distribute = true` (only possible once the workflow is on `main`).
5. Testers install through the Firebase App Tester invite and complete `docs/RAFIQ-05` §0.3 (the device checklist).

## Rules
- Invite only confirmed testers listed in `rafiq-internal`. No public download links.
- Builds are signed with the debug keystore and are for internal testing only.
- Synthetic data only.

# Rafiq — Google sign-in (dev only)

Google sign-in was enabled for the development Firebase project. Password sign-in remains available. The web learner and admin portals use the same Firebase Google popup helper. New profiles are created transactionally only if missing; existing profiles, deletion tombstones, and progress are never replaced. Admin and tester permissions remain server-granted custom claims. No individual tester identities are committed to the public repository.

## Acceptance for development deployment (not production)

- Build and typecheck both portals before merging to the integration branch. CI run 48769604392 succeeded.
- Verify existing email/password sign-in and guest workflows after dev deployment, before accepting this feature.
- Test Google sign-in with an existing Gmail/password learner: confirm the original Firebase UID, memorization progress, and no duplicate profile. Test a new Google learner, sign-out, selecting another Google account, cancellation and pop-up blocking.
- Confirm authorized domains for both Hosting sites. Test a learner cannot access admin and the authorized admin can sign in with the original server claim.
- Confirm the explicit guest import still asks for permission and account switching cannot see previous-account data. Tester-only audio gate must remain unchanged.
- Real Google OAuth requires an interactive account owner; emulator/mock tests cannot establish this.

## Android follow-up

- The Firebase-connected native Android build needs Google identity integration using a supported native dependency, the registered package's actual stable dev signing SHA-1 (and SHA-256 where applicable), and Firebase's refreshed build-time Android config. Do not commit credentials/config files or use random per-build debug signatures for OAuth. Verify update compatibility with installed APK and increment versionCode beyond 119.
- Keep preview/guest builds independent of live authentication. Real device test is required.
- When merging into v0.4, implement Google reauthentication for the resumable account-deletion flow (not password-only); test that reauth cannot delete a different account and preserve the existing tombstone security. Do not release until this is validated.
- No change to production, billing, WIF or GitHub deployment environment allowlists. This branch only adds build-only CI.

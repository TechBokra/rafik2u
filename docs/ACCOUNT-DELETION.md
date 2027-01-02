# Rafiq — account deletion: design and runbook

**Status:** implemented in v0.4.0 (Android + web), rules live on the dev project. Nothing here uses a paid service.
**Satisfies:** Google Play's account-deletion requirement (in-app path **and** a web resource where deletion can be requested without reinstalling the app).

## 1. What the user sees

| Path | Where | Identity check |
|---|---|---|
| In-app (Android) | More → «حذف الحساب» | Current password (re-authentication) + typing «احذف» |
| Web app | More → «حذف الحساب», or `<web app>/#delete-account` | Same |
| Public page | `rafiq.tech-bokra.com/delete-account.html` (draft) | Explains both paths and the email route |
| Email (cannot sign in) | Privacy address on the site | Owner replies to the account's own address and waits for confirmation from that mailbox; nothing is deleted before |

## 2. How deletion works (client-driven, resumable)

Steps, journaled on the device under `rafiq.deletion.v1.<uid>` (index `rafiq.deletion.v1.index`):

1. **verify** — re-authenticate with the password. Wrong account / not signed in / wrong password stop here with no change. The user may still cancel.
2. **tombstone** — replace `users/{uid}` with `{deletionRequestedAt: request.time}` (the name is dropped). From now on the rules refuse **every** write under the account, so another signed-in device cannot recreate data, and only the owner may delete.
3. **data** — list `plan, pages, surahs, days, sessions` from the **server** and delete in batches of 400; re-list until empty (late writes from other devices are caught).
4. **auth** — delete the Firebase Auth user. If Firebase asks for a recent login, the user re-enters the password and the run continues from here.
5. **local** — remove this account's outbox, cached snapshot, guest archives created from it, recordings (`u_<uid>`) and reminders.
6. **done**.

Interrupted at any step (network, app killed, phone restarted) → on next launch the app finds the journal and offers «متابعة الحذف». A step already done is never repeated destructively. Other devices see the tombstone at sign-in/token refresh, clean their local copy and sign out.

**Guest data** on the device is not account data and is not touched; the user can clear it in settings.

## 3. Security properties (tested)

- No delete is allowed before the tombstone exists; the tombstone needs server time and no other keys; it cannot be removed or re-stamped by a client.
- Writes (plan, pages, surahs, days, sessions) are frozen while it exists.
- No user can mark or delete another account; `admin`/`tester` claims grant nothing here (no privilege path).
- Deletes are idempotent.

Evidence: `firebase/tests/deletion.test.mjs` (8), `firebase/tests/deletion-scripts.test.mjs` (3), `packages/core/test/accountDeletion.test.ts` (7: happy path, wrong password + cancel, wrong account, interrupted then resumed after restart, recent-login retry, local-cleanup retry, late documents), live test «account deletion (real auth + Firestore, deployed rules)» against the dev project.

## 4. Owner procedures

### 4.1 Email request (user cannot sign in)
1. Reply **only** to the address on the account, never to a different address supplied in the message. Ask them to confirm the request from that mailbox. Never ask for a password.
2. After confirmation: `cd firebase && npm run delete-account -- --project <id> --email <address> --confirm --dry-run` — check the listed documents.
3. Run again without `--dry-run`. The script writes the tombstone, deletes subcollections, the auth user, then the user document.
4. Reply that deletion is complete. Keep only the date and a pseudonymous reference of the request (no content) as proof of handling.

### 4.2 Purge leftover tombstones
Tombstones outlive the auth user on purpose. Run regularly (proposal: weekly; publish the period on the site as `deletionDays`):
`npm run purge-deleted -- --project <id> --confirm [--dry-run] --min-age-hours 24`
It deletes a tombstone only when the auth user no longer exists and the marker is older than the threshold.

Both scripts accept only `--emulator` or a `rafiq-dev…` project with `--confirm`; any other project (including anything containing `prod`) is refused until the owner approves a production project and updates `_guard.mjs` with this runbook. Credentials: owner's own `gcloud` login; never commit or paste a key.

## 5. Open items (owner)
- Fill `privacyEmail`, `deletionDays`, `webAppUrl` in `site/config.json`.
- Decide the purge schedule and who runs it.
- Physical-device check of the in-app flow (Omar), see `RAFIQ-08-device-checklist-ar.md`.

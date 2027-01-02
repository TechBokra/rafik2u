# RAFIQ-14 — Device feedback and foundation stabilization (0.3.4)

**Baseline:** `feature/foundation-completion` @ `2af8015`.
**Work branch:** `feature/rafiq-14-stabilization` (PR, **not merged**).
**Measurement branch:** `feature/rafiq-14-baseline` — the unchanged app plus timing logs only. Kept, not deleted.
**Untouched:** `main`, production, Firebase configuration, signing identities, `feature/v0.4`.

## 1. Omar's results
Recorded verbatim in `docs/RAFIQ-14-Device-Feedback.md`:
- Passed: 11.
- Failed or usability issue: 4 (7, 10, 12, 18).
- Not verified: 3 (13, 14, 16).
- Reported passed but needing an independent next-day check: 1 (19).

## 2. Root cause analysis

Emulator evidence comes from the `emulator-r14` job (API 34, guest-mode preview APK), which runs the **same flows** on the baseline and on the fix. **Emulator evidence is not device certification.**

| Test | What the baseline showed | Root cause | Confidence |
|---|---|---|---|
| **7** Partial 1–3 | Right after saving 1–3, the screen showed «أحسنت! حُفظ تقدّمك.» and a card «الجديد: الناس ٤–٥» at the listening step. Scheduling was correct and 1–3 was not repeated (also covered by unit tests) | **Presentation:** nothing said what was saved or what remained. The remaining part was labelled «الجديد» like a fresh start. The partial choice was a row of small numbers with all five pre-selected, and the button did not name the range | Likely; **not reproduced as a logic failure**. Needs Omar's re-test |
| **10** Progress and review | For an ayah learner the progress screen began with «٠ صفحات في المراجعة» and «٠ مراجعات اليوم», with the surah list further down. No screen or button mentioned review | **Product gap:** page-based headline figures, no review entry point, a tab named «تقدّمي» with a glyph icon. Persistence was fine (shown after restart) | Confirmed on the emulator |
| **12** Guest transfer | Not reproducible here: Google sign-in needs an interactive account | **Silent outcomes in code:** the offer did not appear, with no message, when (a) the account already held the same progress; (b) the check failed (errors were swallowed); (c) the offer had been dismissed. (c) could not be reopened until the next sign-in. Because Google sign-in keeps the original UID of an existing email account, (a) is the most likely case for Omar | Mechanism confirmed in code and tests; **which case happened to Omar is unknown** |
| **18** Navigation | Tab switch 33–83 ms on the CI emulator (median Mushaf 65, progress 68, more 33, today 38) | **Not identified.** Scheduling is not the bottleneck: 0.13 ms per render for Omar's plan, 2.8 ms for 600 pages (`perfBudget.test.ts`). Rebuilding screens on a switch was tested as the cause and ruled out on the emulator (see E) | Emulator only; the device was not measured |
| **16** Cancel Google | — | Safe already (no change, no false success), but silent | Code review |

## 3. Changes (0.3.4)

**A. Partial memorization**
- The confirm button names the range («نعم، حفظت الناس ١–٣ ✓»).
- The picker is labelled «حفظت حتى الآية:».
- After saving: «حُفظ: الناس ١–٣. المتبقي من ورد اليوم: الناس ٤–٥.»
- The session and home cards are titled «المتبقي من ورد اليوم».
- No change to scheduling.

**B. Progress and review**
- The tab is «التقدّم» with a 📈 icon, and the screen is titled «التقدّم والمراجعة».
- Ayah learners see «آية محفوظة من …».
- A review card shows what is due, with «ابدأ المراجعة».
- Home has «عرض التقدّم والمراجعة».

**C. Guest transfer**
- New session state `guestStatus`: `offer`, `declined`, `already-in-account`, `conflict` (added in the review, §8.1), `claimed-by-other`, `check-failed`.
- A permanent card in «المزيد ← الحساب» states the outcome, with «نقل إلى حسابي» or «إعادة المحاولة».
- Consent is still explicit. Nothing transfers on its own, and no account linking by email was added.

**D. Guest storage**
- New `atomicFileKV` in core: temp file → backup → replace; reads recover from an interrupted write; unreadable data throws instead of reading as empty.
- The Android `fileKV` is a thin adapter over it. Existing `<key>.json` files are read unchanged.
- Unreadable preferences fall back to defaults.

**E. Navigation — measured, not changed**
- Every tab switch is now timed and logged (`[nav] <tab> <ms>`, tab press → second frame after the new screen renders).
- **Tried and withdrawn:**
  1. *Keeping visited tabs mounted* (hidden instead of rebuilt) made More slower (33 → 66 ms) and Today slightly slower (38 → 49 ms).
  2. *Caching each tab's element* as well brought Today to 33 and Mushaf to 53, but More stayed at 66 and Progress at 72.
  - Showing a hidden screen still costs a full native layout and draw. No consistent gain was shown, so the code is back to the 0.3.3 navigation.
- **Finding:** on the CI emulator every switch is under 100 ms, and scheduling costs under 3 ms. The slowness Omar feels on the Redmi Note 14C is **not reproduced**, and its bottleneck is **not identified**.
- **Next step:** measure on a low-end phone, e.g. Omar's device with the 0.3.4 build: `adb logcat -s ReactNativeJS | grep "\[nav\]"`, or a profiling build. Optimize only after that.

**F. Authentication and sync**
- A cancelled Google picker now says «أُلغي اختيار الحساب. لم يتغيّر شيء…».
- Sync and plan changes were not modified.

## 4. Evidence

| Check | Baseline (0.3.3 code) | After (0.3.4) |
|---|---|---|
| After saving 1–3 the screen names 4–5 | Pass («الجديد: الناس ٤–٥») | Pass |
| Saved and remaining ranges both stated | — (not stated) | Pass |
| 1–3 not offered again | — | Pass |
| Progress screen titled, counts ayahs (٣) | — («٠ صفحات») | Pass |
| Progress after app restart | Pass | Pass («٣ آية محفوظة») |
| All `emulator-r14` checks, final commit `5196f7f` | — | **11/11 pass** (run 48949600184) |
| Navigation (median ms per tab switch, CI emulator) | mushaf 65 · progress 68 · more 33 · today 38 | final build (0.3.3 navigation code): mushaf 66 · progress 83 · more 49 · today 47. Attempts 1–2 → withdrawn. **Identical navigation code measured 33 and 49 ms for More in two runs, so differences of about 15 ms are noise.** Progress may be slightly slower because of the new review card; to be checked on the device |
| Core unit tests (workspace) | 144 | 184 (+10 crash-safe storage, +7 guest transfer status, +3 scheduling cost, +9 transfer conflicts, +11 storage durability; 1 old test changed, see §8.2) |
| Firestore rules tests (CI) | — | 40/40 |
| Mobile typecheck and bundle (CI) | — | Pass |


## 5. Verified and unverified

**Verified (by automated tests or the emulator):**
- the partial-save wording and scheduling;
- the progress screen content;
- persistence after restart (guest);
- the crash-safe storage protocol at every crash point;
- every guest-transfer status, including no cross-account offer, no duplicate on transfer, and resume after interruption (existing tests);
- and that scheduling cost is not a navigation bottleneck.

**Not verified (needs a device or an account):**
- tests 7, 10, 12 on Omar's Redmi;
- test 18: the cause of the slowness, which was not reproduced on the emulator;
- Google sign-in, Google cancel (16) and Google transfer (12) — not possible on the emulator without a real Google account;
- Android ↔ web with a **Google** account (13, 14). Related evidence exists only for email accounts: the dev-project emulator run on 11 Dec passed guest import + web target change;
- the next-day review (19);
- the Firebase configuration, which could not be read (no credentials in this environment).

## 6. Android test APK with Google sign-in
**Not produced.** The approved process builds the intermediate APK only on `feature/foundation-completion`, and the owner then re-signs it. Building it from this branch would require merging (not allowed before review) or widening the workflow trigger (a change to the signing process).

After approval and merge:
1. CI builds the intermediate.
2. The owner signs it as described in `docs/RAFIQ-13-Android-Google-Test.md`.
3. Omar installs it **over** 0.3.3 and uses `docs/RAFIQ-14-device-checklist-0.3.4-ar.md`.

## 7. Other deliverables
- **v0.4 integration plan:** `docs/RAFIQ-14-v0.4-Integration-Plan.md`. Order: reminders → background audio → deletion with Google re-auth → offline outbox; each as its own PR.
- **Free memorization and assessment architecture (design only):** `docs/RAFIQ-14-Assessment-Architecture.md`. It recommends written correction first, using the existing `compareAyahWithCharacterDiff`, and audio as a later research track.
- **Release notes and device checklist:** `apps/mobile/RELEASE_NOTES.md` (0.3.4) and `docs/RAFIQ-14-device-checklist-0.3.4-ar.md`.

## 8. Final review corrections (12 December 2026)

### 8.1 Guest transfer correctness
**Bug found:** `buildImport` transfers a surah only when the account has **no** record of it. With guest An-Nas 1–5 and account 1–3, nothing was transferred.
- RAFIQ-14's status then said «موجود في حسابك بالفعل», which was false.
- `confirmImport` then archived and reset the guest space, silently hiding ayahs 4–5. That code path existed before RAFIQ-14 as well.

**Fix:** `classifyImport` (core) compares every guest record with the account:
- **transferable:** not in the account;
- **identical:** same `done`, or same page schedule;
- **covered:** the account is further along, or the page is memorized in both;
- **conflict:** the device is further along than the account.

What changes:
- «موجود في حسابك» is shown only when nothing conflicts.
- Conflicts are listed by surah with both counts. They are never transferred and never overwritten (the cloud import stays create-only and unchanged).
- A transfer that leaves conflicts records a new `partial` journal phase. The guest data stays visible on the device, still claimed by that account and not offered to another.
- Archiving the device copy happens only when the learner chooses «الاحتفاظ بتقدّم الحساب فقط» and confirms. It is refused while a transfer is still on offer.

Tests (`guestImportConflicts.test.ts`, 9): guest 5 vs account 3; identical; account ahead; mixed transferable + conflict (only the missing surah is written, the conflict is kept and not finalized, even after a restart); isolation of a partial import; explicit archive; archive refused while an offer exists; full transfer still finalizes.

### 8.2 Guest storage durability
| Issue | Fix | Test |
|---|---|---|
| `set()` swallowed recovery errors and could write over unreadable data | Recovery errors propagate; a write over unreadable data is refused and the data is left as is | ✓ |
| Concurrent reads and writes shared the temp and backup files | Per-key operation queue in `atomicFileKV` | 20 parallel writes + 20 reads: no error, no stray file, every read complete |
| Concurrent read-modify-write in `localRepo` | One queue per storage and key, shared by every repo over the same storage | parallel commit + journal update both survive; two repos, no lost update |
| Interrupted removal could bring back an older value | Delete order temp → backup → main | crash at every step |
| Valid JSON with an incompatible schema or version read as **empty**, and the next save overwrote it | `parseGuest` throws `GuestDataError`; the session shows a load error; stored data untouched | 4 schema cases + session test |

`storageDurability.test.ts` has 11 tests; **10 of them fail on the previous code**, which confirms they cover the reported problems. One existing test (`ayahMode.test.ts`) asserted the old unsafe behaviour (corrupt data reads as empty). It was changed to assert the new behaviour, with a comment explaining why.

### 8.3 Product decisions
Recorded in `docs/RAFIQ-14-Assessment-Architecture.md` §0. §4.1 adds the normalization requirement.

**Finding:** the existing diff engine forgives alef/hamza forms, final ى/ي and final ة/ه everywhere, so «رحمه» for «رحمة» or «علي» for «على» would pass. This must change before written correction ships.

### 8.4 Release
- The next Google build gets versionCode `100 + run number`. Run #1 was 101, so the next is at least 102. A new workflow check fails the build if the code would be ≤ 101.
- Package ID and signing are unchanged.
- The device checklist no longer assumes a fresh An-Nas plan: it records the starting state and gives the expected outcome for each guest/account combination.

## 9. Decisions for the owner
1. Review and merge the PR. After that: build the Google intermediate APK, sign it, and send it to Omar.
2. When to start v0.4 integration step 1 (reminders).

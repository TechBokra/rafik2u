# RAFIQ-06b — Teachers & circles: authorization test plan

**Status:** plan only. The deployed `firestore.rules` still deny every circle, join-code, teacher-viewer and assessment path, and `TEACHER_ACCESS_ENABLED` is `false` in `packages/core/src/circles.ts`. Teacher access to live student data stays off until every gate below is green **and** the rules have had a human review.

## 1. One specification, two implementations

| Layer | File | Role |
|---|---|---|
| Isolation matrix (spec) | `packages/core/test/fixtures/authz-matrix.json` | A synthetic world (5 circles, 6 teachers, 1 admin, 5 students) and **45 cases**, each with an expected allow/deny and a reason |
| Reference model | `decide()` in `packages/core/src/circles.ts` | Pure TypeScript with the shape the rules will take: a bounded number of document reads and no queries |
| Reference test | `packages/core/test/circles.test.ts` | Asserts `decide()` reproduces all 45 rows (passing in CI today) |
| Rules test (to build) | `firebase/tests/circles.test.mjs` | Seeds the same world into the emulator, then replays every row as a real SDK call. `expect:true` → `assertSucceeds`; `expect:false` → `assertFails` |

A change to the matrix must update both implementations in the same PR. CI fails if they disagree.

## 2. The access rule under test

A teacher **T** may read student **S**'s `plan | pages | days | sessions` only if:

1. T has the `teacher: true` ID-token claim, and
2. the pointer `users/S/viewers/T` exists and cites 1–3 circles, and
3. for **at least one** cited circle **C**, all of these hold:
   - `circles/C.status == 'active'`
   - `T ∈ circles/C.teacherIds`
   - `circles/C/members/S.status == 'active'`

The pointer is an index, not an authority. Every condition is re-checked on each read, so leaving, removal, teacher removal and archiving take effect immediately, even when a stale pointer remains. Worst case: 1 pointer read plus 3 × 2 = 7 `get()` calls, under the 10-call limit.

Teachers **never** read `users/S` (profile and e-mail) or `users/S/memberships` (other circles). They **never** write anything under `users/S`. Admin access stays read-only.

## 3. Matrix coverage (45 cases)

| Group | Cases | What it proves |
|---|---|---|
| Own data / strangers | AZ-01…04 | Students reach only their own data; unauthenticated access is denied |
| Teacher read path | AZ-10…16 | Allowed areas only; no profile, no memberships, no writes, no injected self-assessments |
| Cross-circle | AZ-20…24 | A teacher of A gets nothing in B, even for a student shared with B, and even with a forged pointer citing B |
| Multi-circle | AZ-30…32 | A student in two circles is visible to the teachers of both, each through their own circle |
| Leave / remove / pending | AZ-40…46 | A stale pointer grants nothing after leave or remove; pending members are not readable; a student who left keeps their assessment history |
| Removed teacher / no claim / archived | AZ-50…55 | Removal from `teacherIds` takes effect at once; a listed user without the claim has no powers; archived circles are frozen |
| Teacher powers in own circle | AZ-60…68 | Assign, assess and remove only in own circle; only the owner or admin edits co-teachers; students cannot write teacher assessments or see classmates |
| Admin | AZ-70…73 | Admin reads everything, writes no student progress, and is not a teacher by default |

## 4. Write-path tests (to add with the rules; each is an emulator case)

**Circle creation**
- C-01: Admin creates a circle with `ownerRole: 'admin'`. ✔
- C-02: An approved teacher (claim) creates a circle with `ownerRole: 'teacher'`, `ownerId == self` and `self ∈ teacherIds`. ✔
- C-03: A teacher creates a circle that omits themselves, or names another owner. ✘
- C-04: A student (no claim) creates a circle. ✘
- C-05: A circle with `settings.allowsMinors != false`. ✘
- C-06: A teacher's 11th active circle. ✘ The counter in `teachers/{uid}.activeCircles` is checked with `getAfter`.
- C-07: `ownerId`, `ownerRole` or `createdAt` changed on update. ✘

**Join codes**
- J-01: A teacher of C creates `joinCodes/{code}` for C with expiry ≤ 14 days and maxUses ≤ 100. ✔
- J-02: Any user lists `joinCodes`. ✘ Only `get` by exact id is allowed.
- J-03: A teacher of another circle creates a code for C. ✘
- J-04: A code id not matching `^[2-9A-HJKMNP-TV-Z]{12}$`. ✘

**Joining** (one atomic batch)
- K-01: The batch creates the member, the membership mirror and `uses + 1`. ✔
- K-02: The member doc is created without the matching `uses + 1`. ✘
- K-03: An expired, revoked or exhausted code. ✘
- K-04: The member status is `active` when the circle requires approval. ✘ It must be `pending`.
- K-05: A student writes a member doc for another uid. ✘
- K-06: Re-joining after `removed`. ✘
- K-07: Re-joining after `left`. ✔

**Viewer pointer**
- V-01: A teacher writes `users/S/viewers/self` citing C, where they teach C and S is active in C. ✔
- V-02: The same write citing a circle they don't teach, or where S is not active. ✘
- V-03: A pointer citing more than 3 circles. ✘
- V-04: A teacher writes a pointer for another teacher. ✘
- V-05: The student deletes any pointer on their own data. ✔ This is part of leaving and always allowed.

**Leave / remove**
- L-01: The student sets their own member status to `left` and the mirror to `left` in one batch. ✔
- L-02: A teacher of C sets a member to `removed`. ✔ A teacher of another circle. ✘
- L-03: Anyone moves a member from `left` or `removed` back to `active`. ✘ Re-joining needs a new code.
- L-04: After L-01 or L-02, every teacher read of S through C fails in the same test (the matrix rows are re-run).

**Assignments and assessments**
- A-01: A teacher of C creates an assignment whose audience contains only active members. ✔ An inactive member. ✘
- A-02: A teacher assessment with `assessment: 'teacher'`, `createdBy == self`, an active student and rubric bounds. ✔
- A-03: An assessment `method` outside `in-person | call`, such as automated scoring. ✘
- A-04: An assessment updated more than 24 h after creation. ✘ A correction is a new document with `correctsId`.
- A-05: A student creates or edits any assessment. ✘ Writing `assessment: 'teacher'` into their own sessions stays ✘, as already tested in RAFIQ-07.

## 5. Gates before teacher access is enabled

1. Rules for every path above are written, and `circles.test.mjs` replays all 45 matrix rows plus the write-path cases, green in CI.
2. A human reviews `firestore.rules`, with a diff walkthrough of the teacher-read function.
3. Live verification on `rafiq-dev-techbokra` with synthetic accounts only (2 circles, 3 teachers, 5 students): the matrix is re-run with the JS SDK as in `e2e/live.test.ts`.
4. Guardian/consent design approved (RAFIQ-06 §7). Until then `allowsMinors` must stay `false`, and no real minor uses the product.
5. Only then: `TEACHER_ACCESS_ENABLED = true`, in its own PR.

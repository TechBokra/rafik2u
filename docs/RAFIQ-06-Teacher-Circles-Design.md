# RAFIQ-06 — Teachers, circles and assessment (v2, refined design)

**Status:** design and shared contracts only, on branch `feature/teacher-circles-design`. **Teacher access to live student data is OFF.** The deployed rules deny every circle and teacher path (covered by tests), and `TEACHER_ACCESS_ENABLED = false` in `packages/core/src/circles.ts`.

**What changed since v1:** the provisional directions from the Phase 4 review are folded in:
- Approved teachers may create circles.
- Invite-code enrollment, with an optional approval step.
- Individual use stays first-class.
- Configurable units and review methods.
- Strict separation of self-assessment and teacher assessment.
- A corrected membership and revocation model (multi-circle, teacher removal, leave).
- A guardian/privacy gate.

**Deliverables in this branch:**
| Artifact | Path |
|---|---|
| Shared data contracts (types, validators, join/leave planners, reference access model) | `packages/core/src/circles.ts` |
| Contract and isolation-matrix tests (60, passing) | `packages/core/test/circles.test.ts` |
| Isolation matrix (45 cases, shared with the future rules tests) | `packages/core/test/fixtures/authz-matrix.json` |
| Authorization test plan | `docs/RAFIQ-06b-Authorization-Test-Plan.md` |
| UX prototypes (RTL, static, synthetic data) | `docs/prototypes/teacher-circles.html` |

**Constraints:** Spark (no Cloud Functions, so every invariant is enforced by rules over one atomic batch, using `getAfter`); deny by default with a test for every collection; roles from custom claims only; no AI assessment; no messaging; pedagogy configurable.

## 1. Roles and trust

| Actor | Gets the role by | Can |
|---|---|---|
| Student | Any account | Own data; join with a code; leave; read own assignments and teacher assessments |
| Individual learner | Same account, no circle | The full Phase 4 journey, unchanged. Circles are optional and add nothing a solo user needs |
| Approved teacher | `teacher: true` claim, granted by an admin through `grant-role.mjs` after human approval | Create own circles (owner) and teach circles they are listed on; read progress of **active** members only; assign; record assessments; remove members |
| Admin | `admin: true` claim | Create circles for any teacher; edit teacher lists; archive; read everything, but **read-only on student data** |

The claim alone grants nothing. Every teacher action also needs `uid ∈ circle.teacherIds` and an active circle.

## 2. Data model

```
circles/{c}                     CircleDoc  { name, status, ownerId, ownerRole, teacherIds[1..3], settings, … }
circles/{c}/members/{s}         MemberDoc  { status: pending|active|left|removed, displayName, joinedVia, joinedOn, endedOn?, endedBy? }
circles/{c}/assignments/{a}     AssignmentDoc { kind: hifz|muraja|test, scope: pages|ayahs, audience: all|students[], dueOn, notes }
circles/{c}/assessments/{x}     TeacherAssessmentDoc { assessment:'teacher', studentId, heardOn, scope, rubric, method: in-person|call, correctsId? }
joinCodes/{CODE}                JoinCodeDoc { circleId, expiresOn (≤14 d), maxUses (≤100), uses, revoked }   — get-only, never list
teachers/{t}                    { activeCircles }  — counter kept in the same batch (cap 10)
users/{s}/memberships/{c}       MembershipDoc — the student's mirror, so the "My circles" list needs no query on circles
users/{s}/viewers/{t}           ViewerGrantDoc { circles[1..3] } — a POINTER, re-verified on every read (§3)
```

Full TypeScript contracts with Arabic validation messages live in `packages/core/src/circles.ts`. Web, Android, admin and the rules tests all import the same file.

**Configurable per circle** (`CircleSettings`; all defaults provisional until Omar's product discovery session):
- `unit`: `page` (default), `half-page`, `ayah-range`, or `lines` (with `linesPerUnit` from 1 to 15).
- `reviewMethod`: `spaced` (default), `cycle`, or `teacher-defined`.
- `teacherMayLockPlan`: default **false**. The student's own plan stays theirs unless the circle opts in.
- `enrollment`: `code` (default) or `code-with-approval`.
- `allowsMinors`: **must be `false`** until §7 is delivered. Validators and rules reject anything else.
- `showSelfRatingToTeacher`: default true, always labelled as self-reported.

## 3. Membership, access and revocation (corrected)

**Join** (one batch, checked with `getAfter`):
1. Create `members/{self}` with status `active`, or `pending` when the circle requires approval.
2. Create the mirror `users/{self}/memberships/{c}`.
3. Write `joinCodes/{code}.uses + 1`.

A code that is expired, revoked or used up fails. A student who was **removed** cannot rejoin with an old code; one who **left** may rejoin.

**Teacher read of student data:** the pointer `users/S/viewers/T` names up to 3 candidate circles. The rule allows the read only if, for one of them, **all** of these hold: T has the teacher claim, the circle is active, T is one of its teachers, and S is an active member. Worst case is 7 `get()` calls.

The pointer is written by the teacher once they can prove membership (or by the student at join time). Because it is only an index:

| Event | Effect | Why |
|---|---|---|
| Student leaves (`left`) | Access ends at the next read | The member check fails; the student may also delete the pointers |
| Teacher removes a student (`removed`) | Access ends at once | Same |
| Admin or owner removes a teacher from `teacherIds` | Access ends at once | The teacher check fails, even though the pointer still exists |
| Circle archived | Teachers lose access; admin keeps read access | The status check fails |
| Claim revoked | No teacher powers anywhere | The claim check fails |
| Student in two circles with different teachers | Each teacher sees them through their own circle | The pointer cites that teacher's circle |
| One teacher shares two circles with the student | Allowed while either circle is valid | The pointer cites both (max 3) |

**What teachers see:** plan, pages, days and sessions. **Not** the profile (e-mail), **not** memberships (other circles), and they never write anything under `users/S`. The roster shows only the display-name snapshot stored on the member doc.

## 4. Self-assessment vs teacher assessment

| | Self-assessment | Teacher assessment |
|---|---|---|
| Stored in | `users/S/sessions` (`assessment: 'self'`, enforced by rules since RAFIQ-07) | `circles/C/assessments` (`assessment: 'teacher'`) |
| Written by | The student only | A teacher of C only, for an active member |
| How | The student's own rating after reviewing | After hearing the student in person or on a call; **no automated or AI scoring** |
| Editing | Immutable | Editable for 24 h, then corrections are new docs with `correctsId` |
| Shown as | «تقييم ذاتي» (grey label) | «تقييم المعلم» (green label, with teacher and date) |

They are never merged into one number. The progress map keeps the student's self-reported state; a teacher assessment appears as its own badge on the page or range it covers.

## 5. UX (prototypes: `docs/prototypes/teacher-circles.html`)

**Student**
- S1 «حلقاتي»: list of joined circles, plus "Join with a code" (12 characters, accepts dashes, lower case and Arabic-Indic digits).
- S2 Join: code → circle preview (name, teachers' display names, what the teacher will see) → confirm. The consent text names exactly what is shared.
- S3 Circle card: assignments and due dates, latest teacher assessment, a "Leave circle" button with a clear statement that access ends at once.

**Teacher (web first)**
- T1 «حلقاتي»: one card per circle. "Create circle" is shown only to approved teachers.
- T2 Circle dashboard: a roster table (today, streak, overdue reviews, last teacher assessment), a pending-approval queue, and join-code management (create, copy, revoke).
- T3 Record assessment: quick form with tap counters, grade, and method (in person or call).
- T4 Assign: scope picker by pages or by surah/ayah (validated against Hafs bounds), audience, due date.

**Admin**
- A1 Circles: create for a teacher, edit teacher lists, archive. Teacher approval stays through `grant-role.mjs`.

## 6. Implementation order (after this design is approved)

1. Rules, plus `firebase/tests/circles.test.mjs` replaying the 45-row matrix and the write-path cases in RAFIQ-06b §4.
2. Human review of the rules.
3. Admin and teacher circle creation, plus join codes.
4. Student join, leave and "My circles" (web and Android).
5. Teacher roster, assessments and assignments (web, then Android).
6. Live synthetic verification on `rafiq-dev-techbokra`, then flip `TEACHER_ACCESS_ENABLED` in a separate PR.

## 7. Guardians and privacy — gate before any real minor participates

No real minor may use Rafiq until these points are designed, approved and implemented:
- **Age gate at sign-up.** Self-declared age band only; no birth date is stored.
- **Guardian link.** A guardian account linked through a code issued to the guardian; the guardian has read-only access to the child's progress and teacher assessments.
- **Consent record.** Consent is required before the child can join a circle, and the guardian can withdraw it, which works like leaving.
- **Data minimisation.** Teachers see only the display name; no e-mail, phone or photo. No free-text messaging (out of scope).
- **Retention.** When a student leaves, the teacher loses access at once. Assessments stay visible to the student, guardian and admin. A deletion request removes the student's data and anonymises their assessments. The retention period needs Omar's decision.
- **Gender settings** (circle visibility or teacher assignment rules) need Omar's decision; they are not encoded yet.
- Until then `allowsMinors: false` is enforced, and testing uses synthetic adult accounts only.

## 8. Out of scope

Messaging (teacher↔student or guardian), AI or automated recitation assessment, payments, and public circle discovery.

## 9. Decisions still needed from Omar / Tech Bokra

1. Teacher limits: is a cap of 10 active circles per teacher and 60 students per circle acceptable?
2. Default enrollment: open code (proposed) or approval required?
3. Unit and review defaults per level (all configurable today).
4. Assessment rubric categories and grade scale; whether a grade gates progress to new pages.
5. Should teachers see students' self-ratings (default yes, labelled)?
6. Guardian model, retention period and gender rules (§7).

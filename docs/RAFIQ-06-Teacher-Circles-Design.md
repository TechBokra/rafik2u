# RAFIQ-06 — Teachers, circles and assessment: data model and UX specification

**Status:** design for review. **Nothing in this document is implemented.** Until it is approved, Firestore rules deny every teacher and circle path (this is covered by tests).

**Constraints this design respects:**
- Spark plan, so **no Cloud Functions or server triggers**. Every invariant is enforced by security rules over documents written together in atomic batches.
- Deny by default, with an emulator test for every collection.
- Roles come only from custom claims.
- No AI recitation assessment.
- Memorization techniques stay configurable.

## 1. Roles and trust

| Actor | How they get the role | What they can do |
|---|---|---|
| Student | Any signed-up account | Their own data; join circles with a code; read their own assignments and assessments |
| Teacher | `teacher: true` claim (granted by `grant-role.mjs` after human approval) **and** listed in `circle.teacherIds` | Manage only the circles they are listed on; read the progress of students who joined those circles; write assignments and assessments there |
| Admin | `admin: true` claim | Create circles, assign teachers, read everything (read-only on student data), archive circles |

A teacher claim alone grants **nothing**. Access always needs the claim **and** an explicit link to the specific circle.

## 2. Data model (Firestore)

```
circles/{circleId}
  name, level, schedule, status: 'active'|'archived',
  teacherIds: string[] (1..3), createdBy, createdAt, updatedAt

circles/{circleId}/joinCodes/{code}          // code = 10+ random chars; existence = valid code
  createdBy, createdAt, expiresAt, maxUses?   // readable by nobody (get-by-id only via rules exists())

circles/{circleId}/members/{studentUid}
  status: 'active'|'left', joinedAt, displayName (snapshot), joinCode (must exist at write time)

users/{studentUid}/memberships/{circleId}    // student-side mirror, written in the same batch
  circleName, joinedAt, status

users/{studentUid}/viewers/{teacherUid}      // read grant for one teacher, written in the same batch
  circleId, grantedAt

circles/{circleId}/assignments/{assignmentId}
  kind: 'hifz'|'muraja'|'test', scope: {fromPage,toPage} | {surah, fromAyah, toAyah},
  studentIds: string[] | 'all', dueDate, notes, createdBy, createdAt

circles/{circleId}/assessments/{assessmentId}
  studentId, date, scope, rubric: { hifzErrors, tajweedErrors, hesitations, grade: 'excellent'|'good'|'needs-work'|'repeat' },
  notes (≤ 1000), createdBy (teacher), createdAt
  // Recorded by a teacher after hearing the student in person or on a call. No automated scoring.
```

The student's own `plan/active` gains one optional field: `source: { type: 'teacher', circleId, assignmentId }`. When it is set, the fields the teacher fixed are shown as locked in the UI. The student can always see where the plan came from.

## 3. Isolation rules (sketch; each line becomes an emulator test)

1. **Circle read:** `isAdmin() || (isTeacher() && uid in circle.teacherIds) || exists(members/{uid})`.
2. **Circle create/update:** admin only. The teacher list changes only through admin.
3. **Join:** a student may create `members/{self}` **only if** `exists(joinCodes/{request.resource.data.joinCode})` and the code has not expired. The same batch must create:
   - `users/{self}/memberships/{circleId}`, and
   - `users/{self}/viewers/{t}` for each `t in circle.teacherIds`.

   Rules enforce this with `getAfter()`, so a partial write fails.
4. **Teacher reads student data** (`users/{s}/plan|pages|days|sessions`) when `isTeacher() && exists(users/{s}/viewers/{request.auth.uid})` **and** that viewer doc's circle still lists the teacher (`get(circles/{viewer.circleId}).teacherIds`). This is read-only; teachers never write a student's progress.
5. **Leave:** the student sets `members/{self}.status = 'left'` and deletes their `viewers/*` docs in one batch. Access ends at once. Assessment history stays readable by the student and admin.
6. **Assignments and assessments:** only the circle's teachers can create them, and only for students who are active members. Students read their own (`studentId == uid` or `'all'`). Assessments are immutable after 24 h; corrections are new documents that reference the old one.
7. **Cross-circle:** a teacher of circle A gets 403 on every path of circle B and on B-only students. This is tested explicitly.
8. **Removed teacher:** when a teacher is removed from `teacherIds`, rule 4 fails at once even though the stale `viewers` doc still exists.

**Why viewer grants live under the student:** rules cannot run queries, so a teacher's read of `users/{s}/pages` must be decidable from one or two `get()`s. The grant doc under the student gives that, and only the student or the join batch can create it.

## 4. UX specification

**Student**
- «حلقاتي» tab: shows circles joined, plus a "Join with a code" button.
- Circle card: teacher name, schedule, active assignments with due dates, latest assessment summary.
- A teacher-assigned plan replaces "My plan" with a banner «خطة من المعلم». Techniques stay configurable where the teacher allows.
- Assessment view: grade, error counts and notes. No numeric "score" unless Omar wants one (§6).

**Teacher (web first, Android second)**
1. **My circles:** one card per circle with active students, today's completion % and students with overdue reviews.
2. **Circle dashboard:** student table (today ✓/–, streak, pages memorized, overdue reviews, last session, last assessment), filters, and a «طلاب يحتاجون متابعة» list (≥3 missed study days or rising lapses).
3. **Student detail:** plan, page map (the shared `ProgressView`), session history, assessments.
4. **Assign:** choose students or the whole circle → scope (pages or surah/ayah via the verified Quran picker) → kind → due date → notes. Optionally push it as the student's plan.
5. **Record assessment:** a quick form designed for use during the session. Pick student → scope (pre-filled from today's tasks) → tap counters for hifz errors, tajweed errors and hesitations → grade → note → save. It works offline and syncs later.
6. **Reports:** weekly and monthly per circle: pages memorized, review completion, assessments by grade, attendance proxy (days completed). These are computed client-side with Firestore `count()`/queries, since there are no server jobs on Spark. They can be exported as CSV.

**Admin**
- Create a circle, assign teachers, generate join codes (shown once), archive a circle.
- A read-only view of everything, plus the existing Students tab.

## 5. Implementation plan (after approval)

1. Shared types plus pure functions in `packages/core` (assignment scope validation, report aggregation), with unit tests.
2. Rules plus emulator tests, at least 30 cases: every row of §3, including cross-circle and removed-teacher cases.
3. Admin: circles and join codes.
4. Student: join, memberships, assignments and assessments views (web and Android).
5. Teacher: dashboard, student detail, assign, assess, reports (web, then Android).
6. Live verification on `rafiq-dev-techbokra` with synthetic circles (two circles, two teachers, five students), including the isolation matrix.

## 6. Decisions needed from Omar / Tech Bokra

1. **Who creates circles?** Admin only (proposed), or can approved teachers create their own?
2. **Enrollment:** join codes (proposed), teacher-sent invites by email, or admin bulk import?
3. **Unit of memorization:** page (current), half page, fixed line counts, or ayah ranges per student level?
4. **Review methodology:** recent and far review defaults, cycle vs spaced, and daily caps. Should teachers be able to impose them?
5. **Assessment rubric:** which error types to count (hifz / tajweed / hesitation), the grade scale, and whether there is a pass threshold for moving to new pages.
6. **Student self-rating:** keep it alongside teacher assessment, or hide it once a teacher assesses?
7. **Minors and guardians:** if children use Rafiq, do we need guardian accounts or consent, and what can guardians see?
8. **Communication:** is in-app messaging between teacher and student or guardian in scope for the MVP?
9. **Gender segregation:** are there circle or teacher visibility rules to encode?
10. **Data retention:** how long should assessments and sessions be kept after a student leaves a circle?

/**
 * RAFIQ-06 — shared data contracts for teachers and circles (DESIGN STAGE).
 *
 * Types, validators and pure "write planners" shared by web, Android, admin and the future
 * Firestore rules tests. Nothing here talks to Firebase, and the deployed rules still DENY every
 * circle / teacher path. `TEACHER_ACCESS_ENABLED` stays false until the isolation rules are
 * reviewed and the authorization test plan (docs/RAFIQ-06b-Authorization-Test-Plan.md) passes.
 *
 * Pedagogical defaults (units, review methods, rubric) are PROVISIONAL and configurable per circle.
 */

/** Hard gate. Do not flip without an approved rules review + passing isolation matrix. */
export const TEACHER_ACCESS_ENABLED = false as const;

export const CIRCLE_LIMITS = {
  maxTeachersPerCircle: 3,
  maxActiveCirclesPerTeacher: 10,
  maxCirclesPerStudent: 5,
  /** A teacher→student read grant may cite at most this many shared circles (rules check each by index). */
  maxCirclesPerViewerGrant: 3,
  maxStudentsPerCircle: 60,
  joinCodeLength: 12,
  joinCodeMaxDays: 14,
  joinCodeMaxUses: 100,
  nameMax: 80,
  notesMax: 1000,
  /** Teacher assessments become immutable after this; corrections are new docs. */
  assessmentEditHours: 24,
} as const;

// ───────────────────────── types ─────────────────────────

export type CircleStatus = 'active' | 'archived';
export type MemorizationUnit = 'page' | 'half-page' | 'ayah-range' | 'lines';
export type ReviewMethod = 'spaced' | 'cycle' | 'teacher-defined';
export type EnrollmentMode = 'code' | 'code-with-approval';
export type MemberStatus = 'pending' | 'active' | 'left' | 'removed';

/** Per-circle configuration. Every value is provisional until Omar's product discovery session. */
export interface CircleSettings {
  unit: MemorizationUnit;
  /** Only when unit === 'lines' (Madani mushaf has 15 lines per page). */
  linesPerUnit?: number;
  reviewMethod: ReviewMethod;
  /** Whether the teacher may lock fields of a student's own plan. */
  teacherMayLockPlan: boolean;
  enrollment: EnrollmentMode;
  /** Minors must NOT join until the guardian/consent flow exists (see RAFIQ-06 §7). */
  allowsMinors: false;
  /** Whether students see their own self-ratings next to teacher assessments. */
  showSelfRatingToTeacher: boolean;
}

export interface CircleDoc {
  name: string;
  description?: string;
  status: CircleStatus;
  /** Creator. Admin, or an approved teacher (teacher claim) who must also be in teacherIds. */
  ownerId: string;
  ownerRole: 'admin' | 'teacher';
  teacherIds: string[];
  settings: CircleSettings;
  createdAt: unknown;
  updatedAt: unknown;
}

/** Top-level `joinCodes/{code}` so a student can resolve a code with one get (never list). */
export interface JoinCodeDoc {
  circleId: string;
  createdBy: string;
  createdAt: unknown;
  /** YYYY-MM-DD, inclusive. */
  expiresOn: string;
  maxUses: number;
  uses: number;
  revoked: boolean;
}

/** `circles/{c}/members/{studentUid}` — the authoritative membership. */
export interface MemberDoc {
  status: MemberStatus;
  /** Display name snapshot only. Teachers never see e-mail or other contact data. */
  displayName: string;
  joinedVia: string;   // join code
  joinedOn: string;    // YYYY-MM-DD
  /** Set when status becomes left/removed. */
  endedOn?: string;
  endedBy?: string;
}

/** `users/{s}/memberships/{c}` — the student's own mirror (lets the student list circles without a query on circles). */
export interface MembershipDoc {
  circleName: string;
  status: MemberStatus;
  joinedOn: string;
  endedOn?: string;
}

/**
 * `users/{s}/viewers/{teacherUid}` — a POINTER, not an authority.
 * Rules authorise a teacher read only if, for some cited circle c:
 *   teacher claim ∧ uid ∈ circles/c.teacherIds ∧ circles/c.status == 'active' ∧ circles/c/members/s.status == 'active'.
 * So a stale pointer (student left, teacher removed, circle archived) grants nothing.
 */
export interface ViewerGrantDoc {
  circles: string[];   // 1..maxCirclesPerViewerGrant
  updatedOn: string;
}

export type AssignmentKind = 'hifz' | 'muraja' | 'test';
export type AssignmentScope =
  | { type: 'pages'; fromPage: number; toPage: number }
  | { type: 'ayahs'; surah: number; fromAyah: number; toAyah: number };

export interface AssignmentDoc {
  kind: AssignmentKind;
  scope: AssignmentScope;
  /** Explicit student ids (active members at creation time) or the whole circle. */
  audience: { type: 'all' } | { type: 'students'; ids: string[] };
  dueOn: string;
  notes?: string;
  createdBy: string;
  createdAt: unknown;
}

export type TeacherGrade = 'excellent' | 'good' | 'needs-work' | 'repeat';

/** PROVISIONAL rubric; error categories are configurable once Omar decides (RAFIQ-06 §8). */
export interface AssessmentRubric {
  hifzErrors: number;
  tajweedErrors: number;
  hesitations: number;
  grade: TeacherGrade;
}

/**
 * `circles/{c}/assessments/{id}` — TEACHER-VALIDATED, written only by a teacher of the circle.
 * Never mixed with the student's self-ratings (`users/{s}/sessions`, assessment: 'self').
 */
export interface TeacherAssessmentDoc {
  assessment: 'teacher';
  studentId: string;
  heardOn: string;
  scope: AssignmentScope;
  rubric: AssessmentRubric;
  /** Human assessment only; no automated/AI scoring. */
  method: 'in-person' | 'call';
  notes?: string;
  /** Present when this doc corrects an earlier one (the earlier one is never edited after the window). */
  correctsId?: string;
  createdBy: string;
  createdAt: unknown;
}

export const ASSESSMENT_SOURCE_LABEL_AR = {
  self: 'تقييم ذاتي من الطالب',
  teacher: 'تقييم المعلم (بعد التسميع)',
} as const;

export const DEFAULT_CIRCLE_SETTINGS: CircleSettings = {
  unit: 'page',
  reviewMethod: 'spaced',
  teacherMayLockPlan: false,
  enrollment: 'code',
  allowsMinors: false,
  showSelfRatingToTeacher: true,
};

// ───────────────────────── Quran bounds (Hafs, 114 surahs / 6236 ayahs / 604 pages) ─────────────────────────

export const SURAH_AYAH_COUNTS: readonly number[] = [
  7, 286, 200, 176, 120, 165, 206, 75, 129, 109, 123, 111, 43, 52, 99, 128, 111, 110, 98, 135,
  112, 78, 118, 64, 77, 227, 93, 88, 69, 60, 34, 30, 73, 54, 45, 83, 182, 88, 75, 85,
  54, 53, 89, 59, 37, 35, 38, 29, 18, 45, 60, 49, 62, 55, 78, 96, 29, 22, 24, 13,
  14, 11, 11, 18, 12, 12, 30, 52, 52, 44, 28, 28, 20, 56, 40, 31, 50, 40, 46, 42,
  29, 19, 36, 25, 22, 17, 19, 26, 30, 20, 15, 21, 11, 8, 8, 19, 5, 8, 8, 11,
  11, 8, 3, 9, 5, 4, 7, 3, 6, 3, 5, 4, 5, 6,
];
const TOTAL_PAGES = 604;

// ───────────────────────── validation ─────────────────────────

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const UID_RE = /^[A-Za-z0-9_-]{6,128}$/;
const isInt = (n: unknown): n is number => typeof n === 'number' && Number.isInteger(n);
const uniq = <T>(xs: readonly T[]) => new Set(xs).size === xs.length;

export function validateScope(s: AssignmentScope): string[] {
  if (s.type === 'pages') {
    return isInt(s.fromPage) && isInt(s.toPage) && s.fromPage >= 1 && s.toPage <= TOTAL_PAGES && s.fromPage <= s.toPage
      ? [] : ['نطاق الصفحات غير صحيح (١–٦٠٤).'];
  }
  if (s.type === 'ayahs') {
    if (!isInt(s.surah) || s.surah < 1 || s.surah > 114) return ['رقم السورة غير صحيح.'];
    const max = SURAH_AYAH_COUNTS[s.surah - 1];
    return isInt(s.fromAyah) && isInt(s.toAyah) && s.fromAyah >= 1 && s.toAyah <= max && s.fromAyah <= s.toAyah
      ? [] : [`نطاق الآيات غير صحيح (١–${max}).`];
  }
  return ['نوع النطاق غير معروف.'];
}

export function validateCircleSettings(s: CircleSettings): string[] {
  const e: string[] = [];
  if (!['page', 'half-page', 'ayah-range', 'lines'].includes(s.unit)) e.push('وحدة الحفظ غير معروفة.');
  if (s.unit === 'lines' ? !(isInt(s.linesPerUnit) && s.linesPerUnit! >= 1 && s.linesPerUnit! <= 15) : s.linesPerUnit !== undefined)
    e.push('عدد الأسطر بين ١ و١٥ ويُستخدم مع وحدة الأسطر فقط.');
  if (!['spaced', 'cycle', 'teacher-defined'].includes(s.reviewMethod)) e.push('طريقة المراجعة غير معروفة.');
  if (!['code', 'code-with-approval'].includes(s.enrollment)) e.push('طريقة الانضمام غير معروفة.');
  if (s.allowsMinors !== false) e.push('لا يُسمح بانضمام القُصّر قبل تفعيل موافقة ولي الأمر.');
  return e;
}

export function validateCircle(c: Pick<CircleDoc, 'name' | 'status' | 'ownerId' | 'ownerRole' | 'teacherIds' | 'settings'>): string[] {
  const e: string[] = [];
  const name = (c.name ?? '').trim();
  if (!name || name.length > CIRCLE_LIMITS.nameMax) e.push('اسم الحلقة مطلوب (حتى ٨٠ حرفًا).');
  if (!['active', 'archived'].includes(c.status)) e.push('حالة الحلقة غير صحيحة.');
  if (!UID_RE.test(c.ownerId ?? '')) e.push('منشئ الحلقة غير صحيح.');
  const t = c.teacherIds ?? [];
  if (t.length < 1 || t.length > CIRCLE_LIMITS.maxTeachersPerCircle || !uniq(t) || !t.every(x => UID_RE.test(x)))
    e.push('عدد المعلمين بين ١ و٣ دون تكرار.');
  if (c.ownerRole === 'teacher' && !t.includes(c.ownerId)) e.push('المعلم المنشئ يجب أن يكون من معلمي الحلقة.');
  if (!['admin', 'teacher'].includes(c.ownerRole)) e.push('دور المنشئ غير صحيح.');
  return e.concat(validateCircleSettings(c.settings));
}

export function validateAssignment(a: Pick<AssignmentDoc, 'kind' | 'scope' | 'audience' | 'dueOn' | 'notes'>, activeMemberIds: readonly string[]): string[] {
  const e = validateScope(a.scope);
  if (!['hifz', 'muraja', 'test'].includes(a.kind)) e.push('نوع التكليف غير معروف.');
  if (!DATE_RE.test(a.dueOn)) e.push('تاريخ الاستحقاق غير صحيح.');
  if ((a.notes ?? '').length > CIRCLE_LIMITS.notesMax) e.push('الملاحظات طويلة جدًا.');
  if (a.audience.type === 'students') {
    const ids = a.audience.ids;
    if (!ids.length || !uniq(ids)) e.push('اختر طالبًا واحدًا على الأقل دون تكرار.');
    else if (!ids.every(id => activeMemberIds.includes(id))) e.push('بعض الطلاب ليسوا أعضاء نشطين في الحلقة.');
  }
  return e;
}

export function validateTeacherAssessment(a: Omit<TeacherAssessmentDoc, 'createdAt' | 'createdBy'>, activeMemberIds: readonly string[]): string[] {
  const e = validateScope(a.scope);
  if (a.assessment !== 'teacher') e.push('مصدر التقييم يجب أن يكون المعلم.');
  if (!activeMemberIds.includes(a.studentId)) e.push('الطالب ليس عضوًا نشطًا في الحلقة.');
  if (!DATE_RE.test(a.heardOn)) e.push('تاريخ التسميع غير صحيح.');
  const r = a.rubric;
  for (const k of ['hifzErrors', 'tajweedErrors', 'hesitations'] as const)
    if (!isInt(r[k]) || r[k] < 0 || r[k] > 99) e.push('عدد الأخطاء بين ٠ و٩٩.');
  if (!['excellent', 'good', 'needs-work', 'repeat'].includes(r.grade)) e.push('التقدير غير معروف.');
  if (!['in-person', 'call'].includes(a.method)) e.push('طريقة التسميع غير معروفة.');
  if ((a.notes ?? '').length > CIRCLE_LIMITS.notesMax) e.push('الملاحظات طويلة جدًا.');
  return e;
}

// ───────────────────────── join codes ─────────────────────────

/** Crockford-style alphabet without 0/O/1/I/L/U: 30 symbols → 12 chars ≈ 59 bits. */
export const JOIN_CODE_ALPHABET = '23456789ABCDEFGHJKMNPQRSTVWXYZ';

export function generateJoinCode(randomBytes: (n: number) => Uint8Array): string {
  const out: string[] = [];
  const A = JOIN_CODE_ALPHABET.length;
  const limit = 256 - (256 % A); // rejection sampling → no modulo bias
  while (out.length < CIRCLE_LIMITS.joinCodeLength) {
    for (const b of randomBytes(16)) {
      if (b < limit) out.push(JOIN_CODE_ALPHABET[b % A]);
      if (out.length === CIRCLE_LIMITS.joinCodeLength) break;
    }
  }
  return out.join('');
}

/** Accepts what people type: spaces, dashes, lower case, and Arabic-Indic digits (٢–٩). */
export function normalizeJoinCode(input: string): string {
  return input.replace(/[\u0660-\u0669]/g, d => String(d.charCodeAt(0) - 0x0660)).toUpperCase().replace(/[\s-]/g, '');
}

export const isWellFormedJoinCode = (code: string) =>
  code.length === CIRCLE_LIMITS.joinCodeLength && [...code].every(ch => JOIN_CODE_ALPHABET.includes(ch));

/** Display as XXXX-XXXX-XXXX. */
export const formatJoinCode = (code: string) => code.match(/.{1,4}/g)?.join('-') ?? code;

export function addDays(date: string, days: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export function newJoinCodeDoc(circleId: string, createdBy: string, today: string, days = 7, maxUses = 40): Omit<JoinCodeDoc, 'createdAt'> {
  const dd = Math.min(Math.max(1, Math.floor(days)), CIRCLE_LIMITS.joinCodeMaxDays);
  const mu = Math.min(Math.max(1, Math.floor(maxUses)), CIRCLE_LIMITS.joinCodeMaxUses);
  return { circleId, createdBy, expiresOn: addDays(today, dd), maxUses: mu, uses: 0, revoked: false };
}

// ───────────────────────── join / leave / remove planners ─────────────────────────

export type JoinRefusal =
  | 'malformed' | 'unknown-code' | 'revoked' | 'expired' | 'exhausted'
  | 'circle-archived' | 'already-member' | 'too-many-circles' | 'circle-full';

export const JOIN_REFUSAL_AR: Record<JoinRefusal, string> = {
  'malformed': 'الرمز غير مكتمل؛ تأكد من الأحرف الاثني عشر.',
  'unknown-code': 'الرمز غير صحيح.',
  'revoked': 'أُلغي هذا الرمز. اطلب رمزًا جديدًا من المعلم.',
  'expired': 'انتهت صلاحية الرمز. اطلب رمزًا جديدًا من المعلم.',
  'exhausted': 'استُخدم الرمز بالعدد الأقصى.',
  'circle-archived': 'هذه الحلقة مؤرشفة.',
  'already-member': 'أنت عضو في هذه الحلقة بالفعل.',
  'too-many-circles': 'وصلت إلى الحد الأقصى من الحلقات (٥).',
  'circle-full': 'الحلقة مكتملة العدد.',
};

export interface JoinContext {
  code: string;                         // normalized
  codeDoc: JoinCodeDoc | null;
  circle: CircleDoc | null;
  existingMember: MemberDoc | null;     // circles/{c}/members/{self}
  activeMembershipCount: number;        // from users/{self}/memberships
  activeMemberCountInCircle: number;
  today: string;
}

export function joinRefusal(x: JoinContext): JoinRefusal | null {
  if (!isWellFormedJoinCode(x.code)) return 'malformed';
  if (!x.codeDoc || !x.circle) return 'unknown-code';
  if (x.codeDoc.revoked) return 'revoked';
  if (x.today > x.codeDoc.expiresOn) return 'expired';
  if (x.codeDoc.uses >= x.codeDoc.maxUses) return 'exhausted';
  if (x.circle.status !== 'active') return 'circle-archived';
  if (x.existingMember && (x.existingMember.status === 'active' || x.existingMember.status === 'pending')) return 'already-member';
  if (x.existingMember?.status === 'removed') return 'unknown-code'; // a removed student cannot re-join with an old code; no detail leaked
  if (x.activeMembershipCount >= CIRCLE_LIMITS.maxCirclesPerStudent) return 'too-many-circles';
  if (x.activeMemberCountInCircle >= CIRCLE_LIMITS.maxStudentsPerCircle) return 'circle-full';
  return null;
}

/** Docs a single atomic join batch writes. The rules check each against the others with getAfter(). */
export interface JoinWrites {
  member: { path: string; data: MemberDoc };
  membership: { path: string; data: MembershipDoc };
  codeUses: { path: string; uses: number };
}

export function planJoinWrites(studentUid: string, displayName: string, circleId: string, x: JoinContext): JoinWrites {
  const r = joinRefusal(x);
  if (r) throw new Error(r);
  const status: MemberStatus = x.circle!.settings.enrollment === 'code-with-approval' ? 'pending' : 'active';
  const name = displayName.trim().slice(0, CIRCLE_LIMITS.nameMax) || 'طالب';
  return {
    member: { path: `circles/${circleId}/members/${studentUid}`, data: { status, displayName: name, joinedVia: x.code, joinedOn: x.today } },
    membership: { path: `users/${studentUid}/memberships/${circleId}`, data: { circleName: x.circle!.name, status, joinedOn: x.today } },
    codeUses: { path: `joinCodes/${x.code}`, uses: x.codeDoc!.uses + 1 },
  };
}

/**
 * Viewer pointers are written by the TEACHER (after verifying membership) or by the student at join time.
 * Merging keeps at most maxCirclesPerViewerGrant circles; the caller must prune dead circles first.
 */
export function mergeViewerGrant(prev: ViewerGrantDoc | null, circleId: string, today: string): ViewerGrantDoc {
  const set = [...new Set([...(prev?.circles ?? []), circleId])];
  if (set.length > CIRCLE_LIMITS.maxCirclesPerViewerGrant) throw new Error('viewer-grant-full');
  return { circles: set, updatedOn: today };
}

/** Removing a circle from a pointer; returns null when the pointer should be deleted. */
export function pruneViewerGrant(prev: ViewerGrantDoc, circleId: string, today: string): ViewerGrantDoc | null {
  const circles = prev.circles.filter(c => c !== circleId);
  return circles.length ? { circles, updatedOn: today } : null;
}

export function planLeave(member: MemberDoc, actor: { uid: string; isSelf: boolean }, today: string): MemberDoc {
  if (member.status === 'left' || member.status === 'removed') throw new Error('not-a-member');
  return { ...member, status: actor.isSelf ? 'left' : 'removed', endedOn: today, endedBy: actor.uid };
}

// ───────────────────────── reference authorization model ─────────────────────────
//
// The future rules MUST agree with this function on every row of the matrix generated by
// `authorizationMatrix()`. It is deliberately written in the same shape the rules will take
// (a bounded number of document reads, no queries) so the two can be compared case by case.

export interface AuthWorld {
  claims: Record<string, { teacher?: boolean; admin?: boolean }>;
  circles: Record<string, Pick<CircleDoc, 'status' | 'teacherIds' | 'ownerId'>>;
  /** members[circleId][studentUid] */
  members: Record<string, Record<string, Pick<MemberDoc, 'status'>>>;
  /** viewers[studentUid][teacherUid] */
  viewers: Record<string, Record<string, ViewerGrantDoc>>;
}

export type StudentDataArea = 'profile' | 'plan' | 'pages' | 'days' | 'sessions' | 'memberships';
export const TEACHER_READABLE_AREAS: readonly StudentDataArea[] = ['plan', 'pages', 'days', 'sessions'];
export type Action =
  | { kind: 'read-student'; student: string; area: StudentDataArea }
  | { kind: 'write-student'; student: string; area: StudentDataArea }
  | { kind: 'read-circle'; circle: string }
  | { kind: 'list-members'; circle: string }
  | { kind: 'create-assignment'; circle: string }
  | { kind: 'create-assessment'; circle: string; student: string }
  | { kind: 'read-assessment'; circle: string; student: string }
  | { kind: 'remove-member'; circle: string; student: string }
  | { kind: 'edit-teachers'; circle: string };

const isTeacherOf = (w: AuthWorld, uid: string, c: string) =>
  !!w.claims[uid]?.teacher && w.circles[c]?.status === 'active' && w.circles[c].teacherIds.includes(uid);
const isActiveMember = (w: AuthWorld, s: string, c: string) => w.members[c]?.[s]?.status === 'active';
const isAdmin = (w: AuthWorld, uid: string) => !!w.claims[uid]?.admin;

/** Teacher → student read: the pointer names candidate circles; each is re-verified. */
export function teacherMayReadStudent(w: AuthWorld, teacher: string, student: string): boolean {
  const v = w.viewers[student]?.[teacher];
  if (!v || v.circles.length < 1 || v.circles.length > CIRCLE_LIMITS.maxCirclesPerViewerGrant) return false;
  return v.circles.some(c => isTeacherOf(w, teacher, c) && isActiveMember(w, student, c));
}

/**
 * Decision for `who` doing `a` in world `w`, assuming the feature is enabled.
 * (While TEACHER_ACCESS_ENABLED is false, the deployed rules deny every teacher/circle action.)
 */
export function decide(w: AuthWorld, who: string | null, a: Action): boolean {
  if (!who) return false;
  switch (a.kind) {
    case 'read-student':
      if (who === a.student) return true;
      if (isAdmin(w, who)) return true;                       // admin: read-only
      // Data minimisation: teachers see progress only — never the profile (e-mail etc.) or the student's other circles.
      return TEACHER_READABLE_AREAS.includes(a.area) && teacherMayReadStudent(w, who, a.student);
    case 'write-student':
      return who === a.student;                               // nobody else ever writes a student's data
    case 'read-circle':
      return isAdmin(w, who) || isTeacherOf(w, who, a.circle) || ['active', 'pending'].includes(w.members[a.circle]?.[who]?.status ?? '');
    case 'list-members':
      return isAdmin(w, who) || isTeacherOf(w, who, a.circle);
    case 'create-assignment':
      return isTeacherOf(w, who, a.circle);
    case 'create-assessment':
      return isTeacherOf(w, who, a.circle) && isActiveMember(w, a.student, a.circle) && who !== a.student;
    case 'read-assessment':
      return who === a.student || isAdmin(w, who) || isTeacherOf(w, who, a.circle);
    case 'remove-member':
      return (isTeacherOf(w, who, a.circle) || isAdmin(w, who)) && !!w.members[a.circle]?.[a.student];
    case 'edit-teachers':
      // Admin, or the teacher who created the circle (and still teaches it).
      return isAdmin(w, who) || (isTeacherOf(w, who, a.circle) && w.circles[a.circle].ownerId === who);
  }
}

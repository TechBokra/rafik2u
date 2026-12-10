import { describe, expect, it } from 'vitest';
import quranData from '../../quran-text/data/quran-hafs.json';
import matrixJson from './fixtures/authz-matrix.json';
import {
  CIRCLE_LIMITS, DEFAULT_CIRCLE_SETTINGS, JOIN_CODE_ALPHABET, SURAH_AYAH_COUNTS, TEACHER_ACCESS_ENABLED,
  decide, formatJoinCode, generateJoinCode, isWellFormedJoinCode, joinRefusal, mergeViewerGrant, newJoinCodeDoc,
  normalizeJoinCode, planJoinWrites, planLeave, pruneViewerGrant, validateAssignment, validateCircle,
  validateCircleSettings, validateScope, validateTeacherAssessment,
  type Action, type AuthWorld, type CircleDoc, type JoinContext,
} from '../src/circles';

const matrix = matrixJson as unknown as {
  world: AuthWorld; cases: { id: string; who: string | null; action: Action; expect: boolean; why: string }[];
};

describe('RAFIQ-06 gate', () => {
  it('teacher access stays disabled at the design stage', () => expect(TEACHER_ACCESS_ENABLED).toBe(false));
});

describe('Quran bounds', () => {
  it('114 surahs, 6236 ayahs; agrees with the verified text package', () => {
    expect(SURAH_AYAH_COUNTS).toHaveLength(114);
    expect(SURAH_AYAH_COUNTS.reduce((a, b) => a + b, 0)).toBe(6236);
    const counts = (quranData as unknown as { surahs: { ayahs: number }[] }).surahs.map(s => s.ayahs);
    expect(counts).toEqual(SURAH_AYAH_COUNTS);
  });
  it('scope validation', () => {
    expect(validateScope({ type: 'pages', fromPage: 582, toPage: 604 })).toEqual([]);
    expect(validateScope({ type: 'pages', fromPage: 0, toPage: 3 })).not.toEqual([]);
    expect(validateScope({ type: 'pages', fromPage: 10, toPage: 9 })).not.toEqual([]);
    expect(validateScope({ type: 'ayahs', surah: 2, fromAyah: 255, toAyah: 286 })).toEqual([]);
    expect(validateScope({ type: 'ayahs', surah: 2, fromAyah: 1, toAyah: 287 })).not.toEqual([]);
    expect(validateScope({ type: 'ayahs', surah: 115, fromAyah: 1, toAyah: 1 })).not.toEqual([]);
    expect(validateScope({ type: 'ayahs', surah: 108, fromAyah: 1, toAyah: 3 })).toEqual([]);
  });
});

const circle = (o: Partial<CircleDoc> = {}): CircleDoc => ({
  name: 'حلقة تجريبية', status: 'active', ownerId: 'adminUid01', ownerRole: 'admin', teacherIds: ['teacherA01'],
  settings: { ...DEFAULT_CIRCLE_SETTINGS }, createdAt: null, updatedAt: null, ...o,
});

describe('circle and settings validation', () => {
  it('accepts a sensible circle; configurable units and review methods', () => {
    expect(validateCircle(circle())).toEqual([]);
    for (const unit of ['page', 'half-page', 'ayah-range'] as const) expect(validateCircleSettings({ ...DEFAULT_CIRCLE_SETTINGS, unit })).toEqual([]);
    expect(validateCircleSettings({ ...DEFAULT_CIRCLE_SETTINGS, unit: 'lines', linesPerUnit: 5 })).toEqual([]);
    for (const reviewMethod of ['spaced', 'cycle', 'teacher-defined'] as const) expect(validateCircleSettings({ ...DEFAULT_CIRCLE_SETTINGS, reviewMethod })).toEqual([]);
  });
  it('rejects bad teacher lists, a teacher-owner not teaching, minors, and stray line counts', () => {
    expect(validateCircle(circle({ teacherIds: [] }))).not.toEqual([]);
    expect(validateCircle(circle({ teacherIds: ['teacherA01', 'teacherA01'] }))).not.toEqual([]);
    expect(validateCircle(circle({ teacherIds: ['t000001', 't000002', 't000003', 't000004'] }))).not.toEqual([]);
    expect(validateCircle(circle({ ownerRole: 'teacher', ownerId: 'teacherZ99' }))).not.toEqual([]);
    expect(validateCircle(circle({ ownerRole: 'teacher', ownerId: 'teacherA01' }))).toEqual([]);
    expect(validateCircleSettings({ ...DEFAULT_CIRCLE_SETTINGS, allowsMinors: true as unknown as false })).not.toEqual([]);
    expect(validateCircleSettings({ ...DEFAULT_CIRCLE_SETTINGS, unit: 'page', linesPerUnit: 5 })).not.toEqual([]);
    expect(validateCircleSettings({ ...DEFAULT_CIRCLE_SETTINGS, unit: 'lines', linesPerUnit: 16 })).not.toEqual([]);
    expect(validateCircle(circle({ name: ' ' }))).not.toEqual([]);
  });
});

describe('assignments and teacher assessments', () => {
  const active = ['stud0001', 'stud0002'];
  it('assignments target active members only', () => {
    const base = { kind: 'hifz' as const, scope: { type: 'pages' as const, fromPage: 600, toPage: 604 }, dueOn: '2026-12-20' };
    expect(validateAssignment({ ...base, audience: { type: 'all' } }, active)).toEqual([]);
    expect(validateAssignment({ ...base, audience: { type: 'students', ids: ['stud0001'] } }, active)).toEqual([]);
    expect(validateAssignment({ ...base, audience: { type: 'students', ids: ['stud9999'] } }, active)).not.toEqual([]);
    expect(validateAssignment({ ...base, audience: { type: 'students', ids: [] } }, active)).not.toEqual([]);
    expect(validateAssignment({ ...base, notes: 'x'.repeat(1001), audience: { type: 'all' } }, active)).not.toEqual([]);
  });
  it('teacher assessments are human, bounded, and only for active members', () => {
    const a = { assessment: 'teacher' as const, studentId: 'stud0001', heardOn: '2026-12-10', method: 'in-person' as const,
      scope: { type: 'ayahs' as const, surah: 78, fromAyah: 1, toAyah: 40 }, rubric: { hifzErrors: 1, tajweedErrors: 2, hesitations: 0, grade: 'good' as const } };
    expect(validateTeacherAssessment(a, active)).toEqual([]);
    expect(validateTeacherAssessment({ ...a, assessment: 'self' as unknown as 'teacher' }, active)).not.toEqual([]);
    expect(validateTeacherAssessment({ ...a, studentId: 'stud9999' }, active)).not.toEqual([]);
    expect(validateTeacherAssessment({ ...a, rubric: { ...a.rubric, hifzErrors: -1 } }, active)).not.toEqual([]);
    expect(validateTeacherAssessment({ ...a, method: 'ai' as unknown as 'call' }, active)).not.toEqual([]);
  });
});

describe('join codes', () => {
  const bytes = (seed: number) => { let x = seed; return (n: number) => Uint8Array.from({ length: n }, () => (x = (x * 1103515245 + 12345) & 0xff)); };
  it('12 chars from the unambiguous alphabet; formatted and normalised round-trip', () => {
    const code = generateJoinCode(bytes(7));
    expect(code).toHaveLength(CIRCLE_LIMITS.joinCodeLength);
    expect([...code].every(c => JOIN_CODE_ALPHABET.includes(c))).toBe(true);
    expect(isWellFormedJoinCode(code)).toBe(true);
    expect(normalizeJoinCode(formatJoinCode(code).toLowerCase())).toBe(code);
    expect(normalizeJoinCode('ab\u0663\u0664 cdef-gh\u0662\u0665k')).toBe('AB34CDEFGH25K');
  });
  it('rejection sampling never emits bytes above the unbiased limit', () => {
    const allHigh = () => (n: number) => Uint8Array.from({ length: n }, (_, i) => (i % 2 ? 255 : 3)); // 255 must be skipped
    expect(generateJoinCode(allHigh())).toBe('5'.repeat(12));
  });
  it('expiry and uses are clamped', () => {
    const d = newJoinCodeDoc('c1', 't1', '2026-12-10', 999, 9999);
    expect(d.expiresOn).toBe('2026-12-24');
    expect(d.maxUses).toBe(CIRCLE_LIMITS.joinCodeMaxUses);
  });
});

describe('join / leave planners', () => {
  const code = 'ABCD2345EFGH';
  const ctx = (o: Partial<JoinContext> = {}): JoinContext => ({
    code, codeDoc: { circleId: 'c1', createdBy: 't', createdAt: null, expiresOn: '2026-12-15', maxUses: 10, uses: 3, revoked: false },
    circle: circle(), existingMember: null, activeMembershipCount: 0, activeMemberCountInCircle: 5, today: '2026-12-10', ...o,
  });
  it('refusal reasons', () => {
    expect(joinRefusal(ctx())).toBeNull();
    expect(joinRefusal(ctx({ code: 'ABC' }))).toBe('malformed');
    expect(joinRefusal(ctx({ codeDoc: null }))).toBe('unknown-code');
    expect(joinRefusal(ctx({ today: '2026-12-16' }))).toBe('expired');
    expect(joinRefusal(ctx({ codeDoc: { ...ctx().codeDoc!, revoked: true } }))).toBe('revoked');
    expect(joinRefusal(ctx({ codeDoc: { ...ctx().codeDoc!, uses: 10 } }))).toBe('exhausted');
    expect(joinRefusal(ctx({ circle: circle({ status: 'archived' }) }))).toBe('circle-archived');
    expect(joinRefusal(ctx({ existingMember: { status: 'active', displayName: 'x', joinedVia: code, joinedOn: '2026-12-01' } }))).toBe('already-member');
    expect(joinRefusal(ctx({ existingMember: { status: 'removed', displayName: 'x', joinedVia: code, joinedOn: '2026-12-01' } }))).toBe('unknown-code');
    expect(joinRefusal(ctx({ existingMember: { status: 'left', displayName: 'x', joinedVia: code, joinedOn: '2026-12-01' } }))).toBeNull(); // may re-join
    expect(joinRefusal(ctx({ activeMembershipCount: 5 }))).toBe('too-many-circles');
    expect(joinRefusal(ctx({ activeMemberCountInCircle: 60 }))).toBe('circle-full');
  });
  it('join batch: member + mirror + code use; approval mode makes it pending', () => {
    const w = planJoinWrites('stud0001', '  طالب تجريبي ', 'c1', ctx());
    expect(w.member.path).toBe('circles/c1/members/stud0001');
    expect(w.member.data.status).toBe('active');
    expect(w.member.data.displayName).toBe('طالب تجريبي');
    expect(w.membership.path).toBe('users/stud0001/memberships/c1');
    expect(w.codeUses).toEqual({ path: `joinCodes/${code}`, uses: 4 });
    const p = planJoinWrites('stud0001', 'x', 'c1', ctx({ circle: circle({ settings: { ...DEFAULT_CIRCLE_SETTINGS, enrollment: 'code-with-approval' } }) }));
    expect(p.member.data.status).toBe('pending');
    expect(() => planJoinWrites('s', 'x', 'c1', ctx({ today: '2027-01-01' }))).toThrow('expired');
  });
  it('viewer pointer merge/prune is bounded', () => {
    let v = mergeViewerGrant(null, 'cA', '2026-12-10');
    v = mergeViewerGrant(v, 'cA', '2026-12-10');
    expect(v.circles).toEqual(['cA']);
    v = mergeViewerGrant(mergeViewerGrant(v, 'cB', 'd'), 'cC', 'd');
    expect(() => mergeViewerGrant(v, 'cD', 'd')).toThrow('viewer-grant-full');
    expect(pruneViewerGrant({ circles: ['cA'], updatedOn: 'd' }, 'cA', 'd')).toBeNull();
    expect(pruneViewerGrant(v, 'cB', 'd')!.circles).toEqual(['cA', 'cC']);
  });
  it('leave vs remove', () => {
    const m = { status: 'active' as const, displayName: 'x', joinedVia: code, joinedOn: '2026-12-01' };
    expect(planLeave(m, { uid: 'stud0001', isSelf: true }, '2026-12-10').status).toBe('left');
    expect(planLeave(m, { uid: 'teacherA01', isSelf: false }, '2026-12-10')).toMatchObject({ status: 'removed', endedBy: 'teacherA01' });
    expect(() => planLeave({ ...m, status: 'left' }, { uid: 'x', isSelf: true }, 'd')).toThrow();
  });
});

describe('isolation matrix (reference model; the rules tests replay the same fixture)', () => {
  it('has ≥ 40 cases with unique ids', () => {
    expect(matrix.cases.length).toBeGreaterThanOrEqual(40);
    expect(new Set(matrix.cases.map(c => c.id)).size).toBe(matrix.cases.length);
  });
  for (const c of matrix.cases) {
    it(`${c.id} ${c.expect ? 'ALLOW' : 'DENY '} — ${c.why}`, () => {
      expect(decide(matrix.world, c.who, c.action)).toBe(c.expect);
    });
  }
});

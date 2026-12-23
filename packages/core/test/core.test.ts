import { describe, expect, it } from 'vitest';
import {
  rolesFromClaims, canUseAdminPortal, canUseTeacherPortal,
  resolveFirebaseEnv, isAllowedDevProjectId,
  nextReviewDate, resetReview, addDaysToIsoDate, isDue,
  getJuzNumberForSurahAyah, compareAyahWithCharacterDiff,
  DEMO_CIRCLES, DEMO_ASSIGNMENTS, DEMO_STUDENTS,
} from '../src';

describe('roles come only from verified claims', () => {
  it('defaults to student', () => {
    expect(rolesFromClaims(undefined)).toEqual(['student']);
    expect(rolesFromClaims({})).toEqual(['student']);
  });
  it('ignores truthy non-boolean claims (no string "true" escalation)', () => {
    expect(rolesFromClaims({ admin: 'true', teacher: 1, role: 'admin' })).toEqual(['student']);
  });
  it('grants teacher/admin only for boolean true claims', () => {
    const r = rolesFromClaims({ teacher: true, admin: true });
    expect(canUseTeacherPortal(r)).toBe(true);
    expect(canUseAdminPortal(r)).toBe(true);
    expect(canUseAdminPortal(rolesFromClaims({ teacher: true }))).toBe(false);
  });
});

describe('firebase environment resolution fails closed', () => {
  it('defaults to demo', () => expect(resolveFirebaseEnv({}).mode).toBe('demo'));
  it('rejects non-local emulator hosts', () => {
    expect(resolveFirebaseEnv({ RAFIQ_FIREBASE_MODE: 'emulator', RAFIQ_EMULATOR_HOST: 'evil.example.com' }).mode).toBe('demo');
    expect(resolveFirebaseEnv({ RAFIQ_FIREBASE_MODE: 'emulator' }).config?.projectId).toBe('demo-rafiq');
  });
  it('accepts only rafiq-dev* projects and never prod', () => {
    expect(isAllowedDevProjectId('rafiq-dev-techbokra')).toBe(true);
    expect(isAllowedDevProjectId('rafiq-prod')).toBe(false);
    expect(isAllowedDevProjectId('rafiq-dev-prod')).toBe(false);
    expect(isAllowedDevProjectId('other-project')).toBe(false);
    const base = { RAFIQ_FIREBASE_MODE: 'dev', RAFIQ_FIREBASE_API_KEY: 'k', RAFIQ_FIREBASE_AUTH_DOMAIN: 'd', RAFIQ_FIREBASE_APP_ID: 'a' };
    expect(resolveFirebaseEnv({ ...base, RAFIQ_FIREBASE_PROJECT_ID: 'rafiq-prod' }).mode).toBe('demo');
    expect(resolveFirebaseEnv({ ...base, RAFIQ_FIREBASE_PROJECT_ID: 'rafiq-dev-techbokra' }).mode).toBe('dev');
    expect(resolveFirebaseEnv({ RAFIQ_FIREBASE_MODE: 'dev', RAFIQ_FIREBASE_PROJECT_ID: 'rafiq-dev-x' }).mode).toBe('demo');
  });
});

describe('review schedule', () => {
  it('adds days across month and year boundaries in UTC', () => {
    expect(addDaysToIsoDate('2026-12-30', 3)).toBe('2027-01-02');
    expect(addDaysToIsoDate('2028-02-28', 1)).toBe('2028-02-29');
  });
  it('walks the 1/3/7/14/30 ladder and caps', () => {
    expect(nextReviewDate('2026-12-01', 0)).toEqual({ date: '2026-12-02', nextStage: 1 });
    expect(nextReviewDate('2026-12-01', 2)).toEqual({ date: '2026-12-08', nextStage: 3 });
    expect(nextReviewDate('2026-12-01', 99)).toEqual({ date: '2026-12-31', nextStage: 4 });
    expect(resetReview('2026-12-01')).toEqual({ date: '2026-12-02', nextStage: 0 });
  });
  it('isDue compares ISO dates', () => {
    expect(isDue('2026-12-09', '2026-12-09')).toBe(true);
    expect(isDue('2026-12-10', '2026-12-09')).toBe(false);
  });
});

describe('quran metadata and text comparison (copied from legacy)', () => {
  it('maps surah/ayah to juz', () => {
    expect(getJuzNumberForSurahAyah(1, 1)).toBe(1);
    expect(getJuzNumberForSurahAyah(2, 142)).toBe(2);
    expect(getJuzNumberForSurahAyah(114, 6)).toBe(30);
  });
  it('treats an exact typed ayah as matching and flags a missing word', () => {
    const ayah = 'قُلْ هُوَ ٱللَّهُ أَحَدٌ';
    const exact = compareAyahWithCharacterDiff('قل هو الله أحد', ayah);
    const missing = compareAyahWithCharacterDiff('قل هو أحد', ayah);
    expect(exact.isMemorizationCorrect).toBe(true);
    expect(exact.errorWordCount).toBe(0);
    expect(missing.isMemorizationCorrect).toBe(false);
    expect(missing.alignedWords.some(w => w.status === 'missing_word')).toBe(true);
  });
});

describe('demo fixtures are always flagged', () => {
  it('every record has isDemo', () => {
    for (const r of [...DEMO_CIRCLES, ...DEMO_ASSIGNMENTS, ...DEMO_STUDENTS]) expect(r.isDemo).toBe(true);
  });
});

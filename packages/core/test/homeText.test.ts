import { describe, expect, it } from 'vitest';
import { HOME_TEXTS, homeTextFor, hijriLabel, shiftIsoDay, weekdayLabel, gregorianLabel } from '../src';

describe('home text and date (owner, 2 Jan 2027)', () => {
  it('rotates one text per day, same all day', () => {
    const a = homeTextFor('2027-01-02'), b = homeTextFor('2027-01-03'), c = homeTextFor('2027-01-04'), d = homeTextFor('2027-01-05');
    expect(new Set([a, b, c]).size).toBe(3); expect(d).toBe(a);
    expect(HOME_TEXTS.some(t => t.kind === 'ayah' && t.surah === 54 && t.ayah === 17)).toBe(true);
    expect(HOME_TEXTS.filter(t => t.kind === 'hadith').every(t => t.kind === 'hadith' && t.source.length > 5)).toBe(true);
  });
  it('shifts the Hijri date by the chosen offset only', () => {
    expect(shiftIsoDay('2027-01-01', -1)).toBe('2026-12-31');
    expect(hijriLabel('2027-01-02', 1)).toBe(hijriLabel('2027-01-03'));
    expect(hijriLabel('2027-01-02', -1)).toBe(hijriLabel('2027-01-01'));
    expect(hijriLabel('2027-01-02', 5)).toBe(hijriLabel('2027-01-03'));
    expect(weekdayLabel('2027-01-02')).toBe('السبت');
    expect(gregorianLabel('2027-01-02')).toBe('٢ يناير ٢٠٢٧');
  });
});

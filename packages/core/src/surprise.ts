/** Surprise quiz (owner, 2 Jan 2027): once a day, at a random time, three quick questions from what the learner memorized. */
import { exactCoverage, type ExactCoverageInput } from './exactWard';
import { ledgerEvidence } from './exactWardLedger';
import { rangesToSurahSegments, unionAyahRanges, type SurahAyahRange } from './ayahRanges';
import { DEFAULT_SURPRISE, surpriseTimeFor, type SurprisePrefs } from './reminders';

export const SURPRISE_COUNT = 3;
export const SURPRISE_TITLE_AR = 'السؤال المفاجئ';
/** Everything memorized: declared coverage plus ayahs learned in the exact ward. */
export function memorizedSegments(snap: (ExactCoverageInput & { exactLedger?: unknown }) | null | undefined, today: string): SurahAyahRange[] {
  if (!snap) return [];
  try { return rangesToSurahSegments(unionAyahRanges(exactCoverage(snap).all, snap.exactLedger ? ledgerEvidence(snap.exactLedger, today).learned : [])); }
  catch { return []; }
}
/** The home card shows the surprise quiz once its time has come today, until the learner takes it. */
export function surpriseDue(today: string, nowMinutes: number, doneOn: string | null | undefined, prefs: SurprisePrefs = DEFAULT_SURPRISE): boolean {
  if (!prefs.enabled || doneOn === today) return false;
  const t = surpriseTimeFor(today, prefs);
  return nowMinutes >= t.hour * 60 + t.minute;
}

/** Versioned, strictly bounded wire format for explicit memorized coverage.
 * A fixed ASCII bitmap is compact (~6.2 KB), round-trips every gap, and can
 * be fully shape-validated by Firestore rules (unlike an arbitrary range list).
 * It never encodes mastery, review history or daily completion.
 */
import { TOTAL_AYAH_IDS } from './quranIndex';
import { ayahRangeFromSurah, countAyahRanges, normalizeAyahRanges, unionAyahRanges, type AyahIdRange } from './ayahRanges';

export interface MemorizedInventory { version: 1; bits: string }
export function parseMemorizedInventory(raw: unknown): MemorizedInventory {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new Error('Invalid memorized inventory');
  const x = raw as Record<string, unknown>;
  if (Object.keys(x).length !== 2 || x.version !== 1 || typeof x.bits !== 'string'
    || x.bits.length !== TOTAL_AYAH_IDS || /[^01]/.test(x.bits)) throw new Error('Invalid memorized inventory');
  return { version: 1, bits: x.bits };
}

export function encodeMemorizedInventory(ranges: readonly AyahIdRange[]): MemorizedInventory {
  const bits = Array<string>(TOTAL_AYAH_IDS).fill('0');
  for (const r of normalizeAyahRanges(ranges)) bits.fill('1', r.fromId - 1, r.toId);
  return { version: 1, bits: bits.join('') };
}

export function decodeMemorizedInventory(raw: unknown): AyahIdRange[] {
  const { bits } = parseMemorizedInventory(raw);
  const out: AyahIdRange[] = [];
  let start = -1;
  for (let i = 0; i <= bits.length; i++) {
    if (bits[i] === '1') { if (start === -1) start = i; }
    else if (start !== -1) { out.push({ fromId: start + 1, toId: i }); start = -1; }
  }
  return out;
}

/** Read fresh state, union, return count of newly declared unique ayahs.
 * Caller must persist the result atomically (queued local RMW or cloud transaction).
 */
export function mergeMemorizedInventory(previous: MemorizedInventory | undefined, ranges: readonly AyahIdRange[]) {
  const before = previous === undefined ? [] : decodeMemorizedInventory(previous);
  const after = unionAyahRanges(before, ranges);
  return { inventory: encodeMemorizedInventory(after), added: countAyahRanges(after) - countAyahRanges(before) };
}

/** Shared strict Arabic/Persian/ASCII digit parsing for inventory range form. */
export function inventoryRangeFromInput(surah: number, fromText: string, toText: string): AyahIdRange | null {
  const parse = (raw: string) => {
    const t = raw.trim().replace(/[٠-٩]/g, d => String(d.charCodeAt(0) - 0x660)).replace(/[۰-۹]/g, d => String(d.charCodeAt(0) - 0x6f0));
    return /^[0-9]{1,3}$/.test(t) ? Number(t) : NaN;
  };
  try { return ayahRangeFromSurah({ surah, from: parse(fromText), to: parse(toText) }); }
  catch { return null; }
}

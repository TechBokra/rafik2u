/**
 * Quran listening: verified reciter catalogue, ayah URLs and a pure playlist/queue model shared by
 * Android (expo-audio) and web (HTMLAudioElement).
 *
 * Sources are ayah-by-ayah MP3 files (one file = one ayah), so audio-to-ayah alignment holds by
 * construction. Every base below is verified in CI by .github/workflows/audio-verify.yml:
 * for each of the 114 surahs the last ayah exists and ayah count + 1 does not, MIME types are audio,
 * and durations are sane (2:282 ≫ 108:1). Audio is streamed, never re-hosted or uploaded.
 * Rights: see docs/AUDIO-SOURCES.md (attribution required; personal, non-commercial educational use).
 */
import { SURAH_AYAH_COUNTS } from './quranIndex';

export type AudioHost = 'quran-foundation' | 'everyayah';
export interface Reciter {
  id: string;
  nameAr: string;
  styleAr: string;
  country: 'EG' | 'KW';
  /** Folder URL ending with '/'; files are SSSAAA.mp3 */
  base: string;
  host: AudioHost;
  /** Recommended for memorization (slow, clear, or teaching edition). */
  forMemorization: boolean;
  /** Teaching editions repeat or pause for the learner; shown with a short note. */
  noteAr?: string;
}

export const AUDIO_HOST_CREDIT: Record<AudioHost, string> = {
  'quran-foundation': 'Quran.Foundation (Quran.com)',
  everyayah: 'EveryAyah.com',
};

/** Egyptian reciters first. Order = display order. */
export const RECITERS: readonly Reciter[] = [
  { id: 'husary-muallim', nameAr: 'محمود خليل الحصري', styleAr: 'المصحف المعلّم', country: 'EG', base: 'https://everyayah.com/data/Husary_Muallim_128kbps/', host: 'everyayah', forMemorization: true, noteAr: 'تلاوة تعليمية بطيئة مع فواصل للترديد.' },
  { id: 'husary', nameAr: 'محمود خليل الحصري', styleAr: 'مرتّل', country: 'EG', base: 'https://everyayah.com/data/Husary_128kbps/', host: 'everyayah', forMemorization: true },
  { id: 'minshawi-murattal', nameAr: 'محمد صدّيق المنشاوي', styleAr: 'مرتّل', country: 'EG', base: 'https://verses.quran.foundation/Minshawi/Murattal/mp3/', host: 'quran-foundation', forMemorization: true },
  { id: 'minshawi-teacher', nameAr: 'محمد صدّيق المنشاوي', styleAr: 'المصحف المعلّم (مع الأطفال)', country: 'EG', base: 'https://everyayah.com/data/Minshawy_Teacher_128kbps/', host: 'everyayah', forMemorization: true, noteAr: 'يقرأ الشيخ ثم يردد الأطفال.' },
  { id: 'abdulbasit-murattal', nameAr: 'عبد الباسط عبد الصمد', styleAr: 'مرتّل', country: 'EG', base: 'https://verses.quran.foundation/AbdulBaset/Murattal/mp3/', host: 'quran-foundation', forMemorization: true },
  { id: 'abdulbasit-mujawwad', nameAr: 'عبد الباسط عبد الصمد', styleAr: 'مجوّد', country: 'EG', base: 'https://verses.quran.foundation/AbdulBaset/Mujawwad/mp3/', host: 'quran-foundation', forMemorization: false },
  { id: 'minshawi-mujawwad', nameAr: 'محمد صدّيق المنشاوي', styleAr: 'مجوّد', country: 'EG', base: 'https://verses.quran.foundation/Minshawi/Mujawwad/mp3/', host: 'quran-foundation', forMemorization: false },
  { id: 'tablawi', nameAr: 'محمد محمود الطبلاوي', styleAr: 'مرتّل', country: 'EG', base: 'https://everyayah.com/data/Mohammad_al_Tablaway_128kbps/', host: 'everyayah', forMemorization: true },
  { id: 'alafasy', nameAr: 'مشاري راشد العفاسي', styleAr: 'مرتّل', country: 'KW', base: 'https://verses.quran.foundation/Alafasy/mp3/', host: 'quran-foundation', forMemorization: true },
];
export const DEFAULT_RECITER_ID = 'husary-muallim';
export const reciterById = (id: string | null | undefined): Reciter => RECITERS.find(r => r.id === id) ?? RECITERS[0];

const pad3 = (n: number) => String(n).padStart(3, '0');
export function ayahUrl(r: Reciter, surah: number, ayah: number): string {
  if (!Number.isInteger(surah) || surah < 1 || surah > 114) throw new Error('surah out of range');
  if (!Number.isInteger(ayah) || ayah < 1 || ayah > SURAH_AYAH_COUNTS[surah - 1]) throw new Error('ayah out of range');
  return `${r.base}${pad3(surah)}${pad3(ayah)}.mp3`;
}

export const attributionAr = (r: Reciter) => `التلاوة: الشيخ ${r.nameAr} (${r.styleAr}) — المصدر: ${AUDIO_HOST_CREDIT[r.host]}`;

// ───────────────────────── playlist ─────────────────────────

export interface PlayItem { surah: number; ayah: number; url: string; kind: 'basmala' | 'ayah'; /** 1-based repetition of this ayah */ rep: number; /** 1-based repetition of the whole range */ round: number }

export interface PlaylistOptions {
  surah: number;
  from: number;
  to: number;
  /** Times each ayah is played before moving on (1–20). */
  repeatEach?: number;
  /** Times the whole range is played (1–20). */
  repeatRange?: number;
  /** Play the basmala before ayah 1 (not for Al-Fatiha, where it is ayah 1, nor At-Tawbah). Default true. */
  basmala?: boolean;
}

const clampRep = (n: number | undefined) => Math.min(20, Math.max(1, Math.floor(n ?? 1)));

/**
 * Builds the exact sequence of files to play. The basmala uses the reciter's recording of 1:1, the usual
 * convention for ayah-by-ayah sets, and is played once per round, only when the range starts at ayah 1.
 */
export function buildPlaylist(r: Reciter, o: PlaylistOptions): PlayItem[] {
  const n = SURAH_AYAH_COUNTS[o.surah - 1];
  if (!n) throw new Error('surah out of range');
  const from = Math.max(1, Math.min(n, o.from)), to = Math.max(from, Math.min(n, o.to));
  const each = clampRep(o.repeatEach), rounds = clampRep(o.repeatRange);
  const withBasmala = (o.basmala ?? true) && from === 1 && o.surah !== 1 && o.surah !== 9;
  const out: PlayItem[] = [];
  for (let round = 1; round <= rounds; round++) {
    if (withBasmala) out.push({ surah: 1, ayah: 1, url: ayahUrl(r, 1, 1), kind: 'basmala', rep: 1, round });
    for (let a = from; a <= to; a++) for (let rep = 1; rep <= each; rep++) out.push({ surah: o.surah, ayah: a, url: ayahUrl(r, o.surah, a), kind: 'ayah', rep, round });
  }
  return out;
}

/** Continuous playback of a whole surah, optionally continuing into the next surah. */
export function surahPlaylist(r: Reciter, surah: number, opts: { repeatEach?: number; basmala?: boolean } = {}): PlayItem[] {
  return buildPlaylist(r, { surah, from: 1, to: SURAH_AYAH_COUNTS[surah - 1], repeatEach: opts.repeatEach, basmala: opts.basmala });
}

// ───────────────────────── queue state machine (no I/O) ─────────────────────────

export type QueueStatus = 'idle' | 'loading' | 'playing' | 'paused' | 'error' | 'ended';
export interface QueueState { items: PlayItem[]; index: number; status: QueueStatus; retries: number; error: string | null; continueToNextSurah: boolean }
export type QueueEvent =
  | { type: 'load'; items: PlayItem[]; continueToNextSurah?: boolean }
  | { type: 'play' } | { type: 'pause' } | { type: 'stop' }
  | { type: 'started' }                 // the platform player reports actual playback
  | { type: 'finished' }                // current file ended
  | { type: 'failed'; message: string } // network / decode error on the current file
  | { type: 'retry' }
  | { type: 'jump'; index: number }
  | { type: 'interrupted' };            // app backgrounded, call, audio focus lost

export const MAX_AUTO_RETRIES = 1;
export const initialQueue = (): QueueState => ({ items: [], index: 0, status: 'idle', retries: 0, error: null, continueToNextSurah: false });

export function queueReducer(s: QueueState, e: QueueEvent): QueueState {
  switch (e.type) {
    case 'load': return { ...initialQueue(), items: e.items, status: e.items.length ? 'loading' : 'idle', continueToNextSurah: !!e.continueToNextSurah };
    case 'play': return s.items.length ? { ...s, status: s.status === 'ended' ? 'loading' : 'loading', index: s.status === 'ended' ? 0 : s.index, error: null } : s;
    case 'started': return s.status === 'loading' || s.status === 'paused' ? { ...s, status: 'playing', retries: 0, error: null } : s;
    case 'pause': return s.status === 'playing' || s.status === 'loading' ? { ...s, status: 'paused' } : s;
    case 'interrupted': return s.status === 'playing' || s.status === 'loading' ? { ...s, status: 'paused' } : s;
    case 'stop': return { ...s, status: 'idle', index: 0, retries: 0, error: null };
    case 'finished': {
      if (s.status !== 'playing') return s;
      const next = s.index + 1;
      return next < s.items.length ? { ...s, index: next, status: 'loading', retries: 0 } : { ...s, status: 'ended' };
    }
    case 'failed':
      // One silent retry (brief network blips), then stop and tell the learner — never skip an ayah silently.
      return s.retries < MAX_AUTO_RETRIES ? { ...s, status: 'loading', retries: s.retries + 1 } : { ...s, status: 'error', error: e.message };
    case 'retry': return s.status === 'error' ? { ...s, status: 'loading', retries: 0, error: null } : s;
    case 'jump': return e.index >= 0 && e.index < s.items.length ? { ...s, index: e.index, status: 'loading', retries: 0, error: null } : s;
  }
}

export const currentItem = (s: QueueState): PlayItem | null => s.items[s.index] ?? null;

export const AUDIO_ERROR_AR = {
  offline: 'تعذّر تحميل التلاوة. تأكد من الاتصال بالإنترنت ثم اضغط «إعادة المحاولة».',
  generic: 'حدث خطأ أثناء التشغيل. اضغط «إعادة المحاولة».',
} as const;

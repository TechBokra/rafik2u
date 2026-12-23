/**
 * Quran listening: verified reciter catalogue, ayah URLs and a pure playlist/queue model shared by
 * Android (expo-audio) and web (HTMLAudioElement).
 *
 * Sources are ayah-by-ayah MP3 files (one file = one ayah), so audio-to-ayah alignment holds by
 * construction. Every base below is verified in CI by .github/workflows/audio-verify.yml:
 * for each of the 114 surahs the last ayah exists and ayah count + 1 does not, MIME types are audio,
 * and durations are sane (2:282 ≫ 108:1). Audio is streamed, never re-hosted or uploaded.
 * Content (decode, non-silence, text-length fit, basmala) is verified separately by e2e/scripts/audio-content.mjs.
 *
 * Rights (0.3.1): every source carries its own rights record (docs/AUDIO-SOURCES.md). Attribution or
 * "non-commercial use" alone is NOT treated as permission. A source may be used in a PRODUCTION release
 * only when its rights record is 'approved' with who approved it, when, and the evidence. Until then the
 * catalogue is limited to internal testing: configureAudioRelease('production') makes ayahUrl refuse
 * unapproved sources, and scripts/check-release.mjs fails a production build that would include them.
 */
import { SURAH_AYAH_COUNTS } from './quranIndex';

export type AudioHost = 'quran-foundation' | 'everyayah';

/**
 * unverified          — no licence or permission on record; internal testing only.
 * host-terms-pending  — the host publishes developer terms that could cover use, but Tech Bokra has not
 *                       registered/accepted them yet, and reciter/recording rights are not cleared.
 * approved            — written permission/licence on file for this exact source; production allowed.
 */
export type RightsStatus = 'unverified' | 'host-terms-pending' | 'approved';
export interface AudioRights {
  status: RightsStatus;
  /** Who holds or grants the rights, as far as known. */
  holder: string;
  termsUrl?: string;
  /** Required when approved. */
  approvedBy?: string;
  approvedOn?: string;
  evidence?: string;
}
export type AudioRelease = 'internal' | 'production';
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
  /** The ayah-1 files of surahs 2–114 (except 9) already begin with the basmala, so it is not prepended. Measured by audio-content.mjs. */
  includesBasmala?: boolean;
  rights: AudioRights;
}

const QF_TERMS = 'https://api-docs.quran.foundation/legal/developer-terms/';
const QF: AudioRights = { status: 'host-terms-pending', holder: 'Quran Foundation (host); recitation rights: reciter/estate/original publisher — not cleared by QF', termsUrl: QF_TERMS };
const EA: AudioRights = { status: 'unverified', holder: 'EveryAyah.com (host, no published licence); recitation rights: reciter/estate/original publisher — unknown' };

export const AUDIO_HOST_CREDIT: Record<AudioHost, string> = {
  'quran-foundation': 'Quran.Foundation (Quran.com)',
  everyayah: 'EveryAyah.com',
};

/** Egyptian reciters first. Order = display order. */
export const RECITERS: readonly Reciter[] = [
  { id: 'husary-muallim', nameAr: 'محمود خليل الحصري', styleAr: 'المصحف المعلّم', country: 'EG', base: 'https://everyayah.com/data/Husary_Muallim_128kbps/', host: 'everyayah', forMemorization: true, noteAr: 'تلاوة تعليمية بطيئة مع فواصل للترديد.', rights: EA },
  { id: 'husary', nameAr: 'محمود خليل الحصري', styleAr: 'مرتّل', country: 'EG', base: 'https://everyayah.com/data/Husary_128kbps/', host: 'everyayah', forMemorization: true, rights: EA },
  { id: 'minshawi-murattal', nameAr: 'محمد صدّيق المنشاوي', styleAr: 'مرتّل', country: 'EG', base: 'https://verses.quran.foundation/Minshawi/Murattal/mp3/', host: 'quran-foundation', forMemorization: true, rights: QF },
  { id: 'minshawi-teacher', nameAr: 'محمد صدّيق المنشاوي', styleAr: 'المصحف المعلّم (مع الأطفال)', country: 'EG', base: 'https://everyayah.com/data/Minshawy_Teacher_128kbps/', host: 'everyayah', forMemorization: true, noteAr: 'يقرأ الشيخ ثم يردد الأطفال.', rights: EA },
  { id: 'abdulbasit-murattal', nameAr: 'عبد الباسط عبد الصمد', styleAr: 'مرتّل', country: 'EG', base: 'https://verses.quran.foundation/AbdulBaset/Murattal/mp3/', host: 'quran-foundation', forMemorization: true, rights: QF },
  { id: 'abdulbasit-mujawwad', nameAr: 'عبد الباسط عبد الصمد', styleAr: 'مجوّد', country: 'EG', base: 'https://verses.quran.foundation/AbdulBaset/Mujawwad/mp3/', host: 'quran-foundation', forMemorization: false, rights: QF },
  { id: 'minshawi-mujawwad', nameAr: 'محمد صدّيق المنشاوي', styleAr: 'مجوّد', country: 'EG', base: 'https://verses.quran.foundation/Minshawi/Mujawwad/mp3/', host: 'quran-foundation', forMemorization: false, rights: QF },
  { id: 'tablawi', nameAr: 'محمد محمود الطبلاوي', styleAr: 'مرتّل', country: 'EG', base: 'https://everyayah.com/data/Mohammad_al_Tablaway_128kbps/', host: 'everyayah', forMemorization: true, rights: EA },
  { id: 'alafasy', nameAr: 'مشاري راشد العفاسي', styleAr: 'مرتّل', country: 'KW', base: 'https://verses.quran.foundation/Alafasy/mp3/', host: 'quran-foundation', forMemorization: true, rights: QF },
];
export const DEFAULT_RECITER_ID = 'husary-muallim';

export const isProductionApproved = (r: Reciter) =>
  r.rights.status === 'approved' && !!r.rights.approvedBy && !!r.rights.approvedOn && !!r.rights.evidence;
/** Sources allowed in a release. Internal (dev/testing) builds keep the full verified catalogue. */
export const recitersForRelease = (release: AudioRelease): readonly Reciter[] =>
  release === 'production' ? RECITERS.filter(isProductionApproved) : RECITERS;
/** Problems that must block a production release (used by scripts/check-release.mjs and tests). */
export const audioReleaseProblems = (release: AudioRelease): string[] =>
  release !== 'production' ? [] : RECITERS.filter(r => !isProductionApproved(r)).map(r => `${r.id}: rights ${r.rights.status} (${r.base})`);

let audioRelease: AudioRelease = 'internal';
/** Set once at app start from the build's release channel. Production refuses unapproved sources at URL level. */
export function configureAudioRelease(release: AudioRelease) { audioRelease = release; }
export const currentAudioRelease = () => audioRelease;
export class AudioSourceNotApprovedError extends Error { constructor(id: string) { super(`audio source not approved for production: ${id}`); } }

/**
 * Audio access on a build (0.3.2). 'open': anyone using the build may listen (private internal APKs, or a
 * production build — where only approved sources exist anyway). 'allowlist': only signed-in accounts that
 * carry the server-granted `tester` (or `admin`) claim may listen — used by the publicly reachable dev web
 * portal while audio rights are unapproved. Reading, memorizing and recording stay available to everyone.
 */
export type AudioAccess = 'open' | 'allowlist';
let audioAccess: AudioAccess = 'open';
let listenerAllowed = false;
export function configureAudioAccess(mode: AudioAccess) { audioAccess = mode; }
/** Set from the signed-in account's ID-token claims (tester/admin); false for guests. */
export function setAudioListenerAllowed(allowed: boolean) { listenerAllowed = allowed; }
export const canPlayAudio = () => audioAccess === 'open' || listenerAllowed;
export class AudioAccessRestrictedError extends Error { constructor() { super('audio playback is limited to approved testers on this build'); } }
export const AUDIO_RESTRICTED_AR = 'الاستماع إلى التلاوات متاح في هذه النسخة التجريبية للمختبرين المعتمدين فقط، إلى أن تُعتمد حقوق التلاوات. يمكنك القراءة والحفظ وتسجيل تلاوتك كالمعتاد.';

/** Reciters the learner can pick in this build. */
export const availableReciters = () => recitersForRelease(audioRelease);
export const reciterById = (id: string | null | undefined): Reciter => {
  const list = availableReciters();
  return list.find(r => r.id === id) ?? list[0] ?? RECITERS.find(r => r.id === id) ?? RECITERS[0];
};

const pad3 = (n: number) => String(n).padStart(3, '0');
export function ayahUrl(r: Reciter, surah: number, ayah: number): string {
  if (!Number.isInteger(surah) || surah < 1 || surah > 114) throw new Error('surah out of range');
  if (!Number.isInteger(ayah) || ayah < 1 || ayah > SURAH_AYAH_COUNTS[surah - 1]) throw new Error('ayah out of range');
  if (audioRelease === 'production' && !isProductionApproved(r)) throw new AudioSourceNotApprovedError(r.id);
  if (!canPlayAudio()) throw new AudioAccessRestrictedError();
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
  // Not for Al-Fatiha (the basmala is ayah 1), At-Tawbah (none), or sources whose ayah-1 files already contain it.
  const withBasmala = (o.basmala ?? true) && from === 1 && o.surah !== 1 && o.surah !== 9 && !r.includesBasmala;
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
export interface QueueState { /** Unique playback occurrence; callbacks from a retired occurrence cannot advance the queue. */ generation: number; items: PlayItem[]; index: number; status: QueueStatus; retries: number; error: string | null; continueToNextSurah: boolean }
export type QueueEvent =
  | { type: 'load'; items: PlayItem[]; continueToNextSurah?: boolean }
  | { type: 'play' } | { type: 'pause' } | { type: 'stop' }
  | { type: 'started'; generation?: number }                 // the platform player reports actual playback
  | { type: 'finished'; generation?: number }                // current file ended
  | { type: 'failed'; message: string; generation?: number } // network / decode error on the current file
  | { type: 'retry' }
  | { type: 'jump'; index: number }
  | { type: 'interrupted' };            // app backgrounded, call, audio focus lost

export const MAX_AUTO_RETRIES = 1;
export const initialQueue = (): QueueState => ({ generation: 0, items: [], index: 0, status: 'idle', retries: 0, error: null, continueToNextSurah: false });

export function queueReducer(s: QueueState, e: QueueEvent): QueueState {
  if ('generation' in e && e.generation !== undefined && e.generation !== s.generation) return s;
  switch (e.type) {
    case 'load': return { ...initialQueue(), generation: s.generation + 1, items: e.items, status: e.items.length ? 'loading' : 'idle', continueToNextSurah: !!e.continueToNextSurah };
    case 'play': return s.items.length && ['paused', 'ended', 'idle'].includes(s.status) ? { ...s, status: 'loading', generation: s.status === 'paused' ? s.generation : s.generation + 1, index: s.status === 'ended' ? 0 : s.index, error: null } : s;
    case 'started': return s.status === 'loading' ? { ...s, status: 'playing', error: null } : s;
    case 'pause': return s.status === 'playing' || s.status === 'loading' ? { ...s, status: 'paused' } : s;
    case 'interrupted': return s.status === 'playing' || s.status === 'loading' ? { ...s, status: 'paused' } : s;
    case 'stop': return { ...s, generation: s.generation + 1, status: 'idle', index: 0, retries: 0, error: null };
    case 'finished': {
      if (s.status !== 'playing') return s;
      const next = s.index + 1;
      return next < s.items.length ? { ...s, generation: s.generation + 1, index: next, status: 'loading', retries: 0 } : { ...s, status: 'ended' };
    }
    case 'failed':
      // One silent retry (brief network blips), then stop and tell the learner — never skip an ayah silently.
      if (s.status !== 'loading' && s.status !== 'playing') return s;
      return s.retries < MAX_AUTO_RETRIES ? { ...s, generation: s.generation + 1, status: 'loading', retries: s.retries + 1 } : { ...s, status: 'error', error: e.message };
    case 'retry': return s.status === 'error' ? { ...s, generation: s.generation + 1, status: 'loading', retries: 0, error: null } : s;
    case 'jump': return e.index >= 0 && e.index < s.items.length ? { ...s, generation: s.generation + 1, index: e.index, status: 'loading', retries: 0, error: null } : s;
  }
}

export const currentItem = (s: QueueState): PlayItem | null => s.items[s.index] ?? null;

export const AUDIO_ERROR_AR = {
  offline: 'تعذّر تحميل التلاوة. تأكد من الاتصال بالإنترنت ثم اضغط «إعادة المحاولة».',
  generic: 'حدث خطأ أثناء التشغيل. اضغط «إعادة المحاولة».',
} as const;

/**
 * 0.7 (Omar): a passage chosen by the learner, possibly spanning surahs (e.g. Al-Mulk 25 → Al-Qalam 10).
 * Each ayah repeats `repeatEach` times; the whole passage repeats `repeatRange` times. Basmala as in buildPlaylist.
 */
export function passagePlaylist(r: Reciter, from: { surah: number; ayah: number }, to: { surah: number; ayah: number }, o: { repeatEach?: number; repeatRange?: number } = {}): PlayItem[] {
  const a = from.surah * 1000 + from.ayah, b = to.surah * 1000 + to.ayah;
  const [s, e] = a <= b ? [from, to] : [to, from];
  if (s.surah < 1 || e.surah > 114) throw new Error('surah out of range');
  const once: PlayItem[] = [];
  for (let su = s.surah; su <= e.surah; su++) {
    const n = SURAH_AYAH_COUNTS[su - 1];
    once.push(...buildPlaylist(r, { surah: su, from: su === s.surah ? s.ayah : 1, to: su === e.surah ? e.ayah : n, repeatEach: o.repeatEach, repeatRange: 1 }));
  }
  const rounds = clampRep(o.repeatRange);
  const out: PlayItem[] = [];
  for (let round = 1; round <= rounds; round++) out.push(...once.map(it => ({ ...it, round })));
  return out;
}

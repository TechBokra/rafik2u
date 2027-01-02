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

export type AudioHost = 'quran-foundation' | 'everyayah' | 'mp3quran';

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
  /** MP3Quran (0.7): one file per surah (folder + SSS.mp3) with per-ayah timing from its API; `read` is the timing id. */
  timed?: { read: number };
}

const QF_TERMS = 'https://api-docs.quran.foundation/legal/developer-terms/';
const QF: AudioRights = { status: 'host-terms-pending', holder: 'Quran Foundation (host); recitation rights: reciter/estate/original publisher — not cleared by QF', termsUrl: QF_TERMS };
const EA: AudioRights = { status: 'unverified', holder: 'EveryAyah.com (host, no published licence); recitation rights: reciter/estate/original publisher — unknown' };

export const AUDIO_HOST_CREDIT: Record<AudioHost, string> = {
  'quran-foundation': 'Quran.Foundation (Quran.com)',
  everyayah: 'EveryAyah.com',
  mp3quran: 'MP3Quran.net',
};
/** MP3Quran states on its site: «جميع الحقوق متاحة للجميع و يحق لأي زائر أو مطور استخدام اي مادة أو رابط من الموقع». The original producers' rights in each recording are not covered by that statement. */
/** Owner decision, 2 Jan 2027 («اعتمد MP3Quran»): approved for release on the basis of MP3Quran's published statement. */
const MQ: AudioRights = { status: 'approved', holder: 'MP3Quran.net (host; site states its material is open to any visitor or developer); recitation rights: reciter/estate/original publisher — not separately cleared', termsUrl: 'https://mp3quran.net/ar/privacy',
  approvedBy: 'مالك المشروع — Tech Bokra', approvedOn: '2027-01-02', evidence: 'MP3Quran privacy page statement: «جميع الحقوق متاحة للجميع و يحق لأي زائر أو مطور استخدام اي مادة أو رابط من الموقع»; owner decision recorded in docs/AUDIO-RIGHTS-REGISTER.md' };
const mq = (id: string, nameAr: string, styleAr: string, folder: string, read: number, forMemorization = true): Reciter =>
  ({ id, nameAr, styleAr: styleAr + ' (MP3Quran)', country: 'EG', base: 'https://cdn.mp3quran.net/audio/' + folder + '/', host: 'mp3quran', forMemorization, rights: MQ, timed: { read } });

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
  // MP3Quran (0.7): ids and folders read from its API on 23 Dec 2026 (ayat_timing/reads + reciters).
  mq('mq-minshawi-murattal', 'محمد صدّيق المنشاوي', 'مرتّل', 'muhammad-minshawi/r1', 112),
  mq('mq-minshawi-muallim', 'محمد صدّيق المنشاوي', 'المصحف المعلّم', 'muhammad-minshawi/r3', 114),
  mq('mq-husary-murattal', 'محمود خليل الحصري', 'مرتّل', 'mahmoud-husary/r1', 118),
  mq('mq-abdulbasit-murattal', 'عبد الباسط عبد الصمد', 'مرتّل', 'abdulbasit-abdulsamad/r3', 53),
  mq('mq-banna-murattal', 'محمود علي البنا', 'مرتّل', 'mahmoud-banna/r1', 121),
  mq('mq-tablawi-murattal', 'محمد محمود الطبلاوي', 'مرتّل', 'muhammad-tablawi/r1', 106),
  { id: 'alafasy', nameAr: 'مشاري راشد العفاسي', styleAr: 'مرتّل', country: 'KW', base: 'https://verses.quran.foundation/Alafasy/mp3/', host: 'quran-foundation', forMemorization: true, rights: QF },
  { ...mq('mq-alafasy-murattal', 'مشاري راشد العفاسي', 'مرتّل', 'mishary-alafasy/r1', 123), country: 'KW' },
];
export const DEFAULT_RECITER_ID = 'husary-muallim';

export const isProductionApproved = (r: Reciter) =>
  r.rights.status === 'approved' && !!r.rights.approvedBy && !!r.rights.approvedOn && !!r.rights.evidence;
/** Sources allowed in a release. Internal (dev/testing) builds keep the full verified catalogue. */
export const recitersForRelease = (release: AudioRelease): readonly Reciter[] =>
  release === 'production' ? RECITERS.filter(isProductionApproved) : RECITERS;
/** Problems that must block a production release (used by scripts/check-release.mjs and tests). */
export const audioReleaseProblems = (release: AudioRelease): string[] =>
  release !== 'production' ? [] : recitersForRelease('production').length ? [] : ['no audio source has an approved rights record'];
/** Sources left out of a production build (kept for internal testing only). */
export const excludedFromProduction = (): readonly Reciter[] => RECITERS.filter(r => !isProductionApproved(r));

let audioRelease: AudioRelease = 'internal';
/** Set once at app start from the build's release channel. Production refuses unapproved sources at URL level. */
export function configureAudioRelease(release: AudioRelease) { audioRelease = release; }
/** «الاستماع» (whole surahs from MP3Quran's catalogue): approved by the owner on 2 Jan 2027, so on in every build. */
export const fullSurahListeningAllowed = () => true;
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
/** Approved sources (MP3Quran since 2 Jan 2027) play for everyone; the others only where the build or account allows. */
export const reciterAllowed = (r: Reciter) => isProductionApproved(r) || canPlayAudio();
export class AudioAccessRestrictedError extends Error { constructor() { super('audio playback is limited to approved testers on this build'); } }
export const AUDIO_RESTRICTED_AR = 'الاستماع إلى التلاوات متاح في هذه النسخة التجريبية للمختبرين المعتمدين فقط، إلى أن تُعتمد حقوق التلاوات. يمكنك القراءة والحفظ وتسجيل تلاوتك كالمعتاد.';

/** Reciters the learner can pick in this build. */
export const availableReciters = () => recitersForRelease(audioRelease).filter(reciterAllowed);
export const reciterById = (id: string | null | undefined): Reciter => {
  const list = availableReciters();
  return list.find(r => r.id === id) ?? list[0] ?? RECITERS.find(r => r.id === id) ?? RECITERS[0];
};

const pad3 = (n: number) => String(n).padStart(3, '0');
export function ayahUrl(r: Reciter, surah: number, ayah: number): string {
  if (!Number.isInteger(surah) || surah < 1 || surah > 114) throw new Error('surah out of range');
  if (!Number.isInteger(ayah) || ayah < 1 || ayah > SURAH_AYAH_COUNTS[surah - 1]) throw new Error('ayah out of range');
  if (audioRelease === 'production' && !isProductionApproved(r)) throw new AudioSourceNotApprovedError(r.id);
  if (!reciterAllowed(r)) throw new AudioAccessRestrictedError();
  return `${r.base}${pad3(surah)}${pad3(ayah)}.mp3`;
}

export const attributionAr = (r: Reciter) => `التلاوة: الشيخ ${r.nameAr} (${r.styleAr}) — المصدر: ${AUDIO_HOST_CREDIT[r.host]}`;

// ───────────────────────── playlist ─────────────────────────

export interface PlayItem { surah: number; ayah: number; url: string; kind: 'basmala' | 'ayah'; /** 1-based repetition of this ayah */ rep: number; /** 1-based repetition of the whole range */ round: number; /** Timed sources: play only this ayah's span of a surah file (ayah 0 = the basmala/opening). */ clip?: { read: number; surah: number; ayah: number };
  /** تلقين (Mahyay): after this ayah, a silence as long as the ayah, for the learner to repeat it. */ pauseAfter?: boolean }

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
  if (r.timed) {
    if (audioRelease === 'production' && !isProductionApproved(r)) throw new AudioSourceNotApprovedError(r.id);
    const file = r.base + String(o.surah).padStart(3, '0') + '.mp3', read = r.timed.read;
    for (let round = 1; round <= rounds; round++) {
      if (withBasmala) out.push({ surah: 1, ayah: 1, url: file, kind: 'basmala', rep: 1, round, clip: { read, surah: o.surah, ayah: 0 } });
      for (let a = from; a <= to; a++) for (let rep = 1; rep <= each; rep++) out.push({ surah: o.surah, ayah: a, url: file, kind: 'ayah', rep, round, clip: { read, surah: o.surah, ayah: a } });
    }
    return out;
  }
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

// ───────────────────────── timed sources (MP3Quran) ─────────────────────────
export type AyahSpan = { startMs: number; endMs: number };
const timingCache = new Map<string, Promise<Map<number, AyahSpan>>>();
/** Per-ayah spans of one surah file (ayah 0 = basmala/opening when present). Cached; a failed fetch is retried next time. */
export function surahTiming(read: number, surah: number, fetchImpl: (url: string) => Promise<{ ok: boolean; json(): Promise<unknown> }> = (u) => fetch(u)): Promise<Map<number, AyahSpan>> {
  const key = read + ':' + surah;
  let p = timingCache.get(key);
  if (!p) {
    p = fetchImpl(`https://www.mp3quran.net/api/v3/ayat_timing?surah=${surah}&read=${read}`)
      .then(r => { if (!r.ok) throw new Error('timing http'); return r.json(); })
      .then(j => parseTiming(j));
    p.catch(() => timingCache.delete(key));
    timingCache.set(key, p);
  }
  return p;
}
export function parseTiming(j: unknown): Map<number, AyahSpan> {
  if (!Array.isArray(j)) throw new Error('timing format');
  const m = new Map<number, AyahSpan>();
  for (const x of j as { ayah: unknown; start_time: unknown; end_time: unknown }[]) {
    const a = Number(x.ayah), s = Number(x.start_time), e = Number(x.end_time);
    if (Number.isInteger(a) && a >= 0 && Number.isFinite(s) && Number.isFinite(e) && e > s) m.set(a, { startMs: s, endMs: e });
  }
  if (!m.size) throw new Error('timing empty');
  return m;
}
/** Span for a clip; the end is extended to the next ayah's start so nothing is cut between ayahs. */
export async function clipSpan(c: { read: number; surah: number; ayah: number }, fetchImpl?: Parameters<typeof surahTiming>[2]): Promise<AyahSpan> {
  const m = await surahTiming(c.read, c.surah, fetchImpl);
  const s = m.get(c.ayah);
  if (!s) throw new Error('no timing for ayah ' + c.ayah);
  const next = m.get(c.ayah + 1);
  return { startMs: s.startMs, endMs: next ? Math.max(s.endMs, next.startMs) : s.endMs };
}

/** Listening inside the Mushaf, as in Mahyay: «تلاوة» (from an ayah onwards) or «تلقين» (each ayah N times,
 *  optionally with a silence after it to repeat). `to` is chosen by the caller: end of the Quran (continuous),
 *  end of the page, or the ayah itself. */
export type MushafListenRange = 'continue' | 'page' | 'ayah';
export interface MushafListenOptions { teach: boolean; repeat: number; pause: boolean; range: MushafListenRange }
export const MUSHAF_LISTEN_DEFAULT: MushafListenOptions = { teach: false, repeat: 3, pause: true, range: 'continue' };
export const MUSHAF_REPEATS = [1, 3, 5, 7, 10] as const;
export function mushafPlaylist(r: Reciter, from: { surah: number; ayah: number }, to: { surah: number; ayah: number }, o: MushafListenOptions): PlayItem[] {
  const items = passagePlaylist(r, from, to, { repeatEach: o.teach ? o.repeat : 1 });
  return o.teach && o.pause ? items.map(it => it.kind === 'ayah' ? { ...it, pauseAfter: true } : it) : items;
}
/** Index of the first item of the next / previous ayah (for ⏭ ⏮), or -1. */
export function neighbourAyahIndex(items: readonly PlayItem[], index: number, dir: 1 | -1): number {
  const cur = items[index]; if (!cur) return -1;
  const key = (it: PlayItem) => it.kind === 'basmala' ? -1 : it.surah * 1000 + it.ayah;
  const k = key(cur);
  if (dir === 1) { for (let i = index + 1; i < items.length; i++) if (items[i].kind === 'ayah' && key(items[i]) !== k) return i; return -1; }
  let i = index - 1;
  while (i >= 0 && (items[i].kind !== 'ayah' || key(items[i]) === k)) i--;
  if (i < 0) return -1;
  const pk = key(items[i]); while (i > 0 && items[i - 1].kind === 'ayah' && key(items[i - 1]) === pk) i--;
  return i;
}
/** Silence after a «تلقين» ayah: as long as the ayah took, within 1.5–20 s. */
export const pauseLengthMs = (playedMs: number) => Math.max(1500, Math.min(20000, Math.round(playedMs)));

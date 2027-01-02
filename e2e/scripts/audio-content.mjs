// Audio CONTENT verification (0.3.1). audio-verify.mjs proves the files are reachable and the folder
// layout is aligned (availability). This script downloads a representative sample per catalogue reciter
// and checks what is actually inside the files:
//   1. decodes completely (ffmpeg, no decoder errors), duration > 0;
//   2. not silent (volumedetect: mean and max level);
//   3. distinct content (sha256 differs across the sampled ayahs — no placeholder/duplicate files);
//   4. duration fits the ayah text: seconds per Arabic letter is consistent across the sample
//      (an ayah file holding the wrong ayah breaks the ratio);
//   5. basmala handling: compares the opening of ayah 1 of several surahs with 1:1 (the basmala) using
//      chromaprint fingerprints. If the recitation of e.g. 112:1 STARTS with the basmala, the app must
//      not prepend 1:1 again. Negative control: the opening of 2:255 must NOT match.
//   6. teaching editions: duration ratio against the plain murattal of the same reciter.
// Results → e2e/audio-content.json. With AUDIO_ENFORCE=1 the run fails when a check fails or when the
// catalogue's includesBasmala flags disagree with what was measured.
// No credentials; sample files are deleted after analysis; nothing is uploaded or re-hosted.
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const root = new URL('../../', import.meta.url);
const q = JSON.parse(readFileSync(new URL('packages/quran-text/data/quran-hafs.json', root), 'utf8'));
const src = readFileSync(new URL('packages/core/src/audio.ts', root), 'utf8');
// AUDIO_CATALOGUE_JSON lets the script's own self-test run against synthetic local files.
const catalogue = process.env.AUDIO_CATALOGUE_JSON ? JSON.parse(process.env.AUDIO_CATALOGUE_JSON) : [...src.matchAll(/\{ id: '([^']+)'[^\n]*?base: '(https:[^']+)'[^\n]*?\}/g)].map(m => ({
  id: m[1], base: m[2], includesBasmala: /includesBasmala: true/.test(m[0]), teaching: /noteAr:/.test(m[0]),
}));
const pad = n => String(n).padStart(3, '0');
const LETTERS = /[\u0621-\u064A\u0671]/g;
const textOf = (s, a) => q.ayahs[q.surahs[s - 1].firstAyahId - 1 + (a - 1)] ?? '';
const letters = (s, a) => (textOf(s, a).match(LETTERS) ?? []).length;

// Representative sample: short and long ayahs, first ayahs of several surahs (basmala check), last juz.
const SAMPLE = [[1, 1], [1, 2], [2, 1], [2, 255], [2, 282], [4, 1], [6, 1], [18, 1], [36, 1], [55, 13], [67, 1], [108, 1], [112, 1], [114, 1], [114, 6]];
// First ayahs long enough to hold a basmala-length opening even without one (4:1, 6:1, 18:1, 67:1), plus short ones.
const FIRST_AYAHS = [[4, 1], [6, 1], [18, 1], [67, 1], [112, 1], [114, 1]];

const tmp = mkdtempSync(join(tmpdir(), 'rafiq-audio-'));
const sh = (cmd, args, opts = {}) => execFileSync(cmd, args, { timeout: 120000, maxBuffer: 64 << 20, ...opts });
async function download(url, path) {
  for (let i = 0; i < 3; i++) {
    try {
      const r = await fetch(url, { redirect: 'follow' });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      const buf = Buffer.from(await r.arrayBuffer());
      writeFileSync(path, buf);
      return buf;
    } catch (e) { if (i === 2) throw e; await new Promise(r => setTimeout(r, 800 * (i + 1))); }
  }
}
function probe(path) {
  let decodeErrors = '';
  try { decodeErrors = execFileSync('sh', ['-c', 'ffmpeg -v error -i "$1" -f null - 2>&1', 'sh', path], { timeout: 120000 }).toString(); }
  catch (e) { decodeErrors = String(e.stdout ?? e.message); }
  const duration = Number(sh('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', path]).toString().trim());
  // volumedetect writes to stderr; merge it into stdout.
  let vol = '';
  try { vol = execFileSync('sh', ['-c', 'ffmpeg -hide_banner -nostats -i "$1" -af volumedetect -f null - 2>&1', 'sh', path], { timeout: 120000 }).toString(); } catch (e) { vol = String(e.stdout ?? ''); }
  const mean = Number(/mean_volume: (-?[\d.]+) dB/.exec(vol)?.[1] ?? NaN);
  const max = Number(/max_volume: (-?[\d.]+) dB/.exec(vol)?.[1] ?? NaN);
  // How much actually decodes (a damaged frame is skipped by players; a truncated file loses the end).
  let decoded = NaN;
  try {
    const out = execFileSync('sh', ['-c', 'ffmpeg -hide_banner -i "$1" -f null - 2>&1', 'sh', path], { timeout: 120000 }).toString();
    const t = [...out.matchAll(/time=(\d+):(\d+):([\d.]+)/g)].pop();
    if (t) decoded = Number(t[1]) * 3600 + Number(t[2]) * 60 + Number(t[3]);
  } catch { /* */ }
  const decodeErrorCount = decodeErrors.trim() ? decodeErrors.trim().split('\n').filter(l => /error|missing|invalid/i.test(l)).length : 0;
  return { duration, decoded, decodeErrorCount, decodeErrors: decodeErrors.trim().slice(0, 300), meanDb: mean, maxDb: max };
}
/** Raw chromaprint fingerprint (array of 32-bit ints) of the first `seconds` of a file. */
function fingerprint(path, seconds) {
  const cut = `${path}.head.wav`;
  try {
    sh('ffmpeg', ['-v', 'error', '-y', '-i', path, '-t', String(seconds), '-ac', '1', '-ar', '11025', cut]);
    const out = sh('fpcalc', ['-raw', '-length', String(Math.ceil(seconds)), cut], { stdio: ['ignore', 'pipe', 'pipe'] }).toString();
    return (/FINGERPRINT=([\d,]+)/.exec(out)?.[1] ?? '').split(',').filter(Boolean).map(Number);
  } catch { return []; } // clip too short for chromaprint
  finally { rmSync(cut, { force: true }); }
}
const popcount = x => { x >>>= 0; let c = 0; while (x) { x &= x - 1; c++; } return c; };
/** Best similarity (1 − bit error rate) over small time offsets; ~0.5 for unrelated audio, ≥0.8 for the same recording. */
function similarity(a, b) {
  let best = 0;
  for (let off = -12; off <= 12; off++) {
    let bits = 0, n = 0;
    for (let i = 0; i < a.length; i++) { const j = i + off; if (j < 0 || j >= b.length) continue; bits += popcount(a[i] ^ b[j]); n++; }
    if (n >= Math.min(a.length, b.length) * 0.6 && n > 5) best = Math.max(best, 1 - bits / (32 * n));
  }
  return Number(best.toFixed(3));
}

const report = { checkedAt: new Date().toISOString(), method: 'download sample → ffmpeg decode/volumedetect → sha256 → s/letter → chromaprint basmala match', reciters: [] };
const MATCH = 0.8;    // minimum similarity for 'same recording opening'
let failures = 0;
const durationsById = {};
for (const r of catalogue) {
  const e = { id: r.id, base: r.base, samples: [], problems: [] };
  const hashes = new Map();
  for (const [s, a] of SAMPLE) {
    const path = join(tmp, `${r.id}-${pad(s)}${pad(a)}.mp3`);
    try {
      const buf = await download(`${r.base}${pad(s)}${pad(a)}.mp3`, path);
      const sha = createHash('sha256').update(buf).digest('hex').slice(0, 16);
      const p = probe(path);
      const L = letters(s, a);
      const x = { ref: `${s}:${a}`, bytes: buf.length, sha, ...p, letters: L, secPerLetter: L ? Number((p.duration / L).toFixed(3)) : null };
      e.samples.push(x);
      if (hashes.has(sha)) e.problems.push(`${s}:${a} has identical content to ${hashes.get(sha)}`); else hashes.set(sha, `${s}:${a}`);
      if (p.decodeErrors) {
        // Minor: a few damaged frames that players skip, with ≥ 98 % of the audio decoding. Otherwise a problem.
        const ratio = p.decoded / p.duration;
        const minor = p.decodeErrorCount <= 3 && ratio >= 0.98;
        (minor ? (e.warnings ??= []) : e.problems).push(`${s}:${a} decode errors ×${p.decodeErrorCount}, decoded ${p.decoded?.toFixed?.(1)} of ${p.duration?.toFixed?.(1)} s: ${p.decodeErrors.split('\n')[0]}`);
      }
      if (!(p.duration > 0.8)) e.problems.push(`${s}:${a} duration ${p.duration}`);
      if (!(p.maxDb > -25) || !(p.meanDb > -50)) e.problems.push(`${s}:${a} near-silent (mean ${p.meanDb} dB, max ${p.maxDb} dB)`);
    } catch (err) { e.problems.push(`${s}:${a} download failed: ${err.message}`); }
  }
  durationsById[r.id] = Object.fromEntries(e.samples.map(x => [x.ref, x.duration]));
  // 5. Basmala: does the opening of ayah 1 (surahs other than 1 and 9) match 1:1?
  try {
    const bPath = join(tmp, `${r.id}-001001.mp3`);
    const bDur = e.samples.find(x => x.ref === '1:1')?.duration ?? 0;
    const win = Math.max(3, Math.min(8, bDur * 0.8));
    const fb = fingerprint(bPath, win);
    e.basmala = { window: Number(win.toFixed(1)), firstAyahs: {}, negativeControl: null };
    for (const [s, a] of FIRST_AYAHS) {
      // Compare over the overlap: a first ayah shorter than the window is compared on its own length.
      const dur = e.samples.find(x => x.ref === `${s}:${a}`)?.duration ?? 0;
      const w = Math.min(win, dur);
      if (w < 2.5) continue; // too short for a reliable fingerprint
      const fa = fingerprint(join(tmp, `${r.id}-${pad(s)}${pad(a)}.mp3`), w);
      const fbw = w < win ? fingerprint(bPath, w) : fb;
      if (fa.length > 5 && fbw.length > 5) e.basmala.firstAyahs[`${s}:${a}`] = similarity(fbw, fa);
    }
    e.basmala.negativeControl = similarity(fb, fingerprint(join(tmp, `${r.id}-002255.mp3`), win));
    // A match must be strong in absolute terms AND clearly above the unrelated-audio control.
    e.basmala.threshold = Number(Math.max(MATCH, e.basmala.negativeControl + 0.12).toFixed(3));
    const vals = Object.values(e.basmala.firstAyahs);
    if (vals.length < 3) throw new Error('fewer than 3 usable first-ayah fingerprints');
    const matches = vals.filter(v => v >= e.basmala.threshold).length;
    e.basmala.detectedIncludesBasmala = matches === vals.length ? true : matches === 0 ? false : 'mixed';
    if (e.basmala.threshold > 0.95) e.problems.push(`basmala negative control too similar (${e.basmala.negativeControl}) — fingerprint test inconclusive`);
    if (e.basmala.detectedIncludesBasmala === 'mixed') e.problems.push(`basmala inconsistent across surahs: ${JSON.stringify(e.basmala.firstAyahs)}`);
    else if (e.basmala.detectedIncludesBasmala !== r.includesBasmala) e.problems.push(`catalogue includesBasmala=${r.includesBasmala} but measured ${e.basmala.detectedIncludesBasmala}`);
  } catch (err) { e.problems.push(`basmala check failed: ${err.message}`); }
  // 4. Seconds per letter: every sampled ayah within ×2.6 of the reciter's median (wrong-ayah files break this).
  // Files whose opening matched the basmala also contain its 19 letters.
  const withBasmala = new Set(Object.entries(e.basmala?.firstAyahs ?? {}).filter(([, v]) => v >= (e.basmala?.threshold ?? 2)).map(([k]) => k));
  for (const x of e.samples) if (withBasmala.has(x.ref)) { x.letters += letters(1, 1); x.secPerLetter = Number((x.duration / x.letters).toFixed(3)); x.includesBasmala = true; }
  const spl = e.samples.filter(x => x.letters >= 8 && x.secPerLetter).map(x => x.secPerLetter).sort((a, b) => a - b);
  const median = spl.length ? spl[Math.floor(spl.length / 2)] : null;
  e.secPerLetterMedian = median;
  if (median) for (const x of e.samples) if (x.letters >= 8 && x.secPerLetter && (x.secPerLetter > median * 2.6 || x.secPerLetter < median / 2.6))
    e.problems.push(`${x.ref} duration does not fit its text (${x.secPerLetter} s/letter vs median ${median})`);
  e.ok = e.problems.length === 0;
  if (!e.ok) failures++;
  report.reciters.push(e);
  console.log(`${e.ok ? 'CONTENT OK ' : 'PROBLEMS   '} ${r.id}  s/letter≈${median}  basmala=${JSON.stringify(e.basmala ?? null)}`);
  for (const p of e.problems) console.log(`    - ${p}`);
  for (const w of e.warnings ?? []) console.log(`    ~ warning: ${w}`);
}
// 6. Teaching editions vs the plain murattal of the same reciter.
const pairs = [['husary-muallim', 'husary'], ['minshawi-teacher', 'minshawi-murattal']];
report.teachingRatios = {};
for (const [t, m] of pairs) {
  const T = durationsById[t], M = durationsById[m]; if (!T || !M) continue;
  const ratios = Object.keys(T).filter(k => M[k]).map(k => T[k] / M[k]);
  const med = ratios.sort((a, b) => a - b)[Math.floor(ratios.length / 2)];
  report.teachingRatios[t] = { against: m, medianDurationRatio: Number(med?.toFixed(2)) };
  console.log(`teaching ${t} / ${m}: median duration ratio ${med?.toFixed(2)}`);
}
rmSync(tmp, { recursive: true, force: true });
writeFileSync(new URL('e2e/audio-content.json', root), JSON.stringify(report, null, 2));
console.log(`content: ${catalogue.length - failures}/${catalogue.length} reciters without problems`);
if (process.env.AUDIO_ENFORCE === '1' && failures) process.exit(1);

#!/usr/bin/env node
/**
 * Builds packages/quran-text/data/quran-hafs.json from two independent, pinned sources and
 * verifies them against each other. With --verify, rebuilds in memory and fails if the
 * committed file differs (detects any edit to the canonical text).
 *
 *   Text (0.7): Tanzil Quran Text, Uthmani 1.1 — sources/tanzil-quran-uthmani.txt, copied verbatim
 *             with its notice (CC BY 3.0 + Tanzil terms: verbatim only, credit Tanzil, link tanzil.net).
 *             Tanzil prefixes the basmala to ayah 1 of every surah except al-Fatiha and at-Tawbah. Rafiq
 *             shows the basmala as a separate heading, so that exact prefix (checked character for
 *             character against 1:1) is separated here; no character of the text is changed.
 *   Pages (0.7): Madani mushaf, King Fahd Complex 1421H print (KFGQPC V2) line layout from QUL/Tarteel,
 *             CC BY 4.0 — sources/qul-madani-lines-1421.tsv. The earlier page index (quran-meta)
 *             differed from this print on 25 pages.
 *   Metadata: quran-meta@7.1.0 — surah names/ayah counts and juz boundaries, used as an independent
 *             cross-check of the text. Licence MIT.
 * Every source file is pinned by SHA-256 below; a silent upstream change fails the build.
 */
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const here = p => fileURLToPath(new URL(p, import.meta.url));
const OUT = here('../data/quran-hafs.json');
const MARKS_OUT = here('../data/pause-marks.json');
const MANIFEST = here('../data/MANIFEST.json');
const verifyOnly = process.argv.includes('--verify');

const SRC = {
  'tanzil-quran-uthmani.txt': 'bf4f57b968d03f4131c070b1e285da9be0e0a108a21c910e872801ca273312c8',
  // Same Tanzil release with "Include pause marks" (Uthmani, text with aya numbers, no sajdah/rub/tatweel options).
  'tanzil-quran-uthmani-marks.txt': '54ea3b2f689f39dec2808361fec957f62a965ae029dcde7f9f21d65a844448e5',
  'qul-madani-lines-1421.tsv': '2e990f9a7b189b9b734157377cac9d0be5b7516c705b49134633fc898a44b993',
};
const readSrc = f => { const b = readFileSync(here('../sources/' + f)); if (createHash('sha256').update(b).digest('hex') !== SRC[f]) { console.error(`source ${f} does not match its pinned SHA-256`); process.exit(1); } return b.toString('utf8'); };
const tanzil = readSrc('tanzil-quran-uthmani.txt');
const tanzilNotice = tanzil.split('\n').filter(l => l.startsWith('#')).join('\n');
const verses = new Map();
for (const line of tanzil.split('\n')) { if (!line || line.startsWith('#')) continue; const [s, a, t] = line.split('|'); verses.set(`${s}:${a}`, t); }
const BASMALA = verses.get('1:1');
const quran = [];
for (let n = 1; n <= 114; n++) {
  const vs = []; for (let a = 1; verses.has(`${n}:${a}`); a++) vs.push({ id: a, text: verses.get(`${n}:${a}`) });
  quran.push({ id: n, verses: vs, total_verses: vs.length });
}
const meta = await import('quran-meta/hafs');
const lock = JSON.parse(readFileSync(here('../package-lock.json'), 'utf8'));

const errors = [];
const assert = (cond, msg) => { if (!cond) errors.push(msg); };
const strip = s => s.normalize('NFC').replace(/[ً-ٰٟۖ-ۭـ]/g, '').replace(/[أإآٱ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي').trim();
const sha256 = s => createHash('sha256').update(s).digest('hex');

// 1. Structure
assert(meta.meta.numSurahs === 114 && meta.meta.numAyahs === 6236 && meta.meta.numPages === 604, 'quran-meta totals are not Hafs 114/6236/604');
assert(quran.length === 114, `text has ${quran.length} surahs, expected 114`);

const surahs = [];
const ayahs = [];
for (let n = 1; n <= 114; n++) {
  const s = quran[n - 1];
  const m = meta.getSurahMeta(n);
  assert(s.id === n, `surah order mismatch at ${n}`);
  // 2. Independent cross-check of every surah's ayah count
  assert(s.verses.length === m.ayahCount, `surah ${n}: text has ${s.verses.length} ayahs, metadata says ${m.ayahCount}`);
  assert(s.total_verses === s.verses.length, `surah ${n}: total_verses field disagrees with content`);
  // 3. Basmala prefix: present exactly where expected, separated for display (characters unchanged).
  if (n !== 1 && n !== 9) {
    // Same four words as 1:1; Tanzil marks a shadda on the ba' in 95:1 and 97:1 (joined reading), so compare skeletons.
    const t = s.verses[0].text, w = t.split(' '), prefix = w.slice(0, 4).join(' ');
    assert(strip(prefix) === strip(BASMALA) && w.length > 4, `surah ${n}: ayah 1 does not start with the basmala`);
    s.verses[0].text = w.slice(4).join(' ');
  }
  assert(meta.findAyahIdBySurah(n, 1) === ayahs.length + 1, `surah ${n}: first ayah id mismatch`);
  s.verses.forEach((v, i) => {
    assert(v.id === i + 1, `surah ${n}: ayah numbering gap at ${i + 1}`);
    // 4. Arabic script only (letters, marks, Quranic annotation signs, spaces)
    assert(v.text && /^[؀-ۿࢠ-ࣿݐ-ݿﭐ-﷿ﹰ-﻿\s]+$/.test(v.text), `surah ${n}:${i + 1} contains unexpected characters`);
    ayahs.push(v.text);
  });
  surahs.push({ n, name: m.name.normalize('NFC').replace(/[\u064B-\u0653\u0670]/g, ''), ayahs: s.verses.length, type: m.isMeccan ? 'meccan' : 'medinan', firstAyahId: ayahs.length - s.verses.length + 1 });
}
assert(ayahs.length === 6236, `total ayahs ${ayahs.length}, expected 6236`);

// 5. Golden checks on well-known passages (consonantal skeleton; marks are left to human review)
const golden = [
  [1, 1, 'بسم الله الرحمن الرحيم'],
  [1, 7, 'صرط الذين انعمت عليهم غير المغضوب عليهم ولا الضالين'],
  [2, 1, 'الم'],
  [2, 255, null],
  [112, 1, 'قل هو الله احد'],
  [114, 6, 'من الجنه والناس'],
];
const text = (s, a) => ayahs[surahs[s - 1].firstAyahId - 1 + a - 1];
for (const [s, a, expected] of golden) {
  const t = text(s, a);
  assert(!!t, `missing ${s}:${a}`);
  if (expected) assert(strip(t).replace(/\s+/g, ' ') === expected, `golden ${s}:${a} skeleton "${strip(t)}" != "${expected}"`);
}
assert(strip(text(2, 255)).startsWith('الله لا اله الا هو الحي القيوم'), 'golden 2:255 (Ayat al-Kursi) opening mismatch');
// Basmala belongs to al-Fatiha only; no other surah's first ayah may start with it (at-Tawbah has none either).
for (let n = 2; n <= 114; n++) assert(!strip(text(n, 1)).startsWith('بسم الله الرحمن الرحيم'), `surah ${n}: ayah 1 unexpectedly starts with the basmala`);

// 6. Page and juz boundaries from metadata
const pageStart = [];
{
  const firstAyahIdOf = (s, a) => surahs[s - 1].firstAyahId + a - 1;
  const layout = readSrc('qul-madani-lines-1421.tsv');
  let lastPage = 0;
  for (const line of layout.split('\n')) {
    if (!line || line.startsWith('#')) continue;
    const f = line.split('\t');
    if (f[2] !== 'ayah') continue;
    const page = Number(f[0]);
    if (page === lastPage) continue;
    assert(page === lastPage + 1, `layout: page ${page} follows ${lastPage}`);
    lastPage = page;
    const [s, a, w] = f[5].split(':').map(Number);
    // Tanzil word numbering counts the basmala prefix (4 words) in ayah 1; a page whose first ayah line starts
    // at word 1 (or at the first word after that basmala) is where that ayah begins.
    const startsHere = w === 1 || (a === 1 && s !== 1 && s !== 9 && w === 5);
    pageStart.push(startsHere ? firstAyahIdOf(s, a) : firstAyahIdOf(s, a) + 1);
  }
  assert(pageStart.length === 604, `layout has ${pageStart.length} pages, expected 604`);
}
assert(pageStart[0] === 1 && pageStart[603] === 6222, 'page boundary sanity check failed');
for (let i = 1; i < pageStart.length; i++) assert(pageStart[i] > pageStart[i - 1], `page ${i + 1} does not advance`);
const juzStart = [];
for (let j = 1; j <= 30; j++) juzStart.push(meta.getJuzMeta(j).firstAyahId);

// 7. Pause marks (waqf signs): the marks edition must be the pinned text plus standalone mark tokens only.
//    Stored apart from the canonical text as (word index, mark) per ayah; the canonical text is never changed.
const pauseMarks = [];
{
  const marksSrc = readSrc('tanzil-quran-uthmani-marks.txt');
  assert(marksSrc.split('\n').filter(l => l.startsWith('#')).join('\n') === tanzilNotice, 'pause-marks edition: notice differs from the text edition');
  const byKey = new Map();
  for (const line of marksSrc.split('\n')) { if (!line || line.startsWith('#')) continue; const [s, a, t] = line.split('|'); byKey.set(`${s}:${a}`, t); }
  assert(byKey.size === 6236, `pause-marks edition has ${byKey.size} ayahs`);
  let total = 0;
  for (let n = 1; n <= 114; n++) for (let a = 1; a <= surahs[n - 1].ayahs; a++) {
    const t = byKey.get(`${n}:${a}`) ?? '', words = [], marks = [];
    for (const tok of t.split(' ')) { if (/^[\u06D6-\u06DC]+$/.test(tok)) marks.push([words.length, tok]); else words.push(tok); }
    assert(words.join(' ') === verses.get(`${n}:${a}`), `pause-marks edition: ${n}:${a} differs from the text edition beyond the marks`);
    const shift = a === 1 && n !== 1 && n !== 9 ? 4 : 0;   // the basmala prefix is separated in the canonical text
    const out = marks.map(([w, m]) => { assert(w - shift >= 1, `pause mark before the first word of ${n}:${a}`); return `${w - shift}${m}`; });
    pauseMarks.push(out.join(','));
    total += marks.length;
  }
  assert(total === 4364, `pause marks: ${total}, expected 4364`);
}

if (errors.length) {
  console.error(`Quran data verification FAILED (${errors.length}):\n- ` + errors.slice(0, 30).join('\n- '));
  process.exit(1);
}

const pkg = name => lock.packages[`node_modules/${name}`];
const data = {
  format: 'rafiq-quran-hafs/1',
  riwaya: 'Hafs',
  mushaf: 'Madani, King Fahd Complex 1421H print (604 pages)',
  sources: {
    text: { file: 'sources/tanzil-quran-uthmani.txt', sha256: SRC['tanzil-quran-uthmani.txt'], origin: 'Tanzil Quran Text (Uthmani 1.1), Copyright (C) 2007-2026 Tanzil Project, https://tanzil.net', license: 'CC BY 3.0 with Tanzil terms (verbatim copies only)', processing: 'basmala prefix of ayah 1 (surahs 2-8, 10-114) separated for display; no character changed', notice: tanzilNotice },
    pages: { file: 'sources/qul-madani-lines-1421.tsv', sha256: SRC['qul-madani-lines-1421.tsv'], origin: 'Digital Khatt (KFGQPC V2 1421H print) layout, QUL / Tarteel, https://qul.tarteel.ai', license: 'CC BY 4.0' },
    metadata: { package: 'quran-meta@7.1.0', integrity: pkg('quran-meta').integrity, license: 'MIT' },
  },
  surahs,
  pageStart,
  juzStart,
  ayahs,
};
const json = JSON.stringify(data);
// Each entry: comma-separated "<word count before the mark><mark>" for that ayah (by ayah id order).
const marksJson = JSON.stringify({ format: 'rafiq-pause-marks/1', source: { file: 'sources/tanzil-quran-uthmani-marks.txt', sha256: SRC['tanzil-quran-uthmani-marks.txt'], origin: 'Tanzil Quran Text (Uthmani 1.1, with pause marks), https://tanzil.net', license: 'CC BY 3.0 with Tanzil terms (verbatim copies only)' }, ayahs: pauseMarks });
const digest = sha256(json);

if (verifyOnly) {
  const committed = readFileSync(OUT, 'utf8');
  const manifest = JSON.parse(readFileSync(MANIFEST, 'utf8'));
  if (committed !== json || sha256(committed) !== manifest.sha256 || manifest.sha256 !== digest) {
    console.error('Committed Quran data does not match the verified sources (or MANIFEST). Do not edit data/ by hand.');
    process.exit(1);
  }
  if (readFileSync(MARKS_OUT, 'utf8') !== marksJson) { console.error('Committed pause-marks data does not match the verified source.'); process.exit(1); }
  console.log(`Quran data verified: 114 surahs, 6236 ayahs, 604 pages, sha256 ${digest}`);
} else {
  writeFileSync(OUT, json);
  writeFileSync(MARKS_OUT, marksJson);
  writeFileSync(MANIFEST, JSON.stringify({ file: 'quran-hafs.json', sha256: digest, bytes: Buffer.byteLength(json), ayahs: 6236, surahs: 114, pages: 604, sources: data.sources, generatedBy: 'scripts/build-data.mjs' }, null, 2) + '\n');
  console.log(`Wrote quran-hafs.json (${Buffer.byteLength(json)} bytes), sha256 ${digest}`);
}

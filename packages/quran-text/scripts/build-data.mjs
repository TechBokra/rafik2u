#!/usr/bin/env node
/**
 * Builds packages/quran-text/data/quran-hafs.json from two independent, pinned sources and
 * verifies them against each other. With --verify, rebuilds in memory and fails if the
 * committed file differs (detects any edit to the canonical text).
 *
 *   Text:     quran-json@3.1.2 — Uthmani text (King Fahd Complex, Madani mushaf, Hafs) as
 *             published by The Noble Qur'an Encyclopedia (quranenc.com). Licence CC BY-SA 4.0.
 *   Metadata: quran-meta@7.1.0 — surah names/counts and juz boundaries for Hafs. Licence MIT.
 *   Pages (0.7): King Fahd Complex 1421H print (KFGQPC V2) line layout from QUL/Tarteel, CC BY 4.0 —
 *             sources/qul-madani-lines-1421.tsv, pinned by SHA-256. quran-meta's page index differed from
 *             this print on 25 pages; Rafiq now uses one page index (the 1421H print) everywhere.
 *
 * The text is copied verbatim. It is never normalised, re-encoded or edited here.
 */
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const here = p => fileURLToPath(new URL(p, import.meta.url));
const OUT = here('../data/quran-hafs.json');
const MANIFEST = here('../data/MANIFEST.json');
const verifyOnly = process.argv.includes('--verify');

const quran = require('quran-json/dist/quran.json');
const SRC = { 'qul-madani-lines-1421.tsv': '2e990f9a7b189b9b734157377cac9d0be5b7516c705b49134633fc898a44b993' };
const readSrc = f => { const b = readFileSync(here('../sources/' + f)); if (createHash('sha256').update(b).digest('hex') !== SRC[f]) { console.error(`source ${f} does not match its pinned SHA-256`); process.exit(1); } return b.toString('utf8'); };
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
  // 3. Names agree once diacritics are removed
  assert(strip(s.name) === strip(m.name), `surah ${n}: name "${s.name}" vs "${m.name}"`);
  assert(meta.findAyahIdBySurah(n, 1) === ayahs.length + 1, `surah ${n}: first ayah id mismatch`);
  s.verses.forEach((v, i) => {
    assert(v.id === i + 1, `surah ${n}: ayah numbering gap at ${i + 1}`);
    // 4. Arabic script only (letters, marks, Quranic annotation signs, spaces)
    assert(v.text && /^[؀-ۿࢠ-ࣿݐ-ݿﭐ-﷿ﹰ-﻿\s]+$/.test(v.text), `surah ${n}:${i + 1} contains unexpected characters`);
    ayahs.push(v.text);
  });
  surahs.push({ n, name: s.name, ayahs: s.verses.length, type: s.type, firstAyahId: ayahs.length - s.verses.length + 1 });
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
  const idOf = (s, a) => surahs[s - 1].firstAyahId + a - 1;
  let lastPage = 0;
  for (const line of readSrc('qul-madani-lines-1421.tsv').split('\n')) {
    if (!line || line.startsWith('#')) continue;
    const f = line.split('\t');
    if (f[2] !== 'ayah') continue;
    const page = Number(f[0]);
    if (page === lastPage) continue;
    assert(page === lastPage + 1, `layout: page ${page} follows ${lastPage}`);
    lastPage = page;
    // Word numbers follow Tanzil, which counts a 4-word basmala prefix in ayah 1 (not 1:1, not 9:1).
    const [s, a, w] = f[5].split(':').map(Number);
    const startsHere = w === 1 || (a === 1 && s !== 1 && s !== 9 && w === 5);
    pageStart.push(startsHere ? idOf(s, a) : idOf(s, a) + 1);
  }
  assert(pageStart.length === 604, `layout has ${pageStart.length} pages, expected 604`);
  let differs = 0; for (let p = 1; p <= 604; p++) if (meta.getPageMeta(p).firstAyahId !== pageStart[p - 1]) differs++;
  assert(differs <= 30, `1421H layout differs from quran-meta on ${differs} pages (expected about 25): check the source`);
}
assert(pageStart[0] === 1 && pageStart[603] === 6222, 'page boundary sanity check failed');
for (let i = 1; i < pageStart.length; i++) assert(pageStart[i] > pageStart[i - 1], `page ${i + 1} does not advance`);
const juzStart = [];
for (let j = 1; j <= 30; j++) juzStart.push(meta.getJuzMeta(j).firstAyahId);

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
    text: { package: 'quran-json@3.1.2', integrity: pkg('quran-json').integrity, origin: "The Noble Qur'an Encyclopedia (quranenc.com), King Fahd Complex Uthmani text", license: 'CC BY-SA 4.0' },
    metadata: { package: 'quran-meta@7.1.0', integrity: pkg('quran-meta').integrity, license: 'MIT' },
    pages: { file: 'sources/qul-madani-lines-1421.tsv', sha256: SRC['qul-madani-lines-1421.tsv'], origin: 'Digital Khatt (KFGQPC V2 1421H print) layout, QUL / Tarteel, https://qul.tarteel.ai', license: 'CC BY 4.0' },
  },
  surahs,
  pageStart,
  juzStart,
  ayahs,
};
const json = JSON.stringify(data);
const digest = sha256(json);

if (verifyOnly) {
  const committed = readFileSync(OUT, 'utf8');
  const manifest = JSON.parse(readFileSync(MANIFEST, 'utf8'));
  if (committed !== json || sha256(committed) !== manifest.sha256 || manifest.sha256 !== digest) {
    console.error('Committed Quran data does not match the verified sources (or MANIFEST). Do not edit data/ by hand.');
    process.exit(1);
  }
  console.log(`Quran data verified: 114 surahs, 6236 ayahs, 604 pages, sha256 ${digest}`);
} else {
  writeFileSync(OUT, json);
  writeFileSync(MANIFEST, JSON.stringify({ file: 'quran-hafs.json', sha256: digest, bytes: Buffer.byteLength(json), ayahs: 6236, surahs: 114, pages: 604, sources: data.sources, generatedBy: 'scripts/build-data.mjs' }, null, 2) + '\n');
  console.log(`Wrote quran-hafs.json (${Buffer.byteLength(json)} bytes), sha256 ${digest}`);
}

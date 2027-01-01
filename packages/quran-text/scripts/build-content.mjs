// Builds the reading-aid data for the Mushaf (tafsir, surah info, hizb quarters) from vendored sources.
// Sources come from Mahyay's reviewed content (same owner, Tech Bokra); licences in docs/CONTENT-LICENSES.md.
// The Quran text itself is not touched here. Usage: node scripts/build-content.mjs [--verify]
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
const here = p => fileURLToPath(new URL(p, import.meta.url));
const SRC = {
  'tafsircenter-mukhtasar-ar.jsonl': '1728a9c1ec23e1248f00152149c59e2d09b87ef2a4585c1e0d38d3ebb5d05527',
  'qul-wajiz-wahidi-ar.jsonl': '9462b04cd4679dadbdc63d19a149716dddb8294eaf00d728268930878b2c4041',
  'tafsircenter-surah-info.jsonl': 'de0bf9e657ef2ee5606b211bf18af9014df1209006953bd93b156344ac11a49a',
  'tanzil-metadata-quarters.json': 'e13e61c7acfc33432b4c9afbe44af45729467b548ada5573e8972ff69a9d9a85',
};
const read = f => { const b = readFileSync(here('../sources/content/' + f)); const h = createHash('sha256').update(b).digest('hex'); if (h !== SRC[f]) throw new Error(f + ': hash ' + h); return b.toString('utf8'); };
const jsonl = f => read(f).split('\n').filter(l => l.trim()).map(l => JSON.parse(l));
const quran = JSON.parse(readFileSync(here('../data/quran-hafs.json'), 'utf8'));
const first = quran.surahs.map(s => s.firstAyahId), counts = quran.surahs.map(s => s.ayahs);
const id = (s, a) => { if (!(s >= 1 && s <= 114 && a >= 1 && a <= counts[s - 1])) throw new Error('bad ref ' + s + ':' + a); return first[s - 1] + a - 1; };
const tafsir = (f, sourceId, credit, complete) => {
  const out = Array(6236).fill('');
  for (const { s, a, t } of jsonl(f)) { const i = id(s, a) - 1; if (!t?.trim()) throw new Error('empty ' + s + ':' + a); if (out[i]) throw new Error('dup ' + s + ':' + a); out[i] = t; }
  if (complete && out.some(x => !x)) throw new Error(f + ' incomplete');
  return { format: 'rafiq-tafsir/1', sourceId, credit, ayahs: out };
};
const mukhtasar = tafsir('tafsircenter-mukhtasar-ar.jsonl', 'tafsircenter-mukhtasar', 'المختصر في التفسير — مركز تفسير للدراسات القرآنية (tafsir.net)، CC BY 4.0', true);
const wajiz = tafsir('qul-wajiz-wahidi-ar.jsonl', 'qul-wajiz-wahidi', 'الوجيز في تفسير الكتاب العزيز، لأبي الحسن الواحدي (ت ٤٦٨هـ). النص من Quranic Universal Library (qul.tarteel.ai)', false);
const info = jsonl('tafsircenter-surah-info.jsonl');
if (info.length !== 114 || info.some((x, i) => x.s !== i + 1 || x.ayahs !== counts[i])) throw new Error('surah info mismatch');
const q = JSON.parse(read('tanzil-metadata-quarters.json'));
if (q.quarterStarts.length !== 240) throw new Error('quarters');
const meta = { format: 'rafiq-content-meta/1',
  surahInfo: info.map(({ s, nuzul, type, class: cls, sujud, words, letters, begin, goal }) => ({ s, nuzul, type, cls, sujud, words, letters, begin, goal })),
  surahInfoCredit: 'بيانات السور ومقاصدها — مركز تفسير للدراسات القرآنية (tafsir.net)، CC BY 4.0',
  quarterStartIds: q.quarterStarts.map(([s, a]) => id(s, a)), sajdaIds: q.sajdas.map(([s, a]) => id(s, a)),
  quartersCredit: 'Quran Metadata — Tanzil.info، CC BY 3.0' };
const files = { 'tafsir-mukhtasar.json': mukhtasar, 'tafsir-wajiz.json': wajiz, 'content-meta.json': meta };
const verify = process.argv.includes('--verify');
for (const [f, v] of Object.entries(files)) {
  const s = JSON.stringify(v), p = here('../data/' + f);
  if (verify) { if (readFileSync(p, 'utf8') !== s) { console.error(f + ' differs from its sources'); process.exit(1); } }
  else writeFileSync(p, s);
}
console.log('content ' + (verify ? 'verified' : 'built') + ': mukhtasar 6236, wajiz ' + wajiz.ayahs.filter(Boolean).length + ', surah info 114, quarters 240');

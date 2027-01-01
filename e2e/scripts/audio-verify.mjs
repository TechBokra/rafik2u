// Verifies candidate ayah-by-ayah recitation sources: reachability, MIME type, per-surah alignment
// (last ayah exists, ayah count+1 does not) and duration sanity on a few known ayahs.
// Runs in CI (GitHub runners have internet). No credentials. Results → audio-verify.json.
import { writeFileSync, readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';

const q = JSON.parse(readFileSync(new URL('../../packages/quran-text/data/quran-hafs.json', import.meta.url), 'utf8'));
const COUNTS = q.surahs.map(s => s.ayahs);
const pad = n => String(n).padStart(3, '0');
const file = (s, a) => `${pad(s)}${pad(a)}.mp3`;

const BASES = {
  qf: 'https://verses.quran.foundation/',
  qcom: 'https://verses.quran.com/',
  everyayah: 'https://everyayah.com/data/',
};
// Candidate folders per reciter (Egyptian reciters first). The first verified one wins.
const CANDIDATES = [
  { id: 'husary-muallim', name: 'محمود خليل الحصري — المعلّم', paths: ['qf:Husary/Muallim/mp3/', 'qcom:Husary/Muallim/mp3/', 'everyayah:Husary_Muallim_128kbps/'] },
  { id: 'husary', name: 'محمود خليل الحصري — مرتل', paths: ['qf:Husary/mp3/', 'qcom:Husary/mp3/', 'everyayah:Husary_128kbps/'] },
  { id: 'minshawi-murattal', name: 'محمد صديق المنشاوي — مرتل', paths: ['qf:Minshawi/Murattal/mp3/', 'qcom:Minshawi/Murattal/mp3/', 'everyayah:Minshawy_Murattal_128kbps/'] },
  { id: 'minshawi-teacher', name: 'المنشاوي — المعلّم مع الأطفال', paths: ['everyayah:Minshawy_Teacher_128kbps/'] },
  { id: 'abdulbasit-murattal', name: 'عبد الباسط عبد الصمد — مرتل', paths: ['qf:AbdulBaset/Murattal/mp3/', 'qcom:AbdulBaset/Murattal/mp3/', 'everyayah:Abdul_Basit_Murattal_192kbps/'] },
  { id: 'abdulbasit-mujawwad', name: 'عبد الباسط عبد الصمد — مجوّد', paths: ['qf:AbdulBaset/Mujawwad/mp3/', 'qcom:AbdulBaset/Mujawwad/mp3/', 'everyayah:Abdul_Basit_Mujawwad_128kbps/'] },
  { id: 'minshawi-mujawwad', name: 'المنشاوي — مجوّد', paths: ['qf:Minshawi/Mujawwad/mp3/', 'qcom:Minshawi/Mujawwad/mp3/', 'everyayah:Minshawy_Mujawwad_192kbps/'] },
  { id: 'tablawi', name: 'محمد الطبلاوي', paths: ['qf:Mohammad_al_Tablaway/mp3/', 'qcom:Mohammad_al_Tablaway/mp3/', 'everyayah:Mohammad_al_Tablaway_128kbps/'] },
  { id: 'banna', name: 'محمود علي البنا', paths: ['everyayah:mahmoud_ali_al_banna_32kbps/'] },
  { id: 'alafasy', name: 'مشاري العفاسي', paths: ['qf:Alafasy/mp3/', 'qcom:Alafasy/mp3/', 'everyayah:Alafasy_128kbps/'] },
];

async function head(url) {
  for (let i = 0; i < 3; i++) {
    try {
      const r = await fetch(url, { method: 'HEAD', redirect: 'follow' });
      return { status: r.status, type: r.headers.get('content-type'), len: Number(r.headers.get('content-length') || 0), final: r.url };
    } catch (e) { if (i === 2) return { status: 0, error: String(e) }; await new Promise(r => setTimeout(r, 500 * (i + 1))); }
  }
}
async function pool(items, n, fn) { const out = []; let i = 0; await Promise.all(Array.from({ length: n }, async () => { while (i < items.length) { const k = i++; out[k] = await fn(items[k]); } })); return out; }
const isAudio = h => h.status === 200 && /audio|mpeg|octet-stream/.test(h.type || '') && h.len > 1000;

function durationOf(url) {
  try { return Number(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', url], { timeout: 60000 }).toString().trim()); } catch { return null; }
}

const report = { checkedAt: new Date().toISOString(), reciters: [] };
for (const c of CANDIDATES) {
  const entry = { id: c.id, name: c.name, tried: [] };
  for (const p of c.paths) {
    const [b, rel] = p.split(':'); const base = BASES[b] + rel;
    const probe = await head(base + file(1, 1));
    const t = { base, probe };
    entry.tried.push(t);
    if (!isAudio(probe)) continue;
    // Alignment: every surah's last ayah exists, count+1 does not (114 × 2 requests).
    const checks = await pool(COUNTS.flatMap((n, i) => [[i + 1, n, true], [i + 1, n + 1, false]]), 12, async ([s, a, want]) => {
      const h = await head(base + file(s, a)); return { s, a, want, ok: want ? isAudio(h) : !isAudio(h), status: h.status };
    });
    const bad = checks.filter(x => !x.ok);
    // Duration sanity: 2:282 (longest ayah) ≫ 108:1 (short); 1:1 present.
    const d = { '1:1': durationOf(base + file(1, 1)), '108:1': durationOf(base + file(108, 1)), '2:282': durationOf(base + file(2, 282)) };
    const durOk = d['2:282'] && d['108:1'] && d['2:282'] > 45 && d['2:282'] > 5 * d['108:1'];
    Object.assign(t, { alignmentFailures: bad.slice(0, 10), alignmentFailureCount: bad.length, durations: d, durationSanity: !!durOk });
    if (bad.length === 0 && durOk) { entry.verified = { base, host: b }; break; }
  }
  report.reciters.push(entry);
  for (const t of entry.tried) console.log(`  tried ${t.base} status=${t.probe.status} type=${t.probe.type} len=${t.probe.len} alignFail=${t.alignmentFailureCount ?? '-'} dur=${JSON.stringify(t.durations ?? null)}`);
  console.log(`${entry.verified ? 'VERIFIED' : 'not verified'}  ${c.id}  ${entry.verified?.base ?? ''}`);
}
writeFileSync(new URL('../audio-verify.json', import.meta.url), JSON.stringify(report, null, 2));

// The app's catalogue must only use verified folders.
// Per-ayah folders only (a literal base). MP3Quran whole-surah files (base built from a folder name, with per-ayah
// timing) are a different kind of source: release-gated in audio.ts and listed here for the record, not probed as folders.
const audioSrc = readFileSync(new URL('../../packages/core/src/audio.ts', import.meta.url), 'utf8');
const catalog = [...audioSrc.matchAll(/base: '(https:[^']+\/)'\s*[,}]/g)].map(m => m[1]);
const timedHosts = [...new Set([...audioSrc.matchAll(/base: '(https:[^']+)'\s*\+/g)].map(m => m[1]))];
if (timedHosts.length) console.log('timed whole-surah sources (not folder-probed):', timedHosts);
const verified = new Set(report.reciters.map(r => r.verified?.base).filter(Boolean));
const missing = catalog.filter(b => !verified.has(b));
console.log(`catalogue: ${catalog.length} reciters, ${catalog.length - missing.length} verified`);
if (!catalog.length || missing.length) { console.error('UNVERIFIED catalogue entries:', missing); process.exit(1); }

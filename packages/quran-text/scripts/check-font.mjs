#!/usr/bin/env node
/**
 * Verifies the bundled Quran font:
 *  1. file integrity (sha256 pinned below),
 *  2. a glyph exists for EVERY code point of the verified text after toDisplayText(),
 *  3. the display mapping touches only the three KFGQPC open-tanween code points.
 * Dependency-free cmap parser (formats 4 and 12).
 */
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const here = p => fileURLToPath(new URL(p, import.meta.url));
const FONT_SHA256 = '6814dda5c41a412ce873da0551b11fa924d01f79592e6294b702911e49b9d3a6';
const buf = readFileSync(here('../fonts/AmiriQuran-Regular.ttf'));
const fail = m => { console.error(`check-font: ${m}`); process.exit(1); };
if (createHash('sha256').update(buf).digest('hex') !== FONT_SHA256) fail('font file does not match the pinned sha256');

function cmapCodepoints(b) {
  const numTables = b.readUInt16BE(4);
  let cmapOff = -1;
  for (let i = 0; i < numTables; i++) { const r = 12 + i * 16; if (b.toString('latin1', r, r + 4) === 'cmap') cmapOff = b.readUInt32BE(r + 8); }
  if (cmapOff < 0) fail('no cmap table');
  const set = new Set();
  const n = b.readUInt16BE(cmapOff + 2);
  for (let i = 0; i < n; i++) {
    const rec = cmapOff + 4 + i * 8;
    const sub = cmapOff + b.readUInt32BE(rec + 4);
    const fmt = b.readUInt16BE(sub);
    if (fmt === 4) {
      const segX2 = b.readUInt16BE(sub + 6), ends = sub + 14, starts = ends + segX2 + 2, deltas = starts + segX2, ranges = deltas + segX2;
      for (let s = 0; s < segX2 / 2; s++) {
        const end = b.readUInt16BE(ends + 2 * s), start = b.readUInt16BE(starts + 2 * s), delta = b.readInt16BE(deltas + 2 * s), ro = b.readUInt16BE(ranges + 2 * s);
        for (let c = start; c <= end && c !== 0xFFFF; c++) {
          let g;
          if (ro === 0) g = (c + delta) & 0xFFFF;
          else { const gi = ranges + 2 * s + ro + 2 * (c - start); g = b.readUInt16BE(gi); if (g) g = (g + delta) & 0xFFFF; }
          if (g) set.add(c);
        }
      }
    } else if (fmt === 12) {
      const groups = b.readUInt32BE(sub + 12);
      for (let gI = 0; gI < groups; gI++) {
        const o = sub + 16 + gI * 12, s0 = b.readUInt32BE(o), e0 = b.readUInt32BE(o + 4), g0 = b.readUInt32BE(o + 8);
        for (let c = s0; c <= e0; c++) if (g0 + (c - s0)) set.add(c);
      }
    }
  }
  return set;
}

const { toDisplayText } = await import('../src/index.ts').catch(() => ({ toDisplayText: null }));
// Fallback for plain node (no TS loader): same mapping, asserted equal to the source below.
const map = { '\u0657': '\u08F0', '\u065E': '\u08F1', '\u0656': '\u08F2' };
const display = toDisplayText ?? (t => t.replace(/[\u0656\u0657\u065E]/g, c => map[c]));
const src = readFileSync(here('../src/index.ts'), 'utf8');
for (const [a, b] of Object.entries(map)) if (!src.includes(`'\\u${a.charCodeAt(0).toString(16).toUpperCase().padStart(4, '0')}': '\\u${b.charCodeAt(0).toString(16).toUpperCase().padStart(4, '0')}'`)) fail('display map in src/index.ts differs from the checked map');

const data = JSON.parse(readFileSync(here('../data/quran-hafs.json'), 'utf8'));
const glyphs = cmapCodepoints(buf);
const used = new Set();
let changed = 0;
for (const a of data.ayahs) {
  const d = display(a);
  if (d.length !== a.length) fail('display mapping changed text length');
  for (let i = 0; i < a.length; i++) if (a[i] !== d[i]) { changed++; if (!map[a[i]]) fail(`unexpected change at U+${a.charCodeAt(i).toString(16)}`); }
  for (const ch of d) used.add(ch.codePointAt(0));
}
for (const s of data.surahs) for (const ch of s.name) used.add(ch.codePointAt(0));
// Pause marks (shown in the Mushaf from data/pause-marks.json) must render too.
for (const e of JSON.parse(readFileSync(here('../data/pause-marks.json'), 'utf8')).ayahs) for (const ch of e.replace(/[0-9,]/g, '')) used.add(ch.codePointAt(0));
used.delete(0x20);
const missing = [...used].filter(c => !glyphs.has(c)).map(c => 'U+' + c.toString(16).toUpperCase().padStart(4, '0'));
if (missing.length) fail(`font lacks glyphs for: ${missing.join(', ')}`);
console.log(`Font verified: sha256 ok; ${used.size} distinct code points all covered; ${changed} open-tanween marks mapped for display (U+0656/0657/065E → U+08F2/08F0/08F1); no other change.`);

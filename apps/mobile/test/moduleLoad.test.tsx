import { describe, expect, it } from 'vitest';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
// App.tsx loads the Quran data in its module body, which runs AFTER every imported module is evaluated, so no
// module may read Quran data at load time (a module-level getPage() crashed the Android app at startup, Jan 2027).
const CALL = /\b(getPage|getAyah|getSurah|surahs|juzOfAyahId|pageOfAyahId|firstPageOfSurah|juzPages)\(/;
const FN_DEF = /^(export\s+)?(const|let)\s+\w+\s*(:[^=]+)?=\s*(async\s*)?(\([^)]*\)|\w+)\s*(:[^=]+)?=>/;
function files(dir: string): string[] {
  return readdirSync(dir).flatMap(f => { const p = path.join(dir, f); return statSync(p).isDirectory() ? files(p) : /\.tsx?$/.test(f) ? [p] : []; });
}
describe('no Quran data access while modules load', () => {
  it('top-level statements do not call Quran data readers', () => {
    const root = path.resolve(__dirname, '..');
    const bad: string[] = [];
    for (const f of [...files(path.join(root, 'src')), path.join(root, 'App.tsx')]) {
      readFileSync(f, 'utf8').split('\n').forEach((line, i) => {
        if (!/^(export\s+)?(const|let|var)\s/.test(line) || !CALL.test(line)) return;
        if (FN_DEF.test(line) && !/\)\(\);?\s*$/.test(line)) return;
        bad.push(`${path.relative(root, f)}:${i + 1}`);
      });
    }
    expect(bad).toEqual([]);
  });
});

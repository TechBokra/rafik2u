// Listening inside the Mushaf (owner, 2 Jan 2027, as in Mahyay): «تلقين» with repeats and a silence, ⏭, and «تلاوة» that
// follows the recited ayah to the next page. Audio files are replaced by a 1 s silent mp3.
// Needs a build with audio open: VITE_RAFIQ_AUDIO_ACCESS=open npx vite build --outDir /tmp/web-open, served on BASE_URL.
// Usage: BASE_URL=http://127.0.0.1:4174 CHROME_PATH=… node e2e/browser/mushaf-listen.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import { chromium } from 'playwright';
const mp3 = readFileSync(new URL('./fixtures/silence-1s.mp3', import.meta.url));
const b = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined, args: ['--autoplay-policy=no-user-gesture-required'] });
const p = await (await b.newContext({ locale: 'ar-EG' })).newPage();
const urls = [];
await p.route(/\.mp3(\?|$)/, r => { urls.push(r.request().url()); return r.fulfill({ body: mp3, contentType: 'audio/mpeg' }); });
await p.goto((process.env.BASE_URL ?? 'http://127.0.0.1:4174') + '/'); await p.getByTestId('ob-free').click();
await p.getByRole('button', { name: 'المصحف', exact: true }).click();
await p.getByTestId('mushaf-listen').waitFor();
// teach: 2 repeats with pause, one page
await p.getByTestId('listen-teach').click(); await p.getByTestId('listen-repeat-3').click();
await p.getByTestId('listen-range-page').click();
await p.getByTestId('listen-page').click();
await p.getByTestId('listen-now').waitFor();
await p.getByTestId('listen-silence').waitFor({ timeout: 15000 });
console.log('now:', await p.getByTestId('listen-now').innerText());
await p.getByTestId('listen-next').click();
await p.waitForFunction(() => /الآية ٢/.test(document.querySelector('[data-testid=listen-now]')?.textContent ?? ''));
console.log('after next:', await p.getByTestId('listen-now').innerText());
await p.getByTestId('listen-stop').click();
// recite continuous from the last ayah of page 582 → follows to next page
await p.getByTestId('listen-recite').click(); await p.getByTestId('listen-range-continue').click();
const last = await p.locator('[data-testid^=ayah-]').last().getAttribute('data-testid');
await p.getByTestId(last).click(); await p.getByTestId('ayah-play').click();
await p.waitForFunction(() => document.querySelector('.rq-mushaf__foot')?.textContent?.trim() === '٥٨٣', null, { timeout: 30000 });
console.log('page followed to 583; playing:', await p.getByTestId('listen-now').innerText());
assert.ok(await p.locator('.rq-mushaf .ayah.on').count() === 1);
console.log('PASS mushaf listening; audio urls sample', urls.slice(0, 2));
await b.close();

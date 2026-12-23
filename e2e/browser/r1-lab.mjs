// Research track R1: the hidden lab at #r1 renders on its own, hides the text, and is never loaded by the app.
// Does not download the recognition model (≈100 MB); that is measured by hand on real phones.
// Usage: BASE_URL=http://127.0.0.1:4173 node e2e/browser/r1-lab.mjs
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
const BASE = process.env.BASE_URL ?? 'http://127.0.0.1:4173';
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined, args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'] });
const page = await browser.newPage();
const seen = []; page.on('request', r => seen.push(r.url()));
await page.goto(BASE + '/', { waitUntil: 'networkidle' });
assert.ok(!seen.some(u => /\/Lab-|\/worker-|ort-wasm/.test(u)), 'the app must not load the R1 lab, worker or ONNX runtime');
console.log('✔ app does not load R1 code');
await page.goto(BASE + '/#r1'); await page.reload({ waitUntil: 'networkidle' });
await page.getByTestId('r1-lab').waitFor({ timeout: 20000 });
assert.equal(await page.locator('.rq-tabs').count(), 0, 'lab has no learner tabs');
const text = await page.getByTestId('r1-text').innerText();
assert.ok(text.includes('﹏') && !/[\u0621-\u064A]/.test(text), 'passage text is hidden before reciting');
assert.ok(await page.getByTestId('r1-load').isVisible());
assert.match(await page.locator('[data-testid="r1-lab"]').innerText(), /لا يُرفع/);
console.log('✔ lab renders at #r1 with the text hidden and the privacy notice');
await page.getByTestId('r1-surah').selectOption('1');
assert.equal((await page.getByTestId('r1-text').innerText()).split('﹏﹏').length - 1, 17, 'al-Fatiha 1–5 has 17 hidden words');
console.log('✔ passage picker updates the hidden word count');
await browser.close();

// Web admin dashboard (0.7.2) in demo mode: every page renders, the store listing fits Play's limits,
// the content list is complete, and settings cannot be saved without a database.
// Usage: ADMIN_URL=http://127.0.0.1:4175 CHROME_PATH=… node e2e/browser/admin-dashboard.mjs
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
const URL = process.env.ADMIN_URL ?? 'http://127.0.0.1:4175';
const b = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
const p = await (await b.newContext({ locale: 'ar-EG', viewport: { width: 1280, height: 900 } })).newPage();
const errors = []; p.on('pageerror', e => errors.push(String(e)));
await p.goto(URL + '/');
await p.getByRole('button', { name: /مشرف/ }).first().click();
for (const id of ['overview', 'users', 'settings', 'content', 'audio', 'play', 'security']) { await p.getByTestId('admin-nav-' + id).click(); await p.locator('main').first().waitFor(); }
await p.getByTestId('admin-nav-play').click();
const lim = { title: 30, short: 80, full: 4000 };
for (const k of Object.keys(lim)) { const t = await p.getByTestId('play-len-' + k).innerText(); const n = Number(t.split('/')[0].trim().replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d))); assert.ok(n > 0 && n <= lim[k], k + ' ' + t); }
await p.getByTestId('admin-nav-content').click();
assert.ok(await p.getByTestId('content-inspiration').locator('li').count() >= 60);
await p.getByTestId('admin-nav-settings').click();
assert.equal(await p.getByTestId('cfg-save').isDisabled(), true, 'demo mode cannot save');
await p.getByTestId('admin-nav-audio').click();
assert.match(await p.locator('main').innerText(), /MP3Quran[\s\S]*معتمدة للإصدار/);
assert.deepEqual(errors, []);
console.log('PASS: admin dashboard pages, Play listing within limits, inspiration list, settings guarded, MP3Quran approved');
await b.close();

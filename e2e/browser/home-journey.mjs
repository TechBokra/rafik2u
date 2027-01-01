// Omar 0.7 requests on the web: the hadith and page buttons on the home screen, no Tajweed section,
// and «تخصيص رحلة جديدة» in More with its final confirmation.
// Usage: BASE_URL=http://127.0.0.1:4173 node e2e/browser/home-journey.mjs
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
const BASE = process.env.BASE_URL ?? 'http://127.0.0.1:4173';
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
const p = await (await browser.newContext({ locale: 'ar-EG' })).newPage();
await p.goto(BASE + '/');
await p.getByTestId('ob-free').click();
await p.getByRole('button', { name: 'اليوم', exact: true }).click();
assert.match(await p.getByTestId('home-hadith').innerText(), /خيركم من تعلّم القرآن وعلّمه[\s\S]*البخاري/);
for (const id of ['mushaf', 'hifz', 'quiz', 'progress', 'journey', 'more']) assert.ok(await p.getByTestId('home-link-' + id).isVisible(), id);
await p.getByTestId('home-link-mushaf').click();
await p.getByText(/^صفحة .* · سورة /).first().waitFor();
console.log('PASS: hadith and one button per page on the home screen');
await p.getByRole('button', { name: 'المزيد', exact: true }).click();
assert.equal(await p.getByText('التجويد', { exact: true }).count(), 0, 'no Tajweed section');
await p.getByText('تخصيص رحلة جديدة', { exact: true }).click();
await p.getByRole('button', { name: 'التالي', exact: true }).click();
await p.getByTestId('ob-next').click();
await p.getByText('هل أنت واثق من تغيير طريقة الحفظ؟').waitFor();
await p.getByTestId('journey-cancel').click();
assert.equal(await p.evaluate(() => JSON.parse(localStorage.getItem('rafiq.guest.v1') ?? '{}').plan ?? null), null, 'cancel saves nothing');
await p.getByText('تخصيص رحلة جديدة', { exact: true }).click();
await p.getByRole('button', { name: 'التالي', exact: true }).click();
await p.getByTestId('ob-next').click();
await p.getByTestId('journey-confirm').click();
await p.waitForFunction(() => !!JSON.parse(localStorage.getItem('rafiq.guest.v1') ?? '{}').plan);
console.log('PASS: no Tajweed; new journey asks for confirmation, cancel keeps everything, confirm saves a plan');
await browser.close();

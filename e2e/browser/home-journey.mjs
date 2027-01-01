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
assert.match(await p.getByTestId('home-resume').innerText(), /استكمل القراءة[\s\S]*صفحة ٥٨٢ من ٦٠٤/);
await p.getByTestId('home-link-mushaf').click();
await p.getByTestId('mushaf-page').waitFor();
console.log('PASS: hadith, one button per page, and «استكمل القراءة» on the home screen');
// Mushaf (Omar 0.7 item 10): index, header, quarters, ayah panel, highlight, bookmark, continuous text, keyboard paging.
await p.getByTestId('mushaf-index').click();
await p.getByTestId('index-juz').click();
await p.getByTestId('index-juz-2').click();
assert.match(await p.getByTestId('mushaf-juz').innerText(), /الجزء ٢ · الحزب ٣/);
assert.equal(await p.getByTestId('mushaf-quarter').count(), 1);
await p.getByTestId('mushaf-index').click();
await p.getByTestId('index-surah-1').click();
await p.getByTestId('ayah-1-2').click();
await p.getByTestId('ayah-tafsir').click();
await p.getByTestId('tafsir-text').filter({ hasText: /[\u0621-\u064A][^]{40,}/ }).waitFor();
assert.match(await p.getByTestId('ayah-panel').locator('..').innerText(), /مركز تفسير/);
await p.getByTestId('tafsir-wajiz').click();
await p.getByText(/الواحدي/).first().waitFor();
await p.getByTestId('ayah-about').click();
assert.match(await p.getByTestId('surah-about').innerText(), /مكية[\s\S]*مقصد السورة/);
await p.getByTestId('ayah-highlight').click();
await p.getByTestId('mushaf-bookmark').click();
await p.reload(); await p.getByTestId('home-link-mushaf').click(); await p.getByTestId('mushaf-page').waitFor();
assert.match(await p.getByTestId('ayah-1-2').getAttribute('class'), /\bhl\b/, 'highlight persists');
assert.match(await p.getByTestId('mushaf-bookmark').innerText(), /العلامة هنا/);
await p.keyboard.press('ArrowLeft');
await p.getByTestId('ayah-2-1').waitFor();
await p.getByTestId('mushaf-mode').click();
await p.getByTestId('ayah-2-286').waitFor();
await p.getByTestId('mushaf-mode').click();
// «الاستماع»: MP3Quran catalogue (mocked here), search by name; guests on the dev site see the audio notice instead.
await p.route('https://www.mp3quran.net/api/v3/reciters**', r => r.fulfill({ json: { reciters: [
  { id: 1, name: 'محمد صديق المنشاوي', moshaf: [{ id: 11, name: 'حفص عن عاصم - مرتل', server: 'https://server10.mp3quran.net/minsh/', surah_list: '1,112,114' }] },
  { id: 2, name: 'محمود خليل الحصري', moshaf: [{ id: 21, name: 'حفص عن عاصم - مرتل', server: 'https://server13.mp3quran.net/husr/', surah_list: '1,2' }] }] } }));
await p.getByRole('button', { name: 'الاستماع', exact: true }).click();
if (await p.getByTestId('audio-restricted').count()) console.log('(audio restricted for guests: listening list not shown)');
else {
  await p.getByTestId('listen-search').fill('المنشاوى');
  await p.getByTestId('listen-reciter-1').click();
  assert.equal(await p.getByTestId('listen-reciter-2').count(), 0);
  await p.getByTestId('listen-surah-112').waitFor();
  console.log('PASS: listening section lists reciters, search by name, surahs of the chosen recitation');
}
console.log('PASS: Mushaf index by surah and juz, hizb header, tafsir (al-Mukhtasar, al-Wajiz), about the surah, highlight and bookmark persist, arrow paging, continuous text');
await p.getByRole('button', { name: 'المزيد', exact: true }).click();
assert.equal(await p.getByText('التجويد', { exact: true }).count(), 0, 'no Tajweed section');
await p.getByText('تخصيص رحلة جديدة', { exact: true }).click();
await p.getByRole('button', { name: 'التالي', exact: true }).click();
await p.getByTestId('ob-next').click();
await p.getByText('هل أنت واثق من تغيير طريقة الحفظ؟').waitFor();
await p.getByTestId('journey-cancel').click();
assert.equal(await p.evaluate(() => JSON.parse(localStorage.getItem('rafiq.guest.v1') ?? '{}').plan ?? null), null, 'cancel saves nothing');
await p.getByText('تخصيص رحلة جديدة', { exact: true }).click();
// Plan choices (Omar item 10, from Mahyay): expected finish in Gregorian and Hijri, missed-day rule, a specific juz.
assert.match(await p.getByTestId('plan-finish').innerText(), /موعد الإتمام المتوقع: .*[٠-٩]{4} — .*هـ/);
await p.getByTestId('catchup-spread').check();
await p.getByTestId('goal-juz').selectOption('2');
assert.match(await p.getByTestId('plan-finish').innerText(), /المتبقي ٢٠ صفحة/);
await p.getByRole('button', { name: 'التالي', exact: true }).click();
await p.getByTestId('ob-next').click();
await p.getByTestId('journey-confirm').click();
await p.waitForFunction(() => JSON.parse(localStorage.getItem('rafiq.guest.v1') ?? '{}').plan?.catchUp === 'spread');
assert.deepEqual(await p.evaluate(() => JSON.parse(localStorage.getItem('rafiq.guest.v1')).plan.scope), { fromPage: 22, toPage: 41 });
console.log('PASS: no Tajweed; new journey asks for confirmation, cancel keeps everything, confirm saves a plan');
await browser.close();

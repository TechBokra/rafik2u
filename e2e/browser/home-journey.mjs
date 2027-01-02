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
// Owner, 2 Jan 2027: today's text (al-Qamar 17 / «اقرأ وارتقِ» / «خيركم») is the first thing, with the date.
assert.match(await p.getByTestId('home-hadith').innerText(), /﴿[^﴾]{20,}﴾[\s\S]*سورة القمر · ١٧|اقرأ وارتقِ[\s\S]*الترمذي|خيركم من تعلّم القرآن وعلّمه[\s\S]*البخاري/);
assert.equal(await p.locator('main > *').first().getAttribute('data-testid'), 'home-banner', 'the daily text comes first');
const dateText = await p.getByTestId('home-date').innerText();
assert.match(dateText, /هـ · [٠-٩]+ [^\s]+ [٠-٩]{4}/);
for (const id of ['mushaf', 'hifz', 'quiz', 'progress', 'journey', 'more']) assert.ok(await p.getByTestId('home-link-' + id).isVisible(), id);
assert.match(await p.getByTestId('home-resume').innerText(), /استكمل القراءة[\s\S]*صفحة ٥٨٢ من ٦٠٤/);
await p.getByTestId('home-link-mushaf').click();
await p.getByTestId('mushaf-page').waitFor();
console.log('PASS: daily text first, Hijri and Gregorian date, one button per page, and «استكمل القراءة» on the home screen');
// Hijri ±1 day (Mahyay): More → التاريخ الهجري.
await p.getByRole('button', { name: 'المزيد', exact: true }).click();
await p.getByText('التاريخ الهجري', { exact: true }).click();
const before = await p.getByTestId('hijri-preview').innerText();
await p.getByTestId('hijri-1').click();
const after = await p.getByTestId('hijri-preview').innerText();
assert.notEqual(after, before);
await p.getByRole('button', { name: 'اليوم', exact: true }).click();
assert.ok((await p.getByTestId('home-date').innerText()).includes(after.replace(/^اليوم: [^ ]+ /, '')), 'home date follows the setting');
await p.getByRole('button', { name: 'المزيد', exact: true }).click(); await p.getByText('التاريخ الهجري', { exact: true }).click(); await p.getByTestId('hijri-0').click();
await p.getByRole('button', { name: 'اليوم', exact: true }).click();
console.log('PASS: Hijri date can be moved one day and the home date follows');
await p.getByTestId('home-link-mushaf').click(); await p.getByTestId('mushaf-page').waitFor();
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
// Owner, 2 Jan 2027: the three goals are shown from the start.
for (const g of ['start', 'continue', 'revise']) await p.getByTestId('goal-' + g).waitFor();
await p.getByTestId('goal-start').click();
await p.getByTestId('ob-plan-next').click();
await p.getByTestId('ob-next').click();
await p.getByText('هل أنت واثق من تغيير طريقة الحفظ؟').waitFor();
await p.getByTestId('journey-cancel').click();
assert.equal(await p.evaluate(() => JSON.parse(localStorage.getItem('rafiq.guest.v1') ?? '{}').plan ?? null), null, 'cancel saves nothing');
await p.getByText('تخصيص رحلة جديدة', { exact: true }).click();
await p.getByTestId('goal-start').click();
// Plan choices (Omar item 10, from Mahyay): expected finish in Gregorian and Hijri, missed-day rule, chosen juz.
assert.match(await p.getByTestId('plan-finish').innerText(), /موعد الإتمام المتوقع: .*[٠-٩]{4} — .*هـ/);
await p.getByTestId('catchup-spread').check();
await p.getByTestId('scope-juzs').click();
assert.equal(await p.getByTestId('ob-plan-next').isDisabled(), true, 'a juz must be chosen');
await p.getByTestId('scope-juz-2').click();
assert.match(await p.getByTestId('plan-finish').innerText(), /المتبقي ٢٠ صفحة/);
await p.getByTestId('ob-plan-next').click();
await p.getByTestId('ob-next').click();
await p.getByTestId('journey-confirm').click();
await p.waitForFunction(() => JSON.parse(localStorage.getItem('rafiq.guest.v1') ?? '{}').plan?.catchUp === 'spread');
let plan = await p.evaluate(() => JSON.parse(localStorage.getItem('rafiq.guest.v1')).plan);
assert.deepEqual(plan.scope, { fromPage: 22, toPage: 41 }); assert.deepEqual(plan.juzs, [2]); assert.equal(plan.mode, 'memorize');
// Chosen surahs.
await p.getByRole('button', { name: 'المزيد', exact: true }).click();
await p.getByText('تخصيص رحلة جديدة', { exact: true }).click();
await p.getByTestId('goal-start').click();
await p.getByTestId('scope-surahs').click();
await p.getByTestId('scope-search').fill('الكهف'); await p.getByTestId('scope-surah-18').check();
await p.getByTestId('scope-search').fill('يس'); await p.getByTestId('scope-surah-36').check();
await p.getByTestId('ob-plan-next').click(); await p.getByTestId('ob-next').click(); await p.getByTestId('journey-confirm').click();
await p.waitForFunction(() => (JSON.parse(localStorage.getItem('rafiq.guest.v1') ?? '{}').plan?.surahs ?? []).join() === '18,36');
// تعهّد: whole Quran by default, a juz a day, the round length shown; the scope is declared memorized and reviews start.
await p.getByRole('button', { name: 'المزيد', exact: true }).click();
await p.getByText('تخصيص رحلة جديدة', { exact: true }).click();
await p.getByTestId('goal-revise').click();
assert.match(await p.getByTestId('revise-round').innerText(), /تراجع ٦٠٤ صفحة، فتتمّ الدورة كل ٣١ يومًا/);
await p.getByTestId('ob-plan-next').click(); await p.getByTestId('ob-next').click(); await p.getByTestId('journey-confirm').click();
await p.waitForFunction(() => JSON.parse(localStorage.getItem('rafiq.guest.v1') ?? '{}').plan?.mode === 'revise');
const g = await p.evaluate(() => JSON.parse(localStorage.getItem('rafiq.guest.v1')));
assert.equal(g.plan.revisePagesPerDay, 20); assert.equal(g.memorizedInventory.bits, '1'.repeat(6236)); assert.ok(g.exactLedger, 'exact ward active');
await p.getByRole('button', { name: 'اليوم', exact: true }).click();
await p.getByTestId('ward-start-review').waitFor();
assert.match(await p.getByTestId('ward-counts').innerText(), /مراجعة: (١٩٨|٢٠٠|١٩٩|٢٠[٠-٩]|١٩[٠-٩]) آية/);
console.log('PASS: three goals from the start; chosen juz, chosen surahs; تعهّد plan declares the scope and offers about a juz of review a day');
console.log('PASS: no Tajweed; new journey asks for confirmation, cancel keeps everything, confirm saves a plan');
// The quiz (owner, 2 Jan 2027: the app's distinguishing feature): levels, quick choices, ordering, review of mistakes, history.
await p.getByRole('button', { name: 'اختبرني', exact: true }).click().catch(async () => { await p.getByTestId('home-link-quiz').click(); });
await p.getByTestId('quiz-kind-exam').click();
await p.getByTestId('quiz-level-easy').click();
await p.getByRole('button', { name: 'من سورة', exact: true }).click();
await p.locator('select').filter({ hasText: 'الملك' }).selectOption('67');
await p.getByTestId('exam-size-5').click();
const seen = new Set();
async function answerAll() {
  for (let i = 0; i < 12; i++) {
    const title = await p.locator('.rq-card h2, .rq-card h3').filter({ hasText: /سؤال [٠-٩]+ من/ }).first().innerText();
    seen.add(title.split('— ')[1]);
    if (await p.getByTestId('quiz-choice-0').count()) await p.getByTestId('quiz-choice-0').click();
    else if (await p.locator('[data-testid^=quiz-order-]').count()) { for (const b of await p.locator('[data-testid^=quiz-order-]').all()) if (await b.isEnabled()) await b.click(); }
    else await p.locator('[data-testid^=quiz-option-]').first().click();
    await p.getByTestId('quiz-result').waitFor();
    const next = p.getByTestId('quiz-next'); const last = (await next.innerText()).includes('عرض النتيجة'); await next.click();
    if (last) return;
  }
}
await p.getByTestId('quiz-start').click();
await answerAll();
await p.getByTestId('exam-percent').waitFor();
assert.match(await p.getByTestId('exam-grade').innerText(), /ممتاز|جيد جدًا|جيد|يحتاج مراجعة/);
assert.ok(seen.size >= 3, 'easy level mixes quick question types: ' + [...seen].join(', '));
for (const t of seen) assert.ok(/الكلمة التالية|اختر الآية التالية|رتّب الآيات|من أي سورة/.test(t), t);
await p.getByTestId('exam-history').waitFor();
if (await p.getByTestId('exam-retry-wrong').count()) {
  const n = await p.getByTestId('exam-review').locator('.rq-task').count();
  await p.getByTestId('exam-retry-wrong').click();
  await p.getByText(new RegExp('سؤال ١ من ' + ['', '١','٢','٣','٤','٥'][n])).first().waitFor();
  await answerAll(); await p.getByTestId('exam-percent').waitFor();
}
assert.match(await p.getByTestId('exam-history').innerText(), /سجل اختباراتك[\s\S]*آخر نتيجة/);
console.log('PASS: quiz levels (easy = quick choices and ordering), grade, review of mistakes and «أعد الأخطاء فقط», exam history — types seen: ' + [...seen].join('، '));
await browser.close();

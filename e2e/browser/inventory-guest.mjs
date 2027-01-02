// Local demo-only UI regression: never contacts hosted Firebase.
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';
const URL = 'http://127.0.0.1:4173';
const out = new globalThis.URL('./artifacts/',import.meta.url);
mkdirSync(out,{recursive:true});
const browser=await chromium.launch({args:['--use-fake-ui-for-media-stream','--use-fake-device-for-media-stream','--autoplay-policy=no-user-gesture-required']});
const ctx=await browser.newContext({locale:'ar-EG',permissions:['microphone']});
const count=async(p,n)=>p.getByRole('heading',{name:n+' من ٦٢٣٦ آية'}).waitFor({timeout:12000});
const open=async(p)=>{
  await p.goto(URL);
  await p.getByRole('button',{name:'الحفظ',exact:true}).click();
  await p.getByTestId('coverage-save').waitFor();
};
const prepare=async(p,from,to)=>{
  await p.getByLabel('السورة',{exact:true}).selectOption('2');
  await p.getByTestId('coverage-from').fill(from);
  await p.getByTestId('coverage-to').fill(to);
  await p.getByTestId('coverage-add-range').click();
};
const save=async p=>{await p.getByTestId('coverage-save').click();await p.getByText(/تم حفظ .* آية/).waitFor({timeout:12000});};
try {
  const a=await ctx.newPage();
  const errors=[]; a.on('pageerror',e=>errors.push(String(e)));
  await a.goto(URL);
  await a.getByTestId('ob-free').click();
  await a.getByTestId('coverage-save').waitFor();
  await a.getByLabel('السورة',{exact:true}).selectOption('2');
  await a.getByRole('button',{name:'اختيار الآيات من المصحف',exact:true}).click();
  await a.getByRole('button',{name:'اختيار الآية ١',exact:true}).click();
  await a.getByRole('button',{name:'اختيار الآية ٥',exact:true}).click();
  assert.equal(await a.getByTestId('coverage-from').inputValue(),'1');
  assert.equal(await a.getByTestId('coverage-to').inputValue(),'5');
  await a.getByRole('button',{name:'إغلاق المصحف',exact:true}).click();
  await a.getByTestId('coverage-add-range').click(); await save(a); await count(a,'٥');
  const b=await ctx.newPage();await open(b);await count(b,'٥');
  await prepare(a,'١٧','٢٤');await prepare(b,'30','31');
  await Promise.all([save(a),save(b)]);
  await open(a);await count(a,'١٥');
  await a.getByLabel('السورة',{exact:true}).selectOption('2');
  assert.equal(await a.getByRole('button',{name:'سمّع',exact:true}).count(),3);
  const data=await a.evaluate(()=>JSON.parse(localStorage.getItem('rafiq.guest.v1')));
  assert.equal(data.plan,null); assert.deepEqual(data.days,[]); assert.deepEqual(data.sessions,[]);
  const bits=data.memorizedInventory.bits;
  const ids=Array.from({length:31},(_,i)=>i+1);
  for(const n of ids) assert.equal(bits[7+n-1],n<=5||(n>=17&&n<=24)||(n>=30&&n<=31)?'1':'0');
  console.log('PASS: no plan, Arabic number inputs, disjoint ranges, concurrent tabs, reload, no fake daily completion');
  await a.getByRole('button',{name:'سمّع',exact:true}).first().click();
  await a.getByTestId('coverage-reveal-next').click();
  await a.getByText(/باقي المقطع مخفي/).waitFor();
  await a.getByRole('button',{name:'أظهر الآيات',exact:true}).click();
  // 0.6 gradual hiding: more words covered at each step, the first word kept until the last level.
  assert.equal(await a.locator('.rq-passage').first().innerText().then(t=>t.includes('﹏﹏')),false);
  await a.getByTestId('hide-more').click();await a.getByTestId('hide-more').click();
  await a.getByText('إخفاء تدريجي: إخفاء النصف الأخير').waitFor();
  await a.getByTestId('similar-card').waitFor(); // 0.7: QUL mutashabihat/similar ayahs after reveal
  assert.ok((await a.locator('.rq-passage').first().innerText()).includes('﹏﹏'));
  await a.getByTestId('hide-less').click();await a.getByTestId('hide-less').click();
  await a.getByRole('button',{name:'أخفِ الآيات',exact:true}).click();
  await a.getByTestId('rec-start').click();
  await a.getByTestId('rec-stop').waitFor();
  await a.waitForTimeout(3500); await a.getByTestId('rec-stop').click();
  await a.getByTestId('rec-status').filter({hasText:'سُجّلت تلاوتك'}).waitFor({timeout:10000});
  await a.getByTestId('rec-play').click();
  await a.getByTestId('rec-status').filter({hasText:'يُشغَّل تسجيلك'}).waitFor({timeout:10000});
  await a.getByTestId('rec-delete').click();
  await a.getByTestId('rec-status').filter({hasText:'حُذف التسجيل'}).waitFor();
  await a.screenshot({path:new globalThis.URL('inventory-practice.png',out).pathname,fullPage:true});
  console.log('PASS: hide/reveal, fake microphone record, playback and deletion');
  await a.getByRole('button',{name:'تقدّمي',exact:true}).click();
  await a.getByText('المحفوظ حسب السورة',{exact:true}).waitFor();
  await a.getByRole('button',{name:'محفوظي والتسميع',exact:true}).click();
  await a.getByTestId('coverage-practice').waitFor();
  await a.getByRole('button',{name:'اليوم',exact:true}).click();
  await a.getByTestId('ward-activate').click();await a.getByTestId('ward-start-review').waitFor();
  await a.getByTestId('ward-start-review').click();
  await a.getByTestId('ward-rate-good').click();
  await a.getByText('تم حفظ نتيجة المقطع. بارك الله فيك.').waitFor();
  const exact=await a.evaluate(()=>JSON.parse(localStorage.getItem('rafiq.guest.v1')));
  assert.equal(exact.v,3);assert.equal(exact.exactReceipts.length,1);
  const reviewed=exact.exactLedger.reviewed.match(/.{5}/g);
  assert.equal(reviewed.filter(x=>x!=='00000').length,5);
  await a.reload();await a.getByTestId('ward-start-review').waitFor();
  assert.match(await a.getByTestId('ward-counts').innerText(),/مراجعة: ١٠ آية/);
  console.log('PASS: review-only daily ward, exact result persisted, reload excludes completed ayahs');
  await a.getByRole('button',{name:'المزيد',exact:true}).click();
  await a.getByText('هدف الحفظ',{exact:true}).click();
  await a.getByTestId('scope-surahs').click();await a.getByTestId('scope-search').fill('البقرة');await a.getByTestId('scope-surah-2').check();
  await a.getByRole('button',{name:'حفظ',exact:true}).click();
  await a.getByText(/تم الحفظ/).waitFor();
  await a.getByRole('button',{name:'اليوم',exact:true}).click();
  await a.getByTestId('ward-start-new').click();
  // Experimental live text (Omar item 5): offered while the ayahs are hidden; the recogniser is probed only on press.
  assert.equal(await a.getByTestId('live-card').count(),0); await a.getByRole('button',{name:'أخفِ الآيات'}).click();
  await a.getByTestId('live-card').waitFor(); await a.getByTestId('live-start').waitFor();
  // Omar 0.7: a mandatory «did you finish?» question; a wrong ayah list is refused, then «finished all» is recorded.
  assert.equal(await a.getByTestId('ward-save-new').isDisabled(),true);
  await a.getByTestId('ward-done-some').click();await a.getByTestId('ward-left').fill('٩٩');
  await a.getByRole('alert').filter({hasText:'الآيات يجب أن تكون بين'}).waitFor();
  await a.getByTestId('ward-done-all').click();
  await a.getByTestId('ward-save-new').click();
  await a.getByText('تم حفظ نتيجة المقطع. بارك الله فيك.').waitFor();
  const learned=await a.evaluate(()=>JSON.parse(localStorage.getItem('rafiq.guest.v1')).exactLedger.learned.match(/.{4}/g));
  assert.equal(learned.filter(x=>x!=='0000').length,5);
  for (let i=0;i<5;i++) assert.equal(learned[7+i],'0000');
  for (let i=5;i<10;i++) assert.notEqual(learned[7+i],'0000');
  assert.match(await a.getByTestId('ward-counts').innerText(),/جديد: ٠ آية/);
  // 0.6: memorize → test now (a short exam limited to the segment just saved).
  await a.getByTestId('ward-test-now').click();
  await a.getByText(/سؤال ١ من [١-٥]/).first().waitFor();
  await a.getByRole('button',{name:'اليوم',exact:true}).click();
  console.log('PASS: optional goal after review-only start, gap-safe new memorization, same-day cap');
  const fresh=await browser.newContext({locale:'ar-EG'});
  const p=await fresh.newPage();await p.goto(URL);await p.getByTestId('ob-free').click();
  await p.getByRole('button',{name:'أحفظ القرآن كاملًا',exact:true}).click();
  await save(p);await count(p,'٦٢٣٦');
  const full=await p.evaluate(()=>JSON.parse(localStorage.getItem('rafiq.guest.v1')));
  assert.equal(full.memorizedInventory.bits,'1'.repeat(6236));assert.deepEqual(full.days,[]);assert.deepEqual(full.sessions,[]);assert.equal(full.plan,null);
  assert.deepEqual(errors,[]);
  console.log('PASS: full Quran declaration is not mastery, a plan, or completed reviews');
  await fresh.close();
  const quizCtx=await browser.newContext({locale:'ar-EG'});
  const q=await quizCtx.newPage(); const qLogs=[]; q.on('console',m=>qLogs.push(m.type()+': '+m.text().slice(0,200))); q.on('pageerror',e=>qLogs.push('pageerror: '+String(e).slice(0,300)));
  await q.goto(URL);await q.getByTestId('ob-free').click();
  await q.getByLabel('السورة',{exact:true}).selectOption('112');
  await q.getByTestId('coverage-from').fill('1');await q.getByTestId('coverage-to').fill('1');
  await q.getByTestId('coverage-add-range').click();await save(q);
  const beforeQuiz=await q.evaluate(()=>localStorage.getItem('rafiq.guest.v1'));
  await q.getByRole('button',{name:'اختبر نفسك',exact:true}).click();
  await q.getByTestId('quiz-kind-practice').click();
  await q.getByTestId('quiz-start').click();
  await q.getByTestId('quiz-opening').waitFor();
  // Omar 0.7: no surah name or ayah number while the question is open.
  assert.equal(await q.getByTestId('quiz-ref').count(),0);
  await q.getByTestId('quiz-answer').fill('قل الله أحد');await q.getByTestId('quiz-submit').click();
  await q.getByTestId('quiz-result').filter({hasText:'راجع الاختلافات'}).waitFor();
  await q.getByTestId('quiz-ref').filter({hasText:'الإخلاص'}).waitFor();
  await q.getByRole('button',{name:'أعد المحاولة',exact:true}).click();
  await q.getByTestId('quiz-answer').fill('قل هو الله احد');await q.getByTestId('quiz-submit').click();
  await q.getByTestId('quiz-result').filter({hasText:'مطابقة نصية'}).waitFor();
  await q.getByRole('button',{name:'تغيير نوع الاختبار',exact:true}).click();
  await q.getByTestId('quiz-mode-next').click();await q.getByTestId('quiz-start').click();
  await q.getByText(/لا يوجد سؤال مناسب/).waitFor();
  await q.getByTestId('quiz-mode-missing').click();await q.getByTestId('quiz-start').click();
  await q.getByText('اكتب الكلمة الناقصة.',{exact:true}).waitFor();
  await q.getByTestId('quiz-answer').fill('اختبار');await q.getByTestId('quiz-submit').click();
  await q.getByTestId('quiz-result').filter({hasText:'راجع الاختلافات'}).waitFor();
  // 0.6: comprehensive exam (fixed length, mixed types); a one-ayah scope yields one question.
  await q.getByRole('button',{name:'تغيير نوع الاختبار',exact:true}).click();
  await q.getByTestId('quiz-kind-exam').click();await q.getByTestId('quiz-level-master').click();await q.getByTestId('exam-size-5').click();await q.getByTestId('quiz-start').click();
  await q.getByText('سؤال ١ من ١',{exact:false}).waitFor();
  if(await q.getByTestId('quiz-option-112').count())await q.getByTestId('quiz-option-112').click();
  else{await q.getByTestId('quiz-answer').fill('قل هو الله احد');await q.getByTestId('quiz-submit').click();}
  await q.getByTestId('quiz-next').click();
  await q.getByTestId('exam-score').filter({hasText:'من ١'}).waitFor();
  assert.match(await q.getByTestId('exam-percent').innerText(),/^(١٠٠|٠)٪$/);   // Omar 0.7: result as a percentage
  assert.equal(await q.evaluate(()=>localStorage.getItem('rafiq.guest.v1')),beforeQuiz);
  console.log('PASS: written quiz correction, accepted keyboard variants, missing word, gap-safe adjacency, no saved progress changes');
  await q.screenshot({path:new globalThis.URL('inventory-quiz.png',out).pathname,fullPage:true});
  // 0.7: missed ayahs appear on Today; a khatma gives a daily page portion and records reading.
  await q.getByRole('button',{name:'اليوم',exact:true}).click();
  await q.getByTestId('khatma-setup').click();await q.getByTestId('khatma-days-30').click();
  await q.getByTestId('khatma-status').filter({hasText:'الصفحات ١–٢١'}).waitFor();
  await q.getByTestId('khatma-done').click();
  await q.getByTestId('khatma-status').filter({hasText:'أنهيت ورد اليوم'}).waitFor();
  await q.reload({waitUntil:'networkidle'});
  // After a reload the app may already show Today (its tab button is then the current one); only switch if needed.
  // Wait until the app has rendered either Today's khatma card or the tabs (the Quran data loads lazily after reload).
  try { await q.locator('[data-testid="khatma-status"], nav.rq-tabs').first().waitFor({timeout:60000}); }
  catch (e) { console.log('DEBUG after reload, page shows:', (await q.locator('body').innerText()).slice(0, 600).replace(/\s+/g, ' ')); console.log('DEBUG console:', qLogs.slice(-15).join(' | ')); throw e; }
  if(!(await q.getByTestId('khatma-status').count()))await q.getByRole('button',{name:'اليوم',exact:true}).click({timeout:60000});
  await q.getByTestId('khatma-status').filter({hasText:'التالي: صفحة ٢٢'}).waitFor();
  // The exam above has one random question; when it was answered wrongly the ayah is listed on Today.
  if(await q.getByTestId('weak-test').count()){await q.getByTestId('weak-test').click();await q.getByText(/سؤال ١ من/).first().waitFor();await q.getByRole('button',{name:'اليوم',exact:true}).click();}
  // «ختمتي» (Omar 0.7): pages read of 604 and start date, «قرأت حتى صفحة» + سجّل, edit days, delete with confirmation.
  assert.match(await q.getByTestId('khatma-summary').innerText(), /قرأت ٢١ من ٦٠٤ صفحة · بدأت في .* · خطة ٣٠ يومًا/);
  await q.getByTestId('khatma-upto').fill('30');await q.getByTestId('khatma-record').click();
  await q.getByTestId('khatma-summary').filter({hasText:'قرأت ٣٠ من ٦٠٤'}).waitFor();
  await q.getByTestId('khatma-edit').click();await q.getByTestId('khatma-edit-days').fill('60');await q.getByTestId('khatma-edit-save').click();
  await q.getByTestId('khatma-summary').filter({hasText:'خطة ٦٠ يومًا'}).waitFor();
  await q.getByTestId('khatma-delete').click();await q.getByTestId('khatma-delete').filter({hasText:'تأكيد'}).click();
  await q.getByTestId('khatma-setup').waitFor();
  console.log('PASS: khatma daily portion persists; missed exam ayahs on Today open a retest; khatmati record/edit/delete');
  await quizCtx.close();
} finally {await browser.close();}

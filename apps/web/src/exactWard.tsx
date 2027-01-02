import { LiveText } from './liveText';
import React,{useState} from 'react';
import { SimilarCard } from './similar';
import { Card, arNum } from '@rafiq/web-shared';
import { memorizedParts, parseRemainingAyahs, ayahRangeFromSurah, countAyahRanges, rangesToSurahSegments, SURAH_AYAH_COUNTS, emptyExactLedger, exactPolicyForPlan, exactScopeProgress, ledgerWard, newSessionId, RATING_LABELS_AR, TOTAL_AYAH_IDS, type Rating, type SurahAyahRange } from '@rafiq/core';
import { surahs } from '@rafiq/quran-text';
import { useStore, errorAr } from './store';
import { usePlayer, WebRecorder } from './media';
import { Passage, Listen } from './screens';

const label=(x:SurahAyahRange)=>surahs()[x.surah-1].name+' '+arNum(x.from)+'–'+arNum(x.to);
const count=(xs:SurahAyahRange[])=>xs.reduce((n,x)=>n+x.to-x.from+1,0);
type Work={kind:'new'|'review';segment:SurahAyahRange;id:string};
export function ExactWard({day,inventory,goal,testNow}:{day:string;inventory:()=>void;goal:()=>void;testNow?:(s:SurahAyahRange)=>void}) {
 const st=useStore(),player=usePlayer(),snap=st.snap!;
 const policy=exactPolicyForPlan(snap.plan,day,snap.exactLedger);
 const task=ledgerWard(snap,snap.exactLedger??emptyExactLedger(),day,policy);
 const [done,setDone]=useState<''|'all'|'some'>(''),[left,setLeft]=useState('');
 const [learned,setLearned]=useState<SurahAyahRange|null>(null),[work,setWork]=useState<Work|null>(null),[hidden,setHidden]=useState(true),[busy,setBusy]=useState(false),[msg,setMsg]=useState<{ok:boolean;t:string}|null>(null);
 const start=(kind:Work['kind'],segment:SurahAyahRange)=>{setLearned(null);setDone('');setLeft('');
  player.stop();setMsg(null);setHidden(kind==='review');setWork({kind,segment:{...segment,to:Math.min(segment.to,segment.from+19)},id:newSessionId()});
 };
 const activate=async()=>{
  if(!st.repo.activateExactWard)return;
  setBusy(true);setMsg(null);
  try{await st.repo.activateExactWard(st.uid);}catch(e){setMsg({ok:false,t:errorAr(e)});}finally{setBusy(false);}
 };
 const leftParsed=work&&done==='some'?parseRemainingAyahs(left,work.segment):null;
 const save=async(rating?:Rating)=>{
  if(!work||!st.repo.commitExactSession||busy||st.stale)return;
  const range=ayahRangeFromSurah(work.segment);
  // Omar (0.7 review): ayahs the learner says are still left are not recorded; tomorrow's new portion starts with them.
  const parts=work.kind==='new'&&leftParsed&&'ayahs' in leftParsed?memorizedParts(work.segment,leftParsed.ayahs):[work.segment];
  setBusy(true);setMsg(null);player.stop();
  try {
   await st.repo.commitExactSession(st.uid,day,policy,{newRanges:work.kind==='new'?parts.map(ayahRangeFromSurah):[],reviews:work.kind==='review'&&rating?[{range,rating}]:[]},work.id);
   setWork(null);setLearned(work.kind==='new'&&parts.length?parts[0]:null);setMsg({ok:true,t:work.kind==='new'&&parts.length<1?'لم يُسجَّل شيء بعد؛ ستعود هذه الآيات في وردك القادم.':work.kind==='new'&&done==='some'?'سُجّل ما حفظته، والآيات المتبقية تبدأ بها وردك القادم. بارك الله فيك.':'تم حفظ نتيجة المقطع. بارك الله فيك.'});
  } catch(e){setMsg({ok:false,t:errorAr(e)});}finally{setBusy(false);}
 };
 return <>
  <section className="rq-journey"><h1>وردك اليوم</h1><p>{snap.plan?'الحفظ الجديد والمراجعة من محفوظك الفعلي.':'مراجعة محفوظك دون الحاجة إلى خطة حفظ.'}</p><p data-testid="ward-counts">جديد: {arNum(count(task.newAyahs))} آية · مراجعة: {arNum(count(task.reviews))} آية</p>
  <p>المحفوظ: {arNum(countAyahRanges(task.all))} آية</p>
  {!snap.exactLedger&&<><p>ابدأ الورد الموحد. ستظل بياناتك السابقة محفوظة ويُحسب كل مقطع مرة واحدة.</p><button className="rq-btn" data-testid="ward-activate" disabled={busy||st.stale} onClick={()=>void activate()}>تفعيل الورد</button></>}
  </section>
  {msg&&<p role="status" className={msg.ok?'rq-success':'rq-error'}>{msg.t}</p>}
  {learned&&testNow&&!work&&<button className="rq-btn rq-btn--primary" data-testid="ward-test-now" onClick={()=>testNow(learned)}>اختبرني الآن في {label(learned)}</button>}
  {snap.exactLedger&&work&&<Card title={(work.kind==='new'?'حفظ جديد — ':'تسميع ومراجعة — ')+label(work.segment)}>
    <Passage {...work.segment} hidden={hidden}/><button className="rq-btn" disabled={busy} onClick={()=>setHidden(v=>!v)}>{hidden?'أظهر الآيات':'أخفِ الآيات'}</button>
    {!hidden&&<SimilarCard surah={work.segment.surah} from={work.segment.from} to={work.segment.to}/>}
    {hidden&&st.config.features.liveText&&<LiveText key={work.id} {...work.segment}/>}
    <Listen {...work.segment}/><WebRecorder key={work.id} tag={work.id} beforeRecord={()=>player.stop()}/>
    <p className="rq-muted">{work.kind==='review'?'قيّم المقطع بعد التسميع: متقن = قرأته دون تعثر، فيه تردد = احتجت إلى تذكير، نسيت = لم تستطع إكماله. التقييم ذاتي.':'التأكيد ذاتي؛ لا يوجد تصحيح آلي للتلاوة.'}</p>
    {work.kind==='new'?<div className="rq-stack" data-testid="ward-done-question">
      <strong>هل أتممت حفظك أم تبقّى لديك بعض الآيات؟</strong>
      <div className="rq-row"><button className="rq-btn" data-testid="ward-done-all" aria-pressed={done==='all'} disabled={busy} onClick={()=>setDone('all')}>أتممت حفظ المقطع كله</button>
        <button className="rq-btn" data-testid="ward-done-some" aria-pressed={done==='some'} disabled={busy} onClick={()=>setDone('some')}>تبقّت بعض الآيات</button></div>
      {done==='some'&&<label>أرقام الآيات المتبقية (مثل {arNum(work.segment.from)}-{arNum(Math.min(work.segment.to,work.segment.from+2))} أو {arNum(work.segment.from)}، {arNum(Math.min(work.segment.to,work.segment.from+1))})
        <input data-testid="ward-left" value={left} onChange={e=>setLeft(e.target.value)} disabled={busy}/></label>}
      {done==='some'&&left.trim()!==''&&leftParsed&&'error' in leftParsed&&<p className="rq-error" role="alert">{leftParsed.error}</p>}
      <button className="rq-btn rq-btn--primary" data-testid="ward-save-new" disabled={busy||st.stale||!done||(done==='some'&&!(leftParsed&&'ayahs' in leftParsed))} onClick={()=>void save()}>سجّل</button>
    </div>:
      <div className="rq-row">{(['good','hard','forgot'] as Rating[]).map(r=><button key={r} className="rq-btn" data-testid={'ward-rate-'+r} disabled={busy||st.stale} onClick={()=>void save(r)}>{RATING_LABELS_AR[r]}</button>)}</div>}
    <button className="rq-btn rq-btn--ghost" disabled={busy} onClick={()=>{player.stop();setWork(null);}}>رجوع إلى الورد</button>
  </Card>}
  {snap.exactLedger&&!work&&<><Card title="الحفظ الجديد">
    {task.newAyahs.length?<><p>{task.newAyahs.slice(0,5).map(label).join('، ')}</p><button className="rq-btn rq-btn--primary" data-testid="ward-start-new" disabled={st.stale||busy} onClick={()=>start('new',task.newAyahs[0])}>ابدأ الحفظ</button></>:<p>{!snap.plan?'الحفظ الجديد اختياري — يمكنك ضبط هدف من المزيد.':'لا يوجد حفظ جديد مطلوب اليوم.'}</p>}
  </Card><Card title="المراجعة اليومية">
    {task.reviews.length?<><p>{task.reviews.slice(0,5).map(label).join('، ')}</p><button className="rq-btn rq-btn--primary" data-testid="ward-start-review" disabled={st.stale||busy} onClick={()=>start('review',task.reviews[0])}>ابدأ المراجعة</button></>:<p>{task.reviewedToday?'أتممت المراجعة المقررة اليوم.':'لا توجد آيات مستحقة للمراجعة اليوم.'}</p>}
  </Card>{task.learnedToday+task.reviewedToday>0&&<p className="rq-success">اليوم: حفظت {arNum(task.learnedToday)} آية وراجعت {arNum(task.reviewedToday)} آية.</p>}</>}
  <Card title="تخصيص رحلتك"><button className="rq-btn" onClick={inventory}>محفوظي والتسميع الحر</button><button className="rq-btn rq-btn--primary" onClick={goal}>هدف الحفظ</button></Card>
 </>;
}
export function ExactProgress({day,openInventory}:{day:string;openInventory?:()=>void}) {
 const st=useStore(),snap=st.snap!,policy=exactPolicyForPlan(snap.plan,day,snap.exactLedger),t=ledgerWard(snap,snap.exactLedger??emptyExactLedger(),day,policy),scope=exactScopeProgress(policy.scope,t.all);
 const [expanded,setExpanded]=useState(false);
 const bySurah=new Map<number,number>();for(const x of rangesToSurahSegments(t.all))bySurah.set(x.surah,(bySurah.get(x.surah)??0)+x.to-x.from+1);
 const entries=Array.from(bySurah.entries());
 return <>
 <Card title="تقدّمك في الحفظ"><h3>{arNum(countAyahRanges(t.all))} من {arNum(TOTAL_AYAH_IDS)} آية</h3><progress max={TOTAL_AYAH_IDS} value={countAyahRanges(t.all)} aria-label="المحفوظ من القرآن"/><p className="rq-muted">المحفوظ المصرّح به والحفظ المسجل، دون ادّعاء الإتقان.</p></Card>
 <Card title="هدف الحفظ">{scope.total>0?<><p>{arNum(scope.done)} من {arNum(scope.total)} آية</p><progress max={scope.total} value={scope.done} aria-label="التقدّم في الهدف"/></>:<p>لا يوجد هدف محدد. المراجعة متاحة دون خطة.</p>}</Card>
 <Card title="إنجاز اليوم"><p>حفظت {arNum(t.learnedToday)} آية · راجعت {arNum(t.reviewedToday)} آية</p></Card>
 <Card title="المحفوظ حسب السورة">{!entries.length?<p>لم تحدّد محفوظًا بعد.</p>:entries.slice(0,expanded?entries.length:8).map(([n,v])=><div className="rq-stack" key={n}><strong>{surahs()[n-1].name}: {arNum(v)} من {arNum(SURAH_AYAH_COUNTS[n-1])} آية</strong><progress max={SURAH_AYAH_COUNTS[n-1]} value={v} aria-label={surahs()[n-1].name}/></div>)}{entries.length>8&&<button className="rq-btn" onClick={()=>setExpanded(v=>!v)}>{expanded?'عرض أقل':'عرض جميع السور المحفوظة'}</button>}
 {openInventory&&<button className="rq-btn rq-btn--primary" onClick={openInventory}>محفوظي والتسميع</button>}</Card>
 </>;
}

/** Existing page/prefix users choose when to switch; no automatic migration. */
export function ExactWardSwitch() {
 const st=useStore(),[busy,setBusy]=useState(false),[error,setError]=useState<string|null>(null);
 return <Card title="الورد الموحد الجديد"><p>يدعم المحفوظ الجزئي والتسميع والمراجعة بدقة الآية.</p>{error&&<p className="rq-error">{error}</p>}<button className="rq-btn" disabled={busy||st.stale} onClick={async()=>{if(!st.repo.activateExactWard)return;setBusy(true);setError(null);try{await st.repo.activateExactWard(st.uid);}catch(e){setError(errorAr(e));}finally{setBusy(false);}}}>تفعيل الورد الموحد</button></Card>;
}

import React,{useState} from 'react';
import { ayahRangeFromSurah, countAyahRanges, emptyExactLedger, exactPolicyForPlan, exactScopeProgress, ledgerWard, newSessionId, RATING_LABELS_AR, TOTAL_AYAH_IDS, type Rating, type SurahAyahRange } from '@rafiq/core';
import { useStore, authErrorAr } from '../store';
import { usePlayer } from '../audio';
import { ListenControls } from '../listen';
import { RecordPanel } from '../recorder';
import { Passage, surahName } from '../quran';
import { arNum, Body, Btn, Card, Muted, Notice, Row } from '../ui';
const label=(x:SurahAyahRange)=>surahName(x.surah)+' '+arNum(x.from)+'–'+arNum(x.to);
const count=(xs:SurahAyahRange[])=>xs.reduce((n,x)=>n+x.to-x.from+1,0);
type Work={kind:'new'|'review';segment:SurahAyahRange;id:string};
export function ExactWardScreen({day,inventory,goal}:{day:string;inventory:()=>void;goal:()=>void}) {
 const st=useStore(),player=usePlayer(),snap=st.snap!,policy=exactPolicyForPlan(snap.plan,day);
 const task=ledgerWard(snap,snap.exactLedger??emptyExactLedger(),day,policy);
 const [work,setWork]=useState<Work|null>(null),[hidden,setHidden]=useState(true),[busy,setBusy]=useState(false),[msg,setMsg]=useState<{ok:boolean;t:string}|null>(null);
 const start=(kind:Work['kind'],segment:SurahAyahRange)=>{
  player.stop();setMsg(null);setHidden(kind==='review');setWork({kind,segment:{...segment,to:Math.min(segment.to,segment.from+19)},id:newSessionId()});
 };
 const activate=async()=>{
  if(!st.repo.activateExactWard)return;
  setBusy(true);setMsg(null);
  try{await st.repo.activateExactWard(st.uid);}catch(e){setMsg({ok:false,t:authErrorAr(e)});}finally{setBusy(false);}
 };
 const save=async(rating?:Rating)=>{
  if(!work||!st.repo.commitExactSession||busy||st.stale)return;
  const range=ayahRangeFromSurah(work.segment);
  player.stop();setBusy(true);setMsg(null);
  try {
   await st.repo.commitExactSession(st.uid,day,policy,{newRanges:work.kind==='new'?[range]:[],reviews:work.kind==='review'&&rating?[{range,rating}]:[]},work.id);
   setWork(null);setMsg({ok:true,t:'تم حفظ نتيجة المقطع. بارك الله فيك.'});
  }catch(e){setMsg({ok:false,t:authErrorAr(e)});}finally{setBusy(false);}
 };
 return <>
  <Card title="وردك اليوم"><Body>{snap.plan?'الحفظ الجديد والمراجعة من محفوظك الفعلي.':'مراجعة محفوظك دون الحاجة إلى خطة حفظ.'}</Body><Body bold>جديد: {arNum(count(task.newAyahs))} آية · مراجعة: {arNum(count(task.reviews))} آية</Body><Muted>المحفوظ: {arNum(countAyahRanges(task.all))} آية</Muted>
  {!snap.exactLedger&&<><Muted>ابدأ الورد الموحد. ستظل بياناتك السابقة محفوظة ويُحسب كل مقطع مرة واحدة.</Muted><Btn kind="primary" testID="ward-activate" title="تفعيل الورد" disabled={busy||st.stale} onPress={()=>void activate()}/></>}</Card>
  {msg&&<Notice tone={msg.ok?'ok':'error'}>{msg.t}</Notice>}
  {snap.exactLedger&&work&&<Card title={(work.kind==='new'?'حفظ جديد — ':'تسميع ومراجعة — ')+label(work.segment)}>
   <Passage {...work.segment} hidden={hidden} playing={player.item}/>
   <Btn title={hidden?'أظهر الآيات':'أخفِ الآيات'} disabled={busy} onPress={()=>setHidden(v=>!v)}/>
   <ListenControls {...work.segment}/><RecordPanel key={work.id} tag={work.id} beforeRecord={()=>player.stop()}/>
   <Muted>التقييم ذاتي؛ لا يدّعي التطبيق تصحيح التلاوة تلقائيًا.</Muted>
   {work.kind==='new'?<Btn kind="primary" testID="ward-save-new" title="حفظت هذا المقطع" disabled={busy||st.stale} onPress={()=>void save()}/>:<Row>{(['good','hard','forgot'] as Rating[]).map(r=><Btn key={r} testID={'ward-rate-'+r} title={RATING_LABELS_AR[r]} disabled={busy||st.stale} onPress={()=>void save(r)}/>)}</Row>}
   <Btn kind="ghost" title="رجوع إلى الورد" disabled={busy} onPress={()=>{player.stop();setWork(null);}}/>
  </Card>}
  {snap.exactLedger&&!work&&<><Card title="الحفظ الجديد">{task.newAyahs.length?<><Body>{task.newAyahs.slice(0,5).map(label).join('، ')}</Body><Btn kind="primary" testID="ward-start-new" disabled={st.stale||busy} title="ابدأ الحفظ" onPress={()=>start('new',task.newAyahs[0])}/></>:<Muted>{!snap.plan?'الحفظ الجديد اختياري — يمكنك ضبط هدف من المزيد.':'لا يوجد حفظ جديد مطلوب اليوم.'}</Muted>}</Card>
  <Card title="المراجعة اليومية">{task.reviews.length?<><Body>{task.reviews.slice(0,5).map(label).join('، ')}</Body><Btn kind="primary" testID="ward-start-review" title="ابدأ المراجعة" disabled={st.stale||busy} onPress={()=>start('review',task.reviews[0])}/></>:<Muted>{task.reviewedToday?'أتممت المراجعة المقررة اليوم.':'لا توجد آيات مستحقة للمراجعة اليوم.'}</Muted>}</Card>
  {task.learnedToday+task.reviewedToday>0&&<Notice tone="ok">اليوم: حفظت {arNum(task.learnedToday)} آية وراجعت {arNum(task.reviewedToday)} آية.</Notice>}</>}
  <Card title="تخصيص رحلتك"><Btn title="محفوظي والتسميع الحر" onPress={inventory}/><Btn title="هدف الحفظ" onPress={goal}/></Card>
 </>;
}
export function ExactProgressScreen({day}:{day:string}) {
 const st=useStore(),snap=st.snap!,policy=exactPolicyForPlan(snap.plan,day),t=ledgerWard(snap,snap.exactLedger??emptyExactLedger(),day,policy),scope=exactScopeProgress(policy.scope,t.all);
 return <><Card title="تقدّمك في الحفظ"><Body bold>{arNum(countAyahRanges(t.all))} من {arNum(TOTAL_AYAH_IDS)} آية</Body><Muted>المحفوظ المصرّح به والحفظ المسجل، دون ادّعاء الإتقان.</Muted>{scope.total>0&&<Body>الهدف: {arNum(scope.done)} من {arNum(scope.total)} آية</Body>}</Card><Card title="إنجاز اليوم"><Body>حفظت {arNum(t.learnedToday)} آية · راجعت {arNum(t.reviewedToday)} آية</Body></Card></>;
}

export function ExactWardSwitchScreen() {
 const st=useStore(),[busy,setBusy]=useState(false),[error,setError]=useState<string|null>(null);
 return <Card title="الورد الموحد الجديد"><Muted>يدعم المحفوظ الجزئي والتسميع والمراجعة بدقة الآية.</Muted>{error&&<Notice tone="error">{error}</Notice>}<Btn title="تفعيل الورد الموحد" disabled={busy||st.stale} onPress={async()=>{if(!st.repo.activateExactWard)return;setBusy(true);setError(null);try{await st.repo.activateExactWard(st.uid);}catch(e){setError(authErrorAr(e));}finally{setBusy(false);}}}/></Card>;
}

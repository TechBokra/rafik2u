import React,{useState} from 'react';
import { View } from 'react-native';
import { SimilarCard } from '../similar';
import { memorizedParts, parseRemainingAyahs, ayahRangeFromSurah, countAyahRanges, rangesToSurahSegments, SURAH_AYAH_COUNTS, emptyExactLedger, exactPolicyForPlan, exactScopeProgress, ledgerWard, newSessionId, RATING_LABELS_AR, TOTAL_AYAH_IDS, type Rating, type SurahAyahRange } from '@rafiq/core';
import { useStore, authErrorAr } from '../store';
import { usePlayer } from '../audio';
import { ListenControls } from '../listen';
import { RecordPanel } from '../recorder';
import { LiveText } from '../liveText';
import { Passage, surahName } from '../quran';
import { arNum, Body, Btn, Card, Field, Muted, Notice, ProgressBar, Row } from '../ui';
const label=(x:SurahAyahRange)=>surahName(x.surah)+' '+arNum(x.from)+'–'+arNum(x.to);
const count=(xs:SurahAyahRange[])=>xs.reduce((n,x)=>n+x.to-x.from+1,0);
type Work={kind:'new'|'review';segment:SurahAyahRange;id:string};
export function ExactWardScreen({day,inventory,goal,testNow}:{day:string;inventory:()=>void;goal:()=>void;testNow?:(s:SurahAyahRange)=>void}) {
 const st=useStore(),player=usePlayer(),snap=st.snap!,policy=exactPolicyForPlan(snap.plan,day,snap.exactLedger);
 const task=ledgerWard(snap,snap.exactLedger??emptyExactLedger(),day,policy);
 const [done,setDone]=useState<''|'all'|'some'>(''),[left,setLeft]=useState('');
 const [learned,setLearned]=useState<SurahAyahRange|null>(null),[work,setWork]=useState<Work|null>(null),[hidden,setHidden]=useState(true),[busy,setBusy]=useState(false),[msg,setMsg]=useState<{ok:boolean;t:string}|null>(null);
 const start=(kind:Work['kind'],segment:SurahAyahRange)=>{
  player.stop();setMsg(null);setLearned(null);setDone('');setLeft('');setHidden(kind==='review');setWork({kind,segment:{...segment,to:Math.min(segment.to,segment.from+19)},id:newSessionId()});
 };
 const activate=async()=>{
  if(!st.repo.activateExactWard)return;
  setBusy(true);setMsg(null);
  try{await st.repo.activateExactWard(st.uid);}catch(e){setMsg({ok:false,t:authErrorAr(e)});}finally{setBusy(false);}
 };
 const leftParsed=work&&done==='some'?parseRemainingAyahs(left,work.segment):null;
 const save=async(rating?:Rating)=>{
  if(!work||!st.repo.commitExactSession||busy||st.stale)return;
  const range=ayahRangeFromSurah(work.segment);
  // Omar (0.7 review): ayahs the learner says are still left are not recorded; tomorrow's new portion starts with them.
  const parts=work.kind==='new'&&leftParsed&&'ayahs' in leftParsed?memorizedParts(work.segment,leftParsed.ayahs):[work.segment];
  player.stop();setBusy(true);setMsg(null);
  try {
   await st.repo.commitExactSession(st.uid,day,policy,{newRanges:work.kind==='new'?parts.map(ayahRangeFromSurah):[],reviews:work.kind==='review'&&rating?[{range,rating}]:[]},work.id);
   setWork(null);setLearned(work.kind==='new'&&parts.length?parts[0]:null);setMsg({ok:true,t:work.kind==='new'&&parts.length<1?'لم يُسجَّل شيء بعد؛ ستعود هذه الآيات في وردك القادم.':work.kind==='new'&&done==='some'?'سُجّل ما حفظته، والآيات المتبقية تبدأ بها وردك القادم. بارك الله فيك.':'تم حفظ نتيجة المقطع. بارك الله فيك.'});
  }catch(e){setMsg({ok:false,t:authErrorAr(e)});}finally{setBusy(false);}
 };
 return <>
  <Card title="وردك اليوم"><Body>{snap.plan?'الحفظ الجديد والمراجعة من محفوظك الفعلي.':'مراجعة محفوظك دون الحاجة إلى خطة حفظ.'}</Body><Body bold>جديد: {arNum(count(task.newAyahs))} آية · مراجعة: {arNum(count(task.reviews))} آية</Body><Muted>المحفوظ: {arNum(countAyahRanges(task.all))} آية</Muted>
  {!snap.exactLedger&&<><Muted>ابدأ الورد الموحد. ستظل بياناتك السابقة محفوظة ويُحسب كل مقطع مرة واحدة.</Muted><Btn kind="primary" testID="ward-activate" title="تفعيل الورد" disabled={busy||st.stale} onPress={()=>void activate()}/></>}</Card>
  {msg&&<Notice tone={msg.ok?'ok':'error'}>{msg.t}</Notice>}
  {learned&&testNow&&!work&&<Btn kind="primary" testID="ward-test-now" title={'اختبرني الآن في '+label(learned)} onPress={()=>testNow(learned)}/>}
  {snap.exactLedger&&work&&<Card title={(work.kind==='new'?'حفظ جديد — ':'تسميع ومراجعة — ')+label(work.segment)}>
   <Passage {...work.segment} hidden={hidden} playing={player.item}/>
   <Btn title={hidden?'أظهر الآيات':'أخفِ الآيات'} disabled={busy} onPress={()=>setHidden(v=>!v)}/>
   {!hidden&&<SimilarCard surah={work.segment.surah} from={work.segment.from} to={work.segment.to}/>}
   <ListenControls {...work.segment}/><RecordPanel key={work.id} tag={work.id} beforeRecord={()=>player.stop()}/>
   {hidden&&st.config.features.liveText&&<LiveText key={'live-'+work.id} {...work.segment} beforeStart={()=>player.stop()}/>}
   <Muted>{work.kind==='review'?'قيّم المقطع بعد التسميع: متقن = قرأته دون تعثر، فيه تردد = احتجت إلى تذكير، نسيت = لم تستطع إكماله. التقييم ذاتي.':'التأكيد ذاتي؛ لا يوجد تصحيح آلي للتلاوة.'}</Muted>
   {work.kind==='new'?<View style={{gap:8}}>
    <Body bold>هل أتممت حفظك أم تبقّى لديك بعض الآيات؟</Body>
    <Row><Btn testID="ward-done-all" kind={done==='all'?'primary':'default'} title="أتممت حفظ المقطع كله" disabled={busy} onPress={()=>setDone('all')}/>
     <Btn testID="ward-done-some" kind={done==='some'?'primary':'default'} title="تبقّت بعض الآيات" disabled={busy} onPress={()=>setDone('some')}/></Row>
    {done==='some'&&<><Field testID="ward-left" label={'أرقام الآيات المتبقية (مثل '+arNum(work.segment.from)+'-'+arNum(Math.min(work.segment.to,work.segment.from+2))+' أو '+arNum(work.segment.from)+'، '+arNum(Math.min(work.segment.to,work.segment.from+1))+')'} value={left} onChangeText={setLeft} editable={!busy}/>
     {left.trim()!==''&&leftParsed&&'error' in leftParsed&&<Notice tone="error">{leftParsed.error}</Notice>}</>}
    <Btn kind="primary" testID="ward-save-new" title="سجّل" disabled={busy||st.stale||!done||(done==='some'&&!(leftParsed&&'ayahs' in leftParsed))} onPress={()=>void save()}/>
   </View>:<Row>{(['good','hard','forgot'] as Rating[]).map(r=><Btn key={r} testID={'ward-rate-'+r} title={RATING_LABELS_AR[r]} disabled={busy||st.stale} onPress={()=>void save(r)}/>)}</Row>}
   <Btn kind="ghost" title="رجوع إلى الورد" disabled={busy} onPress={()=>{player.stop();setWork(null);}}/>
  </Card>}
  {snap.exactLedger&&!work&&<><Card title="الحفظ الجديد">{task.newAyahs.length?<><Body>{task.newAyahs.slice(0,5).map(label).join('، ')}</Body><Btn kind="primary" testID="ward-start-new" disabled={st.stale||busy} title="ابدأ الحفظ" onPress={()=>start('new',task.newAyahs[0])}/></>:<Muted>{!snap.plan?'الحفظ الجديد اختياري — يمكنك ضبط هدف من المزيد.':'لا يوجد حفظ جديد مطلوب اليوم.'}</Muted>}</Card>
  <Card title="المراجعة اليومية">{task.reviews.length?<><Body>{task.reviews.slice(0,5).map(label).join('، ')}</Body><Btn kind="primary" testID="ward-start-review" title="ابدأ المراجعة" disabled={st.stale||busy} onPress={()=>start('review',task.reviews[0])}/></>:<Muted>{task.reviewedToday?'أتممت المراجعة المقررة اليوم.':'لا توجد آيات مستحقة للمراجعة اليوم.'}</Muted>}</Card>
  {task.learnedToday+task.reviewedToday>0&&<Notice tone="ok">اليوم: حفظت {arNum(task.learnedToday)} آية وراجعت {arNum(task.reviewedToday)} آية.</Notice>}</>}
  <Card title="تخصيص رحلتك"><Btn title="محفوظي والتسميع الحر" onPress={inventory}/><Btn kind="primary" title="هدف الحفظ" onPress={goal}/></Card>
 </>;
}
export function ExactProgressScreen({day,openInventory}:{day:string;openInventory?:()=>void}) {
 const st=useStore(),snap=st.snap!,policy=exactPolicyForPlan(snap.plan,day,snap.exactLedger),t=ledgerWard(snap,snap.exactLedger??emptyExactLedger(),day,policy),scope=exactScopeProgress(policy.scope,t.all);
 const [expanded,setExpanded]=useState(false);
 const bySurah=new Map<number,number>();
 for(const x of rangesToSurahSegments(t.all))bySurah.set(x.surah,(bySurah.get(x.surah)??0)+x.to-x.from+1);
 const entries=Array.from(bySurah.entries());
 return <>
   <Card title="تقدّمك في الحفظ"><Body bold>{arNum(countAyahRanges(t.all))} من {arNum(TOTAL_AYAH_IDS)} آية</Body><ProgressBar value={countAyahRanges(t.all)/TOTAL_AYAH_IDS}/><Muted>المحفوظ المصرّح به والحفظ المسجل، دون ادّعاء الإتقان.</Muted></Card>
   <Card title="هدف الحفظ">{scope.total>0?<><Body>{arNum(scope.done)} من {arNum(scope.total)} آية</Body><ProgressBar value={scope.done/scope.total}/></>:<Muted>لا يوجد هدف محدد. المراجعة متاحة دون خطة.</Muted>}</Card>
   <Card title="إنجاز اليوم"><Body>حفظت {arNum(t.learnedToday)} آية · راجعت {arNum(t.reviewedToday)} آية</Body></Card>
   <Card title="المحفوظ حسب السورة">{entries.length===0?<Muted>لم تحدّد محفوظًا بعد.</Muted>:entries.slice(0,expanded?entries.length:8).map(([n,v])=><React.Fragment key={n}><Body bold>{surahName(n)}: {arNum(v)} من {arNum(SURAH_AYAH_COUNTS[n-1])} آية</Body><ProgressBar value={v/SURAH_AYAH_COUNTS[n-1]}/></React.Fragment>)}{entries.length>8&&<Btn title={expanded?'عرض أقل':'عرض جميع السور المحفوظة'} onPress={()=>setExpanded(v=>!v)}/>}
   {openInventory&&<Btn title="محفوظي والتسميع" kind="primary" onPress={openInventory}/>}</Card>
 </>;
}

export function ExactWardSwitchScreen() {
 const st=useStore(),[busy,setBusy]=useState(false),[error,setError]=useState<string|null>(null);
 return <Card title="الورد الموحد الجديد"><Muted>يدعم المحفوظ الجزئي والتسميع والمراجعة بدقة الآية.</Muted>{error&&<Notice tone="error">{error}</Notice>}<Btn title="تفعيل الورد الموحد" disabled={busy||st.stale} onPress={async()=>{if(!st.repo.activateExactWard)return;setBusy(true);setError(null);try{await st.repo.activateExactWard(st.uid);}catch(e){setError(authErrorAr(e));}finally{setBusy(false);}}}/></Card>;
}

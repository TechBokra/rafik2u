import React,{useEffect,useMemo,useRef,useState} from 'react';
import { loadSimilarity } from '../similar';
import { Pressable, Text, View } from 'react-native';
import { CHOICE_MODES, QUIZ_LEVELS, QUIZ_LEVEL_AR, QUIZ_LEVEL_MODES, gradeTextChoice, gradeOrder, examGradeAr, examTrend, pushExamHistory, similarAyahRefsOf, type ExamRecord, type QuizLevel, exactCoverage, ledgerEvidence, localToday, unionAyahRanges, rangesToSurahSegments, makeQuizQuestion, gradeQuizAnswer, gradeSurahChoice, buildExam, summarizeExam, updateWeakAyahs, similarSurahsOf, type QuizHints, matchSurahName, buildPlaylist, reciterById, EXAM_SIZES, QUIZ_MODES, QUIZ_MODE_AR, QUIZ_WORD_STATUS_AR, QUIZ_INPUT_LIMIT, SURAH_AYAH_COUNTS, type ExamAnswer, type ExamSummary, type QuizMode, type QuizQuestion, type QuranCharComparisonResult, type SurahAyahRange } from '@rafiq/core';
import { getAyah,surahs,toDisplayText } from '@rafiq/quran-text';
import { useStore } from '../store';
import { usePlayer } from '../audio';
import { fileKV } from '../kv';
import { Passage,QURAN_FONT,surahName } from '../quran';
import { colors } from '../theme';
import { arNum,Body,Btn,Card,Field,Muted,Notice,Row } from '../ui';
const read=(s:number,a:number)=>getAyah(s,a).text;
const TIMERS=[0,30,60,120] as const;
type Kind='exam'|'practice';
type Last={at:number;total:number;correct:number;weak:SurahAyahRange[]};
const lastKey=(uid:string)=>'rafiq.exam.last.v1.'+uid.replace(/[^a-z0-9_-]/gi,'_');
const histKey=(uid:string)=>'rafiq.exam.history.v1.'+uid.replace(/[^a-z0-9_-]/gi,'_');
type Reviewed={q:QuizQuestion;ok:boolean;given:string};
/** Owner, 2 Jan 2027: history of exams on this device, with the trend of the last ones. */
function History({list}:{list:ExamRecord[]}){
 if(!list.length)return null;
 const t=examTrend(list), shown=list.slice(0,10).reverse();
 const tone=(p:number)=>{const g=examGradeAr(p).tone;return g==='low'?colors.danger:g==='fair'?colors.gold:colors.green;};
 return <View testID="exam-history" style={{gap:6}}><Body bold>سجل اختباراتك</Body>
  <View style={{flexDirection:'row-reverse',alignItems:'flex-end',gap:4,height:64}}>{shown.map(x=><View key={x.at} style={{flex:1,maxWidth:22,height:`${Math.max(6,x.percent)}%`,backgroundColor:tone(x.percent),borderTopLeftRadius:4,borderTopRightRadius:4}}/>)}</View>
  <Muted>آخر نتيجة {arNum(list[0].percent)}٪ ({examGradeAr(list[0].percent).label}) · {arNum(list.length)} {list.length===1?'اختبار':'اختبارات'}{t!==null?` · ${t>0?'تحسّن':t<0?'تراجع':'ثبات'} ${t?arNum(Math.abs(t))+' نقطة':''} عن الاختبارات السابقة`:''}</Muted></View>;
}
function ChoiceButton({text,state,onPress,testID,disabled}:{text:string;state:'none'|'ok'|'bad'|'picked';onPress:()=>void;testID:string;disabled:boolean}){
 const bg=state==='ok'?colors.greenSoft:state==='bad'?colors.dangerSoft:colors.paper, border=state==='ok'?colors.green:state==='bad'?colors.danger:colors.line;
 return <Pressable testID={testID} accessibilityRole="button" disabled={disabled} onPress={onPress} style={{borderWidth:1,borderColor:border,backgroundColor:bg,borderRadius:12,paddingVertical:10,paddingHorizontal:12,opacity:state==='picked'?0.6:1}}>
  <Text style={{fontFamily:QURAN_FONT,fontSize:22,lineHeight:42,color:colors.ink,textAlign:'right'}}>{text}</Text></Pressable>;
}
const segLabel=(x:SurahAyahRange)=>surahName(x.surah)+' '+(x.from===x.to?arNum(x.from):arNum(x.from)+'–'+arNum(x.to));
const quranText={fontFamily:QURAN_FONT,fontSize:26,lineHeight:50,color:colors.ink,textAlign:'center' as const};

/** Listen to the asked ayah without showing its surah or number (Omar, 0.6.0 review). */
function QuizListen({q}:{q:QuizQuestion}){
 const p=usePlayer(), st=useStore(), label='سؤال الاختبار '+q.key;
 const mine=p.label===label&&(p.state.status==='playing'||p.state.status==='loading');
 return <Btn testID="quiz-listen" small title={mine?'❚❚ إيقاف':'▶ استمع للآية من الشيخ'} onPress={()=>mine?p.stop():p.play(buildPlaylist(reciterById(st.prefs.reciterId),{surah:q.surah,from:q.ayah,to:q.ayah,repeatEach:1,repeatRange:1}),label)}/>;
}
/** What the learner sees for a question, before answering. Ayah numbers are not shown when the question is asked by its opening words. */
function Prompt({q,answered}:{q:QuizQuestion;answered:boolean}){
 if(q.mode==='nextWord')return <><Body>اختر الكلمة التالية.</Body><Text style={quranText}>{toDisplayText(q.before??'')} …</Text></>;
 if(q.mode==='nextChoice')return <><Body>اختر الآية التالية لهذا النص.</Body><Passage surah={q.surah} from={q.promptAyah!} to={q.promptAyah!} noNumbers={!answered}/></>;
 if(q.mode==='mutashabih')return <><Body>آيات متشابهة: اختر الآية الصحيحة {q.promptAyah!<q.ayah?'بعد':'قبل'} هذا النص.</Body><Passage surah={q.surah} from={q.promptAyah!} to={q.promptAyah!} noNumbers={!answered}/></>;
 if(q.mode==='order')return <Body>رتّب هذه الآيات كما في المصحف: اضغطها بالترتيب.</Body>;
 if(q.mode==='surah')return <><Body>من أي سورة هذه الآية؟</Body><Text style={quranText}>{toDisplayText(read(q.surah,q.ayah))}</Text><QuizListen q={q}/></>;
 if(q.mode==='missing')return <><Body>اكتب الكلمة الناقصة.</Body><Text style={quranText}>{toDisplayText(q.before??'')}  _____  {toDisplayText(q.after??'')}</Text></>;
 if(q.mode==='written')return q.opening&&!answered?<><Body>اكتب من حفظك الآية التي أولها:</Body><Text style={quranText}>{toDisplayText(q.opening)} …</Text></>:<Body>اكتب الآية من حفظك.</Body>;
 return <><Body>{q.mode==='next'?'اكتب الآية التالية لهذا النص.':'اكتب الآية السابقة لهذا النص.'}</Body><Passage surah={q.surah} from={q.promptAyah!} to={q.promptAyah!} noNumbers={!answered}/></>;
}
// Omar (0.7 review): no surah name and no ayah number while a question is open, in every quiz; both appear with the answer.
const refLine=(q:QuizQuestion,answered:boolean)=>!answered?'':surahName(q.surah)+(q.promptAyah?' · من الآية '+arNum(q.promptAyah):' · الآية '+arNum(q.ayah));

function Feedback({q,result,choice,picked}:{q:QuizQuestion;result:QuranCharComparisonResult|null;choice:number|null;picked:string|null}){
 if(q.mode==='nextWord'||q.mode==='nextChoice'||q.mode==='mutashabih'||q.mode==='order'){const ok=picked!==null&&(q.mode==='order'?gradeOrder(q,picked.split(',').map(Number)):gradeTextChoice(q,picked));
  return <><Notice tone={ok?'ok':'info'}>{picked===null?'انتهى الوقت أو تخطيت السؤال.':ok?'إجابة صحيحة.':q.mode==='order'?'الترتيب الصحيح: '+q.expected.split(',').map(n=>arNum(Number(n))).join(' ← '):'الإجابة الصحيحة موضّحة.'}</Notice>
   {q.mode==='nextWord'?<Text style={quranText}>{toDisplayText(q.before??'')} {toDisplayText(q.expected)} …</Text>:q.mode==='order'?<Passage surah={q.surah} from={q.ayah} to={q.ayah+q.order!.length-1}/>:<Passage surah={q.surah} from={Math.min(q.ayah,q.promptAyah!)} to={Math.max(q.ayah,q.promptAyah!)}/>}</>;}
 if(q.mode==='surah'){const ok=choice!==null&&gradeSurahChoice(q,choice);return <><Notice tone={ok?'ok':'info'}>{choice===null?'انتهى الوقت.':ok?'إجابة صحيحة.':'الإجابة: سورة '+surahName(q.surah)+'.'}</Notice><Muted>الآية {arNum(q.ayah)} من سورة {surahName(q.surah)}.</Muted></>;}
 return <>
  <Notice tone={result?.isMemorizationCorrect?'ok':'info'}>{!result?'انتهى الوقت أو تخطيت السؤال.':result.isMemorizationCorrect?'مطابقة نصية وفق قواعد المقارنة.':'راجع الاختلافات في إجابتك.'}</Notice>
  <Body bold>النص المرجعي (حفص)</Body><Passage surah={q.surah} from={q.ayah} to={q.ayah}/>
  {result?.alignedWords.filter(w=>w.status!=='correct').map(w=><Card key={w.id}><Body bold>{QUIZ_WORD_STATUS_AR[w.status]??w.status}</Body><Body>كتبت: {w.userWordDisplay||'—'}</Body><Text style={{fontFamily:QURAN_FONT,fontSize:24,color:colors.ink,textAlign:'right'}}>المرجع: {toDisplayText(w.expectedWordDisplay)||'—'}</Text></Card>)}
 </>;
}

export function QuizScreen({inventory,preset,count,title}:{inventory:()=>void;preset?:readonly SurahAyahRange[]|null;count?:number;title?:string}){
 const st=useStore();
 const saved=useMemo(()=>st.snap?rangesToSurahSegments(unionAyahRanges(exactCoverage(st.snap).all,st.snap.exactLedger?ledgerEvidence(st.snap.exactLedger,localToday()).learned:[])):[],[st.snap]);
 const [kind,setKind]=useState<Kind>(saved.length?'exam':'practice');
 const [scope,setScope]=useState<'saved'|'surah'>(saved.length?'saved':'surah'),[surah,setSurah]=useState(114),[query,setQuery]=useState(''),[choose,setChoose]=useState(false),[limit,setLimit]=useState(12);
 const [mode,setMode]=useState<QuizMode>('written'),[size,setSize]=useState<number>(10),[timer,setTimer]=useState<number>(0);
 const [q,setQ]=useState<QuizQuestion|null>(null),[answer,setAnswer]=useState(''),[result,setResult]=useState<QuranCharComparisonResult|null>(null),[choice,setChoice]=useState<number|null>(null),[done,setDone]=useState(false),[msg,setMsg]=useState('');
 const [attempts,setAttempts]=useState(0),[matched,setMatched]=useState(0);
 const [level,setLevel]=useState<QuizLevel>('medium'),[picked,setPicked]=useState<string|null>(null),[seq,setSeq]=useState<number[]>([]),[reviewed,setReviewed]=useState<Reviewed[]>([]),[hist,setHist]=useState<ExamRecord[]>([]);
 const [exam,setExam]=useState<QuizQuestion[]|null>(null),[idx,setIdx]=useState(0),[answers,setAnswers]=useState<ExamAnswer[]>([]),[summary,setSummary]=useState<ExamSummary|null>(null),[startedAt,setStartedAt]=useState(0);
 const [left,setLeft]=useState(0),[last,setLast]=useState<Last|null>(null);
 const tick=useRef<ReturnType<typeof setInterval>|null>(null);
 const [hints,setHints]=useState<QuizHints|undefined>(undefined);
 useEffect(()=>{let live=true;loadSimilarity().then(({sim})=>{if(live)setHints({similarSurahs:(s,a)=>similarSurahsOf(sim,s,a),similarAyahs:(s,a)=>similarAyahRefsOf(sim,s,a)});}).catch(()=>undefined);return()=>{live=false;};},[]);
 useEffect(()=>{let live=true;fileKV.get(histKey(st.uid)).then(r=>{if(live&&r)try{setHist((JSON.parse(r) as ExamRecord[]).filter(x=>x&&Number.isFinite(x.at)&&Number.isFinite(x.percent)).slice(0,30));}catch{/* ignore */}}).catch(()=>undefined);return()=>{live=false;};},[st.uid]);
 useEffect(()=>{let live=true;fileKV.get(lastKey(st.uid)).then(r=>{if(live&&r)try{setLast(JSON.parse(r));}catch{/* ignore */}}).catch(()=>undefined);return()=>{live=false;};},[st.uid]);
 const segments=()=>scope==='saved'?saved:[{surah,from:1,to:SURAH_AYAH_COUNTS[surah-1]}];
 const show=(question:QuizQuestion)=>{setQ(question);setAnswer('');setResult(null);setChoice(null);setPicked(null);setSeq([]);setDone(false);setMsg('');setLeft(timer);};
 const start=(previous?:string)=>{
  const question=makeQuizQuestion(segments(),mode,read,Math.floor(Math.random()*1e9),previous,hints);
  if(!question){setMsg('لا يوجد سؤال مناسب لهذا النطاق. اختر نوعًا آخر أو سورة أخرى.');return;}
  show(question);
 };
 const startExam=(from:readonly SurahAyahRange[]=segments(),n:number=size)=>{
  const list=buildExam(from,read,n,Math.floor(Math.random()*1e9),QUIZ_LEVEL_MODES[level],last?.weak??[],hints);
  if(!list.length){setMsg('لا توجد آيات كافية لبناء اختبار. حدّد محفوظك أو اختر سورة.');return;}
  setExam(list);setIdx(0);setAnswers([]);setReviewed([]);setSummary(null);setStartedAt(Date.now());show(list[0]);
 };
 const retryWrong=(qs:QuizQuestion[])=>{if(!qs.length)return;setExam(qs);setIdx(0);setAnswers([]);setReviewed([]);setSummary(null);setStartedAt(Date.now());show(qs[0]);};
 const record=(correct:boolean,given='')=>{
  setDone(true);setAttempts(n=>n+1);if(correct)setMatched(n=>n+1);
  if(exam&&q){setAnswers(a=>[...a,{key:q.key,mode:q.mode,surah:q.surah,ayah:q.ayah,correct}]);setReviewed(r=>[...r,{q,ok:correct,given}]);}
 };
 const chooseText=(text:string)=>{if(!q||done)return;setPicked(text);record(gradeTextChoice(q,text),text);};
 const tapOrder=(n:number)=>{if(!q||done||seq.includes(n))return;const next=[...seq,n];setSeq(next);if(next.length===q.order!.length){setPicked(next.join(','));record(gradeOrder(q,next),next.map(x=>arNum(x)).join(' ← '));}};
 const submit=()=>{if(!q||done||!answer.trim())return;try{const r=gradeQuizAnswer(q,answer);setResult(r);record(r.isMemorizationCorrect,answer);setMsg('');}catch{setMsg('اكتب إجابة عربية معقولة الطول، ثم حاول مجددًا.');}};
 const pick=(n:number)=>{if(!q||done)return;setChoice(n);record(gradeSurahChoice(q,n),n?'سورة '+surahName(n):answer);};
 const giveUp=()=>{if(!q||done)return;record(false);};
 useEffect(()=>{
  if(tick.current)clearInterval(tick.current);
  if(!q||done||!timer)return;
  tick.current=setInterval(()=>setLeft(v=>v-1),1000);
  return()=>{if(tick.current)clearInterval(tick.current);};
 },[q,done,timer]);
 useEffect(()=>{if(timer&&q&&!done&&left<=0)giveUp();},[left]); // eslint-disable-line react-hooks/exhaustive-deps
 const nextInExam=async()=>{
  if(!exam)return;
  if(idx+1<exam.length){setIdx(idx+1);show(exam[idx+1]);return;}
  const s=summarizeExam(answers);setSummary(s);setQ(null);
  const l={at:Date.now(),total:s.total,correct:s.correct,weak:updateWeakAyahs(last?.weak??[],answers)};setLast(l);
  const h=pushExamHistory(hist,{at:Date.now(),level:preset?.length?'custom':level,total:s.total,correct:s.correct,percent:s.percent,scope:scope==='saved'?'محفوظي':surahName(surah)});setHist(h);
  await fileKV.set(lastKey(st.uid),JSON.stringify(l)).catch(()=>undefined);
  await fileKV.set(histKey(st.uid),JSON.stringify(h)).catch(()=>undefined);
 };
 // 0.6 (Omar: memorize → listen → quiz): opened from the ward right after saving a segment.
 useEffect(()=>{if(preset?.length){setKind('exam');startExam(preset,count??size);}},[]); // eslint-disable-line react-hooks/exhaustive-deps
 const setup=()=>{setQ(null);setExam(null);setSummary(null);setAnswer('');setResult(null);setMsg('');};
 const choices=surahs().filter(s=>!query.trim()||s.name.includes(query.trim())||String(s.n)===query.trim()||arNum(s.n)===query.trim());
 const minutes=Math.max(1,Math.round((Date.now()-startedAt)/60000));

 if(summary)return <>
  <Card title="نتيجة الاختبار الشامل">
   <Text testID="exam-percent" style={{fontSize:40,fontWeight:'700',color:summary.percent>=80?colors.green:colors.goldDeep,textAlign:'center'}}>{arNum(summary.percent)}٪</Text>
   <Text testID="exam-grade" style={{fontSize:18,fontWeight:'700',color:colors.ink,textAlign:'center'}}>{examGradeAr(summary.percent).label}</Text>
   <Body bold>{arNum(summary.correct)} صحيحة من {arNum(summary.total)} · نحو {arNum(minutes)} دقيقة</Body>
   {summary.wrongQuestions.length>0?<Body testID="exam-wrong">أخطأت في {arNum(summary.wrongQuestions.length)} {summary.wrongQuestions.length===1?'سؤال':'أسئلة'}: رقم {summary.wrongQuestions.map(arNum).join('، ')}</Body>:<Body>لا أخطاء. أحسنت.</Body>}
   {QUIZ_MODES.filter(m=>summary.byMode[m]).map(m=><Body key={m}>{QUIZ_MODE_AR[m]}: {arNum(summary.byMode[m]!.correct)} من {arNum(summary.byMode[m]!.total)}</Body>)}
   <Muted>مقارنة نصية فقط، وليست تقييمًا للتجويد. الآيات التي أخطأت فيها تدخل اختبارك القادم حتى تجيبها صحيحة. النتيجة تبقى على جهازك ولا تغيّر وردك أو محفوظك.</Muted>
  </Card>
  {reviewed.some(r=>!r.ok)&&<Card title="مراجعة الأخطاء"><View testID="exam-review" style={{gap:8}}>{reviewed.map((r,i)=>r.ok?null:<View key={r.q.key} style={{borderBottomWidth:1,borderColor:colors.line,paddingBottom:8,gap:2}}>
   <Body bold>سؤال {arNum(i+1)} — {QUIZ_MODE_AR[r.q.mode]} · {surahName(r.q.surah)} {arNum(r.q.ayah)}</Body>
   <Body>إجابتك: {r.given?(r.given.length>120?r.given.slice(0,120)+'…':r.given):'لم تُجب'}</Body>
   <Text style={{fontFamily:QURAN_FONT,fontSize:20,lineHeight:38,color:colors.ink,textAlign:'right'}}>الصحيح: {r.q.mode==='order'?r.q.expected.split(',').map(n=>arNum(Number(n))).join(' ← '):r.q.mode==='surah'?'سورة '+surahName(r.q.surah):toDisplayText(r.q.expected)}</Text></View>)}</View>
   <Btn testID="exam-retry-wrong" kind="primary" title={`أعد الأخطاء فقط (${arNum(reviewed.filter(r=>!r.ok).length)})`} onPress={()=>retryWrong(reviewed.filter(r=>!r.ok).map(r=>r.q))}/></Card>}
  {summary.weak.length>0&&<Card title="آيات تحتاج مراجعة">{summary.weak.slice(0,12).map(x=><Body key={x.surah+'-'+x.from}>{segLabel(x)}</Body>)}
   <Btn testID="exam-retry-weak" kind="primary" title="اختبرني فيها مجددًا" onPress={()=>startExam(summary.weak)}/></Card>}
  <Card><History list={hist}/></Card>
  <Row><Btn kind="primary" title="اختبار جديد" onPress={()=>startExam()}/><Btn title="الإعدادات" onPress={setup}/></Row>
 </>;

 return <>
 {!q&&<Card title="اختبر حفظك"><Body>أسئلة اختيار سريعة، وأسئلة المتشابهات، وتسميع كتابي من الحفظ، بثلاثة مستويات، مع سجل لنتائجك ومراجعة لأخطائك.</Body><Muted>اختياري ولا يتطلب حسابًا، ولا يُعد تقييمًا للتجويد. لا يغيّر وردك ولا محفوظك.{attempts?` · في هذه الجلسة: ${arNum(matched)} صحيحة من ${arNum(attempts)}`:''}</Muted></Card>}
 {!q?<Card title="إعداد الاختبار">
  <Row><Btn testID="quiz-kind-exam" kind={kind==='exam'?'primary':'default'} title="اختبار شامل" onPress={()=>{setKind('exam');setMsg('');}}/><Btn testID="quiz-kind-practice" kind={kind==='practice'?'primary':'default'} title="تدريب على نوع واحد" onPress={()=>{setKind('practice');setMsg('');}}/></Row>
  {kind==='exam'?<><Body bold>المستوى</Body>{QUIZ_LEVELS.map(l=><Pressable key={l} testID={'quiz-level-'+l} accessibilityRole="button" accessibilityState={{selected:level===l}} onPress={()=>setLevel(l)}
    style={{borderWidth:1,borderColor:level===l?colors.green:colors.line,backgroundColor:level===l?colors.greenSoft:colors.paper,borderRadius:14,padding:12,gap:2}}>
    <Text style={{color:colors.ink,fontWeight:'700',fontSize:16,textAlign:'right'}}>{QUIZ_LEVEL_AR[l].title}</Text><Text style={{color:colors.muted,fontSize:13,textAlign:'right'}}>{QUIZ_LEVEL_AR[l].sub}</Text></Pressable>)}
   <Muted>عدد ثابت من الأسئلة موزّعة على كل النطاق، بأنواع المستوى الذي تختاره. ما أخطأت فيه يعود في اختبارك القادم.</Muted></>:<Muted>اختر نوعًا واحدًا وتدرّب عليه بلا عدد محدد.</Muted>}
  <Body bold>نطاق الأسئلة</Body>
  <Row><Btn kind={scope==='saved'?'primary':'default'} title="من محفوظي" disabled={!saved.length} onPress={()=>{setScope('saved');setMsg('');}}/><Btn kind={scope==='surah'?'primary':'default'} title="من سورة" onPress={()=>{setScope('surah');setMsg('');}}/></Row>
  {!saved.length&&<><Muted>لم تحدّد محفوظًا بعد. يمكنك التدريب من أي سورة.</Muted><Btn kind="ghost" title="تحديد محفوظي" onPress={inventory}/></>}
  {scope==='surah'&&<><Body bold>{surahName(surah)}</Body><Btn title="اختر السورة" onPress={()=>{setChoose(v=>!v);setQuery('');setLimit(12);}}/>
  {choose&&<><Field label="ابحث عن سورة" value={query} onChangeText={v=>{setQuery(v);setLimit(12);}}/><Row>{choices.slice(0,limit).map(s=><Btn key={s.n} small title={arNum(s.n)+' '+s.name} onPress={()=>{setSurah(s.n);setChoose(false);setMsg('');}}/>)}</Row>{choices.length>limit&&<Btn small title="عرض سور أخرى" onPress={()=>setLimit(v=>v+12)}/>}</>}</>}
  {kind==='exam'?<><Body bold>عدد الأسئلة</Body><Row>{EXAM_SIZES.map(n=><Btn key={n} testID={'exam-size-'+n} kind={size===n?'primary':'default'} title={arNum(n)} onPress={()=>setSize(n)}/>)}</Row><Field label="أو اكتب عددًا (٣–٥٠)" testID="exam-size-custom" keyboardType="number-pad" value={EXAM_SIZES.includes(size as never)?'':String(size)} onChangeText={t=>{const n=((t:string)=>Number(String(t).replace(/[٠-٩]/g,d=>String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))))(t);if(Number.isInteger(n)&&n>=3&&n<=50)setSize(n);}}/></>
   :<><Body bold>نوع الاختبار</Body><Row>{QUIZ_MODES.map(m=><Btn key={m} testID={'quiz-mode-'+m} kind={mode===m?'primary':'default'} title={QUIZ_MODE_AR[m]} onPress={()=>{setMode(m);setMsg('');}}/>)}</Row></>}
  <Body bold>وقت كل سؤال</Body><Row>{TIMERS.map(t=><Btn key={t} testID={'quiz-timer-'+t} kind={timer===t?'primary':'default'} title={t?arNum(t)+' ثانية':'بلا وقت'} onPress={()=>setTimer(t)}/>)}</Row>
  <Btn testID="quiz-start" kind="primary" title={kind==='exam'?'ابدأ الاختبار الشامل':'ابدأ التدريب'} onPress={()=>kind==='exam'?startExam():start()} />
  <History list={hist}/>
  {last&&kind==='exam'&&<><Muted>آخر اختبار: {arNum(last.correct)} من {arNum(last.total)}{last.weak.length?' · آيات أخطأت فيها وستدخل اختبارك القادم: '+last.weak.slice(0,3).map(segLabel).join('، ')+(last.weak.length>3?'…':''):''}</Muted>
   {last.weak.length>0&&<Btn kind="ghost" title="اختبرني في أخطائي فقط" onPress={()=>startExam(last.weak)}/>}</>}
 </Card>:<Card title={(title?title+' · ':'')+(exam?'سؤال '+arNum(idx+1)+' من '+arNum(exam.length)+' — ':'')+QUIZ_MODE_AR[q.mode]}>
  {done&&<Body bold>{refLine(q,done)}</Body>}
  {timer>0&&!done&&<Muted>الوقت المتبقي: {arNum(Math.max(0,left))} ثانية</Muted>}
  <Prompt q={q} answered={done}/>
  {q.choices?<View style={{gap:8}}>{q.choices.map((c,i)=><ChoiceButton key={i} testID={'quiz-choice-'+i} text={toDisplayText(c)} disabled={done} onPress={()=>chooseText(c)} state={done&&c===q.expected?'ok':done&&picked===c?'bad':'none'}/>)}</View>
  :q.order?<View style={{gap:8}}>{q.order.map(n=><ChoiceButton key={n} testID={'quiz-order-'+n} text={(seq.includes(n)?'('+arNum(seq.indexOf(n)+1)+') ':'')+toDisplayText(read(q.surah,n))} disabled={done||seq.includes(n)} onPress={()=>tapOrder(n)} state={seq.includes(n)?'picked':'none'}/>)}
   {!done&&seq.length>0&&<Btn small kind="ghost" testID="quiz-order-undo" title="تراجع خطوة" onPress={()=>setSeq(seq.slice(0,-1))}/>}</View>
  :q.mode==='surah'?<><Row>{q.options!.map(n=><Btn key={n} testID={'quiz-option-'+n} kind={done&&String(n)===q.expected?'good':done&&choice===n?'forgot':'default'} disabled={done} title={surahName(n)} onPress={()=>pick(n)}/>)}</Row>
   {!done&&<><Field label="أو اكتب اسم السورة" testID="quiz-surah-typed" value={answer} onChangeText={setAnswer} autoCorrect={false}/><Btn testID="quiz-surah-submit" title="تحقق" disabled={!answer.trim()} onPress={()=>pick(matchSurahName(answer,surahs().map(x=>x.name))??0)}/></>}</>
   :<Field label="إجابتك دون تشكيل" testID="quiz-answer" value={answer} onChangeText={setAnswer} editable={!done} multiline maxLength={QUIZ_INPUT_LIMIT} autoCorrect={false} />}
  {!done?<Row>{!CHOICE_MODES.includes(q.mode)&&<Btn testID="quiz-submit" kind="primary" title="تحقق من الإجابة" disabled={!answer.trim()} onPress={submit}/>}
   <Btn testID="quiz-skip" title={exam?'لا أعرف — التالي':'تخطَّ إلى سؤال آخر'} onPress={()=>exam?giveUp():start(q.key)}/></Row>:<>
   <Feedback q={q} result={result} choice={choice} picked={picked}/>
   {exam?<Btn testID="quiz-next" kind="primary" title={idx+1<exam.length?'السؤال التالي':'عرض النتيجة'} onPress={()=>void nextInExam()}/>
   :<Row><Btn testID="quiz-next" kind="primary" title="سؤال آخر" onPress={()=>start(q.key)}/><Btn title="أعد المحاولة" onPress={()=>{setAnswer('');setResult(null);setChoice(null);setPicked(null);setSeq([]);setDone(false);setMsg('');setLeft(timer);}}/></Row>}
  </>}
  <Btn kind="ghost" title={exam?'إنهاء الاختبار':'تغيير نوع الاختبار'} onPress={setup}/>
 </Card>}
 {msg!==''&&<Notice tone="info">{msg}</Notice>}
 </>;
}

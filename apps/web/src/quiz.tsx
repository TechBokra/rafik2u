import React,{useEffect,useMemo,useRef,useState} from 'react';
import { loadSimilarity } from './similar';
import { CHOICE_MODES,QUIZ_LEVELS,QUIZ_LEVEL_AR,QUIZ_LEVEL_MODES,gradeTextChoice,gradeOrder,examGradeAr,examTrend,pushExamHistory,similarAyahRefsOf,type ExamRecord,type QuizLevel, exactCoverage,ledgerEvidence,localToday,unionAyahRanges,rangesToSurahSegments,makeQuizQuestion,gradeQuizAnswer,gradeSurahChoice,buildExam,summarizeExam,updateWeakAyahs, similarSurahsOf, type QuizHints,matchSurahName,buildPlaylist,reciterById,EXAM_SIZES,QUIZ_MODES,QUIZ_MODE_AR,QUIZ_WORD_STATUS_AR,QUIZ_INPUT_LIMIT,SURAH_AYAH_COUNTS,type ExamAnswer,type ExamSummary,type QuizQuestion,type QuizMode,type QuranCharComparisonResult,type SurahAyahRange } from '@rafiq/core';
import { getAyah,surahs,toDisplayText } from '@rafiq/quran-text';
import { Card,arNum } from '@rafiq/web-shared';
import { useStore } from './store';
import { Passage } from './screens';
import { usePlayer } from './media';
const read=(s:number,a:number)=>getAyah(s,a).text;
const name=(n:number)=>surahs()[n-1].name;
const TIMERS=[0,30,60,120] as const;
type Kind='exam'|'practice';
type Last={at:number;total:number;correct:number;weak:SurahAyahRange[]};
const lastKey=(uid:string)=>'rafiq.exam.last.v1.'+uid;
const segLabel=(x:SurahAyahRange)=>name(x.surah)+' '+(x.from===x.to?arNum(x.from):arNum(x.from)+'–'+arNum(x.to));
const loadLast=(uid:string):Last|null=>{try{const r=localStorage.getItem(lastKey(uid));return r?JSON.parse(r):null;}catch{return null;}};
const histKey=(uid:string)=>'rafiq.exam.history.v1.'+uid;
const loadHist=(uid:string):ExamRecord[]=>{try{const r=localStorage.getItem(histKey(uid));return pushExamHistory(r?JSON.parse(r):[],null as never).slice(1);}catch{return [];}};
type Reviewed={q:QuizQuestion;ok:boolean;given:string};
/** Owner, 2 Jan 2027: history of exams on this device, with the trend of the last ones. */
function History({list}:{list:ExamRecord[]}){
 if(!list.length)return null;
 const t=examTrend(list), shown=list.slice(0,10).reverse();
 return <div className="rq-stack" data-testid="exam-history"><strong>سجل اختباراتك</strong>
  <div className="rq-bars" aria-label="نتائج آخر الاختبارات">{shown.map(x=><span key={x.at} title={arNum(x.percent)+'٪'} style={{height:Math.max(6,x.percent)+'%'}} className={'t-'+examGradeAr(x.percent).tone}/>)}</div>
  <p className="rq-small">آخر نتيجة {arNum(list[0].percent)}٪ ({examGradeAr(list[0].percent).label}) · {arNum(list.length)} {list.length===1?'اختبار':'اختبارات'}{t!==null?` · ${t>0?'تحسّن':t<0?'تراجع':'ثبات'} ${t?arNum(Math.abs(t))+' نقطة':''} عن الاختبارات السابقة`:''}</p></div>;
}

function QuizListen({q}:{q:QuizQuestion}){
 const p=usePlayer(), st=useStore(), label='سؤال الاختبار '+q.key;
 const mine=p.label===label&&(p.state.status==='playing'||p.state.status==='loading');
 if(!st.canListen)return null;
 return <button className="rq-btn" data-testid="quiz-listen" onClick={()=>mine?p.stop():p.play(buildPlaylist(reciterById(st.prefs.reciterId),{surah:q.surah,from:q.ayah,to:q.ayah,repeatEach:1,repeatRange:1}),label)}>{mine?'❚❚ إيقاف':'▶ استمع للآية من الشيخ'}</button>;
}
function Prompt({q,answered}:{q:QuizQuestion;answered:boolean}){
 if(q.mode==='nextWord')return <><p>اختر الكلمة التالية.</p><div className="rq-passage" lang="ar" data-testid="quiz-before">{toDisplayText(q.before??'')} …</div></>;
 if(q.mode==='nextChoice')return <><p>اختر الآية التالية لهذا النص.</p><Passage surah={q.surah} from={q.promptAyah!} to={q.promptAyah!} noNumbers={!answered}/></>;
 if(q.mode==='mutashabih')return <><p>آيات متشابهة: اختر الآية الصحيحة {q.promptAyah!<q.ayah?'بعد':'قبل'} هذا النص.</p><Passage surah={q.surah} from={q.promptAyah!} to={q.promptAyah!} noNumbers={!answered}/></>;
 if(q.mode==='order')return <p>رتّب هذه الآيات كما في المصحف: اضغطها بالترتيب.</p>;
 if(q.mode==='surah')return <><p>من أي سورة هذه الآية؟</p><div className="rq-passage" lang="ar">{toDisplayText(read(q.surah,q.ayah))}</div><QuizListen q={q}/></>;
 if(q.mode==='missing')return <><p>اكتب الكلمة الناقصة.</p><div className="rq-passage" lang="ar">{toDisplayText(q.before??'')} _____ {toDisplayText(q.after??'')}</div></>;
 if(q.mode==='written')return q.opening&&!answered?<><p>اكتب من حفظك الآية التي أولها:</p><div className="rq-passage" lang="ar" data-testid="quiz-opening">{toDisplayText(q.opening)} …</div></>:<p>اكتب الآية من حفظك.</p>;
 return <><p>{q.mode==='next'?'اكتب الآية التالية لهذا النص.':'اكتب الآية السابقة لهذا النص.'}</p><Passage surah={q.surah} from={q.promptAyah!} to={q.promptAyah!} noNumbers={!answered}/></>;
}
// Omar (0.7 review): no surah name and no ayah number while a question is open, in every quiz; both appear with the answer.
const refLine=(q:QuizQuestion,answered:boolean)=>!answered?'':name(q.surah)+(q.promptAyah?' · من الآية '+arNum(q.promptAyah):' · الآية '+arNum(q.ayah));

function Feedback({q,result,choice,picked}:{q:QuizQuestion;result:QuranCharComparisonResult|null;choice:number|null;picked:string|null}){
 if(q.mode==='nextWord'||q.mode==='nextChoice'||q.mode==='mutashabih'||q.mode==='order'){const ok=picked!==null&&(q.mode==='order'?gradeOrder(q,picked.split(',').map(Number)):gradeTextChoice(q,picked));
  return <><p data-testid="quiz-result" className={ok?'rq-success':'rq-error'}>{picked===null?'انتهى الوقت أو تخطيت السؤال.':ok?'إجابة صحيحة.':q.mode==='order'?'الترتيب الصحيح: '+q.expected.split(',').map(n=>arNum(Number(n))).join(' ← '):'الإجابة الصحيحة موضّحة.'}</p>
   {q.mode==='nextWord'?<div className="rq-passage" lang="ar">{toDisplayText(q.before??'')} <mark>{toDisplayText(q.expected)}</mark> …</div>:q.mode==='order'?<Passage surah={q.surah} from={q.ayah} to={q.ayah+q.order!.length-1}/>:<Passage surah={q.surah} from={Math.min(q.ayah,q.promptAyah!)} to={Math.max(q.ayah,q.promptAyah!)}/>}</>;}
 if(q.mode==='surah'){const ok=choice!==null&&gradeSurahChoice(q,choice);return <p data-testid="quiz-result" className={ok?'rq-success':'rq-error'}>{choice===null?'انتهى الوقت.':ok?'إجابة صحيحة.':'الإجابة: سورة '+name(q.surah)+'.'} (الآية {arNum(q.ayah)})</p>;}
 return <>
  <p data-testid="quiz-result" className={result?.isMemorizationCorrect?'rq-success':'rq-error'}>{!result?'انتهى الوقت أو تخطيت السؤال.':result.isMemorizationCorrect?'مطابقة نصية وفق قواعد المقارنة.':'راجع الاختلافات في إجابتك.'}</p>
  <strong>النص المرجعي (حفص)</strong><Passage surah={q.surah} from={q.ayah} to={q.ayah}/>
  {result?.alignedWords.filter(w=>w.status!=='correct').map(w=><div className="rq-task" key={w.id}><strong>{QUIZ_WORD_STATUS_AR[w.status]??w.status}</strong><p>كتبت: {w.userWordDisplay||'—'}</p><p className="rq-passage">المرجع: {toDisplayText(w.expectedWordDisplay)||'—'}</p></div>)}
 </>;
}

export function Quiz({inventory,preset,count,title}:{inventory:()=>void;preset?:readonly SurahAyahRange[]|null;count?:number;title?:string}){
 const st=useStore();
 const saved=useMemo(()=>st.snap?rangesToSurahSegments(unionAyahRanges(exactCoverage(st.snap).all,st.snap.exactLedger?ledgerEvidence(st.snap.exactLedger,localToday()).learned:[])):[],[st.snap]);
 const [kind,setKind]=useState<Kind>(saved.length?'exam':'practice');
 const [scope,setScope]=useState<'saved'|'surah'>(saved.length?'saved':'surah'),[surah,setSurah]=useState(114);
 const [mode,setMode]=useState<QuizMode>('written'),[size,setSize]=useState<number>(10),[timer,setTimer]=useState<number>(0);
 const [q,setQ]=useState<QuizQuestion|null>(null),[answer,setAnswer]=useState(''),[result,setResult]=useState<QuranCharComparisonResult|null>(null),[choice,setChoice]=useState<number|null>(null),[done,setDone]=useState(false),[msg,setMsg]=useState('');
 const [attempts,setAttempts]=useState(0),[matched,setMatched]=useState(0);
 const [level,setLevel]=useState<QuizLevel>('medium'),[picked,setPicked]=useState<string|null>(null),[seq,setSeq]=useState<number[]>([]),[reviewed,setReviewed]=useState<Reviewed[]>([]),[hist,setHist]=useState<ExamRecord[]>(()=>loadHist(st.uid));
 const [exam,setExam]=useState<QuizQuestion[]|null>(null),[idx,setIdx]=useState(0),[answers,setAnswers]=useState<ExamAnswer[]>([]),[summary,setSummary]=useState<ExamSummary|null>(null),[startedAt,setStartedAt]=useState(0);
 const [left,setLeft]=useState(0),[last,setLast]=useState<Last|null>(()=>loadLast(st.uid));
 const tick=useRef<ReturnType<typeof setInterval>|null>(null);
 const [hints,setHints]=useState<QuizHints|undefined>(undefined);
 useEffect(()=>{let live=true;loadSimilarity().then(({sim})=>{if(live)setHints({similarSurahs:(s,a)=>similarSurahsOf(sim,s,a),similarAyahs:(s,a)=>similarAyahRefsOf(sim,s,a)});}).catch(()=>undefined);return()=>{live=false;};},[]);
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
 /** «أعد الأخطاء فقط»: the same questions answered wrongly, in a new short exam. */
 const retryWrong=(qs:QuizQuestion[])=>{if(!qs.length)return;setExam(qs);setIdx(0);setAnswers([]);setReviewed([]);setSummary(null);setStartedAt(Date.now());show(qs[0]);};
 const record=(correct:boolean,given='')=>{
  setDone(true);setAttempts(n=>n+1);if(correct)setMatched(n=>n+1);
  if(exam&&q){setAnswers(a=>[...a,{key:q.key,mode:q.mode,surah:q.surah,ayah:q.ayah,correct}]);setReviewed(r=>[...r,{q,ok:correct,given}]);}
 };
 const choose=(text:string)=>{if(!q||done)return;setPicked(text);record(gradeTextChoice(q,text),text);};
 const tapOrder=(n:number)=>{if(!q||done||seq.includes(n))return;const next=[...seq,n];setSeq(next);if(next.length===q.order!.length){const v=next.join(',');setPicked(v);record(gradeOrder(q,next),next.map(x=>arNum(x)).join(' ← '));}};
 const submit=()=>{if(!q||done||!answer.trim())return;try{const r=gradeQuizAnswer(q,answer);setResult(r);record(r.isMemorizationCorrect,answer);setMsg('');}catch{setMsg('اكتب إجابة عربية معقولة الطول، ثم حاول مجددًا.');}};
 const pick=(n:number)=>{if(!q||done)return;setChoice(n);record(gradeSurahChoice(q,n),n?'سورة '+name(n):answer);};
 const giveUp=()=>{if(!q||done)return;record(false);};
 useEffect(()=>{
  if(tick.current)clearInterval(tick.current);
  if(!q||done||!timer)return;
  tick.current=setInterval(()=>setLeft(v=>v-1),1000);
  return()=>{if(tick.current)clearInterval(tick.current);};
 },[q,done,timer]);
 useEffect(()=>{if(timer&&q&&!done&&left<=0)giveUp();},[left]); // eslint-disable-line react-hooks/exhaustive-deps
 const nextInExam=()=>{
  if(!exam)return;
  if(idx+1<exam.length){setIdx(idx+1);show(exam[idx+1]);return;}
  const s=summarizeExam(answers);setSummary(s);setQ(null);
  const l={at:Date.now(),total:s.total,correct:s.correct,weak:updateWeakAyahs(last?.weak??[],answers)};setLast(l);
  const h=pushExamHistory(hist,{at:Date.now(),level:preset?.length?'custom':level,total:s.total,correct:s.correct,percent:s.percent,scope:scope==='saved'?'محفوظي':name(surah)});setHist(h);
  try{localStorage.setItem(lastKey(st.uid),JSON.stringify(l));localStorage.setItem(histKey(st.uid),JSON.stringify(h));}catch{/* storage unavailable */}
 };
 // 0.6 (Omar: memorize → listen → quiz): opened from the ward right after saving a segment.
 useEffect(()=>{if(preset?.length){setKind('exam');startExam(preset,count??size);}},[]); // eslint-disable-line react-hooks/exhaustive-deps
 const setup=()=>{setQ(null);setExam(null);setSummary(null);setAnswer('');setResult(null);setMsg('');};
 const minutes=Math.max(1,Math.round((Date.now()-startedAt)/60000));

 if(summary)return <>
  <Card title="نتيجة الاختبار الشامل">
   <div data-testid="exam-percent" style={{fontSize:'2.6rem',fontWeight:700,textAlign:'center',color:summary.percent>=80?'var(--rafiq-green)':'var(--rafiq-goldDeep)'}}>{arNum(summary.percent)}٪</div>
   <p data-testid="exam-grade" style={{textAlign:'center',fontWeight:700}}>{examGradeAr(summary.percent).label}{exam&&exam.some(x=>x.mode!==exam[0].mode)?'':''}</p>
   <h3 data-testid="exam-score">{arNum(summary.correct)} صحيحة من {arNum(summary.total)} · نحو {arNum(minutes)} دقيقة</h3>
   {summary.wrongQuestions.length>0?<p data-testid="exam-wrong">أخطأت في {arNum(summary.wrongQuestions.length)} {summary.wrongQuestions.length===1?'سؤال':'أسئلة'}: رقم {summary.wrongQuestions.map(arNum).join('، ')}</p>:<p>لا أخطاء. أحسنت.</p>}
   {QUIZ_MODES.filter(m=>summary.byMode[m]).map(m=><p key={m}>{QUIZ_MODE_AR[m]}: {arNum(summary.byMode[m]!.correct)} من {arNum(summary.byMode[m]!.total)}</p>)}
   <p className="rq-muted">مقارنة نصية فقط، وليست تقييمًا للتجويد. الآيات التي أخطأت فيها تدخل اختبارك القادم حتى تجيبها صحيحة. النتيجة تبقى على جهازك ولا تغيّر وردك أو محفوظك.</p>
  </Card>
  {reviewed.some(r=>!r.ok)&&<Card title="مراجعة الأخطاء"><div className="rq-stack" data-testid="exam-review">{reviewed.map((r,i)=>r.ok?null:<div className="rq-task" key={r.q.key}>
   <strong>سؤال {arNum(i+1)} — {QUIZ_MODE_AR[r.q.mode]} · {name(r.q.surah)} {arNum(r.q.ayah)}</strong>
   <p>إجابتك: {r.given?<span lang="ar">{r.given.length>120?r.given.slice(0,120)+'…':r.given}</span>:'لم تُجب'}</p>
   <p className="rq-passage" lang="ar">الصحيح: {r.q.mode==='order'?r.q.expected.split(',').map(n=>arNum(Number(n))).join(' ← '):r.q.mode==='surah'?'سورة '+name(r.q.surah):toDisplayText(r.q.expected)}</p></div>)}</div>
   <button className="rq-btn rq-btn--primary" data-testid="exam-retry-wrong" onClick={()=>retryWrong(reviewed.filter(r=>!r.ok).map(r=>r.q))}>أعد الأخطاء فقط ({arNum(reviewed.filter(r=>!r.ok).length)})</button></Card>}
  {summary.weak.length>0&&<Card title="آيات تحتاج مراجعة">{summary.weak.slice(0,12).map(x=><p key={x.surah+'-'+x.from}>{segLabel(x)}</p>)}
   <button className="rq-btn rq-btn--primary" data-testid="exam-retry-weak" onClick={()=>startExam(summary.weak)}>اختبرني فيها مجددًا</button></Card>}
  <Card><History list={hist}/></Card>
  <div className="rq-row"><button className="rq-btn rq-btn--primary" onClick={()=>startExam()}>اختبار جديد</button><button className="rq-btn" onClick={setup}>الإعدادات</button></div>
 </>;

 return <>
 {!q&&<Card title="اختبر حفظك"><p>أسئلة اختيار سريعة، وأسئلة المتشابهات، وتسميع كتابي من الحفظ، بثلاثة مستويات، مع سجل لنتائجك ومراجعة لأخطائك.</p><p className="rq-muted">اختياري ولا يتطلب حسابًا، ولا يُعد تقييمًا للتجويد. لا يغيّر وردك ولا محفوظك.{attempts?` · في هذه الجلسة: ${arNum(matched)} صحيحة من ${arNum(attempts)}`:''}</p></Card>}
 {!q?<Card title="إعداد الاختبار">
  <div className="rq-seg"><button data-testid="quiz-kind-exam" aria-pressed={kind==='exam'} onClick={()=>{setKind('exam');setMsg('');}}>اختبار شامل</button><button data-testid="quiz-kind-practice" aria-pressed={kind==='practice'} onClick={()=>{setKind('practice');setMsg('');}}>تدريب على نوع واحد</button></div>
  {kind==='exam'?<><strong>المستوى</strong><div className="rq-goals">{QUIZ_LEVELS.map(l=><button key={l} className="rq-goal" data-testid={'quiz-level-'+l} aria-pressed={level===l} onClick={()=>setLevel(l)}><strong>{QUIZ_LEVEL_AR[l].title}</strong><span className="rq-small">{QUIZ_LEVEL_AR[l].sub}</span></button>)}</div>
   <p className="rq-muted">عدد ثابت من الأسئلة موزّعة على كل النطاق، بأنواع المستوى الذي تختاره. ما أخطأت فيه يعود في اختبارك القادم.</p></>:<p className="rq-muted">اختر نوعًا واحدًا وتدرّب عليه بلا عدد محدد.</p>}
  <strong>نطاق الأسئلة</strong><div className="rq-seg"><button aria-pressed={scope==='saved'} disabled={!saved.length} onClick={()=>{setScope('saved');setMsg('');}}>من محفوظي</button><button aria-pressed={scope==='surah'} onClick={()=>{setScope('surah');setMsg('');}}>من سورة</button></div>
  {!saved.length&&<><p>لم تحدّد محفوظًا بعد. يمكنك التدريب من أي سورة.</p><button className="rq-btn rq-btn--ghost" onClick={inventory}>تحديد محفوظي</button></>}
  {scope==='surah'&&<label>السورة<select value={surah} onChange={e=>{setSurah(Number(e.target.value));setMsg('');}}>{surahs().map(s=><option value={s.n} key={s.n}>{arNum(s.n)}. {s.name}</option>)}</select></label>}
  {kind==='exam'?<><strong>عدد الأسئلة</strong><div className="rq-seg">{EXAM_SIZES.map(n=><button key={n} data-testid={'exam-size-'+n} aria-pressed={size===n} onClick={()=>setSize(n)}>{arNum(n)}</button>)}</div><label className="rq-small">أو عدد آخر (٣–٥٠) <input data-testid="exam-size-custom" type="number" min={3} max={50} value={size} onChange={e=>{const n=Number(e.target.value);if(Number.isInteger(n)&&n>=3&&n<=50)setSize(n);}} style={{width:'5em'}}/></label></>
   :<><strong>نوع الاختبار</strong><div className="rq-seg">{QUIZ_MODES.map(m=><button key={m} data-testid={'quiz-mode-'+m} aria-pressed={mode===m} onClick={()=>{setMode(m);setMsg('');}}>{QUIZ_MODE_AR[m]}</button>)}</div></>}
  <strong>وقت كل سؤال</strong><div className="rq-seg">{TIMERS.map(t=><button key={t} data-testid={'quiz-timer-'+t} aria-pressed={timer===t} onClick={()=>setTimer(t)}>{t?arNum(t)+' ثانية':'بلا وقت'}</button>)}</div>
  <button className="rq-btn rq-btn--primary" data-testid="quiz-start" onClick={()=>kind==='exam'?startExam():start()}>{kind==='exam'?'ابدأ الاختبار الشامل':'ابدأ التدريب'}</button>
  <History list={hist}/>
  {last&&kind==='exam'&&<><p className="rq-muted">آخر اختبار: {arNum(last.correct)} من {arNum(last.total)}{last.weak.length?' · آيات أخطأت فيها وستدخل اختبارك القادم: '+last.weak.slice(0,3).map(segLabel).join('، ')+(last.weak.length>3?'…':''):''}</p>
   {last.weak.length>0&&<button className="rq-btn rq-btn--ghost" onClick={()=>startExam(last.weak)}>اختبرني في أخطائي فقط</button>}</>}
 </Card>:<Card title={(title?title+' · ':'')+(exam?'سؤال '+arNum(idx+1)+' من '+arNum(exam.length)+' — ':'')+QUIZ_MODE_AR[q.mode]}>
  {done&&<strong data-testid="quiz-ref">{refLine(q,done)}</strong>}
  {timer>0&&!done&&<p className="rq-muted" role="timer">الوقت المتبقي: {arNum(Math.max(0,left))} ثانية</p>}
  <Prompt q={q} answered={done}/>
  {q.choices?<div className="rq-choices" role="group" aria-label="الخيارات">{q.choices.map((c,i)=><button key={i} lang="ar" className={'rq-choiceq'+(done&&c===q.expected?' ok':'')+(done&&picked===c&&c!==q.expected?' bad':'')} data-testid={'quiz-choice-'+i} disabled={done} onClick={()=>choose(c)}>{toDisplayText(c)}</button>)}</div>
  :q.order?<div className="rq-stack">{q.order.map(n=><button key={n} lang="ar" className={'rq-choiceq'+(seq.includes(n)?' picked':'')} data-testid={'quiz-order-'+n} disabled={done||seq.includes(n)} onClick={()=>tapOrder(n)}>{seq.includes(n)?<span className="rq-small">({arNum(seq.indexOf(n)+1)}) </span>:null}{toDisplayText(read(q.surah,n))}</button>)}
   {!done&&seq.length>0&&<button className="rq-btn rq-btn--ghost" data-testid="quiz-order-undo" onClick={()=>setSeq(seq.slice(0,-1))}>تراجع خطوة</button>}</div>
  :q.mode==='surah'?<><div className="rq-row">{q.options!.map(n=><button key={n} className={'rq-btn'+(done&&String(n)===q.expected?' rq-btn--primary':'')} data-testid={'quiz-option-'+n} disabled={done} onClick={()=>pick(n)}>{name(n)}</button>)}</div>
   {!done&&<div className="rq-row"><label>أو اكتب اسم السورة<input data-testid="quiz-surah-typed" value={answer} onChange={e=>setAnswer(e.target.value)} autoComplete="off"/></label><button className="rq-btn" data-testid="quiz-surah-submit" disabled={!answer.trim()} onClick={()=>pick(matchSurahName(answer,surahs().map(x=>x.name))??0)}>تحقق</button></div>}</>
   :<label>إجابتك دون تشكيل<textarea data-testid="quiz-answer" aria-label="إجابتك دون تشكيل" value={answer} onChange={e=>setAnswer(e.target.value)} disabled={done} maxLength={QUIZ_INPUT_LIMIT} spellCheck={false} autoCorrect="off" rows={4}/></label>}
  {!done?<div className="rq-row">{!CHOICE_MODES.includes(q.mode)&&<button className="rq-btn rq-btn--primary" data-testid="quiz-submit" disabled={!answer.trim()} onClick={submit}>تحقق من الإجابة</button>}<button className="rq-btn" data-testid="quiz-skip" onClick={()=>exam?giveUp():start(q.key)}>{exam?'لا أعرف — التالي':'تخطَّ إلى سؤال آخر'}</button></div>:<>
   <Feedback q={q} result={result} choice={choice} picked={picked}/>
   {exam?<button className="rq-btn rq-btn--primary" data-testid="quiz-next" onClick={nextInExam}>{idx+1<exam.length?'السؤال التالي':'عرض النتيجة'}</button>
   :<div className="rq-row"><button className="rq-btn rq-btn--primary" data-testid="quiz-next" onClick={()=>start(q.key)}>سؤال آخر</button><button className="rq-btn" onClick={()=>{setAnswer('');setResult(null);setChoice(null);setPicked(null);setSeq([]);setDone(false);setMsg('');setLeft(timer);}}>أعد المحاولة</button></div>}
  </>}
  <button className="rq-btn rq-btn--ghost" onClick={setup}>{exam?'إنهاء الاختبار':'تغيير نوع الاختبار'}</button>
 </Card>}
 {msg&&<p role="status" className="rq-note">{msg}</p>}
 </>;
}

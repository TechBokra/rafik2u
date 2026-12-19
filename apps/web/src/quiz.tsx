import React,{useMemo,useState} from 'react';
import { exactCoverage,ledgerEvidence,localToday,unionAyahRanges,rangesToSurahSegments,makeQuizQuestion,gradeQuizAnswer,QUIZ_MODES,QUIZ_MODE_AR,QUIZ_WORD_STATUS_AR,QUIZ_INPUT_LIMIT,SURAH_AYAH_COUNTS,type QuizQuestion,type QuizMode,type QuranCharComparisonResult } from '@rafiq/core';
import { getAyah,surahs,toDisplayText } from '@rafiq/quran-text';
import { Card,arNum } from '@rafiq/web-shared';
import { useStore } from './store';
import { Passage } from './screens';
const read=(s:number,a:number)=>getAyah(s,a).text;
export function Quiz({inventory}:{inventory:()=>void}){
 const st=useStore();
 const saved=useMemo(()=>st.snap?rangesToSurahSegments(unionAyahRanges(exactCoverage(st.snap).all,st.snap.exactLedger?ledgerEvidence(st.snap.exactLedger,localToday()).learned:[])):[],[st.snap]);
 const [scope,setScope]=useState<'saved'|'surah'>(saved.length?'saved':'surah'),[surah,setSurah]=useState(114);
 const [mode,setMode]=useState<QuizMode>('written'),[q,setQ]=useState<QuizQuestion|null>(null),[answer,setAnswer]=useState(''),[result,setResult]=useState<QuranCharComparisonResult|null>(null),[msg,setMsg]=useState('');
 const [attempts,setAttempts]=useState(0),[matched,setMatched]=useState(0);
 const start=(previous?:string)=>{
  const segments=scope==='saved'?saved:[{surah,from:1,to:SURAH_AYAH_COUNTS[surah-1]}];
  const question=makeQuizQuestion(segments,mode,read,Math.floor(Math.random()*1e9),previous);
  if(!question){setMsg('لا يوجد سؤال مناسب لهذا النطاق. اختر نوعًا آخر أو سورة أخرى.');return;}
  setQ(question);setAnswer('');setResult(null);setMsg('');
 };
 const submit=()=>{if(!q||result||!answer.trim())return;try{const r=gradeQuizAnswer(q,answer);setResult(r);setAttempts(n=>n+1);if(r.isMemorizationCorrect)setMatched(n=>n+1);setMsg('');}catch{setMsg('اكتب إجابة عربية معقولة الطول، ثم حاول مجددًا.');}};
 const setup=()=>{setQ(null);setAnswer('');setResult(null);setMsg('');};
 return <>
 <Card title="اختبر نفسك"><h3>محاولات الجلسة: {arNum(attempts)} · مطابقة نصية: {arNum(matched)}</h3><p className="rq-muted">تدريب كتابي اختياري، لا يتطلب حسابًا ولا يُعد تقييمًا للتجويد أو الإتقان. لا يؤثر على الورد اليومي.</p></Card>
 {!q?<Card title="إعداد الاختبار">
  <strong>نطاق الأسئلة</strong><div className="rq-seg"><button aria-pressed={scope==='saved'} disabled={!saved.length} onClick={()=>{setScope('saved');setMsg('');}}>من محفوظي</button><button aria-pressed={scope==='surah'} onClick={()=>{setScope('surah');setMsg('');}}>تدريب من سورة</button></div>
  {!saved.length&&<><p>لم تحدّد محفوظًا بعد. يمكنك التدريب من أي سورة.</p><button className="rq-btn rq-btn--ghost" onClick={inventory}>تحديد محفوظي</button></>}
  {scope==='surah'&&<label>السورة<select value={surah} onChange={e=>{setSurah(Number(e.target.value));setMsg('');}}>{surahs().map(s=><option value={s.n} key={s.n}>{arNum(s.n)}. {s.name}</option>)}</select></label>}
  <strong>نوع الاختبار</strong><div className="rq-seg">{QUIZ_MODES.map(m=><button key={m} data-testid={'quiz-mode-'+m} aria-pressed={mode===m} onClick={()=>{setMode(m);setMsg('');}}>{QUIZ_MODE_AR[m]}</button>)}</div>
  <button className="rq-btn rq-btn--primary" data-testid="quiz-start" onClick={()=>start()}>ابدأ الاختبار</button>
 </Card>:<Card title={QUIZ_MODE_AR[q.mode]}>
  <strong data-testid="quiz-ref">{surahs()[q.surah-1].name} · {q.promptAyah?('من الآية '+arNum(q.promptAyah)):('الآية '+arNum(q.ayah))}</strong>
  {q.mode==='written'?<p>اكتب الآية من حفظك.</p>:q.mode==='missing'?<><p>اكتب الكلمة الناقصة.</p><div className="rq-passage" lang="ar">{toDisplayText(q.before??'')} _____ {toDisplayText(q.after??'')}</div></>:<><p>{q.mode==='next'?'اكتب الآية التالية لهذا النص.':'اكتب الآية السابقة لهذا النص.'}</p><Passage surah={q.surah} from={q.promptAyah!} to={q.promptAyah!}/></>}
  <label>إجابتك دون تشكيل<textarea data-testid="quiz-answer" aria-label="إجابتك دون تشكيل" value={answer} onChange={e=>setAnswer(e.target.value)} disabled={!!result} maxLength={QUIZ_INPUT_LIMIT} spellCheck={false} autoCorrect="off" rows={4}/></label>
  {!result?<div className="rq-row"><button className="rq-btn rq-btn--primary" data-testid="quiz-submit" disabled={!answer.trim()} onClick={submit}>تحقق من الإجابة</button><button className="rq-btn" data-testid="quiz-skip" onClick={()=>start(q.key)}>تخطَّ إلى سؤال آخر</button></div>:<>
   <p data-testid="quiz-result" className={result.isMemorizationCorrect?'rq-success':'rq-error'}>{result.isMemorizationCorrect?'مطابقة نصية وفق قواعد المقارنة.':'راجع الاختلافات في إجابتك.'}</p>
   <strong>النص المرجعي (حفص)</strong><Passage surah={q.surah} from={q.ayah} to={q.ayah}/>
   {result.alignedWords.filter(w=>w.status!=='correct').map(w=><div className="rq-task" key={w.id}><strong>{QUIZ_WORD_STATUS_AR[w.status]??w.status}</strong><p>كتبت: {w.userWordDisplay||'—'}</p><p className="rq-passage">المرجع: {toDisplayText(w.expectedWordDisplay)||'—'}</p></div>)}
   <div className="rq-row"><button className="rq-btn rq-btn--primary" data-testid="quiz-next" onClick={()=>start(q.key)}>سؤال آخر</button><button className="rq-btn" onClick={()=>{setAnswer('');setResult(null);setMsg('');}}>أعد المحاولة</button></div>
  </>}
  <button className="rq-btn rq-btn--ghost" onClick={setup}>تغيير نوع الاختبار</button>
 </Card>}
 {msg&&<p role="status" className="rq-note">{msg}</p>}
 </>;
}

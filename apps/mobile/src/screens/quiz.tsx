import React,{useMemo,useState} from 'react';
import { Text } from 'react-native';
import { exactCoverage, ledgerEvidence, localToday, unionAyahRanges, rangesToSurahSegments, makeQuizQuestion, gradeQuizAnswer, QUIZ_MODES, QUIZ_MODE_AR, QUIZ_WORD_STATUS_AR, QUIZ_INPUT_LIMIT, SURAH_AYAH_COUNTS, type QuizMode, type QuizQuestion, type QuranCharComparisonResult } from '@rafiq/core';
import { getAyah,surahs,toDisplayText } from '@rafiq/quran-text';
import { useStore } from '../store';
import { Passage,QURAN_FONT,surahName } from '../quran';
import { colors } from '../theme';
import { arNum,Body,Btn,Card,Field,Muted,Notice,Row } from '../ui';
const read=(s:number,a:number)=>getAyah(s,a).text;
export function QuizScreen({inventory}:{inventory:()=>void}){
 const st=useStore();
 const saved=useMemo(()=>st.snap?rangesToSurahSegments(unionAyahRanges(exactCoverage(st.snap).all,st.snap.exactLedger?ledgerEvidence(st.snap.exactLedger,localToday()).learned:[])):[],[st.snap]);
 const [scope,setScope]=useState<'saved'|'surah'>(saved.length?'saved':'surah'),[surah,setSurah]=useState(114),[query,setQuery]=useState(''),[choose,setChoose]=useState(false),[limit,setLimit]=useState(12);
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
 const choices=surahs().filter(s=>!query.trim()||s.name.includes(query.trim())||String(s.n)===query.trim()||arNum(s.n)===query.trim());
 return <>
 <Card title="اختبر نفسك"><Body bold>محاولات الجلسة: {arNum(attempts)} · مطابقة نصية: {arNum(matched)}</Body><Muted>تدريب كتابي اختياري، لا يتطلب حسابًا ولا يُعد تقييمًا للتجويد أو الإتقان. لا يؤثر على الورد اليومي.</Muted></Card>
 {!q?<Card title="إعداد الاختبار">
  <Body bold>نطاق الأسئلة</Body>
  <Row><Btn kind={scope==='saved'?'primary':'default'} title="من محفوظي" disabled={!saved.length} onPress={()=>{setScope('saved');setMsg('');}}/><Btn kind={scope==='surah'?'primary':'default'} title="تدريب من سورة" onPress={()=>{setScope('surah');setMsg('');}}/></Row>
  {!saved.length&&<><Muted>لم تحدّد محفوظًا بعد. يمكنك التدريب من أي سورة.</Muted><Btn kind="ghost" title="تحديد محفوظي" onPress={inventory}/></>}
  {scope==='surah'&&<><Body bold>{surahName(surah)}</Body><Btn title="اختر السورة" onPress={()=>{setChoose(v=>!v);setQuery('');setLimit(12);}}/>
  {choose&&<><Field label="ابحث عن سورة" value={query} onChangeText={v=>{setQuery(v);setLimit(12);}}/><Row>{choices.slice(0,limit).map(s=><Btn key={s.n} small title={arNum(s.n)+' '+s.name} onPress={()=>{setSurah(s.n);setChoose(false);setMsg('');}}/>)}</Row>{choices.length>limit&&<Btn small title="عرض سور أخرى" onPress={()=>setLimit(v=>v+12)}/>}</>}</>}
  <Body bold>نوع الاختبار</Body><Row>{QUIZ_MODES.map(m=><Btn key={m} testID={'quiz-mode-'+m} kind={mode===m?'primary':'default'} title={QUIZ_MODE_AR[m]} onPress={()=>{setMode(m);setMsg('');}}/>)}</Row>
  <Btn testID="quiz-start" kind="primary" title="ابدأ الاختبار" onPress={()=>start()} />
 </Card>:<Card title={QUIZ_MODE_AR[q.mode]}>
  <Body bold>{surahName(q.surah)} · {q.promptAyah?('من الآية '+arNum(q.promptAyah)):('الآية '+arNum(q.ayah))}</Body>
  {q.mode==='written'?<Body>اكتب الآية من حفظك.</Body>:q.mode==='missing'?<><Body>اكتب الكلمة الناقصة.</Body><Text style={{fontFamily:QURAN_FONT,fontSize:26,lineHeight:48,color:colors.ink,textAlign:'center'}}>{toDisplayText(q.before??'')}  _____  {toDisplayText(q.after??'')}</Text></>:<><Body>{q.mode==='next'?'اكتب الآية التالية لهذا النص.':'اكتب الآية السابقة لهذا النص.'}</Body><Passage surah={q.surah} from={q.promptAyah!} to={q.promptAyah!}/></>}
  <Field label="إجابتك دون تشكيل" testID="quiz-answer" value={answer} onChangeText={setAnswer} editable={!result} multiline maxLength={QUIZ_INPUT_LIMIT} autoCorrect={false} />
  {!result?<Row><Btn testID="quiz-submit" kind="primary" title="تحقق من الإجابة" disabled={!answer.trim()} onPress={submit}/><Btn testID="quiz-skip" title="تخطَّ إلى سؤال آخر" onPress={()=>start(q.key)}/></Row>:<>
   <Notice tone={result.isMemorizationCorrect?'ok':'info'}>{result.isMemorizationCorrect?'مطابقة نصية وفق قواعد المقارنة.':'راجع الاختلافات في إجابتك.'}</Notice>
   <Body bold>النص المرجعي (حفص)</Body><Passage surah={q.surah} from={q.ayah} to={q.ayah}/>
   {result.alignedWords.filter(w=>w.status!=='correct').map(w=><Card key={w.id}><Body bold>{QUIZ_WORD_STATUS_AR[w.status]??w.status}</Body><Body>كتبت: {w.userWordDisplay||'—'}</Body><Text style={{fontFamily:QURAN_FONT,fontSize:24,color:colors.ink,textAlign:'right'}}>المرجع: {toDisplayText(w.expectedWordDisplay)||'—'}</Text></Card>)}
   <Row><Btn testID="quiz-next" kind="primary" title="سؤال آخر" onPress={()=>start(q.key)}/><Btn title="أعد المحاولة" onPress={()=>{setAnswer('');setResult(null);setMsg('');}}/></Row>
  </>}
  <Btn kind="ghost" title="تغيير نوع الاختبار" onPress={setup}/>
 </Card>}
 {msg!==''&&<Notice tone="info">{msg}</Notice>}
 </>;
}

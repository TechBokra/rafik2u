import { compareAyahWithCharacterDiff, type QuranCharComparisonResult } from './quran/textDiff';
import { ayahRangeFromSurah, normalizeAyahRanges, rangesToSurahSegments, subtractAyahRanges, type SurahAyahRange } from './ayahRanges';
import { SURAH_AYAH_COUNTS } from './quranIndex';
export const QUIZ_MODES = ['written','missing','next','previous','surah','nextWord','nextChoice','order','mutashabih'] as const;
export type QuizMode = typeof QUIZ_MODES[number];
export const QUIZ_MODE_AR: Record<QuizMode,string> = {written:'تسميع كتابي',missing:'كلمة ناقصة',next:'الآية التالية',previous:'الآية السابقة',surah:'من أي سورة؟',
  nextWord:'الكلمة التالية',nextChoice:'اختر الآية التالية',order:'رتّب الآيات',mutashabih:'المتشابهات'};
/** Owner, 2 Jan 2027: levels. Easy = quick choices; medium adds typing a word and the look-alike ayahs; master = writing from memory. */
export const QUIZ_LEVELS = ['easy','medium','master'] as const;
export type QuizLevel = typeof QUIZ_LEVELS[number];
export const QUIZ_LEVEL_AR: Record<QuizLevel,{title:string;sub:string}> = {
  easy:{title:'سهل',sub:'اختيار سريع: الكلمة التالية، الآية التالية، رتّب الآيات، من أي سورة'},
  medium:{title:'متوسط',sub:'اختيار وكتابة كلمة، مع أسئلة المتشابهات'},
  master:{title:'متقن',sub:'تسميع كتابي من الحفظ، والتالية والسابقة، والمتشابهات'},
};
export const QUIZ_LEVEL_MODES: Record<QuizLevel, readonly QuizMode[]> = {
  easy:['nextWord','nextChoice','order','surah'],
  medium:['nextWord','mutashabih','missing','nextChoice','surah','order'],
  master:['written','mutashabih','next','previous','missing'],
};
/** The five original types (the default mix of the comprehensive exam before levels). */
export const CLASSIC_QUIZ_MODES: readonly QuizMode[] = ['written','missing','next','previous','surah'];
/** Modes answered by choosing (no keyboard). */
export const CHOICE_MODES: readonly QuizMode[] = ['surah','nextWord','nextChoice','order','mutashabih'];
/** `opening`: the ayah's first words, shown instead of its number (written mode). `options`: surah numbers (surah mode). */
export type QuizQuestion = { mode:QuizMode; surah:number; ayah:number; promptAyah?:number; before?:string; after?:string; expected:string; key:string; opening?:string; options?:number[];
  /** nextWord / nextChoice / mutashabih: canonical texts to choose from (one is `expected`). */ choices?:string[];
  /** order: the ayah numbers shown shuffled; `expected` is the right order joined by commas. */ order?:number[] };
export const QUIZ_INPUT_LIMIT = 1800;
const words = (s:string) => s.trim().split(/\s+/).filter(Boolean);
const lexical = (w:string) => /[\u0621-\u063A\u0641-\u064A\u0671]/.test(w);
type Ranges = SurahAyahRange[];
const segmentsOf=(segments:readonly SurahAyahRange[]):Ranges=>rangesToSurahSegments(normalizeAyahRanges(segments.map(ayahRangeFromSurah)));
const rand=(seed:number,i:number)=>{let x=(Math.floor(Math.abs(seed))+Math.imul(i+1,0x9E3779B1))>>>0;x^=x>>>16;x=Math.imul(x,0x45d9f3b)>>>0;x^=x>>>16;return x>>>0;};
/** First words that identify an ayah without revealing most of it; null when the ayah is too short. */
export function ayahOpening(canonical:string):string|null{
  const ws=words(canonical);
  if(ws.length>=5)return ws.slice(0,2).join(' ');
  if(ws.length>=3)return ws[0];
  return null;
}
/** Optional hints: surahs of look-alike ayahs (QUL similar-ayah / mutashabihat) make harder «من أي سورة؟» distractors. */
export type QuizHints = { similarSurahs?: (surah:number, ayah:number)=>readonly number[]; similarAyahs?: (surah:number, ayah:number)=>readonly {surah:number;ayah:number}[] };
function surahOptions(ranges:Ranges,surah:number,seed:number,similar:readonly number[]=[]):number[]{
  const hard=[...new Set(similar)].filter(n=>n!==surah&&n>=1&&n<=114).slice(0,3);   // Omar 0.7: options felt easy; use up to 3 look-alike surahs
  const pool=[...new Set(ranges.map(r=>r.surah))].filter(n=>n!==surah&&!hard.includes(n));
  for(let d=1;pool.length<8&&d<114;d++)for(const n of [surah+d,surah-d])if(n>=1&&n<=114&&n!==surah&&!pool.includes(n)&&!hard.includes(n))pool.push(n);
  const shuffle=(a:number[],salt:number)=>{for(let i=a.length-1;i>0;i--){const j=rand(seed,salt+i)%(i+1);[a[i],a[j]]=[a[j],a[i]];}return a;};
  const all=[surah,...hard,...shuffle(pool,200).slice(0,3-hard.length)];
  for(let i=all.length-1;i>0;i--){const j=rand(seed,100+i)%(i+1);[all[i],all[j]]=[all[j],all[i]];}
  return all;
}
/** One question of `mode` about this ayah, or null when the mode does not fit it (e.g. no next ayah inside the segment). */
function questionAt(ranges:Ranges,mode:QuizMode,surah:number,ayah:number,textAt:(s:number,a:number)=>string,seed:number,i:number,hints?:QuizHints):{q:QuizQuestion;exact:boolean}|null{
  const seg=ranges.find(r=>r.surah===surah&&r.from<=ayah&&r.to>=ayah);
  if(!seg)return null;
  if(mode==='next'&&ayah===seg.from)return null;
  if(mode==='previous'&&ayah===seg.to)return null;
  const canonical=textAt(surah,ayah);
  if(mode==='missing'){
    const ws=words(canonical), positions=ws.map((w,j)=>lexical(w)?j:-1).filter(j=>j>=0);
    if(positions.length<2)return null;
    const at=positions[Math.floor(Math.abs(seed+i))%positions.length];
    return {exact:true,q:{mode,surah,ayah,before:ws.slice(0,at).join(' '),after:ws.slice(at+1).join(' '),expected:ws[at],key:mode+':'+surah+':'+ayah+':'+at}};
  }
  const shuffle=<T,>(a:T[],salt:number)=>{for(let k=a.length-1;k>0;k--){const j=rand(seed,salt+i*31+k)%(k+1);[a[k],a[j]]=[a[j],a[k]];}return a;};
  const fold=(t:string)=>t.replace(/[\u064B-\u065F\u0670\u06D6-\u06ED\u0640]/g,'').replace(/[أإآٱ]/g,'ا').replace(/ى/g,'ي').replace(/ة/g,'ه');
  const distinctTexts=(cands:string[],n:number)=>{const seen=new Set([fold(canonical)]),out:string[]=[];for(const c of cands){const f=fold(c);if(!c||seen.has(f))continue;seen.add(f);out.push(c);if(out.length===n)break;}return out;};
  if(mode==='nextWord'){
    const ws=words(canonical), positions=ws.map((w,j)=>lexical(w)&&j>0?j:-1).filter(j=>j>=0);
    if(positions.length<2)return null;
    const at=positions[Math.floor(Math.abs(seed+i*7))%positions.length], right=ws[at];
    const pool:string[]=[];
    for(const r of hints?.similarAyahs?.(surah,ayah)??[]){const w=words(textAt(r.surah,r.ayah));if(w[at])pool.push(w[at]);}
    for(const d of [1,-1,2,-2,3,-3]){const a2=ayah+d;if(a2>=1&&a2<=SURAH_AYAH_COUNTS[surah-1])pool.push(...words(textAt(surah,a2)).filter(lexical));}
    pool.push(...ws.filter((w,j)=>lexical(w)&&j!==at));
    const seen=new Set([fold(right)]),wrong:string[]=[];
    for(const w of pool){const f=fold(w);if(seen.has(f))continue;seen.add(f);wrong.push(w);if(wrong.length===3)break;}
    if(wrong.length<3)return null;
    return {exact:true,q:{mode,surah,ayah,before:ws.slice(0,at).join(' '),expected:right,choices:shuffle([right,...wrong],300),key:mode+':'+surah+':'+ayah+':'+at}};
  }
  if(mode==='nextChoice'||mode==='mutashabih'){
    const prompt=ayah>seg.from?ayah-1:mode==='mutashabih'&&ayah<seg.to?ayah+1:null;
    if(prompt===null)return null;
    let others:string[];
    if(mode==='mutashabih'){
      others=distinctTexts((hints?.similarAyahs?.(surah,ayah)??[]).map(r=>textAt(r.surah,r.ayah)),3);
      if(others.length<1)return null;
    }else{
      const near:string[]=[];for(const d of [1,2,-2,3,-3,4,5]){const a2=ayah+d;if(a2>=1&&a2<=SURAH_AYAH_COUNTS[surah-1]&&a2!==prompt)near.push(textAt(surah,a2));}
      others=distinctTexts([...(hints?.similarAyahs?.(surah,ayah)??[]).slice(0,1).map(r=>textAt(r.surah,r.ayah)),...near],3);
      if(others.length<3)return null;
    }
    return {exact:true,q:{mode,surah,ayah,promptAyah:prompt,expected:canonical,choices:shuffle([canonical,...others],400),key:mode+':'+surah+':'+ayah}};
  }
  if(mode==='order'){
    const len=Math.min(4,seg.to-ayah+1);
    if(len<3)return null;
    const right=Array.from({length:len},(_,k)=>ayah+k);
    let shown=shuffle([...right],500);
    if(shown.every((x,k)=>x===right[k]))shown=[...right].reverse();
    return {exact:true,q:{mode,surah,ayah,order:shown,expected:right.join(','),key:mode+':'+surah+':'+ayah}};
  }
  if(mode==='surah'){
    if(words(canonical).length<3)return null;   // very short ayahs (e.g. muqatta'at) recur across surahs
    return {exact:true,q:{mode,surah,ayah,expected:String(surah),options:surahOptions(ranges,surah,seed+i,hints?.similarSurahs?.(surah,ayah)??[]),key:mode+':'+surah+':'+ayah}};
  }
  if(mode==='written'){
    const opening=ayahOpening(canonical);
    return {exact:!!opening,q:{mode,surah,ayah,expected:canonical,key:mode+':'+surah+':'+ayah,...(opening?{opening}:{})}};
  }
  return {exact:true,q:{mode,surah,ayah,expected:canonical,key:mode+':'+surah+':'+ayah,promptAyah:mode==='next'?ayah-1:ayah+1}};
}
/** Question selection never crosses a surah or a gap in declared coverage.
 * The supplied text reader is read-only. The expected text is canonical, never rewritten. */
export function makeQuizQuestion(segments:readonly SurahAyahRange[], mode:QuizMode, textAt:(surah:number,ayah:number)=>string, seed:number, previousKey?:string, hints?:QuizHints):QuizQuestion|null {
  if(!Number.isFinite(seed))throw new RangeError('Invalid quiz seed');
  const ranges=segmentsOf(segments);
  const candidates:{surah:number;ayah:number}[]=[];
  for(const r of ranges)for(let a=r.from;a<=r.to;a++)candidates.push({surah:r.surah,ayah:a});
  if(!candidates.length)return null;
  const start=Math.floor(Math.abs(seed))%candidates.length;
  let fallback:QuizQuestion|null=null, loose:QuizQuestion|null=null;
  for(let i=0;i<candidates.length;i++){
    const {surah,ayah}=candidates[(start+i)%candidates.length];
    const r=questionAt(ranges,mode,surah,ayah,textAt,seed,i,hints);
    if(!r)continue;
    if(!r.exact){loose??=r.q;continue;}
    if(r.q.key!==previousKey)return r.q;
    fallback=r.q;
  }
  return fallback??loose;
}

export const EXAM_SIZES = [5,10,20] as const;
/**
 * A fixed-length exam spread evenly over every declared segment, rotating through every question type so that
 * each type appears whenever the exam is at least as long as the type list. Deterministic for a given seed.
 * `priority`: ayahs answered wrongly before; up to half of the exam is taken from them first (only where they lie
 * inside the declared segments), the rest is spread over everything.
 */
export function buildExam(segments:readonly SurahAyahRange[], textAt:(surah:number,ayah:number)=>string, count:number, seed:number, modes:readonly QuizMode[]=CLASSIC_QUIZ_MODES, priority:readonly SurahAyahRange[]=[], hints?:QuizHints):QuizQuestion[]{
  if(!Number.isFinite(seed)||!Number.isFinite(count))throw new RangeError('Invalid exam input');
  const ranges=segmentsOf(segments);
  const all:{surah:number;ayah:number}[]=[];
  for(const r of ranges)for(let a=r.from;a<=r.to;a++)all.push({surah:r.surah,ayah:a});
  const n=Math.max(0,Math.min(Math.floor(count),all.length));
  if(!n||!modes.length)return [];
  const pri=segmentsOf(priority);
  const priIdx=all.map((x,i)=>pri.some(r=>r.surah===x.surah&&r.from<=x.ayah&&r.to>=x.ayah)?i:-1).filter(i=>i>=0);
  const fromPri=Math.min(priIdx.length,Math.ceil(n/2));
  const out:QuizQuestion[]=[], keys=new Set<string>(), used=new Set<number>(), shift=rand(seed,7)%modes.length;
  const take=(i:number,order:readonly number[],base:number)=>{
    for(let t=0;t<modes.length;t++){
      const mode=modes[(i+shift+t)%modes.length];
      for(let k=0;k<order.length;k++){
        const idx=order[(base+k)%order.length];
        if(used.has(idx))continue;
        const r=questionAt(ranges,mode,all[idx].surah,all[idx].ayah,textAt,seed,i,hints);
        if(r&&r.exact&&!keys.has(r.q.key)){out.push(r.q);keys.add(r.q.key);used.add(idx);return true;}
      }
    }
    return false;
  };
  const priStride=priIdx.length/Math.max(1,fromPri);
  for(let i=0;i<fromPri;i++)take(i,priIdx,Math.floor(i*priStride));
  const allIdx=all.map((_,i)=>i), rest=n-out.length, stride=all.length/Math.max(1,rest);
  for(let j=0;j<rest;j++){const i=out.length;take(i,allIdx,Math.floor(j*stride)+rand(seed,i)%Math.max(1,Math.floor(stride)));}
  return out;
}
/** Carried list of ayahs to re-test: wrong answers are added, correctly answered ayahs leave it. */
export function updateWeakAyahs(previous:readonly SurahAyahRange[],answers:readonly ExamAnswer[]):SurahAyahRange[]{
  const one=(a:ExamAnswer)=>ayahRangeFromSurah({surah:a.surah,from:a.ayah,to:a.ayah});
  const ok=normalizeAyahRanges(answers.filter(a=>a.correct).map(one));
  const kept=subtractAyahRanges(normalizeAyahRanges(previous.map(ayahRangeFromSurah)),ok);
  const wrong=answers.filter(a=>!a.correct).map(one);
  return rangesToSurahSegments(normalizeAyahRanges([...kept,...wrong]));
}
export const gradeSurahChoice=(q:QuizQuestion,surah:number)=>q.mode==='surah'&&String(surah)===q.expected;
/** A chosen text (nextWord / nextChoice / mutashabih) is right only if it is exactly the expected canonical text. */
export const gradeTextChoice=(q:QuizQuestion,text:string)=>!!q.choices&&text===q.expected;
export const gradeOrder=(q:QuizQuestion,seq:readonly number[])=>q.mode==='order'&&seq.join(',')===q.expected;
/** Result wording (owner, 2 Jan 2027: a grade and a level, not only a number). */
export function examGradeAr(percent:number):{label:string;tone:'top'|'good'|'fair'|'low'}{
  if(percent>=90)return {label:'ممتاز',tone:'top'};
  if(percent>=75)return {label:'جيد جدًا',tone:'good'};
  if(percent>=60)return {label:'جيد',tone:'fair'};
  return {label:'يحتاج مراجعة',tone:'low'};
}
/** Exam history kept on the device (newest first, at most 30). */
export interface ExamRecord { at:number; level:QuizLevel|'custom'; total:number; correct:number; percent:number; scope:string }
export function pushExamHistory(list:readonly ExamRecord[]|null|undefined,rec:ExamRecord,max=30):ExamRecord[]{
  const clean=(Array.isArray(list)?list:[]).filter(x=>x&&Number.isFinite(x.at)&&Number.isFinite(x.percent));
  return [rec,...clean].slice(0,max);
}
/** Trend over the last exams: average of the newest 3 minus the 3 before them (null when too few). */
export function examTrend(list:readonly ExamRecord[]):number|null{
  if(list.length<4)return null;
  const avg=(xs:readonly ExamRecord[])=>xs.reduce((n,x)=>n+x.percent,0)/xs.length;
  return Math.round(avg(list.slice(0,3))-avg(list.slice(3,6)));
}
export type ExamAnswer = { key:string; mode:QuizMode; surah:number; ayah:number; correct:boolean };
export type ExamSummary = { total:number; correct:number; byMode:Partial<Record<QuizMode,{total:number;correct:number}>>; weak:SurahAyahRange[];
  /** 0–100, rounded; every wrong answer takes its share off (Omar, 0.7 review). */ percent:number;
  /** 1-based numbers of the questions answered wrongly, in exam order. */ wrongQuestions:number[] };
/** Weak ayahs are reported as merged segments, ready to be re-tested; nothing here changes memorization records. */
export function summarizeExam(answers:readonly ExamAnswer[]):ExamSummary{
  const byMode:ExamSummary['byMode']={};
  for(const a of answers){const m=byMode[a.mode]??={total:0,correct:0};m.total++;if(a.correct)m.correct++;}
  const wrong=answers.filter(a=>!a.correct).map(a=>ayahRangeFromSurah({surah:a.surah,from:a.ayah,to:a.ayah}));
  const correct=answers.filter(a=>a.correct).length;
  return {total:answers.length,correct,byMode,weak:rangesToSurahSegments(normalizeAyahRanges(wrong)),
    percent:answers.length?Math.round(correct*100/answers.length):0,
    wrongQuestions:answers.flatMap((a,i)=>a.correct?[]:[i+1])};
}
/** Bound runtime/input before using the existing orthography-aware comparison engine.
 * This is textual comparison, not a claim of mastery, recitation or tajweed accuracy. */
export function gradeQuizAnswer(question:QuizQuestion,input:string):QuranCharComparisonResult{
  if(!input.trim()||input.length>QUIZ_INPUT_LIMIT||words(input).length>180||words(input).some(w=>w.length>80))throw new RangeError('Invalid quiz answer length');
  if(!lexical(input))throw new RangeError('Arabic text required');
  return compareAyahWithCharacterDiff(input,question.expected);
}
export const QUIZ_WORD_STATUS_AR:Record<string,string>={correct:'مطابق',keyboard_variant:'اختلاف كتابة محتمل',spacing_variant:'اختلاف مسافات',partial_error:'اختلاف في الكلمة',missing_word:'كلمة ناقصة',extra_word:'كلمة زائدة'};
/** Typed answer to «من أي سورة؟»: tolerant of tashkeel, hamza/alif/ya/ta-marbuta forms, "سورة" and the article. */
const foldName=(t:string)=>t.normalize('NFC').replace(/[\u064B-\u065F\u0670\u06D6-\u06ED\u0640]/g,'').replace(/[أإآٱ]/g,'ا').replace(/ى/g,'ي').replace(/ة/g,'ه').replace(/ؤ/g,'و').replace(/ئ/g,'ي').replace(/^\s*سوره\s+/,'').replace(/\s+/g,' ').trim().replace(/^ال/,'');
export function matchSurahName(input:string,names:readonly string[]):number|null{
  const t=foldName(input);
  if(!t)return null;
  if(/^[0-9٠-٩]+$/.test(t)){const n=Number(t.replace(/[٠-٩]/g,d=>String('٠١٢٣٤٥٦٧٨٩'.indexOf(d))));return n>=1&&n<=names.length?n:null;}
  const i=names.findIndex(n=>foldName(n)===t);
  return i>=0?i+1:null;
}

import { compareAyahWithCharacterDiff, type QuranCharComparisonResult } from './quran/textDiff';
import { ayahRangeFromSurah, normalizeAyahRanges, rangesToSurahSegments, subtractAyahRanges, type SurahAyahRange } from './ayahRanges';
export const QUIZ_MODES = ['written','missing','next','previous','surah'] as const;
export type QuizMode = typeof QUIZ_MODES[number];
export const QUIZ_MODE_AR: Record<QuizMode,string> = {written:'تسميع كتابي',missing:'كلمة ناقصة',next:'الآية التالية',previous:'الآية السابقة',surah:'من أي سورة؟'};
/** `opening`: the ayah's first words, shown instead of its number (written mode). `options`: surah numbers (surah mode). */
export type QuizQuestion = { mode:QuizMode; surah:number; ayah:number; promptAyah?:number; before?:string; after?:string; expected:string; key:string; opening?:string; options?:number[] };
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
export type QuizHints = { similarSurahs?: (surah:number, ayah:number)=>readonly number[] };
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
export function buildExam(segments:readonly SurahAyahRange[], textAt:(surah:number,ayah:number)=>string, count:number, seed:number, modes:readonly QuizMode[]=QUIZ_MODES, priority:readonly SurahAyahRange[]=[], hints?:QuizHints):QuizQuestion[]{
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

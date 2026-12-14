import { compareAyahWithCharacterDiff, type QuranCharComparisonResult } from './quran/textDiff';
import { ayahRangeFromSurah, normalizeAyahRanges, rangesToSurahSegments, type SurahAyahRange } from './ayahRanges';
export const QUIZ_MODES = ['written','missing','next','previous'] as const;
export type QuizMode = typeof QUIZ_MODES[number];
export const QUIZ_MODE_AR: Record<QuizMode,string> = {written:'تسميع كتابي',missing:'كلمة ناقصة',next:'الآية التالية',previous:'الآية السابقة'};
export type QuizQuestion = { mode:QuizMode; surah:number; ayah:number; promptAyah?:number; before?:string; after?:string; expected:string; key:string };
export const QUIZ_INPUT_LIMIT = 1800;
const words = (s:string) => s.trim().split(/\s+/).filter(Boolean);
const lexical = (w:string) => /[\u0621-\u063A\u0641-\u064A\u0671]/.test(w);
/** Question selection never crosses a surah or a gap in declared coverage.
 * The supplied text reader is read-only. The expected text is canonical, never rewritten. */
export function makeQuizQuestion(segments:readonly SurahAyahRange[], mode:QuizMode, textAt:(surah:number,ayah:number)=>string, seed:number, previousKey?:string):QuizQuestion|null {
  if(!Number.isFinite(seed))throw new RangeError('Invalid quiz seed');
  const ranges=rangesToSurahSegments(normalizeAyahRanges(segments.map(ayahRangeFromSurah)));
  const candidates:{surah:number;ayah:number}[]=[];
  for(const r of ranges){
    const first=r.from+(mode==='next'?1:0), last=r.to-(mode==='previous'?1:0);
    for(let a=first;a<=last;a++)candidates.push({surah:r.surah,ayah:a});
  }
  if(!candidates.length)return null;
  const start=Math.floor(Math.abs(seed))%candidates.length;
  let fallback:QuizQuestion|null=null;
  for(let i=0;i<candidates.length;i++){
    const {surah,ayah}=candidates[(start+i)%candidates.length], canonical=textAt(surah,ayah);
    let q:QuizQuestion;
    if(mode==='missing'){
      const ws=words(canonical), positions=ws.map((w,j)=>lexical(w)?j:-1).filter(j=>j>=0);
      if(positions.length<2)continue;
      const at=positions[Math.floor(Math.abs(seed+i))%positions.length];
      q={mode,surah,ayah,before:ws.slice(0,at).join(' '),after:ws.slice(at+1).join(' '),expected:ws[at],key:mode+':'+surah+':'+ayah+':'+at};
    }else q={mode,surah,ayah,expected:canonical,key:mode+':'+surah+':'+ayah,...(mode==='next'?{promptAyah:ayah-1}:mode==='previous'?{promptAyah:ayah+1}:{})};
    if(q.key!==previousKey)return q;
    fallback=q;
  }
  return fallback;
}
/** Bound runtime/input before using the existing orthography-aware comparison engine.
 * This is textual comparison, not a claim of mastery, recitation or tajweed accuracy. */
export function gradeQuizAnswer(question:QuizQuestion,input:string):QuranCharComparisonResult{
  if(!input.trim()||input.length>QUIZ_INPUT_LIMIT||words(input).length>180||words(input).some(w=>w.length>80))throw new RangeError('Invalid quiz answer length');
  if(!lexical(input))throw new RangeError('Arabic text required');
  return compareAyahWithCharacterDiff(input,question.expected);
}
export const QUIZ_WORD_STATUS_AR:Record<string,string>={correct:'مطابق',keyboard_variant:'اختلاف كتابة محتمل',spacing_variant:'اختلاف مسافات',partial_error:'اختلاف في الكلمة',missing_word:'كلمة ناقصة',extra_word:'كلمة زائدة'};

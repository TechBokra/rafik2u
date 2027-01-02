/**
 * Bounded exact session ledger for vNext persistence.
 * One date code per learned ayah, and one date+rating code per reviewed ayah.
 * This keeps the worst case at 56 KB regardless of number of sessions.
 * Repositories must call applyExactSession against their fresh locked/transactional
 * snapshot and attach a unique session receipt before writing. No I/O here.
 */
import { ayahRangeFromPage, ayahRangeFromSurah, countAyahRanges, intersectAyahRanges, normalizeAyahRanges,
  rangesToSurahSegments, subtractAyahRanges, unionAyahRanges, type AyahIdRange } from './ayahRanges';
import { exactCoverage, exactNewAyahs, exactReviewWard, type ExactCoverageInput, type ExactReviewEvidence } from './exactWard';
import { type Direction, type Rating, type MemorizationPlan, goalPagesInOrder, goalSurahsInOrder, juzAyahIdRange, weekday } from './memorization';
import { TOTAL_AYAH_IDS, SURAH_AYAH_COUNTS } from './quranIndex';
import { dayQuota, planDebt, planFinish, planProgressFromLearned } from './planForecast';
import { gregorianLabel, hijriLabel } from './hijri';

const WIDTH = 4, RW = 5, DAY = 86400000;
const ZERO = '0000', ZERO_R = '00000', MAX_DAY = Date.parse('2100-01-01T00:00:00Z') / DAY;
const ratings: Record<Rating, string> = {good:'1',hard:'2',forgot:'3'};
const ratingOf: Record<string,Rating> = {'1':'good','2':'hard','3':'forgot'};
export interface ExactWardLedger { version: 1; learned: string; reviewed: string }
export interface ExactReceipt {id:string;date:string}
export function parseExactReceipts(raw: unknown): ExactReceipt[] {
  if(!Array.isArray(raw)||raw.length>200)throw new Error('Invalid exact receipts');
  const ids=new Set<string>();
  return raw.map(x=>{
    if(!x||typeof x!=='object'||Array.isArray(x)||Object.keys(x).length!==2||typeof x.id!=='string'||!/^[A-Za-z0-9_-]{1,100}$/.test(x.id)||typeof x.date!=='string'||ids.has(x.id))throw new Error('Invalid exact receipt');
    dateCode(x.date);ids.add(x.id);return {id:x.id,date:x.date};
  });
}
export const emptyExactLedger = (): ExactWardLedger => ({version:1,learned:ZERO.repeat(TOTAL_AYAH_IDS),reviewed:ZERO_R.repeat(TOTAL_AYAH_IDS)});
function dateCode(date: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new RangeError('Invalid ledger date');
  const ms = Date.parse(date+'T00:00:00Z');
  if (!Number.isFinite(ms) || ms < 0 || ms/DAY >= MAX_DAY || new Date(ms).toISOString().slice(0,10)!==date) throw new RangeError('Invalid ledger date');
  return (ms/DAY+1).toString(36).padStart(WIDTH,'0');
}
function codeDate(code: string): string {
  if (!/^[0-9a-z]{4}$/.test(code) || code===ZERO) throw new RangeError('Invalid ledger date code');
  const num=parseInt(code,36)-1;
  if(num<0||num>=MAX_DAY) throw new RangeError('Invalid ledger date code');
  return new Date(num*DAY).toISOString().slice(0,10);
}
export function parseExactLedger(raw: unknown): ExactWardLedger {
  if (!raw || typeof raw!=='object' || Array.isArray(raw)) throw new Error('Invalid exact ledger');
  const x=raw as Record<string,unknown>;
  if(Object.keys(x).length!==3 || x.version!==1 || typeof x.learned!=='string' || typeof x.reviewed!=='string'
    || x.learned.length!==TOTAL_AYAH_IDS*WIDTH || x.reviewed.length!==TOTAL_AYAH_IDS*RW) throw new Error('Invalid exact ledger');
  for(let i=0;i<TOTAL_AYAH_IDS;i++){
    const l: string=x.learned.slice(i*WIDTH,(i+1)*WIDTH);
    const r: string=x.reviewed.slice(i*RW,(i+1)*RW);
    if(l!==ZERO)codeDate(l);
    if(r!==ZERO_R){
      const d=r.slice(0,WIDTH),rating=r[WIDTH];
      codeDate(d);
      if(!ratingOf[rating]) throw new Error('Invalid exact review ledger');
    }
  }
  return {version:1,learned:x.learned,reviewed:x.reviewed};
}

export function ledgerEvidence(raw: unknown, today: string) {
  const ledger=parseExactLedger(raw), code=dateCode(today);
  const learned: AyahIdRange[]=[], learnedToday:AyahIdRange[]=[], reviews:ExactReviewEvidence[]=[];
  for(let i=0;i<TOTAL_AYAH_IDS;i++){
    const id=i+1,l=ledger.learned.slice(i*WIDTH,(i+1)*WIDTH),r=ledger.reviewed.slice(i*RW,(i+1)*RW);
    if(l>code || r.slice(0,WIDTH)>code) throw new Error('Future ledger evidence');
    if(l!==ZERO){learned.push({fromId:id,toId:id});if(l===code)learnedToday.push({fromId:id,toId:id});}
    if(r!==ZERO_R){
      const date=codeDate(r.slice(0,WIDTH)),rating=ratingOf[r[WIDTH]],last=reviews[reviews.length-1];
      if(last && last.date===date && last.rating===rating && last.range.toId===id-1) last.range.toId=id;
      else reviews.push({range:{fromId:id,toId:id},date,rating});
    }
  }
  return {ledger,learned:normalizeAyahRanges(learned),learnedToday:normalizeAyahRanges(learnedToday),reviews};
}
/** Learned ayahs grouped into runs with the same learned date (for plan catch-up and finish date). */
export function ledgerLearnedDates(raw: unknown): { range: AyahIdRange; date: string }[] {
  const ledger = parseExactLedger(raw), out: { range: AyahIdRange; date: string }[] = [];
  let prev = '';
  for (let i = 0; i < TOTAL_AYAH_IDS; i++) {
    const l = ledger.learned.slice(i * WIDTH, (i + 1) * WIDTH);
    if (l === ZERO) { prev = ''; continue; }
    const last = out[out.length - 1];
    if (last && l === prev && last.range.toId === i) last.range.toId = i + 1;
    else out.push({ range: { fromId: i + 1, toId: i + 1 }, date: codeDate(l) });
    prev = l;
  }
  return out;
}
export interface ExactSessionPolicy {
  scope: readonly AyahIdRange[];
  direction: Direction;
  /** Remaining daily work is recalculated from the ledger, not client screen state. */
  newAyahLimit:number;
  orderedPages?: readonly number[];
  newPageLimit?: number;
  reviewAyahLimit:number;
  /** revise plans (تعهّد): reviews are drawn only from this scope. */
  reviewScope?: readonly AyahIdRange[];
  studyDay:boolean;
}
function validateLimit(n:number) { if(!Number.isInteger(n)||n<0||n>TOTAL_AYAH_IDS)throw new RangeError('Invalid daily limit'); }
export function ledgerWard(snapshot:ExactCoverageInput,raw:unknown,today:string,policy:ExactSessionPolicy) {
  validateLimit(policy.newAyahLimit);validateLimit(policy.reviewAyahLimit);
  const state=ledgerEvidence(raw,today), coverage=exactCoverage(snapshot);
  const all=unionAyahRanges(coverage.all,state.learned);
  // After activation legacy writes are frozen: exact ward owns ALL coverage.
  const reviewPool=policy.reviewScope?intersectAyahRanges(subtractAyahRanges(all,state.learnedToday),policy.reviewScope):subtractAyahRanges(all,state.learnedToday);
  const newQuota=Math.max(0,policy.newAyahLimit-countAyahRanges(state.learnedToday));
  let newAyahs=policy.studyDay?exactNewAyahs(policy.scope,all,newQuota,policy.direction):[];
  if(policy.studyDay&&policy.orderedPages!==undefined){
    const limit=policy.newPageLimit??0;
    if(!Number.isInteger(limit)||limit<0||limit>604)throw new RangeError('Invalid page limit');
    const pages=[...new Set(policy.orderedPages)].map(page=>ayahRangeFromPage(page));
    const touched=pages.filter(p=>countAyahRanges(intersectAyahRanges([p],state.learnedToday))>0);
    const fresh=pages.filter(p=>!touched.includes(p)&&subtractAyahRanges([p],all).length>0).slice(0,Math.max(0,limit-touched.length));
    newAyahs=[...touched,...fresh].flatMap(p=>rangesToSurahSegments(subtractAyahRanges(intersectAyahRanges([p],policy.scope),all)));
  }
  const reviews=policy.studyDay?exactReviewWard(reviewPool,state.reviews,today,policy.reviewAyahLimit):[];
  return {newAyahs,reviews,all,learnedToday:countAyahRanges(state.learnedToday),
    reviewedToday:countAyahRanges(intersectAyahRanges(reviewPool,state.reviews.filter(e=>e.date===today).map(e=>e.range)))};
}

export interface ExactSessionInput { newRanges: readonly AyahIdRange[]; reviews: readonly {range:AyahIdRange;rating:Rating}[] }
/** Validates the exact currently offered work. No stale range may be written or
 * credited. Atomic idempotent session receipts belong to the repository layer. */
export function applyExactSession(snapshot:ExactCoverageInput,raw:unknown,today:string,policy:ExactSessionPolicy,input:ExactSessionInput) {
  const ledger=parseExactLedger(raw), code=dateCode(today), before=ledgerWard(snapshot,ledger,today,policy);
  const offeredNew=before.newAyahs.map(ayahRangeFromSurah), offeredReview=before.reviews.map(ayahRangeFromSurah);
  const learned=normalizeAyahRanges(input.newRanges);
  const requestedReviews=normalizeAyahRanges(input.reviews.map(x=>x.range));
  if(!learned.length&&!requestedReviews.length)throw new Error('Empty exact session');
  if(subtractAyahRanges(learned,offeredNew).length||subtractAyahRanges(requestedReviews,offeredReview).length)throw new Error('Stale or ineligible exact session');
  if(input.reviews.reduce((n,e)=>n+countAyahRanges([e.range]),0)!==countAyahRanges(requestedReviews))throw new Error('Overlapping review ratings');
  for(const e of input.reviews)if(!Object.prototype.hasOwnProperty.call(ratings,e.rating))throw new Error('Invalid self-rating');
  const l=Array.from({length:TOTAL_AYAH_IDS},(_,i)=>ledger.learned.slice(i*WIDTH,(i+1)*WIDTH));
  const r=Array.from({length:TOTAL_AYAH_IDS},(_,i)=>ledger.reviewed.slice(i*RW,(i+1)*RW));
  for(const x of learned)l.fill(code,x.fromId-1,x.toId);
  for(const x of input.reviews)r.fill(code+ratings[x.rating],x.range.fromId-1,x.range.toId);
  const next:ExactWardLedger={version:1,learned:l.join(''),reviewed:r.join('')};
  const after=ledgerWard(snapshot,next,today,policy);
  return {ledger:next,learned:countAyahRanges(learned),reviewed:countAyahRanges(requestedReviews),after};
}

/** Policy adapter from the existing configurable plan. No-plan learners get
 * review-only mode; 20 ayahs/day is the development default. */
export function exactPolicyForPlan(plan:MemorizationPlan|null,today:string,ledger?:unknown):ExactSessionPolicy {
  if(!plan)return {scope:[],direction:'forward',newAyahLimit:0,reviewAyahLimit:20,studyDay:true};
  const pages=goalPagesInOrder(plan);
  const scope=planScopeRanges(plan);
  if(plan.mode==='revise'){
    // تعهّد: no new memorization; the daily amount in pages over the scope, converted to its average ayahs.
    const perPage=countAyahRanges(scope)/Math.max(1,pages.length);
    return {scope,direction:plan.direction,newAyahLimit:0,reviewScope:normalizeAyahRanges(scope),
      reviewAyahLimit:Math.min(TOTAL_AYAH_IDS,Math.ceil(perPage*(plan.revisePagesPerDay??20))),
      studyDay:today>=plan.startDate&&plan.studyDays.includes(weekday(today))};
  }
  let ayahs=plan.unit==='ayah'?plan.newAyahsPerDay:0, pageLimit=plan.newPagesPerDay;
  let studyDay=today>=plan.startDate&&plan.studyDays.includes(weekday(today));
  // Omar 0.7 (Mahyay M06): after missed study days, spread the backlog or make it up on rest days.
  if(ledger&&plan.catchUp&&plan.catchUp!=='extend'){
    const prog=planProgressFromLearned(plan,scope,ledgerLearnedDates(ledger));
    const q=dayQuota(plan,today,planDebt(plan,prog,today));
    if(plan.unit==='ayah')ayahs=Math.min(TOTAL_AYAH_IDS,q);else pageLimit=Math.min(604,q);
    if(q>0)studyDay=true;
  }
  return {scope,direction:plan.direction,newAyahLimit:ayahs,
    ...(plan.unit==='page'?{orderedPages:pages,newPageLimit:pageLimit}:{}),
    reviewAyahLimit:Math.min(TOTAL_AYAH_IDS,plan.review.maxReviewPerDay*20),
    studyDay};
}
/** Merge latest bounded exact evidence; earlier learned dates are retained and
 * newer review dates win (same-day conflicting ratings use the stricter one). */
export function mergeExactLedgers(a:unknown,b:unknown):ExactWardLedger {
  const x=parseExactLedger(a),y=parseExactLedger(b),l:string[]=[],r:string[]=[];
  for(let i=0;i<TOTAL_AYAH_IDS;i++){
    const ax=x.learned.slice(i*WIDTH,(i+1)*WIDTH),by=y.learned.slice(i*WIDTH,(i+1)*WIDTH);
    const ar=x.reviewed.slice(i*RW,(i+1)*RW),br=y.reviewed.slice(i*RW,(i+1)*RW);
    l.push(ax===ZERO?by:by===ZERO?ax:ax<by?ax:by);
    r.push(ar>br?ar:br);
  }
  return {version:1,learned:l.join(''),reviewed:r.join('')};
}
export function coversExactLedger(cloud:ExactWardLedger|undefined,local:ExactWardLedger):boolean {
  if(!cloud)return false;
  const merged=mergeExactLedgers(cloud,local);
  return merged.learned===cloud.learned&&merged.reviewed===cloud.reviewed;
}
export function mergeExactReceipts(a:unknown,b:unknown):ExactReceipt[] {
  const m=new Map<string,ExactReceipt>();
  for(const x of [...parseExactReceipts(a),...parseExactReceipts(b)]){
    if(m.has(x.id)&&m.get(x.id)!.date!==x.date)throw new Error('Exact receipt conflict');
    m.set(x.id,x);
  }
  return [...m.values()].sort((x,y)=>y.date.localeCompare(x.date)||x.id.localeCompare(y.id)).slice(0,200);
}
/** Expected finish of a plan given the exact ledger (or nothing learned yet), with Hijri and Gregorian labels. */
/** The plan's scope as exact ayah ranges: chosen surahs, chosen juz pages, or the legacy page range. */
export function planScopeRanges(plan: MemorizationPlan): AyahIdRange[] {
  if (plan.surahs?.length || (plan.unit === 'ayah' && !plan.juzs?.length)) return goalSurahsInOrder(plan).map(surah => ayahRangeFromSurah({ surah, from: 1, to: SURAH_AYAH_COUNTS[surah - 1] }));
  if (plan.juzs?.length) return normalizeAyahRanges(plan.juzs.map(juzAyahIdRange));
  return goalPagesInOrder(plan).map(ayahRangeFromPage);
}
export function planFinishFromLedger(plan: MemorizationPlan, ledger: unknown | null, today: string) {
  const scope = planScopeRanges(plan);
  const prog = planProgressFromLearned(plan, scope, ledger ? ledgerLearnedDates(ledger) : []);
  const f = planFinish(plan, prog, today);
  return { ...f, total: prog.total, done: prog.done, unit: plan.unit, gregorian: gregorianLabel(f.date), hijri: hijriLabel(f.date) };
}

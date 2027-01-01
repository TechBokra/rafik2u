import {describe,it,expect} from 'vitest';
import {defaultPlan,planDebt,dayQuota,planFinish,tabularHijri,hijriLabel,exactPolicyForPlan,emptyExactLedger,applyExactSession,ledgerLearnedDates,validatePlan,type MemorizationPlan} from '../src';
// 2027-01-03 is a Sunday (weekday 0).
const plan=(o:Partial<MemorizationPlan>)=>defaultPlan('2027-01-03',{unit:'ayah',newAyahsPerDay:4,studyDays:[0,1,2,3,4],scope:{fromPage:582,toPage:604},direction:'backward',...o});
const prog=(done:number,byDate:Record<string,number>={})=>({total:100,done,byDate});
describe('plan catch-up (Mahyay M06 rules)',()=>{
 it('debt = scheduled doses since start minus learned, capped by what is left',()=>{
  const p=plan({});
  expect(planDebt(p,prog(4,{'2027-01-03':4}),'2027-01-05')).toBe(4);      // Mon missed
  expect(planDebt(p,prog(0),'2027-01-03')).toBe(0);
  expect(planDebt(p,{total:10,done:8,byDate:{}},'2027-01-10')).toBe(2);
 });
 it('extend keeps the dose, spread adds up to half a dose, rest uses rest days',()=>{
  expect(dayQuota(plan({catchUp:'extend'}),'2027-01-05',8)).toBe(4);
  expect(dayQuota(plan({catchUp:'spread'}),'2027-01-05',8)).toBe(6);
  expect(dayQuota(plan({catchUp:'spread'}),'2027-01-05',1)).toBe(5);
  expect(dayQuota(plan({catchUp:'rest'}),'2027-01-08',8)).toBe(4);        // Friday = rest day
  expect(dayQuota(plan({catchUp:'extend'}),'2027-01-08',8)).toBe(0);
  expect(dayQuota(plan({}),'2027-01-01',0)).toBe(0);                     // before start
 });
 it('finish date moves with the rule',()=>{
  const p={total:20,done:0,byDate:{}};
  expect(planFinish(plan({}),p,'2027-01-03').date).toBe('2027-01-07');     // 5 study days × 4
  expect(planFinish(plan({}),{total:20,done:0,byDate:{}},'2027-01-05').date).toBe('2027-01-11');
  expect(planFinish(plan({catchUp:'rest'}),{total:20,done:0,byDate:{}},'2027-01-05').date <= '2027-01-11').toBe(true);
  expect(planFinish(plan({}),{total:20,done:20,byDate:{}},'2027-01-05').date).toBe('2027-01-05');
 });
 it('validates the rule',()=>{expect(validatePlan(plan({catchUp:'x' as never}))).toContain('اختيار الأيام الفائتة غير معروف.');});
});
describe('exact ward uses the catch-up rule',()=>{
 it('spread gives more new ayahs after a missed day; extend does not',()=>{
  const snap={plan:null,progress:{},surahs:{},days:[],sessions:[]} as never;
  let led=emptyExactLedger();
  const sunday=exactPolicyForPlan(plan({catchUp:'spread'}),'2027-01-03',led);
  led=applyExactSession(snap,led,'2027-01-03',sunday,{newRanges:[{fromId:6231,toId:6234}],reviews:[]}).ledger;
  expect(ledgerLearnedDates(led)).toEqual([{range:{fromId:6231,toId:6234},date:'2027-01-03'}]);
  expect(exactPolicyForPlan(plan({catchUp:'spread'}),'2027-01-05',led).newAyahLimit).toBe(6);
  expect(exactPolicyForPlan(plan({catchUp:'extend'}),'2027-01-05',led).newAyahLimit).toBe(4);
  expect(exactPolicyForPlan(plan({catchUp:'rest'}),'2027-01-08',led)).toMatchObject({newAyahLimit:4,studyDay:true});
 });
});
describe('hijri',()=>{
 it('tabular conversion is within a day of Umm al-Qura',()=>{
  expect(tabularHijri('2027-02-08')).toMatchObject({y:1448,m:9});           // Ramadan 1448 begins ~8 Feb 2027
  expect(hijriLabel('2027-01-01')).toMatch(/رجب.*١٤٤٨/);
 });
});

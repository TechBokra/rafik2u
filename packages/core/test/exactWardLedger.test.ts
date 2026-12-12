import { describe, it, expect } from 'vitest';
import { ayahRangeFromSurah, encodeMemorizedInventory, emptyExactLedger, parseExactLedger, ledgerEvidence, ledgerWard, applyExactSession,
  type ExactSessionPolicy } from '../src';
const D='2026-12-12';
const range=(from:number,to:number)=>ayahRangeFromSurah({surah:2,from,to});
const seg=(from:number,to:number)=>({surah:2,from,to});
const snapshot={memorizedInventory:encodeMemorizedInventory([range(1,5),range(17,24)]),progress:{},surahs:{}};
const policy:ExactSessionPolicy={scope:[range(1,30)],direction:'forward',newAyahLimit:5,reviewAyahLimit:8,studyDay:true};
describe('exact session transaction primitives',()=>{
 it('persists fixed-size evidence without filling gaps or conflating declaration and learning',()=>{
  const empty=emptyExactLedger();
  const before=ledgerWard(snapshot,empty,D,policy);
  expect(before.newAyahs).toEqual([seg(6,10)]);
  expect(before.reviews).toEqual([seg(1,5),seg(17,19)]);
  const saved=applyExactSession(snapshot,empty,D,policy,{newRanges:[range(6,8)],reviews:[{range:range(1,5),rating:'good'}]});
  expect(saved.learned).toBe(3);expect(saved.reviewed).toBe(5);
  expect(saved.after.newAyahs).toEqual([seg(9,10)]);
  expect(saved.after.reviews).toEqual([seg(17,19)]);
  expect(ledgerEvidence(saved.ledger,D).learned).toEqual([range(6,8)]);
  expect(ledgerEvidence(saved.ledger,D).reviews).toEqual([{range:range(1,5),date:D,rating:'good'}]);
  expect(saved.ledger.learned).toHaveLength(24944);expect(saved.ledger.reviewed).toHaveLength(31180);
  expect(parseExactLedger(JSON.parse(JSON.stringify(saved.ledger)))).toEqual(saved.ledger);
 });
 it('rejects stale, unoffered, duplicate and overlapping review ranges',()=>{
  const empty=emptyExactLedger();
  const saved=applyExactSession(snapshot,empty,D,policy,{newRanges:[range(6,10)],reviews:[]});
  expect(()=>applyExactSession(snapshot,saved.ledger,D,policy,{newRanges:[range(6,10)],reviews:[]})).toThrow('Stale');
  expect(()=>applyExactSession(snapshot,empty,D,policy,{newRanges:[range(1,2)],reviews:[]})).toThrow('Stale');
  expect(()=>applyExactSession(snapshot,empty,D,policy,{newRanges:[],reviews:[{range:range(1,3),rating:'good'},{range:range(3,4),rating:'forgot'}]})).toThrow('Overlapping');
  expect(()=>applyExactSession(snapshot,empty,D,policy,{newRanges:[],reviews:[]})).toThrow('Empty');
 });
 it('does not review newly learned today and allows it the next day',()=>{
  const empty=emptyExactLedger();
  const saved=applyExactSession(snapshot,empty,D,policy,{newRanges:[range(6,10)],reviews:[]});
  expect(saved.after.newAyahs).toEqual([]);
  expect(saved.after.reviews).toEqual([seg(1,5),seg(17,19)]);
  const after=ledgerWard(snapshot,saved.ledger,'2026-12-13',{...policy,reviewAyahLimit:20});
  expect(after.reviews).toEqual([seg(1,10),seg(17,24)]);
  expect(after.newAyahs).toEqual([seg(11,15)]);
 });
 it('fails closed on corrupt or future ledger and on a rest day',()=>{
  const empty=emptyExactLedger();
  expect(()=>parseExactLedger({...empty,learned:'abcd'})).toThrow();
  expect(()=>parseExactLedger({...empty,reviewed:'00001'+empty.reviewed.slice(5)})).toThrow();
  expect(()=>applyExactSession(snapshot,empty,D,{...policy,studyDay:false},{newRanges:[range(6,10)],reviews:[]})).toThrow('Stale');
  const saved=applyExactSession(snapshot,empty,D,policy,{newRanges:[range(6,10)],reviews:[]});
  expect(()=>ledgerWard(snapshot,saved.ledger,'2026-12-11',policy)).toThrow('Future');
 });
});

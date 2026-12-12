import { describe, it, expect } from 'vitest';
import { ayahRangeFromSurah, encodeMemorizedInventory, emptyExactLedger, parseExactLedger, ledgerEvidence, ledgerWard, applyExactSession,
  localRepo, memoryKV, GUEST_KEY, guestDataHash, createLearnerSession, defaultPlan, guardedRepo, type CloudRepo, type ExactSessionPolicy } from '../src';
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

describe('guest exact ward storage under existing exclusive queue',()=>{
 it('commits once, persists across restart and keeps disjoint declaration',async()=>{
  const kv=memoryKV(),repo=localRepo(kv);
  await repo.declareMemorized('guest',[range(1,5),range(17,24)]);
  const hash=guestDataHash(await repo.load('guest'));
  const input={newRanges:[range(6,8)],reviews:[{range:range(1,5),rating:'good' as const}]};
  const [a,b]=await Promise.all([repo.commitExactSession('guest',D,policy,input,'s1'),localRepo(kv).commitExactSession('guest',D,policy,input,'s1')]);
  expect(a).toEqual({duplicate:false,learned:3,reviewed:5});expect(b.duplicate).toBe(true);
  const snap=await localRepo(kv).load('guest');
  expect(ledgerWard(snap,snap.exactLedger,D,policy).newAyahs).toEqual([seg(9,10)]);
  expect(guestDataHash(snap)).not.toBe(hash);
  expect(await repo.archiveAndResetIf(hash,'stale')).toBe('changed');
  await repo.declareMemorized('guest',[range(25,26)]);
  expect(JSON.parse((await kv.get(GUEST_KEY))!).v).toBe(3);
  expect((await repo.load('guest')).exactLedger).toEqual(snap.exactLedger);
 });
 it('rejects concurrent stale ranges instead of double counting',async()=>{
  const kv=memoryKV(),repo=localRepo(kv);
  await repo.declareMemorized('guest',[range(1,5)]);
  const input={newRanges:[range(6,10)],reviews:[]};
  const rs=await Promise.allSettled([repo.commitExactSession('guest',D,policy,input,'a'),repo.commitExactSession('guest',D,policy,input,'b')]);
  expect(rs.map(r=>r.status)).toEqual(['fulfilled','rejected']);
 });
 it('does not offer an exact guest ledger for account import until cloud parity',async()=>{
  const guest=localRepo(memoryKV()), account=localRepo(memoryKV());
  await guest.declareMemorized('guest',[range(1,5)]);
  await guest.commitExactSession('guest',D,policy,{newRanges:[range(6,8)],reviews:[]},'s1');
  let imports=0;
  const cloud:CloudRepo={...account,async importLocal(){imports++;return {plan:false,pages:0,surahs:0};}};
  const s=createLearnerSession({guest,cloud,today:()=>D});await s.init();
  await s.setOwner({kind:'account',uid:'A'});
  expect(s.state.importOffer).toBeNull();expect(s.state.guestStatus?.kind).toBe('check-failed');
  await expect(s.confirmImport()).rejects.toThrow();
  expect(imports).toBe(0);expect((await guest.load('guest')).exactLedger).toBeDefined();
 });
});

describe('exact activation',()=>{
 it('moves legacy-covered ayahs into the one exact review queue, without duplicating new work',async()=>{
  const repo=localRepo(memoryKV());await repo.savePlan('guest',defaultPlan(D));
  await repo.addInventory('guest',await repo.load('guest'),[2],D);
  await repo.activateExactWard('guest');
  const snap=await repo.load('guest');
  expect(ledgerWard(snap,snap.exactLedger,D,policy).reviews).toEqual([seg(1,5)]);
  expect(ledgerWard(snap,snap.exactLedger,D,policy).newAyahs).toEqual([seg(6,10)]);
  await expect(repo.addInventory('guest',snap,[3],D)).rejects.toThrow('exact coverage');
 });
 it('guarded exact methods reject a caller from a previously active owner',async()=>{
  const guest=localRepo(memoryKV()),account=localRepo(memoryKV());
  const cloud:CloudRepo={...account,async importLocal(){return {plan:false,pages:0,surahs:0};}};
  const s=createLearnerSession({guest,cloud,today:()=>D});await s.init();const repo=guardedRepo(s);
  await s.setOwner({kind:'account',uid:'A'});
  await expect(repo.activateExactWard!('guest')).rejects.toThrow();
  await repo.activateExactWard!('A');
  expect((await account.load('A')).exactLedger).toBeDefined();
  expect((await guest.load('guest')).exactLedger).toBeUndefined();
 });
});

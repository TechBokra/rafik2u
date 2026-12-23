// New inventory document: emulator only, no hosted writes.
import { after, before, beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { assertFails, assertSucceeds, initializeTestEnvironment } from '@firebase/rules-unit-testing';
import { collection, doc, getDoc, getDocs, deleteDoc, setDoc, runTransaction, serverTimestamp } from 'firebase/firestore';
let env;
before(async () => {
  if (!process.env.FIRESTORE_EMULATOR_HOST) throw new Error('Refusing to run without emulator');
  env = await initializeTestEnvironment({projectId:'demo-rafiq-inventory', firestore:{rules:readFileSync(new URL('../../firestore.rules',import.meta.url),'utf8')}});
});
beforeEach(async()=>{await env.clearFirestore();});
after(async()=>{await env?.cleanup();});
const A='student-a', B='student-b';
const db=(uid,claims)=>uid?env.authenticatedContext(uid,claims).firestore():env.unauthenticatedContext().firestore();
const ref=(f,uid=A,id='active')=>doc(f,'users',uid,'inventory',id);
const data=(bits='0'.repeat(6236))=>({version:1,bits,updatedAt:serverTimestamp()});
test('owner can create and update exact bounded bitmap without a plan; cannot delete before tombstone',async()=>{
  const f=db(A), r=ref(f);
  await assertSucceeds(setDoc(r,data('1'.repeat(6236))));
  await assertSucceeds(getDoc(r));
  await assertSucceeds(setDoc(r,data('10'.repeat(3118))));
  await assertSucceeds(getDocs(collection(f,'users',A,'inventory')));
  await assertFails(deleteDoc(r));
});
test('foreign and anonymous users cannot see or write; existing admin support is read-only',async()=>{
  await assertSucceeds(setDoc(ref(db(A)),data()));
  for(const f of [db(B),db(),db(B,{tester:true}),db(B,{teacher:true})]){
    await assertFails(getDoc(ref(f)));await assertFails(setDoc(ref(f),data()));
  }
  const admin=db(B,{admin:true});
  await assertSucceeds(getDoc(ref(admin)));await assertFails(setDoc(ref(admin),data()));
});
test('malformed inventory, wrong path, fake timestamp, extra keys denied',async()=>{
  const f=db(A), r=ref(f);
  for(const x of [data('0'),data('0'.repeat(6237)),data('x'.repeat(6236)),data('1'.repeat(6235)+'\n'),{...data(),version:2},{...data(),mastered:true},{...data(),updatedAt:new Date(0)}])
    await assertFails(setDoc(r,x));
  await assertFails(setDoc(ref(f,A,'other'),data()));
});
test('transactions preserve concurrent additions and reject writes after deletion tombstone',async()=>{
  const f=db(A), r=ref(f);
  await assertSucceeds(setDoc(r,data()));
  async function add(index){
    return runTransaction(f,async tx=>{
      const old=(await tx.get(r)).data().bits;
      tx.set(r,data(old.slice(0,index)+'1'+old.slice(index+1)));
    });
  }
  await Promise.all([add(7),add(23)]);
  const bits=(await getDoc(r)).data().bits;
  assert.equal(bits[7],'1');assert.equal(bits[23],'1');
  await assertSucceeds(setDoc(doc(f,'users',A),{deletionRequestedAt:serverTimestamp()}));
  await assertFails(setDoc(r,data())); await assertSucceeds(deleteDoc(r));
});

const exact=(learned='0'.repeat(24944),reviewed='0'.repeat(31180),receipts=[])=>({version:1,learned,reviewed,receipts,updatedAt:serverTimestamp()});
const legacyPage=(p)=>({page:p,stage:0,memorizedAt:'2026-12-12',nextReview:'2026-12-13',lastReviewed:'2026-12-12',reviews:0,lapses:0,origin:'inventory',lastSessionId:null,updatedAt:serverTimestamp()});
test('exact activation freezes legacy writes and retains read access',async()=>{
  const f=db(A), p=doc(f,'users',A,'pages','1'), q=doc(f,'users',A,'pages','2'), e=ref(f,A,'exact');
  await assertSucceeds(setDoc(p,legacyPage(1)));
  await assertSucceeds(setDoc(e,exact()));
  await assertSucceeds(getDoc(p));
  await assertFails(setDoc(q,legacyPage(2)));
  await assertFails(deleteDoc(e));
  await assertSucceeds(setDoc(ref(f),data()));
});
test('exact document is owner-only, bounded and timestamped; deletion stops updates',async()=>{
  const f=db(A), e=ref(f,A,'exact');
  for(const bad of [exact('0','0'),exact('x'.repeat(24943)+'!'),{...exact(),extra:true},{...exact(),updatedAt:new Date(0)},exact(undefined,undefined,Array(201).fill({id:'x'}))])
    await assertFails(setDoc(e,bad));
  await assertSucceeds(setDoc(e,exact()));
  await assertFails(getDoc(ref(db(B),A,'exact')));await assertFails(setDoc(ref(db(B),A,'exact'),exact()));
  await assertSucceeds(getDoc(ref(db(B,{admin:true}),A,'exact')));await assertFails(setDoc(ref(db(B,{admin:true}),A,'exact'),exact()));
  await assertSucceeds(setDoc(e,exact('0001'+'0'.repeat(24940))));
  await assertSucceeds(setDoc(doc(f,'users',A),{deletionRequestedAt:serverTimestamp()}));
  await assertFails(setDoc(e,exact()));await assertSucceeds(deleteDoc(e));
});

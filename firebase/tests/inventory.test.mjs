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

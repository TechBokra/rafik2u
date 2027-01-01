import {describe,it,expect} from 'vitest';
import {startKhatma,khatmaToday,khatmaTarget,markKhatmaRead} from '../src';
describe('khatma (remaining pages ÷ remaining days)',()=>{
 it('first day of a 30-day khatma: 21 pages, ending on the last day',()=>{
  const k=startKhatma('2026-12-21',30);
  expect(khatmaToday(k,'2026-12-21')).toMatchObject({from:1,to:21,done:false,daysLeft:30,lastDay:'2027-01-19'});
  expect(khatmaTarget(k,'2027-01-19')).toBe(604);
 });
 it('a missed day spreads over the remaining days instead of doubling one day',()=>{
  const k=startKhatma('2026-12-21',30);
  const t=khatmaToday(k,'2026-12-23'); // 2 days missed: 604/28 → 22 pages, not 61
  expect(t).toMatchObject({from:1,to:22,daysLeft:28});
 });
 it("reading today does not shrink today's portion; tomorrow recomputes",()=>{
  let k=startKhatma('2026-12-21',30);
  k=markKhatmaRead(k,10,'2026-12-21');
  expect(khatmaToday(k,'2026-12-21')).toMatchObject({from:11,to:21,done:false});
  k=markKhatmaRead(k,30,'2026-12-21');
  expect(khatmaToday(k,'2026-12-21')).toMatchObject({done:true});
  expect(khatmaToday(k,'2026-12-22')).toMatchObject({from:31,to:50}); // ceil(574/29) = 20
 });
 it('splits what is left of today over five prayers, contiguously',()=>{
  const t=khatmaToday(startKhatma('2026-12-21',30),'2026-12-21');
  expect(t.perPrayer).toEqual([[1,5],[6,9],[10,13],[14,17],[18,21]]);
 });
 it('never lowers progress and records completion once',()=>{
  let k=markKhatmaRead(startKhatma('2026-12-21',7),300,'2026-12-24');
  k=markKhatmaRead(k,100,'2026-12-24');expect(k.pagesRead).toBe(300);
  k=markKhatmaRead(k,999,'2026-12-27');expect(k).toMatchObject({pagesRead:604,completedAt:'2026-12-27'});
  expect(khatmaToday(k,'2026-12-28').finished).toBe(true);
 });
});
import {editKhatmaDays as edit} from '../src';
describe('edit khatma days',()=>{it('keeps start and pages, never ends before today',()=>{
  const k={startDate:'2027-01-01',days:30,pagesRead:100};
  expect(edit(k,60,'2027-01-05')).toEqual({...k,days:60});
  expect(edit(k,2,'2027-01-05').days).toBe(5);
});});

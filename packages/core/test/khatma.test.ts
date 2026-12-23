import {describe,it,expect} from 'vitest';
import {startKhatma,khatmaToday,khatmaTarget,markKhatmaRead} from '../src';
describe('khatma',()=>{
 it('splits 604 pages over the chosen days and ends on the last day',()=>{
  const k=startKhatma('2026-12-21',30);
  expect(khatmaToday(k,'2026-12-21')).toMatchObject({from:1,to:21,done:false,behindDays:0,lastDay:'2027-01-19'});
  expect(khatmaTarget(k,'2027-01-19')).toBe(604);
  expect(khatmaTarget(k,'2027-03-01')).toBe(604);
 });
 it('catches up missed days and reports how far behind',()=>{
  const k=startKhatma('2026-12-21',30);
  const t=khatmaToday(k,'2026-12-23');
  expect(t).toMatchObject({from:1,to:61,behindDays:2});
  const k2=markKhatmaRead(k,61,'2026-12-23');
  expect(khatmaToday(k2,'2026-12-23')).toMatchObject({done:true,behindDays:0,percent:10});
 });
 it('never lowers progress and records completion once',()=>{
  let k=markKhatmaRead(startKhatma('2026-12-21',7),300,'2026-12-24');
  k=markKhatmaRead(k,100,'2026-12-24');expect(k.pagesRead).toBe(300);
  k=markKhatmaRead(k,999,'2026-12-27');expect(k).toMatchObject({pagesRead:604,completedAt:'2026-12-27'});
  expect(khatmaToday(k,'2026-12-28').finished).toBe(true);
 });
});

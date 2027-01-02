import {describe,it,expect} from 'vitest';
import {trackRecitation,joinSegments,recitationBoard} from '../src';
const exp='قُلْ هُوَ ٱللَّهُ أَحَدٌ ٱللَّهُ ٱلصَّمَدُ'.split(' ');
describe('research: recitation tracker',()=>{
 it('reveals only what was recited so far',()=>{
  expect(trackRecitation(exp,'قل هو الله').map(w=>w.status)).toEqual(['matched','matched','matched','pending','pending','pending']);
 });
 it('marks a differing word and a skipped word, keeps going',()=>{
  const t=trackRecitation(exp,'قل هو الله واحد الصمد');
  expect(t.map(w=>w.status)).toEqual(['matched','matched','matched','differs','skipped','matched']);
  expect(t[3].heard).toBe('واحد');
 });
 it('nothing heard: all pending',()=>{expect(trackRecitation(exp,'').every(w=>w.status==='pending')).toBe(true);});
});
describe('research: live segments and board',()=>{
 it('joins finished segments with the current one and drops punctuation/digits',()=>{
  expect(joinSegments(['قل هو الله أحد.'],'الله الصمد، 2')).toBe('قل هو الله أحد الله الصمد');
  expect(joinSegments([],'  ')).toBe('');
 });
 it('board lists differing and skipped words, never a score',()=>{
  const b=recitationBoard(trackRecitation(exp,'قل هو الله واحد الصمد'));
  expect(b).toMatchObject({recited:6,matched:4,pending:0});
  expect(b.differs).toEqual([{index:3,text:'أَحَدٌ',heard:'واحد'}]);
  expect(b.skipped).toEqual([{index:4,text:'ٱللَّهُ'}]);
  expect(Object.keys(b)).not.toContain('score');
 });
});

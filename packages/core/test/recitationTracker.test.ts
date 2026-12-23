import {describe,it,expect} from 'vitest';
import {trackRecitation} from '../src';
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

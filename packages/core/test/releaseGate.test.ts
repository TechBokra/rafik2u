/**
 * Release gate (0.3.1). In normal test runs this only reports. Before a PRODUCTION build run:
 *   RAFIQ_RELEASE=production npm run release-gate
 * It fails while any catalogue audio source lacks an approved rights record (docs/AUDIO-SOURCES.md)
 * or any Tajweed lesson is learner-visible without qualified review.
 */
import { describe, expect, it } from 'vitest';
import { audioReleaseProblems, isLearnerVisible, TAJWEED_LESSONS } from '../src';

const env = (globalThis as { process?: { env: Record<string, string | undefined> } }).process?.env ?? {};
const release = env.RAFIQ_RELEASE === 'production' ? 'production' : 'internal';
describe(`release gate (${release})`, () => {
  it('no unapproved audio source in a production release', () => {
    const problems = audioReleaseProblems(release);
    if (problems.length) console.log(`release gate — audio sources blocking production:\n  ${problems.join('\n  ')}`);
    expect(problems).toEqual([]);
  });
  it('Tajweed lessons are learner-visible only after qualified review', () => {
    for (const l of TAJWEED_LESSONS) if (isLearnerVisible(l)) expect(l.review?.reviewer, l.id).toBeTruthy();
  });
});

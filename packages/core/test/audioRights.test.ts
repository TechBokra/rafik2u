import { afterEach, describe, expect, it } from 'vitest';
import {
  AudioSourceNotApprovedError, audioReleaseProblems, availableReciters, buildPlaylist, configureAudioRelease,
  isProductionApproved, recitersForRelease, reciterById, RECITERS, type Reciter,
  AudioAccessRestrictedError, canPlayAudio, configureAudioAccess, setAudioListenerAllowed,
} from '../src';

afterEach(() => configureAudioRelease('internal'));

describe('audio rights gating (0.3.1)', () => {
  it('every source has its own rights record; none is approved without who/when/evidence', () => {
    for (const r of RECITERS) {
      expect(r.rights, r.id).toBeDefined();
      expect(['unverified', 'host-terms-pending', 'approved']).toContain(r.rights.status);
      if (r.rights.status === 'approved') expect(r.rights.approvedBy && r.rights.approvedOn && r.rights.evidence, r.id).toBeTruthy();
    }
    // Attribution / non-commercial wording is not permission: nothing is approved today.
    expect(RECITERS.filter(isProductionApproved)).toEqual([]);
  });
  it('a production release would include no unapproved source', () => {
    expect(recitersForRelease('production')).toEqual([]);
    expect(audioReleaseProblems('production')).toHaveLength(RECITERS.length);
    expect(audioReleaseProblems('internal')).toEqual([]);
    expect(recitersForRelease('internal')).toBe(RECITERS);
  });
  it('a production build refuses to build URLs for unapproved sources', () => {
    configureAudioRelease('production');
    expect(availableReciters()).toEqual([]);
    expect(() => buildPlaylist(RECITERS[0], { surah: 112, from: 1, to: 4 })).toThrow(AudioSourceNotApprovedError);
  });
  it('an approved source passes the gate', () => {
    const ok: Reciter = { ...RECITERS[0], id: 'x', rights: { status: 'approved', holder: 'h', approvedBy: 'Tech Bokra', approvedOn: '2026-12-10', evidence: 'licence ref' } };
    configureAudioRelease('production');
    expect(buildPlaylist(ok, { surah: 1, from: 1, to: 1 })).toHaveLength(1);
    const noEvidence: Reciter = { ...ok, rights: { status: 'approved', holder: 'h' } };
    expect(isProductionApproved(noEvidence)).toBe(false);
  });
  it('internal builds keep the verified catalogue and the default reciter', () => {
    expect(reciterById(null).id).toBe('husary-muallim');
    expect(availableReciters().length).toBe(RECITERS.length);
  });
  it('sources whose ayah-1 files already contain the basmala do not get it prepended', () => {
    const r: Reciter = { ...RECITERS[0], includesBasmala: true };
    expect(buildPlaylist(r, { surah: 112, from: 1, to: 1 }).map(x => x.kind)).toEqual(['ayah']);
    expect(buildPlaylist(RECITERS[0], { surah: 112, from: 1, to: 1 }).map(x => x.kind)).toEqual(['basmala', 'ayah']);
  });
});

describe('audio access on the public dev portal (0.3.2)', () => {
  afterEach(() => { configureAudioAccess('open'); setAudioListenerAllowed(false); });
  it('allowlist mode: guests and accounts without the tester claim cannot build any audio URL', () => {
    configureAudioAccess('allowlist');
    expect(canPlayAudio()).toBe(false);
    expect(() => buildPlaylist(RECITERS[0], { surah: 112, from: 1, to: 1 })).toThrow(AudioAccessRestrictedError);
    setAudioListenerAllowed(true);                                   // tester/admin claim
    expect(buildPlaylist(RECITERS[0], { surah: 112, from: 1, to: 1 })).toHaveLength(2);
  });
  it('open mode (private internal APK) plays for everyone', () => {
    configureAudioAccess('open');
    expect(canPlayAudio()).toBe(true);
  });
});

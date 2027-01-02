import React from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// RAFIQ-14 final review: GuestProgressCard must survive status and account changes on the SAME mounted instance
// (hooks before any conditional return) and must never carry an archive confirmation across accounts or data.
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

type Status = null | { kind: string; uid: string; hash?: string; surahs?: { surah: number; deviceDone: number; accountDone: number }[]; pages?: number[] };
const store = vi.hoisted(() => ({ current: {} as Record<string, unknown> }));
vi.mock('../src/store', () => ({ useStore: () => store.current, authErrorAr: () => '', googleEnabled: false }));
vi.mock('../src/firebase', () => ({ clients: () => null, firebaseEnabled: false, mode: 'emulator' }));
vi.mock('../src/recorder', () => ({ deleteAllRecordings: async () => 0, deleteRecording: async () => undefined, listRecordings: async () => [] }));
vi.mock('../src/quran', () => ({ surahName: (n: number) => (n === 114 ? 'الناس' : `سورة ${n}`) }));
vi.mock('../src/theme', () => ({ colors: new Proxy({}, { get: () => '#000' }) }));
vi.mock('../src/screens/goal', () => ({ GoalEditor: () => null, InventoryScreen: () => null, ReciterList: () => null }));
vi.mock('../src/ui', () => {
  const h = (name: string) => (p: Record<string, unknown>) => React.createElement(name, p, p.children as React.ReactNode);
  return { arNum: (n: number) => String(n), Back: h('Back'), Body: h('Body'), Btn: h('Btn'), Card: h('Card'), Field: h('Field'), Muted: h('Muted'),
    Notice: h('Notice'), Pill: h('Pill'), Row: h('Row'), Title: h('Title'), Toggle: h('Toggle') };
});
const { GuestProgressCard } = await import('../src/screens/more');

const archive = vi.fn(async (_c: { uid: string; hash: string }) => undefined);
function setStore(uid: string | null, guestStatus: Status) {
  store.current = { uid, account: uid ? { kind: 'account', uid } : { kind: 'guest' }, guestStatus,
    checkGuestProgress: async () => undefined, archiveGuestCopy: archive };
}
const conflict = (uid: string, hash: string): Status => ({ kind: 'conflict', uid, hash, surahs: [{ surah: 114, deviceDone: 5, accountDone: 3 }], pages: [] });
let r: ReactTestRenderer;
const render = () => act(() => { r.update(<GuestProgressCard />); });
const btn = (id: string) => r.root.findAll(n => (n.type as unknown) === 'Btn' && n.props.testID === id);
const press = (id: string) => act(async () => { await (btn(id)[0].props.onPress as () => unknown)(); });

beforeEach(() => { archive.mockClear(); setStore(null, null); act(() => { r = create(<GuestProgressCard />); }); });
afterEach(() => act(() => r.unmount()));

describe('GuestProgressCard without remounting', () => {
  it('goes through every status without a hooks error', () => {
    const errors = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const sequence: [string | null, Status][] = [
      ['G', null], ['G', { kind: 'offer', uid: 'G' }], ['G', conflict('G', 'h1')], ['G', { kind: 'already-in-account', uid: 'G', hash: 'h1' }],
      ['G', { kind: 'declined', uid: 'G' }], ['G', { kind: 'check-failed', uid: 'G' }], ['G', { kind: 'claimed-by-other', uid: 'G' }],
      [null, null], ['H', conflict('H', 'h2')], ['H', null],
    ];
    for (const [uid, s] of sequence) { setStore(uid, s); expect(() => render()).not.toThrow(); }
    expect(errors).not.toHaveBeenCalled();
    errors.mockRestore();
  });

  it('the confirmation is cancelled when the account changes', async () => {
    setStore('G', conflict('G', 'h1')); render();
    await press('guest-archive');
    expect(btn('guest-archive-confirm')).toHaveLength(1);
    setStore('H', conflict('H', 'h2')); render();          // same instance, another account with its own conflict
    expect(btn('guest-archive-confirm')).toHaveLength(0);
    expect(btn('guest-archive')).toHaveLength(1);
    expect(archive).not.toHaveBeenCalled();
  });

  it('the confirmation is cancelled when the guest data behind the status changes', async () => {
    setStore('G', conflict('G', 'h1')); render();
    await press('guest-archive');
    setStore('G', conflict('G', 'h2')); render();
    expect(btn('guest-archive-confirm')).toHaveLength(0);
  });

  it('a confirmed archive is requested for exactly the account and data that were shown', async () => {
    setStore('G', conflict('G', 'h1')); render();
    await press('guest-archive');
    await press('guest-archive-confirm');
    expect(archive).toHaveBeenCalledWith({ uid: 'G', hash: 'h1' });
  });

  it('a refused (stale) archive is reported and the card stays usable', async () => {
    archive.mockRejectedValueOnce(new Error('stale'));
    setStore('G', conflict('G', 'h1')); render();
    await press('guest-archive');
    await press('guest-archive-confirm');
    expect(r.root.findAll(n => (n.type as unknown) === 'Notice' && n.props.tone === 'error')).toHaveLength(1);
    expect(btn('guest-archive')).toHaveLength(1);
  });
});

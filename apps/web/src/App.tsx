import React, { useEffect, useState } from 'react';
import { Brand, ensureQuran } from '@rafiq/web-shared';
import { useStore } from './store';
import { usePlayer } from './media';
import { Account, DeleteAccountPage, Home, ImportOffer, More, Mushaf, Onboarding, Progress, Session, type Sub } from './screens';

type Tab = 'today' | 'mushaf' | 'progress' | 'more';
const TABS: { id: Tab; label: string }[] = [{ id: 'today', label: 'اليوم' }, { id: 'mushaf', label: 'المصحف' }, { id: 'progress', label: 'تقدّمي' }, { id: 'more', label: 'المزيد' }];

export function App() {
  const st = useStore();
  const player = usePlayer();
  const [quran, setQuran] = useState(false);
  const [tab, setTab] = useState<Tab>('today');
  const [inSession, setInSession] = useState(false);
  const [accountFirst, setAccountFirst] = useState(false);
  const [moreSub, setMoreSub] = useState<Sub>(null);
  // Direct link used by the public account-deletion page: /#delete-account
  const [route, setRoute] = useState(() => window.location.hash);
  useEffect(() => { const on = () => setRoute(window.location.hash); window.addEventListener('hashchange', on); return () => window.removeEventListener('hashchange', on); }, []);
  useEffect(() => { void ensureQuran().then(() => setQuran(true)); }, []);
  const go = (t: Tab) => { setTab(t); setInSession(false); if (t === 'more') setMoreSub(null); window.scrollTo(0, 0); };
  const openPage = (p: number) => { st.setPrefs({ lastPage: p }); go('mushaf'); };
  const loaded = quran && st.ready && (st.snap !== null || st.loadError !== null);
  const hasPlan = !!st.snap?.plan;

  let body: React.ReactNode;
  if (!loaded) body = <p className="rq-muted">جارٍ التحميل…</p>;
  else if (route === '#delete-account') body = <DeleteAccountPage close={() => { window.location.hash = ''; }} />;
  else if (st.loadError) body = <div className="rq-stack"><p className="rq-error">{st.loadError}</p><button className="rq-btn" onClick={() => void st.reload()}>إعادة المحاولة</button></div>;
  else if (!hasPlan) body = accountFirst ? <><button className="rq-btn rq-btn--ghost" style={{ justifySelf: 'start' }} onClick={() => setAccountFirst(false)}>→ رجوع</button><Account /></> : <Onboarding haveAccount={st.canSync ? () => setAccountFirst(true) : undefined} />;
  else if (tab === 'mushaf') body = <Mushaf />;
  else if (tab === 'progress') body = <Progress openPage={openPage} />;
  else if (tab === 'more') body = <More sub={moreSub} setSub={setMoreSub} />;
  else body = inSession ? <Session close={() => setInSession(false)} /> : <Home start={() => setInSession(true)} />;

  return <div className="rq-app">
    <header className="rq-top"><div className="rq-top__inner">
      <Brand subtitle="رفيقك في حفظ القرآن ومراجعته" />
      {loaded && hasPlan && <nav className="rq-tabs" aria-label="التنقل">{TABS.map(t => <button key={t.id} aria-current={tab === t.id ? 'page' : undefined} onClick={() => go(t.id)}>{t.label}</button>)}</nav>}
      <span className="rq-small" style={{ marginInlineStart: 'auto', opacity: .85 }}>{st.account.kind === 'account' ? '☁ متزامن' : 'في هذا المتصفح'} · تجريبي</span>
    </div></header>
    {player.state.status !== 'idle' && player.state.status !== 'ended' && tab !== 'mushaf' && !inSession && <div style={{ width: 'min(1120px,100%)', margin: '8px auto 0', padding: '0 24px' }}>
      <button className="rq-btn" onClick={player.toggle}>{player.state.status === 'playing' ? '❚❚' : '▶'} {player.label}</button>
    </div>}
    <main className="rq-main">{loaded && !st.loadError && <ImportOffer />}{body}</main>
    <footer className="rq-footer">رفيق · Tech Bokra · نسخة تجريبية</footer>
  </div>;
}

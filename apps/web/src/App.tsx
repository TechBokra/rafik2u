import React, { useEffect, useRef, useState } from 'react';
import { localToday, countAyahRanges, decodeMemorizedInventory } from '@rafiq/core';
import { Brand, ensureQuran, Card, arNum } from '@rafiq/web-shared';
import { useStore } from './store';
import { usePlayer } from './media';
import { Account, Home, ImportOffer, More, Mushaf, Onboarding, Progress, Session, type Sub } from './screens';

type Tab = 'today' | 'mushaf' | 'progress' | 'more';
const TABS: { id: Tab; label: string }[] = [{ id: 'today', label: 'اليوم' }, { id: 'mushaf', label: 'المصحف' }, { id: 'progress', label: 'تقدّمي' }, { id: 'more', label: 'المزيد' }];

export function App() {
  const st = useStore();
  const player = usePlayer();
  const [quran, setQuran] = useState(false);
  const [tab, setTab] = useState<Tab>('today');
  const [inSession, setInSession] = useState(false);
  const [extraSession, setExtraSession] = useState(false);
  const [day, setDay] = useState(localToday);
  const lastDay = useRef(day);
  useEffect(() => {
    const refresh = () => setDay(localToday());
    const timer = window.setInterval(refresh, 30000);
    document.addEventListener('visibilitychange', refresh);
    window.addEventListener('focus', refresh);
    return () => { clearInterval(timer); document.removeEventListener('visibilitychange', refresh); window.removeEventListener('focus', refresh); };
  }, []);
  useEffect(() => {
    if (day === lastDay.current) return;
    lastDay.current = day; setInSession(false); player.stop(); window.scrollTo(0, 0); void st.reload();
  }, [day]);
  const [accountFirst, setAccountFirst] = useState(false);
  const [moreSub, setMoreSub] = useState<Sub>(null);
  useEffect(() => { void ensureQuran().then(() => setQuran(true)); }, []);
  const go = (t: Tab) => { setTab(t); setInSession(false); if (t === 'more') setMoreSub(null); window.scrollTo(0, 0); };
  const openPage = (p: number) => { st.setPrefs({ lastPage: p }); go('mushaf'); };
  const loaded = quran && st.ready && (st.snap !== null || st.loadError !== null);
  const hasPlan = !!st.snap?.plan;

  const freeMode = st.prefs.onboarded || !!st.snap?.memorizedInventory;
  const freeStart = () => { st.setPrefs({onboarded:true}); go('more'); setMoreSub('inventory'); };
  const freeHome = <Card title="رحلتك مع القرآن"><h3>{arNum(st.snap?.memorizedInventory ? countAyahRanges(decodeMemorizedInventory(st.snap.memorizedInventory)) : 0)} آية من المحفوظ المحدد</h3><p className="rq-muted">يمكنك القراءة والتسميع دون خطة، أو إعداد هدف للحفظ في أي وقت.</p><button className="rq-btn rq-btn--primary" onClick={()=>{go('more');setMoreSub('inventory');}}>محفوظي والتسميع الحر</button><button className="rq-btn" onClick={()=>go('mushaf')}>المصحف</button><button className="rq-btn" onClick={()=>{go('more');setMoreSub('goal');}}>ضع خطة حفظ</button></Card>;
  let body: React.ReactNode;
  if (!loaded) body = <p className="rq-muted">جارٍ التحميل…</p>;
  else if (st.loadError) body = <div className="rq-stack"><p className="rq-error">{st.loadError}</p><button className="rq-btn" onClick={() => void st.reload()}>إعادة المحاولة</button></div>;
  else if (!hasPlan && !freeMode) body = accountFirst ? <><button className="rq-btn rq-btn--ghost" style={{ justifySelf: 'start' }} onClick={() => setAccountFirst(false)}>→ رجوع</button><Account /></> : <Onboarding haveAccount={st.canSync ? () => setAccountFirst(true) : undefined} freeStart={freeStart} />;
  else if (tab === 'mushaf') body = <Mushaf />;
  else if (tab === 'progress' && !hasPlan) body = freeHome;
  else if (tab === 'progress') body = <Progress openPage={openPage} />;
  else if (tab === 'more') body = <More sub={moreSub} setSub={setMoreSub} />;
  else if (!hasPlan) body = freeHome;
  else body = inSession ? <Session initialExtra={extraSession} close={() => setInSession(false)} /> : <Home start={extra => { setExtraSession(!!extra); setInSession(true); window.scrollTo(0, 0); }} />;

  return <div className="rq-app">
    <header className="rq-top"><div className="rq-top__inner">
      <Brand subtitle="رفيقك في حفظ القرآن ومراجعته" />
      {loaded && !st.loadError && (hasPlan || freeMode) && <nav className="rq-tabs" aria-label="التنقل">{TABS.map(t => <button key={t.id} aria-current={tab === t.id ? 'page' : undefined} onClick={() => go(t.id)}>{t.label}</button>)}</nav>}
      <span className="rq-small" style={{ marginInlineStart: 'auto', opacity: .85 }}>{st.account.kind === 'account' ? '☁ متزامن' : 'في هذا المتصفح'} · تجريبي</span>
    </div></header>
    {player.state.status !== 'idle' && player.state.status !== 'ended' && tab !== 'mushaf' && !inSession && <div style={{ width: 'min(1120px,100%)', margin: '8px auto 0', padding: '0 24px' }}>
      <button className="rq-btn" onClick={player.toggle}>{player.state.status === 'playing' ? '❚❚' : '▶'} {player.label}</button>
    </div>}
    <main className="rq-main">{loaded && !st.loadError && <ImportOffer />}{body}</main>
    <footer className="rq-footer">رفيق · Tech Bokra · نسخة تجريبية</footer>
  </div>;
}

import React, { useEffect, useRef, useState } from 'react';
import { DEFAULT_SURPRISE, inspirationFor, inspirationText, memorizedSegments, SURPRISE_COUNT, SURPRISE_TITLE_AR, surpriseDue, gregorianLabel, hijriLabel, homeTextFor, weekdayLabel, localToday, type SurahAyahRange } from '@rafiq/core';
import { arNum, Brand, ensureQuran } from '@rafiq/web-shared';
import { getAyah, getPage, juzOfAyahId, surahs, toDisplayText } from '@rafiq/quran-text';
import { useStore } from './store';
import { usePlayer } from './media';
import { Account, Coverage, Home, ImportOffer, More, Mushaf, Onboarding, Progress, Session, type Sub } from './screens';
import { KhatmaCard, WeakCard } from './khatma';
import { Quiz } from './quiz';
import { ListenAll } from './listenAll';
import { ExactWard, ExactProgress, ExactWardSwitch } from './exactWard';

type Tab = 'today' | 'mushaf' | 'listen' | 'hifz' | 'quiz' | 'progress' | 'more';
const TABS: { id: Tab; label: string }[] = [{ id: 'today', label: 'اليوم' }, { id: 'mushaf', label: 'المصحف' }, { id: 'listen', label: 'الاستماع' }, { id: 'hifz', label: 'الحفظ' }, { id: 'quiz', label: 'اختبر نفسك' }, { id: 'progress', label: 'تقدّمي' }, { id: 'more', label: 'المزيد' }];

const HOME_LINKS: { id: Tab | 'journey'; label: string; sub: string; icon: string }[] = [
  { id: 'mushaf', label: 'المصحف', sub: '٦٠٤ صفحات', icon: '📖' }, { id: 'listen', label: 'الاستماع', sub: 'السور كاملة بصوت من تختار', icon: '🎧' }, { id: 'hifz', label: 'الحفظ', sub: 'محفوظي والتسميع', icon: '✦' },
  { id: 'quiz', label: 'اختبر نفسك', sub: 'اختبارات الحفظ', icon: '?' }, { id: 'progress', label: 'تقدّمي', sub: 'ما أنجزته', icon: '📈' },
  { id: 'journey', label: 'رحلة جديدة', sub: 'تخصيص الحفظ', icon: '🧭' }, { id: 'more', label: 'المزيد', sub: 'القارئ والإعدادات', icon: '☰' },
];
/** First thing on the home page (owner, 2 Jan 2027): today's text (an ayah or a hadith, in turn) and the date. */
function HomeBanner({ day, hijriOffset }: { day: string; hijriOffset: number }) {
  const t = homeTextFor(day);
  const body = t.kind === 'ayah' ? `﴿${toDisplayText(getAyah(t.surah, t.ayah).text)}﴾` : t.text;
  const source = t.kind === 'ayah' ? `سورة ${surahs()[t.surah - 1].name} · ${arNum(t.ayah)}` : t.source;
  return <div data-testid="home-banner" style={{ background: 'var(--rafiq-green)', color: '#fff', borderRadius: 16, padding: '14px 16px', textAlign: 'center', display: 'grid', gap: 6, marginBottom: 12 }}>
    <div data-testid="home-date" style={{ fontSize: '.85rem', opacity: .9 }}>{weekdayLabel(day)} {hijriLabel(day, hijriOffset)} · {gregorianLabel(day)}</div>
    <div data-testid="home-hadith"><div lang="ar" style={{ fontFamily: 'var(--rafiq-font-quran)', fontSize: t.kind === 'ayah' ? '1.6rem' : '1.35rem', lineHeight: 1.9 }}>{body}</div>
      <div style={{ color: 'var(--rafiq-gold)', fontSize: '.8rem' }}>{source}</div></div>
  </div>;
}
/** The daily inspiration (owner, 2 Jan 2027). On Android it also comes as a notification; the web shows it on the home page. */
function Inspiration() {
  const t = inspirationText(inspirationFor(localToday()), (s, a) => toDisplayText(getAyah(s, a).text), s => surahs()[s - 1].name);
  return <div className="rq-card" data-testid="home-inspiration" style={{ marginBottom: 12 }}><strong className="rq-small" style={{ color: 'var(--rafiq-goldDeep)' }}>{t.title}</strong><p style={{ margin: '4px 0 0', lineHeight: 1.9 }}>{t.body}</p></div>;
}
/** Home: one button per page (Omar, 0.7 review), then «استكمل القراءة». */
function HomeTop({ open, page, openPage }: { open: (id: Tab | 'journey') => void; page: number; openPage: (p: number) => void }) {
  const a = getPage(page)[0];
  return <div className="rq-stack">
    <nav aria-label="صفحات التطبيق" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill,minmax(140px,1fr))', gap: 8 }}>
      {HOME_LINKS.map(l => <button key={l.id} className="rq-btn" data-testid={'home-link-' + l.id} onClick={() => open(l.id)} style={{ display: 'grid', gap: 2, padding: '12px 8px' }}>
        <span style={{ fontSize: '1.3rem' }} aria-hidden>{l.icon}</span><strong>{l.label}</strong><span className="rq-small">{l.sub}</span></button>)}
    </nav>
    <button className="rq-resume" data-testid="home-resume" onClick={() => openPage(page)}>
      <span><span className="rq-small" style={{ color: 'var(--rafiq-goldDeep)', fontWeight: 700 }}>استكمل القراءة</span><br /><strong>سورة {surahs()[a.surah - 1].name} · الجزء {arNum(juzOfAyahId(a.id))} · صفحة {arNum(page)} من ٦٠٤</strong></span>
      <span style={{ color: 'var(--rafiq-green)', fontWeight: 700 }}>افتح ←</span></button>
  </div>;
}

export function App() {
  const st = useStore();
  const player = usePlayer();
  const [quran, setQuran] = useState(false);
  const [tab, setTab] = useState<Tab>('today');
  const [inSession, setInSession] = useState(false);
  const [extraSession,setExtraSession]=useState(false);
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
  const [quizPreset, setQuizPreset] = useState<readonly SurahAyahRange[] | null>(null);
  const [quizSurprise, setQuizSurprise] = useState(false);
  const openSurprise = () => { const segs = memorizedSegments(st.snap, localToday()); go('quiz'); if (segs.length) { setQuizPreset(segs); setQuizSurprise(true); st.setPrefs({ surpriseDoneOn: localToday() }); } };
  const go = (t: Tab) => { setTab(t); setQuizPreset(null); setQuizSurprise(false); setInSession(false); if (t === 'more') setMoreSub(null); window.scrollTo(0, 0); };
  const openPage = (p: number) => { st.setPrefs({ lastPage: p }); go('mushaf'); };
  const loaded = quran && st.ready && (st.snap !== null || st.loadError !== null);
  const hasPlan = !!st.snap?.plan;

  const freeMode = st.prefs.onboarded || !!st.snap?.memorizedInventory || !!st.snap?.exactLedger;
  const freeStart = () => { st.setPrefs({onboarded:true}); go('hifz'); };
  let body: React.ReactNode;
  if (!loaded) body = <p className="rq-muted">جارٍ التحميل…</p>;
  else if (st.loadError) body = <div className="rq-stack"><p className="rq-error">{st.loadError}</p><button className="rq-btn" onClick={() => void st.reload()}>إعادة المحاولة</button></div>;
  else if (!hasPlan && !freeMode) body = accountFirst ? <><button className="rq-btn rq-btn--ghost" style={{ justifySelf: 'start' }} onClick={() => setAccountFirst(false)}>→ رجوع</button><Account /></> : <Onboarding haveAccount={st.canSync ? () => setAccountFirst(true) : undefined} freeStart={freeStart} />;
  else if (tab === 'mushaf') body = <Mushaf />;
  else if (tab === 'listen') body = <ListenAll />;
  else if (tab === 'progress' && (!hasPlan || st.snap?.exactLedger)) body = <ExactProgress day={day} openInventory={()=>go('hifz')} />;
  else if (tab === 'progress') body = <Progress openPage={openPage} />;
  else if (tab === 'quiz') body = <Quiz key={st.uid+(quizPreset?.length?`-${quizPreset[0].surah}-${quizPreset[0].from}-${quizPreset.length}`:'')} preset={quizPreset} count={quizSurprise ? SURPRISE_COUNT : undefined} title={quizSurprise ? SURPRISE_TITLE_AR : undefined} inventory={()=>go('hifz')} />;
  else if (tab === 'hifz') body = <Coverage key={st.uid} goal={()=>{go('more');setMoreSub('goal');}} />;
  else if (tab === 'more') body = <More sub={moreSub} setSub={setMoreSub} />;
  else if (hasPlan && !st.snap?.memorizedInventory && !st.snap?.exactLedger) body=inSession?<Session initialExtra={extraSession} close={()=>setInSession(false)}/>:<><Home start={extra=>{setExtraSession(!!extra);setInSession(true);window.scrollTo(0,0);}}/><ExactWardSwitch/></>;
  else body = <ExactWard key={st.uid+'-'+day} day={day} inventory={()=>go('hifz')} goal={()=>{go('more');setMoreSub('goal');}} testNow={s=>{go('quiz');setQuizPreset([s]);}} />;

  // Only once the Quran data has loaded: the khatma and weak cards read pages (the intermittent blank page after reload).
  if (loaded && !st.loadError && tab === 'today' && (hasPlan || freeMode) && !inSession) body = <>{(() => { const d = new Date(), today = localToday(); return st.config.features.surpriseQuiz && surpriseDue(today, d.getHours() * 60 + d.getMinutes(), st.prefs.surpriseDoneOn, DEFAULT_SURPRISE) && memorizedSegments(st.snap, today).length > 0
      ? <button className="rq-resume" data-testid="home-surprise" onClick={openSurprise} style={{ marginBottom: 12 }}><span><span className="rq-small" style={{ color: 'var(--rafiq-goldDeep)', fontWeight: 700 }}>✦ سؤال مفاجئ من حفظك</span><br /><strong>ثلاثة أسئلة سريعة — هل تذكر ما حفظت؟</strong></span><span style={{ color: 'var(--rafiq-green)', fontWeight: 700 }}>ابدأ ←</span></button> : null; })()}
      {st.config.announcement.active && st.config.announcement.text && <p className={st.config.announcement.tone === 'warn' ? 'rq-error' : 'rq-note'} role="status" data-testid="home-announcement">{st.config.announcement.text}</p>}
      {st.config.features.inspire && <Inspiration />}<HomeTop page={st.prefs.lastPage} openPage={openPage} open={id => { if (id === 'journey') { go('more'); setMoreSub('journey'); } else go(id); }} /><KhatmaCard key={st.uid} openPage={openPage} /><WeakCard key={'w'+st.uid} test={w=>{go('quiz');setQuizPreset(w);}} />{body}</>;
  return <div className="rq-app">
    <header className="rq-top"><div className="rq-top__inner">
      <Brand subtitle="رفيقك في حفظ القرآن ومراجعته" />
      {loaded && !st.loadError && (hasPlan || freeMode) && <nav className="rq-tabs" aria-label="التنقل">{TABS.map(t => <button key={t.id} aria-current={tab === t.id ? 'page' : undefined} onClick={() => go(t.id)}>{t.label}</button>)}</nav>}
      <span className="rq-small" style={{ marginInlineStart: 'auto', opacity: .85 }}>{st.account.kind === 'account' ? '☁ متزامن' : 'في هذا المتصفح'} · تجريبي</span>
    </div></header>
    {player.state.status !== 'idle' && player.state.status !== 'ended' && tab !== 'mushaf' && tab !== 'listen' && !inSession && <div style={{ width: 'min(1120px,100%)', margin: '8px auto 0', padding: '0 24px' }}>
      <button className="rq-btn" onClick={player.toggle}>{player.state.status === 'playing' ? '❚❚' : '▶'} {player.label}</button>
    </div>}
    <main className="rq-main">{loaded && !st.loadError && tab === 'today' && (hasPlan || freeMode) && !inSession && <HomeBanner day={localToday()} hijriOffset={st.prefs.hijriOffset ?? 0} />}{loaded && !st.loadError && <ImportOffer />}{body}</main>
    <footer className="rq-footer">رفيق · Tech Bokra (تيك بكرة) · إهداء من عمر تامر الشافعي إلى روح جدّه إبراهيم مصطفى الحلو · نسخة تجريبية 0.7.2</footer>
  </div>;
}

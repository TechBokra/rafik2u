import React, { useEffect, useMemo, useState } from 'react';
import { localToday } from '@rafiq/core';
import { pagesCoveredBySurahs, surahs } from '@rafiq/quran-text';
import { arNum, authErrorAr, Card, ensureQuran, useSession, type StudentSnapshot } from '@rafiq/web-shared';

/** Initial memorization inventory: what the student already knows before starting with Rafiq. Self-declared. */
export function Inventory({ snap, reload, done }: { snap: StudentSnapshot; reload: () => Promise<void>; done?: () => void }) {
  const s = useSession();
  const [ready, setReady] = useState(false);
  const [sel, setSel] = useState<Set<number>>(new Set());
  const [extra, setExtra] = useState<Set<number>>(new Set());
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null);
  useEffect(() => { void ensureQuran().then(() => setReady(true)); }, []);
  const cover = useMemo(() => (ready ? pagesCoveredBySurahs(sel) : { full: [], partial: [] }), [ready, sel]);
  const already = new Set(Object.keys(snap.progress).map(Number));
  const toAdd = [...new Set([...cover.full, ...[...extra].filter(p => cover.partial.includes(p))])].filter(p => !already.has(p));
  if (!ready) return <p className="rq-muted">جارٍ تحميل فهرس السور…</p>;
  const toggle = (n: number) => setSel(x => { const y = new Set(x); y.has(n) ? y.delete(n) : y.add(n); return y; });
  const range = (a: number, b: number) => setSel(x => new Set([...x, ...Array.from({ length: b - a + 1 }, (_, i) => a + i)]));
  async function save() {
    if (!s.user) return;
    setBusy(true); setMsg(null);
    try {
      const n = await s.repo.addInventory(s.user.uid, snap, toAdd, localToday());
      setMsg({ ok: true, t: `أُضيفت ${arNum(n)} صفحة إلى محفوظاتك، وستدخل المراجعة البعيدة تدريجيًا حسب حدك اليومي.` });
      setSel(new Set()); setExtra(new Set());
      await reload(); done?.();
    } catch (e) { setMsg({ ok: false, t: authErrorAr(e) }); } finally { setBusy(false); }
  }
  return <Card title="ما الذي تحفظه بالفعل؟" aside={<span className="rq-badge rq-badge--placeholder">تصريح ذاتي</span>}>
    <div className="rq-stack">
      <p className="rq-note">اختر السور التي تحفظها قبل البدء. تُسجَّل كـ<strong>محفوظات سابقة بتصريح ذاتي</strong> (ليست تقييم معلم)، وتُجدول مراجعتها على أيام قادمة دون تجاوز حدك اليومي.</p>
      <div className="rq-row">
        <button className="rq-btn" onClick={() => range(78, 114)}>جزء عمّ</button>
        <button className="rq-btn" onClick={() => range(67, 77)}>جزء تبارك</button>
        <button className="rq-btn" onClick={() => toggle(1)}>الفاتحة</button>
        <button className="rq-btn rq-btn--ghost" onClick={() => setSel(new Set())}>مسح الاختيار</button>
      </div>
      <div className="rq-days" style={{ maxHeight: 260, overflowY: 'auto', padding: 4, border: '1px solid var(--rafiq-line)', borderRadius: 12 }}>
        {surahs().map(x => <label key={x.n}><input type="checkbox" checked={sel.has(x.n)} onChange={() => toggle(x.n)} />{arNum(x.n)}. {x.name}</label>)}
      </div>
      {cover.partial.length > 0 && <div>
        <p className="rq-small">صفحات مشتركة مع سور لم تخترها — أضفها فقط إن كنت تحفظ الصفحة كاملة:</p>
        <div className="rq-days">{cover.partial.map(p => <label key={p}><input type="checkbox" checked={extra.has(p)} onChange={() => setExtra(x => { const y = new Set(x); y.has(p) ? y.delete(p) : y.add(p); return y; })} />صفحة {arNum(p)}</label>)}</div>
      </div>}
      <p className="rq-small rq-muted">سيُضاف {arNum(toAdd.length)} صفحة{already.size ? ` (الصفحات المسجلة مسبقًا لا تُكرر)` : ''}.</p>
      {msg && <div className={msg.ok ? 'rq-success' : 'rq-error'}>{msg.t}</div>}
      <div className="rq-row">
        <button className="rq-btn rq-btn--primary" disabled={busy || toAdd.length === 0} onClick={() => void save()}>{busy ? 'جارٍ الحفظ…' : 'أضف إلى محفوظاتي'}</button>
        {done && <button className="rq-btn rq-btn--ghost" onClick={done}>تخطَّ الآن</button>}
      </div>
    </div>
  </Card>;
}

import markUrl from '../../design-tokens/brand/icon-square.svg';
import React, { useState } from 'react';
import { MODE_LABELS_AR, ROLE_LABELS_AR } from '@rafiq/core';
import type { FeatureStatus, Role } from '@rafiq/shared-types';
import { authErrorAr, useSession } from './session';

export function DemoBadge({ label = 'بيانات تجريبية' }: { label?: string }) {
  return <span className="rq-badge rq-badge--demo" title="بيانات وهمية للعرض فقط">{label}</span>;
}

const STATUS_AR: Record<FeatureStatus, string> = { available: 'متاح', placeholder: 'تجريبي', planned: 'مخطط' };
export function StatusPill({ status }: { status: FeatureStatus }) {
  return <span className={`rq-badge rq-badge--${status}`}>{STATUS_AR[status]}</span>;
}

export function EnvBanner({ app }: { app: string }) {
  const s = useSession();
  return <div className={`rq-env rq-env--${s.mode}`} role="status">
    <strong>{app} · نسخة تأسيسية للتطوير</strong>
    <span>{MODE_LABELS_AR[s.mode]}{s.projectId ? ` · ${s.projectId}` : ''}</span>
    <span>لا تُدخل بيانات طلاب حقيقية.</span>
    {s.warning && <span className="rq-env__warn">{s.warning}</span>}
  </div>;
}

export function Brand({ subtitle }: { subtitle: string }) {
  return <div className="rq-brand">
    <img className="rq-brand__mark" src={markUrl} alt="" width={40} height={40} />
    <div><div className="rq-brand__name">رفيق</div><div className="rq-brand__sub">{subtitle}</div></div>
  </div>;
}

export function Card({ title, aside, children, className = '' }: { title?: React.ReactNode; aside?: React.ReactNode; children: React.ReactNode; className?: string }) {
  return <section className={`rq-card ${className}`}>
    {(title || aside) && <header className="rq-card__head"><h2>{title}</h2>{aside}</header>}
    {children}
  </section>;
}

export function UserChip() {
  const s = useSession();
  if (!s.user) return null;
  return <div className="rq-userchip">
    <span>{s.user.displayName || s.user.email || 'مستخدم'}</span>
    <span className="rq-userchip__roles">{s.user.roles.map(r => ROLE_LABELS_AR[r]).join(' · ')}</span>
    {s.isDemoPersona && <DemoBadge label="شخصية تجريبية" />}
    <button className="rq-btn rq-btn--ghost" onClick={() => void s.signOut()}>خروج</button>
  </div>;
}

/** Sign-in for emulator/dev; persona preview for demo mode. */
export function AuthPanel({ personas, heading }: { personas: Role[]; heading: string }) {
  const s = useSession();
  const [tab, setTab] = useState<'in' | 'up'>('in');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  async function run(fn: () => Promise<void>, ok?: string) {
    setBusy(true); setMsg(null);
    try { await fn(); if (ok) setMsg(ok); } catch (e) { setMsg(authErrorAr(e)); } finally { setBusy(false); }
  }
  return <div className="rq-auth">
    <Card title={heading}>
      {s.mode === 'demo' ? <>
        <p className="rq-muted">هذه معاينة بلا خادم. اختر شخصية تجريبية لاستعراض الواجهة. لا يتم إنشاء حساب ولا منح أي صلاحية حقيقية.</p>
        <div className="rq-stack">
          {personas.map(r => <button key={r} className="rq-btn rq-btn--primary" onClick={() => s.previewAs(r)}>معاينة كـ{ROLE_LABELS_AR[r]} (تجريبي)</button>)}
        </div>
      </> : <form className="rq-stack" onSubmit={e => { e.preventDefault(); void run(() => tab === 'in' ? s.signIn(email, password) : s.signUp(email, password, name)); }}>
        <div className="rq-seg" role="tablist">
          <button type="button" role="tab" aria-selected={tab === 'in'} onClick={() => setTab('in')}>دخول</button>
          <button type="button" role="tab" aria-selected={tab === 'up'} onClick={() => setTab('up')}>حساب اختبار جديد</button>
        </div>
        {tab === 'up' && <label>الاسم (وهمي)<input value={name} onChange={e => setName(e.target.value)} maxLength={80} required /></label>}
        <label>البريد<input type="email" dir="ltr" placeholder="tester@example.invalid" value={email} onChange={e => setEmail(e.target.value)} required /></label>
        <label>كلمة المرور<input type="password" dir="ltr" minLength={8} value={password} onChange={e => setPassword(e.target.value)} required /></label>
        <button className="rq-btn rq-btn--primary" disabled={busy}>{tab === 'in' ? 'دخول' : 'إنشاء حساب اختبار'}</button>
        {tab === 'in' && <button type="button" className="rq-btn rq-btn--ghost" disabled={busy || !email} onClick={() => void run(() => s.resetPassword(email), 'أُرسل رابط الاستعادة (راجع واجهة المحاكي إن كنت تستخدمه).')}>نسيت كلمة المرور</button>}
        <button type="button" className="rq-btn" disabled={busy} onClick={() => void run(() => s.signInWithGoogle())}>الدخول باستخدام Google</button>
        <p className="rq-muted rq-small">الحسابات الجديدة تكون «طالب». صلاحيات المعلم والمشرف تُمنح من الخادم فقط بعد موافقة بشرية.</p>
      </form>}
      {msg && <p className="rq-msg" role="alert">{msg}</p>}
    </Card>
  </div>;
}

export function ProfileEditor() {
  const s = useSession();
  const [name, setName] = useState(s.user?.displayName ?? '');
  const [msg, setMsg] = useState<string | null>(null);
  return <form className="rq-row" onSubmit={async e => {
    e.preventDefault();
    try { await s.saveDisplayName(name); setMsg('تم الحفظ.'); } catch (err) { setMsg(authErrorAr(err)); }
  }}>
    <input aria-label="الاسم الظاهر" value={name} maxLength={80} onChange={e => setName(e.target.value)} />
    <button className="rq-btn" disabled={!name.trim()}>حفظ الاسم</button>
    {msg && <span className="rq-small rq-muted">{msg}</span>}
  </form>;
}

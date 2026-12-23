import React, { useEffect, useState } from 'react';
import { indexMutashabihat, mutashabihatIn, similarAyahsIn, type MutashabihEntry, type SimilarAyahData, type MutashabihNote } from '@rafiq/core';
import { getAyah, surahs, toDisplayText } from '@rafiq/quran-text';
import { Card, arNum } from '@rafiq/web-shared';

let cache: Promise<{ idx: Map<string, MutashabihEntry[]>; sim: SimilarAyahData }> | null = null;
export const loadSimilarity = () => cache ??= Promise.all([import('@rafiq/quran-text/mutashabihat'), import('@rafiq/quran-text/similar')])
  .then(([m, s]) => ({ idx: indexMutashabihat(((m as { default?: unknown }).default ?? m) as MutashabihEntry[]), sim: ((s as { default?: unknown }).default ?? s) as SimilarAyahData }));
const ref = (x: { surah: number; ayah: number }) => surahs()[x.surah - 1].name + ' ' + arNum(x.ayah);
/** 0.7 (Mahyay lesson): repeated phrases and look-alike ayahs, shown only once the text is revealed. QUL, CC BY 4.0. */
export function SimilarCard({ surah, from, to }: { surah: number; from: number; to: number }) {
  const [d, setD] = useState<{ notes: MutashabihNote[]; like: ReturnType<typeof similarAyahsIn> } | null>(null);
  useEffect(() => { let live = true; loadSimilarity().then(({ idx, sim }) => { if (live) setD({ notes: mutashabihatIn(idx, (s, a) => getAyah(s, a).text, surah, from, to), like: similarAyahsIn(sim, surah, from, to) }); }).catch(() => undefined); return () => { live = false; }; }, [surah, from, to]);
  if (!d || (!d.notes.length && !d.like.length)) return null;
  return <Card title="انتبه للمتشابهات"><div className="rq-stack" data-testid="similar-card">
    {d.notes.map(n => <div key={n.surah + ':' + n.ayah + n.phrase}><p><strong className="rq-passage" style={{ fontSize: '1.1em' }}>«{toDisplayText(n.phrase)}»</strong> (آية {arNum(n.ayah)})</p><p className="rq-small">تتكرر أيضًا في: {n.elsewhere.slice(0, 6).map(ref).join('، ')}{n.elsewhere.length > 6 ? '…' : ''}</p></div>)}
    {d.like.length > 0 && <><strong>آيات قريبة اللفظ</strong>{d.like.map(x => <p className="rq-small" key={x.ayah + ':' + x.like.surah + ':' + x.like.ayah}>آية {arNum(x.ayah)} تشبه {ref(x.like)}</p>)}</>}
    <p className="rq-small">المصدر: QUL (Tarteel)، CC BY 4.0.</p>
  </div></Card>;
}

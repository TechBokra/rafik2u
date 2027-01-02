import React, { useEffect, useState } from 'react';
import { indexMutashabihat, mutashabihatIn, similarAyahsIn, type MutashabihEntry, type SimilarAyahData, type MutashabihNote } from '@rafiq/core';
import { getAyah, toDisplayText } from '@rafiq/quran-text';
import { surahName } from './quran';
import { arNum, Body, Card, Muted } from './ui';

let cache: Promise<{ idx: Map<string, MutashabihEntry[]>; sim: SimilarAyahData }> | null = null;
export const loadSimilarity = () => cache ??= Promise.all([import('@rafiq/quran-text/mutashabihat'), import('@rafiq/quran-text/similar')])
  .then(([m, s]) => ({ idx: indexMutashabihat(((m as { default?: unknown }).default ?? m) as MutashabihEntry[]), sim: ((s as { default?: unknown }).default ?? s) as SimilarAyahData }));
const ref = (x: { surah: number; ayah: number }) => surahName(x.surah) + ' ' + arNum(x.ayah);
/** 0.7 (Mahyay lesson): repeated phrases and look-alike ayahs, shown only once the text is revealed. QUL, CC BY 4.0. */
export function SimilarCard({ surah, from, to }: { surah: number; from: number; to: number }) {
  const [d, setD] = useState<{ notes: MutashabihNote[]; like: ReturnType<typeof similarAyahsIn> } | null>(null);
  useEffect(() => { let live = true; loadSimilarity().then(({ idx, sim }) => { if (live) setD({ notes: mutashabihatIn(idx, (s, a) => getAyah(s, a).text, surah, from, to), like: similarAyahsIn(sim, surah, from, to) }); }).catch(() => undefined); return () => { live = false; }; }, [surah, from, to]);
  if (!d || (!d.notes.length && !d.like.length)) return null;
  return <Card title="انتبه للمتشابهات">
    {d.notes.map(n => <React.Fragment key={n.surah + ':' + n.ayah + n.phrase}><Body bold>«{toDisplayText(n.phrase)}» (آية {arNum(n.ayah)})</Body><Muted>تتكرر أيضًا في: {n.elsewhere.slice(0, 6).map(ref).join('، ')}{n.elsewhere.length > 6 ? '…' : ''}</Muted></React.Fragment>)}
    {d.like.length > 0 && <><Body bold>آيات قريبة اللفظ</Body>{d.like.map(x => <Muted key={x.ayah + ':' + x.like.surah + ':' + x.like.ayah}>آية {arNum(x.ayah)} تشبه {ref(x.like)}</Muted>)}</>}
    <Muted>المصدر: QUL (Tarteel)، CC BY 4.0.</Muted>
  </Card>;
}

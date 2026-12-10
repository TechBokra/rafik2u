import React, { useEffect, useMemo, useState } from 'react';
import { getAyah, getPage, juzOfAyahId, surahs, firstPageOfSurah, toDisplayText, TOTAL_PAGES } from '@rafiq/quran-text';
import { arNum, Card, ensureQuran } from '@rafiq/web-shared';
import type { PageProgress } from '@rafiq/core';

export function Reader({ page, setPage, progress }: { page: number; setPage: (p: number) => void; progress: Record<number, PageProgress> }) {
  const [ready, setReady] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [jump, setJump] = useState(String(page));
  useEffect(() => { ensureQuran().then(() => setReady(true), e => setErr(String(e))); }, []);
  useEffect(() => setJump(String(page)), [page]);
  const ayahs = useMemo(() => (ready ? getPage(page) : []), [ready, page]);
  if (err) return <p className="rq-error">تعذّر تحميل نص المصحف.</p>;
  if (!ready) return <p className="rq-muted">جارٍ تحميل نص المصحف…</p>;
  const basmala = getAyah(1, 1).text;
  const head = ayahs[0];
  const status = progress[page];
  const go = (p: number) => setPage(Math.min(TOTAL_PAGES, Math.max(1, p)));
  return <Card title={<>المصحف · صفحة {arNum(page)}</>} aside={<span className="rq-small rq-muted">الجزء {arNum(juzOfAyahId(head.id))}{status ? ' · محفوظة' : ''}</span>}>
    <div className="rq-stack">
      <div className="rq-pager">
        <button className="rq-btn" onClick={() => go(page - 1)} disabled={page <= 1} aria-label="الصفحة السابقة">→ السابقة</button>
        <form className="rq-row" onSubmit={e => { e.preventDefault(); go(Number(jump) || page); }}>
          <label className="rq-row" style={{ fontWeight: 500 }}>صفحة <input inputMode="numeric" value={jump} onChange={e => setJump(e.target.value.replace(/\D/g, ''))} aria-label="رقم الصفحة" /></label>
          <select aria-label="انتقل إلى سورة" value="" onChange={e => e.target.value && go(firstPageOfSurah(Number(e.target.value)))}>
            <option value="">انتقل إلى سورة…</option>
            {surahs().map(s => <option key={s.n} value={s.n}>{arNum(s.n)}. {s.name}</option>)}
          </select>
        </form>
        <button className="rq-btn" onClick={() => go(page + 1)} disabled={page >= TOTAL_PAGES} aria-label="الصفحة التالية">التالية ←</button>
      </div>
      <div className="rq-mushaf" lang="ar">
        <div className="rq-mushaf__text">
          {ayahs.map(a => <React.Fragment key={a.id}>
            {a.ayah === 1 && <>
              <div className="rq-mushaf__surah">سورة {surahs()[a.surah - 1].name}</div>
              {a.surah !== 1 && a.surah !== 9 && <div className="rq-mushaf__basmala">{toDisplayText(basmala)}</div>}
            </>}
            <span>{toDisplayText(a.text)}</span><span className="rq-ayah-no">﴿{arNum(a.ayah)}﴾</span>{' '}
          </React.Fragment>)}
        </div>
      </div>
      <p className="rq-small rq-muted">الخط: Amiri Quran (رخصة SIL OFL 1.1). النص: رواية حفص، مصحف المدينة (٦٠٤ صفحات)، من مجمع الملك فهد عبر موسوعة القرآن الكريم (quranenc.com). البيانات مُتحقق منها آليًا ومثبتة ببصمة sha256، وتحتاج مراجعة بشرية من معلم مؤهل قبل الاعتماد التعليمي.</p>
    </div>
  </Card>;
}

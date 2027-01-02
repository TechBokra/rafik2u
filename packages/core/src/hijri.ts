/** Hijri date for display. Umm al-Qura through Intl where the platform has it; otherwise the tabular
 *  (arithmetical) calendar, which can differ by a day, so it is marked «تقريبًا». */
const MONTHS = ['محرم', 'صفر', 'ربيع الأول', 'ربيع الآخر', 'جمادى الأولى', 'جمادى الآخرة', 'رجب', 'شعبان', 'رمضان', 'شوال', 'ذو القعدة', 'ذو الحجة'];
export function tabularHijri(iso: string): { y: number; m: number; d: number } {
  const [Y, M, D] = iso.split('-').map(Number);
  const jd = Math.floor((1461 * (Y + 4800 + Math.floor((M - 14) / 12))) / 4) + Math.floor((367 * (M - 2 - 12 * Math.floor((M - 14) / 12))) / 12)
    - Math.floor((3 * Math.floor((Y + 4900 + Math.floor((M - 14) / 12)) / 100)) / 4) + D - 32075;
  let l = jd - 1948440 + 10632; const n = Math.floor((l - 1) / 10631); l = l - 10631 * n + 354;
  const j = Math.floor((10985 - l) / 5316) * Math.floor((50 * l) / 17719) + Math.floor(l / 5670) * Math.floor((43 * l) / 15238);
  l = l - Math.floor((30 - j) / 15) * Math.floor((17719 * j) / 50) - Math.floor(j / 16) * Math.floor((15238 * j) / 43) + 29;
  const m = Math.floor((24 * l) / 709), d = l - Math.floor((709 * m) / 24), y = 30 * n + j - 30;
  return { y, m, d };
}
const ar = (n: number) => String(n).replace(/\d/g, x => '٠١٢٣٤٥٦٧٨٩'[Number(x)]);
/** Hijri adjustment as in Mahyay: the learner may move the Hijri date one day back or forward (moon sighting). */
export const HIJRI_OFFSETS = [-1, 0, 1] as const;
export function shiftIsoDay(iso: string, days: number): string {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}
export function hijriLabel(iso0: string, offset = 0): string {
  const iso = offset ? shiftIsoDay(iso0, Math.max(-1, Math.min(1, Math.trunc(offset)))) : iso0;
  try {
    const f = new Intl.DateTimeFormat('ar-SA-u-ca-islamic-umalqura-nu-arab', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
    const out = f.format(new Date(iso + 'T12:00:00Z'));
    if (/[٠-٩]/.test(out) && /هـ/.test(out)) return out;
  } catch { /* no Intl calendar support */ }
  const h = tabularHijri(iso);
  return `${ar(h.d)} ${MONTHS[h.m - 1]} ${ar(h.y)} هـ (تقريبًا)`;
}
export function gregorianLabel(iso: string): string {
  const [y, m, d] = iso.split('-').map(Number);
  const M = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];
  return `${ar(d)} ${M[m - 1]} ${ar(y)}`;
}
export function weekdayLabel(iso: string): string {
  const [y, m, d] = iso.split('-').map(Number);
  return ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'][new Date(Date.UTC(y, m - 1, d)).getUTCDay()];
}

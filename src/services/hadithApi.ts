import { HadithCollectionSlug } from '../types';

const HADITH_CACHE_PREFIX = 'rifq_hadith_api_v1_';
const memoryHadithCache = new Map<string, string>();

export const HADITH_COLLECTIONS: {
  slug: HadithCollectionSlug;
  label: string;
}[] = [
  { slug: 'ara-bukhari', label: 'صحيح البخاري' },
  { slug: 'ara-muslim', label: 'صحيح مسلم' },
  { slug: 'ara-abudawud', label: 'سنن أبي داود' },
  { slug: 'ara-tirmidhi', label: 'سنن الترمذي' },
  { slug: 'ara-ibnmajah', label: 'سنن ابن ماجه' },
];

interface FawazHadithSingleResponse {
  hadiths?: {
    hadithnumber?: number;
    text?: string;
  }[];
}

export async function fetchVerifiedHadithText(
  collectionSlug: HadithCollectionSlug,
  hadithNumber: number
): Promise<string> {
  const cacheKey = `${collectionSlug}:${hadithNumber}`;
  if (memoryHadithCache.has(cacheKey)) {
    return memoryHadithCache.get(cacheKey)!;
  }

  try {
    const stored = localStorage.getItem(`${HADITH_CACHE_PREFIX}${cacheKey}`);
    if (stored) {
      memoryHadithCache.set(cacheKey, stored);
      return stored;
    }
  } catch {
    // Ignore storage read errors
  }

  const urls = [
    `https://cdn.jsdelivr.net/gh/fawazahmed0/hadith-api@1/editions/${collectionSlug}/${hadithNumber}.min.json`,
    `https://cdn.jsdelivr.net/gh/fawazahmed0/hadith-api@1/editions/${collectionSlug}/${hadithNumber}.json`,
  ];

  for (const url of urls) {
    try {
      const res = await fetch(url);
      if (!res.ok) continue;
      const json = (await res.json()) as FawazHadithSingleResponse;
      const text = json.hadiths?.[0]?.text?.trim();
      if (text) {
        memoryHadithCache.set(cacheKey, text);
        try {
          localStorage.setItem(`${HADITH_CACHE_PREFIX}${cacheKey}`, text);
        } catch {
          // Ignore storage quota errors
        }
        return text;
      }
    } catch {
      // Try next URL
    }
  }

  throw new Error('تعذر جلب نص الحديث من المصدر الموثوق حالياً.');
}

export interface HadithLibraryQuery {
  book: 'all' | import('../types').HadithBookId;
  chapterId?: number | null;
  narrator?: string;
  topic?: string;
  grade?: string;
  classification?: 'all' | import('../types').HadithRecordClassification;
  q?: string;
  page?: number;
  pageSize?: number;
}

export async function fetchHadithLibrarySummary(): Promise<
  import('../types').HadithLibraryManifest
> {
  const res = await fetch('/api/hadith-library/summary');
  if (!res.ok) {
    throw new Error('تعذر تحميل فهرس المكتبة الحديثية وتقرير الاكتمال.');
  }
  return (await res.json()) as import('../types').HadithLibraryManifest;
}

export async function searchHadithLibraryApi(
  query: HadithLibraryQuery
): Promise<import('../types').HadithLibrarySearchResponse> {
  const params = new URLSearchParams();
  params.set('book', query.book);
  if (query.chapterId !== undefined && query.chapterId !== null) {
    params.set('chapterId', String(query.chapterId));
  }
  if (query.narrator) params.set('narrator', query.narrator);
  if (query.topic) params.set('topic', query.topic);
  if (query.grade) params.set('grade', query.grade);
  if (query.classification) params.set('classification', query.classification);
  if (query.q) params.set('q', query.q);
  params.set('page', String(query.page ?? 1));
  params.set('pageSize', String(query.pageSize ?? 15));

  const res = await fetch(`/api/hadith-library/search?${params.toString()}`);
  if (!res.ok) {
    throw new Error('تعذر جلب الأحاديث من المكتبة الحديثية.');
  }
  return (await res.json()) as import('../types').HadithLibrarySearchResponse;
}

export async function syncHadithLibraryApi(): Promise<
  import('../types').HadithLibraryManifest
> {
  const res = await fetch('/api/hadith-library/sync', { method: 'POST' });
  if (!res.ok) {
    throw new Error('تعذر إعادة المزامنة مع المصادر الرقمية.');
  }
  return (await res.json()) as import('../types').HadithLibraryManifest;
}

export async function fetchHadithCurriculumMeta(): Promise<
  import('../types').HadithCurriculumManifest
> {
  const res = await fetch('/api/hadith-curriculum/meta');
  if (!res.ok) {
    throw new Error('تعذر تحميل فهرس خطة حفظ الحديث الموحدة.');
  }
  return (await res.json()) as import('../types').HadithCurriculumManifest;
}

const curriculumByIndexCache = new Map<
  number,
  {
    manifest: import('../types').HadithCurriculumManifest;
    item: import('../types').HadithCurriculumItem;
  }
>();
const curriculumByIdCache = new Map<
  string,
  {
    manifest: import('../types').HadithCurriculumManifest;
    item: import('../types').HadithCurriculumItem;
  }
>();

function cacheCurriculumEntry(entry: {
  manifest: import('../types').HadithCurriculumManifest;
  item: import('../types').HadithCurriculumItem;
}): void {
  if (!entry?.item) return;
  curriculumByIndexCache.set(entry.item.curriculumIndex, entry);
  curriculumByIdCache.set(entry.item.unifiedId, entry);
  // Bounded memory cache so long sessions stay fast without growing unbounded
  if (curriculumByIndexCache.size > 40) {
    const oldestKey = curriculumByIndexCache.keys().next().value;
    if (oldestKey !== undefined) curriculumByIndexCache.delete(oldestKey);
  }
  if (curriculumByIdCache.size > 40) {
    const oldestId = curriculumByIdCache.keys().next().value;
    if (oldestId !== undefined) curriculumByIdCache.delete(oldestId);
  }
}

export async function fetchCurriculumItemByIndex(index: number): Promise<{
  manifest: import('../types').HadithCurriculumManifest;
  item: import('../types').HadithCurriculumItem;
}> {
  const cached = curriculumByIndexCache.get(index);
  if (cached) {
    return cached;
  }
  const res = await fetch(`/api/hadith-curriculum/item/${index}`);
  if (!res.ok) {
    throw new Error('تعذر جلب الحديث المطلوب من خطة الحفظ.');
  }
  const data = (await res.json()) as {
    manifest: import('../types').HadithCurriculumManifest;
    item: import('../types').HadithCurriculumItem;
  };
  cacheCurriculumEntry(data);
  return data;
}

export function prewarmNextCurriculumItem(nextIndex: number): void {
  if (nextIndex < 1 || curriculumByIndexCache.has(nextIndex)) return;
  void fetchCurriculumItemByIndex(nextIndex).catch(() => {
    // Silent background prewarm
  });
}

export async function fetchCurriculumItemById(unifiedId: string): Promise<{
  manifest: import('../types').HadithCurriculumManifest;
  item: import('../types').HadithCurriculumItem;
}> {
  const cached = curriculumByIdCache.get(unifiedId);
  if (cached) {
    return cached;
  }
  const res = await fetch(
    `/api/hadith-curriculum/by-id/${encodeURIComponent(unifiedId)}`
  );
  if (!res.ok) {
    throw new Error('تعذر جلب سجل الحديث الموحد.');
  }
  const data = (await res.json()) as {
    manifest: import('../types').HadithCurriculumManifest;
    item: import('../types').HadithCurriculumItem;
  };
  cacheCurriculumEntry(data);
  return data;
}

export async function listCurriculumItemsApi(params: {
  page?: number;
  pageSize?: number;
  book?: 'all' | import('../types').HadithBookId;
  q?: string;
}): Promise<{
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
  items: import('../types').HadithCurriculumItem[];
}> {
  const sp = new URLSearchParams();
  if (params.book) sp.set('book', params.book);
  if (params.q) sp.set('q', params.q);
  sp.set('page', String(params.page ?? 1));
  sp.set('pageSize', String(params.pageSize ?? 20));
  const res = await fetch(`/api/hadith-curriculum/list?${sp.toString()}`);
  if (!res.ok) {
    throw new Error('تعذر استعراض قائمة خطة الأحاديث.');
  }
  return (await res.json()) as {
    total: number;
    page: number;
    pageSize: number;
    totalPages: number;
    items: import('../types').HadithCurriculumItem[];
  };
}

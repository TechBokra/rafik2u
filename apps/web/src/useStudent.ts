import { useCallback, useEffect, useState } from 'react';
import { useSession, type StudentSnapshot } from '@rafiq/web-shared';

/** Loads the signed-in student's plan, progress, days and recent sessions. */
export function useStudent() {
  const s = useSession();
  const uid = s.user?.uid;
  const [snap, setSnap] = useState<StudentSnapshot | null>(null);
  const [error, setError] = useState<string | null>(null);
  const reload = useCallback(async () => {
    if (!uid) return;
    try { setError(null); setSnap(await s.repo.load(uid)); }
    catch (e) { setError((e as Error).message || 'تعذّر تحميل البيانات'); }
  }, [uid, s.repo]);
  useEffect(() => { setSnap(null); void reload(); }, [reload]);
  return { snap, error, reload, uid };
}

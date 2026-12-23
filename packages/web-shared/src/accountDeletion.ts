/** Firebase (web SDK) backend for the core account-deletion workflow. Server-only reads; batched deletes. */
import { deleteUser, EmailAuthProvider, GoogleAuthProvider, reauthenticateWithCredential, reauthenticateWithPopup, type Auth } from 'firebase/auth';
import { collection, doc, getDocFromServer, getDocsFromServer, serverTimestamp, setDoc, writeBatch, type Firestore } from 'firebase/firestore';
import type { DeletionBackend } from '@rafiq/core';

const SUBCOLLECTIONS = ['plan', 'pages', 'surahs', 'days', 'sessions', 'inventory'] as const;

export function firebaseDeletionBackend(auth: Auth, db: Firestore): DeletionBackend {
  return {
    currentUid: () => auth.currentUser?.uid ?? null,
    providers: () => (auth.currentUser?.providerData ?? []).map(p => p.providerId),
    async reauthenticate(input) {
      const u = auth.currentUser;
      if (!u) throw new Error('not signed in');
      if (input.kind === 'google') {
        try { await reauthenticateWithPopup(u, new GoogleAuthProvider()); }
        catch (e) { const c = String((e as { code?: string })?.code ?? e); throw new Error(/popup-closed|cancelled-popup|user-cancelled/.test(c) ? 'cancelled' : c); }
        return;
      }
      if (!u.email) throw new Error('no signed-in email user');
      await reauthenticateWithCredential(u, EmailAuthProvider.credential(u.email, input.password));
    },
    async writeTombstone(uid) {
      try { await setDoc(doc(db, `users/${uid}`), { deletionRequestedAt: serverTimestamp() }); }
      catch (e) {
        // Resume: an existing tombstone cannot be re-stamped (rules) — that is success.
        const s = await getDocFromServer(doc(db, `users/${uid}`));
        if (!(s.exists() && 'deletionRequestedAt' in (s.data() ?? {}))) throw e;
      }
    },
    async listAccountDocs(uid) {
      const out: string[] = [];
      for (const c of SUBCOLLECTIONS) for (const d of (await getDocsFromServer(collection(db, `users/${uid}/${c}`))).docs) out.push(d.ref.path);
      return out;
    },
    async deleteDocs(paths) {
      for (let i = 0; i < paths.length; i += 400) {
        const b = writeBatch(db);
        for (const p of paths.slice(i, i + 400)) b.delete(doc(db, p));
        await b.commit();
      }
    },
    async deleteAuthUser() { if (!auth.currentUser) throw new Error('not signed in'); await deleteUser(auth.currentUser); },
  };
}

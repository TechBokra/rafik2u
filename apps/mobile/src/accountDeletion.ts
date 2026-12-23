/** React Native Firebase backend for the core account-deletion workflow (same contract as the web one). Ported from v0.4 for 0.7, with Google re-authentication. */
import { deleteUser, EmailAuthProvider, GoogleAuthProvider, reauthenticateWithCredential } from '@react-native-firebase/auth';
import { collection, doc, getDocFromServer, getDocsFromServer, serverTimestamp, setDoc, writeBatch } from '@react-native-firebase/firestore';
import { GoogleSignin } from '@react-native-google-signin/google-signin';
import type { DeletionBackend } from '@rafiq/core';
import { clients } from './firebase';

const SUBCOLLECTIONS = ['plan', 'pages', 'surahs', 'days', 'sessions', 'inventory'] as const;

export function firebaseDeletionBackend(googleClientId?: string): DeletionBackend {
  const { auth, db } = clients();
  return {
    currentUid: () => auth.currentUser?.uid ?? null,
    providers: () => (auth.currentUser?.providerData ?? []).map(p => p.providerId),
    async reauthenticate(input) {
      const u = auth.currentUser;
      if (!u) throw new Error('not signed in');
      if (input.kind === 'google') {
        if (!googleClientId) throw new Error('Google sign-in unavailable in this build');
        GoogleSignin.configure({ webClientId: googleClientId });
        await GoogleSignin.hasPlayServices({ showPlayServicesUpdateDialog: true });
        const r = await GoogleSignin.signIn();
        if (r.type !== 'success') throw new Error('cancelled');
        if (!r.data.idToken) throw new Error('Missing Google identity token');
        await reauthenticateWithCredential(u, GoogleAuthProvider.credential(r.data.idToken));
        return;
      }
      if (!u.email) throw new Error('no signed-in email user');
      await reauthenticateWithCredential(u, EmailAuthProvider.credential(u.email, input.password));
    },
    async writeTombstone(uid) {
      try { await setDoc(doc(db, `users/${uid}`), { deletionRequestedAt: serverTimestamp() }); }
      catch (e) {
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

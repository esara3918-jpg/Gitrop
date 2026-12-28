import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import {
  createUserWithEmailAndPassword, deleteUser, EmailAuthProvider, GoogleAuthProvider, onAuthStateChanged,
  reauthenticateWithCredential, reauthenticateWithPopup, sendEmailVerification, sendPasswordResetEmail, signInWithCredential,
  signInWithEmailAndPassword, signInWithPopup, signOut, type User,
} from 'firebase/auth';
import { FirebaseAuthentication } from '@capacitor-firebase/authentication';
import { auth, native } from './firebase';
import { blockedIds, deleteAccountData, getProfile, isAdmin, setBlocked } from './data';
import type { Profile } from './types';

async function googleCredential() {
  const result = await FirebaseAuthentication.signInWithGoogle();
  return GoogleAuthProvider.credential(result.credential?.idToken, result.credential?.accessToken);
}

export async function signInGoogle() {
  if (native) await signInWithCredential(auth, await googleCredential());
  else await signInWithPopup(auth, new GoogleAuthProvider());
}
export const signInEmail = (email: string, password: string) => signInWithEmailAndPassword(auth, email, password);
export async function signUpEmail(email: string, password: string) {
  const { user } = await createUserWithEmailAndPassword(auth, email, password);
  await sendEmailVerification(user).catch(() => {});
}
export const resetPassword = (email: string) => sendPasswordResetEmail(auth, email);
export async function logOut() {
  if (native) await FirebaseAuthentication.signOut().catch(() => {});
  await signOut(auth);
}

export async function deleteAccount(password: string) {
  const user = auth.currentUser!;
  // Confirm identity before touching any data, so a stale session cannot leave a half-deleted account.
  if (user.providerData.some((p) => p.providerId === 'password')) {
    await reauthenticateWithCredential(user, EmailAuthProvider.credential(user.email!, password));
  } else if (native) {
    await reauthenticateWithCredential(user, await googleCredential());
  } else {
    await reauthenticateWithPopup(user, new GoogleAuthProvider());
  }
  await deleteAccountData(user.uid);
  await deleteUser(user);
}

export function authMessage(e: unknown): string {
  const code = (e as { code?: string }).code ?? '';
  const known: Record<string, string> = {
    'auth/invalid-credential': 'No account matches that email and password. Check them, or create an account.',
    'auth/user-not-found': 'No account uses that email. Create one first.',
    'auth/wrong-password': 'Wrong password.',
    'auth/email-already-in-use': 'That email already has an account. Sign in instead.',
    'auth/weak-password': 'Use a password with at least 6 characters.',
    'auth/invalid-email': 'That email address is not valid.',
    'auth/popup-closed-by-user': 'Google sign-in was closed before it finished.',
    'auth/unauthorized-domain': 'This web address is not in Firebase > Authentication > Authorized domains.',
    'auth/too-many-requests': 'Too many attempts. Wait a moment and try again.',
  };
  return known[code] ?? (e as Error).message ?? 'Something went wrong.';
}

interface Session {
  user: User | null; profile: Profile | null; admin: boolean; blocked: Set<string>; loading: boolean;
  refresh: () => Promise<void>; block: (uid: string, on: boolean) => Promise<void>;
}
const Ctx = createContext<Session>(null!);
export const useSession = () => useContext(Ctx);

export function SessionProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [admin, setAdmin] = useState(false);
  const [blocked, setBlockedSet] = useState<Set<string>>(new Set());
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState('');

  const load = useCallback(async (u: User | null) => {
    setFailed('');
    try {
      const [p, a, b] = u
        ? await Promise.all([getProfile(u.uid), isAdmin(u.uid).catch(() => false), blockedIds(u.uid)])
        : [null, false, [] as string[]];
      setUser(u); setProfile(p); setAdmin(a); setBlockedSet(new Set(b));
    } catch (e) {
      setFailed((e as Error).message);
    }
    setLoading(false);
  }, []);

  useEffect(() => onAuthStateChanged(auth, (u) => { setLoading(true); void load(u); }), [load]);

  const refresh = useCallback(() => load(auth.currentUser), [load]);
  const block = async (other: string, on: boolean) => {
    await setBlocked(user!.uid, other, on);
    await refresh();
  };

  if (failed) {
    return (
      <div className="center-card">
        <h1>Could not load your account</h1>
        <p className="error">{failed}</p>
        <button className="primary" onClick={() => void refresh()}>Try again</button>
      </div>
    );
  }
  return <Ctx.Provider value={{ user, profile, admin, blocked, loading, refresh, block }}>{children}</Ctx.Provider>;
}

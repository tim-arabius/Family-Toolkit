import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import {
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  signInWithRedirect,
  signOut as fbSignOut,
  type User,
} from "firebase/auth";
import { clearIndexedDbPersistence, doc, getDoc, setDoc, terminate, updateDoc } from "firebase/firestore";
import { FirebaseError } from "firebase/app";
import { paths, type AccessRole, type UserProfile } from "@toolbox/shared";
import { httpsCallable } from "firebase/functions";
import { auth, db, functions } from "@/firebase";
import { disablePushOnThisDevice, resumePushIfAllowed } from "@/lib/notifications";
import { postToServiceWorker } from "@/lib/swMessages";

export type AuthState =
  | { status: "loading" }
  | { status: "signed-out" }
  /** Signed in with Google, but the account is not on the allowlist in firestore.rules. */
  | { status: "denied"; email: string | null }
  | { status: "signed-in"; user: User; role: AccessRole | null };

interface AuthContextValue {
  state: AuthState;
  signIn: () => Promise<void>;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

/**
 * Creates/refreshes users/{uid}. This doubles as the allowlist check: the write
 * only succeeds if firestore.rules recognises the account as the owner.
 */
async function upsertProfile(user: User): Promise<void> {
  const ref = doc(db, paths.user(user.uid));
  const now = Date.now();
  const snapshot = await getDoc(ref);
  if (snapshot.exists()) {
    await updateDoc(ref, { lastLoginAt: now, displayName: user.displayName, photoURL: user.photoURL });
    return;
  }
  const profile: UserProfile = {
    displayName: user.displayName,
    email: user.email,
    photoURL: user.photoURL,
    timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    createdAt: now,
    lastLoginAt: now,
  };
  await setDoc(ref, profile);
}

/** So approved people can add each other to shared trips by email. */
async function upsertDirectory(user: User): Promise<void> {
  if (!user.email) return;
  await setDoc(doc(db, "directory", user.email.toLowerCase()), {
    uid: user.uid,
    name: user.displayName ?? "",
    photoURL: user.photoURL,
  });
}

/** Per-person UI state kept in localStorage (e.g. a running rest timer) uses the "toolbox." prefix. */
function clearLocalAppState() {
  try {
    for (const key of Object.keys(localStorage)) if (key.startsWith("toolbox.")) localStorage.removeItem(key);
  } catch {
    // storage unavailable: nothing to clear
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<AuthState>({ status: "loading" });

  useEffect(
    () =>
      onAuthStateChanged(auth, async (user) => {
        if (!user) {
          setState((prev) => (prev.status === "denied" ? prev : { status: "signed-out" }));
          return;
        }
        // Who you are on this Toolbox: on a new install this also makes the owner the first admin.
        // Remembered for offline use; the rules check it on every read and write anyway.
        const roleKey = `toolbox.role.${user.uid}`;
        let role = (localStorage.getItem(roleKey) as AccessRole | null) ?? null;
        try {
          const r = await httpsCallable<{ timeZone: string }, { role: AccessRole | null }>(functions, "ensureAccess")({
            timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
          });
          role = r.data.role;
          if (!role) {
            localStorage.removeItem(roleKey);
            setState({ status: "denied", email: user.email });
            await fbSignOut(auth);
            return;
          }
          localStorage.setItem(roleKey, role);
        } catch (err) {
          console.warn("Access check failed (offline?)", err);
        }
        try {
          await upsertProfile(user);
          void upsertDirectory(user).catch((err) => console.warn("Directory sync failed", err));
          setState({ status: "signed-in", user, role });
          void resumePushIfAllowed(user.uid).catch((err) => console.warn("Push registration failed", err));
        } catch (err) {
          if (err instanceof FirebaseError && err.code === "permission-denied") {
            setState({ status: "denied", email: user.email });
            await fbSignOut(auth);
            return;
          }
          // Offline or transient error: trust the cached Auth session; rules
          // still protect every read/write server-side.
          console.warn("Profile sync failed", err);
          setState({ status: "signed-in", user, role });
        }
      }),
    [],
  );

  const value = useMemo<AuthContextValue>(
    () => ({
      state,
      signIn: async () => {
        const provider = new GoogleAuthProvider();
        provider.setCustomParameters({ prompt: "select_account" });
        try {
          await signInWithPopup(auth, provider);
        } catch (err) {
          // Installed PWAs on some Android builds block popups; fall back to redirect.
          if (err instanceof FirebaseError && err.code === "auth/popup-blocked") {
            await signInWithRedirect(auth, provider);
            return;
          }
          throw err;
        }
      },
      signOut: async () => {
        // Leave nothing of this person on the device, so someone else can sign in on it safely.
        const user = auth.currentUser;
        if (user) {
          await Promise.allSettled([
            disablePushOnThisDevice(user.uid),
            postToServiceWorker({ type: "timer:cancel" }),
          ]);
        }
        clearLocalAppState();
        await fbSignOut(auth);
        // Drop the offline copy of their Firestore data, then start a fresh app instance.
        await terminate(db);
        await clearIndexedDbPersistence(db).catch((err) => console.warn("Could not clear offline cache", err));
        window.location.assign("/login");
      },
    }),
    [state],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside <AuthProvider>");
  return ctx;
}

/** For components rendered behind <RequireAuth>, where a user is guaranteed. */
export function useUser(): User {
  const { state } = useAuth();
  if (state.status !== "signed-in") throw new Error("useUser called outside an authenticated route");
  return state.user;
}

/** "admin" or "member" (null while unknown offline). */
export function useRole(): AccessRole | null {
  const { state } = useAuth();
  return state.status === "signed-in" ? state.role : null;
}

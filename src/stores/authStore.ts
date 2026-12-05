"use client";

import { create } from "zustand";
import { persist } from "zustand/middleware";
import {
  GoogleAuthProvider,
  signInWithPopup,
  signOut,
  onAuthStateChanged,
  User as FirebaseUser,
} from "firebase/auth";
import { auth, googleProvider } from "@/lib/firebase";
import {
  createUser,
  getUser,
  updateUser,
  subscribeToUser,
} from "@/lib/firestore";
import type { User } from "@/types";
import type { Unsubscribe } from "firebase/firestore";

interface AuthState {
  user: User | null;
  firebaseUser: FirebaseUser | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  isAuthReady: boolean;
  login: () => Promise<void>;
  logout: () => Promise<void>;
  updateUser: (updates: Partial<User>) => void;
}

// Convert Firebase user to our User type
const firebaseToUser = (firebaseUser: FirebaseUser): User => ({
  id: firebaseUser.uid,
  name: firebaseUser.displayName || "Anonymous",
  email: firebaseUser.email || "",
  photoURL: firebaseUser.photoURL || "",
  plan: "free",
  subscriptionStatus: "active",
  createdAt: new Date().toISOString(),
});

export const useAuthStore = create<AuthState>()(
  persist(
    (set, get) => ({
      user: null,
      firebaseUser: null,
      isAuthenticated: false,
      isLoading: false,
      isAuthReady: false,

      login: async () => {
        set({ isLoading: true });
        try {
          const result = await signInWithPopup(auth, googleProvider);
          const firebaseUser = result.user;

          // Check if user exists in Firestore
          let user = await getUser(firebaseUser.uid);

          // If new user, create in Firestore
          if (!user) {
            user = firebaseToUser(firebaseUser);
            await createUser(user);
          }

          set({
            user,
            firebaseUser,
            isAuthenticated: true,
            isLoading: false,
          });

          // Post-login redirect: honour an internal path stored before login
          // (plan checkout, invitations…); otherwise open the Activity Center.
          if (typeof window !== "undefined") {
            const stored = localStorage.getItem("tasklyn-redirect-after-login");
            localStorage.removeItem("tasklyn-redirect-after-login");
            const isSafeInternal =
              !!stored && stored.startsWith("/") && !stored.startsWith("//");
            const target = isSafeInternal ? stored! : "/activity";
            const here = window.location.pathname;
            // Only navigate away from public entry points or when a specific
            // destination was requested — never yank users out of the app.
            if (isSafeInternal || here === "/" || here === "/pricing") {
              window.location.href = target;
            }
          }
        } catch (error) {
          console.error("Login error:", error);
          set({ isLoading: false });
          throw error;
        }
      },

      logout: async () => {
        try {
          await signOut(auth);
          set({
            user: null,
            firebaseUser: null,
            isAuthenticated: false,
          });
        } catch (error) {
          console.error("Logout error:", error);
          throw error;
        }
      },

      updateUser: (updates) => {
        set((state) => ({
          user: state.user ? { ...state.user, ...updates } : null,
        }));
      },
    }),
    {
      name: "auth-storage",
      partialize: (state) => ({ user: state.user }),
    },
  ),
);

// Single active user-profile listener — replaced on every auth change so
// sign-in/sign-out cycles never stack duplicate Firestore listeners.
let userProfileUnsubscribe: Unsubscribe | null = null;

// Initialize auth state listener
let authListenerStarted = false;
export const initAuthListener = () => {
  if (authListenerStarted) return;
  authListenerStarted = true;
  if (process.env.NEXT_PUBLIC_UI_PREVIEW === "1") {
    // TEMP visual-QA harness
    import("@/lib/devPreview").then((m) => m.seedDevPreview());
    return;
  }
  onAuthStateChanged(auth, async (firebaseUser) => {
    if (firebaseUser) {
      const uid = firebaseUser.uid;
      // Instant start: if this device already has this user's profile
      // (persisted from the last session), open the app right away and let
      // the live profile listener refresh it in the background. Only a first
      // sign-in on this device waits for the profile read.
      const persisted = useAuthStore.getState().user;
      let user: User | null = persisted && persisted.id === uid ? persisted : null;
      if (!user) {
        user = await getUser(uid).catch(() => null);
        if (!user) {
          user = firebaseToUser(firebaseUser);
          await createUser(user).catch((error) =>
            console.error("No se pudo crear el perfil:", error),
          );
        }
      }

      useAuthStore.setState({
        user,
        firebaseUser,
        isAuthenticated: true,
        isAuthReady: true,
        isLoading: false,
      });

      userProfileUnsubscribe?.();
      let synced = false;
      userProfileUnsubscribe = subscribeToUser(uid, (updatedUser) => {
        if (!updatedUser) return;
        useAuthStore.setState({ user: updatedUser });
        if (synced) return;
        synced = true;
        // Sync Firebase Auth data to Firestore if the stored name is generic
        // or the photo URL changed (e.g. user updated their Google profile).
        const syncUpdates: Partial<User> = {};
        const isGenericName =
          !updatedUser.name ||
          updatedUser.name === "Anonymous" ||
          updatedUser.name === "Default User";
        if (isGenericName && firebaseUser.displayName) {
          syncUpdates.name = firebaseUser.displayName;
        }
        if (firebaseUser.photoURL && updatedUser.photoURL !== firebaseUser.photoURL) {
          syncUpdates.photoURL = firebaseUser.photoURL;
        }
        if (Object.keys(syncUpdates).length > 0) {
          void updateUser(uid, syncUpdates).catch(() => {});
        }
      });
    } else {
      userProfileUnsubscribe?.();
      userProfileUnsubscribe = null;
      useAuthStore.setState({
        user: null,
        firebaseUser: null,
        isAuthenticated: false,
        isAuthReady: true,
        isLoading: false,
      });
    }
  });
};

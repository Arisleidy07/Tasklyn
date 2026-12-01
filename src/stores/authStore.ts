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
export const initAuthListener = () => {
  if (process.env.NEXT_PUBLIC_UI_PREVIEW === "1") {
    // TEMP visual-QA harness
    import("@/lib/devPreview").then((m) => m.seedDevPreview());
    return;
  }
  onAuthStateChanged(auth, async (firebaseUser) => {
    if (firebaseUser) {
      let user = await getUser(firebaseUser.uid);

      if (!user) {
        user = firebaseToUser(firebaseUser);
        await createUser(user);
      } else {
        // Sync Firebase Auth data to Firestore if the stored name is generic
        // or if the photo URL has changed (e.g. user updated Google profile)
        const syncUpdates: Partial<typeof user> = {};
        const isGenericName =
          !user.name ||
          user.name === "Anonymous" ||
          user.name === "Default User";
        if (isGenericName && firebaseUser.displayName) {
          syncUpdates.name = firebaseUser.displayName;
        }
        if (firebaseUser.photoURL && user.photoURL !== firebaseUser.photoURL) {
          syncUpdates.photoURL = firebaseUser.photoURL;
        }
        if (Object.keys(syncUpdates).length > 0) {
          await updateUser(firebaseUser.uid, syncUpdates);
          user = { ...user, ...syncUpdates };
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
      userProfileUnsubscribe = subscribeToUser(firebaseUser.uid, (updatedUser) => {
        if (updatedUser) {
          useAuthStore.setState({ user: updatedUser });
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

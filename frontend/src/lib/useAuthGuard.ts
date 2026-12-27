"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { onAuthStateChanged, signOut, User } from "firebase/auth";
import { collection, doc, getDoc, getDocs, limit, query, where } from "firebase/firestore";
import { auth, db } from "@/lib/firebase";

export type UserProfile = {
  id: string;
  uid: string;
  name?: string;
  email?: string;
  role?: string;
  status?: string;
};

/**
 * Loads the Firestore profile for a signed-in user.
 * Profiles are stored at users/{uid}. Older accounts were stored with a random
 * document ID, so fall back to a lookup by the uid field.
 */
export async function getUserProfile(user: User): Promise<UserProfile | null> {
  try {
    const snap = await getDoc(doc(db, "users", user.uid));
    if (snap.exists()) return { id: snap.id, ...(snap.data() as Omit<UserProfile, "id">) };
  } catch {
    // ignore and try the legacy lookup
  }
  try {
    const legacy = await getDocs(query(collection(db, "users"), where("uid", "==", user.uid), limit(1)));
    if (!legacy.empty) {
      const d = legacy.docs[0];
      return { id: d.id, ...(d.data() as Omit<UserProfile, "id">) };
    }
  } catch {
    // blocked by security rules or not found
  }
  return null;
}

export function isApproved(profile: UserProfile | null) {
  return !!profile && profile.status === "approved";
}

export function isAdmin(profile: UserProfile | null) {
  return isApproved(profile) && profile!.role === "admin";
}

/** Admins and bursars can manage school fees. */
export function canManageFees(profile: UserProfile | null) {
  return isApproved(profile) && (profile!.role === "admin" || profile!.role === "bursar");
}

/**
 * Guards a page: only signed-in, admin-approved users may stay.
 * Pass { requireAdmin: true } for admin-only pages, { requireFees: true } for fees pages.
 */
export function useAuthGuard(options: { requireAdmin?: boolean; requireFees?: boolean } = {}) {
  const { requireAdmin = false, requireFees = false } = options;
  const router = useRouter();
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (currentUser) => {
      if (!currentUser) {
        router.replace("/login");
        return;
      }
      const p = await getUserProfile(currentUser);
      if (!isApproved(p)) {
        await signOut(auth);
        router.replace("/login?status=pending");
        return;
      }
      if ((requireAdmin && !isAdmin(p)) || (requireFees && !canManageFees(p))) {
        router.replace("/dashboard");
        return;
      }
      setUser(currentUser);
      setProfile(p);
      setReady(true);
    });
    return () => unsubscribe();
  }, [router, requireAdmin, requireFees]);

  return { user, profile, ready };
}

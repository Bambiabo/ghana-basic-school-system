"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { onAuthStateChanged, signOut, User } from "firebase/auth";
import { collection, doc, getDoc, getDocs, limit, query, where } from "firebase/firestore";
import { auth, db } from "@/lib/firebase";
import { ADMIN_EMAILS } from "@/lib/school";

export type UserProfile = {
  id: string;
  uid: string;
  name?: string;
  email?: string;
  role?: string;
  status?: string;
};

export function isSystemAdminEmail(email?: string | null): boolean {
  if (!email) return false;
  const target = email.trim().toLowerCase();
  return ADMIN_EMAILS.some(a => a.trim().toLowerCase() === target);
}

/**
 * Loads the Firestore profile for a signed-in user.
 * Profiles are stored at users/{uid}. Older accounts were stored with a random
 * document ID, so fall back to a lookup by the uid field.
 */
export async function getUserProfile(user: User): Promise<UserProfile | null> {
  try {
    const snap = await getDoc(doc(db, "users", user.uid));
    if (snap.exists()) {
      const data = snap.data() as Omit<UserProfile, "id">;
      if (isSystemAdminEmail(user.email || data.email)) {
        return { id: snap.id, ...data, role: "admin", status: "approved" };
      }
      return { id: snap.id, ...data };
    }
  } catch {
    // ignore and try the legacy lookup
  }
  try {
    const legacy = await getDocs(query(collection(db, "users"), where("uid", "==", user.uid), limit(1)));
    if (!legacy.empty) {
      const d = legacy.docs[0];
      const data = d.data() as Omit<UserProfile, "id">;
      if (isSystemAdminEmail(user.email || data.email)) {
        return { id: d.id, ...data, role: "admin", status: "approved" };
      }
      return { id: d.id, ...data };
    }
  } catch {
    // blocked by security rules or not found
  }

  // If user is a designated system admin but has no profile yet, return an approved admin profile
  if (isSystemAdminEmail(user.email)) {
    return {
      id: user.uid,
      uid: user.uid,
      name: user.displayName || "Admin",
      email: user.email || undefined,
      role: "admin",
      status: "approved",
    };
  }

  return null;
}

export function isApproved(profile: UserProfile | null) {
  if (!profile) return false;
  if (isSystemAdminEmail(profile.email)) return true;
  return profile.status === "approved";
}

function normalizedRole(profile: UserProfile | null) {
  return profile?.role?.trim().toLowerCase() || "";
}

export function isAdmin(profile: UserProfile | null) {
  if (!profile) return false;
  if (isSystemAdminEmail(profile.email)) return true;
  return isApproved(profile) && normalizedRole(profile) === "admin";
}

/** Admins and teachers can use students, scores, attendance and reports. */
export function canUseAcademics(profile: UserProfile | null) {
  const role = normalizedRole(profile);
  return isAdmin(profile) || (isApproved(profile) && (role === "admin" || role === "teacher"));
}

/** Admins and bursars can manage school fees. */
export function canManageFees(profile: UserProfile | null) {
  const role = normalizedRole(profile);
  return isApproved(profile) && (role === "admin" || role === "bursar");
}

/**
 * Guards a page: only signed-in, admin-approved users may stay.
 * Pass { requireAdmin: true } for admin-only pages, { requireFees: true } for fees pages.
 */
export function useAuthGuard(options: { requireAdmin?: boolean; requireFees?: boolean; requireAcademics?: boolean } = {}) {
  const { requireAdmin = false, requireFees = false, requireAcademics = false } = options;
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
      if ((requireAdmin && !isAdmin(p)) || (requireFees && !canManageFees(p)) || (requireAcademics && !canUseAcademics(p))) {
        router.replace("/dashboard");
        return;
      }
      setUser(currentUser);
      setProfile(p);
      setReady(true);
    });
    return () => unsubscribe();
  }, [router, requireAdmin, requireFees, requireAcademics]);

  return { user, profile, ready };
}

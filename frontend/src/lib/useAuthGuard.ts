"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { api } from "@/lib/api";

export type UserProfile = {
  id: number;
  uid: string;
  name: string;
  email: string;
  role: string;
  status?: string;
  assignedClass?: string;
  schoolId?: string | null;
  platformAdmin?: boolean;
};

export function isApproved(profile: UserProfile | null) {
  return Boolean(profile);
}

export function normalizedRole(profile: UserProfile | null): "admin" | "head_teacher" | "teacher" | "accountant" | "parent" | "" {
  const role = profile?.role?.trim().toLowerCase().replace(/[\s-]+/g, "_") || "";
  if (role === "admin" || role === "school_admin") return "admin";
  if (role === "head_teacher" || role === "headmaster" || role === "head" || role === "head/proprietor") return "head_teacher";
  if (role === "teacher") return "teacher";
  if (role === "accountant") return "accountant";
  if (role === "parent") return "parent";
  return "";
}

export function isAdmin(profile: UserProfile | null) {
  return isApproved(profile) && normalizedRole(profile) === "admin";
}

export function isHeadTeacher(profile: UserProfile | null) {
  return isApproved(profile) && normalizedRole(profile) === "head_teacher";
}

export function canManageFees(profile: UserProfile | null) {
  return isAdmin(profile) || isHeadTeacher(profile) || normalizedRole(profile) === "accountant";
}

export function canUseAcademics(profile: UserProfile | null) {
  return isApproved(profile) && ["admin", "head_teacher", "teacher"].includes(normalizedRole(profile));
}

export function canManageAcademicClass(profile: UserProfile | null, className: string) {
  if (isAdmin(profile) || isHeadTeacher(profile)) return true;
  return normalizedRole(profile) === "teacher"
    && Boolean(profile?.assignedClass)
    && profile?.assignedClass === className;
}

export function useAuthGuard(options: {
  requireAdmin?: boolean;
  requireHeadTeacher?: boolean;
  requireFees?: boolean;
  requireAcademics?: boolean;
} = {}) {
  const { requireAdmin = false, requireHeadTeacher = false, requireFees = false, requireAcademics = false } = options;
  const router = useRouter();
  const [user, setUser] = useState<UserProfile | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const p = await api<UserProfile>("/api/me");
        if (!active) return;
        p.uid = String(p.id);
        if (
          (requireAdmin && !isAdmin(p))
          || (requireHeadTeacher && !isHeadTeacher(p) && !isAdmin(p))
          || (requireFees && !canManageFees(p))
          || (requireAcademics && !canUseAcademics(p))
        ) {
          router.replace("/dashboard");
          return;
        }
        setUser(p);
        setProfile(p);
        setReady(true);
      } catch {
        if (active) router.replace("/login");
      }
    })();
    return () => { active = false; };
  }, [router, requireAdmin, requireHeadTeacher, requireFees, requireAcademics]);

  return { user, profile, ready };
}

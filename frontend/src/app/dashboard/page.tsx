"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { api } from "@/lib/api";
import {
  useAuthGuard,
  isAdmin,
  isHeadTeacher,
  canManageFees,
  canUseAcademics,
} from "@/lib/useAuthGuard";
import Link from "next/link";
import { SCHOOL } from "@/lib/school";
import { db } from "@/lib/firebase";
import { collection, getDocs, query, where } from "firebase/firestore";

type DashboardMetrics = {
  enrolment: number | null;
  attendanceRate: number | null;
  feesCollected: number | null;
};

const emptyMetrics: DashboardMetrics = {
  enrolment: null,
  attendanceRate: null,
  feesCollected: null,
};

export default function DashboardPage() {
  const { user, profile, ready } = useAuthGuard();
  const router = useRouter();
  const [metrics, setMetrics] = useState<DashboardMetrics>(emptyMetrics);
  const [metricsLoading, setMetricsLoading] = useState(true);
  const [metricsError, setMetricsError] = useState("");

  useEffect(() => {
    if (!ready || !profile) return;
    let active = true;
    const loadMetrics = async () => {
      setMetrics(emptyMetrics);
      setMetricsError("");
      const hasAcademicMetrics = canUseAcademics(profile);
      const hasFeeMetrics = canManageFees(profile);
      const isTeacher = profile.role.trim().toLowerCase() === "teacher";
      const canViewSchoolWideMetrics = isAdmin(profile) || isHeadTeacher(profile);

      if (!hasAcademicMetrics && !hasFeeMetrics) {
        setMetricsLoading(false);
        return;
      }
      if (isTeacher && !profile.assignedClass) {
        setMetricsError("Your account is not assigned to a class. Contact an administrator.");
        setMetricsLoading(false);
        return;
      }

      try {
        setMetricsLoading(true);
        const studentConstraints = [where("schoolId", "==", SCHOOL.id)];
        const attendanceConstraints = [
          where("schoolId", "==", SCHOOL.id),
          where("academicYear", "==", SCHOOL.academicYear),
        ];
        if (!canViewSchoolWideMetrics && profile.assignedClass) {
          studentConstraints.push(where("class", "==", profile.assignedClass));
          attendanceConstraints.push(where("class", "==", profile.assignedClass));
        }

        const studentPromise = hasAcademicMetrics
          ? getDocs(query(collection(db, "students"), ...studentConstraints))
          : Promise.resolve(null);
        const attendancePromise = hasAcademicMetrics
          ? getDocs(query(collection(db, "attendance"), ...attendanceConstraints))
          : Promise.resolve(null);
        const paymentPromise = hasFeeMetrics
          ? getDocs(query(
            collection(db, "payments"),
            where("schoolId", "==", SCHOOL.id),
            where("year", "==", SCHOOL.academicYear),
            where("voided", "==", false),
          ))
          : Promise.resolve(null);
        const [studentSnapshot, attendanceSnapshot, paymentSnapshot] = await Promise.all([
          studentPromise,
          attendancePromise,
          paymentPromise,
        ]);

        const nextMetrics: DashboardMetrics = { ...emptyMetrics };
        if (studentSnapshot && attendanceSnapshot) {
          const activeStudents = studentSnapshot.docs.filter((studentDoc) => studentDoc.data().status !== "former");
          const attendanceRecords = attendanceSnapshot.docs.map((attendanceDoc) => attendanceDoc.data());
          const present = attendanceRecords.filter((record) => record.status === "Present" || record.status === "Late").length;
          nextMetrics.enrolment = activeStudents.length;
          nextMetrics.attendanceRate = attendanceRecords.length
            ? Math.round((present / attendanceRecords.length) * 100)
            : 0;
        }
        if (paymentSnapshot) {
          nextMetrics.feesCollected = paymentSnapshot.docs.reduce(
            (sum, paymentDoc) => sum + Number(paymentDoc.data().amount || 0),
            0,
          );
        }
        if (active) setMetrics(nextMetrics);
      } catch (error) {
        console.error("Dashboard metrics failed to load", error);
        if (active) setMetricsError("Dashboard metrics could not be loaded. Please try again later.");
      } finally {
        if (active) setMetricsLoading(false);
      }
    };
    void loadMetrics();
    return () => {
      active = false;
    };
  }, [ready, profile]);

  const handleLogout = async () => {
    await api("/api/logout", { method: "POST" }).catch(() => undefined);
    router.push("/login");
  };

  if (!ready || !user) return <div className="p-8 text-center">Loading...</div>;

  return (
    <div className="min-h-screen bg-gray-50">
      <div className="bg-indigo-900 text-white p-4 flex justify-between items-center">
        <div className="flex items-center gap-3">
          <img src={SCHOOL.logo} alt="" className="w-12 h-12 bg-white rounded-full" />
          <div>
          <h1 className="text-xl font-bold">{SCHOOL.name}</h1>
          <p className="text-indigo-200 text-sm">{profile?.name || user.email}{profile?.role ? ` • ${profile.role}` : ""}</p>
          </div>
        </div>
        <button onClick={handleLogout} className="bg-red-600 px-3 py-1 rounded text-sm">
          Logout
        </button>
      </div>

      {(canUseAcademics(profile) || canManageFees(profile)) && (
        <div className="mx-auto grid max-w-2xl grid-cols-1 gap-3 px-4 pt-4 sm:grid-cols-3">
          {canUseAcademics(profile) && (
            <>
              <div className="rounded-xl bg-white p-3 text-center shadow">
                <p className="text-xs text-gray-500">Enrolment</p>
                <p className="mt-1 text-lg font-bold text-indigo-900">
                  {metricsLoading ? "—" : metrics.enrolment ?? "—"}
                </p>
              </div>
              <div className="rounded-xl bg-white p-3 text-center shadow">
                <p className="text-xs text-gray-500">Attendance</p>
                <p className="mt-1 text-lg font-bold text-green-700">
                  {metricsLoading || metrics.attendanceRate === null ? "—" : `${metrics.attendanceRate}%`}
                </p>
              </div>
            </>
          )}
          {canManageFees(profile) && (
            <div className="rounded-xl bg-white p-3 text-center shadow">
              <p className="text-xs text-gray-500">Fees collected</p>
              <p className="mt-1 text-sm font-bold text-indigo-900">
                {metricsLoading || metrics.feesCollected === null
                  ? "—"
                  : `GH₵ ${metrics.feesCollected.toLocaleString("en-GH", { maximumFractionDigits: 2 })}`}
              </p>
            </div>
          )}
        </div>
      )}
      {metricsError && (
        <p className="mx-auto mt-3 max-w-2xl px-4 text-sm text-red-700" role="alert">
          {metricsError}
        </p>
      )}

      <div className="p-4 grid grid-cols-2 gap-4 max-w-2xl mx-auto">
        <Link href="/students" className="bg-white p-6 rounded-xl shadow text-center">
          <div className="text-3xl mb-2">👨‍🎓</div>
          <p className="font-semibold">Students</p>
        </Link>
        <Link href="/scores" className="bg-white p-6 rounded-xl shadow text-center">
          <div className="text-3xl mb-2">📝</div>
          <p className="font-semibold">Scores</p>
        </Link>
        <Link href="/attendance" className="bg-white p-6 rounded-xl shadow text-center">
          <div className="text-3xl mb-2">📅</div>
          <p className="font-semibold">Attendance</p>
        </Link>
        <Link href="/reports" className="bg-white p-6 rounded-xl shadow text-center">
          <div className="text-3xl mb-2">📄</div>
          <p className="font-semibold">Reports</p>
        </Link>
        {canManageFees(profile) && (
        <Link href="/fees" className="bg-white p-6 rounded-xl shadow text-center col-span-2">
          <div className="text-3xl mb-2">💰</div>
          <p className="font-semibold text-gray-900">School Fees Management</p>
        </Link>
        )}
        {isAdmin(profile) && (
        <>
          <Link href="/communications" className="bg-white p-6 rounded-xl shadow text-center">
            <div className="text-3xl mb-2">📨</div>
            <p className="font-semibold">SMS Communications</p>
          </Link>
          <Link href="/admin" className="bg-white p-6 rounded-xl shadow text-center">
            <div className="text-3xl mb-2">⚙️</div>
            <p className="font-semibold">Admin Panel</p>
          </Link>
        </>
        )}
      </div>
    </div>
  );
}
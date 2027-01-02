"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { api } from "@/lib/api";
import { useAuthGuard, isAdmin, canManageFees } from "@/lib/useAuthGuard";
import Link from "next/link";
import { SCHOOL } from "@/lib/school";
import { db } from "@/lib/firebase";
import { collection, getDocs, query, where } from "firebase/firestore";

export default function DashboardPage() {
  const { user, profile, ready } = useAuthGuard();
  const router = useRouter();
  const [metrics, setMetrics] = useState({
    enrolment: 0,
    attendanceRate: 0,
    feesCollected: 0,
  });
  const [metricsLoading, setMetricsLoading] = useState(true);

  useEffect(() => {
    if (!ready) return;
    void (async () => {
      try {
        const [studentSnapshot, attendanceSnapshot, paymentSnapshot] = await Promise.all([
          getDocs(query(collection(db, "students"), where("schoolId", "==", SCHOOL.id))),
          getDocs(query(
            collection(db, "attendance"),
            where("schoolId", "==", SCHOOL.id),
            where("academicYear", "==", SCHOOL.academicYear),
          )),
          getDocs(query(
            collection(db, "payments"),
            where("schoolId", "==", SCHOOL.id),
            where("year", "==", SCHOOL.academicYear),
            where("voided", "==", false),
          )),
        ]);
        const activeStudents = studentSnapshot.docs.filter((studentDoc) => studentDoc.data().status !== "former");
        const attendanceRecords = attendanceSnapshot.docs.map((attendanceDoc) => attendanceDoc.data());
        const present = attendanceRecords.filter((record) => record.status === "Present" || record.status === "Late").length;
        const feesCollected = paymentSnapshot.docs.reduce((sum, paymentDoc) => sum + Number(paymentDoc.data().amount || 0), 0);
        setMetrics({
          enrolment: activeStudents.length,
          attendanceRate: attendanceRecords.length ? Math.round((present / attendanceRecords.length) * 100) : 0,
          feesCollected,
        });
      } finally {
        setMetricsLoading(false);
      }
    })();
  }, [ready]);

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

      <div className="mx-auto grid max-w-2xl grid-cols-3 gap-3 px-4 pt-4">
        <div className="rounded-xl bg-white p-3 text-center shadow">
          <p className="text-xs text-gray-500">Enrolment</p>
          <p className="mt-1 text-lg font-bold text-indigo-900">{metricsLoading ? "—" : metrics.enrolment}</p>
        </div>
        <div className="rounded-xl bg-white p-3 text-center shadow">
          <p className="text-xs text-gray-500">Attendance</p>
          <p className="mt-1 text-lg font-bold text-green-700">{metricsLoading ? "—" : `${metrics.attendanceRate}%`}</p>
        </div>
        <div className="rounded-xl bg-white p-3 text-center shadow">
          <p className="text-xs text-gray-500">Fees collected</p>
          <p className="mt-1 text-sm font-bold text-indigo-900">{metricsLoading ? "—" : `GH₵ ${metrics.feesCollected.toLocaleString("en-GH", { maximumFractionDigits: 2 })}`}</p>
        </div>
      </div>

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
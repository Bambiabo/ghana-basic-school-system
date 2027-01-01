"use client";

import { useRouter } from "next/navigation";
import { signOut } from "firebase/auth";
import { auth } from "@/lib/firebase";
import { useAuthGuard, isAdmin, canManageFees } from "@/lib/useAuthGuard";
import Link from "next/link";
import { SCHOOL } from "@/lib/school";

export default function DashboardPage() {
  const { user, profile, ready } = useAuthGuard();
  const router = useRouter();

  const handleLogout = async () => {
    await signOut(auth);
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
          <p className="text-indigo-200 text-sm">{profile?.name || user.email}{profile?.role ? ` • ${profile.role}` : ""} [DEBUG doc={profile?.id} uid={user.uid} status={profile?.status}]</p>
          </div>
        </div>
        <button onClick={handleLogout} className="bg-red-600 px-3 py-1 rounded text-sm">
          Logout
        </button>
      </div>

      <div className="p-4 grid grid-cols-2 gap-4 max-w-2xl mx-auto">
        {profile?.role !== "bursar" && (
        <>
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
        </>
        )}
        {canManageFees(profile) && (
        <Link href="/fees" className="bg-white p-6 rounded-xl shadow text-center col-span-2">
          <div className="text-3xl mb-2">💰</div>
          <p className="font-semibold text-gray-900">School Fees Management</p>
        </Link>
        )}
        {isAdmin(profile) && (
        <Link href="/sms" className="bg-white p-6 rounded-xl shadow text-center col-span-2">
          <div className="text-3xl mb-2">💬</div>
          <p className="font-semibold">Bulk SMS</p>
        </Link>
        )}
        {isAdmin(profile) && (
        <Link href="/admin" className="bg-white p-6 rounded-xl shadow text-center col-span-2">
          <div className="text-3xl mb-2">⚙️</div>
          <p className="font-semibold">Admin Panel</p>
        </Link>
        )}
      </div>
    </div>
  );
}
"use client";

import { useEffect, useState } from "react";
import { useAuthGuard } from "@/lib/useAuthGuard";
import { db } from "@/lib/firebase";
import { collection, getDocs, updateDoc, setDoc, doc, deleteDoc } from "firebase/firestore";
import Link from "next/link";
import { SCHOOL, ADMIN_EMAILS } from "@/lib/school";
import { downloadExcelBackup, downloadJsonBackup } from "@/lib/backup";

export default function AdminPage() {
  const [users, setUsers] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [backingUp, setBackingUp] = useState(false);

  const { ready, profile } = useAuthGuard({ requireAdmin: true });

  useEffect(() => {
    if (!ready) return;
    (async () => {
      await loadUsers();
      setLoading(false);
    })();
  }, [ready]);

  const loadUsers = async () => {
    const snapshot = await getDocs(collection(db, "users"));
    const data = snapshot.docs.map(d => ({ id: d.id, ...d.data() }));
    setUsers(data);
  };

  // Profiles live at users/{uid}. Older accounts used a random document ID;
  // move them to users/{uid} whenever the admin changes them.
  const updateUser = async (id: string, changes: Record<string, string>) => {
    const u = users.find(x => x.id === id);
    if (!u) return;
    const email = u.email?.trim().toLowerCase();
    const copies = users.filter(x =>
      x.id !== id &&
      ((u.uid && (x.uid === u.uid || x.id === u.uid)) || (email && x.email?.trim().toLowerCase() === email))
    );
    if (u.uid && u.id !== u.uid) {
      const { id: _old, ...data } = u;
      await setDoc(doc(db, "users", u.uid), { ...data, ...changes });
      await deleteDoc(doc(db, "users", u.id));
    } else {
      await updateDoc(doc(db, "users", id), changes);
    }
    for (const copy of copies) {
      if (copy.id === u.uid) continue;
      await updateDoc(doc(db, "users", copy.id), changes);
    }
    await loadUsers();
  };

  const guarded = async (action: () => Promise<void>, label: string) => {
    try {
      await action();
    } catch (error) {
      const detail = error as { code?: string; message?: string };
      alert("Could not " + label + ": " + (detail.code || detail.message || "unknown error"));
    }
  };
  const setStatus = (id: string, status: "approved" | "revoked") => guarded(() => updateUser(id, { status }), "change status");
  const setRole = (id: string, role: string) => guarded(() => updateUser(id, { role }), "change role");

  const approveUser = (id: string) => setStatus(id, "approved");
  const revokeUser = (id: string) => setStatus(id, "revoked");

  const deleteUser = async (id: string) => {
    const target = users.find(x => x.id === id);
    const who = target?.name || target?.email || "this user";
    if (!confirm("Permanently remove " + who + "? They will lose access to the system.")) return;
    try {
      await deleteDoc(doc(db, "users", id));
      await loadUsers();
    } catch (error) {
      const detail = error as { code?: string; message?: string };
      alert("Could not delete this user: " + (detail.code || detail.message || "unknown error"));
    }
  };

  const runBackup = async (kind: "excel" | "json") => {
    setBackingUp(true);
    try {
      if (kind === "excel") await downloadExcelBackup(profile?.name || profile?.email || "");
      else await downloadJsonBackup();
    } catch (error) {
      console.error(error);
      alert("Backup failed. Please try again.");
    }
    setBackingUp(false);
  };
  const downloadBackup = () => runBackup("excel");
  const downloadJson = () => runBackup("json");

  if (loading) return <div className="p-8 text-center">Loading...</div>;

  const pending = users.filter(u => u.status !== "approved");
  const approved = users.filter(u => u.status === "approved");

  return (
    <div className="min-h-screen bg-gray-50">
      <div className="bg-indigo-900 text-white p-4 flex justify-between items-center">
        <h1 className="text-xl font-bold">Admin Panel</h1>
        <Link href="/dashboard" className="text-sm">← Back to Dashboard</Link>
      </div>

      <div className="p-4 max-w-2xl mx-auto">
        {/* School Administration Info */}
        <div className="bg-white rounded-xl shadow p-4 mb-6">
          <div className="flex justify-between items-center mb-2">
            <h2 className="font-semibold text-lg">School Administration</h2>
            <span className="text-xs bg-indigo-100 text-indigo-800 px-2.5 py-1 rounded-full font-medium">Headmaster: {SCHOOL.headmaster}</span>
          </div>
          <p className="text-sm text-gray-500 mb-3">Accounts with these emails have full administrative permissions:</p>
          <div className="space-y-2">
            {ADMIN_EMAILS.map(email => (
              <div key={email} className="flex items-center justify-between bg-gray-50 px-3 py-2 rounded-lg border text-sm">
                <span className="font-medium text-gray-700">{email}</span>
                <span className="text-xs bg-green-100 text-green-800 px-2 py-0.5 rounded font-medium">Admin</span>
              </div>
            ))}
          </div>
        </div>
        {/* Backup Button */}
        <div className="bg-white rounded-xl shadow p-4 mb-6">
          <h2 className="font-semibold text-lg mb-2">Data Backup</h2>
          <p className="text-sm text-gray-500 mb-3">Download an Excel workbook with students (including former students), attendance, scores, comments, fees, payments and staff. Open it in Excel or Google Sheets.</p>
          <button
            onClick={downloadBackup}
            disabled={backingUp}
            className="bg-blue-600 text-white px-4 py-2 rounded-lg disabled:opacity-50"
          >
            {backingUp ? "Preparing Backup..." : "Download Backup (Excel)"}
          </button>
          <button onClick={downloadJson} disabled={backingUp} className="ml-3 text-xs text-gray-500 underline disabled:opacity-50">
            Technical copy (JSON, for developers)
          </button>
        </div>

        {/* Pending Approvals */}
        <div className="bg-white rounded-xl shadow p-4 mb-6">
          <h2 className="font-semibold text-lg mb-3">Pending Approvals</h2>
          {pending.length === 0 ? (
            <p className="text-gray-500 text-sm">No pending users</p>
          ) : (
            pending.map(u => (
              <div key={u.id} className="flex justify-between items-center border-b py-3">
                <div>
                  <p className="font-medium">{u.name || "No Name"}</p>
                  <p className="text-sm text-gray-500">{u.email} • {u.status || "pending"}</p>
                </div>
                <div className="space-x-2">
                  <button onClick={() => approveUser(u.id)} className="bg-green-600 text-white px-3 py-1 rounded text-sm">
                    Approve
                  </button>
                  <button onClick={() => deleteUser(u.id)} className="bg-red-600 text-white px-3 py-1 rounded text-sm">
                    Delete
                  </button>
                </div>
              </div>
            ))
          )}
        </div>

        {/* Approved Users */}
        <div className="bg-white rounded-xl shadow p-4">
          <h2 className="font-semibold text-lg mb-3">Approved Users</h2>
          {approved.length === 0 ? (
            <p className="text-gray-500 text-sm">No approved users</p>
          ) : (
            approved.map(u => (
              <div key={u.id} className="flex justify-between items-center border-b py-3">
                <div>
                  <p className="font-medium">{u.name || "No Name"}</p>
                  <p className="text-sm text-gray-500">{u.email} • approved</p>
                  {u.uid === profile?.uid ? (
                    <p className="text-xs text-gray-500 mt-1">Role: {u.role}</p>
                  ) : ADMIN_EMAILS.some(a => a.toLowerCase() === u.email?.toLowerCase()) ? (
                    <p className="text-xs text-green-700 font-semibold mt-1">Role: Admin (Designated)</p>
                  ) : (
                    <select
                      value={(u.role || "teacher").trim().toLowerCase()}
                      onChange={e => setRole(u.id, e.target.value)}
                      className="mt-1 border rounded px-2 py-1 text-xs"
                    >
                      <option value="teacher">Teacher</option>
                      <option value="bursar">Bursar (fees)</option>
                      <option value="admin">Admin</option>
                    </select>
                  )}
                </div>
                {u.uid === profile?.uid ? (
                  <span className="text-xs text-gray-500">You</span>
                ) : ADMIN_EMAILS.some(a => a.toLowerCase() === u.email?.toLowerCase()) ? (
                  <span className="text-xs bg-green-100 text-green-800 px-2.5 py-1 rounded-full font-medium">Primary Admin</span>
                ) : (
                <div className="space-x-2">
                  <button onClick={() => revokeUser(u.id)} className="bg-yellow-600 text-white px-3 py-1 rounded text-sm">
                    Revoke
                  </button>
                  <button onClick={() => deleteUser(u.id)} className="bg-red-600 text-white px-3 py-1 rounded text-sm">
                    Delete
                  </button>
                </div>
                )}
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
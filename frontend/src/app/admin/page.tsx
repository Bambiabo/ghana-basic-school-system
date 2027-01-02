"use client";

import { useCallback, useEffect, useState } from "react";
import { useAuthGuard } from "@/lib/useAuthGuard";
import { db } from "@/lib/firebase";
import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  limit,
  query,
  setDoc,
  startAfter,
  updateDoc,
  where,
  type QueryConstraint,
  type QueryDocumentSnapshot,
} from "firebase/firestore";
import Link from "next/link";
import { SCHOOL, ADMIN_EMAILS, CLASSES } from "@/lib/school";

type AdminUser = {
  id: string;
  uid?: string;
  status?: string;
  role?: string;
  assignedClass?: string;
  name?: string;
  email?: string;
};

export default function AdminPage() {
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [backingUp, setBackingUp] = useState(false);
  const [backupProgress, setBackupProgress] = useState("");
  const [backupError, setBackupError] = useState("");
  const [backupSuccess, setBackupSuccess] = useState("");

  const { ready, profile } = useAuthGuard({ requireAdmin: true });

  const loadUsers = useCallback(async () => {
    const snapshot = await getDocs(query(collection(db, "users"), where("schoolId", "==", SCHOOL.id)));
    const data = snapshot.docs.map(d => ({ id: d.id, ...d.data() } as AdminUser));
    setUsers(data);
  }, []);

  useEffect(() => {
    if (!ready) return;
    (async () => {
      await loadUsers();
      setLoading(false);
    })();
  }, [ready, loadUsers]);

  // Profiles live at users/{uid}. Older accounts used a random document ID;
  // move them to users/{uid} whenever the admin changes them.
  const updateUser = async (id: string, changes: Record<string, string>) => {
    const u = users.find(x => x.id === id);
    if (!u) return;
    if (u.uid && u.id !== u.uid) {
      const data = Object.fromEntries(Object.entries(u).filter(([key]) => key !== "id"));
      await setDoc(doc(db, "users", u.uid), { ...data, ...changes });
      await deleteDoc(doc(db, "users", u.id));
    } else {
      await updateDoc(doc(db, "users", id), changes);
    }
    await loadUsers();
  };

  const setStatus = (id: string, status: "approved" | "revoked") => updateUser(id, { status });
  const setRole = (id: string, role: string, assignedClass?: string) => {
    const changes: Record<string, string> = { role };
    if (role === "teacher") changes.assignedClass = assignedClass || "";
    if (role !== "teacher") changes.assignedClass = "";
    return updateUser(id, changes);
  };

  const approveUser = (id: string) => setStatus(id, "approved");
  const revokeUser = (id: string) => setStatus(id, "revoked");

  const deleteUser = async (id: string) => {
    if (!confirm("Are you sure you want to delete this user?")) return;
    await deleteDoc(doc(db, "users", id));
    await loadUsers();
  };

  const downloadBackup = async () => {
    setBackingUp(true);
    setBackupError("");
    setBackupSuccess("");
    try {
      const collectionNames = [
        "users",
        "students",
        "scores",
        "attendance",
        "comments",
        "feeStructures",
        "studentFees",
        "payments",
        "classHistory",
        "smsLogs",
        "auditLogs",
        "admissionCounters",
        "admissionNumbers",
      ];
      const backup: Record<string, Array<{ id: string } & Record<string, unknown>>> = {};
      const recordCounts: Record<string, number> = {};
      const pageSize = 500;

      for (const [index, col] of collectionNames.entries()) {
        setBackupProgress(`Backing up ${col} (${index + 1} of ${collectionNames.length})`);
        const records: Array<{ id: string } & Record<string, unknown>> = [];
        let cursor: QueryDocumentSnapshot | undefined;
        while (true) {
          const constraints: QueryConstraint[] = [where("schoolId", "==", SCHOOL.id)];
          if (cursor) constraints.push(startAfter(cursor));
          constraints.push(limit(pageSize));
          const snapshot = await getDocs(query(collection(db, col), ...constraints));
          records.push(...snapshot.docs.map((document) => ({ id: document.id, ...document.data() })));
          if (snapshot.size < pageSize) break;
          cursor = snapshot.docs[snapshot.docs.length - 1];
        }
        backup[col] = records;
        recordCounts[col] = records.length;
      }

      const exportedAt = new Date().toISOString();
      const dataStr = JSON.stringify({
        format: "ghana-basic-school-backup",
        version: 1,
        schoolId: SCHOOL.id,
        exportedAt,
        recordCounts,
        collections: backup,
      }, null, 2);
      const blob = new Blob([dataStr], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `ghana-school-backup-${exportedAt.replace(/[:.]/g, "-")}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      setBackupSuccess(`Backup downloaded with ${Object.values(recordCounts).reduce((total, count) => total + count, 0)} records.`);
    } catch (error) {
      console.error("School backup failed", error);
      setBackupError(error instanceof Error ? `Backup failed: ${error.message}` : "Backup failed. Please try again.");
    } finally {
      setBackingUp(false);
      setBackupProgress("");
    }
  };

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
          <p className="text-sm text-gray-500 mb-3">Download a timestamped JSON export of school users and academic, fee, history, communication and audit records. It contains sensitive personal and financial data; store it securely.</p>
          <button
            onClick={downloadBackup}
            disabled={backingUp}
            className="bg-blue-600 text-white px-4 py-2 rounded-lg disabled:opacity-50"
          >
            {backingUp ? "Preparing Backup..." : "Download Backup"}
          </button>
          {backupProgress && <p className="mt-2 text-sm text-gray-600" role="status">{backupProgress}</p>}
          {backupError && <p className="mt-2 text-sm text-red-700" role="alert">{backupError}</p>}
          {backupSuccess && <p className="mt-2 text-sm text-green-700" role="status">{backupSuccess}</p>}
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
                  ) : (
                    <div className="mt-2 flex flex-wrap gap-2">
                      <select
                        value={u.role || "teacher"}
                        onChange={e => setRole(u.id, e.target.value, u.assignedClass)}
                        className="border rounded px-2 py-1 text-xs"
                        aria-label={`Role for ${u.name || u.email || "staff member"}`}
                      >
                        <option value="teacher">Teacher</option>
                        <option value="head_teacher">Head teacher</option>
                        <option value="admin">Admin</option>
                      </select>
                      {(u.role || "teacher") === "teacher" && (
                        <select
                          value={u.assignedClass || ""}
                          onChange={e => setRole(u.id, "teacher", e.target.value)}
                          className="border rounded px-2 py-1 text-xs"
                          aria-label={`Assigned class for ${u.name || u.email || "teacher"}`}
                        >
                          <option value="">Select class</option>
                          {CLASSES.map(className => <option key={className}>{className}</option>)}
                        </select>
                      )}
                    </div>
                  )}
                </div>
                {u.uid === profile?.uid ? (
                  <span className="text-xs text-gray-500">You</span>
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
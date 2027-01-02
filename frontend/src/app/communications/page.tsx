"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { collection, getDocs, query, where } from "firebase/firestore";
import { auth, db } from "@/lib/firebase";
import { useAuthGuard, isAdmin } from "@/lib/useAuthGuard";
import { CLASSES, SCHOOL } from "@/lib/school";
import { getValidGhanaPhones } from "@/lib/phone";

type Student = {
  id: string;
  name: string;
  class: string;
  guardianPhone?: string;
  status?: "active" | "former";
};

type SmsLog = {
  id: string;
  mode?: string;
  status?: string;
  recipientCount?: number;
  message?: string;
  createdAt?: { seconds?: number } | string;
  senderName?: string;
};

export default function CommunicationsPage() {
  const { ready, profile, user } = useAuthGuard({ requireAdmin: true });
  const [students, setStudents] = useState<Student[]>([]);
  const [logs, setLogs] = useState<SmsLog[]>([]);
  const [mode, setMode] = useState<"announcement" | "absence" | "fee_reminder">("announcement");
  const [selectedClass, setSelectedClass] = useState("All");
  const [message, setMessage] = useState("");
  const [confirmed, setConfirmed] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  const load = useCallback(async () => {
    const [studentSnapshot, logSnapshot] = await Promise.all([
      getDocs(query(collection(db, "students"), where("schoolId", "==", SCHOOL.id))),
      getDocs(query(collection(db, "smsLogs"), where("schoolId", "==", SCHOOL.id))),
    ]);
    setStudents(studentSnapshot.docs
      .filter((studentDoc) => studentDoc.data().status !== "former")
      .map((studentDoc) => ({ id: studentDoc.id, ...studentDoc.data() } as Student)));
    setLogs(logSnapshot.docs
      .map((logDoc) => ({ id: logDoc.id, ...logDoc.data() } as SmsLog))
      .sort((a, b) => {
        const aTime = typeof a.createdAt === "object" ? a.createdAt?.seconds || 0 : 0;
        const bTime = typeof b.createdAt === "object" ? b.createdAt?.seconds || 0 : 0;
        return bTime - aTime;
      }));
  }, []);

  useEffect(() => {
    if (!ready) return;
    void load().catch(() => setError("Could not load communication data."));
  }, [ready, load]);

  const recipients = getValidGhanaPhones(students
    .filter((student) => selectedClass === "All" || student.class === selectedClass)
    .map((student) => student.guardianPhone));
  const invalidCount = students
    .filter((student) => selectedClass === "All" || student.class === selectedClass)
    .filter((student) => {
      if (!student.guardianPhone) return true;
      return getValidGhanaPhones([student.guardianPhone]).length === 0;
    }).length;

  const sendMessage = async () => {
    setError("");
    setSuccess("");
    if (!isAdmin(profile) || !user) {
      setError("Administrator access is required.");
      return;
    }
    if (!confirmed) {
      setError("Confirm the send preview before sending.");
      return;
    }
    if (recipients.length === 0) {
      setError("There are no valid Ghana phone numbers in this audience.");
      return;
    }
    if (!message.trim()) {
      setError("Enter a message.");
      return;
    }
    setSending(true);
    try {
      const idToken = await auth.currentUser?.getIdToken();
      if (!idToken) throw new Error("Your sign-in session has expired.");
      const response = await fetch("/api/sms/send", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({ recipients, message: message.trim(), mode }),
      });
      const payload = await response.json().catch(() => null) as {
        error?: string;
        recipientCount?: number;
        logRecorded?: boolean;
      } | null;
      if (!response.ok) throw new Error(payload?.error || "SMS could not be sent.");
      setSuccess(payload?.logRecorded === false
        ? `Message sent to ${payload.recipientCount ?? recipients.length} recipient(s), but the delivery log could not be updated. Do not resend.`
        : `Message sent to ${payload?.recipientCount ?? recipients.length} recipient(s).`);
      setConfirmed(false);
      await load();
    } catch (sendError) {
      setError(sendError instanceof Error ? sendError.message : "SMS could not be sent.");
    } finally {
      setSending(false);
    }
  };

  if (!ready) return <div className="p-8 text-center">Loading communications...</div>;

  return (
    <main className="min-h-screen bg-gray-50 text-gray-900">
      <header className="bg-indigo-900 p-4 text-white">
        <div className="mx-auto flex max-w-5xl items-center justify-between">
          <h1 className="text-xl font-bold">SMS Communications</h1>
          <Link href="/dashboard" className="text-sm">← Back to dashboard</Link>
        </div>
      </header>
      <section className="mx-auto max-w-5xl p-4">
        {error && <div role="alert" className="mb-4 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800">{error}</div>}
        {success && <div role="status" className="mb-4 rounded-lg border border-green-200 bg-green-50 p-3 text-sm text-green-800">{success}</div>}
        <div className="grid gap-4 lg:grid-cols-[1fr_320px]">
          <div className="rounded-xl bg-white p-4 shadow">
            <h2 className="mb-4 font-semibold">Compose message</h2>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="text-sm font-medium">
                Message type
                <select
                  value={mode}
                  onChange={(event) => {
                    const next = event.target.value as "announcement" | "absence" | "fee_reminder";
                    setMode(next);
                    setConfirmed(false);
                    setMessage(next === "fee_reminder"
                      ? `Dear Parent/Guardian, this is a fee reminder from ${SCHOOL.name}.`
                      : next === "absence"
                        ? `Dear Parent/Guardian, this is an absence notice from ${SCHOOL.name}.`
                        : `Announcement from ${SCHOOL.name}:`);
                  }}
                  className="mt-1 w-full rounded-lg border px-3 py-2"
                >
                  <option value="announcement">Announcement</option>
                  <option value="fee_reminder">Fee reminder</option>
                  <option value="absence">Absence alert</option>
                </select>
              </label>
              <label className="text-sm font-medium">
                Recipient class
                <select value={selectedClass} onChange={(event) => { setSelectedClass(event.target.value); setConfirmed(false); }} className="mt-1 w-full rounded-lg border px-3 py-2">
                  <option>All</option>
                  {CLASSES.map((className) => <option key={className}>{className}</option>)}
                </select>
              </label>
            </div>
            <label className="mt-3 block text-sm font-medium">
              Message
              <textarea
                value={message}
                onChange={(event) => { setMessage(event.target.value); setConfirmed(false); }}
                rows={7}
                maxLength={1600}
                className="mt-1 w-full rounded-lg border px-3 py-2"
                placeholder="Write the message to send..."
              />
            </label>
            <p className="mt-1 text-right text-xs text-gray-500">{message.length}/1600 characters</p>
          </div>

          <aside className="rounded-xl border border-indigo-100 bg-indigo-50 p-4">
            <h2 className="font-semibold">Send preview</h2>
            <dl className="mt-3 space-y-2 text-sm">
              <div className="flex justify-between"><dt>Recipients</dt><dd className="font-bold">{recipients.length}</dd></div>
              <div className="flex justify-between"><dt>Missing/invalid phones</dt><dd className="font-bold text-amber-700">{invalidCount}</dd></div>
              <div className="flex justify-between"><dt>Audience</dt><dd>{selectedClass === "All" ? "Whole school" : selectedClass}</dd></div>
            </dl>
            <div className="mt-3 max-h-28 overflow-y-auto rounded-lg bg-white p-3 text-xs text-gray-700">
              {message || "No message entered."}
            </div>
            <label className="mt-4 flex items-start gap-2 text-sm">
              <input type="checkbox" checked={confirmed} onChange={(event) => setConfirmed(event.target.checked)} className="mt-1" />
              I confirm this audience and message.
            </label>
            <button
              onClick={() => void sendMessage()}
              disabled={sending || !confirmed || recipients.length === 0}
              className="mt-4 w-full rounded-lg bg-indigo-900 py-3 font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50"
            >
              {sending ? "Sending..." : `Send to ${recipients.length} recipient(s)`}
            </button>
          </aside>
        </div>

        <div className="mt-4 rounded-xl bg-white p-4 shadow">
          <h2 className="mb-3 font-semibold">Recent SMS</h2>
          {logs.length === 0 ? (
            <p className="text-sm text-gray-500">No SMS messages have been logged.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead><tr className="border-b text-left text-gray-600"><th className="py-2">Type</th><th>Status</th><th>Recipients</th><th>Sent by</th></tr></thead>
                <tbody>
                  {logs.map((log) => (
                    <tr key={log.id} className="border-b">
                      <td className="py-2">{log.mode || "announcement"}</td>
                      <td><span className={log.status === "sent" ? "text-green-700" : "text-red-700"}>{log.status}</span></td>
                      <td>{log.recipientCount || 0}</td>
                      <td>{log.senderName || "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </section>
    </main>
  );
}

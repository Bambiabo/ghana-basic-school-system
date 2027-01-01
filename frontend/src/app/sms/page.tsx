"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { addDoc, collection, getDocs, limit, orderBy, query, serverTimestamp } from "firebase/firestore";
import { auth, db } from "@/lib/firebase";
import { useAuthGuard, isAdmin } from "@/lib/useAuthGuard";
import { SCHOOL } from "@/lib/school";

type StudentRow = {
  id: string;
  name: string;
  className: string;
  active: boolean;
  phone: string | null;
};
type LogRow = {
  id: string;
  message: string;
  audience: string;
  recipientCount: number;
  accepted: number;
  sandbox: boolean;
  sentByName: string;
  when: string;
};

function toGhanaNumber(value: string): string | null {
  const digits = value.replace(/\D/g, "");
  if (digits.length === 12 && digits.startsWith("233")) return "+" + digits;
  if (digits.length === 10 && digits.startsWith("0")) return "+233" + digits.slice(1);
  if (digits.length === 9) return "+233" + digits;
  return null;
}

function firstValidNumber(raw: string): string | null {
  for (const part of raw.split(/[\/,;&]|\s{2,}|\sand\s/i)) {
    const number = toGhanaNumber(part);
    if (number) return number;
  }
  return toGhanaNumber(raw);
}

function findPhoneValue(data: Record<string, unknown>): string {
  for (const key of ["guardianPhone", "parentPhone", "guardianContact", "phone"]) {
    const value = data[key];
    if (typeof value === "string" && value.trim()) return value;
  }
  for (const [key, value] of Object.entries(data)) {
    if (/phone|contact|mobile|tel/i.test(key) && typeof value === "string" && value.trim()) return value;
  }
  return "";
}

function smsParts(text: string) {
  const unicode = /[^\x00-\x7F]/.test(text);
  const single = unicode ? 70 : 160;
  const multi = unicode ? 67 : 153;
  if (text.length === 0) return 0;
  return text.length <= single ? 1 : Math.ceil(text.length / multi);
}

const TEMPLATES = [
  { label: "PTA meeting", text: `Dear Parent/Guardian, there will be a PTA meeting on [DATE] at [TIME] at the school. Your attendance is important. - ${SCHOOL.name}` },
  { label: "School reopens", text: `Dear Parent/Guardian, school reopens on [DATE]. Please ensure your ward reports on time. - ${SCHOOL.name}` },
  { label: "Vacation", text: `Dear Parent/Guardian, school vacates on [DATE]. Thank you for your support this term. - ${SCHOOL.name}` },
  { label: "Fees reminder", text: `Dear Parent/Guardian, kindly settle any outstanding school fees by [DATE]. Thank you. - ${SCHOOL.name}` },
];

export default function SmsPage() {
  const { user, profile, ready } = useAuthGuard({ requireAdmin: true });
  const admin = isAdmin(profile);
  const [students, setStudents] = useState<StudentRow[]>([]);
  const [logs, setLogs] = useState<LogRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [allClasses, setAllClasses] = useState(true);
  const [selectedClasses, setSelectedClasses] = useState<Set<string>>(new Set());
  const [message, setMessage] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState("");

  const loadAll = useCallback(async () => {
    const [studentSnap, logSnap] = await Promise.all([
      getDocs(collection(db, "students")),
      getDocs(query(collection(db, "smsLogs"), orderBy("createdAt", "desc"), limit(10))).catch(() => null),
    ]);
    setStudents(
      studentSnap.docs.map((d) => {
        const data = d.data() as Record<string, unknown>;
        const name = String(
          data.name || data.fullName ||
          [data.firstName, data.middleName, data.lastName].filter(Boolean).join(" ") || "Unnamed"
        );
        return {
          id: d.id,
          name,
          className: String(data.class || "No class"),
          active: (data.status || "Active") === "Active",
          phone: firstValidNumber(findPhoneValue(data)),
        };
      })
    );
    if (logSnap) {
      setLogs(
        logSnap.docs.map((d) => {
          const data = d.data();
          const ts = data.createdAt as { toDate?: () => Date } | undefined;
          return {
            id: d.id,
            message: String(data.message || ""),
            audience: String(data.audience || ""),
            recipientCount: Number(data.recipientCount || 0),
            accepted: Number(data.accepted || 0),
            sandbox: Boolean(data.sandbox),
            sentByName: String(data.sentByName || ""),
            when: ts?.toDate ? ts.toDate().toLocaleString("en-GB") : "",
          };
        })
      );
    }
  }, []);

  useEffect(() => {
    if (!ready || !admin) return;
    void loadAll()
      .catch((e: unknown) => setError(e instanceof Error ? e.message : "Could not load students."))
      .finally(() => setLoading(false));
  }, [ready, admin, loadAll]);

  const classes = useMemo(
    () => [...new Set(students.filter((s) => s.active).map((s) => s.className))].sort(),
    [students]
  );
  const audience = useMemo(
    () => students.filter((s) => s.active && (allClasses || selectedClasses.has(s.className))),
    [students, allClasses, selectedClasses]
  );
  const numbers = useMemo(
    () => [...new Set(audience.map((s) => s.phone).filter((p): p is string => Boolean(p)))],
    [audience]
  );
  const missing = audience.filter((s) => !s.phone);
  const parts = smsParts(message);
  const hasPlaceholder = /\[[^\]]+\]/.test(message);
  const audienceLabel = allClasses ? "All active students" : [...selectedClasses].sort().join(", ");

  function toggleClass(name: string) {
    setSelectedClasses((prev) => {
      const next = new Set(prev);
      if (next.has(name)) next.delete(name);
      else next.add(name);
      return next;
    });
  }

  async function handleSend() {
    setError("");
    setResult("");
    if (numbers.length === 0) return setError("There are no valid phone numbers for this audience.");
    if (numbers.length > 1000) return setError("Please send to fewer than 1000 numbers at a time (choose some classes).");
    if (!message.trim()) return setError("Type a message first.");
    if (hasPlaceholder) return setError("Replace the [BRACKETED] parts of the message before sending.");
    if (!window.confirm(`Send this SMS to ${numbers.length} phone number(s)?`)) return;
    setSending(true);
    try {
      const token = await auth.currentUser?.getIdToken();
      if (!token) throw new Error("Please sign in again.");
      const res = await fetch("/api/sms/send", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ message: message.trim(), recipients: numbers }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Sending failed.");
      let text = data.sandbox
        ? `Test mode: ${data.requested} number(s) checked. No real SMS was sent.`
        : `Sent. ${data.accepted} of ${data.requested} numbers were accepted.`;
      try {
        await addDoc(collection(db, "smsLogs"), {
          sentBy: user?.uid,
          sentByName: profile?.name || user?.email || "",
          message: message.trim(),
          audience: audienceLabel,
          recipientCount: data.requested,
          accepted: data.accepted,
          sandbox: Boolean(data.sandbox),
          createdAt: serverTimestamp(),
        });
        await loadAll();
      } catch {
        text += " The send log could not be saved.";
      }
      setResult(text);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Sending failed.");
    } finally {
      setSending(false);
    }
  }

  if (!ready || !user) return <div className="p-8 text-center">Loading...</div>;
  if (!admin) return <div className="p-8 text-center">Only admins can send SMS. <Link href="/dashboard" className="text-indigo-700 underline">Back</Link></div>;

  return (
    <div className="min-h-screen bg-gray-50 p-4">
      <div className="mx-auto max-w-2xl space-y-4">
        <div className="flex items-center justify-between">
          <h1 className="text-xl font-bold text-gray-900">Bulk SMS</h1>
          <Link href="/dashboard" className="text-sm text-indigo-700 underline">Dashboard</Link>
        </div>

        <section className="rounded-xl bg-white p-4 shadow">
          <h2 className="mb-2 font-semibold text-gray-900">1. Who receives it</h2>
          <label className="mb-2 flex items-center gap-2 text-sm text-gray-900">
            <input type="checkbox" checked={allClasses} onChange={(e) => setAllClasses(e.target.checked)} />
            All classes (active students only)
          </label>
          {!allClasses && (
            <div className="grid grid-cols-2 gap-2">
              {classes.map((c) => (
                <label key={c} className="flex items-center gap-2 text-sm text-gray-900">
                  <input type="checkbox" checked={selectedClasses.has(c)} onChange={() => toggleClass(c)} />
                  {c}
                </label>
              ))}
            </div>
          )}
          <p className="mt-3 text-sm text-gray-800">
            {loading ? "Loading..." : `${audience.length} student(s), ${numbers.length} unique phone number(s).`}
          </p>
          {missing.length > 0 && (
            <details className="mt-2 text-sm text-amber-800">
              <summary>{missing.length} student(s) have no valid guardian number</summary>
              <ul className="mt-1 list-disc pl-5">
                {missing.map((s) => <li key={s.id}>{s.name} ({s.className})</li>)}
              </ul>
            </details>
          )}
        </section>

        <section className="rounded-xl bg-white p-4 shadow">
          <h2 className="mb-2 font-semibold text-gray-900">2. Message</h2>
          <div className="mb-2 flex flex-wrap gap-2">
            {TEMPLATES.map((t) => (
              <button key={t.label} type="button" onClick={() => setMessage(t.text)} className="rounded border border-indigo-200 px-2 py-1 text-xs text-indigo-800">
                {t.label}
              </button>
            ))}
          </div>
          <textarea
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            maxLength={640}
            rows={5}
            className="w-full rounded border border-gray-300 p-2 text-sm text-gray-900"
            placeholder="Type your message"
          />
          <p className="text-xs text-gray-700">{message.length}/640 characters, about {parts} SMS part(s) per person.</p>
          {error && <p className="mt-2 rounded bg-red-50 p-2 text-sm text-red-800" role="alert">{error}</p>}
          {result && <p className="mt-2 rounded bg-green-50 p-2 text-sm text-green-800" role="status">{result}</p>}
          <button
            type="button"
            onClick={handleSend}
            disabled={sending || loading || numbers.length === 0}
            className="mt-3 w-full rounded bg-indigo-700 py-2 text-white disabled:opacity-50"
          >
            {sending ? "Sending..." : `Send to ${numbers.length} number(s)`}
          </button>
        </section>

        <section className="rounded-xl bg-white p-4 shadow">
          <h2 className="mb-2 font-semibold text-gray-900">Recent sends</h2>
          {logs.length === 0 ? (
            <p className="text-sm text-gray-700">Nothing sent yet.</p>
          ) : (
            <ul className="space-y-2">
              {logs.map((l) => (
                <li key={l.id} className="border-b pb-2 text-sm text-gray-900">
                  <p className="text-xs text-gray-700">{l.when} - {l.sentByName} - {l.audience} - {l.accepted}/{l.recipientCount}{l.sandbox ? " (test)" : ""}</p>
                  <p>{l.message}</p>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}
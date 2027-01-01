"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { collection, doc, getDocs, query, where, writeBatch } from "firebase/firestore";
import { getAuth } from "firebase/auth";
import { db } from "@/lib/firebase";
import { useAuthGuard } from "@/lib/useAuthGuard";
import { CLASSES, SCHOOL } from "@/lib/school";

type Student = { id: string; name?: string; class?: string; status?: string };

const CLS: string[] = [...CLASSES];
const GRAD = "Graduated";
const todayStr = () => new Date().toISOString().slice(0, 10);
const histId = (year: string, id: string) => (year + "__" + id).replace(/[\/\s]+/g, "-");
const nextClass = (c?: string) => {
  const i = CLS.indexOf(c || "");
  if (i < 0) return c || "";
  return i + 1 < CLS.length ? CLS[i + 1] : GRAD;
};

export default function PromotionPage() {
  const { ready, profile } = useAuthGuard();
  const isAdminUser = (profile as unknown as { role?: string } | null)?.role === "admin";
  const sep = /^\d{4}([\/-])\d{4}$/.exec(String(SCHOOL.academicYear))?.[1] || "/";
  const years = useMemo(() => {
    const set = new Set<string>([String(SCHOOL.academicYear)]);
    for (let y = 2024; y <= 2035; y++) set.add(y + sep + (y + 1));
    return Array.from(set).sort();
  }, [sep]);

  const [academicYear, setAcademicYear] = useState(String(SCHOOL.academicYear));
  const [classFilter, setClassFilter] = useState("All");
  const [students, setStudents] = useState<Student[]>([]);
  const [done, setDone] = useState<Set<string>>(new Set());
  const [plan, setPlan] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [reload, setReload] = useState(0);
  const [message, setMessage] = useState<{ type: "ok" | "error"; text: string } | null>(null);

  useEffect(() => {
    if (!ready || !isAdminUser) return;
    let active = true;
    Promise.all([
      getDocs(collection(db, "students")),
      getDocs(query(collection(db, "classHistory"), where("year", "==", academicYear))),
    ])
      .then(([s, h]) => {
        if (!active) return;
        const list = s.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<Student, "id">) }))
          .filter((x) => (x.status || "Active") === "Active")
          .sort((a, b) => CLS.indexOf(a.class || "") - CLS.indexOf(b.class || "") || (a.name || "").localeCompare(b.name || ""));
        setStudents(list);
        setDone(new Set(h.docs.map((d) => String(d.data().studentId))));
        setPlan({});
      })
      .catch((e) => active && setMessage({ type: "error", text: e instanceof Error ? e.message : "Could not load students." }))
      .finally(() => active && setLoading(false));
    return () => {
      active = false;
    };
  }, [ready, isAdminUser, academicYear, reload]);

  const target = (s: Student) => plan[s.id] ?? nextClass(s.class);
  const visible = students.filter((s) => classFilter === "All" || s.class === classFilter);
  const todo = students.filter((s) => !done.has(s.id));

  const run = async () => {
    if (todo.length === 0) return;
    if (!window.confirm("Apply year-end moves for " + todo.length + " students for " + academicYear + "? This changes their classes.")) return;
    const uid = getAuth().currentUser?.uid;
    if (!uid) {
      setMessage({ type: "error", text: "Please sign in again." });
      return;
    }
    setSaving(true);
    setMessage(null);
    try {
      for (let i = 0; i < todo.length; i += 200) {
        const batch = writeBatch(db);
        todo.slice(i, i + 200).forEach((s) => {
          const to = target(s);
          const graduated = to === GRAD;
          const outcome = graduated ? "Graduated" : to === s.class ? "Repeated" : "Promoted";
          batch.set(doc(db, "classHistory", histId(academicYear, s.id)), {
            studentId: s.id,
            studentName: s.name || "",
            year: academicYear,
            fromClass: s.class || "",
            toClass: graduated ? "" : to,
            outcome,
            promotedAt: new Date().toISOString(),
            promotedBy: uid,
          });
          batch.update(
            doc(db, "students", s.id),
            graduated ? { status: GRAD, statusDate: todayStr(), statusReason: "Completed basic education" } : { class: to }
          );
        });
        await batch.commit();
      }
      setMessage({ type: "ok", text: "Year-end moves saved for " + todo.length + " students." });
      setReload((n) => n + 1);
    } catch (e) {
      const d = e as { code?: string; message?: string };
      setMessage({ type: "error", text: "Could not save: " + (d.code || d.message || "unknown error") });
    } finally {
      setSaving(false);
    }
  };

  if (!ready) return null;
  if (!isAdminUser) {
    return (
      <div className="p-4 max-w-2xl mx-auto">
        <p className="rounded-lg border bg-white p-4">Only administrators can run year-end promotion.</p>
        <Link href="/dashboard" className="mt-3 inline-block text-indigo-700">&larr; Back</Link>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gray-50">
      <div className="bg-indigo-900 text-white p-4 flex justify-between items-center">
        <h1 className="text-lg font-bold">Year-end promotion</h1>
        <Link href="/dashboard" className="text-sm">&larr; Back</Link>
      </div>
      <div className="p-4 max-w-3xl mx-auto space-y-3">
        {message && (
          <div role={message.type === "error" ? "alert" : "status"} className={"rounded-lg border p-3 text-sm " + (message.type === "error" ? "border-red-200 bg-red-50 text-red-800" : "border-green-200 bg-green-50 text-green-900")}>
            {message.text}
          </div>
        )}
        <div className="bg-white rounded-xl shadow p-4 grid grid-cols-1 md:grid-cols-2 gap-3 text-sm">
          <label className="block font-medium">
            Academic year that is ending
            <select value={academicYear} onChange={(e) => { setLoading(true); setAcademicYear(e.target.value); }} className="mt-1 w-full rounded-lg border px-3 py-2">
              {years.map((y) => <option key={y}>{y}</option>)}
            </select>
          </label>
          <label className="block font-medium">
            Show class
            <select value={classFilter} onChange={(e) => setClassFilter(e.target.value)} className="mt-1 w-full rounded-lg border px-3 py-2">
              <option value="All">All classes</option>
              {CLS.map((c) => <option key={c}>{c}</option>)}
            </select>
          </label>
        </div>
        {loading ? (
          <p className="text-sm text-gray-500">Loading students...</p>
        ) : (
          <div className="bg-white rounded-xl shadow divide-y">
            {visible.length === 0 && <p className="p-4 text-sm text-gray-500">No active students.</p>}
            {visible.map((s) => (
              <div key={s.id} className="flex items-center justify-between gap-2 p-3 text-sm">
                <div className="min-w-0">
                  <p className="font-medium truncate">{s.name}</p>
                  <p className="text-gray-500">{s.class}</p>
                </div>
                {done.has(s.id) ? (
                  <span className="rounded-full bg-green-100 px-2 py-0.5 text-xs text-green-800">Done for {academicYear}</span>
                ) : (
                  <select value={target(s)} onChange={(e) => setPlan({ ...plan, [s.id]: e.target.value })} className="rounded-lg border px-2 py-1.5" aria-label={"Next class for " + s.name}>
                    {CLS.map((c) => <option key={c} value={c}>{c === s.class ? c + " (repeat)" : c}</option>)}
                    <option value={GRAD}>Graduated</option>
                  </select>
                )}
              </div>
            ))}
          </div>
        )}
        <button onClick={run} disabled={saving || todo.length === 0} className="w-full rounded-lg bg-indigo-800 py-2 text-white disabled:opacity-60">
          {saving ? "Saving..." : "Apply year-end moves (" + todo.length + " students)"}
        </button>
      </div>
    </div>
  );
}

"use client";

import { useEffect, useMemo, useState } from "react";
import { collection, getDocs, query, where } from "firebase/firestore";
import { db } from "@/lib/firebase";

type Att = {
  date?: string;
  status?: string;
  term?: string;
  academicYear?: string;
  year?: string;
  updatedAt?: unknown;
  createdAt?: unknown;
};

const stamp = (a: Att) => String(a.updatedAt || a.createdAt || "");
const yearOf = (a: Att) => String(a.academicYear || a.year || "Not recorded");
const termOf = (a: Att) => String(a.term || "Not recorded");

export default function StudentRecord({ studentId }: { studentId: string }) {
  const [attendance, setAttendance] = useState<Att[]>([]);
  const [year, setYear] = useState("All");
  const [term, setTerm] = useState("All");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    getDocs(query(collection(db, "attendance"), where("studentId", "==", studentId)))
      .then((snap) => {
        if (!active) return;
        const byDate = new Map<string, Att>();
        snap.docs.forEach((d) => {
          const x = d.data() as Att;
          const key = x.date || d.id;
          const prev = byDate.get(key);
          if (!prev || stamp(x) >= stamp(prev)) byDate.set(key, x);
        });
        const list = Array.from(byDate.values()).sort((p, q) => (q.date || "").localeCompare(p.date || ""));
        setAttendance(list);
        if (list.length > 0) {
          setYear(yearOf(list[0]) || "All");
          setTerm(termOf(list[0]) || "All");
        }
      })
      .catch((e) => active && setError(e instanceof Error ? e.message : "Could not load the record."))
      .finally(() => active && setLoading(false));
    return () => {
      active = false;
    };
  }, [studentId]);

  const years = useMemo(() => Array.from(new Set(attendance.map(yearOf).filter(Boolean))).sort().reverse(), [attendance]);
  const terms = useMemo(() => Array.from(new Set(attendance.map(termOf).filter(Boolean))).sort(), [attendance]);
  const rows = useMemo(
    () => attendance.filter((a) => (year === "All" || yearOf(a) === year) && (term === "All" || termOf(a) === term)),
    [attendance, year, term]
  );

  if (loading) return <p className="mt-4 text-sm text-gray-500">Loading record...</p>;
  if (error) return <p className="mt-4 text-sm text-red-700">{error}</p>;

  const count = (s: string) => rows.filter((a) => (a.status || "").toLowerCase() === s).length;
  const present = count("present");
  const absent = count("absent");

  return (
    <section className="mt-5 text-sm">
      <h3 className="mb-2 font-semibold">Attendance</h3>
      <div className="mb-3 grid grid-cols-2 gap-2">
        <select value={year} onChange={(e) => setYear(e.target.value)} className="rounded-lg border px-2 py-1.5" aria-label="Academic year">
          <option value="All">All years</option>
          {years.map((y) => <option key={y} value={y}>{y}</option>)}
        </select>
        <select value={term} onChange={(e) => setTerm(e.target.value)} className="rounded-lg border px-2 py-1.5" aria-label="Term">
          <option value="All">All terms</option>
          {terms.map((t) => <option key={t} value={t}>{t}</option>)}
        </select>
      </div>
      <div className="grid grid-cols-3 gap-2 text-center">
        <div className="rounded-lg bg-gray-50 p-2"><div className="font-bold">{rows.length}</div><div className="text-xs text-gray-500">Days recorded</div></div>
        <div className="rounded-lg bg-green-50 p-2"><div className="font-bold">{present}</div><div className="text-xs text-gray-500">Present</div></div>
        <div className="rounded-lg bg-red-50 p-2"><div className="font-bold">{absent}</div><div className="text-xs text-gray-500">Absent</div></div>
      </div>
      {rows.length > 0 ? (
        <ul className="mt-2 max-h-56 divide-y overflow-y-auto rounded-lg border">
          {rows.map((a, i) => (
            <li key={(a.date || "") + i} className="flex justify-between gap-2 px-3 py-1.5">
              <span>{a.date || "-"}</span>
              <span className="text-gray-500">{[yearOf(a), termOf(a)].filter(Boolean).join(" - ")}</span>
              <span className="font-medium">{a.status || "-"}</span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-2 text-gray-500">No attendance recorded for this selection.</p>
      )}
    </section>
  );
}

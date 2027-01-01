"use client";

import { useEffect, useState } from "react";
import { collection, getDocs, query, where } from "firebase/firestore";
import { db } from "@/lib/firebase";

type Att = { date?: string; status?: string; updatedAt?: unknown; createdAt?: unknown };
type Sc = {
  subject?: string;
  term?: string;
  academicYear?: string;
  classScore?: number | string;
  examScore?: number | string;
  score?: number | string;
  total?: number | string;
};

const stamp = (a: Att) => String(a.updatedAt || a.createdAt || "");
const num = (v: unknown) => {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
};
const totalOf = (s: Sc) => {
  if (s.classScore !== undefined || s.examScore !== undefined) return num(s.classScore) + num(s.examScore);
  return num(s.total ?? s.score);
};

export default function StudentRecord({ studentId }: { studentId: string }) {
  const [attendance, setAttendance] = useState<Att[]>([]);
  const [scores, setScores] = useState<Sc[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [showAll, setShowAll] = useState(false);

  useEffect(() => {
    let active = true;
    Promise.all([
      getDocs(query(collection(db, "attendance"), where("studentId", "==", studentId))),
      getDocs(query(collection(db, "scores"), where("studentId", "==", studentId))),
    ])
      .then(([a, s]) => {
        if (!active) return;
        const byDate = new Map<string, Att>();
        a.docs.forEach((d) => {
          const x = d.data() as Att;
          const key = x.date || d.id;
          const prev = byDate.get(key);
          if (!prev || stamp(x) >= stamp(prev)) byDate.set(key, x);
        });
        setAttendance(Array.from(byDate.values()).sort((p, q) => (q.date || "").localeCompare(p.date || "")));
        setScores(s.docs.map((d) => d.data() as Sc));
      })
      .catch((e) => active && setError(e instanceof Error ? e.message : "Could not load the record."))
      .finally(() => active && setLoading(false));
    return () => {
      active = false;
    };
  }, [studentId]);

  if (loading) return <p className="mt-4 text-sm text-gray-500">Loading record...</p>;
  if (error) return <p className="mt-4 text-sm text-red-700">{error}</p>;

  const count = (s: string) => attendance.filter((a) => (a.status || "").toLowerCase() === s).length;
  const groups = new Map<string, Sc[]>();
  scores.forEach((s) => {
    const key = (s.academicYear || "Earlier records") + " - " + (s.term || "Term not set");
    groups.set(key, [...(groups.get(key) || []), s]);
  });
  const shown = showAll ? attendance : attendance.slice(0, 10);

  return (
    <div className="mt-5 space-y-5 text-sm">
      <section>
        <h3 className="mb-2 font-semibold">Attendance</h3>
        <div className="grid grid-cols-4 gap-2 text-center">
          <div className="rounded-lg bg-gray-50 p-2"><div className="font-bold">{attendance.length}</div><div className="text-xs text-gray-500">Days</div></div>
          <div className="rounded-lg bg-green-50 p-2"><div className="font-bold">{count("present")}</div><div className="text-xs text-gray-500">Present</div></div>
          <div className="rounded-lg bg-red-50 p-2"><div className="font-bold">{count("absent")}</div><div className="text-xs text-gray-500">Absent</div></div>
          <div className="rounded-lg bg-yellow-50 p-2"><div className="font-bold">{count("late")}</div><div className="text-xs text-gray-500">Late</div></div>
        </div>
        {attendance.length > 0 && (
          <ul className="mt-2 divide-y rounded-lg border">
            {shown.map((a, i) => (
              <li key={(a.date || "") + i} className="flex justify-between px-3 py-1.5">
                <span>{a.date || "-"}</span>
                <span className="font-medium">{a.status || "-"}</span>
              </li>
            ))}
          </ul>
        )}
        {attendance.length > 10 && (
          <button type="button" onClick={() => setShowAll(!showAll)} className="mt-2 text-indigo-700">
            {showAll ? "Show fewer" : "Show all " + attendance.length + " days"}
          </button>
        )}
        {attendance.length === 0 && <p className="mt-2 text-gray-500">No attendance recorded.</p>}
      </section>
      <section>
        <h3 className="mb-2 font-semibold">Scores</h3>
        {groups.size === 0 && <p className="text-gray-500">No scores recorded.</p>}
        {Array.from(groups.entries()).map(([label, rows]) => (
          <div key={label} className="mb-3">
            <p className="mb-1 text-xs font-semibold uppercase text-gray-500">{label}</p>
            <table className="w-full rounded-lg border text-left">
              <thead className="bg-gray-50 text-xs text-gray-500">
                <tr><th className="px-2 py-1">Subject</th><th className="px-2 py-1">Class /30</th><th className="px-2 py-1">Exam /70</th><th className="px-2 py-1">Total</th></tr>
              </thead>
              <tbody>
                {rows
                  .sort((x, y) => (x.subject || "").localeCompare(y.subject || ""))
                  .map((r, i) => (
                    <tr key={(r.subject || "") + i} className="border-t">
                      <td className="px-2 py-1">{r.subject || "-"}</td>
                      <td className="px-2 py-1">{r.classScore ?? "-"}</td>
                      <td className="px-2 py-1">{r.examScore ?? "-"}</td>
                      <td className="px-2 py-1 font-medium">{totalOf(r)}</td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
        ))}
      </section>
    </div>
  );
}

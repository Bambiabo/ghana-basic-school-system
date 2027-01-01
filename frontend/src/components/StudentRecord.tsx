"use client";

import { useEffect, useMemo, useState } from "react";
import { collection, getDocs, query, where } from "firebase/firestore";
import { db } from "@/lib/firebase";

const NR = "Not recorded";

type Rec = {
  date?: string;
  status?: string;
  term?: string;
  academicYear?: string;
  year?: string;
  updatedAt?: unknown;
  createdAt?: unknown;
};
type Sc = Rec & {
  subject?: string;
  classScore?: number | string;
  examScore?: number | string;
  score?: number | string;
  total?: number | string;
};
type Pay = Rec & { receiptNo?: string; amount?: number | string; method?: string };

const stamp = (a: Rec) => String(a.updatedAt || a.createdAt || "");
const yearOf = (a: Rec) => String(a.academicYear || a.year || NR);
const termOf = (a: Rec) => String(a.term || NR);
const num = (v: unknown) => {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
};
const totalOf = (s: Sc) =>
  s.classScore !== undefined || s.examScore !== undefined ? num(s.classScore) + num(s.examScore) : num(s.total ?? s.score);
const money = (n: number) => "GH\u20B5 " + n.toLocaleString("en-GB", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export default function StudentRecord({ studentId, showFees = false }: { studentId: string; showFees?: boolean }) {
  const [attendance, setAttendance] = useState<Rec[]>([]);
  const [scores, setScores] = useState<Sc[]>([]);
  const [payments, setPayments] = useState<Pay[]>([]);
  const [year, setYear] = useState("All");
  const [term, setTerm] = useState("All");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    const by = (name: string) => getDocs(query(collection(db, name), where("studentId", "==", studentId)));
    Promise.all([by("attendance"), by("scores"), showFees ? by("payments") : Promise.resolve(null)])
      .then(([a, s, p]) => {
        if (!active) return;
        const byDate = new Map<string, Rec>();
        a.docs.forEach((d) => {
          const x = d.data() as Rec;
          const key = x.date || d.id;
          const prev = byDate.get(key);
          if (!prev || stamp(x) >= stamp(prev)) byDate.set(key, x);
        });
        const att = Array.from(byDate.values()).sort((m, n) => (n.date || "").localeCompare(m.date || ""));
        const sc = s.docs.map((d) => d.data() as Sc);
        const pay = p ? p.docs.map((d) => d.data() as Pay).sort((m, n) => stamp(n).localeCompare(stamp(m))) : [];
        setAttendance(att);
        setScores(sc);
        setPayments(pay);
        const first = att[0] || sc[0] || pay[0];
        if (first) {
          setYear(yearOf(first));
          setTerm(termOf(first));
        }
      })
      .catch((e) => active && setError(e instanceof Error ? e.message : "Could not load the record."))
      .finally(() => active && setLoading(false));
    return () => {
      active = false;
    };
  }, [studentId, showFees]);

  const all = useMemo(() => [...attendance, ...scores, ...payments] as Rec[], [attendance, scores, payments]);
  const years = useMemo(() => Array.from(new Set(all.map(yearOf))).sort().reverse(), [all]);
  const terms = useMemo(() => Array.from(new Set(all.map(termOf))).sort(), [all]);
  const match = (a: Rec) => (year === "All" || yearOf(a) === year) && (term === "All" || termOf(a) === term);
  const att = attendance.filter(match);
  const sc = scores.filter(match).sort((m, n) => (m.subject || "").localeCompare(n.subject || ""));
  const pay = payments.filter(match);

  if (loading) return <p className="mt-4 text-sm text-gray-500">Loading record...</p>;
  if (error) return <p className="mt-4 text-sm text-red-700">{error}</p>;

  const count = (s: string) => att.filter((a) => (a.status || "").toLowerCase() === s).length;
  const scoreTotal = sc.reduce((sum, r) => sum + totalOf(r), 0);
  const paidTotal = pay.reduce((sum, r) => sum + num(r.amount), 0);

  return (
    <div className="mt-5 space-y-5 text-sm">
      <div className="grid grid-cols-2 gap-2">
        <select value={year} onChange={(e) => setYear(e.target.value)} className="rounded-lg border px-2 py-1.5" aria-label="Academic year">
          <option value="All">All years</option>
          {years.map((y) => <option key={y} value={y}>{y}</option>)}
        </select>
        <select value={term} onChange={(e) => setTerm(e.target.value)} className="rounded-lg border px-2 py-1.5" aria-label="Term">
          <option value="All">All terms</option>
          {terms.map((t) => <option key={t} value={t}>{t}</option>)}
        </select>
      </div>

      <section>
        <h3 className="mb-2 font-semibold">Attendance</h3>
        <div className="grid grid-cols-3 gap-2 text-center">
          <div className="rounded-lg bg-gray-50 p-2"><div className="font-bold">{att.length}</div><div className="text-xs text-gray-500">Days recorded</div></div>
          <div className="rounded-lg bg-green-50 p-2"><div className="font-bold">{count("present")}</div><div className="text-xs text-gray-500">Present</div></div>
          <div className="rounded-lg bg-red-50 p-2"><div className="font-bold">{count("absent")}</div><div className="text-xs text-gray-500">Absent</div></div>
        </div>
        {att.length > 0 ? (
          <ul className="mt-2 max-h-48 divide-y overflow-y-auto rounded-lg border">
            {att.map((a, i) => (
              <li key={(a.date || "") + i} className="flex justify-between gap-2 px-3 py-1.5">
                <span>{a.date || "-"}</span>
                <span className="text-gray-500">{yearOf(a)} - {termOf(a)}</span>
                <span className="font-medium">{a.status || "-"}</span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-2 text-gray-500">No attendance for this selection.</p>
        )}
      </section>

      <section>
        <h3 className="mb-2 font-semibold">Scores</h3>
        {sc.length > 0 ? (
          <div className="overflow-x-auto">
            <table className="w-full rounded-lg border text-left">
              <thead className="bg-gray-50 text-xs text-gray-500">
                <tr><th className="px-2 py-1">Subject</th><th className="px-2 py-1">Term</th><th className="px-2 py-1">Class /30</th><th className="px-2 py-1">Exam /70</th><th className="px-2 py-1">Total</th></tr>
              </thead>
              <tbody>
                {sc.map((r, i) => (
                  <tr key={(r.subject || "") + i} className="border-t">
                    <td className="px-2 py-1">{r.subject || "-"}</td>
                    <td className="px-2 py-1 text-xs text-gray-500">{year === "All" ? yearOf(r) + " " : ""}{termOf(r)}</td>
                    <td className="px-2 py-1">{r.classScore ?? "-"}</td>
                    <td className="px-2 py-1">{r.examScore ?? "-"}</td>
                    <td className="px-2 py-1 font-medium">{totalOf(r)}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="border-t bg-gray-50 font-semibold"><td className="px-2 py-1" colSpan={4}>Total marks</td><td className="px-2 py-1">{scoreTotal}</td></tr>
              </tfoot>
            </table>
          </div>
        ) : (
          <p className="text-gray-500">No scores for this selection.</p>
        )}
      </section>

      {showFees && (
        <section>
          <h3 className="mb-2 font-semibold">Fees paid</h3>
          {pay.length > 0 ? (
            <>
              <ul className="divide-y rounded-lg border">
                {pay.map((p, i) => (
                  <li key={(p.receiptNo || "") + i} className="flex justify-between gap-2 px-3 py-1.5">
                    <span>{p.receiptNo || "-"}</span>
                    <span className="text-gray-500">{termOf(p)} - {p.method || "-"}</span>
                    <span className="font-medium">{money(num(p.amount))}</span>
                  </li>
                ))}
              </ul>
              <p className="mt-2 text-right font-semibold">Total paid: {money(paidTotal)}</p>
            </>
          ) : (
            <p className="text-gray-500">No payments for this selection.</p>
          )}
        </section>
      )}
    </div>
  );
}

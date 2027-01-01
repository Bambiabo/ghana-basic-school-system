"use client";

import { useEffect, useMemo, useState } from "react";
import { collection, doc, getDocs, query, setDoc, where } from "firebase/firestore";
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
type FeeRow = { year: string; term: string; due: number; paid: number; balance: number; status: string };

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
const statusDoc = (studentId: string, year: string, term: string) => (studentId + "__" + year + "__" + term).replace(/[\/\s]+/g, "-");

export default function StudentRecord({
  studentId,
  studentClass = "",
  showFees = false,
}: {
  studentId: string;
  studentClass?: string;
  showFees?: boolean;
}) {
  const [attendance, setAttendance] = useState<Rec[]>([]);
  const [scores, setScores] = useState<Sc[]>([]);
  const [fees, setFees] = useState<FeeRow[]>([]);
  const [year, setYear] = useState("All");
  const [term, setTerm] = useState("All");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    const by = (name: string) => getDocs(query(collection(db, name), where("studentId", "==", studentId)));

    const loadFees = async (): Promise<FeeRow[]> => {
      try {
        if (!showFees) {
          const snap = await by("feeStatus");
          return snap.docs.map((d) => {
            const x = d.data() as { year?: string; term?: string; status?: string };
            return { year: x.year || NR, term: x.term || NR, due: 0, paid: 0, balance: 0, status: x.status || "" };
          });
        }
        const [st, sf, pa] = await Promise.all([getDocs(collection(db, "feeStructures")), by("studentFees"), by("payments")]);
        type Any = { year?: string; term?: string; class?: string; total?: number; arrears?: number; discount?: number; amount?: number; voided?: boolean };
        const structs = st.docs.map((d) => d.data() as Any);
        const adjs = sf.docs.map((d) => d.data() as Any);
        const pays = pa.docs.map((d) => d.data() as Any).filter((p) => !p.voided);
        const keys = new Map<string, { year: string; term: string }>();
        const add = (y?: string, t?: string) => {
          if (y && t) keys.set(y + "|" + t, { year: y, term: t });
        };
        pays.forEach((p) => add(p.year, p.term));
        adjs.forEach((a) => add(a.year, a.term));
        structs.filter((s) => s.class === studentClass).forEach((s) => add(s.year, s.term));
        return Array.from(keys.values()).map((k) => {
          const kp = pays.filter((p) => p.year === k.year && p.term === k.term);
          const cls = kp[0]?.class || studentClass;
          const base = num(structs.find((s) => s.year === k.year && s.term === k.term && s.class === cls)?.total);
          const adj = adjs.find((a) => a.year === k.year && a.term === k.term);
          const due = Math.max(0, base + num(adj?.arrears) - num(adj?.discount));
          const paid = kp.reduce((t, p) => t + num(p.amount), 0);
          const balance = due - paid;
          const status = due === 0 && paid === 0 ? "No fees set" : balance <= 0 ? "Paid" : paid > 0 ? "Part paid" : "Owing";
          return { year: k.year, term: k.term, due, paid, balance, status };
        });
      } catch {
        return [];
      }
    };

    Promise.all([by("attendance"), by("scores"), loadFees()])
      .then(([a, s, f]) => {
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
        setAttendance(att);
        setScores(sc);
        setFees(f);
        const first = att[0] || sc[0] || f[0];
        if (first) {
          setYear(yearOf(first));
          setTerm(termOf(first));
        }
        if (showFees) {
          Promise.allSettled(
            f
              .filter((r) => r.status !== "No fees set")
              .map((r) =>
                setDoc(doc(db, "feeStatus", statusDoc(studentId, r.year, r.term)), {
                  studentId,
                  year: r.year,
                  term: r.term,
                  status: r.status === "Paid" ? "Paid" : "Owing",
                  updatedAt: new Date().toISOString(),
                })
              )
          );
        }
      })
      .catch((e) => active && setError(e instanceof Error ? e.message : "Could not load the record."))
      .finally(() => active && setLoading(false));
    return () => {
      active = false;
    };
  }, [studentId, studentClass, showFees]);

  const all = useMemo(() => [...attendance, ...scores, ...fees] as Rec[], [attendance, scores, fees]);
  const years = useMemo(() => {
    const sep = all.map(yearOf).map((y) => /^\d{4}([\/-])\d{4}$/.exec(y)?.[1]).find(Boolean) || "/";
    const set = new Set<string>();
    for (let y = 2024; y <= 2035; y++) set.add(y + sep + (y + 1));
    all.forEach((a) => set.add(yearOf(a)));
    const list = Array.from(set);
    return [...list.filter((y) => y !== NR).sort(), ...list.filter((y) => y === NR)];
  }, [all]);
  const terms = useMemo(() => {
    const set = new Set<string>(["Term 1", "Term 2", "Term 3"]);
    all.forEach((a) => set.add(termOf(a)));
    const list = Array.from(set);
    return [...list.filter((x) => x !== NR).sort(), ...list.filter((x) => x === NR)];
  }, [all]);
  const match = (a: Rec) => (year === "All" || yearOf(a) === year) && (term === "All" || termOf(a) === term);
  const att = attendance.filter(match);
  const sc = scores.filter(match).sort((m, n) => (m.subject || "").localeCompare(n.subject || ""));
  const feeRows = fees
    .filter((r) => r.status !== "No fees set" && match(r as unknown as Rec))
    .sort((m, n) => (n.year + n.term).localeCompare(m.year + m.term));

  if (loading) return <p className="mt-4 text-sm text-gray-500">Loading record...</p>;
  if (error) return <p className="mt-4 text-sm text-red-700">{error}</p>;

  const count = (s: string) => att.filter((a) => (a.status || "").toLowerCase() === s).length;
  const scoreTotal = sc.reduce((sum, r) => sum + totalOf(r), 0);
  const outstanding = fees.reduce((sum, r) => sum + Math.max(0, r.balance), 0);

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
        <h3 className="mb-2 font-semibold">Fees</h3>
        {showFees && (
          <p className={"mb-2 rounded-lg p-2 font-semibold " + (outstanding > 0 ? "bg-red-50 text-red-800" : "bg-green-50 text-green-800")}>
            {outstanding > 0 ? "Total owed, all terms: " + money(outstanding) : "Nothing owed in any term"}
          </p>
        )}
        {feeRows.length > 0 ? (
          <ul className="divide-y rounded-lg border">
            {feeRows.map((r) => {
              const paid = r.status === "Paid";
              return (
                <li key={r.year + r.term} className="flex items-center justify-between gap-2 px-3 py-1.5">
                  <span>{r.year} - {r.term}</span>
                  {showFees && !paid && <span className="text-gray-600">Owes {money(r.balance)}</span>}
                  <span className={"rounded-full px-2 py-0.5 text-xs font-medium " + (paid ? "bg-green-100 text-green-800" : "bg-red-100 text-red-800")}>
                    {paid ? "Fully paid" : "Owing"}
                  </span>
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="text-gray-500">No fee status for this selection.</p>
        )}
      </section>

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
    </div>
  );
}

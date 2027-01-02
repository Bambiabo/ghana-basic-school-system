"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  collection,
  doc,
  getDocs,
  query,
  writeBatch,
  where,
} from "firebase/firestore";
import { db } from "@/lib/firebase";
import { useAuthGuard, isAdmin } from "@/lib/useAuthGuard";
import { SCHOOL, CLASSES } from "@/lib/school";
import { addAuditLogToBatch } from "@/lib/audit";
import { ACADEMIC_TERMS, academicTermQueryValues, normalizeAcademicTerm, normalizeAcademicYear } from "@/lib/academic";
import { isValidPaymentDate, normalizeGhsAmount, normalizePositiveGhsAmount } from "@/lib/fee-integrity.mjs";

const METHODS = ["Cash", "Mobile Money", "Bank Deposit", "Cheque"];

type FeeItem = { name: string; amount: number };
type FeeStructure = { id: string; year: string; term: string; class: string; items: FeeItem[]; total: number };
type StudentFee = { id: string; studentId: string; arrears: number; discount: number; note?: string };
type StudentRecord = {
  id: string;
  name: string;
  class: string;
  admissionNumber?: string;
  guardianName?: string;
  guardianPhone?: string;
  status?: "active" | "former";
};
type FeeRow = {
  student: StudentRecord;
  due: number;
  base: number;
  arrears: number;
  discount: number;
  paid: number;
  balance: number;
  status: string;
};
type Payment = {
  id: string;
  receiptNo: string;
  studentId: string;
  studentName: string;
  admissionNumber?: string;
  class: string;
  year: string;
  term: string;
  amount: number;
  method: string;
  reference?: string;
  paidBy?: string;
  note?: string;
  date: string;
  recordedBy: string;
  recordedByName?: string;
  createdAt: string;
  voided?: boolean;
  voidReason?: string;
};

const cedi = (n: number) =>
  "GH₵ " + (Number.isFinite(n) ? n : 0).toLocaleString("en-GH", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

const today = () => new Date().toISOString().slice(0, 10);

function makeReceiptNo() {
  const d = new Date();
  const stamp = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, "0")}${String(d.getDate()).padStart(2, "0")}`;
  const randomBytes = crypto.getRandomValues(new Uint8Array(8));
  const rand = Array.from(randomBytes, (byte) => byte.toString(16).padStart(2, "0")).join("").toUpperCase();
  return `VEC-${stamp}-${rand}`;
}

function yearOptions(current: string) {
  const start = parseInt(normalizeAcademicYear(current)?.split("/")[0] || "", 10) || new Date().getFullYear();
  return [`${start - 1}/${start}`, `${start}/${start + 1}`, `${start + 1}/${start + 2}`];
}

function printReceipt() {
  document.body.classList.add("printing-receipt");
  const done = () => {
    document.body.classList.remove("printing-receipt");
    window.removeEventListener("afterprint", done);
  };
  window.addEventListener("afterprint", done);
  window.print();
}

export default function FeesPage() {
  const { ready, profile } = useAuthGuard({ requireFees: true });
  const admin = isAdmin(profile);

  const [tab, setTab] = useState<"overview" | "structure" | "payments">("overview");
  const [year, setYear] = useState(SCHOOL.academicYear);
  const [term, setTerm] = useState("Term 1");
  const [classFilter, setClassFilter] = useState("All");
  const [statusFilter, setStatusFilter] = useState("All");
  const [search, setSearch] = useState("");
  const [includeFormer, setIncludeFormer] = useState(false);

  const [students, setStudents] = useState<StudentRecord[]>([]);
  const [structures, setStructures] = useState<FeeStructure[]>([]);
  const [studentFees, setStudentFees] = useState<StudentFee[]>([]);
  const [payments, setPayments] = useState<Payment[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const [payFor, setPayFor] = useState<FeeRow | null>(null);
  const [adjustFor, setAdjustFor] = useState<FeeRow | null>(null);
  const [historyFor, setHistoryFor] = useState<string | null>(null);
  const [receipt, setReceipt] = useState<(Payment & { balanceAfter?: number }) | null>(null);
  const [statementFor, setStatementFor] = useState<FeeRow | null>(null);

  const load = useCallback(async () => {
    setError("");
    const academicYear = normalizeAcademicYear(year);
    const academicTerm = normalizeAcademicTerm(term);
    if (!academicYear) {
      setError("Use a valid academic year in the format YYYY/YYYY.");
      setLoading(false);
      return;
    }
    if (!academicTerm) {
      setError("Select a valid academic term.");
      setLoading(false);
      return;
    }
    try {
      const [st, fs, sf, pay] = await Promise.all([
        getDocs(query(collection(db, "students"), where("schoolId", "==", SCHOOL.id))),
        getDocs(query(collection(db, "feeStructures"), where("schoolId", "==", SCHOOL.id), where("year", "==", academicYear), where("term", "in", academicTermQueryValues(academicTerm)))),
        getDocs(query(collection(db, "studentFees"), where("schoolId", "==", SCHOOL.id), where("year", "==", academicYear), where("term", "in", academicTermQueryValues(academicTerm)))),
        getDocs(query(collection(db, "payments"), where("schoolId", "==", SCHOOL.id), where("year", "==", academicYear), where("term", "in", academicTermQueryValues(academicTerm)))),
      ]);
      setStudents(st.docs
        .filter(d => includeFormer || d.data().status !== "former")
        .map(d => ({ id: d.id, ...d.data() } as StudentRecord))
        .sort((a, b) => (a.name || "").localeCompare(b.name || "")));
      setStructures(fs.docs
        .filter((d) => normalizeAcademicYear(String(d.data().year || "")) === academicYear
          && normalizeAcademicTerm(String(d.data().term || "")) === academicTerm)
        .map(d => ({ id: d.id, ...d.data(), term: academicTerm, year: academicYear } as FeeStructure)));
      setStudentFees(sf.docs
        .filter((d) => normalizeAcademicYear(String(d.data().year || "")) === academicYear
          && normalizeAcademicTerm(String(d.data().term || "")) === academicTerm)
        .map(d => ({ id: d.id, ...d.data() } as StudentFee)));
      setPayments(
        pay.docs
          .filter((d) => normalizeAcademicYear(String(d.data().year || "")) === academicYear
            && normalizeAcademicTerm(String(d.data().term || "")) === academicTerm)
          .map(d => ({ id: d.id, ...d.data(), term: academicTerm, year: academicYear } as Payment))
          .sort((a: Payment, b: Payment) => (b.createdAt || "").localeCompare(a.createdAt || ""))
      );
    } catch (e) {
      console.error(e);
      setError("Could not load fees data. Check your connection and that your account has fees access.");
    }
    setLoading(false);
  }, [year, term, includeFormer]);

  useEffect(() => {
    if (!ready) return;
    (async () => {
      await load();
    })();
  }, [ready, load]);

  const structureByClass = useMemo(() => {
    const m: Record<string, FeeStructure> = {};
    structures.forEach(s => (m[s.class] = s));
    return m;
  }, [structures]);

  const rows = useMemo(() => {
    return students.map(s => {
      const base = structureByClass[s.class]?.total || 0;
      const adj = studentFees.find(f => f.studentId === s.id);
      const arrears = adj?.arrears || 0;
      const discount = adj?.discount || 0;
      const due = Math.max(0, base + arrears - discount);
      const studentPayments = payments.filter(p => p.studentId === s.id && !p.voided);
      const paid = studentPayments.reduce((t, p) => t + (p.amount || 0), 0);
      const balance = due - paid;
      const status = due === 0 && paid === 0 ? "No fees set" : balance <= 0 ? "Paid" : paid > 0 ? "Part paid" : "Owing";
      return { student: s, base, arrears, discount, due, paid, balance, status };
    });
  }, [students, structureByClass, studentFees, payments]);

  const filteredRows = rows.filter(r => {
    if (classFilter !== "All" && r.student.class !== classFilter) return false;
    if (statusFilter !== "All" && r.status !== statusFilter) return false;
    if (search) {
      const q = search.toLowerCase();
      if (!r.student.name?.toLowerCase().includes(q) && !r.student.admissionNumber?.toLowerCase().includes(q)) return false;
    }
    return true;
  });

  const totals = filteredRows.reduce(
    (t, r) => ({ due: t.due + r.due, paid: t.paid + r.paid, balance: t.balance + Math.max(0, r.balance) }),
    { due: 0, paid: 0, balance: 0 }
  );
  const owingCount = filteredRows.filter(r => r.balance > 0).length;
  const classSummary = CLASSES.map((className) => {
    const classRows = filteredRows.filter((row) => row.student.class === className);
    return {
      className,
      collected: classRows.reduce((sum, row) => sum + row.paid, 0),
      outstanding: classRows.reduce((sum, row) => sum + Math.max(0, row.balance), 0),
    };
  }).filter((row) => row.collected > 0 || row.outstanding > 0);

  const exportCsv = () => {
    const header = ["Name", "Admission No", "Class", "Term fees", "Arrears", "Discount", "Total due", "Paid", "Balance", "Status", "Guardian phone"];
    const lines = filteredRows.map(r =>
      [r.student.name, r.student.admissionNumber, r.student.class, r.base, r.arrears, r.discount, r.due, r.paid, r.balance, r.status, r.student.guardianPhone]
        .map(v => `"${String(v ?? "").replace(/"/g, '""')}"`)
        .join(",")
    );
    const blob = new Blob([[header.join(","), ...lines].join("\n")], { type: "text/csv" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `fees-${year.replace("/", "-")}-${term.replace(" ", "")}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  if (!ready || loading) return <div className="p-8 text-center">Loading...</div>;

  return (
    <div className="min-h-screen bg-gray-50 text-gray-900">
      <div className="bg-indigo-900 text-white p-4 flex justify-between items-center print:hidden">
        <div className="flex items-center gap-3">
          <img src={SCHOOL.logo} alt="" className="w-10 h-10 bg-white rounded-full" />
          <h1 className="text-xl font-bold">School Fees</h1>
        </div>
        <Link href="/dashboard" className="text-sm">← Back to Dashboard</Link>
      </div>

      <div className="p-4 max-w-6xl mx-auto print:hidden">
        {/* Period selectors */}
        <div className="bg-white rounded-xl shadow p-4 mb-4 flex flex-wrap gap-3 items-end">
          <div>
            <label className="block text-xs font-medium text-gray-600 mb-1">Academic year</label>
            <select value={year} onChange={e => { setLoading(true); setYear(e.target.value); }} className="border rounded-lg px-3 py-2">
              {yearOptions(SCHOOL.academicYear).map(y => <option key={y}>{y}</option>)}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-gray-600 mb-1">Term</label>
            <select value={term} onChange={e => { setLoading(true); setTerm(e.target.value); }} className="border rounded-lg px-3 py-2">
              {ACADEMIC_TERMS.map(t => <option key={t}>{t}</option>)}
            </select>
          </div>
          <label className="flex items-center gap-2 rounded-lg border px-3 py-2 text-sm text-gray-700">
            <input type="checkbox" checked={includeFormer} onChange={(event) => setIncludeFormer(event.target.checked)} />
            Include former
          </label>
          <div className="flex flex-wrap gap-2 md:ml-auto">
            {(["overview", "structure", "payments"] as const).map(t => (
              <button
                key={t}
                onClick={() => setTab(t)}
                className={`px-4 py-2 rounded-lg text-sm font-medium ${tab === t ? "bg-indigo-900 text-white" : "bg-gray-100 text-gray-700"}`}
              >
                {t === "overview" ? "Students & Balances" : t === "structure" ? "Fee Structure" : "Payments"}
              </button>
            ))}
          </div>
        </div>

        {error && <div className="bg-red-50 text-red-700 p-3 rounded-lg mb-4 text-sm">{error}</div>}

        {/* Summary cards */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-4">
          <SummaryCard label="Expected" value={cedi(totals.due)} />
          <SummaryCard label="Collected" value={cedi(totals.paid)} tone="green" />
          <SummaryCard label="Outstanding" value={cedi(totals.balance)} tone="red" />
          <SummaryCard label="Students owing" value={String(owingCount)} tone="orange" />
        </div>
        {classSummary.length > 0 && (
          <div className="mb-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {classSummary.map((summary) => (
              <div key={summary.className} className="rounded-xl bg-white p-4 shadow">
                <p className="font-semibold text-gray-900">{summary.className}</p>
                <div className="mt-2 flex justify-between text-sm">
                  <span className="text-green-700">Collected: {cedi(summary.collected)}</span>
                  <span className="text-red-700">Outstanding: {cedi(summary.outstanding)}</span>
                </div>
              </div>
            ))}
          </div>
        )}

        {tab === "overview" && (
          <div className="bg-white rounded-xl shadow p-4">
            <div className="flex flex-wrap gap-2 mb-4">
              <input
                value={search}
                onChange={e => setSearch(e.target.value)}
                placeholder="Search name or admission no."
                className="border rounded-lg px-3 py-2 flex-1 min-w-[200px]"
              />
              <select value={classFilter} onChange={e => setClassFilter(e.target.value)} className="border rounded-lg px-3 py-2">
                <option>All</option>
                {CLASSES.map(c => <option key={c}>{c}</option>)}
              </select>
              <select value={statusFilter} onChange={e => setStatusFilter(e.target.value)} className="border rounded-lg px-3 py-2">
                <option>All</option>
                <option>Owing</option>
                <option>Part paid</option>
                <option>Paid</option>
                <option>No fees set</option>
              </select>
              <button onClick={exportCsv} className="bg-gray-700 text-white px-3 py-2 rounded-lg text-sm">Export CSV</button>
            </div>

            {structures.length === 0 && (
              <div className="bg-orange-50 text-orange-800 text-sm p-3 rounded-lg mb-4">
                No fee structure set for {term}, {year}.{" "}
                {admin ? (
                  <button onClick={() => setTab("structure")} className="underline font-medium">Set fees now</button>
                ) : (
                  "Ask the admin to set the fees for this term."
                )}
              </div>
            )}

            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-left text-gray-600 border-b">
                    <th className="py-2 pr-2">Student</th>
                    <th className="py-2 pr-2">Class</th>
                    <th className="py-2 pr-2 text-right">Due</th>
                    <th className="py-2 pr-2 text-right">Paid</th>
                    <th className="py-2 pr-2 text-right">Balance</th>
                    <th className="py-2 pr-2">Status</th>
                    <th className="py-2"></th>
                  </tr>
                </thead>
                <tbody>
                  {filteredRows.length === 0 && (
                    <tr><td colSpan={7} className="py-6 text-center text-gray-500">No students found</td></tr>
                  )}
                  {filteredRows.map(r => (
                    <FragmentRow
                      key={r.student.id}
                      row={r}
                      open={historyFor === r.student.id}
                      payments={payments.filter(p => p.studentId === r.student.id)}
                      onToggle={() => setHistoryFor(historyFor === r.student.id ? null : r.student.id)}
                      onPay={() => setPayFor(r)}
                      onAdjust={() => setAdjustFor(r)}
                      onReceipt={p => setReceipt(p)}
                      onStatement={() => setStatementFor(r)}
                      term={term}
                      year={year}
                    />
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {tab === "structure" && (
          <FeeStructureEditor
            key={`${year}-${term}`}
            year={year}
            term={term}
            structures={structureByClass}
            canEdit={admin}
            actorUid={profile?.uid || ""}
            actorName={profile?.name || profile?.email}
            onSaved={load}
          />
        )}

        {tab === "payments" && (
          <PaymentsList
            payments={payments}
            canVoid={admin}
            actorUid={profile?.uid || ""}
            actorName={profile?.name || profile?.email}
            onReceipt={p => setReceipt(p)}
            onChanged={load}
          />
        )}
      </div>

      {payFor && (
        <PaymentModal
          row={payFor}
          year={year}
          term={term}
          recordedBy={profile!.uid}
          recordedByName={profile?.name || profile?.email || ""}
          onClose={() => setPayFor(null)}
          onSaved={async (p, balanceAfter) => {
            setPayFor(null);
            await load();
            setReceipt({ ...p, balanceAfter });
          }}
        />
      )}

      {adjustFor && (
        <AdjustModal
          row={adjustFor}
          year={year}
          term={term}
          actorUid={profile?.uid || ""}
          actorName={profile?.name || profile?.email}
          onClose={() => setAdjustFor(null)}
          onSaved={async () => {
            setAdjustFor(null);
            await load();
          }}
        />
      )}

      {receipt && (
        <ReceiptModal
          payment={receipt}
          balance={receipt.balanceAfter ?? rows.find(r => r.student.id === receipt.studentId)?.balance}
          onClose={() => setReceipt(null)}
        />
      )}
      {statementFor && (
        <StatementModal
          row={statementFor}
          payments={payments.filter((payment) => payment.studentId === statementFor.student.id && !payment.voided)}
          year={year}
          term={term}
          onClose={() => setStatementFor(null)}
        />
      )}
    </div>
  );
}

function SummaryCard({ label, value, tone }: { label: string; value: string; tone?: "green" | "red" | "orange" }) {
  const color = tone === "green" ? "text-green-700" : tone === "red" ? "text-red-700" : tone === "orange" ? "text-orange-600" : "text-indigo-900";
  return (
    <div className="bg-white rounded-xl shadow p-4">
      <p className="text-xs text-gray-500 uppercase tracking-wide">{label}</p>
      <p className={`text-lg font-bold mt-1 ${color}`}>{value}</p>
    </div>
  );
}

function StatusBadge({ status }: { status: string }) {
  const cls =
    status === "Paid" ? "bg-green-100 text-green-800"
    : status === "Part paid" ? "bg-orange-100 text-orange-800"
    : status === "Owing" ? "bg-red-100 text-red-800"
    : "bg-gray-100 text-gray-600";
  return <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${cls}`}>{status}</span>;
}

function FragmentRow({
  row, open, payments, onToggle, onPay, onAdjust, onReceipt, onStatement, term, year,
}: {
  row: FeeRow; open: boolean; payments: Payment[]; onToggle: () => void; onPay: () => void;
  onAdjust: () => void; onReceipt: (p: Payment) => void; onStatement: () => void; term: string; year: string;
}) {
  const s = row.student;
  const reminder = `Dear Parent/Guardian, this is a reminder from ${SCHOOL.name} that ${s.name} (${s.class}) has an outstanding fees balance of ${cedi(row.balance)} for ${term}, ${year}. Thank you. Tel: ${SCHOOL.phones.join(" / ")}`;
  return (
    <>
      <tr className="border-b align-top">
        <td className="py-2 pr-2">
          <p className="font-medium">{s.name}</p>
          <p className="text-xs text-gray-500">{s.admissionNumber || "—"}</p>
        </td>
        <td className="py-2 pr-2 whitespace-nowrap">{s.class}</td>
        <td className="py-2 pr-2 text-right whitespace-nowrap">
          {cedi(row.due)}
          {(row.arrears > 0 || row.discount > 0) && (
            <p className="text-xs text-gray-500">
              {row.arrears > 0 && `+${cedi(row.arrears)} arrears `}
              {row.discount > 0 && `−${cedi(row.discount)} discount`}
            </p>
          )}
        </td>
        <td className="py-2 pr-2 text-right whitespace-nowrap text-green-700">{cedi(row.paid)}</td>
        <td className={`py-2 pr-2 text-right whitespace-nowrap font-semibold ${row.balance > 0 ? "text-red-700" : "text-gray-700"}`}>
          {row.balance < 0 ? `${cedi(-row.balance)} credit` : cedi(row.balance)}
        </td>
        <td className="py-2 pr-2"><StatusBadge status={row.status} /></td>
        <td className="py-2 text-right whitespace-nowrap space-x-1">
          <button onClick={onPay} className="bg-green-600 text-white px-2 py-1 rounded text-xs">Pay</button>
          <button onClick={onStatement} className="bg-indigo-50 text-indigo-800 px-2 py-1 rounded text-xs">Statement</button>
          <button onClick={onToggle} className="bg-gray-100 text-gray-700 px-2 py-1 rounded text-xs">{open ? "Hide" : "History"}</button>
          <button onClick={onAdjust} className="bg-gray-100 text-gray-700 px-2 py-1 rounded text-xs">Adjust</button>
          {row.balance > 0 && s.guardianPhone && (
            <a href={`sms:${s.guardianPhone}?body=${encodeURIComponent(reminder)}`} className="bg-orange-100 text-orange-800 px-2 py-1 rounded text-xs inline-block">
              Remind
            </a>
          )}
        </td>
      </tr>
      {open && (
        <tr className="bg-gray-50 border-b">
          <td colSpan={7} className="p-3">
            {payments.length === 0 ? (
              <p className="text-sm text-gray-500">No payments recorded for this term.</p>
            ) : (
              <table className="w-full text-xs">
                <thead>
                  <tr className="text-left text-gray-500">
                    <th className="py-1">Date</th><th>Receipt</th><th>Method</th><th className="text-right">Amount</th><th></th>
                  </tr>
                </thead>
                <tbody>
                  {payments.map(p => (
                    <tr key={p.id} className={p.voided ? "line-through text-gray-400" : ""}>
                      <td className="py-1">{p.date}</td>
                      <td>{p.receiptNo}</td>
                      <td>{p.method}{p.reference ? ` (${p.reference})` : ""}</td>
                      <td className="text-right">{cedi(p.amount)}</td>
                      <td className="text-right">
                        {!p.voided && <button onClick={() => onReceipt(p)} className="text-indigo-800 underline">Receipt</button>}
                        {p.voided && <span className="no-underline">voided</span>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </td>
        </tr>
      )}
    </>
  );
}

function FeeStructureEditor({
  year, term, structures, canEdit, actorUid, actorName, onSaved,
}: {
  year: string; term: string; structures: Record<string, FeeStructure>; canEdit: boolean;
  actorUid: string; actorName?: string; onSaved: () => Promise<void>;
}) {
  const initialClass = CLASSES[2];
  const initialStructure = structures[initialClass]?.items;
  const [cls, setCls] = useState(initialClass);
  const [items, setItems] = useState<FeeItem[]>(initialStructure?.length ? initialStructure.map(i => ({ ...i })) : [{ name: "Tuition", amount: 0 }]);
  const [applyAll, setApplyAll] = useState(false);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");

  const changeClass = (nextClass: string) => {
    setCls(nextClass);
    const existing = structures[nextClass]?.items;
    setItems(existing && existing.length ? existing.map(i => ({ ...i })) : [{ name: "Tuition", amount: 0 }]);
    setMessage("");
  };

  const total = items.reduce((t, i) => t + (Number(i.amount) || 0), 0);

  const save = async () => {
    const namedItems = items.filter((item) => item.name.trim());
    const clean = namedItems.map((item) => ({
      name: item.name.trim(),
      amount: normalizeGhsAmount(item.amount),
    }));
    if (clean.length === 0) {
      setMessage("Add at least one fee item.");
      return;
    }
    const validItems: FeeItem[] = [];
    for (const item of clean) {
      if (item.amount === null) {
        setMessage("Fee amounts must be finite, non-negative values.");
        return;
      }
      validItems.push({ name: item.name, amount: item.amount });
    }
    const totalClean = normalizeGhsAmount(validItems.reduce((t, i) => t + i.amount, 0));
    if (totalClean === null) {
      setMessage("The total fee amount is too large.");
      return;
    }
    setSaving(true);
    try {
      const targets = applyAll ? CLASSES : [cls];
      const batch = writeBatch(db);
      for (const c of targets) {
        const id = `${year.replace("/", "-")}_${term.replace(" ", "")}_${c.replace(" ", "")}`;
        batch.set(doc(db, "feeStructures", id), {
          schoolId: SCHOOL.id, year, term, class: c, items: validItems, total: totalClean, updatedAt: new Date().toISOString(),
        });
        addAuditLogToBatch(batch, {
          actorUid,
          actorName,
          action: "fee_structure.saved",
          entity: "fee_structure",
          entityId: id,
          changes: { year, term, class: c, items: validItems, total: totalClean },
        });
      }
      await batch.commit();
      await onSaved();
      setMessage(applyAll ? "Saved for all classes." : `Saved for ${cls}.`);
    } catch (error) {
      console.error(error);
      setMessage(error instanceof Error ? `Could not save fee structure: ${error.message}` : "Could not save fee structure.");
    }
    setSaving(false);
  };

  return (
    <div className="grid md:grid-cols-2 gap-4">
      <div className="bg-white rounded-xl shadow p-4">
        <h2 className="font-semibold text-lg mb-1">Fees for {term}, {year}</h2>
        <p className="text-sm text-gray-500 mb-4">{canEdit ? "Set the fee items for each class." : "Only the admin can change fees."}</p>

        <label className="block text-xs font-medium text-gray-600 mb-1">Class</label>
        <select value={cls} onChange={e => changeClass(e.target.value)} className="border rounded-lg px-3 py-2 mb-4 w-full">
          {CLASSES.map(c => <option key={c}>{c}</option>)}
        </select>

        <div className="space-y-2">
          {items.map((it, idx) => (
            <div key={idx} className="flex gap-2">
              <input
                value={it.name}
                disabled={!canEdit}
                onChange={e => setItems(items.map((x, i) => (i === idx ? { ...x, name: e.target.value } : x)))}
                placeholder="Item (e.g. Tuition, PTA, Feeding)"
                className="border rounded-lg px-3 py-2 flex-1"
              />
              <input
                type="number"
                min="0"
                step="0.01"
                value={it.amount}
                disabled={!canEdit}
                onChange={e => setItems(items.map((x, i) => (i === idx ? { ...x, amount: parseFloat(e.target.value) || 0 } : x)))}
                className="border rounded-lg px-3 py-2 w-32 text-right"
              />
              {canEdit && (
                <button onClick={() => setItems(items.filter((_, i) => i !== idx))} className="text-red-600 px-2" aria-label="Remove item">✕</button>
              )}
            </div>
          ))}
        </div>

        {canEdit && (
          <button onClick={() => setItems([...items, { name: "", amount: 0 }])} className="text-indigo-800 text-sm mt-3 underline">
            + Add item
          </button>
        )}

        <div className="flex justify-between items-center border-t mt-4 pt-3">
          <span className="font-semibold">Total</span>
          <span className="font-bold text-indigo-900">{cedi(total)}</span>
        </div>

        {canEdit && (
          <>
            <label className="flex items-center gap-2 text-sm mt-4">
              <input type="checkbox" checked={applyAll} onChange={e => setApplyAll(e.target.checked)} />
              Apply these fees to all classes
            </label>
            <button onClick={save} disabled={saving} className="w-full bg-indigo-900 text-white py-2 rounded-lg mt-3 disabled:opacity-50">
              {saving ? "Saving..." : "Save Fees"}
            </button>
          </>
        )}
        {message && <p className="text-sm mt-3 text-gray-700">{message}</p>}
      </div>

      <div className="bg-white rounded-xl shadow p-4">
        <h2 className="font-semibold text-lg mb-3">All classes</h2>
        <table className="w-full text-sm">
          <tbody>
            {CLASSES.map(c => (
              <tr key={c} className="border-b">
                <td className="py-2">
                  <button onClick={() => changeClass(c)} className={`hover:underline ${c === cls ? "font-semibold text-indigo-900" : ""}`}>{c}</button>
                </td>
                <td className="py-2 text-right">{structures[c] ? cedi(structures[c].total) : <span className="text-gray-400">Not set</span>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function PaymentsList({
  payments, canVoid, actorUid, actorName, onReceipt, onChanged,
}: {
  payments: Payment[]; canVoid: boolean; actorUid: string; actorName?: string;
  onReceipt: (p: Payment) => void; onChanged: () => Promise<void>;
}) {
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [method, setMethod] = useState("All");
  const [voidingId, setVoidingId] = useState<string | null>(null);
  const [error, setError] = useState("");

  const list = payments.filter(p =>
    (!from || p.date >= from) && (!to || p.date <= to) && (method === "All" || p.method === method)
  );
  const total = list.filter(p => !p.voided).reduce((t, p) => t + p.amount, 0);

  const voidPayment = async (p: Payment) => {
    const reason = prompt(`Void receipt ${p.receiptNo} (${cedi(p.amount)})? Enter a reason:`);
    if (!reason?.trim()) return;
    const voidReason = reason.trim();
    if (voidReason.length > 500) {
      setError("The void reason must be 500 characters or fewer.");
      return;
    }
    setVoidingId(p.id);
    setError("");
    try {
      const batch = writeBatch(db);
      batch.update(doc(db, "payments", p.id), { voided: true, voidReason, voidedAt: new Date().toISOString() });
      addAuditLogToBatch(batch, {
        actorUid,
        actorName,
        action: "payment.voided",
        entity: "payment",
        entityId: p.id,
        changes: { receiptNo: p.receiptNo, amount: p.amount, voidReason },
      });
      await batch.commit();
      await onChanged();
    } catch (error) {
      setError(error instanceof Error ? `Could not void this payment: ${error.message}` : "Could not void this payment.");
    } finally {
      setVoidingId(null);
    }
  };

  return (
    <div className="bg-white rounded-xl shadow p-4">
      <div className="flex flex-wrap gap-2 items-end mb-4">
        <div>
          <label className="block text-xs text-gray-600 mb-1">From</label>
          <input type="date" value={from} onChange={e => setFrom(e.target.value)} className="border rounded-lg px-3 py-2" />
        </div>
        <div>
          <label className="block text-xs text-gray-600 mb-1">To</label>
          <input type="date" value={to} onChange={e => setTo(e.target.value)} className="border rounded-lg px-3 py-2" />
        </div>
        <div>
          <label className="block text-xs text-gray-600 mb-1">Method</label>
          <select value={method} onChange={e => setMethod(e.target.value)} className="border rounded-lg px-3 py-2">
            <option>All</option>
            {METHODS.map(m => <option key={m}>{m}</option>)}
          </select>
        </div>
        <div className="ml-auto text-right">
          <p className="text-xs text-gray-500">Total collected (shown)</p>
          <p className="font-bold text-green-700">{cedi(total)}</p>
        </div>
      </div>

      {error && <p className="mb-3 rounded bg-red-50 p-2 text-sm text-red-800" role="alert">{error}</p>}
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="text-left text-gray-600 border-b">
              <th className="py-2 pr-2">Date</th>
              <th className="py-2 pr-2">Receipt</th>
              <th className="py-2 pr-2">Student</th>
              <th className="py-2 pr-2">Method</th>
              <th className="py-2 pr-2 text-right">Amount</th>
              <th className="py-2 pr-2">Recorded by</th>
              <th className="py-2"></th>
            </tr>
          </thead>
          <tbody>
            {list.length === 0 && <tr><td colSpan={7} className="py-6 text-center text-gray-500">No payments found</td></tr>}
            {list.map(p => (
              <tr key={p.id} className={`border-b ${p.voided ? "text-gray-400" : ""}`}>
                <td className="py-2 pr-2 whitespace-nowrap">{p.date}</td>
                <td className="py-2 pr-2 whitespace-nowrap">{p.receiptNo}</td>
                <td className="py-2 pr-2">{p.studentName}<p className="text-xs text-gray-500">{p.class}</p></td>
                <td className="py-2 pr-2">{p.method}{p.reference ? <p className="text-xs text-gray-500">{p.reference}</p> : null}</td>
                <td className={`py-2 pr-2 text-right whitespace-nowrap ${p.voided ? "line-through" : ""}`}>{cedi(p.amount)}</td>
                <td className="py-2 pr-2 text-xs">{p.recordedByName || "—"}</td>
                <td className="py-2 text-right whitespace-nowrap space-x-1">
                  {p.voided ? (
                    <span className="text-xs" title={p.voidReason}>Voided</span>
                  ) : (
                    <>
                      <button onClick={() => onReceipt(p)} className="bg-gray-100 text-gray-700 px-2 py-1 rounded text-xs">Receipt</button>
                      {canVoid && <button onClick={() => voidPayment(p)} disabled={voidingId === p.id} className="bg-red-50 text-red-700 px-2 py-1 rounded text-xs disabled:opacity-50">{voidingId === p.id ? "Voiding..." : "Void"}</button>}
                    </>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50 print:static print:bg-transparent print:p-0">
      <div className="bg-white text-gray-900 rounded-xl shadow-xl w-full max-w-md max-h-[90vh] overflow-y-auto print:shadow-none print:max-h-none">
        <div className="flex justify-between items-center p-4 border-b print:hidden">
          <h3 className="font-semibold">{title}</h3>
          <button onClick={onClose} className="text-gray-500 text-xl leading-none" aria-label="Close">×</button>
        </div>
        <div className="p-4">{children}</div>
      </div>
    </div>
  );
}

function PaymentModal({
  row, year, term, recordedBy, recordedByName, onClose, onSaved,
}: {
  row: FeeRow; year: string; term: string; recordedBy: string; recordedByName: string;
  onClose: () => void; onSaved: (p: Payment, balanceAfter: number) => Promise<void>;
}) {
  const s = row.student;
  const [amount, setAmount] = useState(row.balance > 0 ? String(row.balance) : "");
  const [method, setMethod] = useState("Cash");
  const [reference, setReference] = useState("");
  const [paidBy, setPaidBy] = useState(s.guardianName || "");
  const [date, setDate] = useState(today());
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const value = normalizePositiveGhsAmount(amount);
    if (value === null) {
      setError("Enter an amount greater than zero.");
      return;
    }
    if (method !== "Cash" && !reference.trim()) {
      setError("Enter the transaction or slip reference for non-cash payments.");
      return;
    }
    if (!isValidPaymentDate(date)) {
      setError("Enter a real payment date that is not in the future.");
      return;
    }
    setSaving(true);
    setError("");
    try {
      const data = {
        schoolId: SCHOOL.id,
        receiptNo: makeReceiptNo(),
        studentId: s.id,
        studentName: s.name || "",
        admissionNumber: s.admissionNumber || "",
        class: s.class || "",
        year,
        term,
        amount: value,
        method,
        reference: reference.trim(),
        paidBy: paidBy.trim(),
        note: note.trim(),
        date,
        recordedBy,
        recordedByName,
        createdAt: new Date().toISOString(),
        voided: false,
      };
      const ref = doc(collection(db, "payments"));
      const batch = writeBatch(db);
      batch.set(ref, data);
      addAuditLogToBatch(batch, {
        actorUid: recordedBy,
        actorName: recordedByName,
        action: "payment.recorded",
        entity: "payment",
        entityId: ref.id,
        changes: { studentId: s.id, studentName: s.name, amount: value, method, date, term, year },
      });
      await batch.commit();
      await onSaved({ id: ref.id, ...data }, row.balance - value);
    } catch (err) {
      console.error(err);
      setError(err instanceof Error ? `Could not save payment: ${err.message}` : "Could not save the payment. Check your connection and try again.");
      setSaving(false);
    }
  };

  return (
    <Modal title="Record Payment" onClose={onClose}>
      <div className="bg-gray-50 rounded-lg p-3 mb-4 text-sm">
        <p className="font-semibold">{s.name}</p>
        <p className="text-gray-600">{s.class} • {s.admissionNumber || "—"}</p>
        <p className="mt-1">Balance: <span className="font-semibold text-red-700">{cedi(row.balance)}</span></p>
      </div>
      {error && <div className="bg-red-50 text-red-700 text-sm p-2 rounded mb-3">{error}</div>}
      <form onSubmit={submit} className="space-y-3">
        <Field label="Amount (GH₵)">
          <input type="number" min="0.01" step="0.01" required value={amount} onChange={e => setAmount(e.target.value)} className="w-full border rounded-lg px-3 py-2" />
        </Field>
        <Field label="Payment method">
          <select value={method} onChange={e => setMethod(e.target.value)} className="w-full border rounded-lg px-3 py-2">
            {METHODS.map(m => <option key={m}>{m}</option>)}
          </select>
        </Field>
        {method !== "Cash" && (
          <Field label={method === "Mobile Money" ? "MoMo transaction ID" : "Slip / cheque number"}>
            <input value={reference} onChange={e => setReference(e.target.value)} className="w-full border rounded-lg px-3 py-2" />
          </Field>
        )}
        <Field label="Paid by">
          <input value={paidBy} onChange={e => setPaidBy(e.target.value)} placeholder="Parent / guardian name" className="w-full border rounded-lg px-3 py-2" />
        </Field>
        <Field label="Date">
          <input type="date" required value={date} max={today()} onChange={e => setDate(e.target.value)} className="w-full border rounded-lg px-3 py-2" />
        </Field>
        <Field label="Note (optional)">
          <input value={note} onChange={e => setNote(e.target.value)} className="w-full border rounded-lg px-3 py-2" />
        </Field>
        <button type="submit" disabled={saving} className="w-full bg-green-600 text-white py-2 rounded-lg font-semibold disabled:opacity-50">
          {saving ? "Saving..." : "Save & Print Receipt"}
        </button>
      </form>
    </Modal>
  );
}

function AdjustModal({
  row, year, term, actorUid, actorName, onClose, onSaved,
}: {
  row: FeeRow; year: string; term: string; actorUid: string; actorName?: string;
  onClose: () => void; onSaved: () => Promise<void>;
}) {
  const s = row.student;
  const [arrears, setArrears] = useState(String(row.arrears || 0));
  const [discount, setDiscount] = useState(String(row.discount || 0));
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const a = normalizeGhsAmount(arrears);
    const d = normalizeGhsAmount(discount);
    if (a === null || d === null) {
      setError("Arrears and discounts must be finite, non-negative amounts.");
      return;
    }
    setSaving(true);
    try {
      const id = `${year.replace("/", "-")}_${term.replace(" ", "")}_${s.id}`;
      const batch = writeBatch(db);
      batch.set(doc(db, "studentFees", id), {
        schoolId: SCHOOL.id, studentId: s.id, year, term, arrears: a, discount: d, note: note.trim(), updatedAt: new Date().toISOString(),
      });
      addAuditLogToBatch(batch, {
        actorUid,
        actorName,
        action: "student_fee.adjusted",
        entity: "student_fee",
        entityId: id,
        changes: { studentId: s.id, year, term, arrears: a, discount: d, note: note.trim() },
      });
      await batch.commit();
      await onSaved();
    } catch (err) {
      console.error(err);
      setError(err instanceof Error ? `Could not save fee adjustment: ${err.message}` : "Could not save fee adjustment. Check your connection and try again.");
      setSaving(false);
    }
  };

  return (
    <Modal title="Arrears & Discount" onClose={onClose}>
      <p className="text-sm mb-1 font-semibold">{s.name} • {s.class}</p>
      <p className="text-sm text-gray-600 mb-4">Term fees: {cedi(row.base)}</p>
      {error && <div className="bg-red-50 text-red-700 text-sm p-2 rounded mb-3">{error}</div>}
      <form onSubmit={submit} className="space-y-3">
        <Field label="Arrears from previous terms (GH₵)">
          <input type="number" min="0" step="0.01" value={arrears} onChange={e => setArrears(e.target.value)} className="w-full border rounded-lg px-3 py-2" />
        </Field>
        <Field label="Discount / scholarship (GH₵)">
          <input type="number" min="0" step="0.01" value={discount} onChange={e => setDiscount(e.target.value)} className="w-full border rounded-lg px-3 py-2" />
        </Field>
        <Field label="Reason (optional)">
          <input value={note} onChange={e => setNote(e.target.value)} placeholder="e.g. Sibling discount, staff child" className="w-full border rounded-lg px-3 py-2" />
        </Field>
        <button type="submit" disabled={saving} className="w-full bg-indigo-900 text-white py-2 rounded-lg disabled:opacity-50">
          {saving ? "Saving..." : "Save"}
        </button>
      </form>
    </Modal>
  );
}

function StatementModal({
  row, payments, year, term, onClose,
}: {
  row: FeeRow; payments: Payment[]; year: string; term: string; onClose: () => void;
}) {
  const printStatement = () => {
    document.body.classList.add("printing-receipt");
    const done = () => {
      document.body.classList.remove("printing-receipt");
      window.removeEventListener("afterprint", done);
    };
    window.addEventListener("afterprint", done);
    window.print();
  };
  return (
    <Modal title="Student Fee Statement" onClose={onClose}>
      <div className="receipt-print text-sm">
        <div className="border-b-2 border-indigo-900 pb-3 mb-3 text-center">
          <img src={SCHOOL.logo} alt="" className="mx-auto mb-1 h-16 w-16" />
          <p className="font-bold uppercase text-indigo-950">{SCHOOL.name}</p>
          <p className="text-xs text-gray-700">{SCHOOL.location}</p>
          <p className="mt-2 font-semibold">FEE STATEMENT</p>
          <p className="text-xs text-gray-700">{term}, {year}</p>
        </div>
        <Line label="Student" value={row.student.name} />
        <Line label="Admission No." value={row.student.admissionNumber || "—"} />
        <Line label="Class" value={row.student.class} />
        <Line label="Guardian" value={row.student.guardianName || "—"} />
        <Line label="Guardian Phone" value={row.student.guardianPhone || "—"} />
        <div className="my-3 border-t border-b py-2">
          <Line label="Fees due" value={cedi(row.due)} />
          <Line label="Payments" value={cedi(row.paid)} />
          <Line label="Balance" value={row.balance < 0 ? `${cedi(-row.balance)} credit` : cedi(row.balance)} />
        </div>
        <p className="mb-2 font-semibold">Payment history</p>
        {payments.length === 0 ? (
          <p className="text-gray-500">No payments recorded.</p>
        ) : (
          <table className="w-full text-xs">
            <thead><tr className="border-b text-left"><th className="py-1">Date</th><th>Receipt</th><th className="text-right">Amount</th></tr></thead>
            <tbody>
              {payments.map((payment) => (
                <tr key={payment.id} className="border-b">
                  <td className="py-1">{payment.date}</td>
                  <td>{payment.receiptNo}</td>
                  <td className="text-right">{cedi(payment.amount)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        <button onClick={printStatement} className="mt-4 w-full rounded-lg bg-indigo-900 py-2 font-semibold text-white print:hidden">
          Print / Save Statement
        </button>
      </div>
    </Modal>
  );
}

function ReceiptModal({ payment: p, balance, onClose }: { payment: Payment; balance?: number; onClose: () => void }) {
  return (
    <Modal title="Payment Receipt" onClose={onClose}>
      <div id="receipt" className="receipt-print text-sm">
        <div className="text-center border-b-2 border-indigo-900 pb-3 mb-3">
          <img src={SCHOOL.logo} alt="" className="w-16 h-16 mx-auto mb-1" />
          <p className="font-bold text-indigo-950 uppercase">{SCHOOL.name}</p>
          <p className="text-xs text-gray-700">{SCHOOL.location}</p>
          <p className="text-xs text-gray-700">Tel: {SCHOOL.phones.join(" / ")}</p>
          <p className="text-xs text-gray-700">{SCHOOL.email}</p>
          <p className="font-semibold mt-2 tracking-wide">OFFICIAL RECEIPT</p>
        </div>
        <Line label="Receipt No." value={p.receiptNo} />
        <Line label="Date" value={p.date} />
        <Line label="Student" value={p.studentName} />
        <Line label="Admission No." value={p.admissionNumber || "—"} />
        <Line label="Class" value={p.class} />
        <Line label="Period" value={`${p.term}, ${p.year}`} />
        <Line label="Paid by" value={p.paidBy || "—"} />
        <Line label="Method" value={`${p.method}${p.reference ? ` (${p.reference})` : ""}`} />
        {p.note ? <Line label="Note" value={p.note} /> : null}
        <div className="flex justify-between items-center bg-indigo-50 rounded p-2 my-3">
          <span className="font-semibold">Amount Paid</span>
          <span className="font-bold text-lg">{cedi(p.amount)}</span>
        </div>
        {typeof balance === "number" && (
          <Line label="Balance remaining" value={balance < 0 ? `${cedi(-balance)} credit` : cedi(balance)} />
        )}
        <Line label="Received by" value={p.recordedByName || "—"} />
        <div className="flex justify-between mt-8 text-xs">
          <div className="text-center"><div className="border-b border-gray-800 w-32 mb-1" />Bursar / Accounts</div>
          <div className="text-center"><div className="border-b border-gray-800 w-32 mb-1" />Parent / Guardian</div>
        </div>
        <p className="text-center text-xs italic text-orange-600 mt-4">{SCHOOL.motto}</p>
      </div>
      <div className="flex gap-2 mt-4 print:hidden">
        <button onClick={printReceipt} className="flex-1 bg-indigo-900 text-white py-2 rounded-lg">Print Receipt</button>
        <button onClick={onClose} className="flex-1 bg-gray-200 text-gray-800 py-2 rounded-lg">Close</button>
      </div>
    </Modal>
  );
}

function Line({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between gap-4 py-1 border-b border-dashed border-gray-200">
      <span className="text-gray-600">{label}</span>
      <span className="font-medium text-right">{value}</span>
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <label className="block text-xs font-medium text-gray-600 mb-1">{label}</label>
      {children}
    </div>
  );
}

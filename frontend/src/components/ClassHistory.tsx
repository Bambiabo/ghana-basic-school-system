"use client";

import { useEffect, useState } from "react";
import { collection, getDocs, query, where } from "firebase/firestore";
import { db } from "@/lib/firebase";

type Hist = { year?: string; fromClass?: string; toClass?: string; outcome?: string };

export default function ClassHistory({ studentId }: { studentId: string }) {
  const [rows, setRows] = useState<Hist[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    getDocs(query(collection(db, "classHistory"), where("studentId", "==", studentId)))
      .then((snap) => {
        if (!active) return;
        setRows(snap.docs.map((d) => d.data() as Hist).sort((a, b) => (b.year || "").localeCompare(a.year || "")));
      })
      .catch(() => undefined)
      .finally(() => active && setLoading(false));
    return () => {
      active = false;
    };
  }, [studentId]);

  if (loading) return null;
  return (
    <section className="mt-5 text-sm">
      <h3 className="mb-2 font-semibold">Class history</h3>
      {rows.length === 0 ? (
        <p className="text-gray-500">No year-end moves recorded yet.</p>
      ) : (
        <ul className="divide-y rounded-lg border">
          {rows.map((r, i) => (
            <li key={(r.year || "") + i} className="flex justify-between gap-2 px-3 py-1.5">
              <span>{r.year}</span>
              <span>{r.fromClass}{r.toClass && r.toClass !== r.fromClass ? " \u2192 " + r.toClass : ""}</span>
              <span className="font-medium">{r.outcome}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

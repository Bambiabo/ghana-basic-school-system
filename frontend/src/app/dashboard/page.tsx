"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { clearSession, getSessionUser, getToken, type SessionUser } from "@/lib/api";

const cards = [
  { title: "Students", description: "Student records and enrolment", href: "/students", icon: "ST" },
  { title: "Teachers & Staff", description: "Staff access and approvals", href: "/admin", icon: "TS" },
  { title: "Classes", description: "Class groups and enrolments", href: "/students", icon: "CL" },
  { title: "Attendance", description: "Daily attendance register", href: "/attendance", icon: "AT" },
  { title: "Scores & Assessments", description: "30/70 class and exam scores", href: "/scores", icon: "SC" },
  { title: "Terminal Reports", description: "Generate professional reports", href: "/reports", icon: "RP" },
  { title: "Fees Management", description: "Structures, assignments and balances", href: "/fees", icon: "FM", adminOnly: true },
  { title: "Payment Records", description: "Receipts and payment history", href: "/fees", icon: "PR", adminOnly: true },
];

export default function DashboardPage() {
  const [user] = useState<SessionUser | null>(() => getSessionUser());
  const router = useRouter();

  useEffect(() => {
    if (!getToken()) {
      router.replace("/login");
      return;
    }
  }, [router]);

  function logout() {
    clearSession();
    router.push("/login");
  }

  if (!user) return <main className="loading-state">Loading workspace...</main>;

  return (
    <main className="app-shell">
      <aside className="sidebar">
        <div className="school-brand"><div className="brand-mark">GB</div><div><strong>Ghana Basic</strong><span>School System</span></div></div>
        <nav aria-label="Main navigation">
          <Link className="nav-link active" href="/dashboard">Overview</Link>
          <Link className="nav-link" href="/students">Students</Link>
          <Link className="nav-link" href="/attendance">Attendance</Link>
          <Link className="nav-link" href="/scores">Scores</Link>
          <Link className="nav-link" href="/reports">Terminal Reports</Link>
          {(user.role === "Admin" || user.role === "School Admin" || user.role === "Head/Proprietor" || user.role === "Accountant") && <Link className="nav-link" href="/fees">Fees Management</Link>}
          {(user.role === "Admin" || user.role === "School Admin" || user.role === "Head/Proprietor") && <Link className="nav-link" href="/admin">Administration</Link>}
          {user.platformAdmin && <Link className="nav-link" href="/platform">Platform Admin</Link>}
        </nav>
        <button className="button button-quiet" onClick={logout}>Sign out</button>
      </aside>
      <section className="workspace">
        <header className="workspace-header">
          <div><p className="eyebrow">School workspace</p><h1>Administrator Dashboard</h1></div>
          <div className="user-chip"><span>{user.name.charAt(0).toUpperCase()}</span><div><strong>{user.name}</strong><small>{user.role}</small></div></div>
        </header>
        <div className="metric-grid">
          <article className="metric-card"><span>Academic period</span><strong>2026 / 2027</strong><small>Current academic year</small></article>
          <article className="metric-card"><span>Current term</span><strong>Term 1</strong><small>Academic schedule</small></article>
          <article className="metric-card"><span>Role access</span><strong>{user.role}</strong><small>Authorized workspace</small></article>
        </div>
        <section>
          <div className="section-heading"><div><p className="eyebrow">Quick access</p><h2>School operations</h2></div></div>
          <div className="dashboard-grid">
            {cards.filter((card) => !card.adminOnly || user.role === "Admin" || user.role === "School Admin" || user.role === "Head/Proprietor" || user.role === "Accountant").map((card) => (
              <Link className="dashboard-card" key={card.title} href={card.href}>
                <div className="card-icon" aria-hidden="true">{card.icon}</div>
                <div><h3>{card.title}</h3><p>{card.description}</p></div>
                <span className="card-arrow" aria-hidden="true">→</span>
              </Link>
            ))}
          </div>
        </section>
      </section>
    </main>
  );
}

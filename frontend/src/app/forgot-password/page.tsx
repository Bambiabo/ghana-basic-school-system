"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { api } from "@/lib/api";

export default function ForgotPasswordPage() {
  const [step, setStep] = useState<1 | 2>(1);
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const router = useRouter();

  async function sendCode(event: React.FormEvent) {
    event.preventDefault();
    setLoading(true);
    setError("");
    try {
      await api("/api/forgot-password", {
        method: "POST",
        body: JSON.stringify({ email })
      });
      setStep(2);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not send reset code");
    } finally {
      setLoading(false);
    }
  }

  async function resetPassword(event: React.FormEvent) {
    event.preventDefault();
    setLoading(true);
    setError("");
    try {
      await api("/api/reset-password", {
        method: "POST",
        body: JSON.stringify({ email, code, newPassword })
      });
      router.push("/login");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Password reset failed");
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="auth-page">
      <div className="auth-card">
        <div className="brand-lockup">
          <div className="brand-mark" aria-hidden="true">GB</div>
          <div><p className="eyebrow">Ghana Basic School</p><h1>Reset password</h1></div>
        </div>
        {error && <div className="alert alert-error" role="alert">{error}</div>}
        {step === 1 ? (
          <form onSubmit={sendCode} className="form-stack">
            <label>Email address<input type="email" required value={email} onChange={(event) => setEmail(event.target.value)} placeholder="name@school.edu.gh" /></label>
            <button className="button button-primary" type="submit" disabled={loading}>{loading ? "Sending..." : "Send reset code"}</button>
          </form>
        ) : (
          <form onSubmit={resetPassword} className="form-stack">
            <p className="form-help">Enter the code sent to <strong>{email}</strong>.</p>
            <label>Reset code<input inputMode="numeric" pattern="[0-9]{6}" maxLength={6} required value={code} onChange={(event) => setCode(event.target.value.replace(/\D/g, ""))} placeholder="000000" /></label>
            <label>New password<input type="password" minLength={10} required value={newPassword} onChange={(event) => setNewPassword(event.target.value)} placeholder="Strong password" /></label>
            <button className="button button-primary" type="submit" disabled={loading}>{loading ? "Resetting..." : "Reset password"}</button>
          </form>
        )}
        <p className="auth-links"><Link href="/login">Back to sign in</Link></p>
      </div>
    </main>
  );
}

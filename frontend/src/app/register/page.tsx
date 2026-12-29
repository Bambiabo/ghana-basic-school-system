"use client";

import { useState } from "react";
import Link from "next/link";
import { api } from "@/lib/api";

export default function RegisterPage() {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [step, setStep] = useState<1 | 2>(1);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [loading, setLoading] = useState(false);

  async function sendCode(event: React.FormEvent) {
    event.preventDefault();
    setLoading(true);
    setError("");
    try {
      await api("/api/send-verification", {
        method: "POST",
        body: JSON.stringify({ name, email })
      });
      setStep(2);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not send verification code");
    } finally {
      setLoading(false);
    }
  }

  async function register(event: React.FormEvent) {
    event.preventDefault();
    setLoading(true);
    setError("");
    setSuccess("");
    try {
      const result = await api<{ status: string }>("/api/verify-and-register", {
        method: "POST",
        body: JSON.stringify({ name, email, password, code, role: "Teacher" })
      });
      setSuccess(
        result.status === "approved"
          ? "Account created. You can now sign in."
          : "Account created. An administrator must approve it before sign-in."
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Registration failed");
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="auth-page">
      <div className="auth-card">
        <div className="brand-lockup">
          <div className="brand-mark" aria-hidden="true">GB</div>
          <div>
            <p className="eyebrow">Ghana Basic School</p>
            <h1>Create account</h1>
          </div>
        </div>
        {error && <div className="alert alert-error" role="alert">{error}</div>}
        {success && <div className="alert alert-success" role="status">{success}</div>}
        {success ? (
          <Link className="button button-primary" href="/login">Go to sign in</Link>
        ) : step === 1 ? (
          <form onSubmit={sendCode} className="form-stack">
            <label>
              Full name
              <input required value={name} onChange={(event) => setName(event.target.value)} placeholder="Enter your full name" />
            </label>
            <label>
              Email address
              <input type="email" required value={email} onChange={(event) => setEmail(event.target.value)} placeholder="name@school.edu.gh" />
            </label>
            <button className="button button-primary" type="submit" disabled={loading}>
              {loading ? "Sending code..." : "Send verification code"}
            </button>
          </form>
        ) : (
          <form onSubmit={register} className="form-stack">
            <p className="form-help">Enter the 6-digit code sent to <strong>{email}</strong>.</p>
            <label>
              Verification code
              <input inputMode="numeric" pattern="[0-9]{6}" maxLength={6} required value={code} onChange={(event) => setCode(event.target.value.replace(/\D/g, ""))} placeholder="000000" />
            </label>
            <label>
              Password
              <input type="password" minLength={10} required value={password} onChange={(event) => setPassword(event.target.value)} placeholder="Strong password" />
            </label>
            <p className="form-help">Use 10+ characters with uppercase, lowercase, number and symbol.</p>
            <button className="button button-primary" type="submit" disabled={loading}>
              {loading ? "Creating account..." : "Create account"}
            </button>
          </form>
        )}
        <p className="auth-links"><Link href="/login">Already have an account? Sign in</Link></p>
      </div>
    </main>
  );
}

"use client";

import { useState } from "react";
import Link from "next/link";
import { api } from "@/lib/api";

export default function RegisterPage() {
  const [adminName, setAdminName] = useState("");
  const [schoolName, setSchoolName] = useState("");
  const [schoolType, setSchoolType] = useState("Basic");
  const [region, setRegion] = useState("");
  const [district, setDistrict] = useState("");
  const [phone, setPhone] = useState("");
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
        body: JSON.stringify({ name: adminName, email })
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
      const result = await api<{ status: string }>("/api/register-school", {
        method: "POST",
        body: JSON.stringify({ schoolName, schoolType, region, district, phone, adminName, email, password, code })
      });
      setSuccess(
        result.status === "approved"
          ? "School and administrator account created. You can now sign in."
          : "School and administrator account created."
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
              School name
              <input required value={schoolName} onChange={(event) => setSchoolName(event.target.value)} placeholder="Vibrant Educational Complex" />
              </label>
              <label>
              School type
              <select value={schoolType} onChange={(event)=>setSchoolType(event.target.value)}>
                <option>Nursery / KG</option><option>Basic</option><option>Basic and JHS</option>
              </select>
              </label>
              <label>
              Region
              <input required value={region} onChange={(event)=>setRegion(event.target.value)} placeholder="e.g. Greater Accra" />
              </label>
              <label>
              District
              <input required value={district} onChange={(event)=>setDistrict(event.target.value)} placeholder="District" />
              </label>
              <label>
              Administrator name
              <input required value={adminName} onChange={(event) => setAdminName(event.target.value)} placeholder="Enter the administrator's full name" />
            </label>
            <label>
              Email address
              <input type="email" required value={email} onChange={(event) => setEmail(event.target.value)} placeholder="name@school.edu.gh" />
            </label>
            <label>
              School phone
              <input type="tel" value={phone} onChange={(event)=>setPhone(event.target.value)} placeholder="+233..." />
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

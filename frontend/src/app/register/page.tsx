"use client";

import { useState } from "react";
import Link from "next/link";
import { SCHOOL } from "@/lib/school";
import { api } from "@/lib/api";

export default function RegisterPage() {
  const [name, setName] = useState("");
  const [schoolName, setSchoolName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [success, setSuccess] = useState(false);
  const [codeSent, setCodeSent] = useState(false);

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError("");

    try {
      await api("/api/register-school", {
        method: "POST",
        body: JSON.stringify({
          schoolName: schoolName.trim(),
          adminName: name.trim(),
          email: email.trim(),
          password,
          code: code.trim(),
          schoolType: "Basic",
        }),
      });
      setSuccess(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Registration failed. Please try again.");
    } finally {
      setLoading(false);
    }
  };

  const sendCode = async () => {
    setError("");
    try {
      await api("/api/send-verification", {
        method: "POST",
        body: JSON.stringify({ email: email.trim(), name: name.trim() }),
      });
      setCodeSent(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not send a verification code.");
    }
  };

  if (success) {
    return (
      <div className="min-h-screen bg-indigo-900 flex items-center justify-center p-4">
        <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md p-8 text-center">
          <div className="text-5xl mb-4">✅</div>
          <h2 className="text-xl font-bold mb-2">Account Created</h2>
          <p className="text-gray-600 mb-4">Your school and administrator account are ready. You can now log in.</p>
          <Link href="/login" className="bg-indigo-800 text-white px-6 py-2 rounded-lg inline-block">
            Go to Login
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-indigo-900 flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md p-8">
        <div className="text-center mb-8">
          <img src={SCHOOL.logo} alt={`${SCHOOL.name} crest`} className="w-24 h-24 mx-auto mb-3" />
          <h1 className="text-2xl font-bold text-gray-800">Create Account</h1>
          <p className="text-gray-500 mt-1">{SCHOOL.name}</p>
        </div>

        {error && (
          <div className="bg-red-50 text-red-600 text-sm p-3 rounded-lg mb-4">
            {error}
          </div>
        )}

        <form onSubmit={handleRegister} className="space-y-5">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Full Name</label>
            <input type="text" required value={name} onChange={(e) => setName(e.target.value)} className="w-full border rounded-lg px-4 py-3" placeholder="Your full name" />
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">School Name</label>
            <input type="text" required value={schoolName} onChange={(e) => setSchoolName(e.target.value)} className="w-full border rounded-lg px-4 py-3" placeholder="School name" />
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Email</label>
            <input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} className="w-full border rounded-lg px-4 py-3" placeholder="your@email.com" />
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Password</label>
            <input type="password" required value={password} onChange={(e) => setPassword(e.target.value)} className="w-full border rounded-lg px-4 py-3" placeholder="••••••••" />
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">6-digit verification code</label>
            <input type="text" inputMode="numeric" pattern="[0-9]{6}" required value={code} onChange={(e) => setCode(e.target.value)} className="w-full border rounded-lg px-4 py-3" placeholder="000000" />
            <button type="button" onClick={sendCode} disabled={!email.trim()} className="mt-2 text-sm font-semibold text-indigo-800 disabled:text-gray-400">
              {codeSent ? "Send a new code" : "Send verification code"}
            </button>
          </div>
          <button type="submit" disabled={loading} className="w-full bg-indigo-800 text-white font-semibold py-3 rounded-lg hover:bg-indigo-900 disabled:opacity-50">
            {loading ? "Creating Account..." : "Create Account"}
          </button>
        </form>

        <p className="text-center text-sm text-gray-600 mt-6">
          Already have an account? <Link href="/login" className="text-indigo-800 hover:underline">Login</Link>
        </p>
      </div>
    </div>
  );
}
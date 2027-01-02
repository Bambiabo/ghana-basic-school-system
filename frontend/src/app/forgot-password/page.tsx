"use client";

import { useState } from "react";
import Link from "next/link";
import { SCHOOL } from "@/lib/school";
import { api } from "@/lib/api";

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const [error, setError] = useState("");
  const [sent, setSent] = useState(false);
  const [loading, setLoading] = useState(false);
  const [code, setCode] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [resetComplete, setResetComplete] = useState(false);

  const sendReset = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      await api("/api/forgot-password", { method:"POST", body:JSON.stringify({ email:email.trim() }) });
      setSent(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not send the reset code.");
    } finally {
      setLoading(false);
    }
  };

  const completeReset = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError("");
    try {
      await api("/api/reset-password", {
        method: "POST",
        body: JSON.stringify({ email: email.trim(), code: code.trim(), newPassword }),
      });
      setResetComplete(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not reset the password.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-indigo-900 to-indigo-950 flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl shadow-2xl p-8 w-full max-w-md">
        <div className="text-center mb-6">
          <img src={SCHOOL.logo} alt={`${SCHOOL.name} crest`} className="w-24 h-24 mx-auto mb-3" />
          <h1 className="text-2xl font-bold text-gray-800">Reset Password</h1>
          <p className="text-gray-500 mt-1">{SCHOOL.name}</p>
        </div>

        {resetComplete ? (
          <div className="text-center">
            <p className="text-green-700 mb-6">Password reset successfully.</p>
            <Link href="/login" className="bg-indigo-800 text-white px-6 py-2 rounded-lg inline-block">Go to Login</Link>
          </div>
        ) : sent ? (
          <div className="text-center">
            {error && <div className="bg-red-50 text-red-600 text-sm p-3 rounded-lg mb-4">{error}</div>}
            <p className="text-gray-700 mb-4">Enter the 6-digit code and choose a strong new password.</p>
            <form onSubmit={completeReset} className="space-y-4 text-left">
              <input aria-label="Reset code" type="text" inputMode="numeric" pattern="[0-9]{6}" required value={code} onChange={(e) => setCode(e.target.value)} className="w-full border rounded-lg px-4 py-3" placeholder="6-digit code" />
              <input aria-label="New password" type="password" required value={newPassword} onChange={(e) => setNewPassword(e.target.value)} className="w-full border rounded-lg px-4 py-3" placeholder="New password" />
              <button type="submit" disabled={loading} className="w-full bg-indigo-800 text-white font-semibold py-3 rounded-lg disabled:opacity-50">{loading ? "Resetting..." : "Reset Password"}</button>
            </form>
          </div>
        ) : (
          <>
            {error && <div className="bg-red-50 text-red-600 text-sm p-3 rounded-lg mb-4">{error}</div>}
            <form onSubmit={sendReset} className="space-y-5">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Email</label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full border rounded-lg px-4 py-3"
                  placeholder="your@email.com"
                />
              </div>
              <button
                type="submit"
                disabled={loading}
                className="w-full bg-indigo-800 text-white font-semibold py-3 rounded-lg hover:bg-indigo-900 disabled:opacity-50"
              >
                {loading ? "Sending..." : "Send Reset Link"}
              </button>
            </form>
            <p className="text-center text-sm text-gray-600 mt-6">
              <Link href="/login" className="text-indigo-800 hover:underline">Back to Login</Link>
            </p>
          </>
        )}
      </div>
    </div>
  );
}

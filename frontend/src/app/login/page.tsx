"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { SCHOOL } from "@/lib/school";
import { signInWithEmailAndPassword, signOut } from "firebase/auth";
import { getUserProfile } from "@/lib/useAuthGuard";
import { auth } from "@/lib/firebase";

export default function LoginPage() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState(() =>
    typeof window !== "undefined" && new URLSearchParams(window.location.search).get("status") === "pending"
      ? "Your account is waiting for approval by the school admin."
      : ""
  );
  const [loading, setLoading] = useState(false);
  const router = useRouter();

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError("");
    try {
      const cred = await signInWithEmailAndPassword(auth, email.trim(), password);
      const profile = await getUserProfile(cred.user);
      if (!profile) {
        await signOut(auth);
        setError("No staff profile found for this account. Please contact the school admin.");
        return;
      }
      if (profile.status === "revoked") {
        await signOut(auth);
        setError("Your access has been revoked. Please contact the school admin.");
        return;
      }
      if (profile.status !== "approved") {
        await signOut(auth);
        setError("Your account is waiting for approval by the school admin.");
        return;
      }
      router.push("/dashboard");
    } catch (err: unknown) {
      const code = typeof err === "object" && err !== null && "code" in err ? String(err.code) : "";
      if (["auth/invalid-credential", "auth/wrong-password", "auth/user-not-found", "auth/invalid-email"].includes(code)) {
        setError("Incorrect email or password.");
      } else if (code === "auth/too-many-requests") {
        setError("Too many attempts. Please wait a few minutes and try again.");
      } else if (code === "auth/network-request-failed") {
        setError("Network error. Check your internet connection.");
      } else {
        setError("Login failed. Please try again.");
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-indigo-900 flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md p-8">
        <div className="text-center mb-8">
          <img src={SCHOOL.logo} alt={`${SCHOOL.name} crest`} className="w-24 h-24 mx-auto mb-3" />
          <h1 className="text-2xl font-bold text-gray-800">{SCHOOL.name}</h1>
          <p className="text-gray-500 mt-1">{SCHOOL.location}</p>
          <p className="text-xs italic text-orange-600 mt-1">{SCHOOL.motto}</p>
        </div>

        {error && (
          <div className="bg-red-50 text-red-600 text-sm p-3 rounded-lg mb-4">
            {error}
          </div>
        )}

        <form onSubmit={handleLogin} className="space-y-5">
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
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Password</label>
            <input
              type="password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full border rounded-lg px-4 py-3"
              placeholder="••••••••"
            />
          </div>
          <button
            type="submit"
            disabled={loading}
            className="w-full bg-indigo-800 text-white font-semibold py-3 rounded-lg hover:bg-indigo-900 disabled:opacity-50"
          >
            {loading ? "Logging in..." : "Login"}
          </button>
        </form>

        <p className="text-center text-sm text-gray-600 mt-6">
          <Link href="/forgot-password" className="text-indigo-800 hover:underline">Forgot Password?</Link>
        </p>
        <p className="text-center text-sm text-gray-600 mt-2">
          Don&apos;t have an account? <Link href="/register" className="text-indigo-800 hover:underline">Register</Link>
        </p>
      </div>
    </div>
  );
}
export const API_URL =
  process.env.NEXT_PUBLIC_API_URL || "https://ghana-basic-school-system.onrender.com";

export type SessionUser = {
  id: number;
  name: string;
  email: string;
  role: "Admin" | "Teacher" | "School Admin" | "Head/Proprietor" | "Accountant" | "Parent";
  schoolId?: string | null;
  platformAdmin?: boolean;
};

export function getToken() {
  if (typeof window === "undefined") return null;
  return window.localStorage.getItem("school_token");
}

export function getSessionUser(): SessionUser | null {
  if (typeof window === "undefined") return null;
  const value = window.localStorage.getItem("school_user");
  try {
    return value ? JSON.parse(value) : null;
  } catch {
    return null;
  }
}

export function saveSession(token: string, user: SessionUser) {
  window.localStorage.setItem("school_token", token);
  window.localStorage.setItem("school_user", JSON.stringify(user));
}

export function clearSession() {
  window.localStorage.removeItem("school_token");
  window.localStorage.removeItem("school_user");
}

export async function api<T = unknown>(
  path: string,
  options: RequestInit = {}
): Promise<T> {
  const token = getToken();
  const headers = new Headers(options.headers || {});
  if (!headers.has("Content-Type") && options.body) {
    headers.set("Content-Type", "application/json");
  }
  if (token) headers.set("Authorization", `Bearer ${token}`);

  const response = await fetch(`${API_URL}${path}`, { ...options, headers });
  let data: unknown = null;
  try {
    data = await response.json();
  } catch {
    data = null;
  }
  if (!response.ok) {
    const message =
      data && typeof data === "object" && "error" in data
        ? String((data as { error: unknown }).error)
        : "The request could not be completed";
    throw new Error(message);
  }
  return data as T;
}

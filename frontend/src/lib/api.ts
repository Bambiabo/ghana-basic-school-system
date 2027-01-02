export const API_URL = process.env.NEXT_PUBLIC_API_URL || "";

export type SessionUser = {
  id: number;
  name: string;
  email: string;
  role: "Admin" | "Teacher" | "School Admin" | "Head/Proprietor" | "Accountant" | "Parent";
  schoolId?: string | null;
  platformAdmin?: boolean;
};

export function getToken() {
  return null;
}

export function getSessionUser(): SessionUser | null {
  return null;
}

export function saveSession(token: string, user: SessionUser) {
  void token;
  void user;
}

export function clearSession() {
  // Session cookie is cleared by POST /api/logout.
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

  const response = await fetch(`${API_URL}${path}`, { ...options, headers, credentials: "include" });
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

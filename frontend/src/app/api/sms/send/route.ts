import { NextResponse } from "next/server";

const SMS_URL = "https://sms.arkesel.com/api/v2/sms/send";

function tokenUid(token: string): string | null {
  try {
    const payload = JSON.parse(Buffer.from(token.split(".")[1], "base64url").toString("utf8"));
    return typeof payload.user_id === "string" ? payload.user_id : null;
  } catch {
    return null;
  }
}

function fail(error: string, status: number) {
  return NextResponse.json({ error }, { status });
}

export async function POST(request: Request) {
  const projectId = process.env.FIREBASE_PROJECT_ID || "ghana-basic-school-3f56b";
  const apiKey = process.env.ARKESEL_API_KEY;
  const sender = process.env.ARKESEL_SENDER_ID;
  if (!apiKey || !sender) return fail("SMS is not configured on the server.", 500);

  const token = (request.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
  const uid = token ? tokenUid(token) : null;
  if (!uid) return fail("Please sign in again.", 401);

  const profileRes = await fetch(
    `https://firestore.googleapis.com/v1/projects/${projectId}/databases/(default)/documents/users/${uid}`,
    { headers: { Authorization: `Bearer ${token}` }, cache: "no-store" }
  );
  if (!profileRes.ok) return fail("Not allowed.", 403);
  const profile = await profileRes.json();
  const role = profile.fields?.role?.stringValue;
  const status = profile.fields?.status?.stringValue;
  if (role !== "admin" || status !== "approved") return fail("Only admins can send SMS.", 403);

  let body: { message?: unknown; recipients?: unknown };
  try {
    body = await request.json();
  } catch {
    return fail("Invalid request.", 400);
  }
  const message = typeof body.message === "string" ? body.message.trim() : "";
  if (!message || message.length > 640) return fail("Message must be 1 to 640 characters.", 400);
  if (!Array.isArray(body.recipients)) return fail("No recipients.", 400);
  const recipients = [...new Set(body.recipients.filter((r): r is string => typeof r === "string" && /^\+233\d{9}$/.test(r)))];
  if (recipients.length === 0 || recipients.length > 1000) return fail("Recipients must be between 1 and 1000 valid numbers.", 400);

  const sandbox = process.env.ARKESEL_SANDBOX === "true";
  const res = await fetch(SMS_URL, {
    method: "POST",
    headers: { "api-key": apiKey, "Content-Type": "application/json" },
    body: JSON.stringify({ sender, message, recipients: recipients.map((r) => r.slice(1)), sandbox }),
    cache: "no-store",
  });
  const result = await res.json().catch(() => null);
  if (!res.ok || result?.status !== "success") {
    return fail(typeof result?.message === "string" ? result.message : "The SMS provider rejected the request.", 502);
  }
  const data: Array<{ id?: string }> = Array.isArray(result.data) ? result.data : [];
  const accepted = data.filter((item) => item.id).length;
  return NextResponse.json({ ok: true, sandbox, requested: recipients.length, accepted });
}
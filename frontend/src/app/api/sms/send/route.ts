import { NextRequest, NextResponse } from "next/server";
import { applicationDefault, cert, getApps, initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { getFirestore, FieldValue } from "firebase-admin/firestore";
import { normalizeGhanaPhone } from "@/lib/phone";
import { validateSmsRequestBody } from "@/lib/sms-validation.mjs";

const SCHOOL_ID = "vibrant-educational-complex";
const PROVIDER_TIMEOUT_MS = 15_000;

function getAdminApp() {
  if (getApps().length > 0) return getApps()[0];
  const projectId = process.env.FIREBASE_ADMIN_PROJECT_ID || process.env.FIREBASE_PROJECT_ID;
  const clientEmail = process.env.FIREBASE_ADMIN_CLIENT_EMAIL;
  const privateKey = process.env.FIREBASE_ADMIN_PRIVATE_KEY?.replace(/\\n/g, "\n");
  const credential = clientEmail && privateKey
    ? cert({ projectId: projectId || undefined, clientEmail, privateKey })
    : applicationDefault();
  return initializeApp({ credential, projectId: projectId || undefined });
}

function isFirebaseAuthError(error: unknown): boolean {
  return typeof error === "object"
    && error !== null
    && "code" in error
    && typeof error.code === "string"
    && error.code.startsWith("auth/");
}

export async function POST(request: NextRequest) {
  try {
    const authorization = request.headers.get("authorization") || "";
    const token = authorization.startsWith("Bearer ") ? authorization.slice(7) : "";
    if (!token) return NextResponse.json({ error: "Authentication required" }, { status: 401 });

    const app = getAdminApp();
    let decoded;
    try {
      decoded = await getAuth(app).verifyIdToken(token);
    } catch (error) {
      if (isFirebaseAuthError(error)) return NextResponse.json({ error: "Invalid or expired sign-in" }, { status: 401 });
      throw error;
    }
    const db = getFirestore(app);
    const profile = await db.collection("users").doc(decoded.uid).get();
    if (!profile.exists) return NextResponse.json({ error: "Staff profile not found" }, { status: 403 });
    const profileData = profile.data();
    if (profileData?.schoolId !== SCHOOL_ID
      || profileData.status !== "approved"
      || profileData.role !== "admin") {
      return NextResponse.json({ error: "Administrator access required" }, { status: 403 });
    }

    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return NextResponse.json({ error: "Request body must be valid JSON" }, { status: 400 });
    }
    const validation = validateSmsRequestBody(body);
    if ("error" in validation) return NextResponse.json({ error: validation.error }, { status: 400 });

    const normalizedRecipients = [...new Set(validation.recipients
      .map((recipient: unknown) => typeof recipient === "string" ? normalizeGhanaPhone(recipient) : null)
      .filter((recipient: string | null): recipient is string => Boolean(recipient)))];
    if (normalizedRecipients.length === 0) {
      return NextResponse.json({ error: "No valid Ghana phone numbers were provided" }, { status: 400 });
    }

    const apiKey = process.env.ARKESEL_API_KEY;
    let arkeselUrl: URL;
    try {
      arkeselUrl = new URL(process.env.ARKESEL_API_URL || "https://sms.arkesel.com/api/v2/sms/send");
    } catch {
      return NextResponse.json({ error: "SMS provider URL is invalid" }, { status: 503 });
    }
    if (arkeselUrl.protocol !== "https:" || arkeselUrl.username || arkeselUrl.password) {
      return NextResponse.json({ error: "SMS provider URL must use HTTPS" }, { status: 503 });
    }
    const logRef = db.collection("smsLogs").doc();
    const logBase = {
      schoolId: SCHOOL_ID,
      mode: validation.mode,
      recipientCount: normalizedRecipients.length,
      recipients: normalizedRecipients,
      message: validation.message,
      sentBy: decoded.uid,
      senderName: decoded.name || decoded.email || "",
      createdAt: FieldValue.serverTimestamp(),
    };
    if (!apiKey) {
      await logRef.set({
        ...logBase,
        status: "failed",
        error: "SMS service is not configured",
      });
      return NextResponse.json({ error: "SMS service is not configured" }, { status: 503 });
    }

    await logRef.set({ ...logBase, status: "sending" });
    let providerResponse: Response;
    try {
      providerResponse = await fetch(arkeselUrl, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "api-key": apiKey,
        },
        body: JSON.stringify({
          sender: process.env.ARKESEL_SENDER_ID || "School",
          message: validation.message,
          recipients: normalizedRecipients,
        }),
        signal: AbortSignal.timeout(PROVIDER_TIMEOUT_MS),
      });
    } catch (error) {
      const timedOut = error instanceof Error && error.name === "TimeoutError";
      try {
        await logRef.update({
          status: "unknown",
          error: timedOut ? "Provider request timed out" : "Provider connection failed",
          completedAt: FieldValue.serverTimestamp(),
        });
      } catch (logError) {
        console.error("Could not update SMS attempt log", logRef.id, logError instanceof Error ? logError.name : "unknown error");
      }
      return NextResponse.json({
        error: "Delivery status is unknown. Check recent SMS logs before retrying.",
      }, { status: timedOut ? 504 : 502 });
    }

    const success = providerResponse.ok;
    let logRecorded = true;
    try {
      await logRef.update({
        status: success ? "sent" : "failed",
        providerStatus: providerResponse.status,
        completedAt: FieldValue.serverTimestamp(),
        ...(!success ? { error: "SMS provider rejected the request" } : {}),
      });
    } catch (error) {
      logRecorded = false;
      console.error("SMS provider returned but the attempt log could not be updated", logRef.id, error instanceof Error ? error.name : "unknown error");
    }
    if (!success) return NextResponse.json({ error: "The SMS provider rejected the message" }, { status: 502 });
    return NextResponse.json({
      status: "sent",
      recipientCount: normalizedRecipients.length,
      logRecorded,
    });
  } catch (error) {
    console.error("SMS send failed", error instanceof Error ? error.name : "unknown error");
    return NextResponse.json({ error: "SMS could not be sent" }, { status: 500 });
  }
}

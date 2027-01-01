import { NextRequest, NextResponse } from "next/server";
import { applicationDefault, cert, getApps, initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { getFirestore, FieldValue } from "firebase-admin/firestore";
import { normalizeGhanaPhone } from "@/lib/phone";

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

export async function POST(request: NextRequest) {
  try {
    const authorization = request.headers.get("authorization") || "";
    const token = authorization.startsWith("Bearer ") ? authorization.slice(7) : "";
    if (!token) return NextResponse.json({ error: "Authentication required" }, { status: 401 });

    const app = getAdminApp();
    const decoded = await getAuth(app).verifyIdToken(token);
    const db = getFirestore(app);
    const profile = await db.collection("users").doc(decoded.uid).get();
    if (!profile.exists) return NextResponse.json({ error: "Staff profile not found" }, { status: 403 });
    const profileData = profile.data();
    if (profileData?.schoolId !== "vibrant-educational-complex"
      || profileData.status !== "approved"
      || profileData.role !== "admin") {
      return NextResponse.json({ error: "Administrator access required" }, { status: 403 });
    }

    const body = await request.json();
    const recipients = Array.isArray(body.recipients) ? body.recipients : [];
    const message = typeof body.message === "string" ? body.message.trim() : "";
    const mode = typeof body.mode === "string" ? body.mode.slice(0, 50) : "announcement";
    if (!message) return NextResponse.json({ error: "A message is required" }, { status: 400 });
    if (message.length > 1600) return NextResponse.json({ error: "Message is too long" }, { status: 400 });

    const normalizedRecipients = [...new Set(recipients
      .map((recipient: unknown) => typeof recipient === "string" ? normalizeGhanaPhone(recipient) : null)
      .filter((recipient: string | null): recipient is string => Boolean(recipient)))];
    if (normalizedRecipients.length === 0) {
      return NextResponse.json({ error: "No valid Ghana phone numbers were provided" }, { status: 400 });
    }
    if (normalizedRecipients.length > 500) {
      return NextResponse.json({ error: "Send in batches of 500 recipients or fewer" }, { status: 400 });
    }

    const apiKey = process.env.ARKESEL_API_KEY;
    if (!apiKey) {
      await db.collection("smsLogs").add({
        schoolId: "vibrant-educational-complex",
        mode,
        status: "failed",
        recipientCount: normalizedRecipients.length,
        recipients: normalizedRecipients,
        message,
        sentBy: decoded.uid,
        senderName: decoded.name || decoded.email || "",
        createdAt: FieldValue.serverTimestamp(),
        error: "ARKESEL_API_KEY is not configured",
      });
      return NextResponse.json({ error: "SMS service is not configured" }, { status: 503 });
    }

    const arkeselUrl = process.env.ARKESEL_API_URL || "https://sms.arkesel.com/api/v2/sms/send";
    const arkeselResponse = await fetch(arkeselUrl, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "api-key": apiKey,
      },
      body: JSON.stringify({
        sender: process.env.ARKESEL_SENDER_ID || "School",
        message,
        recipients: normalizedRecipients,
      }),
    });
    const providerPayload = await arkeselResponse.json().catch(() => null);
    const success = arkeselResponse.ok;
    await db.collection("smsLogs").add({
      schoolId: "vibrant-educational-complex",
      mode,
      status: success ? "sent" : "failed",
      recipientCount: normalizedRecipients.length,
      recipients: normalizedRecipients,
      message,
      sentBy: decoded.uid,
      senderName: decoded.name || decoded.email || "",
      createdAt: FieldValue.serverTimestamp(),
      providerStatus: arkeselResponse.status,
      providerResponse: providerPayload,
    });
    if (!success) {
      return NextResponse.json({ error: "The SMS provider rejected the message" }, { status: 502 });
    }
    return NextResponse.json({
      status: "sent",
      recipientCount: normalizedRecipients.length,
    });
  } catch (error) {
    if (error instanceof Error && error.message.includes("auth")) {
      return NextResponse.json({ error: "Invalid or expired sign-in" }, { status: 401 });
    }
    console.error("SMS send failed");
    return NextResponse.json({ error: "SMS could not be sent" }, { status: 500 });
  }
}

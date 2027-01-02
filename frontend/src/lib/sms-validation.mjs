const SMS_MODES = new Set(["announcement", "absence", "fee_reminder"]);

export function validateSmsRequestBody(body) {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return { error: "A JSON object is required" };
  }

  const message = typeof body.message === "string" ? body.message.trim() : "";
  const mode = typeof body.mode === "string" ? body.mode : "announcement";
  const recipients = Array.isArray(body.recipients) ? body.recipients : [];
  if (!message) return { error: "A message is required" };
  if (message.length > 1600) return { error: "Message is too long" };
  if (!SMS_MODES.has(mode)) return { error: "Invalid SMS message type" };
  if (recipients.length > 500) return { error: "Send in batches of 500 recipients or fewer" };
  return { message, mode, recipients };
}

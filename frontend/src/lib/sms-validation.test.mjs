import test from "node:test";
import assert from "node:assert/strict";
import { validateSmsRequestBody } from "./sms-validation.mjs";

test("validates SMS message content, type, and batch size", () => {
  assert.deepEqual(validateSmsRequestBody({ message: "  Hello  ", recipients: ["+233201234567"] }), {
    message: "Hello",
    mode: "announcement",
    recipients: ["+233201234567"],
  });
  assert.equal(validateSmsRequestBody([]).error, "A JSON object is required");
  assert.equal(validateSmsRequestBody({ message: " ", recipients: [] }).error, "A message is required");
  assert.equal(validateSmsRequestBody({ message: "Hi", mode: "other" }).error, "Invalid SMS message type");
  assert.equal(validateSmsRequestBody({ message: "Hi", recipients: Array(501).fill("x") }).error, "Send in batches of 500 recipients or fewer");
});

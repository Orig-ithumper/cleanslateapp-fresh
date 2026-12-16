import assert from "node:assert/strict";
import test from "node:test";
import { errorSummary } from "./error-summary.ts";

test("logs the error name, code, and status only", () => {
  const err = Object.assign(new Error("SSN 9087 was rejected for Ada"), {
    name: "APIResponseError",
    code: "validation_error",
    status: 400,
  });
  const summary = errorSummary(err);
  assert.equal(summary, "APIResponseError code=validation_error status=400");
  assert.equal(summary.includes("9087"), false);
  assert.equal(summary.includes("Ada"), false);
});

test("reads a Stripe statusCode and drops a long code", () => {
  const summary = errorSummary({
    name: "StripeError",
    code: "customer email ada@example.com",
    statusCode: 402,
    message: "last4 9087",
  });
  assert.equal(summary, "Error status=402");
  assert.equal(summary.includes("9087"), false);
  assert.equal(summary.includes("ada@example.com"), false);
});

test("omits a numeric code that could be customer data", () => {
  const summary = errorSummary(
    Object.assign(new Error("last4 9087"), { name: "APIResponseError", code: "9087", status: 400 })
  );
  assert.equal(summary, "APIResponseError status=400");
  assert.equal(summary.includes("9087"), false);
});

test("uses a generic name when the thrown value has no safe name", () => {
  assert.equal(errorSummary("signature data:image/png;base64,SECRET"), "Error");
  assert.equal(errorSummary(null), "Error");
});

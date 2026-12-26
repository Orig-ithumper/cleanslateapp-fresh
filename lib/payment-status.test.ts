import assert from "node:assert/strict";
import test from "node:test";
import { paymentStatusIsSettled, paymentStatusIsWaived } from "./payment-status.ts";

test("Paid and Waived are settled; Pending is not", () => {
  assert.equal(paymentStatusIsSettled("Paid"), true);
  assert.equal(paymentStatusIsSettled("Waived"), true);
  assert.equal(paymentStatusIsSettled("Pending"), false);
  assert.equal(paymentStatusIsSettled(""), false);
  assert.equal(paymentStatusIsWaived("Waived"), true);
  assert.equal(paymentStatusIsWaived("Paid"), false);
});

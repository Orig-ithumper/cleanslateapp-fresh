import assert from "node:assert/strict";
import test from "node:test";
import {
  PAYMENT_LINK_TTL_MS,
  createPaymentLinkToken,
  paymentPageUrl,
  verifyPaymentLinkToken,
} from "./payment-link.ts";

const RECORD_ID = "aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee";

test("a signed payment token round-trips and rejects tampering", () => {
  process.env.PAYMENT_LINK_SECRET = "test-payment-link-secret";
  const now = 1_700_000_000_000;
  const token = createPaymentLinkToken(RECORD_ID, now);
  assert.ok(token);
  const verified = verifyPaymentLinkToken(token!, now + 1000);
  assert.deepEqual(verified, {
    recordId: RECORD_ID,
    exp: now + PAYMENT_LINK_TTL_MS,
  });

  const tampered = `${token!.slice(0, -2)}aa`;
  assert.equal(verifyPaymentLinkToken(tampered, now + 1000), null);
  assert.equal(verifyPaymentLinkToken(token!, now + PAYMENT_LINK_TTL_MS + 1), null);
  assert.equal(
    paymentPageUrl("https://apply.my-clean-slate.com", token!),
    `https://apply.my-clean-slate.com/pay?token=${encodeURIComponent(token!)}`
  );
});

test("payment tokens are not issued without a signing secret", () => {
  delete process.env.PAYMENT_LINK_SECRET;
  assert.equal(createPaymentLinkToken(RECORD_ID), null);
});

test("founder lookup can read an expired payment token when the signature matches", async () => {
  const { paymentLinkRecordId } = await import("./payment-link.ts");
  process.env.PAYMENT_LINK_SECRET = "test-payment-link-secret";
  const now = 1_700_000_000_000;
  const token = createPaymentLinkToken(RECORD_ID, now, 1000);
  assert.ok(token);
  assert.equal(verifyPaymentLinkToken(token!, now + 1001), null);
  assert.equal(paymentLinkRecordId(token!, { allowExpired: true, now: now + 1001 }), RECORD_ID);
  assert.equal(paymentLinkRecordId(`${token}x`, { allowExpired: true, now: now + 1001 }), null);
});

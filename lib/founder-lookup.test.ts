import assert from "node:assert/strict";
import test from "node:test";
import { parseFounderLookupQuery } from "./founder-lookup.ts";
import { createPaymentLinkToken, paymentPageUrl } from "./payment-link.ts";

const RECORD_ID = "aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee";

test("lookup accepts a trimmed intake ID, undashed ID, or email", () => {
  assert.deepEqual(parseFounderLookupQuery(`  ${RECORD_ID}  `), {
    kind: "recordId",
    recordId: RECORD_ID,
  });
  assert.deepEqual(parseFounderLookupQuery("aaaaaaaabbbb4ccc8dddeeeeeeeeeeee"), {
    kind: "recordId",
    recordId: RECORD_ID,
  });
  assert.deepEqual(parseFounderLookupQuery("  Ada@Example.COM "), {
    kind: "email",
    email: "ada@example.com",
  });
});

test("lookup accepts a personal payment URL, including an expired token", () => {
  process.env.PAYMENT_LINK_SECRET = "test-payment-link-secret";
  const now = 1_700_000_000_000;
  const token = createPaymentLinkToken(RECORD_ID, now, 1000);
  assert.ok(token);
  const url = paymentPageUrl("https://apply.my-clean-slate.com", token!);
  assert.deepEqual(parseFounderLookupQuery(`  ${url}  `), {
    kind: "recordId",
    recordId: RECORD_ID,
  });
  assert.deepEqual(parseFounderLookupQuery(`/pay?token=${encodeURIComponent(token!)}`), {
    kind: "recordId",
    recordId: RECORD_ID,
  });
});

test("lookup rejects empty or unreadable input", () => {
  assert.equal(parseFounderLookupQuery("   ").kind, "invalid");
  assert.equal(parseFounderLookupQuery("not-a-case").kind, "invalid");
});

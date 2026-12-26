import assert from "node:assert/strict";
import test from "node:test";
import { formatUsdFromCents } from "./catalog.ts";
import { paymentConfirmationEmail } from "./email/Payment-Confirmation.ts";

const base = {
  customerFirstName: "Ada",
  customerName: "Ada Lopez",
  customerEmail: "ada@example.com",
  orderId: "cs_test_123",
  serviceType: "Expungement",
  county: "Alameda",
  caseNumber: "CR-123",
  paymentDate: "December 26, 2026",
  estimatedCourtFilingFee: "$120.00",
  siteUrl: "https://apply.my-clean-slate.com",
};

test("confirmation email shows the amount actually charged", () => {
  const html = paymentConfirmationEmail({
    ...base,
    serviceFee: formatUsdFromCents(19900),
  });
  assert.match(html, /Service Fee Paid/);
  assert.match(html, /\$199\.00/);
});

test("confirmation email shows $0.00 when a 100% off promo waived the fee", () => {
  const html = paymentConfirmationEmail({
    ...base,
    serviceFee: formatUsdFromCents(0),
  });
  assert.match(html, /Service Fee Paid/);
  assert.match(html, /\$0\.00/);
  assert.equal(html.includes("$199.00"), false);
});

test("confirmation email shows the partial-discount amount charged", () => {
  const html = paymentConfirmationEmail({
    ...base,
    serviceFee: formatUsdFromCents(14900),
  });
  assert.match(html, /\$149\.00/);
  assert.equal(html.includes("$199.00"), false);
});

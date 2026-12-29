import assert from "node:assert/strict";
import test from "node:test";
import { serviceFeeCents } from "./catalog.ts";
import {
  chargedAmountCents,
  checkoutPaymentIsSettled,
  taxAmountCents,
  validateCheckoutPayment,
} from "./stripe-checkout.ts";

const EXPUNGEMENT_CENTS = serviceFeeCents("Expungement");
assert.equal(EXPUNGEMENT_CENTS, 19900);

function session(
  overrides: Record<string, unknown> = {}
): Parameters<typeof validateCheckoutPayment>[0] {
  return {
    mode: "payment",
    payment_status: "paid",
    currency: "usd",
    amount_subtotal: 19900,
    amount_total: 19900,
    total_details: { amount_discount: 0, amount_shipping: 0, amount_tax: 0 },
    ...overrides,
  };
}

test("full-price checkout is accepted", () => {
  const result = validateCheckoutPayment(session(), 19900);
  assert.equal(result.ok, true);
  if (result.ok) {
    assert.equal(result.chargedCents, 19900);
    assert.equal(result.subtotalCents, 19900);
    assert.equal(result.discountCents, 0);
    assert.equal(result.taxCents, 0);
  }
});

test("full-price checkout still works when amount_subtotal is absent", () => {
  const result = validateCheckoutPayment(
    session({ amount_subtotal: null, total_details: null }),
    19900
  );
  assert.equal(result.ok, true);
  if (result.ok) assert.equal(result.chargedCents, 19900);
});

test("partial discount promo code is accepted when Stripe records the discount", () => {
  const result = validateCheckoutPayment(
    session({
      amount_total: 14900,
      total_details: { amount_discount: 5000, amount_shipping: 0, amount_tax: 0 },
    }),
    19900
  );
  assert.equal(result.ok, true);
  if (result.ok) {
    assert.equal(result.chargedCents, 14900);
    assert.equal(result.discountCents, 5000);
  }
});

test("100% off promo code with no_payment_required and $0 total is accepted", () => {
  const result = validateCheckoutPayment(
    session({
      payment_status: "no_payment_required",
      amount_total: 0,
      total_details: { amount_discount: 19900, amount_shipping: 0, amount_tax: 0 },
    }),
    19900
  );
  assert.equal(result.ok, true);
  if (result.ok) {
    assert.equal(result.chargedCents, 0);
    assert.equal(result.discountCents, 19900);
  }
  assert.equal(chargedAmountCents({ amount_total: 0 }), 0);
});

test("100% off promo code reported as paid with $0 total is accepted", () => {
  const result = validateCheckoutPayment(
    session({
      payment_status: "paid",
      amount_total: 0,
      total_details: { amount_discount: 19900 },
    }),
    19900
  );
  assert.equal(result.ok, true);
  if (result.ok) assert.equal(result.chargedCents, 0);
});

test("unpaid sessions are rejected", () => {
  const result = validateCheckoutPayment(session({ payment_status: "unpaid" }), 19900);
  assert.equal(result.ok, false);
  if (!result.ok) assert.equal(result.kind, "unsettled");
  assert.equal(checkoutPaymentIsSettled("unpaid"), false);
});

test("tampered total without a matching Stripe discount is rejected", () => {
  const result = validateCheckoutPayment(
    session({
      amount_total: 100,
      total_details: { amount_discount: 0 },
    }),
    19900
  );
  assert.equal(result.ok, false);
  if (!result.ok) assert.equal(result.kind, "mismatch");
});

test("tampered subtotal that does not match the catalog fee is rejected", () => {
  const result = validateCheckoutPayment(
    session({
      amount_subtotal: 100,
      amount_total: 100,
    }),
    19900
  );
  assert.equal(result.ok, false);
  if (!result.ok) assert.equal(result.kind, "mismatch");
});

test("wrong currency is rejected", () => {
  const result = validateCheckoutPayment(session({ currency: "eur" }), 19900);
  assert.equal(result.ok, false);
  if (!result.ok) assert.equal(result.kind, "mismatch");
});

test("discount larger than the recorded reduction is rejected", () => {
  const result = validateCheckoutPayment(
    session({
      amount_total: 19900,
      total_details: { amount_discount: 19900 },
    }),
    19900
  );
  assert.equal(result.ok, false);
  if (!result.ok) assert.equal(result.kind, "mismatch");
});

test("no_payment_required with a leftover charge is rejected", () => {
  const result = validateCheckoutPayment(
    session({
      payment_status: "no_payment_required",
      amount_total: 19900,
    }),
    19900
  );
  assert.equal(result.ok, false);
  if (!result.ok) assert.equal(result.kind, "mismatch");
});

test("exclusive California sales tax is added on top of the catalog fee", () => {
  const result = validateCheckoutPayment(
    session({
      amount_total: 21641,
      total_details: { amount_discount: 0, amount_shipping: 0, amount_tax: 1741 },
    }),
    19900
  );
  assert.equal(result.ok, true);
  if (result.ok) {
    assert.equal(result.subtotalCents, 19900);
    assert.equal(result.discountCents, 0);
    assert.equal(result.taxCents, 1741);
    assert.equal(result.chargedCents, 21641);
  }
  assert.equal(
    taxAmountCents({ total_details: { amount_tax: 1741 } }),
    1741
  );
  assert.equal(chargedAmountCents({ amount_total: 21641 }), 21641);
});

test("exclusive tax still applies after a partial promotion-code discount", () => {
  const result = validateCheckoutPayment(
    session({
      amount_total: 16204,
      total_details: { amount_discount: 5000, amount_shipping: 0, amount_tax: 1304 },
    }),
    19900
  );
  assert.equal(result.ok, true);
  if (result.ok) {
    assert.equal(result.chargedCents, 16204);
    assert.equal(result.discountCents, 5000);
    assert.equal(result.taxCents, 1304);
  }
});

test("100% off promo code with automatic tax still settles at $0.00", () => {
  const result = validateCheckoutPayment(
    session({
      payment_status: "no_payment_required",
      amount_total: 0,
      total_details: { amount_discount: 19900, amount_shipping: 0, amount_tax: 0 },
    }),
    19900
  );
  assert.equal(result.ok, true);
  if (result.ok) {
    assert.equal(result.chargedCents, 0);
    assert.equal(result.discountCents, 19900);
    assert.equal(result.taxCents, 0);
  }
  assert.equal(chargedAmountCents({ amount_total: 0 }), 0);
  assert.equal(taxAmountCents({ total_details: { amount_tax: 0 } }), 0);
});

test("tax that does not explain the charged total is rejected", () => {
  const result = validateCheckoutPayment(
    session({
      amount_total: 19900,
      total_details: { amount_discount: 0, amount_shipping: 0, amount_tax: 1741 },
    }),
    19900
  );
  assert.equal(result.ok, false);
  if (!result.ok) assert.equal(result.kind, "mismatch");
});

test("shipping on a service-fee checkout is still rejected", () => {
  const result = validateCheckoutPayment(
    session({
      amount_total: 20400,
      total_details: { amount_discount: 0, amount_shipping: 500, amount_tax: 0 },
    }),
    19900
  );
  assert.equal(result.ok, false);
  if (!result.ok) assert.equal(result.kind, "mismatch");
});

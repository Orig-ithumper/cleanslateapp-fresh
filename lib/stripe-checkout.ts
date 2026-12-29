/**
 * Stripe Checkout settlement rules for CleanSlate service fees.
 *
 * Promotion codes (including 100% off) change amount_total, so the webhook
 * must not require amount_total === catalog fee. The catalog fee is still
 * enforced on the pre-discount subtotal, and any reduction must match
 * Stripe's recorded discount.
 *
 * Exclusive Stripe Tax adds total_details.amount_tax on top of that
 * discounted subtotal. amount_total is the amount actually charged,
 * including tax. A 100% off code still settles at $0.00 with $0.00 tax.
 */

export type CheckoutAmountFields = {
  payment_status?: string | null;
  mode?: string | null;
  currency?: string | null;
  amount_total?: number | null;
  amount_subtotal?: number | null;
  total_details?: {
    amount_discount?: number | null;
    amount_shipping?: number | null;
    amount_tax?: number | null;
  } | null;
};

export type CheckoutValidationResult =
  | {
      ok: true;
      chargedCents: number;
      subtotalCents: number;
      discountCents: number;
      taxCents: number;
    }
  | { ok: false; kind: "unsettled" | "mismatch"; message: string };

const SETTLED_PAYMENT_STATUSES = new Set(["paid", "no_payment_required"]);

function isNonNegativeInt(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= 0;
}

export function checkoutPaymentIsSettled(paymentStatus: string | null | undefined): boolean {
  return typeof paymentStatus === "string" && SETTLED_PAYMENT_STATUSES.has(paymentStatus);
}

export function chargedAmountCents(session: CheckoutAmountFields): number {
  return isNonNegativeInt(session.amount_total) ? session.amount_total : 0;
}

export function taxAmountCents(session: CheckoutAmountFields): number {
  const tax = session.total_details?.amount_tax;
  return isNonNegativeInt(tax) ? tax : 0;
}

/**
 * Accept a completed Checkout Session only when:
 * - mode is payment
 * - payment_status is paid or no_payment_required (never unpaid)
 * - currency is usd
 * - pre-discount subtotal matches the catalog service fee
 * - exclusive tax, if present, is added on top of the discounted subtotal
 * - amount_total equals subtotal minus discount plus tax
 */
export function validateCheckoutPayment(
  session: CheckoutAmountFields,
  expectedCents: number
): CheckoutValidationResult {
  if (session.mode !== "payment") {
    return {
      ok: false,
      kind: "unsettled",
      message: `mode=${session.mode ?? "missing"}`,
    };
  }

  const status = session.payment_status ?? "";
  if (status === "unpaid" || !checkoutPaymentIsSettled(status)) {
    return {
      ok: false,
      kind: "unsettled",
      message: `payment_status=${status || "missing"}`,
    };
  }

  if (session.currency !== "usd") {
    return {
      ok: false,
      kind: "mismatch",
      message: `currency=${session.currency ?? "missing"}`,
    };
  }

  if (!isNonNegativeInt(expectedCents) || expectedCents <= 0) {
    return {
      ok: false,
      kind: "mismatch",
      message: "expected catalog fee is missing",
    };
  }

  if (!isNonNegativeInt(session.amount_total)) {
    return {
      ok: false,
      kind: "mismatch",
      message: "amount_total is missing",
    };
  }

  const total = session.amount_total;
  const subtotal = isNonNegativeInt(session.amount_subtotal)
    ? session.amount_subtotal
    : total;

  if (subtotal !== expectedCents) {
    return {
      ok: false,
      kind: "mismatch",
      message: `subtotal ${subtotal} does not match catalog fee ${expectedCents}`,
    };
  }

  const discountRaw = session.total_details?.amount_discount;
  const discount = discountRaw == null ? 0 : discountRaw;
  if (!isNonNegativeInt(discount)) {
    return {
      ok: false,
      kind: "mismatch",
      message: "amount_discount is invalid",
    };
  }

  const shipping = session.total_details?.amount_shipping ?? 0;
  const tax = session.total_details?.amount_tax ?? 0;
  if (!isNonNegativeInt(shipping) || !isNonNegativeInt(tax)) {
    return {
      ok: false,
      kind: "mismatch",
      message: "shipping or tax is invalid",
    };
  }
  if (shipping !== 0) {
    return {
      ok: false,
      kind: "mismatch",
      message: "unexpected shipping on a service-fee checkout",
    };
  }

  if (subtotal - discount + tax !== total) {
    return {
      ok: false,
      kind: "mismatch",
      message: `discount ${discount} and tax ${tax} do not explain subtotal ${subtotal} to total ${total}`,
    };
  }

  if (status === "no_payment_required" && total !== 0) {
    return {
      ok: false,
      kind: "mismatch",
      message: "no_payment_required session still has a charge",
    };
  }

  return {
    ok: true,
    chargedCents: total,
    subtotalCents: subtotal,
    discountCents: discount,
    taxCents: tax,
  };
}

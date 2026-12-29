import assert from "node:assert/strict";
import test from "node:test";
import { CALIFORNIA_SALES_TAX_NOTE } from "./catalog.ts";
import {
  SERVICE_FEE_SAAS_TAX_CODE,
  californiaSalesTaxNote,
  serviceFeeCheckoutSessionParams,
  stripeAutomaticTaxEnabled,
} from "./stripe-tax.ts";

const baseInput = {
  email: "ada@example.com",
  serviceType: "Expungement",
  unitAmountCents: 19900,
  notionRecordId: "aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee",
  successUrl: "https://apply.my-clean-slate.com/confirmation?id=aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee",
  cancelUrl: "https://apply.my-clean-slate.com/pay?token=test-token",
};

test("automatic tax stays off unless STRIPE_AUTOMATIC_TAX is true", () => {
  assert.equal(stripeAutomaticTaxEnabled(undefined), false);
  assert.equal(stripeAutomaticTaxEnabled(""), false);
  assert.equal(stripeAutomaticTaxEnabled("false"), false);
  assert.equal(stripeAutomaticTaxEnabled("TRUE"), false);
  assert.equal(stripeAutomaticTaxEnabled("1"), false);
  assert.equal(stripeAutomaticTaxEnabled("true"), true);
  assert.equal(stripeAutomaticTaxEnabled(" true "), true);
  assert.equal(californiaSalesTaxNote(false), null);
  assert.equal(californiaSalesTaxNote(true), CALIFORNIA_SALES_TAX_NOTE);
});

test("flag off keeps the existing service-fee Checkout Session params", () => {
  const params = serviceFeeCheckoutSessionParams({ ...baseInput, automaticTax: false });
  assert.equal(params.mode, "payment");
  assert.deepEqual(params.payment_method_types, ["card"]);
  assert.equal(params.customer_email, "ada@example.com");
  assert.equal(params.allow_promotion_codes, true);
  assert.equal(params.line_items.length, 1);
  assert.equal(params.line_items[0]?.quantity, 1);
  assert.equal(params.line_items[0]?.price_data.currency, "usd");
  assert.equal(params.line_items[0]?.price_data.unit_amount, 19900);
  assert.equal(params.line_items[0]?.price_data.product_data.name, "Expungement Service Fee");
  assert.equal(params.line_items[0]?.price_data.product_data.tax_code, undefined);
  assert.equal(params.line_items[0]?.price_data.tax_behavior, undefined);
  assert.equal(params.automatic_tax, undefined);
  assert.equal(params.billing_address_collection, undefined);
  assert.equal(params.metadata.notionRecordId, baseInput.notionRecordId);
  assert.equal(params.metadata.serviceType, "Expungement");
});

test("flag on enables exclusive automatic tax on the service fee only", () => {
  const params = serviceFeeCheckoutSessionParams({ ...baseInput, automaticTax: true });
  assert.deepEqual(params.automatic_tax, { enabled: true });
  assert.equal(params.billing_address_collection, "required");
  assert.equal(params.allow_promotion_codes, true);
  assert.equal(params.line_items.length, 1);
  assert.equal(params.line_items[0]?.price_data.unit_amount, 19900);
  assert.equal(params.line_items[0]?.price_data.tax_behavior, "exclusive");
  assert.equal(params.line_items[0]?.price_data.product_data.tax_code, SERVICE_FEE_SAAS_TAX_CODE);
  assert.equal(params.line_items[0]?.price_data.product_data.name, "Expungement Service Fee");
  assert.equal(
    params.line_items.some((item) => /filing/i.test(item.price_data.product_data.name)),
    false
  );
});

test("session params read the env flag when automaticTax is omitted", () => {
  const previous = process.env.STRIPE_AUTOMATIC_TAX;
  try {
    delete process.env.STRIPE_AUTOMATIC_TAX;
    const off = serviceFeeCheckoutSessionParams(baseInput);
    assert.equal(off.automatic_tax, undefined);
    assert.equal(off.line_items[0]?.price_data.tax_behavior, undefined);

    process.env.STRIPE_AUTOMATIC_TAX = "true";
    const on = serviceFeeCheckoutSessionParams(baseInput);
    assert.deepEqual(on.automatic_tax, { enabled: true });
    assert.equal(on.billing_address_collection, "required");
    assert.equal(on.line_items[0]?.price_data.tax_behavior, "exclusive");
  } finally {
    if (previous === undefined) delete process.env.STRIPE_AUTOMATIC_TAX;
    else process.env.STRIPE_AUTOMATIC_TAX = previous;
  }
});

/**
 * Stripe Tax for the CleanSlate service fee.
 *
 * STRIPE_AUTOMATIC_TAX stays off unless it is exactly "true", so merging this
 * change does not alter Checkout until the owner turns the flag on in Vercel
 * after Stripe Tax and the California registration are active.
 *
 * Tax is exclusive: California sales tax is added on top of the catalog fee.
 * Court filing fees are not line items here and are never taxed.
 */

import { CALIFORNIA_SALES_TAX_NOTE } from "./catalog.ts";

export const STRIPE_AUTOMATIC_TAX_ENV = "STRIPE_AUTOMATIC_TAX";

/** SaaS, personal use. CleanSlate clients are individuals, not businesses. */
export const SERVICE_FEE_SAAS_TAX_CODE = "txcd_10103000";

export { CALIFORNIA_SALES_TAX_NOTE };

export function stripeAutomaticTaxEnabled(
  value: string | undefined = process.env.STRIPE_AUTOMATIC_TAX
): boolean {
  return value?.trim() === "true";
}

export function californiaSalesTaxNote(
  enabled: boolean = stripeAutomaticTaxEnabled()
): string | null {
  return enabled ? CALIFORNIA_SALES_TAX_NOTE : null;
}

export type ServiceFeeCheckoutInput = {
  email: string;
  serviceType: string;
  unitAmountCents: number;
  notionRecordId: string;
  successUrl: string;
  cancelUrl: string;
  automaticTax?: boolean;
};

export type ServiceFeeCheckoutSessionParams = {
  mode: "payment";
  payment_method_types: ["card"];
  customer_email: string;
  line_items: Array<{
    price_data: {
      currency: "usd";
      product_data: {
        name: string;
        tax_code?: string;
      };
      unit_amount: number;
      tax_behavior?: "exclusive";
    };
    quantity: 1;
  }>;
  metadata: {
    notionRecordId: string;
    serviceType: string;
  };
  allow_promotion_codes: true;
  success_url: string;
  cancel_url: string;
  automatic_tax?: { enabled: true };
  billing_address_collection?: "required";
};

/**
 * Checkout Session params for the CleanSlate service fee only.
 * When automatic tax is off, the payload matches the pre-tax session shape.
 */
export function serviceFeeCheckoutSessionParams(
  input: ServiceFeeCheckoutInput
): ServiceFeeCheckoutSessionParams {
  const automaticTax = input.automaticTax ?? stripeAutomaticTaxEnabled();
  const productName = `${input.serviceType} Service Fee`;

  const params: ServiceFeeCheckoutSessionParams = {
    mode: "payment",
    payment_method_types: ["card"],
    customer_email: input.email,
    line_items: [
      {
        price_data: {
          currency: "usd",
          product_data: automaticTax
            ? { name: productName, tax_code: SERVICE_FEE_SAAS_TAX_CODE }
            : { name: productName },
          unit_amount: input.unitAmountCents,
          ...(automaticTax ? { tax_behavior: "exclusive" as const } : {}),
        },
        quantity: 1,
      },
    ],
    metadata: {
      notionRecordId: input.notionRecordId,
      serviceType: input.serviceType,
    },
    allow_promotion_codes: true,
    success_url: input.successUrl,
    cancel_url: input.cancelUrl,
  };

  if (automaticTax) {
    params.automatic_tax = { enabled: true };
    params.billing_address_collection = "required";
  }

  return params;
}

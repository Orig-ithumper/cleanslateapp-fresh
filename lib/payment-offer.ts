import { CALIFORNIA, serviceByType } from "./catalog.ts";
import { clientEligibilityView, clientQualifiesForPayment } from "./eligibility-offer.ts";
import type { ScreeningResult } from "./eligibility.ts";
import { paymentLinkEmail } from "./email/Payment-Link.ts";
import { sendResendEmail, type ResendSendResult } from "./email/resend.ts";
import type { ValidIntake } from "./intake-validation.ts";
import {
  createPaymentLinkToken,
  paymentLinkConfigured,
  paymentPageUrl,
} from "./payment-link.ts";
import { siteOrigin } from "./site.ts";
import { californiaSalesTaxNote } from "./stripe-tax.ts";

export type PaymentOfferResult = {
  qualifiesForPayment: boolean;
  paymentUrl: string | null;
  emailSent: boolean;
  emailAttempted: boolean;
};

export type PaymentOfferDeps = {
  sendEmail?: typeof sendResendEmail;
  now?: number;
};

function formatUsd(value: number): string {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
  }).format(value);
}

/**
 * Builds a personal payment link and emails it only when screening says the
 * client appears likely eligible and is not flagged for review.
 */
export async function offerPaymentIfQualified(params: {
  intake: ValidIntake;
  recordId: string;
  screening: ScreeningResult | null;
  deps?: PaymentOfferDeps;
}): Promise<PaymentOfferResult> {
  const view = clientEligibilityView(params.screening);
  if (!clientQualifiesForPayment(params.screening)) {
    return {
      qualifiesForPayment: false,
      paymentUrl: null,
      emailSent: false,
      emailAttempted: false,
    };
  }

  if (!paymentLinkConfigured()) {
    console.warn("[intake] PAYMENT_LINK_SECRET is not configured; skipped payment link");
    return {
      qualifiesForPayment: true,
      paymentUrl: null,
      emailSent: false,
      emailAttempted: false,
    };
  }

  const token = createPaymentLinkToken(params.recordId, params.deps?.now);
  if (!token) {
    console.error("[intake] Could not create a payment link token");
    return {
      qualifiesForPayment: true,
      paymentUrl: null,
      emailSent: false,
      emailAttempted: false,
    };
  }

  const paymentUrl = paymentPageUrl(siteOrigin(), token);
  const service = serviceByType(params.intake.serviceType);
  const sendEmail = params.deps?.sendEmail ?? sendResendEmail;
  const html = paymentLinkEmail({
    customerFirstName: params.intake.fullName.trim().split(/\s+/)[0] || "there",
    customerName: params.intake.fullName,
    serviceType: params.intake.serviceType,
    county: params.intake.county,
    caseNumber: params.intake.caseNumber,
    serviceFee: formatUsd(service?.fee ?? 0),
    estimatedCourtFilingFee: formatUsd(CALIFORNIA.estimatedCourtFilingFee),
    paymentUrl,
    siteUrl: siteOrigin(),
    salesTaxNote: californiaSalesTaxNote(),
  });

  let sent: ResendSendResult;
  try {
    sent = await sendEmail({
      to: params.intake.email,
      subject: "You appear likely eligible | Your payment link | My-Clean-Slate",
      html,
      idempotencyKey: `payment-link/${params.recordId}`,
    });
  } catch {
    sent = { ok: false, reason: "failed" };
  }

  return {
    qualifiesForPayment: view.qualifiesForPayment,
    paymentUrl,
    emailSent: sent.ok,
    emailAttempted: true,
  };
}

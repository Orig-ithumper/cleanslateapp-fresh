import { formatUsdFromCents } from "./catalog.ts";
import { paymentConfirmationEmail } from "./email/Payment-Confirmation.ts";
import { sendResendEmail, type ResendSendResult } from "./email/resend.ts";
import type { SavedIntakeSummary } from "./notion-intake.ts";
import { paymentStatusIsSettled } from "./payment-status.ts";
import { siteOrigin } from "./site.ts";

export type SettlementEmailInput = {
  summary: SavedIntakeSummary;
  orderId: string;
  chargedCents: number;
  paymentDate: Date;
  idempotencyKey: string;
};

export type SettlementDeps = {
  sendEmail?: typeof sendResendEmail;
};

function formatUsd(value: number): string {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
  }).format(value || 0);
}

export function confirmationEmailHtml(input: SettlementEmailInput): string {
  const customerName = input.summary.fullName;
  const customerFirstName = customerName.trim().split(/\s+/)[0] || "Customer";
  return paymentConfirmationEmail({
    customerFirstName,
    customerName,
    customerEmail: input.summary.email,
    orderId: input.orderId,
    serviceType: input.summary.serviceType || "Not provided",
    county: input.summary.county || "Not provided",
    caseNumber: input.summary.caseNumber || "Not provided",
    paymentDate: input.paymentDate.toLocaleDateString("en-US", {
      year: "numeric",
      month: "long",
      day: "numeric",
      timeZone: "America/Los_Angeles",
    }),
    serviceFee: formatUsdFromCents(input.chargedCents),
    estimatedCourtFilingFee: formatUsd(input.summary.filingFee),
    siteUrl: siteOrigin(),
  });
}

/**
 * Same confirmation email the Stripe webhook sends after a settled checkout,
 * including a $0.00 / 100% off promotion-code order.
 */
export async function sendSettlementConfirmation(
  input: SettlementEmailInput,
  deps?: SettlementDeps
): Promise<ResendSendResult> {
  if (!input.summary.email) {
    return { ok: false, reason: "failed" };
  }
  const sendEmail = deps?.sendEmail ?? sendResendEmail;
  return sendEmail({
    to: input.summary.email,
    subject: "Payment Confirmed | My-Clean-Slate",
    html: confirmationEmailHtml(input),
    idempotencyKey: input.idempotencyKey,
  });
}

export function intakeAlreadySettled(summary: SavedIntakeSummary): boolean {
  return paymentStatusIsSettled(summary.paymentStatus);
}

export function founderCompOrderId(recordId: string): string {
  return `founder-comp/${recordId}`;
}

export function founderCompIdempotencyKey(recordId: string): string {
  return `payment-confirmation/founder-comp/${recordId}`;
}

export const DEFAULT_FOUNDER_COMP_REASON = "Founder comp";

export function founderCompReason(raw: unknown): string {
  if (typeof raw !== "string") return DEFAULT_FOUNDER_COMP_REASON;
  const trimmed = raw.trim();
  return trimmed ? trimmed.slice(0, 500) : DEFAULT_FOUNDER_COMP_REASON;
}

export function founderCompAuditLines(params: {
  reason: string;
  at: Date;
  standardFee: number;
}): string[] {
  return [
    "Comped by: founder",
    `Timestamp: ${params.at.toISOString()}`,
    `Reason: ${params.reason}`,
    "Service fee charged: $0.00",
    `Standard fee: ${formatUsd(params.standardFee)}`,
  ];
}

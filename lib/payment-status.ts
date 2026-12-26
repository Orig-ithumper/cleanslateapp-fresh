/**
 * Notion Payment Status values that mean the CleanSlate service fee is settled.
 * Paid covers Stripe Checkout, including a 100% off promotion code.
 * Waived covers a founder comp that never went through Checkout.
 */
export const SETTLED_PAYMENT_STATUSES = ["Paid", "Waived"] as const;

export type SettledPaymentStatus = (typeof SETTLED_PAYMENT_STATUSES)[number];

export function paymentStatusIsSettled(status: string | null | undefined): boolean {
  return status === "Paid" || status === "Waived";
}

export function paymentStatusIsWaived(status: string | null | undefined): boolean {
  return status === "Waived";
}

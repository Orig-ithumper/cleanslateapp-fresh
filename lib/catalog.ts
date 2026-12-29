/**
 * Service fees charged by this app. The backend SERVICE_CATALOG in
 * Orig-ithumper/My-Clean-Slate-Backend (app/filing/filing_engine.py) is a
 * separate repository and is not updated by this change.
 *
 * The court figure is an estimate displayed to the client. It is not collected
 * at checkout. David set Expungement and Record Sealing at $199 on
 * 2026-12-13. Felony Reduction and Early Termination stay at $149.
 */

export const SERVICES = [
  {
    value: "Expungement",
    label: "Expungement",
    fee: 199,
    description:
      "Complete packet + county-specific forms + filing instructions.",
  },
  {
    value: "Record Sealing",
    label: "Record Sealing",
    fee: 199,
    description:
      "For eligible arrests or cases that did not result in conviction.",
  },
  {
    value: "Felony Reduction (17(b))",
    label: "Felony Reduction (17(b))",
    fee: 149,
    description: "Reduce eligible felonies to misdemeanors.",
  },
  {
    value: "Early Termination of Probation",
    label: "Early Termination of Probation",
    fee: 149,
    description: "Shorten probation and unlock opportunities sooner.",
  },
] as const;

export type ServiceType = (typeof SERVICES)[number]["value"];

export const CALIFORNIA = {
  name: "California",
  estimatedCourtFilingFee: 120,
  requiresCaseNumber: true,
  requiresCounty: true,
  waiverAvailable: true,
} as const;

/** Shown next to the service fee only when STRIPE_AUTOMATIC_TAX is on. */
export const CALIFORNIA_SALES_TAX_NOTE = "Plus applicable California sales tax";

export const CONTACT_METHODS = ["Phone", "Email", "Text"] as const;

export type ContactMethod = (typeof CONTACT_METHODS)[number];

export const FLAG_KEYS = [
  "warrants",
  "pending",
  "priorExpungements",
  "federal",
  "sexOffense",
  "violentOffense",
] as const;

export type FlagKey = (typeof FLAG_KEYS)[number];

export const FLAG_LABELS: Record<FlagKey, string> = {
  warrants: "Active warrants",
  pending: "Pending case",
  priorExpungements: "Prior expungements",
  federal: "Federal offense",
  sexOffense: "Sex offense",
  violentOffense: "Violent offense",
};

export function serviceByType(value: string) {
  return SERVICES.find((service) => service.value === value) ?? null;
}

export function serviceFeeCents(value: string): number | null {
  const service = serviceByType(value);
  return service ? service.fee * 100 : null;
}

/**
 * Veterans pay the full service fee at checkout. After a DD214 is verified,
 * 10% of that fee is refunded to the original card. Court fees are not included.
 */
export const VETERAN_REFUND_PERCENT = 10;

export const VETERAN_REFUND_NOTE =
  "Veterans pay the full service fee at checkout. After we verify a DD214, we refund 10% of the service fee to the original card ($19.90 on a $199 fee, $14.90 on a $149 fee). Court fees are not included.";

export function veteranRefundCents(serviceFeeDollars: number): number {
  if (!Number.isFinite(serviceFeeDollars) || serviceFeeDollars < 0) return 0;
  const feeCents = Math.round(serviceFeeDollars * 100);
  return Math.round((feeCents * VETERAN_REFUND_PERCENT) / 100);
}

export function veteranRefundDueCents(serviceType: string, veteran: string): number {
  if (veteran !== "yes") return 0;
  const service = serviceByType(serviceType);
  if (!service) return 0;
  return veteranRefundCents(service.fee);
}

export function formatUsdFromCents(cents: number): string {
  const safe = Number.isFinite(cents) ? Math.max(0, Math.round(cents)) : 0;
  const dollars = Math.floor(safe / 100);
  const remainder = safe % 100;
  return `$${dollars}.${String(remainder).padStart(2, "0")}`;
}

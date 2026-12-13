/**
 * Service fees and the California court-fee estimate already shown on the
 * intake form. The backend SERVICE_CATALOG in
 * Orig-ithumper/My-Clean-Slate-Backend (app/filing/filing_engine.py) must
 * keep the same service names and service fees.
 *
 * The court figure is an estimate displayed to the client. It is not collected
 * at checkout. These are the amounts already published on the intake form.
 * Do not replace them with a different store price unless David approves it.
 */

export const SERVICES = [
  {
    value: "Expungement",
    label: "Expungement",
    fee: 249,
    description:
      "Complete packet + county-specific forms + filing instructions.",
  },
  {
    value: "Record Sealing",
    label: "Record Sealing",
    fee: 249,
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

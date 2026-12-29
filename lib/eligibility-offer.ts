/**
 * Client-facing intake outcome. Staff screening stays in eligibility.ts.
 * A payment link is offered only for the Qualified / Likely Eligible outcome.
 * Ineligible, Attorney Referral, and Needs confirmation never receive a
 * payment link or payment email.
 */

import type { EligibilityStatus, ScreeningResult } from "./eligibility.ts";

export const CLIENT_OUTCOMES = [
  "Qualified",
  "Ineligible",
  "Attorney referral",
  "Needs confirmation",
] as const;

export type ClientOutcome = (typeof CLIENT_OUTCOMES)[number];

export type ClientEligibilityView = {
  outcome: ClientOutcome;
  status: EligibilityStatus | "Needs manual review";
  qualifiesForPayment: boolean;
  headline: string;
  summary: string;
  nextSteps: string[];
};

export function clientOutcome(
  screening: ScreeningResult | null | undefined
): ClientOutcome {
  if (
    screening &&
    screening.status === "Likely eligible" &&
    screening.needsAttorneyReview === false
  ) {
    return "Qualified";
  }
  if (screening?.status === "Likely not eligible") {
    return "Ineligible";
  }
  if (
    screening?.reliefAnswerConflict === true &&
    screening.status === "Needs manual review"
  ) {
    return "Needs confirmation";
  }
  return "Attorney referral";
}

export function clientQualifiesForPayment(
  screening: ScreeningResult | null | undefined
): boolean {
  return clientOutcome(screening) === "Qualified";
}

function ineligibleExplanation(screening: ScreeningResult | null | undefined): string {
  const reasons = screening?.reasons.join(" ") ?? "";
  if (/pending case/i.test(reasons)) {
    return "Based on the answers you provided, you reported a pending case. California record relief is generally not available while a case is still open.";
  }
  if (/active warrant/i.test(reasons)) {
    return "Based on the answers you provided, you reported an active warrant. Record relief generally waits until the warrant is cleared.";
  }
  if (/currently on probation or parole/i.test(reasons)) {
    return "Based on the answers you provided, you appear to still be serving probation or parole. This kind of dismissal is generally not available until supervision ends.";
  }
  return "Based on the answers you provided, you do not currently appear to qualify for the requested record relief under the California screening rules used by this form.";
}

export function clientEligibilityView(
  screening: ScreeningResult | null | undefined
): ClientEligibilityView {
  const outcome = clientOutcome(screening);
  const status = screening?.status ?? "Needs manual review";

  if (outcome === "Qualified") {
    return {
      outcome,
      status,
      qualifiesForPayment: true,
      headline: "You appear likely eligible",
      summary:
        "Based on the answers you provided, you appear likely eligible for the record-relief paperwork you requested. This is a screening suggestion only. It is not legal advice, and it is not a court decision.",
      nextSteps: [
        "Check your email for your personal payment link.",
        "After payment, Filing Engine v2.0 generates your county-specific packet from the answers you submitted.",
        "Review every document before you sign or file it. Court filing fees are separate.",
      ],
    };
  }

  if (outcome === "Ineligible") {
    return {
      outcome,
      status,
      qualifiesForPayment: false,
      headline: "You do not currently appear eligible",
      summary: `${ineligibleExplanation(screening)} This screening is not legal advice and is not a court decision. We saved your intake.`,
      nextSteps: [
        "No payment is requested, and we will not send a payment link for this intake.",
        "If your situation changes, such as a pending case closing or supervision ending, you may submit a new intake later.",
        "If you need legal advice about your situation, consult a licensed California attorney or a legal aid organization.",
      ],
    };
  }

  if (outcome === "Needs confirmation") {
    return {
      outcome,
      status,
      qualifiesForPayment: false,
      headline: "We need to confirm one detail",
      summary:
        "We saved your intake and will contact you at the email or phone you provided.",
      nextSteps: [
        "No payment is requested, and we will not send a payment link for this intake.",
        "Please watch for a message from us if we need to confirm an answer.",
        "If you need legal advice about your situation, consult a licensed California attorney or a legal aid organization.",
      ],
    };
  }

  return {
    outcome: "Attorney referral",
    status,
    qualifiesForPayment: false,
    headline: "Attorney referral",
    summary:
      "Based on the answers you provided, this request is not a fit for automated self-help document generation. It needs legal advice or attorney representation. My-Clean-Slate is not a law firm and does not provide legal advice. We saved your intake.",
    nextSteps: [
      "Please consult a qualified California attorney or a legal aid organization about your case.",
      "No payment is requested, and we will not send a payment link for this intake.",
      "We may contact you at the email or phone number you provided if we need more information.",
    ],
  };
}

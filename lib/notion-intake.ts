import { Client } from "@notionhq/client";
import { clientQualifiesForPayment } from "./eligibility-offer.ts";
import type { EligibilityStatus } from "./eligibility.ts";
import { ELIGIBILITY_STATUSES } from "./eligibility.ts";
import { paymentStatusIsSettled } from "./payment-status.ts";

export type SavedIntakeSummary = {
  recordId: string;
  fullName: string;
  email: string;
  serviceType: string;
  serviceFee: number;
  filingFee: number;
  county: string;
  caseNumber: string;
  paymentStatus: string;
  eligibilityStatus: string;
};

function asRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== "object") return null;
  return value as Record<string, unknown>;
}

function getTitle(property: unknown): string {
  const title = asRecord(property)?.title;
  if (!Array.isArray(title)) return "";
  return title
    .map((item) => {
      const record = asRecord(item);
      const plain = record?.plain_text;
      if (typeof plain === "string") return plain;
      const text = asRecord(record?.text);
      return typeof text?.content === "string" ? text.content : "";
    })
    .join("");
}

function getRichText(property: unknown): string {
  const richText = asRecord(property)?.rich_text;
  if (!Array.isArray(richText)) return "";
  return richText
    .map((item) => {
      const record = asRecord(item);
      const plain = record?.plain_text;
      if (typeof plain === "string") return plain;
      const text = asRecord(record?.text);
      return typeof text?.content === "string" ? text.content : "";
    })
    .join("");
}

function selectName(property: unknown): string {
  const select = asRecord(asRecord(property)?.select)?.name;
  if (typeof select === "string") return select;
  const status = asRecord(asRecord(property)?.status)?.name;
  return typeof status === "string" ? status : "";
}

function numberValue(property: unknown): number {
  const value = asRecord(property)?.number;
  return typeof value === "number" ? value : 0;
}

function checkboxValue(property: unknown): boolean | null {
  const value = asRecord(property)?.checkbox;
  return typeof value === "boolean" ? value : null;
}

export function savedIntakeFromNotionPage(
  recordId: string,
  page: unknown
): SavedIntakeSummary | null {
  const properties = asRecord(asRecord(page)?.properties);
  if (!properties) return null;
  const emailValue = asRecord(properties.Email)?.email;
  return {
    recordId,
    fullName: getTitle(properties.Name),
    email: typeof emailValue === "string" ? emailValue : "",
    serviceType: selectName(properties["Service Type"]),
    serviceFee: numberValue(properties["Service Fee"]),
    filingFee: numberValue(properties["Filing Fee"]),
    county: getRichText(properties.County),
    caseNumber: getRichText(properties["Case Number"]),
    paymentStatus: selectName(properties["Payment Status"]),
    eligibilityStatus: selectName(properties["Eligibility Status"]),
  };
}

export function savedIntakeMayPay(
  summary: SavedIntakeSummary,
  needsAttorneyReview: boolean | null
): boolean {
  if (paymentStatusIsSettled(summary.paymentStatus)) return false;
  if (needsAttorneyReview === true) return false;
  if (!summary.eligibilityStatus) {
    // Older pages may not have the optional Eligibility Status column.
    // A signed token is issued only after a qualifying screen, so allow pay.
    return true;
  }
  if (!(ELIGIBILITY_STATUSES as readonly string[]).includes(summary.eligibilityStatus)) {
    return false;
  }
  return clientQualifiesForPayment({
    status: summary.eligibilityStatus as EligibilityStatus,
    pathway: "Manual review",
    needsAttorneyReview: needsAttorneyReview ?? summary.eligibilityStatus !== "Likely eligible",
    reasons: [],
  });
}

export async function loadSavedIntake(recordId: string): Promise<SavedIntakeSummary | null> {
  const auth = process.env.NOTION_API_KEY;
  if (!auth) return null;
  const notion = new Client({ auth });
  const page = await notion.pages.retrieve({ page_id: recordId });
  return savedIntakeFromNotionPage(recordId, page);
}

export function notionNeedsAttorneyReview(page: unknown): boolean | null {
  const properties = asRecord(asRecord(page)?.properties);
  if (!properties) return null;
  return checkboxValue(properties["Needs Attorney Review"]);
}

const OPTIONAL_TAX_AMOUNT_PROPERTIES = ["Sales Tax", "Tax Amount", "Amount Tax"] as const;
const OPTIONAL_CHARGED_AMOUNT_PROPERTIES = [
  "Amount Paid",
  "Amount Charged",
  "Payment Amount",
] as const;

function numberPropertyIfPresent(
  properties: Record<string, unknown>,
  names: readonly string[],
  dollars: number
): Record<string, { number: number }> {
  for (const name of names) {
    const property = asRecord(properties[name]);
    if (!property) continue;
    if (property.type === "number" || "number" in property) {
      return { [name]: { number: dollars } };
    }
  }
  return {};
}

function centsToDollars(cents: number): number {
  return Math.round(cents) / 100;
}

/**
 * Optional Notion number columns for a settled Checkout. Missing columns are
 * omitted so a payment update never fails because tax was not added to the
 * database. Court filing-fee columns are left unchanged.
 */
export function optionalCheckoutAmountProperties(
  page: unknown,
  amounts: { taxCents: number; chargedCents: number }
): Record<string, { number: number }> {
  const properties = asRecord(asRecord(page)?.properties);
  if (!properties) return {};
  const taxCents = Number.isInteger(amounts.taxCents) && amounts.taxCents >= 0 ? amounts.taxCents : 0;
  const chargedCents =
    Number.isInteger(amounts.chargedCents) && amounts.chargedCents >= 0 ? amounts.chargedCents : 0;
  return {
    ...numberPropertyIfPresent(properties, OPTIONAL_TAX_AMOUNT_PROPERTIES, centsToDollars(taxCents)),
    ...numberPropertyIfPresent(
      properties,
      OPTIONAL_CHARGED_AMOUNT_PROPERTIES,
      centsToDollars(chargedCents)
    ),
  };
}

import { FLAG_KEYS, FLAG_LABELS, formatUsdFromCents, veteranRefundDueCents } from "./catalog.ts";
import type { ScreeningResult } from "./eligibility.ts";
import { YES_NO_QUESTIONS } from "./intake-options.ts";
import type { ValidIntake, YesNo } from "./intake-validation.ts";

export type IntakeBlock =
  | { type: "heading_2"; text: string }
  | { type: "paragraph"; text: string }
  | { type: "bulleted_list_item"; text: string };

function yesNoLabel(value: YesNo): string {
  if (value === "yes") return "Yes";
  if (value === "no") return "No";
  return "Not answered";
}

function shown(value: string): string {
  return value.trim() ? value.trim() : "Not provided";
}

function chunks(value: string, size = 1800): string[] {
  if (!value) return [];
  const parts: string[] = [];
  for (let index = 0; index < value.length; index += size) {
    parts.push(value.slice(index, index + size));
  }
  return parts;
}

/**
 * Readable page body. The last 4 of SSN is intentionally absent.
 * Callers must not append it.
 */
export function intakeBlocks(intake: ValidIntake, signaturePath: string): IntakeBlock[] {
  const blocks: IntakeBlock[] = [];
  const push = (block: IntakeBlock) => blocks.push(block);

  push({ type: "heading_2", text: "Client information" });
  push({
    type: "bulleted_list_item",
    text: `Preferred contact method: ${shown(intake.contactMethod)}`,
  });

  push({ type: "heading_2", text: "Case information" });
  push({ type: "bulleted_list_item", text: `Type of record: ${shown(intake.recordType)}` });
  push({ type: "bulleted_list_item", text: `Case number: ${shown(intake.caseNumber)}` });
  push({
    type: "bulleted_list_item",
    text: `County of residence: ${shown(intake.countyResidence)}`,
  });
  push({
    type: "bulleted_list_item",
    text: `County of filing: ${shown(intake.countyFiling)}`,
  });
  push({
    type: "bulleted_list_item",
    text: `County of conviction: ${shown(intake.countyConviction)}`,
  });
  push({
    type: "bulleted_list_item",
    text: `Approximate year of incident: ${shown(intake.year)}`,
  });

  push({ type: "heading_2", text: "Case details" });
  push({ type: "paragraph", text: "Describe the incident or case" });
  const description = chunks(intake.caseDescription);
  if (description.length === 0) {
    push({ type: "paragraph", text: "Not provided" });
  } else {
    for (const part of description) push({ type: "paragraph", text: part });
  }
  for (const question of YES_NO_QUESTIONS) {
    push({
      type: "bulleted_list_item",
      text: `${question.label} ${yesNoLabel(intake[question.key])}`,
    });
  }
  const activeFlags = FLAG_KEYS.filter((key) => intake.flags[key]).map(
    (key) => FLAG_LABELS[key]
  );
  push({
    type: "bulleted_list_item",
    text: `Eligibility flags: ${activeFlags.length ? activeFlags.join(", ") : "None"}`,
  });

  push({ type: "heading_2", text: "Additional cases" });
  if (intake.multipleCases !== "yes" || intake.additionalCases.length === 0) {
    push({ type: "paragraph", text: "None added" });
  } else {
    intake.additionalCases.forEach((item, index) => {
      push({
        type: "bulleted_list_item",
        text: `Case ${index + 1}: Case number: ${shown(item.caseNumber)} · County: ${shown(item.county)} · Year: ${shown(item.year)} · Type of record: ${shown(item.recordType)}`,
      });
    });
  }

  push({ type: "heading_2", text: "Documents" });
  if (intake.courtDocs.length === 0) {
    push({ type: "bulleted_list_item", text: "Court documents: None uploaded" });
  } else {
    for (const pathname of intake.courtDocs) {
      push({ type: "bulleted_list_item", text: `Court document: ${pathname}` });
    }
  }
  push({
    type: "bulleted_list_item",
    text: intake.governmentId
      ? `Government-issued ID: ${intake.governmentId}`
      : "Government-issued ID: None uploaded",
  });

  const refundDue = formatUsdFromCents(
    veteranRefundDueCents(intake.serviceType, intake.veteran)
  );
  push({ type: "heading_2", text: "Veteran discount" });
  push({
    type: "bulleted_list_item",
    text: `U.S. military veteran: ${yesNoLabel(intake.veteran)}`,
  });
  push({
    type: "bulleted_list_item",
    text: intake.dd214 ? "DD214 uploaded: Yes" : "DD214 uploaded: No",
  });
  if (intake.dd214) {
    push({ type: "bulleted_list_item", text: `DD214 file: ${intake.dd214}` });
  }
  push({
    type: "bulleted_list_item",
    text: `Refund due after DD214 verification: ${refundDue}`,
  });

  push({ type: "heading_2", text: "How did you find us?" });
  push({
    type: "bulleted_list_item",
    text: `How did you hear about My-Clean-Slate? ${shown(intake.referralSource)}`,
  });

  push({ type: "heading_2", text: "Signature" });
  push({
    type: "bulleted_list_item",
    text: "Agreed to the terms and conditions: Yes",
  });
  push({
    type: "bulleted_list_item",
    text: "Acknowledged that My-Clean-Slate is not a law firm and does not provide legal advice: Yes",
  });
  push({ type: "bulleted_list_item", text: `Date: ${shown(intake.signDate)}` });
  push({
    type: "bulleted_list_item",
    text: `Electronic signature file: ${signaturePath}`,
  });

  return blocks;
}

/**
 * Answers stored by the Railway intake API. Includes the last 4 of SSN only
 * when the customer entered it. Do not log the return value.
 */
export function filingAnswers(
  intake: ValidIntake,
  extra: {
    notionRecordId: string;
    signaturePath: string;
    screening?: ScreeningResult | null;
  }
): Record<string, unknown> {
  const answers: Record<string, unknown> = {
    notionRecordId: extra.notionRecordId,
    serviceType: intake.serviceType,
    state: intake.state,
    county: intake.county,
    countyResidence: intake.countyResidence,
    countyFiling: intake.countyFiling,
    countyConviction: intake.countyConviction,
    caseNumber: intake.caseNumber,
    year: intake.year,
    charge: intake.recordType,
    recordType: intake.recordType,
    disposition: "",
    caseDescription: intake.caseDescription,
    dob: intake.dob,
    contactMethod: intake.contactMethod,
    probationCompleted: intake.probationCompleted,
    outstandingFines: intake.outstandingFines,
    currentlyOnProbation: intake.currentlyOnProbation,
    multipleCases: intake.multipleCases,
    additionalCases: intake.additionalCases,
    referralSource: intake.referralSource,
    courtDocPaths: intake.courtDocs,
    governmentIdPath: intake.governmentId,
    veteran: intake.veteran,
    dd214Path: intake.dd214,
    veteranRefundCents: veteranRefundDueCents(intake.serviceType, intake.veteran),
    signDate: intake.signDate,
    agreedToTerms: true,
    acknowledged: true,
    flags: intake.flags,
    signaturePath: extra.signaturePath,
    submissionId: intake.submissionId,
  };
  if (intake.ssn4) answers.ssn4 = intake.ssn4;
  // The Railway intake schema stores answers as an open dictionary.
  // These keys are a staff suggestion. They are omitted when screening did
  // not run, and they are not shown to the client.
  if (extra.screening) {
    answers.eligibilityStatus = extra.screening.status;
    answers.suggestedPathway = extra.screening.pathway;
    answers.needsAttorneyReview = extra.screening.needsAttorneyReview;
    answers.eligibilityReasons = extra.screening.reasons;
  }
  return answers;
}

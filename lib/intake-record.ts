import { FLAG_KEYS, FLAG_LABELS, formatUsdFromCents, veteranRefundDueCents } from "./catalog.ts";
import type { ScreeningResult } from "./eligibility.ts";
import { clientOutcome } from "./eligibility-offer.ts";
import { reliefSummary } from "./filing-contract.ts";
import { YES_NO_QUESTIONS } from "./intake-options.ts";
import type { AdditionalCase, Offense, ValidIntake, YesNo } from "./intake-validation.ts";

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

  push({ type: "heading_2", text: "Mailing address" });
  push({
    type: "bulleted_list_item",
    text: `Street: ${shown(intake.mailingAddress.street)}`,
  });
  push({
    type: "bulleted_list_item",
    text: `City, state, ZIP: ${shown(
      [intake.mailingAddress.city, intake.mailingAddress.state, intake.mailingAddress.zip]
        .filter(Boolean)
        .join(" ")
    )}`,
  });
  push({
    type: "bulleted_list_item",
    text: `Other names: ${shown(intake.alias)}`,
  });
  push({
    type: "bulleted_list_item",
    text: `Driver license: ${intake.driverLicense ? "Provided" : "Not provided"}`,
  });
  push({
    type: "bulleted_list_item",
    text: `Place of birth: ${shown(intake.placeOfBirth)}`,
  });

  push({ type: "heading_2", text: "Case information" });
  push({ type: "bulleted_list_item", text: `Type of record: ${shown(intake.recordType)}` });
  push({ type: "bulleted_list_item", text: `Case number: ${shown(intake.caseNumber)}` });
  push({
    type: "bulleted_list_item",
    text: `Date of conviction: ${shown(intake.convictionDate)}`,
  });
  push({
    type: "bulleted_list_item",
    text: `Courthouse: ${shown(intake.courtBranch)}`,
  });
  push({
    type: "bulleted_list_item",
    text: `What they are asking: ${reliefSummary(intake.reliefStatute, intake.reliefBasis, intake.sealingBasis)}`,
  });
  if (intake.interestsOfJusticeExplanation) {
    push({
      type: "bulleted_list_item",
      text: `Explanation: ${intake.interestsOfJusticeExplanation.slice(0, 500)}`,
    });
  }
  for (const offense of intake.offenses) {
    push({ type: "bulleted_list_item", text: offenseLine(offense) });
  }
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
        text: additionalCaseLine(item, index),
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

  push({ type: "heading_2", text: "Proof of service" });
  push({
    type: "bulleted_list_item",
    text: `Person who will mail the papers: ${shown(intake.serverName)}`,
  });
  push({
    type: "bulleted_list_item",
    text: `Mailer's address: ${shown(
      [
        intake.serverStreet,
        intake.serverCity,
        intake.serverState,
        intake.serverZip,
      ]
        .filter(Boolean)
        .join(", ")
    )}`,
  });
  push({
    type: "bulleted_list_item",
    text: `Address type: ${intake.serverAddressKind === "home" ? "Home" : intake.serverAddressKind === "business" ? "Business" : "Not provided"}`,
  });
  push({
    type: "bulleted_list_item",
    text: `How the papers are sent: ${shown(intake.serviceMethod)}`,
  });
  push({
    type: "bulleted_list_item",
    text: `Date mailed: ${shown(intake.serviceDate)}`,
  });
  if (intake.serviceAgencies.length === 0) {
    push({
      type: "bulleted_list_item",
      text: "Offices served: Use the prosecutor and probation addresses on file for the county.",
    });
  } else {
    for (const agency of intake.serviceAgencies) {
      push({
        type: "bulleted_list_item",
        text: `Office: ${shown(agency.name)}, ${shown(
          [agency.address.street, agency.address.city, agency.address.state, agency.address.zip]
            .filter(Boolean)
            .join(", ")
        )}`,
      });
    }
  }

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
  push({
    type: "bulleted_list_item",
    text: "Mailer's signature: captured separately from the petitioner",
  });

  return blocks;
}

/**
 * Answers stored by the Railway intake API. Includes the last 4 of an SSN
 * when the customer entered it. A San Diego case also includes `ssn_full`
 * (9 digits, no separators) so CRM-205 can be filled. Do not log the return
 * value, and do not copy `ssn_full` into Notion.
 */
function assignIfPresent(target: Record<string, unknown>, key: string, value: string) {
  if (value.trim()) target[key] = value.trim();
}

function filingOffense(offense: Offense): Record<string, string> {
  const row: Record<string, string> = {
    code: offense.code,
    section: offense.section,
    offenseType: offense.offenseType,
    reduceToMisdemeanor: offense.reduceToMisdemeanor || "no",
    reduceToInfraction: offense.reduceToInfraction || "no",
  };
  if (offense.description.trim()) row.description = offense.description.trim();
  if (offense.convictionDate.trim()) row.convictionDate = offense.convictionDate.trim();
  return row;
}

function filingCase(item: AdditionalCase): Record<string, unknown> {
  const row: Record<string, unknown> = {
    caseNumber: item.caseNumber,
    county: item.countyOfConviction || item.county,
    countyOfConviction: item.countyOfConviction || item.county,
    recordType: item.recordType,
    year: item.year,
    offenses: item.offenses.map(filingOffense),
  };
  if (item.convictionDate.trim()) row.convictionDate = item.convictionDate.trim();
  if (item.courtBranch.trim()) row.courtBranch = item.courtBranch.trim();
  return row;
}

function offenseLine(offense: Offense): string {
  const code = [offense.code, offense.section].filter(Boolean).join(" ");
  const reduction =
    offense.reduceToMisdemeanor === "yes" ? "; reduce to a misdemeanor" : "";
  return `Offense: ${shown(code)} (${shown(offense.offenseType)})${reduction}`;
}

function additionalCaseLine(item: AdditionalCase, index: number): string {
  const charges = item.offenses
    .map((offense) => [offense.code, offense.section].filter(Boolean).join(" "))
    .filter(Boolean)
    .join(", ");
  return `Case ${index + 1}: Case number: ${shown(item.caseNumber)} · County of conviction: ${shown(item.countyOfConviction || item.county)} · Conviction date: ${shown(item.convictionDate)} · Year: ${shown(item.year)} · Type of record: ${shown(item.recordType)} · Offenses: ${shown(charges)}`;
}

export function filingAnswers(
  intake: ValidIntake,
  extra: {
    notionRecordId: string;
    signaturePath: string;
    serverSignaturePath?: string;
    screening?: ScreeningResult | null;
  }
): Record<string, unknown> {
  const answers: Record<string, unknown> = {
    notionRecordId: extra.notionRecordId,
    fullName: intake.fullName,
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
    additionalCases: intake.additionalCases.map(filingCase),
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
    signature: intake.signature,
    signaturePath: extra.signaturePath,
    submissionId: intake.submissionId,
    mailingAddress: intake.mailingAddress,
    offenses: intake.offenses.map(filingOffense),
    serverName: intake.serverName,
    serverSignature: intake.serverSignature,
    serverStreet: intake.serverStreet,
    serverCity: intake.serverCity,
    serverState: intake.serverState,
    serverZip: intake.serverZip,
    serverAddressKind: intake.serverAddressKind,
    serviceMethod: intake.serviceMethod,
  };
  if (extra.serverSignaturePath) answers.serverSignaturePath = extra.serverSignaturePath;
  assignIfPresent(answers, "convictionDate", intake.convictionDate);
  assignIfPresent(answers, "courtBranch", intake.courtBranch);
  assignIfPresent(answers, "reliefStatute", intake.reliefStatute);
  assignIfPresent(answers, "reliefBasis", intake.reliefBasis);
  assignIfPresent(answers, "interestsOfJusticeExplanation", intake.interestsOfJusticeExplanation);
  if (intake.reliefBasis === "honest_life") answers.livedHonestLife = "yes";
  if (intake.reliefBasis === "interests_of_justice") answers.interestsOfJustice = "yes";
  assignIfPresent(answers, "alias", intake.alias);
  assignIfPresent(answers, "driverLicense", intake.driverLicense);
  assignIfPresent(answers, "placeOfBirth", intake.placeOfBirth);
  assignIfPresent(answers, "probationNumber", intake.probationNumber);
  assignIfPresent(answers, "daCaseNumber", intake.daCaseNumber);
  assignIfPresent(answers, "arrestDate", intake.arrestDate);
  assignIfPresent(answers, "arrestLocation", intake.arrestLocation);
  assignIfPresent(answers, "arrestAgency", intake.arrestAgency);
  assignIfPresent(answers, "arrestReportNumber", intake.arrestReportNumber);
  assignIfPresent(answers, "arrestOffenses", intake.arrestOffenses);
  if (intake.prosecutorFiled) answers.prosecutorFiled = intake.prosecutorFiled;
  assignIfPresent(answers, "prosecutorCharges", intake.prosecutorCharges);
  assignIfPresent(answers, "earlyTerminationReasons", intake.earlyTerminationReasons);
  assignIfPresent(answers, "probationStartDate", intake.probationStartDate);
  assignIfPresent(answers, "probationLength", intake.probationLength);
  assignIfPresent(answers, "restitution", intake.restitution);
  if (intake.noNewOffenses) answers.noNewOffenses = intake.noNewOffenses;
  assignIfPresent(answers, "employment", intake.employment);
  assignIfPresent(answers, "education", intake.education);
  assignIfPresent(answers, "serviceDate", intake.serviceDate);
  assignIfPresent(answers, "serviceCity", intake.serviceCity);
  assignIfPresent(answers, "serviceState", intake.serviceState);
  if (intake.serviceAgencies.length > 0) answers.serviceAgencies = intake.serviceAgencies;
  if (intake.ssn4) answers.ssn4 = intake.ssn4;
  // Digits only. Sent only when validation kept a San Diego full number.
  if (intake.ssnFull) answers.ssn_full = intake.ssnFull;
  // The Railway intake schema stores answers as an open dictionary.
  // These keys are a staff suggestion. They are omitted when screening did
  // not run, and they are not shown to the client.
  if (extra.screening) {
    answers.eligibilityStatus = extra.screening.status;
    answers.suggestedPathway = extra.screening.pathway;
    answers.needsAttorneyReview = extra.screening.needsAttorneyReview;
    answers.eligibilityReasons = extra.screening.reasons;
    answers.clientOutcome = clientOutcome(extra.screening);
  }
  return answers;
}

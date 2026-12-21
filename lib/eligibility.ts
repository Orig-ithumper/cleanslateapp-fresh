/**
 * Eligibility suggestion used after a free intake is submitted.
 * A payment link is offered only when the status is Likely eligible and the
 * intake is not flagged for review. Staff still see the full screening notes.
 *
 * Pathways follow the May 2026 routing guide, using this form's fields:
 * record type, probation answers, the service the client chose, and the
 * flags in catalog.ts. The guide was written for an older intake, so a few
 * branches are assumptions. Those are noted where they are decided.
 */

import { FLAG_KEYS, type FlagKey, type ServiceType } from "./catalog.ts";
import type { RecordType } from "./intake-options.ts";

const EXPUNGEMENT: ServiceType = "Expungement";
const RECORD_SEALING: ServiceType = "Record Sealing";
const FELONY_REDUCTION: ServiceType = "Felony Reduction (17(b))";
const EARLY_TERMINATION: ServiceType = "Early Termination of Probation";

const MISDEMEANOR: RecordType = "Misdemeanor";
const FELONY: RecordType = "Felony";
const INFRACTION: RecordType = "Infraction";
const ARREST_ONLY: RecordType = "Arrest Only";
const JUVENILE: RecordType = "Juvenile";
const OTHER: RecordType = "Other";

export const ELIGIBILITY_STATUSES = [
  "Likely eligible",
  "Needs attorney review",
  "Needs manual review",
  "Likely not eligible",
] as const;

export type EligibilityStatus = (typeof ELIGIBILITY_STATUSES)[number];

/** Exact strings to store on the Suggested Pathway property. */
export const PATHWAYS = {
  dismissalAuto: "PC 1203.4 / CR-180 (auto-route)",
  dismissalReview: "PC 1203.4 / CR-180 (attorney review)",
  infractionAuto: "PC 1203.4a / CR-180 (auto-route)",
  wobblerReview: "PC 17(b) + 1203.4 / CR-181 + CR-180 (attorney review)",
  arrestAuto: "PC 851.91 / CR-409 (CR-410 proposed order) (auto-route)",
  manual: "Manual review",
} as const;

export type SuggestedPathway = (typeof PATHWAYS)[keyof typeof PATHWAYS];

export const NOTION_ELIGIBILITY_PROPERTIES = {
  status: "Eligibility Status",
  pathway: "Suggested Pathway",
  needsAttorneyReview: "Needs Attorney Review",
} as const;

export const VETERAN_DISCOUNT_PROPERTY = "Veteran Discount Requested";

export type YesNoAnswer = "" | "yes" | "no";

export type ScreeningInput = {
  recordType: string;
  serviceType: string;
  probationCompleted: YesNoAnswer;
  outstandingFines: YesNoAnswer;
  currentlyOnProbation: YesNoAnswer;
  multipleCases: YesNoAnswer;
  additionalCases: readonly { recordType: string }[];
  flags: Partial<Record<FlagKey, boolean>>;
};

export type ScreeningResult = {
  status: EligibilityStatus;
  pathway: SuggestedPathway;
  needsAttorneyReview: boolean;
  reasons: string[];
};

export type ScreeningBlock =
  | { type: "heading_2"; text: string }
  | { type: "paragraph"; text: string }
  | { type: "bulleted_list_item"; text: string };

export type NotionPropertyUpdate =
  | { select: { name: string } }
  | { status: { name: string } }
  | { checkbox: boolean }
  | { rich_text: { text: { content: string } }[] };

type Family = "1203.4" | "1203.4a" | "17b" | "851.91" | "none";
type Disposition = "auto" | "attorney" | "manual";

type Normalized = {
  recordType: string;
  serviceType: string;
  probationCompleted: YesNoAnswer;
  outstandingFines: YesNoAnswer;
  currentlyOnProbation: YesNoAnswer;
  multipleCases: YesNoAnswer;
  additionalCases: { recordType: string }[];
  flags: Record<FlagKey, boolean>;
};

type BaseRoute = {
  pathway: SuggestedPathway;
  family: Family;
  disposition: Disposition;
  /** Currently on probation or parole blocks a 1203.4 / 1203.4a dismissal. */
  onProbationBlocksRelief: boolean;
  reasons: string[];
};

const STATUS_RANK: Record<EligibilityStatus, number> = {
  "Likely eligible": 0,
  "Needs attorney review": 1,
  "Needs manual review": 2,
  "Likely not eligible": 3,
};

function raise(status: EligibilityStatus, floor: EligibilityStatus): EligibilityStatus {
  return STATUS_RANK[floor] > STATUS_RANK[status] ? floor : status;
}

function yesNo(value: unknown): YesNoAnswer {
  return value === "yes" || value === "no" ? value : "";
}

function normalize(input: ScreeningInput | null | undefined): Normalized {
  const source = input ?? ({} as ScreeningInput);
  const flags = {} as Record<FlagKey, boolean>;
  const rawFlags = source.flags ?? {};
  for (const key of FLAG_KEYS) flags[key] = rawFlags[key] === true;
  const additional = Array.isArray(source.additionalCases) ? source.additionalCases : [];
  return {
    recordType: typeof source.recordType === "string" ? source.recordType.trim() : "",
    serviceType: typeof source.serviceType === "string" ? source.serviceType.trim() : "",
    probationCompleted: yesNo(source.probationCompleted),
    outstandingFines: yesNo(source.outstandingFines),
    currentlyOnProbation: yesNo(source.currentlyOnProbation),
    multipleCases: yesNo(source.multipleCases),
    additionalCases: additional.map((item) => ({
      recordType: item && typeof item.recordType === "string" ? item.recordType.trim() : "",
    })),
    flags,
  };
}

function route(partial: Omit<BaseRoute, "onProbationBlocksRelief"> & { onProbationBlocksRelief?: boolean }): BaseRoute {
  return { onProbationBlocksRelief: false, ...partial };
}

/**
 * The guide has no "Wobbler" record type. Felony Reduction (17(b)) plus a
 * felony record is treated as that row. Early termination is not in the
 * guide; when the client is actually on supervision it stays manual, because
 * being on probation is the point of that service and is not a 1203.4 blocker.
 */
function baseRoute(input: Normalized): BaseRoute {
  const probationDone = input.probationCompleted === "yes";
  const onSupervision = input.currentlyOnProbation === "yes";
  const offSupervision = input.currentlyOnProbation === "no";
  const recordType = input.recordType;

  if (input.serviceType === FELONY_REDUCTION) {
    if (recordType === FELONY) {
      const reasons = [
        "They asked for a felony reduction and the record is a felony. That matches Penal Code 17(b) plus 1203.4, forms CR-181 and CR-180. The routing guide requires attorney review.",
      ];
      if (onSupervision) {
        reasons.push(
          "They are currently on probation or parole. The 1203.4 dismissal has to wait until supervision ends. Whether the reduction can go ahead now is an attorney decision."
        );
      } else if (!probationDone) {
        reasons.push(
          "Probation is not shown as completed. Confirm that before relying on the 1203.4 part of this pathway."
        );
      }
      return route({
        pathway: PATHWAYS.wobblerReview,
        family: "17b",
        disposition: "attorney",
        reasons,
      });
    }
    const described = recordType || "blank";
    return route({
      pathway: PATHWAYS.manual,
      family: "none",
      disposition: "manual",
      reasons: [
        `They asked for a felony reduction, but the record type is ${described}. Confirm it is a wobbler felony before using CR-181 and CR-180.`,
      ],
    });
  }

  if (input.serviceType === EARLY_TERMINATION && onSupervision) {
    return route({
      pathway: PATHWAYS.manual,
      family: "none",
      disposition: "manual",
      reasons: [
        "They asked for early termination and are currently on probation or parole. The routing guide has no court form for that request, so it needs manual review.",
      ],
    });
  }

  if (recordType === MISDEMEANOR) {
    if (probationDone && offSupervision) {
      return route({
        pathway: PATHWAYS.dismissalAuto,
        family: "1203.4",
        disposition: "auto",
        reasons: [
          "The record is a misdemeanor and probation was completed. That matches Penal Code 1203.4, form CR-180, which the routing guide auto-routes.",
        ],
      });
    }
    if (onSupervision) {
      return route({
        pathway: PATHWAYS.dismissalAuto,
        family: "1203.4",
        disposition: "auto",
        onProbationBlocksRelief: true,
        reasons: [
          "The record is a misdemeanor, so the usual petition is Penal Code 1203.4, form CR-180.",
        ],
      });
    }
    if (probationDone) {
      return route({
        pathway: PATHWAYS.dismissalReview,
        family: "1203.4",
        disposition: "manual",
        reasons: [
          "The record is a misdemeanor and probation was completed, which points to Penal Code 1203.4, form CR-180. They did not say whether they are currently on probation or parole, so this needs manual review.",
        ],
      });
    }
    return route({
      pathway: PATHWAYS.manual,
      family: "none",
      disposition: "manual",
      reasons: [
        "The record is a misdemeanor, but probation is not shown as completed and they are not currently on supervision. It is unclear whether probation was never ordered or was not finished, so this needs manual review.",
      ],
    });
  }

  if (recordType === INFRACTION) {
    // The guide's infraction row is "no probation imposed". Completed
    // probation means probation was imposed, so 1203.4 is the closer statute
    // whether or not they also answered the supervision question.
    if (probationDone) {
      return route({
        pathway: PATHWAYS.dismissalReview,
        family: "1203.4",
        disposition: "attorney",
        onProbationBlocksRelief: onSupervision,
        reasons: [
          "The record is an infraction and they completed probation. The auto-route for infractions is only when probation was not imposed. Penal Code 1203.4, form CR-180, is the closer fit and needs attorney review.",
        ],
      });
    }
    if (onSupervision) {
      return route({
        pathway: PATHWAYS.infractionAuto,
        family: "1203.4a",
        disposition: "auto",
        onProbationBlocksRelief: true,
        reasons: [
          "The record is an infraction, so the usual petition is Penal Code 1203.4a, form CR-180.",
        ],
      });
    }
    if (offSupervision) {
      return route({
        pathway: PATHWAYS.infractionAuto,
        family: "1203.4a",
        disposition: "auto",
        reasons: [
          "The record is an infraction and probation was not imposed. That matches Penal Code 1203.4a, form CR-180, which the routing guide auto-routes.",
        ],
      });
    }
    return route({
      pathway: PATHWAYS.manual,
      family: "none",
      disposition: "manual",
      reasons: [
        "The record is an infraction, which usually uses Penal Code 1203.4a when no probation was imposed. Probation status was left blank, so this needs manual review.",
      ],
    });
  }

  if (recordType === FELONY) {
    if (probationDone && offSupervision) {
      return route({
        pathway: PATHWAYS.dismissalReview,
        family: "1203.4",
        disposition: "attorney",
        reasons: [
          "The record is a felony and probation was completed. That matches Penal Code 1203.4, form CR-180. The routing guide requires attorney review before filing.",
        ],
      });
    }
    if (onSupervision) {
      return route({
        pathway: PATHWAYS.dismissalReview,
        family: "1203.4",
        disposition: "attorney",
        onProbationBlocksRelief: true,
        reasons: [
          "The record is a felony, so the usual petition is Penal Code 1203.4, form CR-180, and the routing guide requires attorney review.",
        ],
      });
    }
    if (probationDone) {
      return route({
        pathway: PATHWAYS.dismissalReview,
        family: "1203.4",
        disposition: "manual",
        reasons: [
          "The record is a felony and probation was completed, which points to Penal Code 1203.4, form CR-180. They did not say whether they are currently on probation or parole, so this needs manual review.",
        ],
      });
    }
    return route({
      pathway: PATHWAYS.manual,
      family: "none",
      disposition: "manual",
      reasons: [
        "The record is a felony, but probation is not shown as completed. The felony route in the guide requires completed probation, so this needs manual review.",
      ],
    });
  }

  if (recordType === ARREST_ONLY) {
    return route({
      pathway: PATHWAYS.arrestAuto,
      family: "851.91",
      disposition: "auto",
      reasons: [
        "The record is an arrest with no conviction. That matches Penal Code 851.91, petition CR-409 and proposed order CR-410, which the routing guide auto-routes.",
      ],
    });
  }

  if (recordType === JUVENILE) {
    return route({
      pathway: PATHWAYS.manual,
      family: "none",
      disposition: "manual",
      reasons: [
        "The record is juvenile. The adult forms in the routing guide do not apply. Juvenile sealing is a different process and needs manual review.",
      ],
    });
  }

  if (recordType === OTHER) {
    return route({
      pathway: PATHWAYS.manual,
      family: "none",
      disposition: "manual",
      reasons: [
        "The record type is Other. The routing guide sends unclear or other record types, including anything the client is not sure about, to manual review.",
      ],
    });
  }

  if (!recordType) {
    return route({
      pathway: PATHWAYS.manual,
      family: "none",
      disposition: "manual",
      reasons: ["No record type was selected, so a petition cannot be chosen automatically."],
    });
  }

  return route({
    pathway: PATHWAYS.manual,
    family: "none",
    disposition: "manual",
    reasons: ["The record type is not one this form lists, so this needs manual review."],
  });
}

function serviceMismatchReason(input: Normalized, family: Family): string | null {
  if (!input.serviceType) return null;
  const looksLikeConviction =
    input.recordType === MISDEMEANOR ||
    input.recordType === FELONY ||
    input.recordType === INFRACTION;
  // Probation can be too unclear to pick a statute. Record Sealing on a
  // conviction is still a mismatch staff need to see.
  if (family === "none") {
    if (input.serviceType === RECORD_SEALING && looksLikeConviction) {
      return "They chose Record Sealing. On this form that service is for an arrest that did not end in a conviction, while this record looks like a conviction. An attorney should confirm which petition fits.";
    }
    return null;
  }
  const expected: ServiceType | null =
    family === "17b"
      ? FELONY_REDUCTION
      : family === "851.91"
        ? RECORD_SEALING
        : family === "1203.4" || family === "1203.4a"
          ? EXPUNGEMENT
          : null;
  if (!expected || input.serviceType === expected) return null;
  if (input.serviceType === EARLY_TERMINATION) {
    return "They asked for early termination of probation, but they are not currently on probation or parole. The record type points to a different petition, so an attorney should confirm what they need.";
  }
  if (input.serviceType === RECORD_SEALING) {
    return "They chose Record Sealing. On this form that service is for an arrest that did not end in a conviction, while this record looks like a conviction. An attorney should confirm which petition fits.";
  }
  if (input.serviceType === EXPUNGEMENT && family === "851.91") {
    return "They chose Expungement, which is for a conviction. This record is an arrest with no conviction, which usually uses the sealing petition. An attorney should confirm which one they need.";
  }
  if (input.serviceType === FELONY_REDUCTION) {
    return "They chose felony reduction, but this record does not follow the 17(b) pathway. An attorney should confirm which petition fits.";
  }
  return "The service they chose does not match the pathway for this record type. An attorney should confirm which petition fits.";
}

function additionalCaseNotes(cases: readonly { recordType: string }[]): {
  floor: EligibilityStatus | null;
  reasons: string[];
} {
  let felony = false;
  let unclear = false;
  for (const item of cases) {
    if (item.recordType === FELONY) felony = true;
    else if (
      !item.recordType ||
      (item.recordType !== MISDEMEANOR &&
        item.recordType !== INFRACTION &&
        item.recordType !== ARREST_ONLY)
    ) {
      unclear = true;
    }
  }
  const reasons: string[] = [];
  let floor: EligibilityStatus | null = null;
  if (felony) {
    reasons.push("An additional case is a felony. That case needs attorney review on its own.");
    floor = "Needs attorney review";
  }
  if (unclear) {
    reasons.push(
      "An additional case has no record type, or a type that is not a standard misdemeanor, infraction, or arrest. That part needs manual review."
    );
    floor = "Needs manual review";
  }
  return { floor, reasons };
}

export function screenEligibility(input: ScreeningInput): ScreeningResult {
  const answers = normalize(input);
  const base = baseRoute(answers);
  const reasons = [...base.reasons];

  let status: EligibilityStatus =
    base.disposition === "auto"
      ? "Likely eligible"
      : base.disposition === "attorney"
        ? "Needs attorney review"
        : "Needs manual review";

  if (base.onProbationBlocksRelief) {
    reasons.push(
      "They are currently on probation or parole. This kind of dismissal is not available while supervision is still going."
    );
    if (answers.probationCompleted === "yes") {
      reasons.push(
        "They also answered that probation was completed. Current supervision is treated as the blocker until someone confirms which answer is right."
      );
    }
  }
  if (answers.flags.warrants) {
    reasons.push("They reported an active warrant. Relief should wait until the warrant is cleared.");
  }
  if (answers.flags.pending) {
    reasons.push(
      "They reported a pending case. A dismissal or arrest-sealing petition requires that no case is currently open."
    );
  }
  if (base.onProbationBlocksRelief || answers.flags.warrants || answers.flags.pending) {
    status = "Likely not eligible";
  }

  if (answers.flags.sexOffense) {
    reasons.push(
      "They reported a sex offense. Many offenses that require registration under Penal Code 290 cannot be dismissed under Penal Code 1203.4. An attorney needs to check the code section."
    );
    status = raise(status, "Needs attorney review");
  }
  if (answers.flags.violentOffense) {
    reasons.push(
      "They reported a violent offense. Some violent felonies cannot be dismissed this way. An attorney needs to check the code section."
    );
    status = raise(status, "Needs attorney review");
  }
  if (answers.flags.federal) {
    reasons.push(
      "They reported a federal offense. These California forms do not cover federal convictions. An attorney should confirm whether this case is the federal one."
    );
    status = raise(status, "Needs attorney review");
  }
  if (answers.flags.priorExpungements) {
    reasons.push(
      "They reported a prior expungement. That does not by itself block a new petition, but an attorney should confirm it was a different case."
    );
    status = raise(status, "Needs attorney review");
  }

  if (answers.outstandingFines === "yes") {
    reasons.push(
      "They reported outstanding fines or restitution. Unpaid restitution can block a dismissal, and the form does not say which balance is unpaid. An attorney should check."
    );
    status = raise(status, "Needs attorney review");
  }

  const mismatch = serviceMismatchReason(answers, base.family);
  if (mismatch) {
    reasons.push(mismatch);
    status = raise(status, "Needs attorney review");
  } else if (
    answers.serviceType === EARLY_TERMINATION &&
    answers.currentlyOnProbation !== "yes" &&
    base.family === "none"
  ) {
    reasons.push(
      "They asked for early termination of probation, but they are not currently on probation or parole. The routing guide has no form for that, so this stays in manual review."
    );
  }

  // Being on probation does not by itself bar sealing a separate arrest.
  // A completed-probation answer on an arrest-only record is a contradiction.
  if (base.family === "851.91" && answers.currentlyOnProbation === "yes") {
    reasons.push(
      "They are currently on probation or parole. That usually means another case exists. Sealing this arrest may still be possible, but an attorney should check before anyone relies on the auto-route."
    );
    status = raise(status, "Needs attorney review");
  }
  if (base.family === "851.91" && answers.probationCompleted === "yes") {
    reasons.push(
      "They said probation was completed. An arrest with no conviction usually does not have probation. An attorney should confirm this is not a conviction."
    );
    status = raise(status, "Needs attorney review");
  }

  const multi =
    answers.multipleCases === "yes" || answers.additionalCases.length > 0;
  if (multi) {
    if (answers.additionalCases.length === 0) {
      reasons.push(
        "They said they have more than one case, but no other cases were listed. Each case needs its own petition, so this is flagged for attorney review."
      );
    } else {
      const count = answers.additionalCases.length + 1;
      reasons.push(
        `They reported ${count} cases. Each case needs its own petition, so this is flagged for attorney review.`
      );
    }
    const extra = additionalCaseNotes(answers.additionalCases);
    reasons.push(...extra.reasons);
    if (extra.floor) status = raise(status, extra.floor);
  }

  if (status === "Likely not eligible" && base.pathway.includes("(auto-route)")) {
    reasons.push("Do not auto-route this intake. Follow the eligibility status above.");
  }

  return {
    status,
    pathway: base.pathway,
    needsAttorneyReview: status !== "Likely eligible" || multi,
    reasons,
  };
}

function clip(text: string): string {
  return text.length <= 1800 ? text : `${text.slice(0, 1799)}…`;
}

export function screeningBlocks(result: ScreeningResult): ScreeningBlock[] {
  const review = result.needsAttorneyReview ? "Yes" : "No";
  return [
    { type: "heading_2", text: "Eligibility screening (suggested)" },
    {
      type: "paragraph",
      text: "For staff and the supervising attorney. This is a suggestion only. The client sees a plain-language qualification result, not these staff notes. A supervising attorney still signs off before anything is filed.",
    },
    { type: "bulleted_list_item", text: `Eligibility status: ${result.status}` },
    { type: "bulleted_list_item", text: `Suggested pathway: ${result.pathway}` },
    { type: "bulleted_list_item", text: `Needs attorney review: ${review}` },
    ...result.reasons.map(
      (reason): ScreeningBlock => ({ type: "bulleted_list_item", text: clip(reason) })
    ),
  ];
}

export function notionSchemaProperties(dataSource: unknown): Record<string, unknown> | null {
  if (!dataSource || typeof dataSource !== "object") return null;
  const properties = (dataSource as { properties?: unknown }).properties;
  if (!properties || typeof properties !== "object" || Array.isArray(properties)) return null;
  return properties as Record<string, unknown>;
}

function propertyType(value: unknown): string {
  if (!value || typeof value !== "object") return "";
  const type = (value as { type?: unknown }).type;
  return typeof type === "string" ? type : "";
}

function optionNames(value: unknown, type: string): string[] | null {
  if (!value || typeof value !== "object") return null;
  const bucket = (value as Record<string, unknown>)[type];
  if (!bucket || typeof bucket !== "object") return null;
  const options = (bucket as { options?: unknown }).options;
  if (!Array.isArray(options)) return null;
  const names: string[] = [];
  for (const option of options) {
    if (!option || typeof option !== "object") continue;
    const name = (option as { name?: unknown }).name;
    if (typeof name === "string") names.push(name);
  }
  return names;
}

function richText(content: string): NotionPropertyUpdate {
  return { rich_text: [{ text: { content: content.slice(0, 2000) } }] };
}

function textProperty(value: unknown, content: string): NotionPropertyUpdate | null {
  const type = propertyType(value);
  if (type === "rich_text") return richText(content);
  if (type === "select") return { select: { name: content } };
  if (type === "status") {
    const names = optionNames(value, "status");
    if (names?.includes(content)) return { status: { name: content } };
    return null;
  }
  return null;
}

/**
 * Properties to send only when the column exists and the type can hold the
 * value. Missing columns are omitted. Select options are sent by name.
 * Status options are sent only when that option already exists, because
 * Notion does not create new status options on its own.
 */
export function screeningNotionProperties(
  schema: Record<string, unknown> | null | undefined,
  result: ScreeningResult
): Record<string, NotionPropertyUpdate> {
  if (!schema) return {};
  const properties: Record<string, NotionPropertyUpdate> = {};
  const status = textProperty(schema[NOTION_ELIGIBILITY_PROPERTIES.status], result.status);
  if (status) properties[NOTION_ELIGIBILITY_PROPERTIES.status] = status;
  const pathway = textProperty(schema[NOTION_ELIGIBILITY_PROPERTIES.pathway], result.pathway);
  if (pathway) properties[NOTION_ELIGIBILITY_PROPERTIES.pathway] = pathway;
  const review = schema[NOTION_ELIGIBILITY_PROPERTIES.needsAttorneyReview];
  if (propertyType(review) === "checkbox") {
    properties[NOTION_ELIGIBILITY_PROPERTIES.needsAttorneyReview] = {
      checkbox: result.needsAttorneyReview,
    };
  }
  return properties;
}

/** A checkbox column is set only when that exact property already exists. */
export function checkboxIfPresent(
  schema: Record<string, unknown> | null | undefined,
  name: string,
  checked: boolean
): Record<string, NotionPropertyUpdate> {
  if (!schema || propertyType(schema[name]) !== "checkbox") return {};
  return { [name]: { checkbox: checked } };
}

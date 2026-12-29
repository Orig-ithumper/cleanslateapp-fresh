/**
 * Eligibility suggestion used after a free intake is submitted.
 * A payment link is offered only when the status is Likely eligible and the
 * intake is not flagged for review. Staff still see the full screening notes.
 *
 * Pathways follow the May 2026 routing guide, using this form's fields:
 * record type, probation answers, the service the client chose, the
 * dismissal statement they picked, and the flags in catalog.ts. The guide
 * was written for an older intake, so a few branches are assumptions.
 * Those are noted where they are decided.
 */

import { FLAG_KEYS, type FlagKey, type ServiceType } from "./catalog.ts";
import type { RecordType } from "./intake-options.ts";
import { staffConfirmationConflicts } from "./relief-conflict.ts";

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
  infractionReview: "PC 1203.4a / CR-180 (attorney review)",
  countyJailReview: "PC 1203.41 / CR-180 (attorney review)",
  statePrisonReview: "PC 1203.42 / CR-180 (attorney review)",
  deferredEntryReview: "PC 1203.43 / CR-180 (attorney review)",
  traffickingReview: "PC 1203.49 / CR-180 (attorney review)",
  wobblerReview: "PC 17(b) + 1203.4 / CR-181 + CR-180 (attorney review)",
  arrestAuto: "PC 851.91 / CR-409 (CR-410 proposed order) (auto-route)",
  manual: "Manual review",
} as const;

export type SuggestedPathway = (typeof PATHWAYS)[keyof typeof PATHWAYS];

export const NOTION_ELIGIBILITY_PROPERTIES = {
  status: "Eligibility Status",
  pathway: "Suggested Pathway",
  needsAttorneyReview: "Needs Attorney Review",
  clientOutcome: "Client outcome",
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
  /** Dismissal statement from the relief step. Blank keeps the older routing. */
  reliefStatute?: string;
  reliefBasis?: string;
};

export type ScreeningResult = {
  status: EligibilityStatus;
  pathway: SuggestedPathway;
  needsAttorneyReview: boolean;
  reasons: string[];
  /** True when the dismissal choice contradicts the other answers and staff should confirm. */
  reliefAnswerConflict?: boolean;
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
  reliefStatute: string;
  reliefBasis: string;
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
    reliefStatute: typeof source.reliefStatute === "string" ? source.reliefStatute.trim() : "",
    reliefBasis: typeof source.reliefBasis === "string" ? source.reliefBasis.trim() : "",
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

function isConvictionRecord(recordType: string): boolean {
  return recordType === MISDEMEANOR || recordType === FELONY || recordType === INFRACTION;
}

function raiseFloor(
  current: EligibilityStatus | null,
  next: EligibilityStatus
): EligibilityStatus {
  if (!current) return next;
  return STATUS_RANK[next] > STATUS_RANK[current] ? next : current;
}

function statuteLabel(statute: string): string {
  if (statute === "17(b)") return "Penal Code 17(b)";
  if (statute === "1203.3") return "Penal Code 1203.3";
  return `Penal Code ${statute}`;
}

function pathwayForChosenStatute(
  statute: string,
  autoEligible: boolean
): SuggestedPathway | null {
  if (statute === "1203.4") {
    return autoEligible ? PATHWAYS.dismissalAuto : PATHWAYS.dismissalReview;
  }
  if (statute === "1203.4a") {
    return autoEligible ? PATHWAYS.infractionAuto : PATHWAYS.infractionReview;
  }
  if (statute === "1203.41") return PATHWAYS.countyJailReview;
  if (statute === "1203.42") return PATHWAYS.statePrisonReview;
  if (statute === "1203.43") return PATHWAYS.deferredEntryReview;
  if (statute === "1203.49") return PATHWAYS.traffickingReview;
  if (statute === "17(b)") return PATHWAYS.wobblerReview;
  return null;
}

function extraCaseFitReason(statute: string, recordType: string): string | null {
  if (!recordType) return null;
  if ((statute === "1203.41" || statute === "1203.42") && recordType !== FELONY) {
    return `An additional case is a ${recordType.toLowerCase()} record. ${statuteLabel(statute)} is for a felony jail or prison sentence, so that extra case needs its own petition.`;
  }
  if (statute === "1203.4a" && recordType === FELONY) {
    return "An additional case is a felony. Penal Code 1203.4a does not cover a felony, so that extra case needs attorney review.";
  }
  if (statute === "1203.4" && recordType === ARREST_ONLY) {
    return "An additional case is an arrest with no conviction. Penal Code 1203.4 is a conviction dismissal, so that extra case needs a different petition.";
  }
  return null;
}

/**
 * The relief step stores one dismissal statement for the intake, not one per
 * additional case. Screening uses that choice for the primary record and then
 * checks whether extra cases can share the same statute.
 *
 * A blank statute keeps the older record-type routing so unfinished drafts and
 * services that do not ask this question stay on the same path as before.
 */
function reliefChoiceNotes(
  input: Normalized,
  currentPathway: SuggestedPathway
): {
  pathway: SuggestedPathway;
  floor: EligibilityStatus | null;
  reasons: string[];
} {
  const statute = input.reliefStatute;
  if (!statute || statute === "1203.3") {
    return { pathway: currentPathway, floor: null, reasons: [] };
  }

  const reasons: string[] = [];
  let floor: EligibilityStatus | null = null;
  let pathway = currentPathway;
  const probationDone = input.probationCompleted === "yes";
  const noProbation = input.probationCompleted === "no";
  const offSupervision = input.currentlyOnProbation === "no";
  const conviction = isConvictionRecord(input.recordType);

  if (statute === "17(b)") {
    if (input.serviceType === FELONY_REDUCTION && input.recordType === FELONY) {
      return { pathway: currentPathway, floor: null, reasons: [] };
    }
    reasons.push(
      "They asked only to reduce a felony under Penal Code 17(b), but this intake is not on the felony-reduction pathway. An attorney should confirm the request."
    );
    return {
      pathway: PATHWAYS.manual,
      floor: "Needs attorney review",
      reasons,
    };
  }

  const chosen = pathwayForChosenStatute(statute, false);
  if (!chosen) {
    reasons.push(
      "The dismissal they chose is not one this screening recognizes, so this needs manual review."
    );
    return { pathway: PATHWAYS.manual, floor: "Needs manual review", reasons };
  }

  if (statute === "1203.4") {
    const probationRoute =
      (input.recordType === MISDEMEANOR || input.recordType === FELONY) && probationDone;
    const infractionWithProbation = input.recordType === INFRACTION && probationDone;
    if (input.serviceType === FELONY_REDUCTION && input.recordType === FELONY) {
      pathway = currentPathway;
    } else if (
      currentPathway === PATHWAYS.dismissalAuto &&
      input.recordType === MISDEMEANOR &&
      probationDone &&
      offSupervision
    ) {
      pathway = PATHWAYS.dismissalAuto;
    } else if (probationRoute || infractionWithProbation) {
      pathway = PATHWAYS.dismissalReview;
    } else if (conviction) {
      pathway = PATHWAYS.dismissalReview;
    }

    if (input.recordType === INFRACTION && noProbation) {
      reasons.push(
        "They asked for a Penal Code 1203.4 dismissal, which is for a case where probation was granted. This infraction is marked as probation not completed, which usually uses Penal Code 1203.4a. An attorney should confirm which petition fits."
      );
      floor = raiseFloor(floor, "Needs attorney review");
    } else if (
      (input.recordType === MISDEMEANOR || input.recordType === FELONY) &&
      noProbation &&
      offSupervision
    ) {
      reasons.push(
        "They asked for a Penal Code 1203.4 dismissal, which usually follows completed probation. Probation is not shown as completed, so this needs review before anyone relies on that petition."
      );
      floor = raiseFloor(floor, "Needs manual review");
    } else if (!conviction && input.recordType) {
      reasons.push(
        "They asked for a Penal Code 1203.4 dismissal, but this record is not a standard conviction. An attorney should confirm which petition fits."
      );
      floor = raiseFloor(floor, "Needs attorney review");
    }
  } else if (statute === "1203.4a") {
    const infractionAuto =
      input.recordType === INFRACTION &&
      !probationDone &&
      offSupervision &&
      currentPathway === PATHWAYS.infractionAuto;
    pathway = infractionAuto ? PATHWAYS.infractionAuto : PATHWAYS.infractionReview;

    if (probationDone) {
      reasons.push(
        "They asked for a Penal Code 1203.4a dismissal, which is for a case where probation was not granted. They also said probation was completed, so an attorney should confirm which petition fits."
      );
      floor = raiseFloor(floor, "Needs attorney review");
    }
    if (input.recordType === FELONY) {
      reasons.push(
        "They asked for a Penal Code 1203.4a dismissal. That statute is for a misdemeanor or infraction, not a felony. An attorney should confirm which petition fits."
      );
      floor = raiseFloor(floor, "Needs attorney review");
    } else if (!conviction && input.recordType) {
      reasons.push(
        "They asked for a Penal Code 1203.4a dismissal, but this record is not a misdemeanor or infraction. An attorney should confirm which petition fits."
      );
      floor = raiseFloor(floor, "Needs attorney review");
    } else if (input.recordType === MISDEMEANOR && !probationDone) {
      reasons.push(
        "They asked for a Penal Code 1203.4a dismissal. That can fit a misdemeanor when probation was not granted, but this intake is not a clean auto-route, so it needs review."
      );
      floor = raiseFloor(floor, "Needs manual review");
    }
  } else if (statute === "1203.41" || statute === "1203.42") {
    pathway = chosen;
    floor = raiseFloor(floor, "Needs attorney review");
    if (statute === "1203.41") {
      reasons.push(
        "They asked for dismissal under Penal Code 1203.41 after a county jail sentence. That is a different petition from the probation-based Penal Code 1203.4 route, and it needs attorney review."
      );
    } else {
      reasons.push(
        "They asked for dismissal under Penal Code 1203.42 after a state prison sentence. That is a different petition from the probation-based Penal Code 1203.4 route, and it needs attorney review."
      );
    }
    if (input.recordType && input.recordType !== FELONY) {
      reasons.push(
        `${statuteLabel(statute)} is for a felony jail or prison sentence. This record is a ${input.recordType.toLowerCase()}, so that dismissal does not fit the answers they gave.`
      );
    }
    if (probationDone) {
      reasons.push(
        `They said probation was completed, but ${statuteLabel(statute)} is for a finished jail or prison sentence rather than completed probation. An attorney should confirm the sentence.`
      );
    }
    if (input.serviceType === FELONY_REDUCTION) {
      reasons.push(
        "They also asked for a felony reduction. An attorney should confirm whether Penal Code 17(b) belongs with this jail or prison dismissal."
      );
    }
  } else if (statute === "1203.43") {
    pathway = PATHWAYS.deferredEntryReview;
    floor = raiseFloor(floor, "Needs attorney review");
    reasons.push(
      "They asked for relief under Penal Code 1203.43 after a drug deferred-entry case. That is a specialized petition and needs attorney review."
    );
  } else if (statute === "1203.49") {
    pathway = PATHWAYS.traffickingReview;
    floor = raiseFloor(floor, "Needs attorney review");
    reasons.push(
      "They asked for relief under Penal Code 1203.49 as a human-trafficking victim. That is a specialized petition and needs attorney review."
    );
  }

  if (pathway !== currentPathway && currentPathway !== PATHWAYS.manual) {
    reasons.push(
      `The suggested pathway now follows the dismissal they chose, ${statuteLabel(statute)}, instead of the probation-based default.`
    );
  }

  for (const extra of input.additionalCases) {
    const extraReason = extraCaseFitReason(statute, extra.recordType);
    if (extraReason) {
      reasons.push(extraReason);
      floor = raiseFloor(floor, extra.recordType === FELONY ? "Needs attorney review" : "Needs manual review");
    }
  }

  return { pathway, floor, reasons };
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
  let pathway = base.pathway;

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

  const relief = reliefChoiceNotes(answers, pathway);
  pathway = relief.pathway;
  reasons.push(...relief.reasons);
  if (relief.floor) {
    const prisonOrJail = answers.reliefStatute === "1203.41" || answers.reliefStatute === "1203.42";
    // Unfinished probation is the usual felony/misdemeanor manual path. A
    // 1203.41 or 1203.42 choice is a sentence question for an attorney, so
    // that conviction stays in attorney review instead of generic manual review.
    if (
      prisonOrJail &&
      isConvictionRecord(answers.recordType) &&
      status === "Needs manual review"
    ) {
      status = "Needs attorney review";
    } else {
      status = raise(status, relief.floor);
    }
  }

  const staffConflicts = staffConfirmationConflicts(answers);
  const reliefAnswerConflict = staffConflicts.length > 0;
  if (reliefAnswerConflict && status !== "Likely not eligible") {
    status = "Needs manual review";
    reasons.push(
      "The dismissal they chose does not match the other answers. Staff should confirm the mismatch before treating this as an attorney referral."
    );
    for (const conflict of staffConflicts) {
      reasons.push(conflict.message);
    }
  }

  if (status === "Likely not eligible" && pathway.includes("(auto-route)")) {
    reasons.push("Do not auto-route this intake. Follow the eligibility status above.");
  }

  return {
    status,
    pathway,
    needsAttorneyReview: status !== "Likely eligible" || multi,
    reasons,
    reliefAnswerConflict,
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
  result: ScreeningResult,
  clientOutcomeName?: string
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
  if (clientOutcomeName) {
    const outcome = clientOutcomeProperty(
      schema[NOTION_ELIGIBILITY_PROPERTIES.clientOutcome],
      clientOutcomeName
    );
    if (outcome) properties[NOTION_ELIGIBILITY_PROPERTIES.clientOutcome] = outcome;
  }
  return properties;
}

/**
 * Client outcome is optional. Select and rich text can take a new name.
 * Status is written only when that option already exists, so a new outcome
 * cannot fail the page insert.
 */
function clientOutcomeProperty(
  schemaValue: unknown,
  content: string
): NotionPropertyUpdate | null {
  const type = propertyType(schemaValue);
  if (type === "rich_text") return richText(content);
  if (type === "select") return { select: { name: content } };
  if (type === "status") {
    const names = optionNames(schemaValue, "status");
    if (names?.includes(content)) return { status: { name: content } };
    return null;
  }
  return null;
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

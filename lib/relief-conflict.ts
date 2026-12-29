/**
 * Shared dismissal-choice checks for the intake form and post-submit screening.
 * A mismatch is an answer that cannot sit with the relief statement they picked,
 * such as a misdemeanor plus the state-prison option. Felony, 17(b), and
 * prison-sentence felony cases can still need an attorney even when the
 * answers are consistent.
 */

export type ReliefConflictFix =
  | "recordType"
  | "reliefStatute"
  | "probationCompleted"
  | "additionalCases";

export type ReliefAnswerConflict = {
  message: string;
  fix: ReliefConflictFix;
};

export type ReliefConflictInput = {
  recordType?: string;
  serviceType?: string;
  probationCompleted?: string;
  currentlyOnProbation?: string;
  reliefStatute?: string;
  reliefBasis?: string;
  additionalCases?: readonly { recordType?: string }[];
};

function text(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

function sentenceOption(statute: string): string {
  return statute === "1203.42" ? "state prison" : "county jail sentence";
}

function recordLabel(recordType: string): string {
  if (recordType === "Misdemeanor") return "a misdemeanor";
  if (recordType === "Felony") return "a felony";
  if (recordType === "Infraction") return "an infraction";
  if (recordType === "Arrest Only") return "an arrest with no conviction";
  if (recordType === "Juvenile") return "a juvenile record";
  if (recordType) return `a ${recordType.toLowerCase()} record`;
  return "this record";
}

/** True when a submitted conflict should stay on the existing attorney path. */
export function keepsAttorneyReferral(input: ReliefConflictInput): boolean {
  const recordType = text(input.recordType);
  const serviceType = text(input.serviceType);
  const statute = text(input.reliefStatute);
  if (recordType === "Felony") return true;
  if (serviceType === "Felony Reduction (17(b))") return true;
  if (statute === "17(b)") return true;
  const extras = Array.isArray(input.additionalCases) ? input.additionalCases : [];
  return extras.some((item) => text(item?.recordType) === "Felony");
}

/**
 * Plain-English mismatches between the relief statement and the other answers.
 * Empty when the choice is blank or the answers can sit together.
 */
export function reliefAnswerConflicts(input: ReliefConflictInput | null | undefined): ReliefAnswerConflict[] {
  const source = input ?? {};
  const recordType = text(source.recordType);
  const statute = text(source.reliefStatute);
  const probationCompleted = text(source.probationCompleted);
  const currentlyOnProbation = text(source.currentlyOnProbation);
  if (!statute || statute === "1203.3" || statute === "17(b)") return [];

  const conflicts: ReliefAnswerConflict[] = [];
  const seen = new Set<string>();
  const add = (message: string, fix: ReliefConflictFix) => {
    if (seen.has(message)) return;
    seen.add(message);
    conflicts.push({ message, fix });
  };

  if ((statute === "1203.41" || statute === "1203.42") && recordType && recordType !== "Felony") {
    add(
      `You said this was ${recordLabel(recordType)}, but you picked the ${sentenceOption(statute)} option. Please check this.`,
      "reliefStatute"
    );
  }

  if ((statute === "1203.41" || statute === "1203.42") && probationCompleted === "yes") {
    add(
      `You said probation was completed, but you picked the ${sentenceOption(statute)} option. Please check this.`,
      "reliefStatute"
    );
  }

  if (statute === "1203.4a" && probationCompleted === "yes") {
    add(
      "You said probation was completed, but you picked the option for a case where probation was not granted. Please check this.",
      "reliefStatute"
    );
  }

  if (statute === "1203.4a" && recordType === "Felony") {
    add(
      "You said this was a felony, but you picked the no-probation option used for a misdemeanor or infraction. Please check this.",
      "reliefStatute"
    );
  }

  if (statute === "1203.4" && recordType === "Infraction" && probationCompleted === "no") {
    add(
      "You said this was an infraction and probation was not completed, but you picked the finished-probation option. Please check this.",
      "reliefStatute"
    );
  }

  if (
    statute === "1203.4" &&
    recordType &&
    recordType !== "Misdemeanor" &&
    recordType !== "Felony" &&
    recordType !== "Infraction"
  ) {
    add(
      `You said this was ${recordLabel(recordType)}, but you picked a conviction dismissal. Please check this.`,
      "recordType"
    );
  }

  if (
    statute === "1203.4a" &&
    recordType &&
    recordType !== "Misdemeanor" &&
    recordType !== "Infraction" &&
    recordType !== "Felony"
  ) {
    add(
      `You said this was ${recordLabel(recordType)}, but you picked the no-probation dismissal option. Please check this.`,
      "recordType"
    );
  }

  if (
    (statute === "1203.4" || statute === "1203.4a") &&
    currentlyOnProbation === "yes" &&
    probationCompleted === "yes"
  ) {
    add(
      "You said probation was completed and that you are still on probation or parole. Please check this.",
      "probationCompleted"
    );
  }

  const extras = Array.isArray(source.additionalCases) ? source.additionalCases : [];
  for (const extra of extras) {
    const extraType = text(extra?.recordType);
    if (!extraType) continue;
    if ((statute === "1203.41" || statute === "1203.42") && extraType !== "Felony") {
      add(
        `An additional case is ${recordLabel(extraType)}, but you picked the ${sentenceOption(statute)} option. Please check this.`,
        "additionalCases"
      );
    }
    if (statute === "1203.4a" && extraType === "Felony") {
      add(
        "An additional case is a felony, but you picked the no-probation option used for a misdemeanor or infraction. Please check this.",
        "additionalCases"
      );
    }
    if (statute === "1203.4" && extraType === "Arrest Only") {
      add(
        "An additional case is an arrest with no conviction, but you picked a conviction dismissal. Please check this.",
        "additionalCases"
      );
    }
  }

  return conflicts;
}

/** Honest-mistake conflicts that should go to staff confirmation, not attorney referral. */
export function staffConfirmationConflicts(
  input: ReliefConflictInput | null | undefined
): ReliefAnswerConflict[] {
  const conflicts = reliefAnswerConflicts(input);
  if (conflicts.length === 0 || keepsAttorneyReferral(input ?? {})) return [];
  return conflicts;
}

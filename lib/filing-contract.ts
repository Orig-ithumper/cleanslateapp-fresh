/**
 * Keys the Railway filing engine reads from intake `answers`
 * (My-Clean-Slate-Backend PR #7, app/filing/facts.py).
 * Hearing date, time, and department are omitted on purpose:
 * they are filled only after the court sets them.
 */

export const OFFENSE_CODES = [
  { value: "Penal", label: "Penal Code" },
  { value: "Vehicle", label: "Vehicle Code" },
  { value: "Health & Saf.", label: "Health and Safety Code" },
] as const;

export type OffenseCode = (typeof OFFENSE_CODES)[number]["value"];

const OFFENSE_CODE_SET = new Set<string>(OFFENSE_CODES.map((item) => item.value));

export function isOffenseCode(value: string): value is OffenseCode {
  return OFFENSE_CODE_SET.has(value);
}

export const OFFENSE_TYPES = ["Misdemeanor", "Felony", "Infraction"] as const;

export type OffenseType = (typeof OFFENSE_TYPES)[number];

const OFFENSE_TYPE_SET = new Set<string>(OFFENSE_TYPES);

export function isOffenseType(value: string): value is OffenseType {
  return OFFENSE_TYPE_SET.has(value);
}

export const RELIEF_STATUTES = [
  "1203.4",
  "1203.4a",
  "1203.41",
  "1203.42",
  "1203.43",
  "1203.49",
  "17(b)",
  "1203.3",
] as const;

export type ReliefStatute = (typeof RELIEF_STATUTES)[number];

export const RELIEF_BASES = [
  "fulfilled",
  "discharged_early",
  "interests_of_justice",
  "honest_life",
  "one_year",
  "two_years_county",
  "two_years_prison",
  "court_records",
  "declaration",
] as const;

export type ReliefBasis = (typeof RELIEF_BASES)[number];

export type ReliefChoice = {
  statute: ReliefStatute;
  basis: ReliefBasis | "";
  label: string;
  needsExplanation: boolean;
};

/** Plain-language choices that map onto CR-180 boxes. */
export const EXPUNGEMENT_RELIEF: readonly ReliefChoice[] = [
  {
    statute: "1203.4",
    basis: "fulfilled",
    label: "I finished probation.",
    needsExplanation: false,
  },
  {
    statute: "1203.4",
    basis: "discharged_early",
    label: "Probation ended early, and I did what the court ordered.",
    needsExplanation: false,
  },
  {
    statute: "1203.4",
    basis: "interests_of_justice",
    label: "I am asking the court to dismiss the case in the interest of justice.",
    needsExplanation: true,
  },
  {
    statute: "1203.4a",
    basis: "honest_life",
    label: "I was not given probation, and I have lived an honest life since.",
    needsExplanation: false,
  },
  {
    statute: "1203.4a",
    basis: "interests_of_justice",
    label: "I was not given probation, and I am asking in the interest of justice.",
    needsExplanation: true,
  },
  {
    statute: "1203.41",
    basis: "one_year",
    label: "One year has passed since I finished a county jail sentence that included mandatory supervision.",
    needsExplanation: false,
  },
  {
    statute: "1203.41",
    basis: "two_years_county",
    label: "Two years have passed since I finished a county jail sentence.",
    needsExplanation: false,
  },
  {
    statute: "1203.41",
    basis: "two_years_prison",
    label: "Two years have passed since I finished a sentence that was served in county jail after a state prison term.",
    needsExplanation: false,
  },
  {
    statute: "1203.42",
    basis: "",
    label: "I finished a state prison sentence and I am asking for dismissal under Penal Code 1203.42.",
    needsExplanation: true,
  },
  {
    statute: "1203.43",
    basis: "court_records",
    label: "A drug deferred-entry case was dismissed, and the court records are available.",
    needsExplanation: false,
  },
  {
    statute: "1203.43",
    basis: "declaration",
    label: "A drug deferred-entry case was dismissed, and I am relying on my own statement.",
    needsExplanation: false,
  },
  {
    statute: "1203.49",
    basis: "",
    label: "This was a prostitution conviction, and I was a victim of human trafficking.",
    needsExplanation: true,
  },
];

export const FELONY_REDUCTION_ONLY: ReliefChoice = {
  statute: "17(b)",
  basis: "",
  label: "Only reduce this felony to a misdemeanor.",
  needsExplanation: false,
};

export function reliefChoicesFor(serviceType: string): readonly ReliefChoice[] {
  if (serviceType === "Felony Reduction (17(b))") {
    return [FELONY_REDUCTION_ONLY, ...EXPUNGEMENT_RELIEF];
  }
  if (serviceType === "Expungement") return EXPUNGEMENT_RELIEF;
  return [];
}

export function matchRelief(serviceType: string, statute: string, basis: string): ReliefChoice | null {
  return (
    reliefChoicesFor(serviceType).find((choice) => choice.statute === statute && choice.basis === basis) ??
    null
  );
}

export function reliefSummary(statute: string, basis: string, sealingBasis = ""): string {
  if (sealingBasis === "matter_of_right") {
    return "Seal the arrest as a matter of right. I was not convicted.";
  }
  if (sealingBasis === "interests_of_justice" || (!statute && basis === "interests_of_justice")) {
    return "Ask the court to seal the arrest in the interests of justice.";
  }
  const found = [...EXPUNGEMENT_RELIEF, FELONY_REDUCTION_ONLY].find(
    (choice) => choice.statute === statute && choice.basis === basis
  );
  if (found) return found.label;
  if (statute === "1203.3") return "End probation early.";
  if (!statute && !basis) return "Not selected";
  return [statute, basis].filter(Boolean).join(" · ");
}

export const SEALING_BASES = [
  {
    value: "matter_of_right",
    label: "Seal the arrest as a matter of right. I was not convicted.",
  },
  {
    value: "interests_of_justice",
    label: "Ask the court to seal the arrest in the interests of justice.",
  },
] as const;

export type SealingBasis = (typeof SEALING_BASES)[number]["value"];

export const SAN_DIEGO_BRANCHES = [
  { value: "Central", label: "Central (downtown San Diego)" },
  { value: "Kearny Mesa", label: "Kearny Mesa" },
  { value: "East", label: "East County (El Cajon)" },
  { value: "North", label: "North County (Vista)" },
  { value: "South", label: "South County (Chula Vista)" },
] as const;

const SAN_DIEGO_BRANCH_SET = new Set<string>(SAN_DIEGO_BRANCHES.map((item) => item.value));

export function isSanDiegoBranch(value: string): boolean {
  return SAN_DIEGO_BRANCH_SET.has(value);
}

export const SERVER_ADDRESS_KINDS = [
  { value: "home", label: "Home address" },
  { value: "business", label: "Business address" },
] as const;

export type ServerAddressKind = (typeof SERVER_ADDRESS_KINDS)[number]["value"];

export const SERVICE_METHODS = [
  { value: "usps", label: "U.S. Postal Service" },
  { value: "mail_drop", label: "A business mail drop" },
  { value: "personal", label: "Handed to someone in person" },
] as const;

export type ServiceMethod = (typeof SERVICE_METHODS)[number]["value"];

export const RESTITUTION_CHOICES = [
  { value: "paid", label: "I paid the restitution the court ordered" },
  { value: "none", label: "The court did not order restitution" },
] as const;

export type RestitutionStatus = (typeof RESTITUTION_CHOICES)[number]["value"];

export const US_STATES = [
  ["AL", "Alabama"],
  ["AK", "Alaska"],
  ["AZ", "Arizona"],
  ["AR", "Arkansas"],
  ["CA", "California"],
  ["CO", "Colorado"],
  ["CT", "Connecticut"],
  ["DE", "Delaware"],
  ["DC", "District of Columbia"],
  ["FL", "Florida"],
  ["GA", "Georgia"],
  ["HI", "Hawaii"],
  ["ID", "Idaho"],
  ["IL", "Illinois"],
  ["IN", "Indiana"],
  ["IA", "Iowa"],
  ["KS", "Kansas"],
  ["KY", "Kentucky"],
  ["LA", "Louisiana"],
  ["ME", "Maine"],
  ["MD", "Maryland"],
  ["MA", "Massachusetts"],
  ["MI", "Michigan"],
  ["MN", "Minnesota"],
  ["MS", "Mississippi"],
  ["MO", "Missouri"],
  ["MT", "Montana"],
  ["NE", "Nebraska"],
  ["NV", "Nevada"],
  ["NH", "New Hampshire"],
  ["NJ", "New Jersey"],
  ["NM", "New Mexico"],
  ["NY", "New York"],
  ["NC", "North Carolina"],
  ["ND", "North Dakota"],
  ["OH", "Ohio"],
  ["OK", "Oklahoma"],
  ["OR", "Oregon"],
  ["PA", "Pennsylvania"],
  ["RI", "Rhode Island"],
  ["SC", "South Carolina"],
  ["SD", "South Dakota"],
  ["TN", "Tennessee"],
  ["TX", "Texas"],
  ["UT", "Utah"],
  ["VT", "Vermont"],
  ["VA", "Virginia"],
  ["WA", "Washington"],
  ["WV", "West Virginia"],
  ["WI", "Wisconsin"],
  ["WY", "Wyoming"],
] as const;

const US_STATE_SET = new Set<string>(US_STATES.map(([code]) => code));

export function isUsState(value: string): boolean {
  return US_STATE_SET.has(value);
}

export const MAX_OFFENSES = 5;
export const MAX_SERVICE_AGENCIES = 4;

export const CASE_NUMBER_WARNING =
  "Add the case number when you have it. The court packet cannot be printed until each case has a number. You can continue and come back to this.";

export const SERVICE_DATE_WARNING =
  "Leave this blank if the papers have not been mailed yet. The date on the proof of service has to be the day they are actually sent.";

export const ARREST_REPORT_WARNING =
  "The police report number helps the court find the arrest. You can continue without it.";

export function needsConvictionFacts(serviceType: string): boolean {
  return serviceType !== "Record Sealing";
}

export function needsReliefChoice(serviceType: string): boolean {
  return serviceType === "Expungement" || serviceType === "Felony Reduction (17(b))";
}

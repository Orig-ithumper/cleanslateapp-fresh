import {
  CALIFORNIA,
  CONTACT_METHODS,
  FLAG_KEYS,
  type ContactMethod,
  type FlagKey,
  type ServiceType,
  serviceByType,
} from "./catalog.ts";
import {
  ARREST_REPORT_WARNING,
  CASE_NUMBER_WARNING,
  MAX_OFFENSES,
  MAX_SERVICE_AGENCIES,
  SERVICE_DATE_WARNING,
  isOffenseCode,
  isOffenseType,
  isSanDiegoBranch,
  isUsState,
  matchRelief,
  needsConvictionFacts,
  needsReliefChoice,
  type ReliefBasis,
  type ReliefStatute,
  type RestitutionStatus,
  type SealingBasis,
  type ServerAddressKind,
  type ServiceMethod,
} from "./filing-contract.ts";
import {
  DESCRIPTION_MAX,
  INCIDENT_YEAR_START,
  MAX_ADDITIONAL_CASES,
  TERMS_TEXT,
  isCaCounty,
  isRecordType,
  isReferralSource,
} from "./intake-options.ts";
import {
  MAX_COURT_DOCS,
  type UploadKind,
  isStoredIntakePath,
} from "./uploads.ts";

export { TERMS_TEXT };

export type FieldErrors = Partial<Record<string, string>>;

export type YesNo = "" | "yes" | "no";

export type MailingAddress = {
  street: string;
  city: string;
  state: string;
  zip: string;
};

export type Offense = {
  code: string;
  section: string;
  offenseType: string;
  reduceToMisdemeanor: YesNo;
  reduceToInfraction: YesNo;
  description: string;
  convictionDate: string;
};

export type ServiceAgency = {
  name: string;
  address: MailingAddress;
};

export type AdditionalCase = {
  caseNumber: string;
  /** Kept for the existing review screen. Same county as countyOfConviction. */
  county: string;
  countyOfConviction: string;
  year: string;
  recordType: string;
  convictionDate: string;
  courtBranch: string;
  reduceToMisdemeanor: YesNo;
  reduceToInfraction: YesNo;
  offenses: Offense[];
};

export type IntakeWarnings = {
  caseNumber?: string;
  additionalCaseNumbers?: string;
  serviceDate?: string;
  arrestReportNumber?: string;
};

export type ValidIntake = {
  serviceType: ServiceType;
  state: typeof CALIFORNIA.name;
  fullName: string;
  dob: string;
  email: string;
  phone: string;
  contactMethod: ContactMethod | "";
  /**
   * Last 4 of SSN. Null when the customer left it blank.
   * For a San Diego case this is the last 4 of ssnFull.
   * Never write this to Notion.
   */
  ssn4: string | null;
  /**
   * Full 9-digit SSN, digits only. Set only for a San Diego County case
   * (county of filing, county of conviction, or an additional case in San Diego).
   * Null for every other county, even if the client sent a value.
   * Never write this to Notion, logs, or Stripe metadata.
   */
  ssnFull: string | null;
  recordType: string;
  caseNumber: string;
  /** County of filing. This is the County property and the filing-engine county. */
  county: string;
  countyResidence: string;
  countyFiling: string;
  countyConviction: string;
  courtBranch: string;
  year: string;
  convictionDate: string;
  mailingAddress: MailingAddress;
  alias: string;
  driverLicense: string;
  placeOfBirth: string;
  probationNumber: string;
  daCaseNumber: string;
  offenses: Offense[];
  reduceToMisdemeanor: YesNo;
  reduceToInfraction: YesNo;
  reliefStatute: ReliefStatute | "";
  reliefBasis: ReliefBasis | "";
  interestsOfJusticeExplanation: string;
  arrestDate: string;
  arrestLocation: string;
  arrestAgency: string;
  arrestReportNumber: string;
  arrestOffenses: string;
  prosecutorFiled: YesNo;
  prosecutorCharges: string;
  sealingBasis: SealingBasis | "";
  earlyTerminationReasons: string;
  probationStartDate: string;
  probationLength: string;
  restitution: RestitutionStatus | "";
  noNewOffenses: YesNo;
  employment: string;
  education: string;
  serverName: string;
  serverStreet: string;
  serverCity: string;
  serverState: string;
  serverZip: string;
  serverAddressKind: ServerAddressKind | "";
  serviceMethod: ServiceMethod | "";
  serviceDate: string;
  serviceCity: string;
  serviceState: string;
  serverSignature: string;
  serviceAgencies: ServiceAgency[];
  caseDescription: string;
  probationCompleted: YesNo;
  outstandingFines: YesNo;
  currentlyOnProbation: YesNo;
  multipleCases: YesNo;
  additionalCases: AdditionalCase[];
  courtDocs: string[];
  governmentId: string | null;
  /** Optional. Blank when the client skipped the question. */
  veteran: YesNo;
  /** Private Blob path. Present only when veteran is yes and a file was uploaded. */
  dd214: string | null;
  referralSource: string;
  agreedToTerms: true;
  signature: string;
  signDate: string;
  acknowledged: true;
  flags: Record<FlagKey, boolean>;
  submissionId: string | null;
  returnToken: string | null;
};

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const UUID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const SIGNATURE_PREFIX = "data:image/png;base64,";
const SIGN_DATE = /^[A-Za-z]+ \d{1,2}, \d{4}$/;

export const SAN_DIEGO_COUNTY = "San Diego";

const SSN_FULL_ERROR = "Enter the 9-digit Social Security number as XXX-XX-XXXX.";
const SSN_LAST4_ERROR = "Last 4 of SSN must be 4 digits.";
const SSN_LAST4_FULL_ERROR =
  "Enter only the last 4 digits. Do not enter a full Social Security number.";

export function ssnDigits(value: string): string {
  return value.replace(/\D/g, "");
}

/** Shows digits as XXX-XX-XXXX while the person is typing. Extra digits are dropped. */
export function formatSsnInput(raw: string): string {
  const digits = ssnDigits(raw).slice(0, 9);
  if (digits.length <= 3) return digits;
  if (digits.length <= 5) return `${digits.slice(0, 3)}-${digits.slice(3)}`;
  return `${digits.slice(0, 3)}-${digits.slice(3, 5)}-${digits.slice(5)}`;
}

/**
 * San Diego Superior Court form CRM-205 is used when the court county is San
 * Diego. The filing engine treats county of conviction as that court, and
 * falls back to the county of filing. An additional case in San Diego is a
 * San Diego conviction as well. County of residence does not select the form.
 */
export function sanDiegoRequiresFullSsn(parts: {
  countyFiling: string;
  countyConviction: string;
  additionalCases?: readonly { county?: string; countyOfConviction?: string }[];
}): boolean {
  if (parts.countyFiling === SAN_DIEGO_COUNTY || parts.countyConviction === SAN_DIEGO_COUNTY) {
    return true;
  }
  return (parts.additionalCases ?? []).some(
    (item) =>
      item.countyOfConviction === SAN_DIEGO_COUNTY || item.county === SAN_DIEGO_COUNTY
  );
}

/**
 * Reads the Social Security answer. A San Diego case requires 9 digits and
 * derives the last 4 from them. Every other county keeps the last 4 only and
 * drops a full number so it is never stored or forwarded.
 * Error text does not include the digits the person typed.
 */
function readSocialSecurity(
  record: Record<string, unknown>,
  needsFullSsn: boolean
): {
  ssn4: string | null;
  ssnFull: string | null;
  errorField: "ssn4" | "ssnFull" | null;
  error: string | null;
} {
  const fullRaw = text(record.ssnFull);
  const lastRaw = text(record.ssn4);
  const fullDigits = ssnDigits(fullRaw);
  const lastDigits = ssnDigits(lastRaw);

  if (needsFullSsn) {
    const source = fullDigits || (lastDigits.length > 4 ? lastDigits : "");
    const raw = fullRaw || (lastDigits.length > 4 ? lastRaw : "");
    if (!source || source.length !== 9 || (raw && ssnDigits(raw).length !== 9)) {
      return { ssn4: null, ssnFull: null, errorField: "ssnFull", error: SSN_FULL_ERROR };
    }
    return {
      ssn4: source.slice(-4),
      ssnFull: source,
      errorField: null,
      error: null,
    };
  }

  if (!lastRaw) {
    return { ssn4: null, ssnFull: null, errorField: null, error: null };
  }
  if (lastDigits.length > 4) {
    return { ssn4: null, ssnFull: null, errorField: "ssn4", error: SSN_LAST4_FULL_ERROR };
  }
  if (lastDigits.length !== 4 || lastDigits !== lastRaw) {
    return { ssn4: null, ssnFull: null, errorField: "ssn4", error: SSN_LAST4_ERROR };
  }
  return { ssn4: lastDigits, ssnFull: null, errorField: null, error: null };
}

export const STEP_FIELD_KEYS = [
  [
    "state",
    "fullName",
    "phone",
    "email",
    "contactMethod",
    "dob",
    "ssn4",
    "mailingAddress",
    "alias",
    "driverLicense",
    "placeOfBirth",
  ],
  [
    "serviceType",
    "recordType",
    "caseNumber",
    "countyResidence",
    "countyFiling",
    "countyConviction",
    "ssnFull",
    "courtBranch",
    "year",
    "convictionDate",
    "offenses",
    "reduceToMisdemeanor",
    "reduceToInfraction",
    "probationNumber",
    "daCaseNumber",
  ],
  [
    "caseDescription",
    "probationCompleted",
    "outstandingFines",
    "currentlyOnProbation",
    "multipleCases",
    "additionalCases",
    "ssnFull",
    "flags",
    "reliefStatute",
    "reliefBasis",
    "sealingBasis",
    "interestsOfJusticeExplanation",
    "arrestDate",
    "arrestLocation",
    "arrestAgency",
    "arrestReportNumber",
    "arrestOffenses",
    "prosecutorFiled",
    "prosecutorCharges",
    "earlyTerminationReasons",
    "probationStartDate",
    "probationLength",
    "restitution",
    "noNewOffenses",
    "employment",
    "education",
  ],
  ["courtDocs", "governmentId", "veteran", "dd214"],
  [
    "serverName",
    "serverAddress",
    "serverAddressKind",
    "serviceMethod",
    "serviceDate",
    "serviceCity",
    "serviceAgencies",
    "serverSignature",
  ],
  ["referralSource"],
  ["agreedToTerms", "acknowledged", "signature"],
] as const;

export function errorsForStep(errors: FieldErrors, step: number): FieldErrors {
  const keys = new Set<string>(STEP_FIELD_KEYS[step] ?? []);
  const picked: FieldErrors = {};
  for (const [key, message] of Object.entries(errors)) {
    if (message && keys.has(key)) picked[key] = message;
  }
  return picked;
}

/** First intake step that owns one of these field errors, or -1 when none match. */
export function firstStepWithErrors(errors: FieldErrors): number {
  return STEP_FIELD_KEYS.findIndex((keys) => keys.some((key) => Boolean(errors[key])));
}

/** Reads `{ fields }` from a 422 intake response into the form's error map. */
export function fieldErrorsFromResponse(value: unknown): FieldErrors {
  const record = asRecord(value);
  if (!record) return {};
  const errors: FieldErrors = {};
  for (const [key, message] of Object.entries(record)) {
    if (typeof message === "string" && message.trim()) errors[key] = message;
  }
  return errors;
}

function asRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}

function text(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

function hasDisallowedControls(value: string, allowNewlines: boolean): boolean {
  for (let i = 0; i < value.length; i += 1) {
    const code = value.charCodeAt(i);
    if (code === 127) return true;
    if (code < 32) {
      if (allowNewlines && (code === 9 || code === 10 || code === 13)) continue;
      return true;
    }
  }
  return false;
}

function calendarParts(date: Date): { year: number; month: number; day: number } {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/Los_Angeles",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);
  const read = (type: string) =>
    Number(parts.find((part) => part.type === type)?.value);
  return { year: read("year"), month: read("month"), day: read("day") };
}

export function formatSignDate(now = new Date()): string {
  return new Intl.DateTimeFormat("en-US", {
    timeZone: "America/Los_Angeles",
    year: "numeric",
    month: "long",
    day: "numeric",
  }).format(now);
}

export function isAtLeast18(isoDate: string, now = new Date()): boolean {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate);
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const dob = new Date(Date.UTC(year, month - 1, day));
  if (
    dob.getUTCFullYear() !== year ||
    dob.getUTCMonth() !== month - 1 ||
    dob.getUTCDate() !== day
  ) {
    return false;
  }
  const today = calendarParts(now);
  let age = today.year - year;
  if (today.month < month || (today.month === month && today.day < day)) {
    age -= 1;
  }
  return age >= 18 && age < 120;
}

/** Ten-digit US number. A leading 1 on an 11-digit value is the country code. */
export function usPhoneDigits(value: string): string | null {
  let digits = value.replace(/\D/g, "");
  if (digits.length === 11 && digits.startsWith("1")) digits = digits.slice(1);
  return digits.length === 10 ? digits : null;
}

export const INTAKE_DRAFT_KEY = "mcs-intake-draft";

export function caseNumberWarning(caseNumber: string): string | undefined {
  return caseNumber.trim() ? undefined : CASE_NUMBER_WARNING;
}

export function serviceDateWarning(serviceDate: string): string | undefined {
  return serviceDate.trim() ? undefined : SERVICE_DATE_WARNING;
}

export function arrestReportWarning(serviceType: string, reportNumber: string): string | undefined {
  if (serviceType !== "Record Sealing" || reportNumber.trim()) return undefined;
  return ARREST_REPORT_WARNING;
}

export function intakeWarnings(intake: {
  serviceType: string;
  caseNumber: string;
  additionalCases: readonly { caseNumber: string }[];
  serviceDate: string;
  arrestReportNumber: string;
}): IntakeWarnings {
  const warnings: IntakeWarnings = {};
  const primary = caseNumberWarning(intake.caseNumber);
  if (primary) warnings.caseNumber = primary;
  const missingExtra = intake.additionalCases.some((item) => !item.caseNumber.trim());
  if (missingExtra) warnings.additionalCaseNumbers = CASE_NUMBER_WARNING;
  const mailed = serviceDateWarning(intake.serviceDate);
  if (mailed) warnings.serviceDate = mailed;
  const report = arrestReportWarning(intake.serviceType, intake.arrestReportNumber);
  if (report) warnings.arrestReportNumber = report;
  return warnings;
}

export function isPreviousFormIntake(input: unknown): boolean {
  const record = asRecord(input);
  if (!record) return false;
  const county = text(record.county);
  return county.length > 0 && record.countyFiling === undefined && record.agreedToTerms === undefined;
}

/** A saved checkout from this form that can be opened again on the intake page. */
export function incompleteIntakeDraft(input: unknown): Record<string, unknown> | null {
  const record = asRecord(input);
  if (!record || isPreviousFormIntake(input)) return null;
  if (typeof record.fullName !== "string" && typeof record.serviceType !== "string") return null;

  const asFile = (value: unknown) => {
    if (typeof value === "string" && value.trim()) {
      const pathname = value.trim();
      return { pathname, name: pathname.split("/").pop() || pathname };
    }
    if (
      value &&
      typeof value === "object" &&
      typeof (value as { pathname?: unknown }).pathname === "string"
    ) {
      return value;
    }
    return null;
  };
  const courtDocs = Array.isArray(record.courtDocs)
    ? record.courtDocs.flatMap((item) => {
        const file = asFile(item);
        return file ? [file] : [];
      })
    : [];

  return {
    step: 0,
    serviceType: record.serviceType ?? "",
    selectedState: record.state ?? record.selectedState ?? "",
    fullName: record.fullName ?? "",
    phone: record.phone ?? "",
    email: record.email ?? "",
    contactMethod: record.contactMethod ?? "",
    dob: record.dob ?? "",
    ssn4: "",
    ssnFull: "",
    recordType: record.recordType ?? "",
    caseNumber: record.caseNumber ?? "",
    countyResidence: record.countyResidence ?? "",
    countyFiling: record.countyFiling ?? record.county ?? "",
    countyConviction: record.countyConviction ?? "",
    courtBranch: record.courtBranch ?? "",
    year: record.year ?? "",
    convictionDate: record.convictionDate ?? "",
    mailingAddress: record.mailingAddress ?? { street: "", city: "", state: "CA", zip: "" },
    alias: record.alias ?? "",
    driverLicense: record.driverLicense ?? "",
    placeOfBirth: record.placeOfBirth ?? "",
    probationNumber: record.probationNumber ?? "",
    daCaseNumber: record.daCaseNumber ?? "",
    offenses: Array.isArray(record.offenses) ? record.offenses : [],
    reduceToMisdemeanor: record.reduceToMisdemeanor ?? "",
    reduceToInfraction: record.reduceToInfraction ?? "",
    reliefStatute: record.reliefStatute ?? "",
    reliefBasis: record.reliefBasis ?? "",
    interestsOfJusticeExplanation: record.interestsOfJusticeExplanation ?? "",
    arrestDate: record.arrestDate ?? "",
    arrestLocation: record.arrestLocation ?? "",
    arrestAgency: record.arrestAgency ?? "",
    arrestReportNumber: record.arrestReportNumber ?? "",
    arrestOffenses: record.arrestOffenses ?? "",
    prosecutorFiled: record.prosecutorFiled ?? "",
    prosecutorCharges: record.prosecutorCharges ?? "",
    sealingBasis: record.sealingBasis ?? "",
    earlyTerminationReasons: record.earlyTerminationReasons ?? "",
    probationStartDate: record.probationStartDate ?? "",
    probationLength: record.probationLength ?? "",
    restitution: record.restitution ?? "",
    noNewOffenses: record.noNewOffenses ?? "",
    employment: record.employment ?? "",
    education: record.education ?? "",
    serverName: record.serverName ?? "",
    serverStreet: record.serverStreet ?? "",
    serverCity: record.serverCity ?? "",
    serverState: record.serverState ?? "CA",
    serverZip: record.serverZip ?? "",
    serverAddressKind: record.serverAddressKind ?? "",
    serviceMethod: record.serviceMethod ?? "",
    serviceDate: record.serviceDate ?? "",
    serviceCity: record.serviceCity ?? "",
    serviceState: record.serviceState ?? "",
    serverSignature: null,
    serviceAgencies: Array.isArray(record.serviceAgencies) ? record.serviceAgencies : [],
    caseDescription: record.caseDescription ?? "",
    probationCompleted: record.probationCompleted ?? "",
    outstandingFines: record.outstandingFines ?? "",
    currentlyOnProbation: record.currentlyOnProbation ?? "",
    multipleCases: record.multipleCases ?? "",
    additionalCases: Array.isArray(record.additionalCases) ? record.additionalCases : [],
    courtDocs,
    governmentId: asFile(record.governmentId),
    veteran: record.veteran ?? "",
    dd214: asFile(record.dd214),
    referralSource: record.referralSource ?? "",
    agreedToTerms: record.agreedToTerms === true,
    acknowledged: record.acknowledged === true,
    signature: null,
    flags: record.flags ?? {},
    submissionId: record.submissionId ?? null,
  };
}

function optionalId(value: unknown): string | null {
  if (typeof value !== "string" || !value) return null;
  return UUID.test(value) ? value : null;
}

function yesNo(value: unknown): YesNo | null {
  if (value === undefined || value === null || value === "") return "";
  if (value === "yes" || value === "no") return value;
  return null;
}

function optionalChoice(
  value: string,
  allowed: (candidate: string) => boolean,
  message: string,
  errors: FieldErrors,
  key: string
) {
  if (!value) return;
  if (!allowed(value)) errors[key] = message;
}

function yearError(value: string, currentYear: number, required = false): string | null {
  if (!value) {
    return required ? "Select the approximate year of the incident." : null;
  }
  const year = Number(value);
  if (!/^\d{4}$/.test(value) || year < INCIDENT_YEAR_START || year > currentYear) {
    return `Select a year from ${INCIDENT_YEAR_START} through ${currentYear}.`;
  }
  return null;
}

function boundedText(
  value: string,
  max: number,
  allowNewlines: boolean
): boolean {
  return value.length <= max && !hasDisallowedControls(value, allowNewlines);
}

const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;
const ZIP_CODE = /^\d{5}(?:-\d{4})?$/;
const CODE_SECTION = /^[0-9A-Za-z.()-]{1,40}$/;

function isIsoDate(value: string): boolean {
  const match = ISO_DATE.exec(value);
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const date = new Date(Date.UTC(year, month - 1, day));
  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day &&
    year >= 1900 &&
    year <= 2100
  );
}

function isNotFutureDate(value: string, now: Date): boolean {
  if (!isIsoDate(value)) return false;
  const today = calendarParts(now);
  const year = Number(value.slice(0, 4));
  const month = Number(value.slice(5, 7));
  const day = Number(value.slice(8, 10));
  if (year !== today.year) return year < today.year;
  if (month !== today.month) return month < today.month;
  return day <= today.day;
}

function optionalLine(
  value: unknown,
  max: number,
  errors: FieldErrors,
  key: string,
  message: string
): string {
  const line = text(value);
  if (line && !boundedText(line, max, false)) errors[key] = message;
  return errors[key] ? "" : line;
}

function optionalNote(
  value: unknown,
  max: number,
  errors: FieldErrors,
  key: string,
  message: string
): string {
  const line = text(value);
  if (line && !boundedText(line, max, true)) errors[key] = message;
  return errors[key] ? "" : line;
}

function readAddress(
  source: Record<string, unknown> | null,
  errors: FieldErrors,
  key: string,
  label: string
): MailingAddress {
  const street = text(source?.street);
  const city = text(source?.city);
  const state = text(source?.state).toUpperCase();
  const zip = text(source?.zip);
  if (!street || street.length < 2 || !boundedText(street, 120, false)) {
    errors[key] = `${label}: enter the street address.`;
  } else if (!city || city.length < 2 || !boundedText(city, 60, false)) {
    errors[key] = `${label}: enter the city.`;
  } else if (!isUsState(state)) {
    errors[key] = `${label}: select a state.`;
  } else if (!ZIP_CODE.test(zip)) {
    errors[key] = `${label}: enter a 5-digit ZIP code.`;
  }
  return {
    street,
    city,
    state: isUsState(state) ? state : "",
    zip,
  };
}

function offenseIsBlank(row: Record<string, unknown>): boolean {
  return !text(row.code) && !text(row.section) && !text(row.description) && !text(row.offenseType);
}

function readOffenses(
  value: unknown,
  errors: FieldErrors,
  key: string,
  required: boolean,
  convictionDate: string,
  reduceToMisdemeanor: YesNo,
  reduceToInfraction: YesNo,
  fallbackType: string
): Offense[] {
  if (value !== undefined && value !== null && !Array.isArray(value)) {
    errors[key] = "Offenses could not be read.";
    return [];
  }
  const rows = Array.isArray(value) ? value : [];
  if (rows.length > MAX_OFFENSES) {
    errors[key] = `You can list up to ${MAX_OFFENSES} code sections.`;
    return [];
  }
  const offenses: Offense[] = [];
  for (const item of rows) {
    const row = asRecord(item);
    if (!row || offenseIsBlank(row)) continue;
    const code = text(row.code);
    const section = text(row.section);
    const description = text(row.description);
    let offenseType = text(row.offenseType);
    if (!offenseType && isOffenseType(fallbackType)) offenseType = fallbackType;
    if (!isOffenseCode(code)) {
      errors[key] = "Select Penal Code, Vehicle Code, or Health and Safety Code.";
      return offenses;
    }
    if (!CODE_SECTION.test(section)) {
      errors[key] = "Enter the code section, such as 484(a).";
      return offenses;
    }
    if (!isOffenseType(offenseType)) {
      errors[key] = "Select whether that offense was a misdemeanor, felony, or infraction.";
      return offenses;
    }
    if (description && !boundedText(description, 200, false)) {
      errors[key] = "Keep each offense description under 200 characters.";
      return offenses;
    }
    offenses.push({
      code,
      section,
      offenseType,
      reduceToMisdemeanor,
      reduceToInfraction,
      description,
      convictionDate,
    });
  }
  if (required && offenses.length === 0 && !errors[key]) {
    errors[key] = "Enter at least one code and section.";
  }
  return offenses;
}

function readYesNoFlag(value: unknown, errors: FieldErrors, key: string, required: boolean): YesNo {
  const parsed = yesNo(value);
  if (parsed === null || (required && !parsed)) {
    errors[key] = "Choose Yes or No.";
    return "";
  }
  return parsed || "no";
}

function offenseYesNo(
  offenses: unknown,
  key: "reduceToMisdemeanor" | "reduceToInfraction"
): YesNo {
  if (!Array.isArray(offenses)) return "";
  for (const item of offenses) {
    const row = asRecord(item);
    if (!row || offenseIsBlank(row)) continue;
    const parsed = yesNo(row[key]);
    if (parsed === "yes" || parsed === "no") return parsed;
  }
  return "";
}

/**
 * Felony reduction answers live on the case in the form, and on each offense
 * after the first validation. A posted ValidIntake used to drop the case-level
 * keys, so a second pass must accept either place.
 */
function readReductionAnswer(
  source: Record<string, unknown>,
  key: "reduceToMisdemeanor" | "reduceToInfraction",
  required: boolean,
  errors: FieldErrors,
  errorKey: string,
  errorMessage: string
): YesNo {
  if (!required) return "no";
  const direct = yesNo(source[key]);
  if (direct === null) {
    errors[errorKey] = errorMessage;
    return "";
  }
  if (direct) return direct;
  const fromOffense = offenseYesNo(source.offenses, key);
  if (fromOffense) return fromOffense;
  errors[errorKey] = errorMessage;
  return "";
}

function readAgencies(value: unknown, errors: FieldErrors): ServiceAgency[] {
  if (value === undefined || value === null || (Array.isArray(value) && value.length === 0)) {
    return [];
  }
  if (!Array.isArray(value)) {
    errors.serviceAgencies = "The offices to serve could not be read.";
    return [];
  }
  if (value.length > MAX_SERVICE_AGENCIES) {
    errors.serviceAgencies = `You can list up to ${MAX_SERVICE_AGENCIES} offices.`;
    return [];
  }
  const agencies: ServiceAgency[] = [];
  for (const [index, item] of value.entries()) {
    const row = asRecord(item);
    if (!row) {
      errors.serviceAgencies = "The offices to serve could not be read.";
      return [];
    }
    const name = text(row.name);
    const address = asRecord(row.address);
    const street = text(address?.street ?? row.street);
    const city = text(address?.city ?? row.city);
    const state = text(address?.state ?? row.state);
    const zip = text(address?.zip ?? row.zip);
    if (!name && !street && !city && !state && !zip) continue;
    if (!name || !boundedText(name, 120, false)) {
      errors.serviceAgencies = `Office ${index + 1}: enter the office name.`;
      return agencies;
    }
    const local: FieldErrors = {};
    const parsed = readAddress(
      { street, city, state, zip },
      local,
      "address",
      `Office ${index + 1}`
    );
    if (local.address) {
      errors.serviceAgencies = local.address;
      return agencies;
    }
    agencies.push({ name, address: parsed });
  }
  return agencies;
}

function isSignatureImage(value: string): boolean {
  return (
    value.startsWith(SIGNATURE_PREFIX) &&
    value.length >= SIGNATURE_PREFIX.length + 32 &&
    value.length <= 1_400_000
  );
}

export function validateIntake(
  input: unknown,
  now = new Date()
): { ok: true; value: ValidIntake } | { ok: false; errors: FieldErrors } {
  const record = asRecord(input);
  const errors: FieldErrors = {};
  if (!record) {
    return { ok: false, errors: { form: "The intake could not be read." } };
  }

  const service = serviceByType(text(record.serviceType));
  if (!service) errors.serviceType = "Select a service.";

  const state = text(record.state);
  if (!state) {
    errors.state = "Select your state.";
  } else if (state !== CALIFORNIA.name) {
    errors.state = "We currently serve California only.";
  }

  const fullName = text(record.fullName);
  if (!fullName) {
    errors.fullName = "Full legal name is required";
  } else if (fullName.length < 2 || fullName.length > 120 || hasDisallowedControls(fullName, false)) {
    errors.fullName = "Enter your full legal name.";
  }

  const dob = text(record.dob);
  if (!dob) {
    errors.dob = "Date of birth is required";
  } else if (!isAtLeast18(dob, now)) {
    errors.dob = "Enter a date of birth. You must be 18 or older.";
  }

  const email = text(record.email);
  if (!EMAIL.test(email) || email.length > 254) {
    errors.email = "Valid email address is required";
  }

  const phone = text(record.phone);
  const digits = usPhoneDigits(phone);
  if (
    !digits ||
    !/^[\d\s()+.-]+$/.test(phone) ||
    hasDisallowedControls(phone, false)
  ) {
    errors.phone = "Valid 10-digit phone number is required";
  }

  const contactMethod = text(record.contactMethod);
  if (contactMethod && !CONTACT_METHODS.includes(contactMethod as ContactMethod)) {
    errors.contactMethod = "Select a preferred contact method.";
  }

  const recordType = text(record.recordType);
  if (!recordType) {
    errors.recordType = "Select a type of record.";
  } else {
    optionalChoice(recordType, isRecordType, "Select a type of record.", errors, "recordType");
  }

  const caseNumber = text(record.caseNumber);
  if (caseNumber && !boundedText(caseNumber, 80, false)) {
    errors.caseNumber = "Enter a valid case number.";
  }

  const countyResidence = text(record.countyResidence);
  const countyFiling = text(record.countyFiling);
  const countyConviction = text(record.countyConviction);
  if (!countyResidence) {
    errors.countyResidence = "County of residence is required";
  } else if (!isCaCounty(countyResidence)) {
    errors.countyResidence = "Select a California county.";
  }
  if (!countyFiling) {
    errors.countyFiling = "County of filing is required";
  } else if (!isCaCounty(countyFiling)) {
    errors.countyFiling = "Select a California county.";
  }
  if (!countyConviction) {
    errors.countyConviction = "County of conviction is required";
  } else if (!isCaCounty(countyConviction)) {
    errors.countyConviction = "Select a California county.";
  }

  let courtBranch = text(record.courtBranch);
  if (countyConviction === "San Diego") {
    if (!isSanDiegoBranch(courtBranch)) {
      errors.courtBranch = "Select the San Diego courthouse.";
    }
  } else if (isSanDiegoBranch(courtBranch)) {
    errors.courtBranch = "That courthouse is in San Diego. Choose the county of conviction again.";
    courtBranch = "";
  } else if (courtBranch && !boundedText(courtBranch, 80, false)) {
    errors.courtBranch = "Enter the courthouse name.";
    courtBranch = "";
  }

  const currentYear = calendarParts(now).year;
  const year = text(record.year);
  const incidentYearError = yearError(year, currentYear, true);
  if (incidentYearError) errors.year = incidentYearError;

  const caseDescription = text(record.caseDescription);
  if (!boundedText(caseDescription, DESCRIPTION_MAX, true)) {
    errors.caseDescription = "Description must be 5,000 characters or fewer.";
  }

  const probationCompleted = yesNo(record.probationCompleted);
  const outstandingFines = yesNo(record.outstandingFines);
  const currentlyOnProbation = yesNo(record.currentlyOnProbation);
  const multipleCases = yesNo(record.multipleCases);
  if (!probationCompleted) errors.probationCompleted = "Choose Yes or No.";
  if (!outstandingFines) errors.outstandingFines = "Choose Yes or No.";
  if (!currentlyOnProbation) errors.currentlyOnProbation = "Choose Yes or No.";
  if (!multipleCases) errors.multipleCases = "Choose Yes or No.";

  const listedCases =
    multipleCases === "yes" && Array.isArray(record.additionalCases)
      ? record.additionalCases.flatMap((item) => {
          const row = asRecord(item);
          if (!row) return [];
          return [
            {
              county: text(row.county),
              countyOfConviction: text(row.countyOfConviction),
            },
          ];
        })
      : [];
  const needsFullSsn = sanDiegoRequiresFullSsn({
    countyFiling,
    countyConviction,
    additionalCases: listedCases,
  });
  const parsedSsn = readSocialSecurity(record, needsFullSsn);
  if (parsedSsn.errorField && parsedSsn.error) {
    errors[parsedSsn.errorField] = parsedSsn.error;
  }
  const ssn4 = parsedSsn.ssn4;
  const ssnFull = parsedSsn.ssnFull;

  const serviceName = service?.value ?? "";
  const needsFacts = needsConvictionFacts(serviceName);
  const askReduction =
    serviceName === "Felony Reduction (17(b))" || recordType === "Felony";
  const reduceToMisdemeanor = readReductionAnswer(
    record,
    "reduceToMisdemeanor",
    askReduction,
    errors,
    "reduceToMisdemeanor",
    "Choose Yes or No."
  );
  const reduceToInfraction = readReductionAnswer(
    record,
    "reduceToInfraction",
    askReduction,
    errors,
    "reduceToInfraction",
    "Choose Yes or No."
  );

  const convictionDate = text(record.convictionDate);
  if (needsFacts) {
    if (!convictionDate) {
      errors.convictionDate = "Enter the date of conviction.";
    } else if (!isNotFutureDate(convictionDate, now)) {
      errors.convictionDate = "Enter a real conviction date that is not in the future.";
    }
  }

  const mailingSource =
    asRecord(record.mailingAddress) ??
    ({
      street: record.mailingStreet,
      city: record.mailingCity,
      state: record.mailingState,
      zip: record.mailingZip,
    } as Record<string, unknown>);
  const mailingAddress = readAddress(mailingSource, errors, "mailingAddress", "Mailing address");

  const alias = optionalLine(record.alias, 120, errors, "alias", "Keep other names under 120 characters.");
  const driverLicense = optionalLine(
    record.driverLicense,
    20,
    errors,
    "driverLicense",
    "Enter a driver license number, or leave it blank."
  );
  if (
    driverLicense &&
    !/[A-Za-z]/.test(driverLicense) &&
    driverLicense.replace(/\D/g, "").length >= 9
  ) {
    errors.driverLicense = "Enter a driver license number, not a Social Security number.";
  }
  const placeOfBirth = optionalLine(
    record.placeOfBirth,
    80,
    errors,
    "placeOfBirth",
    "Keep place of birth under 80 characters."
  );
  const probationNumber = optionalLine(
    record.probationNumber,
    40,
    errors,
    "probationNumber",
    "Enter a shorter probation number."
  );
  const daCaseNumber = optionalLine(
    record.daCaseNumber,
    40,
    errors,
    "daCaseNumber",
    "Enter a shorter district attorney case number."
  );

  const offenses = readOffenses(
    record.offenses,
    errors,
    "offenses",
    needsFacts,
    needsFacts ? convictionDate : "",
    reduceToMisdemeanor,
    reduceToInfraction,
    recordType
  );

  let reliefStatute: ReliefStatute | "" = "";
  let reliefBasis: ReliefBasis | "" = "";
  let sealingBasis: SealingBasis | "" = "";
  if (serviceName === "Early Termination of Probation") {
    reliefStatute = "1203.3";
  } else if (serviceName === "Record Sealing") {
    const selected = text(record.sealingBasis);
    if (selected !== "matter_of_right" && selected !== "interests_of_justice") {
      errors.sealingBasis = "Choose how you are asking the court to seal the arrest.";
    } else {
      sealingBasis = selected;
      if (selected === "interests_of_justice") reliefBasis = "interests_of_justice";
    }
  } else if (needsReliefChoice(serviceName)) {
    const statute = text(record.reliefStatute);
    const basis = text(record.reliefBasis);
    const matched = matchRelief(serviceName, statute, basis);
    if (!matched) {
      errors.reliefStatute = "Choose the statement that matches what you are asking the court to do.";
    } else {
      reliefStatute = matched.statute;
      reliefBasis = matched.basis;
    }
  }

  const interestsOfJusticeExplanation = text(record.interestsOfJusticeExplanation);
  const needsExplanation =
    reliefBasis === "interests_of_justice" ||
    reliefStatute === "1203.42" ||
    reliefStatute === "1203.49";
  if (needsExplanation && !interestsOfJusticeExplanation) {
    errors.interestsOfJusticeExplanation = "Add a short explanation for the court.";
  } else if (
    interestsOfJusticeExplanation &&
    !boundedText(interestsOfJusticeExplanation, 1500, true)
  ) {
    errors.interestsOfJusticeExplanation = "Keep the explanation under 1,500 characters.";
  }

  const arrestDate = text(record.arrestDate);
  const arrestLocation = text(record.arrestLocation);
  const arrestAgency = text(record.arrestAgency);
  const arrestReportNumber = text(record.arrestReportNumber);
  const arrestOffenses = text(record.arrestOffenses);
  const prosecutorCharges = text(record.prosecutorCharges);
  let prosecutorFiled: YesNo = "";
  if (serviceName === "Record Sealing") {
    if (!arrestDate) errors.arrestDate = "Enter the date of the arrest.";
    else if (!isNotFutureDate(arrestDate, now)) {
      errors.arrestDate = "Enter a real arrest date that is not in the future.";
    }
    if (!arrestLocation || !boundedText(arrestLocation, 120, false)) {
      errors.arrestLocation = "Enter the city and county of the arrest.";
    }
    if (!arrestAgency || !boundedText(arrestAgency, 120, false)) {
      errors.arrestAgency = "Enter the agency that arrested you.";
    }
    if (arrestReportNumber && !boundedText(arrestReportNumber, 40, false)) {
      errors.arrestReportNumber = "Enter a shorter report number.";
    }
    if (!arrestOffenses || !boundedText(arrestOffenses, 500, true)) {
      errors.arrestOffenses = "List the offenses you were arrested for.";
    }
    const filed = yesNo(record.prosecutorFiled);
    if (!filed) errors.prosecutorFiled = "Choose Yes or No.";
    else prosecutorFiled = filed;
    if (prosecutorFiled === "yes" && (!prosecutorCharges || !boundedText(prosecutorCharges, 500, true))) {
      errors.prosecutorCharges = "List the charges the prosecutor filed.";
    } else if (prosecutorCharges && !boundedText(prosecutorCharges, 500, true)) {
      errors.prosecutorCharges = "Keep the charges under 500 characters.";
    }
  }

  const early = serviceName === "Early Termination of Probation";
  let earlyTerminationReasons = "";
  let probationStartDate = "";
  let probationLength = "";
  let restitution: RestitutionStatus | "" = "";
  let noNewOffenses: YesNo = "";
  let employment = "";
  let education = "";
  if (early) {
    earlyTerminationReasons = optionalNote(
      record.earlyTerminationReasons,
      2000,
      errors,
      "earlyTerminationReasons",
      "Keep that explanation under 2,000 characters."
    );
    if (!earlyTerminationReasons && !errors.earlyTerminationReasons) {
      errors.earlyTerminationReasons = "Describe why you are asking to end probation early.";
    }
    const start = text(record.probationStartDate);
    if (start && !isNotFutureDate(start, now)) {
      errors.probationStartDate = "Enter a real probation start date that is not in the future.";
    } else {
      probationStartDate = start;
    }
    probationLength = optionalLine(
      record.probationLength,
      80,
      errors,
      "probationLength",
      "Keep the length of probation short, such as 2 years."
    );
    const restitutionRaw = text(record.restitution);
    if (restitutionRaw && restitutionRaw !== "paid" && restitutionRaw !== "none") {
      errors.restitution = "Choose whether restitution was paid or was not ordered.";
    } else {
      restitution = restitutionRaw as RestitutionStatus | "";
    }
    const noNewParsed = yesNo(record.noNewOffenses);
    if (noNewParsed === null) errors.noNewOffenses = "Choose Yes or No.";
    else noNewOffenses = noNewParsed;
    employment = optionalNote(record.employment, 500, errors, "employment", "Keep the work note under 500 characters.");
    education = optionalNote(record.education, 500, errors, "education", "Keep the school note under 500 characters.");
  }

  const serverName = text(record.serverName);
  if (!serverName || serverName.length < 2 || !boundedText(serverName, 120, false)) {
    errors.serverName = "Enter the name of the person who will mail the papers.";
  }
  const serverAddress = readAddress(
    {
      street: record.serverStreet,
      city: record.serverCity,
      state: record.serverState,
      zip: record.serverZip,
    },
    errors,
    "serverAddress",
    "Mailer's address"
  );
  const addressKind = text(record.serverAddressKind);
  let serverAddressKind: ServerAddressKind | "" = "";
  if (addressKind !== "home" && addressKind !== "business") {
    errors.serverAddressKind = "Choose home or business for the mailer's address.";
  } else {
    serverAddressKind = addressKind;
  }
  const method = text(record.serviceMethod);
  let serviceMethod: ServiceMethod | "" = "";
  if (method !== "usps" && method !== "mail_drop" && method !== "personal") {
    errors.serviceMethod = "Choose how the papers will be sent.";
  } else {
    serviceMethod = method;
  }
  const serviceDate = text(record.serviceDate);
  if (serviceDate && !isNotFutureDate(serviceDate, now)) {
    errors.serviceDate = "Enter the date the papers were actually mailed, or leave it blank.";
  }
  const serviceCity = optionalLine(record.serviceCity, 60, errors, "serviceCity", "Enter the city where the papers will be mailed.");
  const serviceStateRaw = text(record.serviceState).toUpperCase();
  let serviceState = "";
  if (serviceStateRaw && !isUsState(serviceStateRaw)) {
    errors.serviceCity = "Select the state where the papers will be mailed.";
  } else {
    serviceState = serviceStateRaw;
  }
  const serviceAgencies = readAgencies(record.serviceAgencies, errors);

  const additionalCases: AdditionalCase[] = [];
  const rawCases = record.additionalCases;
  if (multipleCases === "yes") {
    if (rawCases !== undefined && !Array.isArray(rawCases)) {
      errors.additionalCases = "Additional cases could not be read.";
    } else if (Array.isArray(rawCases)) {
      if (rawCases.length > MAX_ADDITIONAL_CASES) {
        errors.additionalCases = `You can add up to ${MAX_ADDITIONAL_CASES} additional cases.`;
      } else {
        rawCases.forEach((item, index) => {
          if (errors.additionalCases) return;
          const row = asRecord(item);
          if (!row) {
            errors.additionalCases = "Additional cases could not be read.";
            return;
          }
          const rowNumber = text(row.caseNumber);
          const rowCounty = text(row.countyOfConviction) || text(row.county);
          const rowYear = text(row.year);
          const rowType = text(row.recordType);
          const rowDate = text(row.convictionDate);
          const rowBranch = text(row.courtBranch);
          const rowOffenseBlank = !Array.isArray(row.offenses) || row.offenses.every((entry) => {
            const offense = asRecord(entry);
            return !offense || offenseIsBlank(offense);
          });
          if (!rowNumber && !rowCounty && !rowYear && !rowType && !rowDate && !rowBranch && rowOffenseBlank) {
            return;
          }
          const label = `Additional case ${index + 1}`;
          if (rowNumber && !boundedText(rowNumber, 80, false)) {
            errors.additionalCases = `${label}: enter a valid case number.`;
          } else if (!rowCounty || !isCaCounty(rowCounty)) {
            errors.additionalCases = `${label}: select a California county.`;
          } else if (rowYear && yearError(rowYear, currentYear)) {
            errors.additionalCases = `${label}: select a year from ${INCIDENT_YEAR_START} through ${currentYear}.`;
          } else if (!rowType || !isRecordType(rowType)) {
            errors.additionalCases = `${label}: select a type of record.`;
          } else if (rowCounty === "San Diego" && !isSanDiegoBranch(rowBranch)) {
            errors.additionalCases = `${label}: select the San Diego courthouse.`;
          } else if (rowCounty !== "San Diego" && isSanDiegoBranch(rowBranch)) {
            errors.additionalCases = `${label}: that courthouse is in San Diego.`;
          } else if (rowBranch && rowCounty !== "San Diego" && !boundedText(rowBranch, 80, false)) {
            errors.additionalCases = `${label}: enter the courthouse name.`;
          } else if (needsFacts && !rowDate) {
            errors.additionalCases = `${label}: enter the date of conviction.`;
          } else if (needsFacts && !isNotFutureDate(rowDate, now)) {
            errors.additionalCases = `${label}: enter a real conviction date that is not in the future.`;
          } else {
            const rowAsksReduction = rowType === "Felony";
            const rowReduceMisdemeanor = readReductionAnswer(
              row,
              "reduceToMisdemeanor",
              rowAsksReduction,
              errors,
              "additionalCases",
              `${label}: choose whether to reduce the felony to a misdemeanor.`
            );
            if (errors.additionalCases) return;
            const rowReduceInfraction = readReductionAnswer(
              row,
              "reduceToInfraction",
              rowAsksReduction,
              errors,
              "additionalCases",
              `${label}: choose whether to reduce it to an infraction.`
            );
            if (errors.additionalCases) return;
            const local: FieldErrors = {};
            const rowOffenses = readOffenses(
              row.offenses,
              local,
              "offenses",
              needsFacts,
              rowDate,
              rowReduceMisdemeanor,
              rowReduceInfraction,
              rowType
            );
            if (local.offenses) {
              errors.additionalCases = `${label}: ${local.offenses}`;
              return;
            }
            additionalCases.push({
              caseNumber: rowNumber,
              county: rowCounty,
              countyOfConviction: rowCounty,
              year: rowYear,
              recordType: rowType,
              convictionDate: needsFacts ? rowDate : rowDate && isNotFutureDate(rowDate, now) ? rowDate : "",
              courtBranch: rowBranch,
              reduceToMisdemeanor: rowReduceMisdemeanor,
              reduceToInfraction: rowReduceInfraction,
              offenses: rowOffenses,
            });
          }
        });
      }
    }
  }

  const referralSource = text(record.referralSource);
  optionalChoice(
    referralSource,
    isReferralSource,
    "Select how you heard about My-Clean-Slate.",
    errors,
    "referralSource"
  );

  const submissionId = optionalId(record.submissionId);
  const courtDocs = readPaths(record.courtDocs, "court", submissionId, errors, "courtDocs");
  const governmentId = readSingleUpload(
    record.governmentId,
    "id",
    submissionId,
    errors,
    "governmentId",
    "Upload the government ID again from this form."
  );
  const veteran = yesNo(record.veteran);
  if (veteran === null) errors.veteran = "Choose Yes or No.";
  const dd214 =
    veteran === "yes"
      ? readSingleUpload(
          record.dd214,
          "dd214",
          submissionId,
          errors,
          "dd214",
          "Upload the DD214 again from this form."
        )
      : null;

  const signature = typeof record.signature === "string" ? record.signature : "";
  if (!isSignatureImage(signature)) {
    errors.signature = "Signature is required";
  }
  const serverSignature = typeof record.serverSignature === "string" ? record.serverSignature : "";
  if (!isSignatureImage(serverSignature)) {
    errors.serverSignature =
      "The person who will mail the papers must sign here. This is not your signature.";
  } else if (signature && serverSignature === signature) {
    errors.serverSignature =
      "The mailer's signature has to be a different person, not a copy of your signature.";
  }

  if (record.agreedToTerms !== true) {
    errors.agreedToTerms = "You must agree to the terms to continue";
  }

  if (record.acknowledged !== true) {
    errors.acknowledged =
      "Confirm that you have read the terms and privacy policy.";
  }

  const suppliedDate = text(record.signDate);
  const signDate =
    SIGN_DATE.test(suppliedDate) &&
    suppliedDate.length <= 40 &&
    !hasDisallowedControls(suppliedDate, false)
      ? suppliedDate
      : formatSignDate(now);

  const flags = {} as Record<FlagKey, boolean>;
  const rawFlags = asRecord(record.flags) ?? {};
  for (const key of FLAG_KEYS) {
    const value = rawFlags[key];
    if (value === undefined) {
      flags[key] = false;
      continue;
    }
    if (typeof value !== "boolean") {
      errors.flags = "Eligibility answers could not be read.";
      break;
    }
    flags[key] = value;
  }

  if (
    Object.keys(errors).length > 0 ||
    !service ||
    probationCompleted === null ||
    outstandingFines === null ||
    currentlyOnProbation === null ||
    multipleCases === null ||
    veteran === null
  ) {
    return { ok: false, errors };
  }

  return {
    ok: true,
    value: {
      serviceType: service.value,
      state: CALIFORNIA.name,
      fullName,
      dob,
      email,
      phone: `(${(digits ?? "").slice(0, 3)}) ${(digits ?? "").slice(3, 6)}-${(digits ?? "").slice(6)}`,
      contactMethod: contactMethod as ContactMethod | "",
      ssn4,
      ssnFull,
      recordType,
      caseNumber,
      county: countyFiling,
      countyResidence,
      countyFiling,
      countyConviction,
      courtBranch:
        countyConviction === "San Diego" || countyConviction !== countyFiling ? courtBranch : "",
      year,
      convictionDate: needsFacts ? convictionDate : "",
      mailingAddress,
      alias,
      driverLicense: errors.driverLicense ? "" : driverLicense,
      placeOfBirth,
      probationNumber,
      daCaseNumber,
      offenses,
      reduceToMisdemeanor,
      reduceToInfraction,
      reliefStatute,
      reliefBasis,
      interestsOfJusticeExplanation: needsExplanation ? interestsOfJusticeExplanation : "",
      arrestDate: serviceName === "Record Sealing" ? arrestDate : "",
      arrestLocation: serviceName === "Record Sealing" ? arrestLocation : "",
      arrestAgency: serviceName === "Record Sealing" ? arrestAgency : "",
      arrestReportNumber: serviceName === "Record Sealing" ? arrestReportNumber : "",
      arrestOffenses: serviceName === "Record Sealing" ? arrestOffenses : "",
      prosecutorFiled: serviceName === "Record Sealing" ? prosecutorFiled : "",
      prosecutorCharges: serviceName === "Record Sealing" && prosecutorFiled === "yes" ? prosecutorCharges : "",
      sealingBasis,
      earlyTerminationReasons,
      probationStartDate,
      probationLength,
      restitution,
      noNewOffenses,
      employment,
      education,
      serverName,
      serverStreet: serverAddress.street,
      serverCity: serverAddress.city,
      serverState: serverAddress.state,
      serverZip: serverAddress.zip,
      serverAddressKind,
      serviceMethod,
      serviceDate,
      serviceCity,
      serviceState,
      serverSignature,
      serviceAgencies,
      caseDescription,
      probationCompleted,
      outstandingFines,
      currentlyOnProbation,
      multipleCases,
      additionalCases,
      courtDocs,
      governmentId,
      veteran,
      dd214,
      referralSource,
      agreedToTerms: true,
      signature,
      signDate,
      acknowledged: true,
      flags,
      submissionId,
      returnToken: optionalId(record.returnToken),
    },
  };
}

function readPaths(
  value: unknown,
  kind: UploadKind,
  submissionId: string | null,
  errors: FieldErrors,
  key: string
): string[] {
  if (value === undefined || value === null) return [];
  if (!Array.isArray(value)) {
    errors[key] = "Uploaded files could not be read.";
    return [];
  }
  if (kind === "court" && value.length > MAX_COURT_DOCS) {
    errors[key] = `You can upload up to ${MAX_COURT_DOCS} court documents.`;
    return [];
  }
  const paths: string[] = [];
  for (const item of value) {
    if (typeof item !== "string" || !item.trim()) {
      errors[key] = "Uploaded files could not be read.";
      return [];
    }
    const pathname = item.trim();
    if (!submissionId || !isStoredIntakePath(pathname, submissionId, kind)) {
      errors[key] = "Upload the documents again from this form.";
      return [];
    }
    if (paths.includes(pathname)) {
      errors[key] = "That file was uploaded more than once.";
      return [];
    }
    paths.push(pathname);
  }
  return paths;
}

function readSingleUpload(
  value: unknown,
  kind: UploadKind,
  submissionId: string | null,
  errors: FieldErrors,
  key: string,
  invalidMessage: string
): string | null {
  if (value === undefined || value === null || value === "") return null;
  if (typeof value !== "string") {
    errors[key] = "Uploaded files could not be read.";
    return null;
  }
  const pathname = value.trim();
  if (!submissionId || !isStoredIntakePath(pathname, submissionId, kind)) {
    errors[key] = invalidMessage;
    return null;
  }
  return pathname;
}

export function decodeSignaturePng(
  signature: string
): { ok: true; bytes: Buffer } | { ok: false; message: string } {
  const base64 = signature.slice(SIGNATURE_PREFIX.length);
  const bytes = Buffer.from(base64, "base64");
  if (bytes.length < 32 || bytes.length > 1_000_000) {
    return { ok: false, message: "Signature image is an unexpected size." };
  }
  if (
    bytes[0] !== 0x89 ||
    bytes[1] !== 0x50 ||
    bytes[2] !== 0x4e ||
    bytes[3] !== 0x47
  ) {
    return { ok: false, message: "Signature image is not a valid PNG." };
  }
  return { ok: true, bytes };
}

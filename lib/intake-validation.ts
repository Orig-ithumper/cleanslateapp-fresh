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

export type AdditionalCase = {
  caseNumber: string;
  county: string;
  year: string;
  recordType: string;
};

export type ValidIntake = {
  serviceType: ServiceType;
  state: typeof CALIFORNIA.name;
  fullName: string;
  dob: string;
  email: string;
  phone: string;
  contactMethod: ContactMethod | "";
  /** Last 4 of SSN. Null when the customer left it blank. Never write this to Notion. */
  ssn4: string | null;
  recordType: string;
  caseNumber: string;
  /** County of filing. This is the County property and the filing-engine county. */
  county: string;
  countyResidence: string;
  countyFiling: string;
  countyConviction: string;
  year: string;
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

export const STEP_FIELD_KEYS = [
  ["serviceType", "state", "fullName", "phone", "email", "contactMethod", "dob", "ssn4"],
  ["recordType", "caseNumber", "countyResidence", "countyFiling", "countyConviction", "year"],
  [
    "caseDescription",
    "probationCompleted",
    "outstandingFines",
    "currentlyOnProbation",
    "multipleCases",
    "additionalCases",
    "flags",
  ],
  ["courtDocs", "governmentId", "veteran", "dd214"],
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
    ssn4: record.ssn4 ?? "",
    recordType: record.recordType ?? "",
    caseNumber: record.caseNumber ?? "",
    countyResidence: record.countyResidence ?? "",
    countyFiling: record.countyFiling ?? record.county ?? "",
    countyConviction: record.countyConviction ?? "",
    year: record.year ?? "",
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
    signature: typeof record.signature === "string" ? record.signature : null,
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

  const ssnRaw = text(record.ssn4);
  const ssnDigits = ssnRaw.replace(/\D/g, "");
  let ssn4: string | null = null;
  if (ssnRaw) {
    if (ssnDigits.length !== 4 || ssnDigits !== ssnRaw) {
      errors.ssn4 = "Last 4 of SSN must be 4 digits.";
    } else {
      ssn4 = ssnDigits;
    }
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
  if (countyConviction && !isCaCounty(countyConviction)) {
    errors.countyConviction = "Select a California county.";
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
          const row = asRecord(item);
          if (!row) {
            errors.additionalCases = "Additional cases could not be read.";
            return;
          }
          const rowNumber = text(row.caseNumber);
          const rowCounty = text(row.county);
          const rowYear = text(row.year);
          const rowType = text(row.recordType);
          if (!rowNumber && !rowCounty && !rowYear && !rowType) return;
          const label = `Additional case ${index + 1}`;
          if (rowNumber && !boundedText(rowNumber, 80, false)) {
            errors.additionalCases = `${label}: enter a valid case number.`;
          } else if (rowCounty && !isCaCounty(rowCounty)) {
            errors.additionalCases = `${label}: select a California county.`;
          } else if (yearError(rowYear, currentYear)) {
            errors.additionalCases = `${label}: select a year from ${INCIDENT_YEAR_START} through ${currentYear}.`;
          } else if (rowType && !isRecordType(rowType)) {
            errors.additionalCases = `${label}: select a type of record.`;
          } else {
            additionalCases.push({
              caseNumber: rowNumber,
              county: rowCounty,
              year: rowYear,
              recordType: rowType,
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
  if (
    !signature.startsWith(SIGNATURE_PREFIX) ||
    signature.length < SIGNATURE_PREFIX.length + 32 ||
    signature.length > 1_400_000
  ) {
    errors.signature = "Signature is required";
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
      recordType,
      caseNumber,
      county: countyFiling,
      countyResidence,
      countyFiling,
      countyConviction,
      year,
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

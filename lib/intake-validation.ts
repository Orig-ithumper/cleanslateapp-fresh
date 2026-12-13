import {
  CALIFORNIA,
  CONTACT_METHODS,
  FLAG_KEYS,
  type ContactMethod,
  type FlagKey,
  type ServiceType,
  serviceByType,
} from "./catalog.ts";

export type FieldErrors = Partial<Record<string, string>>;

export type ValidIntake = {
  serviceType: ServiceType;
  state: typeof CALIFORNIA.name;
  fullName: string;
  dob: string;
  email: string;
  phone: string;
  contactMethod: ContactMethod;
  caseNumber: string;
  county: string;
  year: string;
  charge: string;
  disposition: string;
  signature: string;
  acknowledged: true;
  flags: Record<FlagKey, boolean>;
  submissionId: string | null;
  returnToken: string | null;
};

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const UUID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const SIGNATURE_PREFIX = "data:image/png;base64,";

function asRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}

function text(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

function hasControlChars(value: string): boolean {
  for (let i = 0; i < value.length; i += 1) {
    const code = value.charCodeAt(i);
    if (code < 32 || code === 127) return true;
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

function optionalId(value: unknown): string | null {
  if (typeof value !== "string" || !value) return null;
  return UUID.test(value) ? value : null;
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
  if (state !== CALIFORNIA.name) {
    errors.state = "We currently serve California only.";
  }

  const fullName = text(record.fullName);
  if (fullName.length < 2 || fullName.length > 120 || hasControlChars(fullName)) {
    errors.fullName = "Enter your full legal name.";
  }

  const dob = text(record.dob);
  if (!isAtLeast18(dob, now)) {
    errors.dob = "Enter a date of birth. You must be 18 or older.";
  }

  const email = text(record.email);
  if (!EMAIL.test(email) || email.length > 254) {
    errors.email = "Enter a valid email address.";
  }

  const phone = text(record.phone);
  const digits = phone.replace(/\D/g, "");
  if (digits.length < 10 || digits.length > 15 || hasControlChars(phone)) {
    errors.phone = "Enter a phone number with at least 10 digits.";
  }

  const contactMethod = text(record.contactMethod);
  if (!CONTACT_METHODS.includes(contactMethod as ContactMethod)) {
    errors.contactMethod = "Select a preferred contact method.";
  }

  const caseNumber = text(record.caseNumber);
  const county = text(record.county);
  const year = text(record.year);
  const charge = text(record.charge);
  const yearNumber = Number(year);
  const currentYear = calendarParts(now).year;
  if (state === CALIFORNIA.name) {
    if (
      caseNumber.length < 1 ||
      caseNumber.length > 80 ||
      hasControlChars(caseNumber)
    ) {
      errors.caseNumber = "Enter the case number.";
    }
    if (county.length < 2 || county.length > 80 || hasControlChars(county)) {
      errors.county = "Enter the county of conviction.";
    }
    if (!/^\d{4}$/.test(year) || yearNumber < 1900 || yearNumber > currentYear) {
      errors.year = "Enter the year of conviction.";
    }
    if (charge.length < 1 || charge.length > 200 || hasControlChars(charge)) {
      errors.charge = "Enter the charge.";
    }
  }

  const disposition = text(record.disposition);
  if (disposition.length > 200 || hasControlChars(disposition)) {
    errors.disposition = "Disposition is too long.";
  }

  const signature = typeof record.signature === "string" ? record.signature : "";
  if (
    !signature.startsWith(SIGNATURE_PREFIX) ||
    signature.length < SIGNATURE_PREFIX.length + 32 ||
    signature.length > 1_400_000
  ) {
    errors.signature = "Sign in the signature box.";
  }

  if (record.acknowledged !== true) {
    errors.acknowledged = "Confirm that you have read the terms and privacy policy.";
  }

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

  if (Object.keys(errors).length > 0 || !service) {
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
      phone,
      contactMethod: contactMethod as ContactMethod,
      caseNumber,
      county,
      year,
      charge,
      disposition,
      signature,
      acknowledged: true,
      flags,
      submissionId: optionalId(record.submissionId),
      returnToken: optionalId(record.returnToken),
    },
  };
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

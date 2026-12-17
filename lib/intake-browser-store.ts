import { INTAKE_DRAFT_KEY } from "./intake-validation.ts";

/** The resumable form expires after half a day of inactivity. */
export const INTAKE_DRAFT_TTL_MS = 12 * 60 * 60 * 1000;

/** Stripe Checkout sessions last 24 hours, so a return from cancel still has the intake. */
export const CHECKOUT_INTAKE_TTL_MS = 24 * 60 * 60 * 1000;

const CLOCK_SKEW_MS = 5 * 60 * 1000;

export const CHECKOUT_INTAKE_PREFIX = "intake:";

/** Same-tab handoff when checkout sends the customer back to the form. Not stored. */
export const FORM_RESUME_KEY = "form-resume";

export type CheckoutSecrets = {
  ssn4: string;
  /** Nine digits, or empty. Held in memory only, same as the last 4. */
  ssnFull: string;
  signature: string;
  serverSignature: string;
};

const checkoutSecrets = new Map<string, CheckoutSecrets>();

export function rememberCheckoutSecrets(key: string, secrets: CheckoutSecrets): void {
  checkoutSecrets.set(key, {
    ssn4: secrets.ssn4,
    ssnFull: secrets.ssnFull,
    signature: secrets.signature,
    serverSignature: secrets.serverSignature,
  });
}

export function recallCheckoutSecrets(key: string): CheckoutSecrets | null {
  const found = checkoutSecrets.get(key);
  if (!found) return null;
  return {
    ssn4: found.ssn4,
    ssnFull: found.ssnFull ?? "",
    signature: found.signature,
    serverSignature: found.serverSignature ?? "",
  };
}

export function forgetCheckoutSecrets(): void {
  checkoutSecrets.clear();
}

type StorageLike = {
  length: number;
  key(index: number): string | null;
  removeItem(key: string): void;
};

function asObject(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}

export function stripSensitiveFields(value: Record<string, unknown>): Record<string, unknown> {
  const copy = { ...value };
  delete copy.ssn4;
  delete copy.ssnFull;
  delete copy.ssn_full;
  delete copy.signature;
  delete copy.serverSignature;
  return copy;
}

export function packBrowserDraft(data: unknown, now = Date.now()): string {
  const record = asObject(data) ?? {};
  return JSON.stringify({
    v: 1,
    savedAt: now,
    data: stripSensitiveFields(record),
  });
}

export type ReadBrowserDraft = {
  data: Record<string, unknown>;
  rewritten: string | null;
};

function hasSensitiveKey(record: Record<string, unknown>): boolean {
  return (
    Object.prototype.hasOwnProperty.call(record, "ssn4") ||
    Object.prototype.hasOwnProperty.call(record, "ssnFull") ||
    Object.prototype.hasOwnProperty.call(record, "ssn_full") ||
    Object.prototype.hasOwnProperty.call(record, "signature") ||
    Object.prototype.hasOwnProperty.call(record, "serverSignature")
  );
}

/**
 * Reads a draft envelope. Expired drafts return null.
 * Older drafts that stored the SSN last 4 or signature are returned without
 * those fields, plus a replacement the caller should write back.
 */
export function readBrowserDraft(
  raw: string,
  now = Date.now(),
  maxAge = INTAKE_DRAFT_TTL_MS
): ReadBrowserDraft | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return null;
  }
  const record = asObject(parsed);
  if (!record) return null;

  if (record.v === 1) {
    if (typeof record.savedAt !== "number" || !Number.isFinite(record.savedAt)) return null;
    if (record.savedAt > now + CLOCK_SKEW_MS) return null;
    if (now - record.savedAt >= maxAge) return null;
    const data = asObject(record.data);
    if (!data) return null;
    const stripped = stripSensitiveFields(data);
    return {
      data: stripped,
      rewritten: hasSensitiveKey(data) ? packBrowserDraft(stripped, record.savedAt) : null,
    };
  }

  const stripped = stripSensitiveFields(record);
  return { data: stripped, rewritten: packBrowserDraft(stripped, now) };
}

export function mergeCheckoutSecrets(
  data: unknown,
  secrets: CheckoutSecrets | null
): Record<string, unknown> {
  const record = asObject(data) ?? {};
  return {
    ...stripSensitiveFields(record),
    ssn4: secrets?.ssn4 ?? "",
    ssnFull: secrets?.ssnFull ?? "",
    signature: secrets?.signature ?? "",
    serverSignature: secrets?.serverSignature ?? "",
  };
}

export function clearIntakeBrowserState(storage: StorageLike): void {
  try {
    const keys: string[] = [];
    for (let index = 0; index < storage.length; index += 1) {
      const key = storage.key(index);
      if (!key) continue;
      if (key === INTAKE_DRAFT_KEY || key.startsWith(CHECKOUT_INTAKE_PREFIX)) keys.push(key);
    }
    for (const key of keys) storage.removeItem(key);
  } finally {
    forgetCheckoutSecrets();
  }
}

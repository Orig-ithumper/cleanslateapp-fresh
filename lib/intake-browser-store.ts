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

export type StorageLike = {
  length: number;
  key(index: number): string | null;
  removeItem(key: string): void;
};

export type BrowserStorage = StorageLike & {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
};

export type DraftStorages = {
  local: BrowserStorage | null;
  session: BrowserStorage | null;
};

function accessWindowStorage(name: "localStorage" | "sessionStorage"): BrowserStorage | null {
  try {
    const host = globalThis as typeof globalThis & {
      localStorage?: BrowserStorage;
      sessionStorage?: BrowserStorage;
    };
    const storage = host[name];
    if (!storage) return null;
    return storage;
  } catch {
    return null;
  }
}

/** Reads window storages without throwing in private mode or locked-down browsers. */
export function getBrowserDraftStorages(): DraftStorages {
  return {
    local: accessWindowStorage("localStorage"),
    session: accessWindowStorage("sessionStorage"),
  };
}

function safeGetItem(storage: BrowserStorage | null, key: string): string | null {
  if (!storage) return null;
  try {
    return storage.getItem(key);
  } catch {
    return null;
  }
}

function safeSetItem(storage: BrowserStorage | null, key: string, value: string): boolean {
  if (!storage) return false;
  try {
    storage.setItem(key, value);
    return true;
  } catch {
    return false;
  }
}

function safeRemoveItem(storage: BrowserStorage | null, key: string): void {
  if (!storage) return;
  try {
    storage.removeItem(key);
  } catch {
    /* storage may be unavailable */
  }
}

function packedDraftValue(raw: string, stored: ReadBrowserDraft): string {
  return stored.rewritten ?? raw;
}

/**
 * Loads a non-sensitive intake draft from localStorage, migrating a leftover
 * sessionStorage draft when needed. Expired or unreadable drafts are removed
 * from both stores. Never throws.
 */
export function loadPersistedIntakeDraft(
  storages: DraftStorages,
  now = Date.now()
): ReadBrowserDraft | null {
  const localRaw = safeGetItem(storages.local, INTAKE_DRAFT_KEY);
  const sessionRaw = safeGetItem(storages.session, INTAKE_DRAFT_KEY);
  const localDraft = localRaw ? readBrowserDraft(localRaw, now) : null;
  const sessionDraft = sessionRaw ? readBrowserDraft(sessionRaw, now) : null;

  if (localRaw && !localDraft) safeRemoveItem(storages.local, INTAKE_DRAFT_KEY);
  if (sessionRaw && !sessionDraft) safeRemoveItem(storages.session, INTAKE_DRAFT_KEY);

  const chosen = localDraft ?? sessionDraft;
  if (!chosen) return null;

  const sourceRaw = localDraft ? localRaw : sessionRaw;
  if (!sourceRaw) return chosen;
  const payload = packedDraftValue(sourceRaw, chosen);

  const wroteLocal = safeSetItem(storages.local, INTAKE_DRAFT_KEY, payload);
  if (wroteLocal) {
    safeRemoveItem(storages.session, INTAKE_DRAFT_KEY);
  } else {
    safeSetItem(storages.session, INTAKE_DRAFT_KEY, payload);
  }
  return chosen;
}

/**
 * Writes a packed draft to localStorage when possible, otherwise sessionStorage.
 * Sensitive fields are stripped again before the write. Never throws.
 */
export function savePersistedIntakeDraft(packed: string, storages: DraftStorages): boolean {
  let payload = packed;
  try {
    const parsed: unknown = JSON.parse(packed);
    const record = asObject(parsed);
    if (!record) return false;
    if (record.v === 1) {
      const data = asObject(record.data);
      if (!data) return false;
      const savedAt = typeof record.savedAt === "number" ? record.savedAt : Date.now();
      payload = packBrowserDraft(data, savedAt);
    } else {
      payload = packBrowserDraft(record);
    }
  } catch {
    return false;
  }

  if (safeSetItem(storages.local, INTAKE_DRAFT_KEY, payload)) {
    safeRemoveItem(storages.session, INTAKE_DRAFT_KEY);
    return true;
  }
  return safeSetItem(storages.session, INTAKE_DRAFT_KEY, payload);
}

/** Removes the intake draft from both localStorage and sessionStorage. Never throws. */
export function clearPersistedIntakeDraft(storages: DraftStorages): void {
  safeRemoveItem(storages.local, INTAKE_DRAFT_KEY);
  safeRemoveItem(storages.session, INTAKE_DRAFT_KEY);
}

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

export function clearIntakeBrowserState(
  ...storages: Array<StorageLike | null | undefined>
): void {
  try {
    for (const storage of storages) {
      if (!storage) continue;
      try {
        const keys: string[] = [];
        for (let index = 0; index < storage.length; index += 1) {
          const key = storage.key(index);
          if (!key) continue;
          if (key === INTAKE_DRAFT_KEY || key.startsWith(CHECKOUT_INTAKE_PREFIX)) keys.push(key);
        }
        for (const key of keys) storage.removeItem(key);
      } catch {
        /* one store failing must not block the other */
      }
    }
  } finally {
    forgetCheckoutSecrets();
  }
}

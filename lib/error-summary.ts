/**
 * Safe log text for a caught error.
 * Notion and Stripe errors can echo submitted values in `message`.
 * Callers may log this string. They must not log the error object or its message.
 */

const SAFE_NAME = /^[A-Za-z][A-Za-z0-9_]{0,80}$/;
/** Provider codes are lowercase words. Digits are omitted so a value cannot be customer data. */
const SAFE_CODE = /^[a-z][a-z_]{1,63}$/;

function readCode(value: unknown): string | null {
  return typeof value === "string" && SAFE_CODE.test(value) ? value : null;
}

function readStatus(value: unknown): string | null {
  if (typeof value === "number" && value >= 100 && value <= 599) return String(value);
  if (typeof value === "string" && /^[1-5]\d{2}$/.test(value)) return value;
  return null;
}

export function errorSummary(err: unknown): string {
  const name = err instanceof Error && SAFE_NAME.test(err.name) ? err.name : "Error";
  const record =
    err && typeof err === "object" ? (err as Record<string, unknown>) : {};
  const code = readCode(record.code);
  const status = readStatus(record.status) ?? readStatus(record.statusCode);
  const parts = [name];
  if (code) parts.push(`code=${code}`);
  if (status) parts.push(`status=${status}`);
  return parts.join(" ");
}

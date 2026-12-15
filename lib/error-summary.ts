/**
 * Safe log text for a caught error.
 * Notion and Stripe errors can echo submitted values in `message`.
 * Callers may log this string. They must not log the error object or its message.
 */

const SAFE_TOKEN = /^[A-Za-z0-9_.:-]{1,80}$/;

function readToken(value: unknown): string | null {
  if (typeof value === "number" && Number.isInteger(value)) {
    const text = String(value);
    return SAFE_TOKEN.test(text) ? text : null;
  }
  if (typeof value === "string" && SAFE_TOKEN.test(value)) return value;
  return null;
}

function readStatus(value: unknown): string | null {
  if (typeof value === "number" && value >= 100 && value <= 599) return String(value);
  if (typeof value === "string" && /^[1-5]\d{2}$/.test(value)) return value;
  return null;
}

export function errorSummary(err: unknown): string {
  const name = err instanceof Error && SAFE_TOKEN.test(err.name) ? err.name : "Error";
  const record =
    err && typeof err === "object" ? (err as Record<string, unknown>) : {};
  const code = readToken(record.code);
  const status = readStatus(record.status) ?? readStatus(record.statusCode);
  const parts = [name];
  if (code) parts.push(`code=${code}`);
  if (status) parts.push(`status=${status}`);
  return parts.join(" ");
}

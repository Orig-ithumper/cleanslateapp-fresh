const UUID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function asIntakeId(value: unknown): string | number | null {
  if (typeof value === "number" && Number.isInteger(value) && value > 0) return value;
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (/^[1-9]\d*$/.test(trimmed)) {
    const numeric = Number(trimmed);
    if (Number.isSafeInteger(numeric)) return numeric;
  }
  return UUID.test(trimmed) ? trimmed : null;
}

/**
 * The live filing service returns the intake id as a UUID string, including
 * under intake.id. An older service returns a positive integer.
 */
export function filingIntakeId(body: unknown): string | number | null {
  if (!body || typeof body !== "object") return null;
  const record = body as Record<string, unknown>;
  const nested = record.intake;
  const nestedId =
    nested && typeof nested === "object"
      ? (nested as Record<string, unknown>).id
      : undefined;
  for (const value of [record.id, record.intake_id, nestedId]) {
    const parsed = asIntakeId(value);
    if (parsed !== null) return parsed;
  }
  return null;
}

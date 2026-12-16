import { timingSafeEqual } from "node:crypto";

/**
 * Vercel Cron sends `Authorization: Bearer <CRON_SECRET>` when that variable is set.
 * A missing secret never authorizes the cleanup route.
 */
export function cronAuthorized(
  authorization: string | null,
  secret: string | undefined | null
): boolean {
  const trimmed = secret?.trim() ?? "";
  if (!trimmed) return false;
  const expected = Buffer.from(`Bearer ${trimmed}`);
  const actual = Buffer.from(authorization ?? "");
  if (actual.length !== expected.length) return false;
  return timingSafeEqual(actual, expected);
}

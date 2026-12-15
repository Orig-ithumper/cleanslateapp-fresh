import { createHash, randomBytes, timingSafeEqual } from "node:crypto";

export const UPLOAD_GRANT_COOKIE = "mcs_upload";

/**
 * Matches the unpaid-upload cleanup window. Each successful upload or removal
 * refreshes it, so an open submission stays removable until that cleanup.
 */
export const UPLOAD_GRANT_MAX_AGE_SECONDS = 7 * 24 * 60 * 60;

const SECRET = /^[A-Za-z0-9_-]{43}$/;
const HASH = /^[a-f0-9]{64}$/;
const UUID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function newUploadSecret(): string {
  return randomBytes(32).toString("base64url");
}

export function readUploadSecret(value: string | undefined | null): string | null {
  if (typeof value !== "string" || !SECRET.test(value)) return null;
  return value;
}

export function hashUploadSecret(secret: string): string {
  return createHash("sha256").update(secret).digest("hex");
}

export function parseGrantHash(text: string): string | null {
  const hash = text.trim();
  return HASH.test(hash) ? hash : null;
}

export function grantHashMatches(secret: string, storedHash: string): boolean {
  const parsed = parseGrantHash(storedHash);
  if (!parsed || !readUploadSecret(secret)) return false;
  const actual = Buffer.from(hashUploadSecret(secret), "hex");
  const expected = Buffer.from(parsed, "hex");
  return timingSafeEqual(actual, expected);
}

export function grantPathname(submissionId: string): string | null {
  if (!UUID.test(submissionId)) return null;
  return `intake-grants/${submissionId.toLowerCase()}`;
}

export type GrantDecision = "allow" | "create" | "deny";

/**
 * `missing` means this browser may claim the submission.
 * An invalid or different hash is a deny, so a stranger cannot replace it.
 */
export function grantDecision(
  stored: "missing" | "invalid" | string,
  secret: string
): GrantDecision {
  if (!readUploadSecret(secret)) return "deny";
  if (stored === "missing") return "create";
  if (stored === "invalid") return "deny";
  return grantHashMatches(secret, stored) ? "allow" : "deny";
}

/**
 * A matching secret is allowed. A missing or different secret may be stored
 * only when this submission has no files yet, so a lost response can be
 * retried and a stranger cannot claim files that are already stored.
 */
export function claimAction(
  decision: GrantDecision,
  filesStored: boolean
): "allow" | "create" | "replace" | "deny" {
  if (decision === "allow") return "allow";
  if (filesStored) return "deny";
  return decision === "deny" ? "replace" : "create";
}

export function uploadGrantCookie(secret: string, production: boolean) {
  return {
    name: UPLOAD_GRANT_COOKIE,
    value: secret,
    options: {
      httpOnly: true as const,
      secure: production,
      sameSite: "lax" as const,
      path: "/api/upload",
      maxAge: UPLOAD_GRANT_MAX_AGE_SECONDS,
    },
  };
}

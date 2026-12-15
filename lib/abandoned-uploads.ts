import { grantSubmissionId, intakeSubmissionId } from "./blob-ref.ts";

/** Unpaid intake files older than this may be deleted by the daily cleanup. */
export const ABANDONED_AFTER_MS = 7 * 24 * 60 * 60 * 1000;

const PAID_PATH =
  /intake-uploads\/([0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12})\//gi;

export type StoredObjectAge = {
  pathname: string;
  uploadedAt: string | number | Date;
};

export function paidSubmissionIdsFromText(text: string): string[] {
  const ids = new Set<string>();
  for (const match of text.matchAll(PAID_PATH)) {
    ids.add(match[1].toLowerCase());
  }
  return [...ids];
}

export function collectStrings(value: unknown, out: string[] = []): string[] {
  if (typeof value === "string") {
    out.push(value);
    return out;
  }
  if (Array.isArray(value)) {
    for (const item of value) collectStrings(item, out);
    return out;
  }
  if (value && typeof value === "object") {
    for (const item of Object.values(value as Record<string, unknown>)) {
      collectStrings(item, out);
    }
  }
  return out;
}

function uploadedAtMs(value: string | number | Date): number | null {
  const ms = value instanceof Date ? value.getTime() : new Date(value).getTime();
  return Number.isFinite(ms) ? ms : null;
}

/**
 * Files to delete after a complete protection scan.
 * An incomplete scan must pass `protectedScanComplete: false`, which deletes nothing.
 * Unknown paths and unknown ages are kept.
 */
export function abandonedIntakePathnames(
  files: readonly StoredObjectAge[],
  protectedSubmissionIds: ReadonlySet<string>,
  now: number,
  protectedScanComplete: boolean
): string[] {
  if (!protectedScanComplete) return [];
  const doomed: string[] = [];
  for (const file of files) {
    const submissionId = intakeSubmissionId(file.pathname);
    if (!submissionId) continue;
    if (protectedSubmissionIds.has(submissionId)) continue;
    const at = uploadedAtMs(file.uploadedAt);
    if (at === null) continue;
    if (now - at < ABANDONED_AFTER_MS) continue;
    doomed.push(file.pathname);
  }
  return doomed;
}

/**
 * Grant blobs are not customer documents. Delete one only when its submission
 * is unprotected and no intake file for that submission is being kept.
 */
export function abandonedGrantPathnames(
  grants: readonly StoredObjectAge[],
  intakeFiles: readonly StoredObjectAge[],
  deletingIntake: readonly string[],
  protectedSubmissionIds: ReadonlySet<string>,
  now: number,
  protectedScanComplete: boolean
): string[] {
  if (!protectedScanComplete) return [];
  const deleting = new Set(deletingIntake);
  const kept = new Set<string>();
  for (const file of intakeFiles) {
    if (deleting.has(file.pathname)) continue;
    const submissionId = intakeSubmissionId(file.pathname);
    if (submissionId) kept.add(submissionId);
  }
  const doomed: string[] = [];
  for (const grant of grants) {
    const submissionId = grantSubmissionId(grant.pathname);
    if (!submissionId) continue;
    if (protectedSubmissionIds.has(submissionId)) continue;
    if (kept.has(submissionId)) continue;
    const at = uploadedAtMs(grant.uploadedAt);
    if (at === null) continue;
    if (now - at < ABANDONED_AFTER_MS) continue;
    doomed.push(grant.pathname);
  }
  return doomed;
}

import { MAX_COURT_DOCS, type UploadKind } from "./uploads.ts";

/**
 * Per-process cap on upload tokens for one submission. A replacement or a
 * failed attempt needs another token, so the cap is higher than the number
 * of files checkout will accept. Checkout still enforces 10 court files and
 * one ID. Like the rate limiter, each server instance has its own counts.
 */
const COURT_TOKEN_CAP = MAX_COURT_DOCS * 2;
const ID_TOKEN_CAP = 4;
const DD214_TOKEN_CAP = 4;
const WINDOW_MS = 60 * 60 * 1000;

type Bucket = { court: number; id: number; dd214: number; reset: number };

const buckets = new Map<string, Bucket>();

export function reserveUploadSlot(
  submissionId: string,
  kind: UploadKind,
  now = Date.now()
): string | null {
  const current = buckets.get(submissionId);
  const bucket =
    !current || current.reset <= now
      ? { court: 0, id: 0, dd214: 0, reset: now + WINDOW_MS }
      : current;
  if (kind === "court" && bucket.court >= COURT_TOKEN_CAP) {
    return `You can upload up to ${MAX_COURT_DOCS} court documents.`;
  }
  if (kind === "id" && bucket.id >= ID_TOKEN_CAP) {
    return "Only one government ID can be uploaded.";
  }
  if (kind === "dd214" && bucket.dd214 >= DD214_TOKEN_CAP) {
    return "Only one DD214 can be uploaded.";
  }
  if (kind === "court") bucket.court += 1;
  else if (kind === "dd214") bucket.dd214 += 1;
  else bucket.id += 1;
  buckets.set(submissionId, bucket);
  return null;
}

export function releaseUploadSlot(submissionId: string, kind: UploadKind): void {
  const bucket = buckets.get(submissionId);
  if (!bucket) return;
  if (kind === "court") bucket.court = Math.max(0, bucket.court - 1);
  else if (kind === "dd214") bucket.dd214 = Math.max(0, bucket.dd214 - 1);
  else bucket.id = Math.max(0, bucket.id - 1);
}

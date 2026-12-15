import { BlobNotFoundError, get, list, put } from "@vercel/blob";
import {
  claimAction,
  grantDecision,
  grantPathname,
  hashUploadSecret,
  parseGrantHash,
  readUploadSecret,
} from "./upload-grant.ts";

export class UploadGrantUnavailableError extends Error {
  constructor() {
    super("Upload grant could not be read");
    this.name = "UploadGrantUnavailableError";
  }
}

async function readLimitedText(
  stream: ReadableStream<Uint8Array>,
  maxBytes: number
): Promise<string> {
  const reader = stream.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value) continue;
      total += value.byteLength;
      if (total > maxBytes) throw new UploadGrantUnavailableError();
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return new TextDecoder().decode(bytes);
}

async function readGrantState(pathname: string): Promise<"missing" | "invalid" | string> {
  try {
    const result = await get(pathname, { access: "private", useCache: false });
    if (!result) return "missing";
    if (result.statusCode !== 200 || !result.stream) throw new UploadGrantUnavailableError();
    const hash = parseGrantHash(await readLimitedText(result.stream, 256));
    return hash ?? "invalid";
  } catch (err) {
    if (err instanceof BlobNotFoundError) return "missing";
    if (err instanceof UploadGrantUnavailableError) throw err;
    throw new UploadGrantUnavailableError();
  }
}

const claimQueue = new Map<string, Promise<unknown>>();

async function submissionHasStoredFiles(submissionId: string): Promise<boolean> {
  const listed = await list({ prefix: `intake-uploads/${submissionId.toLowerCase()}/`, limit: 1 });
  return listed.blobs.length > 0;
}

async function writeGrant(pathname: string, secret: string, allowOverwrite: boolean): Promise<void> {
  await put(pathname, hashUploadSecret(secret), {
    access: "private",
    contentType: "text/plain; charset=utf-8",
    addRandomSuffix: false,
    allowOverwrite,
    cacheControlMaxAge: 60,
  });
}

async function claimUploadGrantOnce(submissionId: string, secret: string): Promise<void> {
  const pathname = grantPathname(submissionId);
  if (!pathname || !readUploadSecret(secret)) {
    throw new Error("Upload path was rejected.");
  }
  const filesStored = await submissionHasStoredFiles(submissionId);
  const action = claimAction(grantDecision(await readGrantState(pathname), secret), filesStored);
  if (action === "allow") return;
  if (action === "deny") throw new Error("Upload path was rejected.");
  try {
    await writeGrant(pathname, secret, action === "replace");
  } catch {
    const again = claimAction(grantDecision(await readGrantState(pathname), secret), filesStored);
    if (again === "allow") return;
    if (again === "replace") {
      await writeGrant(pathname, secret, true);
      return;
    }
    throw new Error("Upload path was rejected.");
  }
}

/** One submission is claimed at a time on this server, so parallel first uploads share the outcome. */
export function claimUploadGrant(submissionId: string, secret: string): Promise<void> {
  const previous = claimQueue.get(submissionId) ?? Promise.resolve();
  const current = previous.then(
    () => claimUploadGrantOnce(submissionId, secret),
    () => claimUploadGrantOnce(submissionId, secret)
  );
  const settled = current.then(
    () => undefined,
    () => undefined
  );
  claimQueue.set(submissionId, settled);
  void settled.then(() => {
    if (claimQueue.get(submissionId) === settled) claimQueue.delete(submissionId);
  });
  return current;
}

export async function uploadRemovalAllowed(
  submissionId: string,
  secret: string | null
): Promise<boolean> {
  if (!secret || !readUploadSecret(secret)) return false;
  const pathname = grantPathname(submissionId);
  if (!pathname) return false;
  return grantDecision(await readGrantState(pathname), secret) === "allow";
}

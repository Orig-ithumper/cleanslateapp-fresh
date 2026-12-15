import { BlobNotFoundError, get, put } from "@vercel/blob";
import {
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

export async function claimUploadGrant(submissionId: string, secret: string): Promise<void> {
  const pathname = grantPathname(submissionId);
  if (!pathname || !readUploadSecret(secret)) {
    throw new Error("Upload path was rejected.");
  }
  const decision = grantDecision(await readGrantState(pathname), secret);
  if (decision === "allow") return;
  if (decision === "deny") throw new Error("Upload path was rejected.");
  try {
    await put(pathname, hashUploadSecret(secret), {
      access: "private",
      contentType: "text/plain; charset=utf-8",
      addRandomSuffix: false,
      allowOverwrite: false,
      cacheControlMaxAge: 60,
    });
  } catch {
    const again = grantDecision(await readGrantState(pathname), secret);
    if (again === "allow") return;
    throw new Error("Upload path was rejected.");
  }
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

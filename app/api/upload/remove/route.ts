import { BlobNotFoundError, del, head } from "@vercel/blob";
import { NextRequest, NextResponse } from "next/server";
import { submissionLabel } from "../../../../lib/blob-ref";
import { missingBlobConfigNames } from "../../../../lib/blob-auth";
import { deleteBlobWithRetry } from "../../../../lib/blob-delete";
import { errorSummary } from "../../../../lib/error-summary";
import { browserCorsHeaders, isAllowedBrowserOrigin } from "../../../../lib/origin";
import { clientAddress, createRateLimiter } from "../../../../lib/rate-limit";
import { UPLOAD_GRANT_COOKIE, readUploadSecret, uploadGrantCookie } from "../../../../lib/upload-grant";
import { uploadRemovalAllowed } from "../../../../lib/upload-grant-store";
import { releaseUploadSlot } from "../../../../lib/upload-quota";
import { isStoredIntakePath, type UploadKind } from "../../../../lib/uploads";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const removeLimiter = createRateLimiter(30, 10 * 60 * 1000);

function json(req: NextRequest, body: Record<string, unknown>, status: number) {
  return NextResponse.json(body, {
    status,
    headers: { "Cache-Control": "no-store", ...browserCorsHeaders(req) },
  });
}

function ownedUpload(pathname: string): { submissionId: string; kind: UploadKind } | null {
  const match = /^intake-uploads\/([0-9a-f-]{36})\/(court|id|dd214)\//i.exec(pathname);
  if (!match) return null;
  const submissionId = match[1];
  const folder = match[2].toLowerCase();
  const kind: UploadKind = folder === "id" ? "id" : folder === "dd214" ? "dd214" : "court";
  if (!isStoredIntakePath(pathname, submissionId, kind)) return null;
  return { submissionId, kind };
}

export function OPTIONS(req: NextRequest) {
  if (!isAllowedBrowserOrigin(req)) {
    return new NextResponse(null, { status: 403, headers: { Vary: "Origin" } });
  }
  return new NextResponse(null, { status: 204, headers: browserCorsHeaders(req) });
}

export async function POST(req: NextRequest) {
  if (!isAllowedBrowserOrigin(req)) {
    return json(req, { error: "This origin is not allowed." }, 403);
  }
  if (!removeLimiter(clientAddress(req.headers))) {
    return json(req, { error: "Too many requests. Please wait and try again." }, 429);
  }
  const missingBlob = missingBlobConfigNames();
  if (missingBlob.length > 0) {
    console.error(`[upload] Missing configuration: ${missingBlob.join(", ")}`);
    return json(req, { error: "File removal is temporarily unavailable." }, 503);
  }

  let pathname = "";
  try {
    const body = (await req.json()) as { pathname?: unknown };
    pathname = typeof body.pathname === "string" ? body.pathname : "";
  } catch {
    return json(req, { error: "Invalid JSON body" }, 400);
  }

  const owned = ownedUpload(pathname);
  if (!owned) return json(req, { error: "That file could not be removed." }, 422);

  const secret = readUploadSecret(req.cookies.get(UPLOAD_GRANT_COOKIE)?.value);
  let allowed = false;
  try {
    allowed = await uploadRemovalAllowed(owned.submissionId, secret);
  } catch (err) {
    console.error(
      "[upload] Could not check upload grant",
      submissionLabel(pathname),
      errorSummary(err)
    );
    return json(req, { error: "We couldn't remove that file. Please try again." }, 502);
  }
  if (!allowed || !secret) return json(req, { error: "That file could not be removed." }, 403);
  const grantedSecret = secret;

  function refreshed(response: NextResponse): NextResponse {
    const cookie = uploadGrantCookie(grantedSecret, process.env.NODE_ENV === "production");
    response.cookies.set(cookie.name, cookie.value, cookie.options);
    return response;
  }

  try {
    await head(pathname);
  } catch (err) {
    if (err instanceof BlobNotFoundError) {
      releaseUploadSlot(owned.submissionId, owned.kind);
      return refreshed(json(req, { ok: true }, 200));
    }
    return json(req, { error: "We couldn't remove that file. Please try again." }, 502);
  }

  const removed = await deleteBlobWithRetry(pathname, (target) => del(target));
  if (!removed) {
    return json(req, { error: "We couldn't remove that file. Please try again." }, 502);
  }
  releaseUploadSlot(owned.submissionId, owned.kind);
  return refreshed(json(req, { ok: true }, 200));
}

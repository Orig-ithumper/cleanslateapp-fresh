import { issueSignedToken } from "@vercel/blob";
import {
  handleUpload,
  handleUploadPresigned,
  type HandleUploadBody,
  type HandleUploadPresignedBody,
} from "@vercel/blob/client";
import { del } from "@vercel/blob";
import { NextRequest, NextResponse } from "next/server";
import { submissionLabel } from "../../../lib/blob-ref";
import { blobClientUploadMode, missingBlobConfigNames } from "../../../lib/blob-auth";
import { deleteBlobWithRetry } from "../../../lib/blob-delete";
import { browserCorsHeaders, isAllowedBrowserOrigin } from "../../../lib/origin";
import { clientAddress, createRateLimiter } from "../../../lib/rate-limit";
import { releaseUploadSlot, reserveUploadSlot } from "../../../lib/upload-quota";
import { claimUploadGrant } from "../../../lib/upload-grant-store";
import {
  UPLOAD_GRANT_COOKIE,
  newUploadSecret,
  readUploadSecret,
  uploadGrantCookie,
} from "../../../lib/upload-grant";
import {
  MAX_UPLOAD_BYTES,
  contentTypeForExtension,
  extensionOf,
  isUploadKind,
  requestedUploadPathError,
  uploadUrlIsPublic,
  type UploadKind,
} from "../../../lib/uploads";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const uploadLimiter = createRateLimiter(30, 10 * 60 * 1000);

function json(req: NextRequest, body: Record<string, unknown>, status: number) {
  return NextResponse.json(body, {
    status,
    headers: {
      "Cache-Control": "no-store",
      ...browserCorsHeaders(req),
    },
  });
}

function uploadQuotaError(clientPayload: string | null): string | null {
  if (!clientPayload) return "Upload path was rejected.";
  try {
    const parsed = JSON.parse(clientPayload) as { submissionId?: unknown; kind?: unknown };
    if (typeof parsed.submissionId !== "string") return "Upload path was rejected.";
    if (!isUploadKind(parsed.kind)) return "Upload path was rejected.";
    return reserveUploadSlot(parsed.submissionId, parsed.kind);
  } catch {
    return "Upload path was rejected.";
  }
}

export function OPTIONS(req: NextRequest) {
  if (!isAllowedBrowserOrigin(req)) {
    return new NextResponse(null, { status: 403, headers: { Vary: "Origin" } });
  }
  return new NextResponse(null, { status: 204, headers: browserCorsHeaders(req) });
}

function uploadEventType(body: unknown): string {
  if (!body || typeof body !== "object" || !("type" in body)) return "";
  const type = (body as { type?: unknown }).type;
  return typeof type === "string" ? type : "";
}

async function rejectPublicUpload(blob: { url: string; pathname: string }): Promise<void> {
  if (!uploadUrlIsPublic(blob.url)) return;
  const removed = await deleteBlobWithRetry(blob.pathname, (target) => del(target));
  if (!removed) {
    console.error("[upload] Public upload is still stored", submissionLabel(blob.pathname));
  }
  throw new Error("That file was not stored privately.");
}

function payloadFields(clientPayload: string | null): { submissionId: string | null; kind: UploadKind | null } {
  if (!clientPayload) return { submissionId: null, kind: null };
  try {
    const parsed = JSON.parse(clientPayload) as { submissionId?: unknown; kind?: unknown };
    return {
      submissionId: typeof parsed.submissionId === "string" ? parsed.submissionId : null,
      kind: isUploadKind(parsed.kind) ? parsed.kind : null,
    };
  } catch {
    return { submissionId: null, kind: null };
  }
}

async function authorizeClientUpload(
  pathname: string,
  clientPayload: string | null,
  grantSecret: string
): Promise<string> {
  const problem = requestedUploadPathError(pathname, clientPayload);
  if (problem) throw new Error(problem);
  const contentType = contentTypeForExtension(extensionOf(pathname));
  if (!contentType) throw new Error("Use a PDF, JPG, PNG, or DOCX file.");
  const quota = uploadQuotaError(clientPayload);
  if (quota) throw new Error(quota);
  const { submissionId, kind } = payloadFields(clientPayload);
  if (!submissionId) throw new Error("Upload path was rejected.");
  try {
    await claimUploadGrant(submissionId, grantSecret);
  } catch (err) {
    if (kind) releaseUploadSlot(submissionId, kind);
    throw err;
  }
  return contentType;
}

export async function POST(req: NextRequest) {
  let body: HandleUploadBody | HandleUploadPresignedBody;
  try {
    body = (await req.json()) as HandleUploadBody | HandleUploadPresignedBody;
  } catch {
    return json(req, { error: "Invalid JSON body" }, 400);
  }

  const type = uploadEventType(body);
  if (!type) {
    return json(req, { error: "Invalid upload request." }, 400);
  }

  if (type === "blob.generate-client-token" || type === "blob.generate-presigned-url") {
    if (!isAllowedBrowserOrigin(req)) {
      return json(req, { error: "This origin is not allowed." }, 403);
    }
    if (!uploadLimiter(clientAddress(req.headers))) {
      return json(req, { error: "Too many uploads. Please wait and try again." }, 429);
    }
  }

  const mode = blobClientUploadMode();
  if (!mode) {
    const missing = missingBlobConfigNames();
    console.error(
      `[upload] Missing configuration: ${missing.join(", ") || "Blob credentials"}`
    );
    return json(req, { error: "File upload is temporarily unavailable." }, 503);
  }

  const usePresigned = type === "blob.generate-presigned-url" || (type === "blob.upload-completed" && mode === "presigned");
  if (usePresigned && !process.env.BLOB_WEBHOOK_PUBLIC_KEY?.trim()) {
    console.error("[upload] BLOB_WEBHOOK_PUBLIC_KEY is not configured");
    return json(req, { error: "File upload is temporarily unavailable." }, 503);
  }

  const browserTokenRequest =
    type === "blob.generate-client-token" || type === "blob.generate-presigned-url";
  const existingSecret = browserTokenRequest
    ? readUploadSecret(req.cookies.get(UPLOAD_GRANT_COOKIE)?.value)
    : null;
  const grantSecret = browserTokenRequest ? (existingSecret ?? newUploadSecret()) : "";
  let claimed = false;

  function withGrantCookie(response: NextResponse): NextResponse {
    if (!claimed || !grantSecret) return response;
    const cookie = uploadGrantCookie(grantSecret, process.env.NODE_ENV === "production");
    response.cookies.set(cookie.name, cookie.value, cookie.options);
    return response;
  }

  try {
    const result = usePresigned
      ? await handleUploadPresigned({
          body: body as HandleUploadPresignedBody,
          request: req,
          getSignedToken: async (pathname, clientPayload) => {
            const contentType = await authorizeClientUpload(pathname, clientPayload, grantSecret);
            claimed = true;
            return {
              token: await issueSignedToken({
                pathname,
                operations: ["put"],
                allowedContentTypes: [contentType],
                maximumSizeInBytes: MAX_UPLOAD_BYTES,
              }),
              urlOptions: {
                allowedContentTypes: [contentType],
                maximumSizeInBytes: MAX_UPLOAD_BYTES,
                addRandomSuffix: true,
                allowOverwrite: false,
                tokenPayload: clientPayload,
              },
            };
          },
          onUploadCompleted: async ({ blob }) => {
            await rejectPublicUpload(blob);
          },
        })
      : await handleUpload({
          body: body as HandleUploadBody,
          request: req,
          onBeforeGenerateToken: async (pathname, clientPayload) => {
            const contentType = await authorizeClientUpload(pathname, clientPayload, grantSecret);
            claimed = true;
            return {
              // The client token signs these fields so the browser cannot
              // store a public file. Server-side cleanup of a public file
              // still calls the blob API directly and does not need this cookie.
              access: "private" as const,
              allowedContentTypes: [contentType],
              maximumSizeInBytes: MAX_UPLOAD_BYTES,
              addRandomSuffix: true,
              allowOverwrite: false,
              tokenPayload: clientPayload,
            };
          },
          onUploadCompleted: async ({ blob }) => {
            await rejectPublicUpload(blob);
          },
        });
    return withGrantCookie(
      NextResponse.json(result, {
        headers: {
          "Cache-Control": "no-store",
          ...browserCorsHeaders(req),
        },
      })
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : "";
    const safe =
      message === "Use a PDF, JPG, PNG, or DOCX file." ||
      message === "Upload path was rejected." ||
      message === "That file was not stored privately." ||
      message.startsWith("You can upload") ||
      message.startsWith("Only one government") ||
      message.startsWith("Only one DD214")
        ? message
        : "Upload was rejected.";
    return withGrantCookie(json(req, { error: safe }, 400));
  }
}

import { handleUpload, type HandleUploadBody } from "@vercel/blob/client";
import { NextRequest, NextResponse } from "next/server";
import { browserCorsHeaders, isAllowedBrowserOrigin } from "../../../lib/origin";
import { clientAddress, createRateLimiter } from "../../../lib/rate-limit";
import {
  MAX_UPLOAD_BYTES,
  contentTypeForExtension,
  extensionOf,
  requestedUploadPathError,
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

export function OPTIONS(req: NextRequest) {
  if (!isAllowedBrowserOrigin(req)) {
    return new NextResponse(null, { status: 403, headers: { Vary: "Origin" } });
  }
  return new NextResponse(null, { status: 204, headers: browserCorsHeaders(req) });
}

export async function POST(req: NextRequest) {
  let body: HandleUploadBody;
  try {
    body = (await req.json()) as HandleUploadBody;
  } catch {
    return json(req, { error: "Invalid JSON body" }, 400);
  }

  if (!body || typeof body !== "object" || !("type" in body)) {
    return json(req, { error: "Invalid upload request." }, 400);
  }

  if (body.type === "blob.generate-client-token") {
    if (!isAllowedBrowserOrigin(req)) {
      return json(req, { error: "This origin is not allowed." }, 403);
    }
    if (!uploadLimiter(clientAddress(req.headers))) {
      return json(req, { error: "Too many uploads. Please wait and try again." }, 429);
    }
  }

  if (!process.env.BLOB_READ_WRITE_TOKEN) {
    console.error("[upload] BLOB_READ_WRITE_TOKEN is not configured");
    return json(req, { error: "File upload is temporarily unavailable." }, 503);
  }

  try {
    const result = await handleUpload({
      body,
      request: req,
      onBeforeGenerateToken: async (pathname, clientPayload) => {
        const problem = requestedUploadPathError(pathname, clientPayload);
        if (problem) throw new Error(problem);
        const contentType = contentTypeForExtension(extensionOf(pathname));
        if (!contentType) throw new Error("Use a PDF, JPG, PNG, or DOCX file.");
        return {
          allowedContentTypes: [contentType],
          maximumSizeInBytes: MAX_UPLOAD_BYTES,
          addRandomSuffix: true,
          allowOverwrite: false,
          tokenPayload: clientPayload,
        };
      },
    });
    return NextResponse.json(result, {
      headers: {
        "Cache-Control": "no-store",
        ...browserCorsHeaders(req),
      },
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "";
    const safe =
      message === "Use a PDF, JPG, PNG, or DOCX file." ||
      message === "Upload path was rejected."
        ? message
        : "Upload was rejected.";
    return json(req, { error: safe }, 400);
  }
}

import { NextRequest, NextResponse } from "next/server";
import {
  createFounderSessionToken,
  founderSecretMatches,
} from "../../../../lib/founder-auth";
import {
  founderJson,
  founderNotConfigured,
  founderOriginDenied,
  founderSessionCookieHeader,
} from "../../../../lib/founder-http";
import { browserCorsHeaders } from "../../../../lib/origin";
import { clientAddress, createRateLimiter } from "../../../../lib/rate-limit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const loginLimiter = createRateLimiter(8, 10 * 60 * 1000);

export function OPTIONS(req: NextRequest) {
  const denied = founderOriginDenied(req);
  if (denied) {
    return new NextResponse(null, { status: 403, headers: { Vary: "Origin" } });
  }
  return new NextResponse(null, { status: 204, headers: browserCorsHeaders(req) });
}

export async function POST(req: NextRequest) {
  const denied = founderOriginDenied(req);
  if (denied) return denied;
  const missing = founderNotConfigured(req);
  if (missing) return missing;
  if (!loginLimiter(clientAddress(req.headers))) {
    return founderJson(req, { error: "Too many sign-in attempts. Please wait and try again." }, 429);
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return founderJson(req, { error: "Invalid JSON body" }, 400);
  }
  const secret =
    body && typeof body === "object" && typeof (body as { secret?: unknown }).secret === "string"
      ? (body as { secret: string }).secret
      : "";

  if (!founderSecretMatches(secret.trim())) {
    return founderJson(req, { error: "That founder secret was not accepted." }, 401);
  }

  const token = createFounderSessionToken();
  if (!token) {
    return founderJson(req, { error: "Founder comp is not configured.", configured: false }, 503);
  }

  return founderJson(
    req,
    { ok: true, authenticated: true },
    200,
    { "Set-Cookie": founderSessionCookieHeader(token) }
  );
}

import { NextRequest, NextResponse } from "next/server";
import {
  FOUNDER_COMP_COOKIE,
  founderCompConfigured,
  founderRequestAuthorized,
  founderSessionCookieOptions,
  serializeFounderCookie,
} from "./founder-auth.ts";
import { browserCorsHeaders, isAllowedBrowserOrigin } from "./origin.ts";

export function founderJson(
  req: NextRequest,
  body: Record<string, unknown>,
  status: number,
  extraHeaders?: Record<string, string>
) {
  return NextResponse.json(body, {
    status,
    headers: {
      "Cache-Control": "no-store",
      ...browserCorsHeaders(req),
      ...extraHeaders,
    },
  });
}

export function founderOriginDenied(req: NextRequest): NextResponse | null {
  if (isAllowedBrowserOrigin(req)) return null;
  return founderJson(req, { error: "This origin is not allowed." }, 403);
}

export function founderNotConfigured(req: NextRequest): NextResponse | null {
  if (founderCompConfigured()) return null;
  console.error("[founder-comp] FOUNDER_COMP_SECRET is not configured");
  return founderJson(
    req,
    { error: "Founder comp is not configured.", configured: false },
    503
  );
}

export function founderUnauthorized(req: NextRequest): NextResponse | null {
  const missing = founderNotConfigured(req);
  if (missing) return missing;
  if (founderRequestAuthorized(req.headers.get("cookie"))) return null;
  return founderJson(req, { error: "Sign in to continue.", authenticated: false }, 401);
}

export function founderSessionCookieHeader(token: string): string {
  return serializeFounderCookie(token, founderSessionCookieOptions());
}

export function founderClearedCookieHeader(): string {
  return serializeFounderCookie("", founderSessionCookieOptions(0));
}

export { FOUNDER_COMP_COOKIE };

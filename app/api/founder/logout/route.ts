import { NextRequest, NextResponse } from "next/server";
import {
  founderClearedCookieHeader,
  founderJson,
  founderOriginDenied,
} from "../../../../lib/founder-http";
import { browserCorsHeaders } from "../../../../lib/origin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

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
  return founderJson(
    req,
    { ok: true, authenticated: false },
    200,
    { "Set-Cookie": founderClearedCookieHeader() }
  );
}

import { NextRequest, NextResponse } from "next/server";
import { browserCorsHeaders, isAllowedBrowserOrigin } from "../../../lib/origin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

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

/**
 * Intake is saved by POST /api/intake. Payment starts from the personal /pay
 * link through POST /api/pay. This route no longer accepts a full intake or
 * opens Stripe Checkout.
 */
export async function POST(req: NextRequest) {
  if (!isAllowedBrowserOrigin(req)) {
    return json(req, { error: "This origin is not allowed." }, 403);
  }
  return json(
    req,
    {
      error:
        "Submit the intake first. If you appear likely eligible, use the personal payment link from your confirmation screen or email.",
    },
    410
  );
}

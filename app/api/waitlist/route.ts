import { NextRequest, NextResponse } from "next/server";
import { browserCorsHeaders, isAllowedBrowserOrigin } from "../../../lib/origin";
import { clientAddress, createRateLimiter } from "../../../lib/rate-limit";
import { validateWaitlistSignup } from "../../../lib/waitlist";
import { saveWaitlistSignup } from "../../../lib/waitlist-store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 30;

const waitlistLimiter = createRateLimiter(8, 10 * 60 * 1000);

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
  if (!isAllowedBrowserOrigin(req)) {
    return json(req, { error: "This origin is not allowed." }, 403);
  }

  if (!waitlistLimiter(clientAddress(req.headers))) {
    return json(req, { error: "Too many waitlist attempts. Please wait and try again." }, 429);
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return json(req, { error: "Invalid JSON body" }, 400);
  }

  const parsed = validateWaitlistSignup(body);
  if (!parsed.ok) {
    return json(req, { error: "Check the form and try again.", fields: parsed.errors }, 422);
  }

  const saved = await saveWaitlistSignup(parsed.value);
  if (!saved.ok) {
    return json(req, { error: saved.error }, saved.status);
  }

  return json(req, { ok: true, id: saved.id }, 200);
}

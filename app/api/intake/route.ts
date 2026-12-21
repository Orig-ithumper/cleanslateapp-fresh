import { NextRequest, NextResponse } from "next/server";
import { clientEligibilityView } from "../../../lib/eligibility-offer";
import { persistIntake } from "../../../lib/intake-persist";
import { validateIntake } from "../../../lib/intake-validation";
import { browserCorsHeaders, isAllowedBrowserOrigin } from "../../../lib/origin";
import { offerPaymentIfQualified } from "../../../lib/payment-offer";
import { clientAddress, createRateLimiter } from "../../../lib/rate-limit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const intakeLimiter = createRateLimiter(8, 10 * 60 * 1000);

type IntakeBody = Record<string, unknown>;

function json(req: NextRequest, body: IntakeBody, status: number) {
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

  if (!intakeLimiter(clientAddress(req.headers))) {
    return json(req, { error: "Too many intake attempts. Please wait and try again." }, 429);
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return json(req, { error: "Invalid JSON body" }, 400);
  }

  const parsed = validateIntake(body);
  if (!parsed.ok) {
    return json(req, { error: "Check the form and try again.", fields: parsed.errors }, 422);
  }

  const saved = await persistIntake(parsed.value);
  if (!saved.ok) {
    return json(req, { error: saved.error }, saved.status);
  }

  const eligibility = clientEligibilityView(saved.screening);
  const offer = await offerPaymentIfQualified({
    intake: saved.intake,
    recordId: saved.recordId,
    screening: saved.screening,
  });

  return json(
    req,
    {
      ok: true,
      recordId: saved.recordId,
      eligibility,
      outcome: eligibility.outcome,
      paymentUrl: eligibility.outcome === "Qualified" ? offer.paymentUrl : null,
      emailSent: offer.emailSent,
    },
    200
  );
}

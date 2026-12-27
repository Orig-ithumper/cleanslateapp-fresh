import { NextRequest } from "next/server";
import { compFounderCase, createNotionFounderStore } from "../../../../lib/founder-comp";
import {
  founderJson,
  founderOriginDenied,
  founderUnauthorized,
} from "../../../../lib/founder-http";
import { clientAddress, createRateLimiter } from "../../../../lib/rate-limit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const compLimiter = createRateLimiter(10, 10 * 60 * 1000);

export async function POST(req: NextRequest) {
  const denied = founderOriginDenied(req);
  if (denied) return denied;
  const unauthorized = founderUnauthorized(req);
  if (unauthorized) return unauthorized;
  if (!compLimiter(clientAddress(req.headers))) {
    return founderJson(req, { error: "Too many comp attempts. Please wait and try again." }, 429);
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return founderJson(req, { error: "Invalid JSON body" }, 400);
  }
  const record =
    body && typeof body === "object" ? (body as { recordId?: unknown; reason?: unknown }) : {};
  const recordId = typeof record.recordId === "string" ? record.recordId : "";

  const store = createNotionFounderStore();
  if (!store) {
    return founderJson(req, { error: "Founder comp is temporarily unavailable." }, 503);
  }

  const result = await compFounderCase({ recordId, reason: record.reason }, store);
  if (!result.ok) {
    return founderJson(
      req,
      {
        error: result.error,
        alreadySettled: result.alreadySettled ?? false,
        case: result.case ?? null,
      },
      result.status
    );
  }
  return founderJson(
    req,
    {
      ok: true,
      case: result.case,
      emailSent: result.emailSent,
      chargedCents: result.chargedCents,
    },
    200
  );
}

import { NextRequest } from "next/server";
import {
  createNotionFounderStore,
  lookupFounderCases,
} from "../../../../lib/founder-comp";
import {
  founderJson,
  founderOriginDenied,
  founderUnauthorized,
} from "../../../../lib/founder-http";
import { clientAddress, createRateLimiter } from "../../../../lib/rate-limit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const lookupLimiter = createRateLimiter(20, 10 * 60 * 1000);

export async function POST(req: NextRequest) {
  const denied = founderOriginDenied(req);
  if (denied) return denied;
  const unauthorized = founderUnauthorized(req);
  if (unauthorized) return unauthorized;
  if (!lookupLimiter(clientAddress(req.headers))) {
    return founderJson(req, { error: "Too many lookups. Please wait and try again." }, 429);
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return founderJson(req, { error: "Invalid JSON body" }, 400);
  }
  const query =
    body && typeof body === "object" && typeof (body as { query?: unknown }).query === "string"
      ? (body as { query: string }).query
      : "";

  const store = createNotionFounderStore();
  if (!store) {
    return founderJson(req, { error: "Case lookup is temporarily unavailable." }, 503);
  }

  const result = await lookupFounderCases(query, store);
  if (!result.ok) {
    return founderJson(req, { error: result.error }, result.status);
  }
  return founderJson(req, { ok: true, matches: result.matches }, 200);
}

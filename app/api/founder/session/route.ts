import { NextRequest } from "next/server";
import {
  founderCompConfigured,
  founderRequestAuthorized,
} from "../../../../lib/founder-auth";
import { founderJson, founderOriginDenied } from "../../../../lib/founder-http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const denied = founderOriginDenied(req);
  if (denied) return denied;
  if (!founderCompConfigured()) {
    console.error("[founder-comp] FOUNDER_COMP_SECRET is not configured");
    return founderJson(
      req,
      { authenticated: false, configured: false, error: "Founder comp is not configured." },
      503
    );
  }
  const authenticated = founderRequestAuthorized(req.headers.get("cookie"));
  return founderJson(req, { authenticated, configured: true }, 200);
}

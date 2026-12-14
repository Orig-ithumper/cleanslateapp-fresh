import type { NextRequest } from "next/server";
import { ALLOWED_SITE_ORIGINS, siteOrigin } from "./site.ts";

export function isAllowedBrowserOrigin(req: NextRequest): boolean {
  const origin = req.headers.get("origin");
  if (!origin) return true;

  let parsed: URL;
  try {
    parsed = new URL(origin);
  } catch {
    return false;
  }

  const host =
    req.headers.get("x-forwarded-host") ?? req.headers.get("host");
  if (host && parsed.host === host) return true;
  if (ALLOWED_SITE_ORIGINS.includes(parsed.origin)) return true;
  return parsed.origin === siteOrigin();
}

/**
 * Never returns "*".
 * Echoes one of the three public origins, or the deployment's own host
 * (so fonts keep loading on cleanslateapp-fresh.vercel.app and localhost).
 * Any other origin receives the apply host, which will not match the caller.
 */
export function resolveCorsOrigin(req: NextRequest): string {
  const origin = req.headers.get("origin");
  if (origin && ALLOWED_SITE_ORIGINS.includes(origin)) return origin;

  if (origin) {
    try {
      const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host");
      if (host && new URL(origin).host === host) return origin;
    } catch {
      /* use the default below */
    }
  }

  return ALLOWED_SITE_ORIGINS[0];
}

export function browserCorsHeaders(req: NextRequest): Record<string, string> {
  return {
    "Access-Control-Allow-Origin": resolveCorsOrigin(req),
    Vary: "Origin",
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
  };
}

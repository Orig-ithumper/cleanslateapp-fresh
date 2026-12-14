import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { browserCorsHeaders, isAllowedBrowserOrigin } from "./lib/origin";

export function middleware(request: NextRequest) {
  if (request.method === "OPTIONS" && request.nextUrl.pathname.startsWith("/api/")) {
    const allowed = isAllowedBrowserOrigin(request);
    return new NextResponse(null, {
      status: allowed ? 204 : 403,
      headers: browserCorsHeaders(request),
    });
  }

  const response = NextResponse.next();
  for (const [key, value] of Object.entries(browserCorsHeaders(request))) {
    response.headers.set(key, value);
  }
  return response;
}

export const config = {
  matcher: ["/((?!_next/image).*)"],
};

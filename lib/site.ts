/**
 * This Next.js app is served at apply.my-clean-slate.com.
 * www.my-clean-slate.com is the Squarespace marketing site.
 * Set NEXT_PUBLIC_BASE_URL in Vercel to override the default.
 */
export const DEFAULT_SITE_ORIGIN = "https://apply.my-clean-slate.com";

export const MARKETING_SITE_ORIGIN = "https://www.my-clean-slate.com";

export const ALLOWED_SITE_ORIGINS = [
  DEFAULT_SITE_ORIGIN,
  "https://my-clean-slate.com",
  MARKETING_SITE_ORIGIN,
];

export function siteOrigin(): string {
  const raw = process.env.NEXT_PUBLIC_BASE_URL?.trim();
  if (raw) {
    try {
      const url = new URL(raw);
      const local =
        url.hostname === "localhost" || url.hostname === "127.0.0.1";
      if (url.protocol === "https:" || (url.protocol === "http:" && local)) {
        return url.origin;
      }
    } catch {
      /* fall through to the default */
    }
  }
  if (process.env.NODE_ENV !== "production") {
    return "http://localhost:3000";
  }
  return DEFAULT_SITE_ORIGIN;
}

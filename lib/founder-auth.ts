import { createHash, createHmac, timingSafeEqual } from "node:crypto";

const TOKEN_VERSION = "v1";

/** Founder session stays signed in for 12 hours. */
export const FOUNDER_COMP_SESSION_TTL_MS = 12 * 60 * 60 * 1000;

export const FOUNDER_COMP_COOKIE = "cs_founder_comp";

export type FounderCookieOptions = {
  httpOnly: true;
  secure: boolean;
  sameSite: "strict";
  path: "/";
  maxAge: number;
};

function founderSecret(): string | null {
  const secret = process.env.FOUNDER_COMP_SECRET?.trim();
  return secret ? secret : null;
}

export function founderCompConfigured(): boolean {
  return founderSecret() !== null;
}

function digest(value: string): Buffer {
  return createHash("sha256").update(value, "utf8").digest();
}

/**
 * Compare secrets without leaking length through an early return.
 * A missing configured secret never matches.
 */
export function founderSecretMatches(provided: string | null | undefined): boolean {
  const secret = founderSecret();
  if (!secret) return false;
  const actual = typeof provided === "string" ? provided : "";
  return timingSafeEqual(digest(actual), digest(secret));
}

function encode(value: string): string {
  return Buffer.from(value, "utf8").toString("base64url");
}

function decode(value: string): string | null {
  try {
    return Buffer.from(value, "base64url").toString("utf8");
  } catch {
    return null;
  }
}

function sign(body: string, secret: string): string {
  return createHmac("sha256", secret).update(body).digest("base64url");
}

function safeEqual(left: string, right: string): boolean {
  const a = Buffer.from(left);
  const b = Buffer.from(right);
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

export function founderCookieSecure(): boolean {
  return process.env.NODE_ENV === "production";
}

export function founderSessionCookieOptions(
  maxAgeSeconds = Math.floor(FOUNDER_COMP_SESSION_TTL_MS / 1000)
): FounderCookieOptions {
  return {
    httpOnly: true,
    secure: founderCookieSecure(),
    sameSite: "strict",
    path: "/",
    maxAge: maxAgeSeconds,
  };
}

export function createFounderSessionToken(
  now = Date.now(),
  ttlMs = FOUNDER_COMP_SESSION_TTL_MS
): string | null {
  const secret = founderSecret();
  if (!secret) return null;
  const payload = { role: "founder", exp: now + ttlMs };
  const body = `${TOKEN_VERSION}.${encode(JSON.stringify(payload))}`;
  return `${body}.${sign(body, secret)}`;
}

export function verifyFounderSessionToken(
  token: string | null | undefined,
  now = Date.now()
): boolean {
  const secret = founderSecret();
  if (!secret || typeof token !== "string" || !token) return false;
  const parts = token.split(".");
  if (parts.length !== 3 || parts[0] !== TOKEN_VERSION) return false;
  const body = `${parts[0]}.${parts[1]}`;
  const expected = sign(body, secret);
  if (!safeEqual(parts[2] ?? "", expected)) return false;
  const raw = decode(parts[1] ?? "");
  if (!raw) return false;
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return false;
  }
  if (!parsed || typeof parsed !== "object") return false;
  const record = parsed as { role?: unknown; exp?: unknown };
  if (record.role !== "founder") return false;
  if (typeof record.exp !== "number" || !Number.isFinite(record.exp) || record.exp <= now) {
    return false;
  }
  return true;
}

export function readCookieValue(
  cookieHeader: string | null | undefined,
  name: string
): string | null {
  if (!cookieHeader) return null;
  for (const part of cookieHeader.split(";")) {
    const trimmed = part.trim();
    if (!trimmed) continue;
    const eq = trimmed.indexOf("=");
    if (eq <= 0) continue;
    if (trimmed.slice(0, eq) !== name) continue;
    const value = trimmed.slice(eq + 1);
    try {
      return decodeURIComponent(value);
    } catch {
      return value;
    }
  }
  return null;
}

export function founderRequestAuthorized(
  cookieHeader: string | null | undefined,
  now = Date.now()
): boolean {
  if (!founderCompConfigured()) return false;
  return verifyFounderSessionToken(readCookieValue(cookieHeader, FOUNDER_COMP_COOKIE), now);
}

export function serializeFounderCookie(
  value: string,
  options: FounderCookieOptions
): string {
  const parts = [
    `${FOUNDER_COMP_COOKIE}=${encodeURIComponent(value)}`,
    `Path=${options.path}`,
    `Max-Age=${options.maxAge}`,
    "HttpOnly",
    "SameSite=Strict",
  ];
  if (options.secure) parts.push("Secure");
  return parts.join("; ");
}

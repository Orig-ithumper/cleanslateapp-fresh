import { createHmac, timingSafeEqual } from "node:crypto";

const TOKEN_VERSION = "v1";
const RECORD_ID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Personal payment links stay valid for 14 days. */
export const PAYMENT_LINK_TTL_MS = 14 * 24 * 60 * 60 * 1000;

export type PaymentLinkPayload = {
  recordId: string;
  exp: number;
};

function paymentLinkSecret(): string | null {
  const secret = process.env.PAYMENT_LINK_SECRET?.trim();
  return secret ? secret : null;
}

export function paymentLinkConfigured(): boolean {
  return paymentLinkSecret() !== null;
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

export function createPaymentLinkToken(
  recordId: string,
  now = Date.now(),
  ttlMs = PAYMENT_LINK_TTL_MS
): string | null {
  const secret = paymentLinkSecret();
  if (!secret || !RECORD_ID.test(recordId)) return null;
  const payload: PaymentLinkPayload = {
    recordId: recordId.toLowerCase(),
    exp: now + ttlMs,
  };
  const body = `${TOKEN_VERSION}.${encode(JSON.stringify(payload))}`;
  return `${body}.${sign(body, secret)}`;
}

function readPaymentLinkPayload(token: string): PaymentLinkPayload | null {
  const secret = paymentLinkSecret();
  if (!secret || typeof token !== "string") return null;
  const parts = token.split(".");
  if (parts.length !== 3 || parts[0] !== TOKEN_VERSION) return null;
  const body = `${parts[0]}.${parts[1]}`;
  const expected = sign(body, secret);
  if (!safeEqual(parts[2] ?? "", expected)) return null;
  const raw = decode(parts[1] ?? "");
  if (!raw) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!parsed || typeof parsed !== "object") return null;
  const record = parsed as { recordId?: unknown; exp?: unknown };
  if (typeof record.recordId !== "string" || !RECORD_ID.test(record.recordId)) {
    return null;
  }
  if (typeof record.exp !== "number" || !Number.isFinite(record.exp)) {
    return null;
  }
  return { recordId: record.recordId.toLowerCase(), exp: record.exp };
}

export function verifyPaymentLinkToken(
  token: string,
  now = Date.now()
): PaymentLinkPayload | null {
  const payload = readPaymentLinkPayload(token);
  if (!payload || payload.exp <= now) return null;
  return payload;
}

/**
 * Founder lookup may use an expired personal payment link.
 * The HMAC still has to match, so a guessed token cannot open a case.
 */
export function paymentLinkRecordId(
  token: string,
  options?: { allowExpired?: boolean; now?: number }
): string | null {
  const payload = readPaymentLinkPayload(token);
  if (!payload) return null;
  const now = options?.now ?? Date.now();
  if (!options?.allowExpired && payload.exp <= now) return null;
  return payload.recordId;
}

export function paymentPageUrl(origin: string, token: string): string {
  return `${origin.replace(/\/+$/, "")}/pay?token=${encodeURIComponent(token)}`;
}

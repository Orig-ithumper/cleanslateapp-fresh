import { paymentLinkRecordId } from "./payment-link.ts";

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/i;
const DASHED_ID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const UNDASHED_ID = /^[0-9a-f]{32}$/i;

export type FounderLookupQuery =
  | { kind: "recordId"; recordId: string }
  | { kind: "email"; email: string }
  | { kind: "invalid"; error: string };

export function normalizeNotionRecordId(value: string): string | null {
  const trimmed = value.trim().toLowerCase();
  if (DASHED_ID.test(trimmed)) return trimmed;
  if (!UNDASHED_ID.test(trimmed)) return null;
  return `${trimmed.slice(0, 8)}-${trimmed.slice(8, 12)}-${trimmed.slice(12, 16)}-${trimmed.slice(16, 20)}-${trimmed.slice(20)}`;
}

function queryFromUrl(raw: string): FounderLookupQuery | null {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    try {
      url = new URL(raw, "https://apply.my-clean-slate.com");
    } catch {
      return null;
    }
  }

  const token = url.searchParams.get("token")?.trim() ?? "";
  if (token) {
    const recordId = paymentLinkRecordId(token, { allowExpired: true });
    if (!recordId) {
      return {
        kind: "invalid",
        error: "That payment link could not be read. Paste the intake ID or client email instead.",
      };
    }
    return { kind: "recordId", recordId };
  }

  const idParam = url.searchParams.get("id")?.trim() ?? "";
  const fromId = idParam ? normalizeNotionRecordId(idParam) : null;
  if (fromId) return { kind: "recordId", recordId: fromId };

  const pathId = url.pathname
    .split("/")
    .map((part) => normalizeNotionRecordId(part))
    .find((value): value is string => Boolean(value));
  if (pathId) return { kind: "recordId", recordId: pathId };

  if (url.search || url.pathname.includes("/pay") || url.pathname.includes("/confirmation")) {
    return {
      kind: "invalid",
      error: "That link did not include a readable intake ID or payment token.",
    };
  }
  return null;
}

/**
 * Accept a pasted /pay URL, confirmation URL, Notion/intake ID, or client email.
 * Whitespace is trimmed. Payment-link tokens may be expired; the signature still
 * has to match so a random string cannot open someone else's case.
 */
export function parseFounderLookupQuery(raw: string): FounderLookupQuery {
  const trimmed = raw.trim();
  if (!trimmed) {
    return { kind: "invalid", error: "Enter a payment link, intake ID, or client email." };
  }

  const asId = normalizeNotionRecordId(trimmed);
  if (asId) return { kind: "recordId", recordId: asId };

  if (EMAIL.test(trimmed)) {
    return { kind: "email", email: trimmed.toLowerCase() };
  }

  const fromUrl = queryFromUrl(trimmed);
  if (fromUrl) return fromUrl;

  return {
    kind: "invalid",
    error: "Enter a payment link, intake ID, or client email.",
  };
}

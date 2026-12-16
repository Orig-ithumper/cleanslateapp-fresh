/**
 * Base URL for the Railway filing API.
 * Returns null unless the address is an https URL with no embedded password.
 * Callers log a fixed warning and must not log the address itself.
 */
export function httpsServiceBase(raw: string | null | undefined): string | null {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (!trimmed.startsWith("https://")) return null;
  let url: URL;
  try {
    url = new URL(trimmed);
  } catch {
    return null;
  }
  if (url.protocol !== "https:") return null;
  if (url.username || url.password) return null;
  if (!url.hostname) return null;
  const path = url.pathname.replace(/\/+$/, "");
  return `${url.origin}${path}`;
}

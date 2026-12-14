/**
 * Vercel Blob auth.
 *
 * On Vercel, a connected store sets BLOB_STORE_ID. The OIDC token is not in
 * process.env at request time. @vercel/oidc reads it from the
 * x-vercel-oidc-token request header, and @vercel/blob calls that helper.
 * Do not read the token here or pass it into SDK calls.
 *
 * Off Vercel, OIDC needs BLOB_STORE_ID and VERCEL_OIDC_TOKEN (from
 * `vercel env pull`). A BLOB_READ_WRITE_TOKEN works in either place.
 */

function present(name: string): boolean {
  const value = process.env[name];
  return typeof value === "string" && value.trim().length > 0;
}

function onVercel(): boolean {
  return present("VERCEL");
}

export function blobOidcConfigured(): boolean {
  if (!present("BLOB_STORE_ID")) return false;
  if (onVercel()) return true;
  return present("VERCEL_OIDC_TOKEN");
}

export function blobTokenConfigured(): boolean {
  return present("BLOB_READ_WRITE_TOKEN");
}

export function blobStoreConfigured(): boolean {
  return blobOidcConfigured() || blobTokenConfigured();
}

/**
 * Names of missing credentials. Empty when the store can be used.
 * On Vercel, VERCEL_OIDC_TOKEN is not listed: the runtime supplies it.
 */
export function missingBlobConfigNames(): string[] {
  if (blobStoreConfigured()) return [];
  const missing: string[] = [];
  if (!present("BLOB_READ_WRITE_TOKEN")) missing.push("BLOB_READ_WRITE_TOKEN");
  if (!present("BLOB_STORE_ID")) missing.push("BLOB_STORE_ID");
  if (!onVercel() && !present("VERCEL_OIDC_TOKEN")) missing.push("VERCEL_OIDC_TOKEN");
  return missing;
}

export function missingEnvNames(names: readonly string[]): string[] {
  return names.filter((name) => !present(name));
}

/**
 * Browser uploads use presigned URLs when the store is connected with OIDC.
 * A read-write token alone keeps the client-token flow.
 */
export function blobClientUploadMode(): "presigned" | "token" | null {
  if (blobOidcConfigured()) return "presigned";
  if (blobTokenConfigured()) return "token";
  return null;
}

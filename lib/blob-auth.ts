/**
 * Vercel Blob auth. A connected private store on Vercel uses OIDC
 * (BLOB_STORE_ID plus the platform VERCEL_OIDC_TOKEN). A long-lived
 * BLOB_READ_WRITE_TOKEN still works for local or off-platform use.
 * The SDK reads those variables itself. Do not pass the OIDC token into calls.
 */

function present(name: string): boolean {
  const value = process.env[name];
  return typeof value === "string" && value.trim().length > 0;
}

export function blobOidcConfigured(): boolean {
  return present("BLOB_STORE_ID") && present("VERCEL_OIDC_TOKEN");
}

export function blobTokenConfigured(): boolean {
  return present("BLOB_READ_WRITE_TOKEN");
}

export function blobStoreConfigured(): boolean {
  return blobOidcConfigured() || blobTokenConfigured();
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

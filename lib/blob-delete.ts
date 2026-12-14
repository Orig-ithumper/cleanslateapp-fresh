/**
 * Retry a private-store delete. Logs the pathname and error name only,
 * never a public URL or file bytes.
 */
export async function deleteBlobWithRetry(
  pathname: string,
  remove: (pathname: string) => Promise<void>,
  attempts = 3
): Promise<boolean> {
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    try {
      await remove(pathname);
      return true;
    } catch (err) {
      if (attempt === attempts - 1) {
        console.error(
          "[blob] Could not delete stored file",
          pathname,
          err instanceof Error ? err.name : "unknown"
        );
        return false;
      }
    }
  }
  return false;
}

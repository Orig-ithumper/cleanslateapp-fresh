import { errorSummary } from "./error-summary.ts";
import { submissionLabel } from "./blob-ref.ts";

/**
 * Retry a private-store delete. Logs the submission id and error name, code,
 * or status. Never a pathname, public URL, or file bytes.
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
          submissionLabel(pathname),
          errorSummary(err)
        );
        return false;
      }
    }
  }
  return false;
}

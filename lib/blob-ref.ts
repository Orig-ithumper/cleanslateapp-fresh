const UUID =
  /[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}/i;

const UUID_EXACT =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const INTAKE = new RegExp(`^intake-uploads/(${UUID.source})/`, "i");
const SIGNATURE = new RegExp(`^signatures/(${UUID.source})`, "i");
const GRANT = new RegExp(`^intake-grants/(${UUID.source})$`, "i");

export function intakeSubmissionId(pathname: string): string | null {
  const match = INTAKE.exec(pathname);
  return match ? match[1].toLowerCase() : null;
}

export function protectionPathname(submissionId: string): string | null {
  if (!UUID_EXACT.test(submissionId)) return null;
  return `intake-protected/${submissionId.toLowerCase()}`;
}

export function grantSubmissionId(pathname: string): string | null {
  const match = GRANT.exec(pathname);
  return match ? match[1].toLowerCase() : null;
}

/** Log text for a stored object. Never includes the pathname or file name. */
export function submissionLabel(pathname: string): string {
  const intake = INTAKE.exec(pathname);
  if (intake) return `submission ${intake[1].toLowerCase()}`;
  const signature = SIGNATURE.exec(pathname);
  if (signature) return `submission ${signature[1].toLowerCase()}`;
  const grant = GRANT.exec(pathname);
  if (grant) return `submission ${grant[1].toLowerCase()}`;
  return "stored file";
}

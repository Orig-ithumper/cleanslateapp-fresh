/**
 * Court documents and government ID are uploaded by the browser straight to
 * Vercel Blob. This module only checks names, types, and sizes. The checkout
 * route later confirms each stored object is private.
 */

export const MAX_UPLOAD_BYTES = 25 * 1024 * 1024;

export const MAX_COURT_DOCS = 10;

export const ALLOWED_EXTENSIONS = ["pdf", "jpg", "jpeg", "png", "docx"] as const;

const CONTENT_TYPES: Record<(typeof ALLOWED_EXTENSIONS)[number], string> = {
  pdf: "application/pdf",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
};

const UUID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const REQUESTED_NAME =
  /^[A-Za-z0-9][A-Za-z0-9._-]{0,80}\.(pdf|jpg|jpeg|png|docx)$/i;

const STORED_NAME =
  /^[A-Za-z0-9][A-Za-z0-9._-]{0,180}\.(pdf|jpg|jpeg|png|docx)$/i;

export type UploadKind = "court" | "id" | "dd214";

export function isUploadKind(value: unknown): value is UploadKind {
  return value === "court" || value === "id" || value === "dd214";
}

export function extensionOf(name: string): string {
  const match = /\.([A-Za-z0-9]+)$/.exec(name.trim());
  return match ? match[1].toLowerCase() : "";
}

export function contentTypeForExtension(extension: string): string | null {
  if (!ALLOWED_EXTENSIONS.includes(extension as (typeof ALLOWED_EXTENSIONS)[number])) {
    return null;
  }
  return CONTENT_TYPES[extension as (typeof ALLOWED_EXTENSIONS)[number]];
}

export function isAllowedContentType(value: string): boolean {
  const base = value.split(";")[0]?.trim().toLowerCase() ?? "";
  const normalized = base === "image/jpg" ? "image/jpeg" : base;
  return Object.values(CONTENT_TYPES).includes(normalized);
}

export function safeUploadBasename(name: string): string {
  const extension = extensionOf(name);
  const leaf = name.split(/[/\\]/).pop() ?? "file";
  const stem = leaf
    .replace(/\.[^.]+$/, "")
    .replace(/[^A-Za-z0-9_-]/g, "")
    .slice(0, 40);
  return `${stem || "file"}${extension ? `.${extension}` : ""}`;
}

export function clientUploadError(file: {
  name: string;
  size: number;
  type: string;
}): string | null {
  if (!Number.isFinite(file.size) || file.size <= 0) {
    return "That file is empty.";
  }
  if (file.size > MAX_UPLOAD_BYTES) {
    return "Each file must be 25 MB or smaller.";
  }
  const expected = contentTypeForExtension(extensionOf(file.name));
  if (!expected) return "Use a PDF, JPG, PNG, or DOCX file.";
  const browserType = file.type.trim().toLowerCase();
  if (
    browserType &&
    browserType !== "application/octet-stream" &&
    !isAllowedContentType(browserType)
  ) {
    return "Use a PDF, JPG, PNG, or DOCX file.";
  }
  return null;
}

export function requestedUploadPathError(
  pathname: string,
  clientPayload: string | null
): string | null {
  let parsed: unknown = null;
  if (clientPayload) {
    try {
      parsed = JSON.parse(clientPayload);
    } catch {
      return "Upload path was rejected.";
    }
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    return "Upload path was rejected.";
  }
  const record = parsed as Record<string, unknown>;
  const submissionId = typeof record.submissionId === "string" ? record.submissionId : "";
  const kind = isUploadKind(record.kind) ? record.kind : null;
  if (!UUID.test(submissionId) || !kind) return "Upload path was rejected.";
  const prefix = `intake-uploads/${submissionId}/${kind}/`;
  if (!pathname.startsWith(prefix) || pathname.includes("\\") || pathname.includes("..")) {
    return "Upload path was rejected.";
  }
  const filename = pathname.slice(prefix.length);
  if (filename.includes("/")) return "Upload path was rejected.";
  if (!REQUESTED_NAME.test(filename)) return "Use a PDF, JPG, PNG, or DOCX file.";
  return null;
}

export function isStoredIntakePath(
  pathname: string,
  submissionId: string,
  kind: UploadKind
): boolean {
  if (!UUID.test(submissionId)) return false;
  const prefix = `intake-uploads/${submissionId}/${kind}/`;
  if (!pathname.startsWith(prefix) || pathname.includes("\\") || pathname.includes("..")) {
    return false;
  }
  const filename = pathname.slice(prefix.length);
  return !filename.includes("/") && STORED_NAME.test(filename);
}

export function uploadUrlIsPublic(url: string): boolean {
  try {
    const host = new URL(url).hostname;
    return host.endsWith(".public.blob.vercel-storage.com") || host === "blob.vercel-storage.com";
  } catch {
    return true;
  }
}

export function isPrivateBlobUrl(url: string): boolean {
  try {
    return new URL(url).hostname.endsWith(".private.blob.vercel-storage.com");
  } catch {
    return false;
  }
}

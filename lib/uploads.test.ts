import assert from "node:assert/strict";
import test from "node:test";
import {
  clientUploadError,
  isPrivateBlobUrl,
  isStoredIntakePath,
  requestedUploadPathError,
  safeUploadBasename,
  uploadUrlIsPublic,
} from "./uploads.ts";

const ID = "11111111-1111-4111-8111-111111111111";

test("accepts a court-document upload path for this submission", () => {
  const pathname = `intake-uploads/${ID}/court/packet.pdf`;
  assert.equal(
    requestedUploadPathError(pathname, JSON.stringify({ submissionId: ID, kind: "court" })),
    null
  );
  assert.equal(
    isStoredIntakePath(`intake-uploads/${ID}/court/packet-Ab12cd.pdf`, ID, "court"),
    true
  );
});

test("accepts one DD214 in its own folder", () => {
  const pathname = `intake-uploads/${ID}/dd214/DD214.pdf`;
  assert.equal(
    requestedUploadPathError(pathname, JSON.stringify({ submissionId: ID, kind: "dd214" })),
    null
  );
  assert.equal(isStoredIntakePath(`intake-uploads/${ID}/dd214/DD214-Ab12.pdf`, ID, "dd214"), true);
  assert.equal(isStoredIntakePath(`intake-uploads/${ID}/id/DD214.pdf`, ID, "dd214"), false);
  assert.equal(
    requestedUploadPathError(pathname, JSON.stringify({ submissionId: ID, kind: "id" })),
    "Upload path was rejected."
  );
});

test("rejects paths outside the private intake folder", () => {
  assert.equal(
    requestedUploadPathError("signatures/secret.png", JSON.stringify({ submissionId: ID, kind: "id" })),
    "Upload path was rejected."
  );
  assert.equal(
    requestedUploadPathError(
      `intake-uploads/${ID}/court/../../signatures/secret.png`,
      JSON.stringify({ submissionId: ID, kind: "court" })
    ),
    "Upload path was rejected."
  );
  assert.equal(isStoredIntakePath(`intake-uploads/${ID}/id/license.exe`, ID, "id"), false);
});

test("checks file size and type before upload", () => {
  assert.equal(
    clientUploadError({ name: "notes.docx", size: 100, type: "" }),
    null
  );
  assert.equal(
    clientUploadError({ name: "huge.pdf", size: 26 * 1024 * 1024, type: "application/pdf" }),
    "Each file must be 25 MB or smaller."
  );
  assert.equal(
    clientUploadError({ name: "virus.exe", size: 100, type: "application/octet-stream" }),
    "Use a PDF, JPG, PNG, or DOCX file."
  );
  assert.equal(safeUploadBasename("My ID (front).JPG"), "MyIDfront.jpg");
});

test("tells private blob hosts from public ones", () => {
  assert.equal(
    isPrivateBlobUrl("https://store.private.blob.vercel-storage.com/intake-uploads/a.pdf"),
    true
  );
  assert.equal(
    uploadUrlIsPublic("https://store.public.blob.vercel-storage.com/intake-uploads/a.pdf"),
    true
  );
  assert.equal(uploadUrlIsPublic("not a url"), true);
});

import assert from "node:assert/strict";
import test from "node:test";
import { releaseUploadSlot, reserveUploadSlot } from "./upload-quota.ts";

const ID = "33333333-3333-4333-8333-333333333333";

test("stops issuing government-id tokens after the retry cap", () => {
  assert.equal(reserveUploadSlot(ID, "id", 1_000), null);
  assert.equal(reserveUploadSlot(ID, "id", 1_000), null);
  assert.equal(reserveUploadSlot(ID, "id", 1_000), null);
  assert.equal(reserveUploadSlot(ID, "id", 1_000), null);
  assert.match(reserveUploadSlot(ID, "id", 1_000) ?? "", /government ID/);
  releaseUploadSlot(ID, "id");
  assert.equal(reserveUploadSlot(ID, "id", 1_000), null);
});

test("stops issuing DD214 tokens after the retry cap", () => {
  const submissionId = "44444444-4444-4444-8444-444444444444";
  assert.equal(reserveUploadSlot(submissionId, "dd214", 2_000), null);
  assert.equal(reserveUploadSlot(submissionId, "dd214", 2_000), null);
  assert.equal(reserveUploadSlot(submissionId, "dd214", 2_000), null);
  assert.equal(reserveUploadSlot(submissionId, "dd214", 2_000), null);
  assert.match(reserveUploadSlot(submissionId, "dd214", 2_000) ?? "", /DD214/);
  assert.equal(reserveUploadSlot(submissionId, "id", 2_000), null);
  releaseUploadSlot(submissionId, "dd214");
  assert.equal(reserveUploadSlot(submissionId, "dd214", 2_000), null);
});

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

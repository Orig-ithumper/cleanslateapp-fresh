import assert from "node:assert/strict";
import test from "node:test";
import { deleteBlobWithRetry } from "./blob-delete.ts";

test("retries a blob delete and reports success", async () => {
  let calls = 0;
  const removed = await deleteBlobWithRetry("intake-uploads/a/court/file.pdf", async () => {
    calls += 1;
    if (calls < 2) throw new Error("busy");
  });
  assert.equal(removed, true);
  assert.equal(calls, 2);
});

test("returns false after the last failed delete", async () => {
  let calls = 0;
  const removed = await deleteBlobWithRetry(
    "intake-uploads/a/court/file.pdf",
    async () => {
      calls += 1;
      throw new Error("nope");
    },
    3
  );
  assert.equal(removed, false);
  assert.equal(calls, 3);
});

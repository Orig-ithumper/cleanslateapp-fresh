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

test("logs the submission id and not the pathname or error message", async () => {
  const lines: unknown[][] = [];
  const original = console.error;
  console.error = (...args: unknown[]) => {
    lines.push(args);
  };
  const pathname =
    "intake-uploads/11111111-1111-4111-8111-111111111111/court/secret-packet.pdf";
  try {
    await deleteBlobWithRetry(
      pathname,
      async () => {
        throw Object.assign(new Error("blob url https://store.private.blob.vercel-storage.com/secret"), {
          name: "BlobError",
          code: "not_found",
        });
      },
      1
    );
  } finally {
    console.error = original;
  }
  const text = JSON.stringify(lines);
  assert.match(text, /submission 11111111-1111-4111-8111-111111111111/);
  assert.match(text, /BlobError code=not_found/);
  assert.equal(text.includes("secret-packet"), false);
  assert.equal(text.includes("court"), false);
  assert.equal(text.includes("blob.vercel-storage.com"), false);
});

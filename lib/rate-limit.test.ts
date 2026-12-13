import assert from "node:assert/strict";
import test from "node:test";
import { createRateLimiter } from "./rate-limit.ts";

test("blocks once the limit inside the window is reached", () => {
  const allow = createRateLimiter(2, 1_000);
  assert.equal(allow("1", 0), true);
  assert.equal(allow("1", 10), true);
  assert.equal(allow("1", 20), false);
  assert.equal(allow("1", 1_001), true);
});

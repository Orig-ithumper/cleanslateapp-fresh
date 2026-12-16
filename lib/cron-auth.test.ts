import assert from "node:assert/strict";
import test from "node:test";
import { cronAuthorized } from "./cron-auth.ts";

test("accepts only the configured bearer secret", () => {
  assert.equal(cronAuthorized("Bearer correct-secret", "correct-secret"), true);
  assert.equal(cronAuthorized("Bearer correct-secret", "  correct-secret  "), true);
  assert.equal(cronAuthorized("Bearer wrong-secret", "correct-secret"), false);
  assert.equal(cronAuthorized("Bearer correct-secret-extra", "correct-secret"), false);
  assert.equal(cronAuthorized(null, "correct-secret"), false);
  assert.equal(cronAuthorized("Bearer correct-secret", ""), false);
  assert.equal(cronAuthorized("Bearer correct-secret", undefined), false);
});

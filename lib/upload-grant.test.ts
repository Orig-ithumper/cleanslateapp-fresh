import assert from "node:assert/strict";
import test from "node:test";
import {
  claimAction,
  grantDecision,
  grantHashMatches,
  grantPathname,
  hashUploadSecret,
  newUploadSecret,
  parseGrantHash,
  readUploadSecret,
  uploadGrantCookie,
  UPLOAD_GRANT_MAX_AGE_SECONDS,
} from "./upload-grant.ts";

const SUBMISSION = "11111111-1111-4111-8111-111111111111";

test("a new upload secret is a browser-unreadable cookie value", () => {
  const secret = newUploadSecret();
  assert.equal(readUploadSecret(secret), secret);
  assert.equal(readUploadSecret(`${secret}extra`), null);
  assert.equal(readUploadSecret(""), null);
  const cookie = uploadGrantCookie(secret, true);
  assert.equal(cookie.name, "mcs_upload");
  assert.equal(cookie.options.httpOnly, true);
  assert.equal(cookie.options.secure, true);
  assert.equal(cookie.options.sameSite, "lax");
  assert.equal(cookie.options.path, "/api/upload");
  assert.equal(cookie.options.maxAge, UPLOAD_GRANT_MAX_AGE_SECONDS);
  assert.equal(UPLOAD_GRANT_MAX_AGE_SECONDS, 7 * 24 * 60 * 60);
  assert.equal(uploadGrantCookie(secret, false).options.secure, false);
});

test("the same secret matches its stored hash and a different secret does not", () => {
  const secret = newUploadSecret();
  const other = newUploadSecret();
  const hash = hashUploadSecret(secret);
  assert.equal(parseGrantHash(` ${hash}\n`), hash);
  assert.equal(parseGrantHash(hash.toUpperCase()), null);
  assert.equal(grantHashMatches(secret, hash), true);
  assert.equal(grantHashMatches(other, hash), false);
  assert.equal(grantDecision("missing", secret), "create");
  assert.equal(grantDecision(hash, secret), "allow");
  assert.equal(grantDecision(hash, other), "deny");
  assert.equal(grantDecision("invalid", secret), "deny");
  assert.equal(grantDecision("missing", "short"), "deny");
});

test("an empty submission can be claimed again, and stored files cannot", () => {
  const secret = newUploadSecret();
  const hash = hashUploadSecret(secret);
  assert.equal(claimAction(grantDecision("missing", secret), false), "create");
  assert.equal(claimAction(grantDecision(hash, newUploadSecret()), false), "replace");
  assert.equal(claimAction(grantDecision("missing", secret), true), "deny");
  assert.equal(claimAction(grantDecision(hash, newUploadSecret()), true), "deny");
  assert.equal(claimAction(grantDecision(hash, secret), true), "allow");
});

test("grant paths are tied to one submission id", () => {
  assert.equal(grantPathname(SUBMISSION), `intake-grants/${SUBMISSION}`);
  assert.equal(grantPathname(SUBMISSION.toUpperCase()), `intake-grants/${SUBMISSION}`);
  assert.equal(grantPathname("../signatures/secret"), null);
});

import assert from "node:assert/strict";
import test from "node:test";
import {
  FOUNDER_COMP_COOKIE,
  createFounderSessionToken,
  founderCompConfigured,
  founderCookieSecure,
  founderRequestAuthorized,
  founderSecretMatches,
  founderSessionCookieOptions,
  serializeFounderCookie,
  verifyFounderSessionToken,
} from "./founder-auth.ts";

const SECRET = "test-founder-comp-secret";

test("fail closed when FOUNDER_COMP_SECRET is unset", () => {
  delete process.env.FOUNDER_COMP_SECRET;
  assert.equal(founderCompConfigured(), false);
  assert.equal(founderSecretMatches(SECRET), false);
  assert.equal(createFounderSessionToken(), null);
  assert.equal(verifyFounderSessionToken("anything"), false);
  assert.equal(founderRequestAuthorized(`${FOUNDER_COMP_COOKIE}=anything`), false);
});

test("wrong or missing founder secret is rejected", () => {
  process.env.FOUNDER_COMP_SECRET = SECRET;
  assert.equal(founderSecretMatches("wrong-secret"), false);
  assert.equal(founderSecretMatches(""), false);
  assert.equal(founderSecretMatches(null), false);
  assert.equal(founderSecretMatches(SECRET), true);
  assert.equal(founderSecretMatches(`  ${SECRET}  `), false);
});

test("valid founder session signs in and expires", () => {
  process.env.FOUNDER_COMP_SECRET = SECRET;
  const now = 1_700_000_000_000;
  const token = createFounderSessionToken(now);
  assert.ok(token);
  assert.equal(verifyFounderSessionToken(token, now + 1000), true);
  assert.equal(verifyFounderSessionToken(`${token}x`, now + 1000), false);
  assert.equal(verifyFounderSessionToken(token, now + 12 * 60 * 60 * 1000 + 1), false);
  const cookie = serializeFounderCookie(token!, founderSessionCookieOptions());
  assert.match(cookie, /HttpOnly/);
  assert.match(cookie, /SameSite=Strict/);
  assert.equal(founderRequestAuthorized(cookie, now + 1000), true);
});

test("logout cookie clears the founder session", () => {
  process.env.FOUNDER_COMP_SECRET = SECRET;
  const cleared = serializeFounderCookie("", founderSessionCookieOptions(0));
  assert.match(cleared, /Max-Age=0/);
  assert.equal(founderRequestAuthorized(cleared), false);
});

test("session cookie is Secure in production", () => {
  const previous = process.env.NODE_ENV;
  process.env.NODE_ENV = "production";
  assert.equal(founderCookieSecure(), true);
  assert.equal(founderSessionCookieOptions().secure, true);
  process.env.NODE_ENV = previous;
});

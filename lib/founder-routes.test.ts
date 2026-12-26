import assert from "node:assert/strict";
import test from "node:test";
import {
  FOUNDER_COMP_COOKIE,
  createFounderSessionToken,
  founderCompConfigured,
  founderRequestAuthorized,
  founderSecretMatches,
  founderSessionCookieOptions,
  serializeFounderCookie,
} from "./founder-auth.ts";

const SECRET = "test-founder-comp-secret";

test("founder access fails closed when the secret env var is unset", () => {
  delete process.env.FOUNDER_COMP_SECRET;
  assert.equal(founderCompConfigured(), false);
  assert.equal(founderSecretMatches(SECRET), false);
  assert.equal(createFounderSessionToken(), null);
  assert.equal(founderRequestAuthorized(`${FOUNDER_COMP_COOKIE}=token`), false);
});

test("wrong or missing founder auth is rejected", () => {
  process.env.FOUNDER_COMP_SECRET = SECRET;
  assert.equal(founderSecretMatches("nope"), false);
  assert.equal(founderRequestAuthorized(null), false);
  assert.equal(founderRequestAuthorized(`${FOUNDER_COMP_COOKIE}=not-a-session`), false);
});

test("valid founder login issues a session cookie and logout clears it", () => {
  process.env.FOUNDER_COMP_SECRET = SECRET;
  assert.equal(founderSecretMatches(SECRET), true);
  const token = createFounderSessionToken();
  assert.ok(token);
  const signedIn = serializeFounderCookie(token!, founderSessionCookieOptions());
  assert.match(signedIn, /HttpOnly/);
  assert.match(signedIn, /SameSite=Strict/);
  assert.equal(founderRequestAuthorized(signedIn), true);

  const signedOut = serializeFounderCookie("", founderSessionCookieOptions(0));
  assert.match(signedOut, /Max-Age=0/);
  assert.equal(founderRequestAuthorized(signedOut), false);
});

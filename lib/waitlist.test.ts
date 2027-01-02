import assert from "node:assert/strict";
import test from "node:test";
import {
  MICHIGAN_COUNTIES,
  TEXAS_COUNTIES,
  isWaitlistState,
  validateWaitlistSignup,
} from "./waitlist.ts";
import { saveWaitlistSignup, waitlistPathname } from "./waitlist-store.ts";
import { validateIntake } from "./intake-validation.ts";

function signup(overrides: Record<string, unknown> = {}) {
  return {
    state: "Texas",
    fullName: "Jordan Hale",
    email: "jordan@example.com",
    phone: "",
    county: "Travis",
    note: "",
    adult: true,
    ...overrides,
  };
}

test("Texas and Michigan are waitlist states, and California is not", () => {
  assert.equal(isWaitlistState("Texas"), true);
  assert.equal(isWaitlistState("Michigan"), true);
  assert.equal(isWaitlistState("California"), false);
  assert.equal(TEXAS_COUNTIES.length, 254);
  assert.equal(MICHIGAN_COUNTIES.length, 83);
  assert.equal(TEXAS_COUNTIES.includes("Harris"), true);
  assert.equal(MICHIGAN_COUNTIES.includes("Wayne"), true);
});

test("accepts a complete Texas waitlist signup and a Michigan signup with a note", () => {
  const texas = validateWaitlistSignup(signup({ phone: "5125550100" }));
  assert.equal(texas.ok, true);
  if (!texas.ok) return;
  assert.equal(texas.value.state, "Texas");
  assert.equal(texas.value.phone, "(512) 555-0100");
  assert.equal(texas.value.county, "Travis");

  const michigan = validateWaitlistSignup(
    signup({
      state: "Michigan",
      county: "Wayne",
      note: "Misdemeanor from a few years ago.",
    })
  );
  assert.equal(michigan.ok, true);
  if (!michigan.ok) return;
  assert.equal(michigan.value.state, "Michigan");
  assert.equal(michigan.value.note, "Misdemeanor from a few years ago.");
});

test("waitlist rejects a Social Security number in the note and a missing adult confirmation", () => {
  const ssn = validateWaitlistSignup(signup({ note: "My number is 123-45-6789." }));
  assert.equal(ssn.ok, false);
  if (ssn.ok) return;
  assert.equal(ssn.errors.note, "Please remove any Social Security number from this note.");

  const adult = validateWaitlistSignup(signup({ adult: false }));
  assert.equal(adult.ok, false);
  if (adult.ok) return;
  assert.equal(adult.errors.adult, "Confirm that you are 18 or older.");
});

test("waitlist rejects California, a mismatched county, and a bad email", () => {
  const california = validateWaitlistSignup(signup({ state: "California", county: "Alameda" }));
  assert.equal(california.ok, false);
  if (california.ok) return;
  assert.equal(california.errors.state, "The waitlist is only for Texas and Michigan.");

  const mismatch = validateWaitlistSignup(signup({ county: "Wayne" }));
  assert.equal(mismatch.ok, false);
  if (mismatch.ok) return;
  assert.equal(mismatch.errors.county, "Select a Texas county.");

  const email = validateWaitlistSignup(signup({ email: "not-an-email" }));
  assert.equal(email.ok, false);
  if (email.ok) return;
  assert.equal(email.errors.email, "Enter a valid email address.");
});

test("full intake still rejects Texas and Michigan and does not rewrite them to California", () => {
  for (const state of ["Texas", "Michigan"]) {
    const result = validateIntake({
      state,
      fullName: "Jordan Hale",
      email: "jordan@example.com",
    });
    assert.equal(result.ok, false);
    if (result.ok) return;
    assert.equal(result.errors.state, "We currently serve California only.");
  }
});

test("waitlist store writes a private JSON file and fails closed when blob is missing", async () => {
  const writes: { pathname: string; body: string }[] = [];
  const saved = await saveWaitlistSignup(
    {
      state: "Texas",
      fullName: "Jordan Hale",
      email: "jordan@example.com",
      phone: "",
      county: "Travis",
      note: "",
      adult: true,
    },
    {
      configured: () => true,
      id: () => "11111111-1111-4111-8111-111111111111",
      now: () => new Date("2027-01-02T00:00:00.000Z"),
      put: async (pathname, body) => {
        writes.push({ pathname, body });
        return {
          pathname,
          url: "https://example.private.blob.vercel-storage.com/waitlist/texas/file.json",
        };
      },
    }
  );
  assert.equal(saved.ok, true);
  assert.equal(writes.length, 1);
  assert.equal(writes[0]?.pathname, "waitlist/texas/11111111-1111-4111-8111-111111111111.json");
  const stored = JSON.parse(writes[0]?.body ?? "{}") as { state?: string; kind?: string };
  assert.equal(stored.state, "Texas");
  assert.equal(stored.kind, "waitlist");

  const missing = await saveWaitlistSignup(
    {
      state: "Michigan",
      fullName: "Jordan Hale",
      email: "jordan@example.com",
      phone: "",
      county: "Wayne",
      note: "",
      adult: true,
    },
    { configured: () => false }
  );
  assert.equal(missing.ok, false);
  if (missing.ok) return;
  assert.equal(missing.status, 503);
});

test("waitlist store deletes a file that was not stored privately", async () => {
  const deleted: string[] = [];
  const saved = await saveWaitlistSignup(
    {
      state: "Michigan",
      fullName: "Jordan Hale",
      email: "jordan@example.com",
      phone: "",
      county: "Wayne",
      note: "",
      adult: true,
    },
    {
      configured: () => true,
      id: () => "22222222-2222-4222-8222-222222222222",
      put: async (pathname) => ({
        pathname,
        url: "https://example.public.blob.vercel-storage.com/waitlist/michigan/file.json",
      }),
      del: async (pathname) => {
        deleted.push(pathname);
      },
    }
  );
  assert.equal(saved.ok, false);
  if (saved.ok) return;
  assert.equal(saved.status, 502);
  assert.deepEqual(deleted, ["waitlist/michigan/22222222-2222-4222-8222-222222222222.json"]);
});

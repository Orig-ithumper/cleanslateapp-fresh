import assert from "node:assert/strict";
import test from "node:test";
import { validateIntake } from "./intake-validation.ts";

const NOW = new Date("2026-12-13T20:00:00.000Z");

function payload(overrides: Record<string, unknown> = {}) {
  return {
    serviceType: "Expungement",
    serviceFee: "1",
    fee: "1",
    waiver: "true",
    state: "California",
    fullName: "Ada Lopez",
    dob: "1990-01-15",
    email: "ada@example.com",
    phone: "(415) 555-0100",
    contactMethod: "Email",
    caseNumber: "CR-123",
    county: "Alameda",
    year: "2018",
    charge: "PC 484",
    disposition: "Convicted",
    signature: `data:image/png;base64,${"a".repeat(40)}`,
    acknowledged: true,
    flags: { warrants: false },
    submissionId: "11111111-1111-4111-8111-111111111111",
    returnToken: "22222222-2222-4222-8222-222222222222",
    ...overrides,
  };
}

test("accepts a complete California intake and ignores client prices", () => {
  const result = validateIntake(payload(), NOW);
  assert.equal(result.ok, true);
  if (!result.ok) return;
  assert.equal(result.value.serviceType, "Expungement");
  assert.equal("serviceFee" in result.value, false);
  assert.equal(result.value.flags.warrants, false);
  assert.equal(result.value.flags.pending, false);
});

test("rejects another state, a minor, and a missing signature", () => {
  const result = validateIntake(
    payload({ state: "Texas", dob: "2015-01-01", signature: "" }),
    NOW
  );
  assert.equal(result.ok, false);
  if (result.ok) return;
  assert.equal(result.errors.state, "We currently serve California only.");
  assert.match(result.errors.dob ?? "", /18 or older/);
  assert.equal(result.errors.signature, "Sign in the signature box.");
});

test("drops a submission id that is not a uuid", () => {
  const result = validateIntake(payload({ submissionId: "../etc" }), NOW);
  assert.equal(result.ok, true);
  if (!result.ok) return;
  assert.equal(result.value.submissionId, null);
});

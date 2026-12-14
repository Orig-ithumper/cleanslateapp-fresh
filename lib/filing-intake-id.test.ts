import assert from "node:assert/strict";
import test from "node:test";
import { filingIntakeId } from "./filing-intake-id.ts";

const UUID = "6f1e8b3a-2c4d-4e5f-8a9b-0c1d2e3f4a5b";

test("keeps a positive integer id from the older filing service", () => {
  assert.equal(filingIntakeId({ id: 42, name: "Ada" }), 42);
  assert.equal(filingIntakeId({ id: "42" }), 42);
});

test("accepts the UUID string the live intake route returns", () => {
  assert.equal(
    filingIntakeId({
      id: UUID,
      intake: { id: UUID },
      person: { id: "11111111-1111-4111-8111-111111111111" },
      case: { id: "22222222-2222-4222-8222-222222222222" },
      idempotent: false,
    }),
    UUID
  );
  assert.equal(filingIntakeId({ intake: { id: UUID } }), UUID);
  assert.equal(filingIntakeId({ intake_id: UUID }), UUID);
});

test("rejects a response that has no usable intake id", () => {
  assert.equal(filingIntakeId({}), null);
  assert.equal(filingIntakeId({ id: null }), null);
  assert.equal(filingIntakeId({ id: 0 }), null);
  assert.equal(filingIntakeId({ id: "not-an-id" }), null);
  assert.equal(filingIntakeId(null), null);
  assert.equal(filingIntakeId("42"), null);
});

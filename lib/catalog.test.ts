import assert from "node:assert/strict";
import test from "node:test";
import { CALIFORNIA, SERVICES, serviceFeeCents } from "./catalog.ts";

test("published service fees stay aligned with the intake form", () => {
  assert.deepEqual(
    SERVICES.map((service) => [service.value, service.fee]),
    [
      ["Expungement", 199],
      ["Record Sealing", 199],
      ["Felony Reduction (17(b))", 149],
      ["Early Termination of Probation", 149],
    ]
  );
  assert.equal(CALIFORNIA.estimatedCourtFilingFee, 120);
  assert.equal(serviceFeeCents("Expungement"), 19900);
  assert.equal(serviceFeeCents("Record Sealing"), 19900);
  assert.equal(serviceFeeCents("Not a service"), null);
});

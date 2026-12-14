import assert from "node:assert/strict";
import test from "node:test";
import {
  CALIFORNIA,
  SERVICES,
  formatUsdFromCents,
  serviceFeeCents,
  veteranRefundCents,
  veteranRefundDueCents,
} from "./catalog.ts";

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

test("veteran refund is 10% of the service fee, in cents", () => {
  assert.equal(veteranRefundCents(199), 1990);
  assert.equal(veteranRefundCents(149), 1490);
  assert.equal(formatUsdFromCents(1990), "$19.90");
  assert.equal(formatUsdFromCents(1490), "$14.90");
  assert.equal(formatUsdFromCents(0), "$0.00");
  assert.equal(veteranRefundDueCents("Expungement", "yes"), 1990);
  assert.equal(veteranRefundDueCents("Felony Reduction (17(b))", "yes"), 1490);
  assert.equal(veteranRefundDueCents("Record Sealing", "yes"), 1990);
  assert.equal(veteranRefundDueCents("Early Termination of Probation", "yes"), 1490);
  assert.equal(veteranRefundDueCents("Expungement", "no"), 0);
  assert.equal(veteranRefundDueCents("Expungement", ""), 0);
  assert.equal(veteranRefundDueCents("Not a service", "yes"), 0);
  assert.equal(veteranRefundCents(Number.NaN), 0);
});

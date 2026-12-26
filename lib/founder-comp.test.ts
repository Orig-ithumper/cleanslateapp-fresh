import assert from "node:assert/strict";
import test from "node:test";
import {
  compFounderCase,
  lookupFounderCases,
  type FounderCompStore,
} from "./founder-comp.ts";
import type { SavedIntakeSummary } from "./notion-intake.ts";
import { confirmationEmailHtml } from "./payment-settlement.ts";

const RECORD_ID = "aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee";

function pendingSummary(overrides: Partial<SavedIntakeSummary> = {}): SavedIntakeSummary {
  return {
    recordId: RECORD_ID,
    fullName: "Ada Lopez",
    email: "ada@example.com",
    serviceType: "Expungement",
    serviceFee: 199,
    filingFee: 120,
    county: "Alameda",
    caseNumber: "CR-123",
    paymentStatus: "Pending",
    eligibilityStatus: "Likely eligible",
    ...overrides,
  };
}

function memoryStore(initial: SavedIntakeSummary): FounderCompStore & {
  waived: string[];
  audits: string[][];
} {
  let current = { ...initial };
  const waived: string[] = [];
  const audits: string[][] = [];
  return {
    waived,
    audits,
    async loadById(recordId) {
      return recordId === current.recordId ? { ...current } : null;
    },
    async findByEmail(email) {
      return current.email === email ? [{ ...current }] : [];
    },
    async markWaived(recordId) {
      waived.push(recordId);
      current = { ...current, paymentStatus: "Waived" };
    },
    async appendAudit(_recordId, lines) {
      audits.push(lines);
    },
  };
}

test("case lookup returns a summary card for a synthetic intake", async () => {
  const store = memoryStore(pendingSummary());
  const byId = await lookupFounderCases(RECORD_ID, store);
  assert.equal(byId.ok, true);
  if (byId.ok) {
    assert.equal(byId.matches[0]?.fullName, "Ada Lopez");
    assert.equal(byId.matches[0]?.email, "ada@example.com");
    assert.equal(byId.matches[0]?.county, "Alameda");
    assert.equal(byId.matches[0]?.standardFee, 199);
    assert.equal(byId.matches[0]?.paymentStatus, "Pending");
  }

  const byEmail = await lookupFounderCases("ada@example.com", store);
  assert.equal(byEmail.ok, true);
  if (byEmail.ok) assert.equal(byEmail.matches.length, 1);
});

test("successful founder comp waives the fee at $0.00 and sends confirmation", async () => {
  const store = memoryStore(pendingSummary());
  const sent: { to: string; html: string; idempotencyKey: string }[] = [];
  const result = await compFounderCase(
    { recordId: RECORD_ID, reason: "  ", now: new Date("2026-12-26T20:00:00.000Z") },
    store,
    {
      sendEmail: async (params) => {
        sent.push(params);
        return { ok: true };
      },
    }
  );
  assert.equal(result.ok, true);
  if (result.ok) {
    assert.equal(result.chargedCents, 0);
    assert.equal(result.case.paymentStatus, "Waived");
    assert.equal(result.emailSent, true);
  }
  assert.deepEqual(store.waived, [RECORD_ID]);
  assert.equal(store.audits.length, 1);
  assert.match(store.audits[0]?.join("\n") ?? "", /Comped by: founder/);
  assert.match(store.audits[0]?.join("\n") ?? "", /Reason: Founder comp/);
  assert.match(store.audits[0]?.join("\n") ?? "", /Service fee charged: \$0.00/);
  assert.equal(sent.length, 1);
  assert.equal(sent[0]?.to, "ada@example.com");
  assert.match(sent[0]?.html ?? "", /\$0\.00/);
  assert.equal(sent[0]?.idempotencyKey, `payment-confirmation/founder-comp/${RECORD_ID}`);
});

test("already paid or already comped cases are not processed again", async () => {
  const paid = memoryStore(pendingSummary({ paymentStatus: "Paid" }));
  const paidResult = await compFounderCase({ recordId: RECORD_ID }, paid, {
    sendEmail: async () => {
      throw new Error("should not email");
    },
  });
  assert.equal(paidResult.ok, false);
  if (!paidResult.ok) {
    assert.equal(paidResult.status, 409);
    assert.equal(paidResult.alreadySettled, true);
  }
  assert.deepEqual(paid.waived, []);

  const waived = memoryStore(pendingSummary({ paymentStatus: "Waived" }));
  const waivedResult = await compFounderCase({ recordId: RECORD_ID }, waived, {
    sendEmail: async () => {
      throw new Error("should not email");
    },
  });
  assert.equal(waivedResult.ok, false);
  if (!waivedResult.ok) {
    assert.equal(waivedResult.status, 409);
    assert.match(waivedResult.error, /already comped/);
  }
  assert.deepEqual(waived.waived, []);
});

test("confirmation email for a founder comp shows $0.00", () => {
  const html = confirmationEmailHtml({
    summary: pendingSummary({ paymentStatus: "Waived" }),
    orderId: `founder-comp/${RECORD_ID}`,
    chargedCents: 0,
    paymentDate: new Date("2026-12-26T20:00:00.000Z"),
    idempotencyKey: `payment-confirmation/founder-comp/${RECORD_ID}`,
  });
  assert.match(html, /\$0\.00/);
  assert.equal(html.includes("$199.00"), false);
});

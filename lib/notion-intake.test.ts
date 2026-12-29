import assert from "node:assert/strict";
import test from "node:test";
import {
  optionalCheckoutAmountProperties,
  savedIntakeFromNotionPage,
  savedIntakeMayPay,
} from "./notion-intake.ts";

const page = {
  properties: {
    Name: { title: [{ plain_text: "Ada Lopez" }] },
    Email: { email: "ada@example.com" },
    "Service Type": { select: { name: "Expungement" } },
    "Service Fee": { number: 199 },
    "Filing Fee": { number: 120 },
    County: { rich_text: [{ plain_text: "Los Angeles" }] },
    "Case Number": { rich_text: [{ plain_text: "CR-123" }] },
    "Payment Status": { select: { name: "Pending" } },
    "Eligibility Status": { select: { name: "Likely eligible" } },
    "Needs Attorney Review": { checkbox: false },
  },
};

test("a pending likely-eligible Notion record can open payment", () => {
  const summary = savedIntakeFromNotionPage("aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee", page);
  assert.ok(summary);
  assert.equal(summary?.email, "ada@example.com");
  assert.equal(savedIntakeMayPay(summary!, false), true);
});

test("paid, review, and ineligible Notion records cannot open payment", () => {
  const summary = savedIntakeFromNotionPage("aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee", page);
  assert.ok(summary);
  assert.equal(savedIntakeMayPay({ ...summary!, paymentStatus: "Paid" }, false), false);
  assert.equal(savedIntakeMayPay({ ...summary!, paymentStatus: "Waived" }, false), false);
  assert.equal(savedIntakeMayPay(summary!, true), false);
  assert.equal(
    savedIntakeMayPay({ ...summary!, eligibilityStatus: "Likely not eligible" }, false),
    false
  );
  assert.equal(
    savedIntakeMayPay({ ...summary!, eligibilityStatus: "Needs attorney review" }, true),
    false
  );
});

test("checkout tax is written only when a matching Notion number column exists", () => {
  assert.deepEqual(
    optionalCheckoutAmountProperties(page, { taxCents: 1741, chargedCents: 21641 }),
    {}
  );
  assert.deepEqual(
    optionalCheckoutAmountProperties(
      {
        properties: {
          ...page.properties,
          "Sales Tax": { type: "number", number: null },
          "Amount Paid": { type: "number", number: 0 },
          "Filing Fee": { type: "number", number: 120 },
        },
      },
      { taxCents: 1741, chargedCents: 21641 }
    ),
    {
      "Sales Tax": { number: 17.41 },
      "Amount Paid": { number: 216.41 },
    }
  );
});

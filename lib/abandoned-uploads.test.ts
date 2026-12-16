import assert from "node:assert/strict";
import test from "node:test";
import {
  ABANDONED_AFTER_MS,
  abandonedGrantPathnames,
  abandonedIntakePathnames,
  paidSubmissionIdsFromText,
} from "./abandoned-uploads.ts";

const PAID = "11111111-1111-4111-8111-111111111111";
const UNPAID = "22222222-2222-4222-8222-222222222222";
const NOW = Date.parse("2026-12-15T00:00:00.000Z");
const OLD = new Date(NOW - ABANDONED_AFTER_MS - 60_000).toISOString();
const RECENT = new Date(NOW - 60_000).toISOString();

test("reads submission ids from paid record text and ignores other ids", () => {
  const text = [
    `Court document: intake-uploads/${PAID}/court/packet-abc.pdf`,
    "Notion page 33333333-3333-4333-8333-333333333333",
    `DD214 file: intake-uploads/${PAID.toUpperCase()}/dd214/DD214-ab.pdf`,
  ].join("\n");
  assert.deepEqual(paidSubmissionIdsFromText(text), [PAID]);
});

test("deletes only old intake files whose submission is not protected", () => {
  const files = [
    { pathname: `intake-uploads/${UNPAID}/court/old.pdf`, uploadedAt: OLD },
    { pathname: `intake-uploads/${UNPAID}/id/new.png`, uploadedAt: RECENT },
    { pathname: `intake-uploads/${PAID}/court/paid.pdf`, uploadedAt: OLD },
    { pathname: "signatures/11111111-1111-4111-8111-111111111111.png", uploadedAt: OLD },
    { pathname: `intake-uploads/${UNPAID}/dd214/unknown.pdf`, uploadedAt: "not-a-date" },
  ];
  const protectedIds = new Set([PAID]);
  assert.deepEqual(abandonedIntakePathnames(files, protectedIds, NOW, true), [
    `intake-uploads/${UNPAID}/court/old.pdf`,
  ]);
  assert.deepEqual(abandonedIntakePathnames(files, protectedIds, NOW, false), []);
});

test("deletes an old grant only when that submission has no kept files", () => {
  const files = [
    { pathname: `intake-uploads/${UNPAID}/court/old.pdf`, uploadedAt: OLD },
    { pathname: `intake-uploads/${PAID}/id/kept.png`, uploadedAt: RECENT },
  ];
  const grants = [
    { pathname: `intake-grants/${UNPAID}`, uploadedAt: OLD },
    { pathname: `intake-grants/${PAID}`, uploadedAt: OLD },
    { pathname: "intake-grants/not-an-id", uploadedAt: OLD },
  ];
  const deleting = abandonedIntakePathnames(files, new Set([PAID]), NOW, true);
  assert.deepEqual(
    abandonedGrantPathnames(grants, files, deleting, new Set([PAID]), NOW, true),
    [`intake-grants/${UNPAID}`]
  );
});

test("keeps the grant when the old file was not actually deleted", () => {
  const files = [{ pathname: `intake-uploads/${UNPAID}/court/old.pdf`, uploadedAt: OLD }];
  const grants = [{ pathname: `intake-grants/${UNPAID}`, uploadedAt: OLD }];
  assert.deepEqual(abandonedGrantPathnames(grants, files, [], new Set(), NOW, true), []);
});

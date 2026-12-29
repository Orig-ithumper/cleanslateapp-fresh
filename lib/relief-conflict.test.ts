import assert from "node:assert/strict";
import test from "node:test";
import {
  keepsAttorneyReferral,
  reliefAnswerConflicts,
  staffConfirmationConflicts,
} from "./relief-conflict.ts";

test("matching 1203.4 answers have no conflict warning", () => {
  assert.deepEqual(
    reliefAnswerConflicts({
      recordType: "Misdemeanor",
      serviceType: "Expungement",
      probationCompleted: "yes",
      currentlyOnProbation: "no",
      reliefStatute: "1203.4",
      reliefBasis: "fulfilled",
    }),
    []
  );
  assert.deepEqual(
    staffConfirmationConflicts({
      recordType: "Misdemeanor",
      serviceType: "Expungement",
      probationCompleted: "yes",
      currentlyOnProbation: "no",
      reliefStatute: "1203.4",
      reliefBasis: "fulfilled",
    }),
    []
  );
});

test("misdemeanor plus a prison or jail option is a named mismatch", () => {
  const prison = reliefAnswerConflicts({
    recordType: "Misdemeanor",
    probationCompleted: "yes",
    currentlyOnProbation: "no",
    reliefStatute: "1203.42",
  });
  assert.equal(prison.length >= 1, true);
  assert.match(prison.map((item) => item.message).join(" "), /misdemeanor/);
  assert.match(prison.map((item) => item.message).join(" "), /state prison/);
  assert.match(prison[0]?.message ?? "", /Please check this/);

  const jail = staffConfirmationConflicts({
    recordType: "Misdemeanor",
    probationCompleted: "yes",
    currentlyOnProbation: "no",
    reliefStatute: "1203.41",
    reliefBasis: "two_years_county",
  });
  assert.equal(jail.length >= 1, true);
  assert.match(jail.map((item) => item.message).join(" "), /county jail sentence/);
});

test("felony prison choices stay on the attorney path even when answers conflict", () => {
  const felonyPrison = {
    recordType: "Felony",
    serviceType: "Expungement",
    probationCompleted: "yes",
    currentlyOnProbation: "no",
    reliefStatute: "1203.42",
  };
  assert.equal(reliefAnswerConflicts(felonyPrison).length >= 1, true);
  assert.equal(keepsAttorneyReferral(felonyPrison), true);
  assert.deepEqual(staffConfirmationConflicts(felonyPrison), []);

  const consistentPrison = {
    recordType: "Felony",
    serviceType: "Expungement",
    probationCompleted: "no",
    currentlyOnProbation: "no",
    reliefStatute: "1203.42",
  };
  assert.deepEqual(reliefAnswerConflicts(consistentPrison), []);
  assert.equal(keepsAttorneyReferral(consistentPrison), true);
});

test("1203.4a against completed probation is a staff-confirmation mismatch", () => {
  const conflicts = staffConfirmationConflicts({
    recordType: "Misdemeanor",
    serviceType: "Expungement",
    probationCompleted: "yes",
    currentlyOnProbation: "no",
    reliefStatute: "1203.4a",
    reliefBasis: "honest_life",
  });
  assert.equal(conflicts.length, 1);
  assert.match(conflicts[0]?.message ?? "", /probation was completed/);
  assert.match(conflicts[0]?.message ?? "", /probation was not granted/);
});

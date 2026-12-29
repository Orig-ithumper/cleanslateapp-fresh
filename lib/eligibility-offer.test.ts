import assert from "node:assert/strict";
import test from "node:test";
import { screenEligibility } from "./eligibility.ts";
import {
  clientEligibilityView,
  clientOutcome,
  clientQualifiesForPayment,
} from "./eligibility-offer.ts";

const NO_FLAGS = {
  warrants: false,
  pending: false,
  priorExpungements: false,
  federal: false,
  sexOffense: false,
  violentOffense: false,
};

test("only a clean likely-eligible screen is Qualified and can receive a payment link", () => {
  const eligible = screenEligibility({
    recordType: "Misdemeanor",
    serviceType: "Expungement",
    probationCompleted: "yes",
    outstandingFines: "no",
    currentlyOnProbation: "no",
    multipleCases: "no",
    additionalCases: [],
    flags: NO_FLAGS,
  });
  assert.equal(eligible.status, "Likely eligible");
  assert.equal(clientOutcome(eligible), "Qualified");
  assert.equal(clientQualifiesForPayment(eligible), true);
  const view = clientEligibilityView(eligible);
  assert.equal(view.outcome, "Qualified");
  assert.equal(view.qualifiesForPayment, true);
  assert.match(view.headline, /likely eligible/i);
  assert.match(view.nextSteps.join(" "), /Filing Engine v2\.0/);
});

test("Likely not eligible maps to Ineligible and never offers payment", () => {
  const blocked = screenEligibility({
    recordType: "Misdemeanor",
    serviceType: "Expungement",
    probationCompleted: "yes",
    outstandingFines: "no",
    currentlyOnProbation: "yes",
    multipleCases: "no",
    additionalCases: [],
    flags: NO_FLAGS,
  });
  assert.equal(blocked.status, "Likely not eligible");
  assert.equal(clientOutcome(blocked), "Ineligible");
  assert.equal(clientQualifiesForPayment(blocked), false);
  const view = clientEligibilityView(blocked);
  assert.equal(view.outcome, "Ineligible");
  assert.equal(view.qualifiesForPayment, false);
  assert.match(view.headline, /do not currently appear eligible/i);
  assert.match(view.summary, /probation or parole/i);

  const pending = screenEligibility({
    recordType: "Misdemeanor",
    serviceType: "Expungement",
    probationCompleted: "yes",
    outstandingFines: "no",
    currentlyOnProbation: "no",
    multipleCases: "no",
    additionalCases: [],
    flags: { ...NO_FLAGS, pending: true },
  });
  assert.equal(clientOutcome(pending), "Ineligible");
  assert.match(clientEligibilityView(pending).summary, /pending case/i);
});

test("a conflicting dismissal choice needs confirmation and never offers payment", () => {
  const prisonOnMisdemeanor = screenEligibility({
    recordType: "Misdemeanor",
    serviceType: "Expungement",
    probationCompleted: "yes",
    outstandingFines: "no",
    currentlyOnProbation: "no",
    multipleCases: "no",
    additionalCases: [],
    flags: NO_FLAGS,
    reliefStatute: "1203.42",
    reliefBasis: "",
  });
  assert.equal(prisonOnMisdemeanor.status, "Needs manual review");
  assert.equal(clientOutcome(prisonOnMisdemeanor), "Needs confirmation");
  assert.equal(clientQualifiesForPayment(prisonOnMisdemeanor), false);
  const view = clientEligibilityView(prisonOnMisdemeanor);
  assert.equal(view.outcome, "Needs confirmation");
  assert.equal(view.qualifiesForPayment, false);
  assert.match(view.headline, /confirm one detail/i);
  assert.match(view.summary, /saved your intake/i);
  assert.match(view.summary, /email or phone/i);
  assert.doesNotMatch(view.headline, /Attorney referral/);

  const felonyPrison = screenEligibility({
    recordType: "Felony",
    serviceType: "Expungement",
    probationCompleted: "no",
    outstandingFines: "no",
    currentlyOnProbation: "no",
    multipleCases: "no",
    additionalCases: [],
    flags: NO_FLAGS,
    reliefStatute: "1203.42",
    reliefBasis: "",
  });
  assert.equal(felonyPrison.status, "Needs attorney review");
  assert.equal(clientOutcome(felonyPrison), "Attorney referral");
  assert.equal(clientQualifiesForPayment(felonyPrison), false);

  const matched = screenEligibility({
    recordType: "Misdemeanor",
    serviceType: "Expungement",
    probationCompleted: "yes",
    outstandingFines: "no",
    currentlyOnProbation: "no",
    multipleCases: "no",
    additionalCases: [],
    flags: NO_FLAGS,
    reliefStatute: "1203.4",
    reliefBasis: "fulfilled",
  });
  assert.equal(matched.status, "Likely eligible");
  assert.equal(clientOutcome(matched), "Qualified");
  assert.equal(clientQualifiesForPayment(matched), true);
});

test("review and flagged screens map to Attorney referral and never offer payment", () => {
  const felony = screenEligibility({
    recordType: "Felony",
    serviceType: "Expungement",
    probationCompleted: "yes",
    outstandingFines: "no",
    currentlyOnProbation: "no",
    multipleCases: "no",
    additionalCases: [],
    flags: NO_FLAGS,
  });
  assert.equal(felony.status, "Needs attorney review");
  assert.equal(clientOutcome(felony), "Attorney referral");
  const felonyView = clientEligibilityView(felony);
  assert.equal(felonyView.qualifiesForPayment, false);
  assert.match(felonyView.headline, /Attorney referral/);
  assert.match(felonyView.summary, /not a law firm/);
  assert.match(felonyView.nextSteps.join(" "), /legal aid/i);

  const multi = screenEligibility({
    recordType: "Misdemeanor",
    serviceType: "Expungement",
    probationCompleted: "yes",
    outstandingFines: "no",
    currentlyOnProbation: "no",
    multipleCases: "yes",
    additionalCases: [{ recordType: "Misdemeanor" }],
    flags: NO_FLAGS,
  });
  assert.equal(multi.needsAttorneyReview, true);
  assert.equal(clientOutcome(multi), "Attorney referral");
  assert.equal(clientQualifiesForPayment(multi), false);

  const manual = screenEligibility({
    recordType: "Juvenile",
    serviceType: "Expungement",
    probationCompleted: "yes",
    outstandingFines: "no",
    currentlyOnProbation: "no",
    multipleCases: "no",
    additionalCases: [],
    flags: NO_FLAGS,
  });
  assert.equal(manual.status, "Needs manual review");
  assert.equal(clientOutcome(manual), "Attorney referral");
  assert.equal(clientOutcome(null), "Attorney referral");
});

import assert from "node:assert/strict";
import test from "node:test";
import {
  ELIGIBILITY_STATUSES,
  NOTION_ELIGIBILITY_PROPERTIES,
  PATHWAYS,
  VETERAN_DISCOUNT_PROPERTY,
  checkboxIfPresent,
  notionSchemaProperties,
  screenEligibility,
  screeningBlocks,
  screeningNotionProperties,
  type ScreeningInput,
  type ScreeningResult,
} from "./eligibility.ts";

const NO_FLAGS = {
  warrants: false,
  pending: false,
  priorExpungements: false,
  federal: false,
  sexOffense: false,
  violentOffense: false,
};

function sample(overrides: Partial<ScreeningInput> = {}): ScreeningInput {
  return {
    recordType: "Misdemeanor",
    serviceType: "Expungement",
    probationCompleted: "yes",
    outstandingFines: "no",
    currentlyOnProbation: "no",
    multipleCases: "no",
    additionalCases: [],
    ...overrides,
    flags: { ...NO_FLAGS, ...overrides.flags },
  };
}

function screen(overrides: Partial<ScreeningInput> = {}): ScreeningResult {
  return screenEligibility(sample(overrides));
}

test("routing-guide rows map onto this form", () => {
  const misdemeanor = screen();
  assert.equal(misdemeanor.status, "Likely eligible");
  assert.equal(misdemeanor.pathway, PATHWAYS.dismissalAuto);
  assert.equal(misdemeanor.needsAttorneyReview, false);
  assert.match(misdemeanor.reasons.join(" "), /1203\.4/);

  const infraction = screen({
    recordType: "Infraction",
    probationCompleted: "no",
    currentlyOnProbation: "no",
  });
  assert.equal(infraction.status, "Likely eligible");
  assert.equal(infraction.pathway, PATHWAYS.infractionAuto);
  assert.equal(infraction.needsAttorneyReview, false);

  const infractionBlankProbation = screen({
    recordType: "Infraction",
    probationCompleted: "",
    currentlyOnProbation: "no",
  });
  assert.equal(infractionBlankProbation.status, "Likely eligible");
  assert.equal(infractionBlankProbation.pathway, PATHWAYS.infractionAuto);

  const felony = screen({
    recordType: "Felony",
    probationCompleted: "yes",
    currentlyOnProbation: "no",
  });
  assert.equal(felony.status, "Needs attorney review");
  assert.equal(felony.pathway, PATHWAYS.dismissalReview);
  assert.equal(felony.needsAttorneyReview, true);

  const wobbler = screen({
    recordType: "Felony",
    serviceType: "Felony Reduction (17(b))",
    probationCompleted: "yes",
    currentlyOnProbation: "no",
  });
  assert.equal(wobbler.status, "Needs attorney review");
  assert.equal(wobbler.pathway, PATHWAYS.wobblerReview);
  assert.equal(wobbler.needsAttorneyReview, true);
  assert.match(wobbler.reasons.join(" "), /17\(b\)/);

  const arrest = screen({
    recordType: "Arrest Only",
    serviceType: "Record Sealing",
    probationCompleted: "",
    currentlyOnProbation: "no",
  });
  assert.equal(arrest.status, "Likely eligible");
  assert.equal(arrest.pathway, PATHWAYS.arrestAuto);
  assert.match(arrest.pathway, /CR-409/);
  assert.match(arrest.pathway, /CR-410/);
  assert.doesNotMatch(arrest.pathway, /MC-410/);
  assert.match(arrest.reasons.join(" "), /CR-409/);
  assert.doesNotMatch(arrest.reasons.join(" "), /MC-410/);
  assert.equal(arrest.needsAttorneyReview, false);

  const other = screen({ recordType: "Other", probationCompleted: "", currentlyOnProbation: "" });
  assert.equal(other.status, "Needs manual review");
  assert.equal(other.pathway, PATHWAYS.manual);
  assert.equal(other.needsAttorneyReview, true);
});

test("clear blockers are likely not eligible and still need a person to look", () => {
  const onProbation = screen({
    probationCompleted: "no",
    currentlyOnProbation: "yes",
  });
  assert.equal(onProbation.status, "Likely not eligible");
  assert.equal(onProbation.pathway, PATHWAYS.dismissalAuto);
  assert.equal(onProbation.needsAttorneyReview, true);
  assert.match(onProbation.reasons.join(" "), /Do not auto-route/);

  const conflicting = screen({ probationCompleted: "yes", currentlyOnProbation: "yes" });
  assert.equal(conflicting.status, "Likely not eligible");
  assert.match(conflicting.reasons.join(" "), /which answer is right/);

  const felonyOnProbation = screen({
    recordType: "Felony",
    probationCompleted: "yes",
    currentlyOnProbation: "yes",
  });
  assert.equal(felonyOnProbation.status, "Likely not eligible");
  assert.equal(felonyOnProbation.pathway, PATHWAYS.dismissalReview);

  const infractionOnProbation = screen({
    recordType: "Infraction",
    probationCompleted: "no",
    currentlyOnProbation: "yes",
  });
  assert.equal(infractionOnProbation.status, "Likely not eligible");
  assert.equal(infractionOnProbation.pathway, PATHWAYS.infractionAuto);

  const warrants = screen({ flags: { warrants: true } });
  assert.equal(warrants.status, "Likely not eligible");
  assert.match(warrants.reasons.join(" "), /warrant/);

  const pending = screen({ flags: { pending: true } });
  assert.equal(pending.status, "Likely not eligible");
  assert.match(pending.reasons.join(" "), /pending case/);

  const otherWithWarrant = screen({
    recordType: "Other",
    flags: { warrants: true },
  });
  assert.equal(otherWithWarrant.status, "Likely not eligible");
  assert.equal(otherWithWarrant.pathway, PATHWAYS.manual);
});

test("softer flags and money questions go to attorney review, not a hard no", () => {
  for (const flag of ["sexOffense", "violentOffense", "federal", "priorExpungements"] as const) {
    const result = screen({ flags: { [flag]: true } });
    assert.equal(result.status, "Needs attorney review", flag);
    assert.equal(result.pathway, PATHWAYS.dismissalAuto, flag);
    assert.equal(result.needsAttorneyReview, true, flag);
    assert.notEqual(result.status, "Likely not eligible", flag);
  }

  const fines = screen({ outstandingFines: "yes" });
  assert.equal(fines.status, "Needs attorney review");
  assert.match(fines.reasons.join(" "), /restitution/);

  const blankFines = screen({ outstandingFines: "" });
  assert.equal(blankFines.status, "Likely eligible");
  assert.equal(blankFines.needsAttorneyReview, false);
});

test("multi-case clients stay on their pathway and are flagged for review", () => {
  const listed = screen({
    multipleCases: "yes",
    additionalCases: [{ recordType: "Misdemeanor" }],
  });
  assert.equal(listed.status, "Likely eligible");
  assert.equal(listed.pathway, PATHWAYS.dismissalAuto);
  assert.equal(listed.needsAttorneyReview, true);
  assert.match(listed.reasons.join(" "), /2 cases/);

  const saidYesOnly = screen({ multipleCases: "yes" });
  assert.equal(saidYesOnly.needsAttorneyReview, true);
  assert.equal(saidYesOnly.status, "Likely eligible");

  const extraWithoutTheQuestion = screen({
    multipleCases: "no",
    additionalCases: [{ recordType: "Infraction" }, { recordType: "Arrest Only" }],
  });
  assert.equal(extraWithoutTheQuestion.needsAttorneyReview, true);
  assert.match(extraWithoutTheQuestion.reasons.join(" "), /3 cases/);

  const extraFelony = screen({
    multipleCases: "yes",
    additionalCases: [{ recordType: "Felony" }],
  });
  assert.equal(extraFelony.status, "Needs attorney review");
  assert.equal(extraFelony.needsAttorneyReview, true);

  const extraUnclear = screen({
    multipleCases: "yes",
    additionalCases: [{ recordType: "Juvenile" }],
  });
  assert.equal(extraUnclear.status, "Needs manual review");

  const extraBlankType = screen({
    multipleCases: "yes",
    additionalCases: [{ recordType: "" }],
  });
  assert.equal(extraBlankType.status, "Needs manual review");
  assert.match(extraBlankType.reasons.join(" "), /no record type/);

  const blockedAndMulti = screen({
    multipleCases: "yes",
    additionalCases: [{ recordType: "Misdemeanor" }],
    flags: { pending: true },
  });
  assert.equal(blockedAndMulti.status, "Likely not eligible");
  assert.equal(blockedAndMulti.needsAttorneyReview, true);
});

test("services that are not a clean table match are not treated as eligible", () => {
  const reductionWhileOnProbation = screen({
    recordType: "Felony",
    serviceType: "Felony Reduction (17(b))",
    probationCompleted: "no",
    currentlyOnProbation: "yes",
  });
  assert.equal(reductionWhileOnProbation.status, "Needs attorney review");
  assert.equal(reductionWhileOnProbation.pathway, PATHWAYS.wobblerReview);
  assert.notEqual(reductionWhileOnProbation.status, "Likely not eligible");

  const reductionNotAFelony = screen({
    recordType: "Misdemeanor",
    serviceType: "Felony Reduction (17(b))",
  });
  assert.equal(reductionNotAFelony.status, "Needs manual review");
  assert.equal(reductionNotAFelony.pathway, PATHWAYS.manual);

  const earlyTermination = screen({
    serviceType: "Early Termination of Probation",
    probationCompleted: "no",
    currentlyOnProbation: "yes",
  });
  assert.equal(earlyTermination.status, "Needs manual review");
  assert.equal(earlyTermination.pathway, PATHWAYS.manual);
  assert.notEqual(earlyTermination.status, "Likely not eligible");

  const earlyButAlreadyDone = screen({
    serviceType: "Early Termination of Probation",
    probationCompleted: "yes",
    currentlyOnProbation: "no",
  });
  assert.equal(earlyButAlreadyDone.pathway, PATHWAYS.dismissalAuto);
  assert.equal(earlyButAlreadyDone.status, "Needs attorney review");

  const sealingAConviction = screen({ serviceType: "Record Sealing" });
  assert.equal(sealingAConviction.status, "Needs attorney review");
  assert.equal(sealingAConviction.pathway, PATHWAYS.dismissalAuto);

  const expungingAnArrest = screen({
    recordType: "Arrest Only",
    serviceType: "Expungement",
    probationCompleted: "",
    currentlyOnProbation: "no",
  });
  assert.equal(expungingAnArrest.status, "Needs attorney review");
  assert.equal(expungingAnArrest.pathway, PATHWAYS.arrestAuto);

  const arrestOnProbation = screen({
    recordType: "Arrest Only",
    serviceType: "Record Sealing",
    probationCompleted: "",
    currentlyOnProbation: "yes",
  });
  assert.equal(arrestOnProbation.status, "Needs attorney review");
  assert.notEqual(arrestOnProbation.status, "Likely not eligible");

  const infractionWithProbation = screen({
    recordType: "Infraction",
    probationCompleted: "yes",
    currentlyOnProbation: "no",
  });
  assert.equal(infractionWithProbation.pathway, PATHWAYS.dismissalReview);
  assert.equal(infractionWithProbation.status, "Needs attorney review");

  const infractionProbationBlankSupervision = screen({
    recordType: "Infraction",
    probationCompleted: "yes",
    currentlyOnProbation: "",
  });
  assert.equal(infractionProbationBlankSupervision.pathway, PATHWAYS.dismissalReview);
  assert.equal(infractionProbationBlankSupervision.status, "Needs attorney review");

  const infractionProbationStillSupervised = screen({
    recordType: "Infraction",
    probationCompleted: "yes",
    currentlyOnProbation: "yes",
  });
  assert.equal(infractionProbationStillSupervised.pathway, PATHWAYS.dismissalReview);
  assert.equal(infractionProbationStillSupervised.status, "Likely not eligible");

  const sealingUnclearProbation = screen({
    recordType: "Misdemeanor",
    serviceType: "Record Sealing",
    probationCompleted: "no",
    currentlyOnProbation: "no",
  });
  assert.equal(sealingUnclearProbation.status, "Needs manual review");
  assert.equal(sealingUnclearProbation.needsAttorneyReview, true);
  assert.match(sealingUnclearProbation.reasons.join(" "), /Record Sealing/);
});

test("juvenile, blank, and unfinished probation answers are manual", () => {
  const juvenile = screen({ recordType: "Juvenile" });
  assert.equal(juvenile.status, "Needs manual review");
  assert.equal(juvenile.pathway, PATHWAYS.manual);

  const blank = screen({ recordType: "", probationCompleted: "", currentlyOnProbation: "" });
  assert.equal(blank.status, "Needs manual review");
  assert.equal(blank.pathway, PATHWAYS.manual);

  const unfinished = screen({ probationCompleted: "no", currentlyOnProbation: "no" });
  assert.equal(unfinished.status, "Needs manual review");
  assert.equal(unfinished.pathway, PATHWAYS.manual);

  const supervisionBlank = screen({ currentlyOnProbation: "" });
  assert.equal(supervisionBlank.status, "Needs manual review");
  assert.equal(supervisionBlank.pathway, PATHWAYS.dismissalReview);
});

test("chosen dismissal that matches completed-probation 1203.4 stays auto-routed", () => {
  const matched = screen({
    reliefStatute: "1203.4",
    reliefBasis: "fulfilled",
  });
  assert.equal(matched.status, "Likely eligible");
  assert.equal(matched.pathway, PATHWAYS.dismissalAuto);
  assert.equal(matched.needsAttorneyReview, false);

  const early = screen({
    reliefStatute: "1203.4",
    reliefBasis: "discharged_early",
  });
  assert.equal(early.status, "Likely eligible");
  assert.equal(early.pathway, PATHWAYS.dismissalAuto);
  assert.equal(early.needsAttorneyReview, false);

  const infraction = screen({
    recordType: "Infraction",
    probationCompleted: "no",
    currentlyOnProbation: "no",
    reliefStatute: "1203.4a",
    reliefBasis: "honest_life",
  });
  assert.equal(infraction.status, "Likely eligible");
  assert.equal(infraction.pathway, PATHWAYS.infractionAuto);
  assert.equal(infraction.needsAttorneyReview, false);
});

test("misdemeanor with completed probation and a 1203.42 choice is not payable", () => {
  const result = screen({
    reliefStatute: "1203.42",
    reliefBasis: "",
  });
  assert.notEqual(result.status, "Likely eligible");
  assert.equal(result.status, "Needs manual review");
  assert.equal(result.pathway, PATHWAYS.statePrisonReview);
  assert.equal(result.needsAttorneyReview, true);
  assert.equal(result.reliefAnswerConflict, true);
  assert.match(result.reasons.join(" "), /1203\.42/);
  assert.match(result.reasons.join(" "), /state prison/i);
  assert.match(result.reasons.join(" "), /misdemeanor/i);
  assert.match(result.reasons.join(" "), /probation was completed/i);
});

test("felony with a 1203.42 choice stays in attorney review on a 1203.42 pathway", () => {
  const completedProbation = screen({
    recordType: "Felony",
    probationCompleted: "yes",
    currentlyOnProbation: "no",
    reliefStatute: "1203.42",
    reliefBasis: "",
  });
  assert.equal(completedProbation.status, "Needs attorney review");
  assert.equal(completedProbation.pathway, PATHWAYS.statePrisonReview);
  assert.equal(completedProbation.needsAttorneyReview, true);
  assert.equal(completedProbation.reliefAnswerConflict, false);
  assert.match(completedProbation.reasons.join(" "), /1203\.42/);
  assert.doesNotMatch(completedProbation.pathway, /1203\.4 \//);

  const prisonWithoutProbation = screen({
    recordType: "Felony",
    probationCompleted: "no",
    currentlyOnProbation: "no",
    reliefStatute: "1203.42",
    reliefBasis: "",
  });
  assert.equal(prisonWithoutProbation.status, "Needs attorney review");
  assert.equal(prisonWithoutProbation.pathway, PATHWAYS.statePrisonReview);
  assert.match(prisonWithoutProbation.reasons.join(" "), /1203\.42/);
});

test("a 1203.41 jail-sentence choice that conflicts with the other answers is not payable", () => {
  const misdemeanorJail = screen({
    reliefStatute: "1203.41",
    reliefBasis: "two_years_county",
  });
  assert.notEqual(misdemeanorJail.status, "Likely eligible");
  assert.equal(misdemeanorJail.status, "Needs manual review");
  assert.equal(misdemeanorJail.pathway, PATHWAYS.countyJailReview);
  assert.equal(misdemeanorJail.needsAttorneyReview, true);
  assert.equal(misdemeanorJail.reliefAnswerConflict, true);
  assert.match(misdemeanorJail.reasons.join(" "), /1203\.41/);
  assert.match(misdemeanorJail.reasons.join(" "), /county jail/i);

  const prisonThenCounty = screen({
    recordType: "Felony",
    reliefStatute: "1203.41",
    reliefBasis: "two_years_prison",
  });
  assert.equal(prisonThenCounty.status, "Needs attorney review");
  assert.equal(prisonThenCounty.pathway, PATHWAYS.countyJailReview);
  assert.equal(prisonThenCounty.reliefAnswerConflict, false);
  assert.match(prisonThenCounty.reasons.join(" "), /1203\.41/);
});

test("relief choice is intake-wide, and extra cases that cannot share it are flagged", () => {
  const extraMisdemeanor = screen({
    recordType: "Felony",
    multipleCases: "yes",
    additionalCases: [{ recordType: "Misdemeanor" }],
    reliefStatute: "1203.42",
    reliefBasis: "",
  });
  assert.notEqual(extraMisdemeanor.status, "Likely eligible");
  assert.equal(extraMisdemeanor.pathway, PATHWAYS.statePrisonReview);
  assert.equal(extraMisdemeanor.needsAttorneyReview, true);
  assert.match(extraMisdemeanor.reasons.join(" "), /additional case/i);
  assert.match(extraMisdemeanor.reasons.join(" "), /1203\.42/);

  const matchingProbationCases = screen({
    multipleCases: "yes",
    additionalCases: [{ recordType: "Misdemeanor" }],
    reliefStatute: "1203.4",
    reliefBasis: "fulfilled",
  });
  assert.equal(matchingProbationCases.status, "Likely eligible");
  assert.equal(matchingProbationCases.pathway, PATHWAYS.dismissalAuto);
  assert.equal(matchingProbationCases.needsAttorneyReview, true);
});

test("1203.4a against completed probation, and specialized statutes, go to review", () => {
  const noProbationStatute = screen({
    reliefStatute: "1203.4a",
    reliefBasis: "honest_life",
  });
  assert.equal(noProbationStatute.status, "Needs manual review");
  assert.equal(noProbationStatute.pathway, PATHWAYS.infractionReview);
  assert.equal(noProbationStatute.reliefAnswerConflict, true);
  assert.match(noProbationStatute.reasons.join(" "), /1203\.4a/);

  const deferred = screen({
    reliefStatute: "1203.43",
    reliefBasis: "court_records",
  });
  assert.equal(deferred.status, "Needs attorney review");
  assert.equal(deferred.pathway, PATHWAYS.deferredEntryReview);

  const trafficking = screen({
    reliefStatute: "1203.49",
    reliefBasis: "",
  });
  assert.equal(trafficking.status, "Needs attorney review");
  assert.equal(trafficking.pathway, PATHWAYS.traffickingReview);
});

test("empty or messy input does not throw", () => {
  const result = screenEligibility(null as unknown as ScreeningInput);
  assert.equal(result.status, "Needs manual review");
  assert.equal(result.pathway, PATHWAYS.manual);
  assert.ok(result.reasons.length > 0);
  assert.equal(result.reasons.every((reason) => reason.length > 0 && reason.length < 500), true);
});

test("staff section is labeled and is not a client decision", () => {
  const blocks = screeningBlocks(screen());
  assert.deepEqual(blocks[0], {
    type: "heading_2",
    text: "Eligibility screening (suggested)",
  });
  const text = blocks.map((block) => block.text).join("\n");
  assert.match(text, /plain-language qualification result/);
  assert.match(text, /Eligibility status: Likely eligible/);
  assert.match(text, /Suggested pathway: PC 1203\.4 \/ CR-180 \(auto-route\)/);
  assert.match(text, /Needs attorney review: No/);
  assert.equal(text.toLowerCase().includes("ssn"), false);
});

test("Notion columns are filled only when they exist and can hold the value", () => {
  assert.deepEqual(ELIGIBILITY_STATUSES, [
    "Likely eligible",
    "Needs attorney review",
    "Needs manual review",
    "Likely not eligible",
  ]);
  const result = screen({ flags: { warrants: true } });
  assert.deepEqual(screeningNotionProperties(null, result), {});
  assert.deepEqual(screeningNotionProperties({}, result), {});

  const ready = screeningNotionProperties(
    {
      "Eligibility Status": {
        type: "select",
        select: { options: [{ name: "Likely not eligible" }] },
      },
      "Suggested Pathway": { type: "rich_text", rich_text: {} },
      "Needs Attorney Review": { type: "checkbox", checkbox: {} },
      Name: { type: "title", title: {} },
    },
    result
  );
  assert.deepEqual(ready[NOTION_ELIGIBILITY_PROPERTIES.status], {
    select: { name: "Likely not eligible" },
  });
  assert.deepEqual(ready[NOTION_ELIGIBILITY_PROPERTIES.pathway], {
    rich_text: [{ text: { content: PATHWAYS.dismissalAuto } }],
  });
  assert.deepEqual(ready[NOTION_ELIGIBILITY_PROPERTIES.needsAttorneyReview], {
    checkbox: true,
  });
  assert.equal("Name" in ready, false);

  const statusOnly = screeningNotionProperties(
    {
      "Eligibility Status": {
        type: "status",
        status: { options: [{ name: "Likely eligible" }, { name: "Needs attorney review" }] },
      },
    },
    result
  );
  assert.deepEqual(statusOnly, {});

  const statusMatch = screeningNotionProperties(
    {
      "Eligibility Status": {
        type: "status",
        status: { options: [{ name: "Likely not eligible" }] },
      },
    },
    result
  );
  assert.deepEqual(statusMatch[NOTION_ELIGIBILITY_PROPERTIES.status], {
    status: { name: "Likely not eligible" },
  });

  const wrongCheckbox = screeningNotionProperties(
    { "Needs Attorney Review": { type: "rich_text", rich_text: {} } },
    screen()
  );
  assert.deepEqual(wrongCheckbox, {});

  const fromSource = notionSchemaProperties({
    properties: { "Eligibility Status": { type: "select", select: { options: [] } } },
  });
  assert.equal(fromSource?.["Eligibility Status"] != null, true);
  assert.equal(notionSchemaProperties({}), null);
  assert.equal(notionSchemaProperties(null), null);

  const prisonChoice = screen({
    reliefStatute: "1203.42",
    reliefBasis: "",
  });
  const newPathwaySelect = screeningNotionProperties(
    {
      "Suggested Pathway": { type: "select", select: { options: [{ name: PATHWAYS.dismissalAuto }] } },
    },
    prisonChoice
  );
  assert.deepEqual(newPathwaySelect[NOTION_ELIGIBILITY_PROPERTIES.pathway], {
    select: { name: PATHWAYS.statePrisonReview },
  });

  const newPathwayStatusMissing = screeningNotionProperties(
    {
      "Suggested Pathway": {
        type: "status",
        status: { options: [{ name: PATHWAYS.dismissalAuto }, { name: PATHWAYS.manual }] },
      },
    },
    prisonChoice
  );
  assert.deepEqual(newPathwayStatusMissing, {});

  const newPathwayStatusPresent = screeningNotionProperties(
    {
      "Suggested Pathway": {
        type: "status",
        status: { options: [{ name: PATHWAYS.statePrisonReview }] },
      },
    },
    prisonChoice
  );
  assert.deepEqual(newPathwayStatusPresent[NOTION_ELIGIBILITY_PROPERTIES.pathway], {
    status: { name: PATHWAYS.statePrisonReview },
  });

  const confirmation = screeningNotionProperties(
    {
      "Client outcome": { type: "select", select: { options: [{ name: "Attorney referral" }] } },
    },
    prisonChoice,
    "Needs confirmation"
  );
  assert.deepEqual(confirmation[NOTION_ELIGIBILITY_PROPERTIES.clientOutcome], {
    select: { name: "Needs confirmation" },
  });

  const confirmationStatusMissing = screeningNotionProperties(
    {
      "Client outcome": {
        type: "status",
        status: { options: [{ name: "Qualified" }, { name: "Attorney referral" }] },
      },
    },
    prisonChoice,
    "Needs confirmation"
  );
  assert.deepEqual(confirmationStatusMissing, {});

  const confirmationStatusPresent = screeningNotionProperties(
    {
      "Client outcome": {
        type: "status",
        status: { options: [{ name: "Needs confirmation" }] },
      },
    },
    prisonChoice,
    "Needs confirmation"
  );
  assert.deepEqual(confirmationStatusPresent[NOTION_ELIGIBILITY_PROPERTIES.clientOutcome], {
    status: { name: "Needs confirmation" },
  });

  const veteranOn = checkboxIfPresent(
    { "Veteran Discount Requested": { type: "checkbox", checkbox: {} } },
    VETERAN_DISCOUNT_PROPERTY,
    true
  );
  assert.deepEqual(veteranOn, { "Veteran Discount Requested": { checkbox: true } });
  assert.deepEqual(
    checkboxIfPresent({}, VETERAN_DISCOUNT_PROPERTY, true),
    {}
  );
  assert.deepEqual(
    checkboxIfPresent(
      { "Veteran Discount Requested": { type: "rich_text" } },
      VETERAN_DISCOUNT_PROPERTY,
      true
    ),
    {}
  );
});

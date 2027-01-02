import assert from "node:assert/strict";
import test from "node:test";
import {
  errorsForStep,
  formatSsnInput,
  incompleteIntakeDraft,
  intakeWarnings,
  isPreviousFormIntake,
  validateIntake,
} from "./intake-validation.ts";

const NOW = new Date("2026-12-13T20:00:00.000Z");
const SUBMISSION_ID = "11111111-1111-4111-8111-111111111111";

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
    ssn4: "",
    recordType: "Misdemeanor",
    caseNumber: "CR-123",
    countyResidence: "Alameda",
    countyFiling: "Los Angeles",
    countyConviction: "Orange",
    year: "2018",
    convictionDate: "2018-06-01",
    mailingAddress: {
      street: "1 Example Street",
      city: "Oakland",
      state: "CA",
      zip: "94612",
    },
    offenses: [
      {
        code: "Penal",
        section: "484(a)",
        offenseType: "Misdemeanor",
        description: "Example petty theft",
      },
    ],
    reliefStatute: "1203.4",
    reliefBasis: "fulfilled",
    serverName: "Jordan Mailer",
    serverStreet: "2 Example Avenue",
    serverCity: "Oakland",
    serverState: "CA",
    serverZip: "94612",
    serverAddressKind: "home",
    serviceMethod: "usps",
    serverSignature: `data:image/png;base64,${"b".repeat(40)}`,
    caseDescription: "Stopped for a citation in 2018.",
    probationCompleted: "yes",
    outstandingFines: "no",
    currentlyOnProbation: "no",
    multipleCases: "yes",
    additionalCases: [
      {
        caseNumber: "CR-9",
        county: "Kern",
        year: "2016",
        recordType: "Infraction",
        convictionDate: "2016-04-02",
        offenses: [{ code: "Vehicle", section: "12500", offenseType: "Infraction" }],
      },
    ],
    courtDocs: [`intake-uploads/${SUBMISSION_ID}/court/packet-abc123.pdf`],
    governmentId: `intake-uploads/${SUBMISSION_ID}/id/license-xyz.png`,
    referralSource: "Google",
    charge: "client supplied charge",
    disposition: "client supplied disposition",
    signature: `data:image/png;base64,${"a".repeat(40)}`,
    signDate: "December 13, 2026",
    agreedToTerms: true,
    acknowledged: true,
    flags: { warrants: false },
    submissionId: SUBMISSION_ID,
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
  assert.equal("charge" in result.value, false);
  assert.equal("disposition" in result.value, false);
  assert.equal(result.value.county, "Los Angeles");
  assert.equal(result.value.countyResidence, "Alameda");
  assert.equal(result.value.phone, "(415) 555-0100");
  assert.equal(result.value.ssn4, null);
  assert.equal(result.value.ssnFull, null);
  assert.equal(result.value.additionalCases.length, 1);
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
  assert.equal(result.errors.signature, "Signature is required");
});

test("rejects Michigan on the full intake path and does not rewrite it to California", () => {
  const result = validateIntake(payload({ state: "Michigan" }), NOW);
  assert.equal(result.ok, false);
  if (result.ok) return;
  assert.equal(result.errors.state, "We currently serve California only.");
});

test("drops a submission id that is not a uuid and then rejects file paths", () => {
  const result = validateIntake(payload({ submissionId: "../etc" }), NOW);
  assert.equal(result.ok, false);
  if (result.ok) return;
  assert.equal(result.errors.courtDocs, "Upload the documents again from this form.");
});

test("allows a blank case number, contact method, SSN, and description", () => {
  const result = validateIntake(
    payload({
      caseNumber: "",
      contactMethod: "",
      ssn4: "",
      caseDescription: "",
      referralSource: "",
      veteran: "",
      multipleCases: "no",
      courtDocs: [],
      governmentId: null,
    }),
    NOW
  );
  assert.equal(result.ok, true);
  if (!result.ok) return;
  assert.equal(result.value.caseNumber, "");
  assert.equal(result.value.contactMethod, "");
  assert.equal(result.value.ssn4, null);
  assert.equal(result.value.ssnFull, null);
  assert.equal(result.value.caseDescription, "");
  assert.equal(result.value.additionalCases.length, 0);
});

test("rejects the blank fields a petition and a callback need", () => {
  const result = validateIntake(
    payload({
      serviceType: "",
      state: "",
      fullName: "",
      email: "",
      phone: "",
      dob: "",
      recordType: "",
      countyResidence: "",
      countyFiling: "",
      year: "",
      probationCompleted: "",
      outstandingFines: "",
      currentlyOnProbation: "",
      multipleCases: "",
      agreedToTerms: false,
      acknowledged: false,
      signature: "",
    }),
    NOW
  );
  assert.equal(result.ok, false);
  if (result.ok) return;
  assert.equal(result.errors.serviceType, "Select a service.");
  assert.equal(errorsForStep(result.errors, 1).serviceType, "Select a service.");
  assert.equal(errorsForStep(result.errors, 0).serviceType, undefined);
  assert.equal(result.errors.state, "Select your state.");
  assert.equal(result.errors.fullName, "Full legal name is required");
  assert.equal(result.errors.email, "Valid email address is required");
  assert.equal(result.errors.phone, "Valid 10-digit phone number is required");
  assert.equal(result.errors.dob, "Date of birth is required");
  assert.equal(result.errors.recordType, "Select a type of record.");
  assert.equal(result.errors.countyResidence, "County of residence is required");
  assert.equal(result.errors.countyFiling, "County of filing is required");
  assert.equal(result.errors.year, "Select the approximate year of the incident.");
  assert.equal(result.errors.probationCompleted, "Choose Yes or No.");
  assert.equal(result.errors.outstandingFines, "Choose Yes or No.");
  assert.equal(result.errors.currentlyOnProbation, "Choose Yes or No.");
  assert.equal(result.errors.multipleCases, "Choose Yes or No.");
  assert.equal(result.errors.agreedToTerms, "You must agree to the terms to continue");
  assert.match(result.errors.acknowledged ?? "", /terms and privacy policy/);
  assert.equal(result.errors.signature, "Signature is required");
  assert.equal(result.errors.caseNumber, undefined);
  assert.equal(result.errors.ssn4, undefined);
  assert.equal(result.errors.veteran, undefined);
});

test("keeps the last ten digits when a US country code is included", () => {
  const result = validateIntake(payload({ phone: "+1 (415) 555-0100" }), NOW);
  assert.equal(result.ok, true);
  if (!result.ok) return;
  assert.equal(result.value.phone, "(415) 555-0100");
});

test("recognizes an intake saved by the previous form", () => {
  assert.equal(
    isPreviousFormIntake({
      serviceType: "Expungement",
      county: "Alameda",
      charge: "PC 484",
      acknowledged: true,
    }),
    true
  );
  assert.equal(isPreviousFormIntake(payload()), false);
});

test("an unfinished newer intake can be opened again on the form", () => {
  const saved = payload({ recordType: "", year: "", probationCompleted: "", ssn4: "1234" });
  const draft = incompleteIntakeDraft(saved);
  assert.ok(draft);
  assert.equal(draft?.fullName, "Ada Lopez");
  assert.equal(draft?.recordType, "");
  assert.equal(draft?.selectedState, "California");
  assert.equal(draft?.ssn4, "");
  assert.equal(draft?.signature, null);
  assert.equal(incompleteIntakeDraft({ county: "Fresno" }), null);
});

test("keeps a 4-digit SSN and rejects anything else", () => {
  const accepted = validateIntake(payload({ ssn4: "1234" }), NOW);
  assert.equal(accepted.ok, true);
  if (accepted.ok) {
    assert.equal(accepted.value.ssn4, "1234");
    assert.equal(accepted.value.ssnFull, null);
  }

  const rejected = validateIntake(payload({ ssn4: "12" }), NOW);
  assert.equal(rejected.ok, false);
  if (!rejected.ok) assert.equal(rejected.errors.ssn4, "Last 4 of SSN must be 4 digits.");
});

test("formats a Social Security number as XXX-XX-XXXX and keeps only 9 digits", () => {
  assert.equal(formatSsnInput("000001234"), "000-00-1234");
  assert.equal(formatSsnInput("000-00-1234"), "000-00-1234");
  assert.equal(formatSsnInput("00000"), "000-00");
  assert.equal(formatSsnInput("00000123499"), "000-00-1234");
});

test("San Diego requires 9 digits and derives the last 4", () => {
  const conviction = validateIntake(
    payload({
      countyConviction: "San Diego",
      courtBranch: "Central",
      ssnFull: "000-00-1234",
      ssn4: "9999",
    }),
    NOW
  );
  assert.equal(conviction.ok, true);
  if (!conviction.ok) return;
  assert.equal(conviction.value.ssnFull, "000001234");
  assert.equal(conviction.value.ssn4, "1234");

  const filing = validateIntake(
    payload({ countyFiling: "San Diego", ssnFull: "000001234" }),
    NOW
  );
  assert.equal(filing.ok, true);
  if (!filing.ok) return;
  assert.equal(filing.value.county, "San Diego");
  assert.equal(filing.value.ssnFull, "000001234");
  assert.equal(filing.value.ssn4, "1234");

  const extraCase = validateIntake(
    payload({
      ssnFull: "000 00 1234",
      additionalCases: [
        {
          caseNumber: "FAKE-SD",
          county: "San Diego",
          year: "2016",
          recordType: "Misdemeanor",
          convictionDate: "2016-04-02",
          courtBranch: "Central",
          offenses: [{ code: "Penal", section: "484(a)", offenseType: "Misdemeanor" }],
        },
      ],
    }),
    NOW
  );
  assert.equal(extraCase.ok, true);
  if (!extraCase.ok) return;
  assert.equal(extraCase.value.ssnFull, "000001234");
  assert.equal(extraCase.value.ssn4, "1234");

  const missing = validateIntake(
    payload({ countyConviction: "San Diego", courtBranch: "Central", ssn4: "1234" }),
    NOW
  );
  assert.equal(missing.ok, false);
  if (missing.ok) return;
  assert.equal(
    missing.errors.ssnFull,
    "Enter the 9-digit Social Security number as XXX-XX-XXXX."
  );
  assert.equal(missing.errors.ssnFull?.includes("1234"), false);
  assert.equal(errorsForStep(missing.errors, 1).ssnFull, missing.errors.ssnFull);
  assert.equal(errorsForStep(missing.errors, 0).ssnFull, undefined);

  const extraMissing = validateIntake(
    payload({
      additionalCases: [
        {
          caseNumber: "FAKE-SD",
          county: "San Diego",
          year: "2016",
          recordType: "Misdemeanor",
          convictionDate: "2016-04-02",
          courtBranch: "Central",
          offenses: [{ code: "Penal", section: "484(a)", offenseType: "Misdemeanor" }],
        },
      ],
    }),
    NOW
  );
  assert.equal(extraMissing.ok, false);
  if (extraMissing.ok) return;
  assert.equal(errorsForStep(extraMissing.errors, 2).ssnFull, extraMissing.errors.ssnFull);
  assert.equal(errorsForStep(extraMissing.errors, 0).ssnFull, undefined);
});

test("a county other than San Diego never keeps a full Social Security number", () => {
  const residenceOnly = validateIntake(
    payload({ countyResidence: "San Diego", ssnFull: "000-00-1234", ssn4: "1234" }),
    NOW
  );
  assert.equal(residenceOnly.ok, true);
  if (!residenceOnly.ok) return;
  assert.equal(residenceOnly.value.ssnFull, null);
  assert.equal(residenceOnly.value.ssn4, "1234");

  const ignored = validateIntake(payload({ ssnFull: "000-00-1234" }), NOW);
  assert.equal(ignored.ok, true);
  if (!ignored.ok) return;
  assert.equal(ignored.value.ssnFull, null);
  assert.equal(ignored.value.ssn4, null);

  const notThisCase = validateIntake(
    payload({
      multipleCases: "no",
      ssnFull: "000-00-1234",
      additionalCases: [
        {
          caseNumber: "FAKE-SD",
          county: "San Diego",
          year: "2016",
          recordType: "Misdemeanor",
          convictionDate: "2016-04-02",
          courtBranch: "Central",
        },
      ],
    }),
    NOW
  );
  assert.equal(notThisCase.ok, true);
  if (!notThisCase.ok) return;
  assert.equal(notThisCase.value.ssnFull, null);
  assert.equal(notThisCase.value.additionalCases.length, 0);
});

test("requires the counties the Squarespace form requires", () => {
  const result = validateIntake(
    payload({ countyResidence: "", countyFiling: "Not a county" }),
    NOW
  );
  assert.equal(result.ok, false);
  if (result.ok) return;
  assert.equal(result.errors.countyResidence, "County of residence is required");
  assert.equal(result.errors.countyFiling, "Select a California county.");
  assert.equal(errorsForStep(result.errors, 1).countyResidence, result.errors.countyResidence);
  assert.equal(errorsForStep(result.errors, 0).countyResidence, undefined);
});

test("rejects a public or mismatched upload path", () => {
  const result = validateIntake(
    payload({
      courtDocs: ["https://example.public.blob.vercel-storage.com/file.pdf"],
      governmentId: `intake-uploads/${SUBMISSION_ID}/court/not-an-id.pdf`,
    }),
    NOW
  );
  assert.equal(result.ok, false);
  if (result.ok) return;
  assert.equal(result.errors.courtDocs, "Upload the documents again from this form.");
  assert.equal(result.errors.governmentId, "Upload the government ID again from this form.");
});

test("requires the terms checkbox and a 10-digit phone", () => {
  const result = validateIntake(
    payload({ agreedToTerms: false, phone: "555-0100" }),
    NOW
  );
  assert.equal(result.ok, false);
  if (result.ok) return;
  assert.equal(result.errors.agreedToTerms, "You must agree to the terms to continue");
  assert.equal(result.errors.phone, "Valid 10-digit phone number is required");
});

test("drops a blank additional-case row and keeps a filled one", () => {
  const result = validateIntake(
    payload({
      additionalCases: [
        { caseNumber: "", county: "", year: "", recordType: "" },
        {
          caseNumber: "A-1",
          county: "Kern",
          year: "2015",
          recordType: "Other",
          convictionDate: "2015-01-02",
          offenses: [{ code: "Penal", section: "415", offenseType: "Misdemeanor" }],
        },
      ],
    }),
    NOW
  );
  assert.equal(result.ok, true);
  if (!result.ok) return;
  assert.equal(result.value.additionalCases.length, 1);
  assert.equal(result.value.additionalCases[0]?.caseNumber, "A-1");
});

test("rejects an additional case outside the county list", () => {
  const result = validateIntake(
    payload({
      additionalCases: [{ caseNumber: "1", county: "Brooklyn", year: "2010", recordType: "Other" }],
    }),
    NOW
  );
  assert.equal(result.ok, false);
  if (result.ok) return;
  assert.match(result.errors.additionalCases ?? "", /California county/);
});

test("a veteran may skip the DD214 and still pay the full fee path", () => {
  const result = validateIntake(payload({ veteran: "yes" }), NOW);
  assert.equal(result.ok, true);
  if (!result.ok) return;
  assert.equal(result.value.veteran, "yes");
  assert.equal(result.value.dd214, null);
  assert.equal(result.value.serviceType, "Expungement");
});

test("keeps a private DD214 and drops one sent without a yes", () => {
  const path = `intake-uploads/${SUBMISSION_ID}/dd214/DD214-ab12.pdf`;
  const kept = validateIntake(payload({ veteran: "yes", dd214: path }), NOW);
  assert.equal(kept.ok, true);
  if (!kept.ok) return;
  assert.equal(kept.value.dd214, path);

  const dropped = validateIntake(payload({ veteran: "no", dd214: path }), NOW);
  assert.equal(dropped.ok, true);
  if (!dropped.ok) return;
  assert.equal(dropped.value.veteran, "no");
  assert.equal(dropped.value.dd214, null);

  const skipped = validateIntake(payload({}), NOW);
  assert.equal(skipped.ok, true);
  if (!skipped.ok) return;
  assert.equal(skipped.value.veteran, "");
  assert.equal(skipped.value.dd214, null);
});

test("rejects a DD214 stored outside the DD214 folder", () => {
  const result = validateIntake(
    payload({
      veteran: "yes",
      dd214: `intake-uploads/${SUBMISSION_ID}/id/DD214.pdf`,
    }),
    NOW
  );
  assert.equal(result.ok, false);
  if (result.ok) return;
  assert.equal(result.errors.dd214, "Upload the DD214 again from this form.");
});

test("warns when a case number is missing and still accepts the intake", () => {
  const result = validateIntake(payload({ caseNumber: "  " }), NOW);
  assert.equal(result.ok, true);
  if (!result.ok) return;
  assert.equal(result.value.caseNumber, "");
  assert.match(intakeWarnings(result.value).caseNumber ?? "", /cannot be printed/);
});

test("rejects a full Social Security number and a copied mailer signature", () => {
  const fullNumber = validateIntake(payload({ ssn4: "123-45-6789" }), NOW);
  assert.equal(fullNumber.ok, false);
  if (!fullNumber.ok) {
    assert.match(fullNumber.errors.ssn4 ?? "", /full Social Security number/);
  }
  const sameInk = `data:image/png;base64,${"c".repeat(40)}`;
  const copied = validateIntake(
    payload({ signature: sameInk, serverSignature: sameInk }),
    NOW
  );
  assert.equal(copied.ok, false);
  if (!copied.ok) assert.match(copied.errors.serverSignature ?? "", /different person/);
});

test("San Diego expungement needs a courthouse and a real conviction date", () => {
  const missing = validateIntake(
    payload({ countyConviction: "San Diego", convictionDate: "2018-13-40" }),
    NOW
  );
  assert.equal(missing.ok, false);
  if (missing.ok) return;
  assert.equal(missing.errors.courtBranch, "Select the San Diego courthouse.");
  assert.match(missing.errors.convictionDate ?? "", /conviction date/);
});

test("a changed service does not keep the previous request's facts", () => {
  const result = validateIntake(
    payload({
      earlyTerminationReasons: "This belongs on a different request.",
      noNewOffenses: "yes",
      employment: "Example job",
      probationStartDate: "2019-01-01",
      restitution: "paid",
      convictionDate: "2018-06-01",
    }),
    NOW
  );
  assert.equal(result.ok, true);
  if (!result.ok) return;
  assert.equal(result.value.earlyTerminationReasons, "");
  assert.equal(result.value.noNewOffenses, "");
  assert.equal(result.value.employment, "");
  assert.equal(result.value.probationStartDate, "");
  assert.equal(result.value.restitution, "");
  assert.equal(result.value.convictionDate, "2018-06-01");
});

test("an additional felony keeps its own reduction answers", () => {
  const result = validateIntake(
    payload({
      serviceType: "Felony Reduction (17(b))",
      recordType: "Felony",
      reduceToMisdemeanor: "yes",
      reduceToInfraction: "no",
      reliefStatute: "17(b)",
      reliefBasis: "",
      offenses: [{ code: "Penal", section: "459", offenseType: "Felony" }],
      additionalCases: [
        {
          caseNumber: "FAKE-2",
          county: "Kern",
          recordType: "Felony",
          convictionDate: "2016-04-02",
          reduceToMisdemeanor: "no",
          reduceToInfraction: "yes",
          offenses: [{ code: "Penal", section: "487", offenseType: "Felony" }],
        },
        {
          caseNumber: "FAKE-3",
          county: "Kern",
          recordType: "Misdemeanor",
          convictionDate: "2015-02-02",
          reduceToMisdemeanor: "yes",
          reduceToInfraction: "yes",
          offenses: [{ code: "Penal", section: "484(a)", offenseType: "Misdemeanor" }],
        },
      ],
    }),
    NOW
  );
  assert.equal(result.ok, true);
  if (!result.ok) return;
  assert.equal(result.value.reduceToMisdemeanor, "yes");
  assert.equal(result.value.reduceToInfraction, "no");
  assert.equal(result.value.additionalCases[0]?.reduceToMisdemeanor, "no");
  assert.equal(result.value.additionalCases[0]?.reduceToInfraction, "yes");
  assert.equal(result.value.additionalCases[0]?.offenses[0]?.reduceToMisdemeanor, "no");
  assert.equal(result.value.additionalCases[0]?.offenses[0]?.reduceToInfraction, "yes");
  assert.equal(result.value.additionalCases[1]?.reduceToMisdemeanor, "no");
  assert.equal(result.value.additionalCases[1]?.reduceToInfraction, "no");
  assert.equal(result.value.additionalCases[1]?.offenses[0]?.reduceToMisdemeanor, "no");
  assert.equal(result.value.additionalCases[1]?.offenses[0]?.reduceToInfraction, "no");
});

test("an additional case needs its own record type", () => {
  const result = validateIntake(
    payload({
      additionalCases: [
        {
          caseNumber: "FAKE-2",
          county: "Kern",
          convictionDate: "2016-04-02",
          offenses: [{ code: "Penal", section: "415", offenseType: "Misdemeanor" }],
        },
      ],
    }),
    NOW
  );
  assert.equal(result.ok, false);
  if (result.ok) return;
  assert.match(result.errors.additionalCases ?? "", /type of record/);
});

test("record sealing collects the arrest and not a conviction statute", () => {
  const result = validateIntake(
    payload({
      serviceType: "Record Sealing",
      recordType: "Arrest Only",
      probationCompleted: "no",
      currentlyOnProbation: "no",
      multipleCases: "no",
      reliefStatute: "",
      reliefBasis: "",
      offenses: [],
      convictionDate: "",
      sealingBasis: "interests_of_justice",
      interestsOfJusticeExplanation: "Example explanation for a fake arrest.",
      arrestDate: "2020-03-04",
      arrestLocation: "Fresno",
      arrestAgency: "Example Police Department",
      arrestOffenses: "Example arrest only",
      prosecutorFiled: "no",
    }),
    NOW
  );
  assert.equal(result.ok, true);
  if (!result.ok) return;
  assert.equal(result.value.reliefStatute, "");
  assert.equal(result.value.reliefBasis, "interests_of_justice");
  assert.equal(result.value.convictionDate, "");
  assert.equal(result.value.arrestAgency, "Example Police Department");
  assert.match(intakeWarnings(result.value).arrestReportNumber ?? "", /report number/);
});

test("a missing sealing choice is reported on the request step", () => {
  const result = validateIntake(
    payload({
      serviceType: "Record Sealing",
      recordType: "Arrest Only",
      probationCompleted: "no",
      currentlyOnProbation: "no",
      multipleCases: "no",
      reliefStatute: "",
      reliefBasis: "",
      offenses: [],
      convictionDate: "",
      sealingBasis: "",
      arrestDate: "2020-03-04",
      arrestLocation: "Fresno",
      arrestAgency: "Example Police Department",
      arrestOffenses: "Example arrest only",
      prosecutorFiled: "no",
    }),
    NOW
  );
  assert.equal(result.ok, false);
  if (result.ok) return;
  assert.equal(
    errorsForStep(result.errors, 2).sealingBasis,
    "Choose how you are asking the court to seal the arrest."
  );
  assert.equal(errorsForStep(result.errors, 6).sealingBasis, undefined);
});

test("rejects an answer that is not yes or no for the veteran question", () => {
  const result = validateIntake(payload({ veteran: "maybe" }), NOW);
  assert.equal(result.ok, false);
  if (result.ok) return;
  assert.equal(result.errors.veteran, "Choose Yes or No.");
});

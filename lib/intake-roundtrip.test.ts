import assert from "node:assert/strict";
import test from "node:test";
import {
  fieldErrorsFromResponse,
  firstStepWithErrors,
  validateIntake,
} from "./intake-validation.ts";

const NOW = new Date("2026-12-13T20:00:00.000Z");
const SUBMISSION_ID = "11111111-1111-4111-8111-111111111111";
const SIGNATURE = `data:image/png;base64,${"a".repeat(40)}`;
const SERVER_SIGNATURE = `data:image/png;base64,${"b".repeat(40)}`;

/** Payload shaped like `buildDraft(null)` from the intake form. */
function clientDraft(overrides: Record<string, unknown> = {}) {
  return {
    serviceType: "Expungement",
    state: "California",
    fullName: "Ada Lopez",
    dob: "1990-01-15",
    email: "ada@example.com",
    phone: "(415) 555-0100",
    contactMethod: "Email",
    ssn4: "1234",
    ssnFull: "",
    recordType: "Misdemeanor",
    caseNumber: "CR-123",
    countyResidence: "Alameda",
    countyFiling: "Los Angeles",
    countyConviction: "Orange",
    year: "2018",
    caseDescription: "Stopped for a citation in 2018.",
    probationCompleted: "yes",
    outstandingFines: "no",
    currentlyOnProbation: "no",
    multipleCases: "no",
    additionalCases: [],
    mailingAddress: {
      street: "1 Example Street",
      city: "Oakland",
      state: "CA",
      zip: "94612",
    },
    alias: "",
    driverLicense: "",
    placeOfBirth: "",
    probationNumber: "",
    daCaseNumber: "",
    convictionDate: "2018-06-01",
    courtBranch: "Central Justice Center",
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
    interestsOfJusticeExplanation: "",
    reduceToMisdemeanor: "",
    reduceToInfraction: "",
    arrestDate: "",
    arrestLocation: "",
    arrestAgency: "",
    arrestReportNumber: "",
    arrestOffenses: "",
    prosecutorFiled: "",
    prosecutorCharges: "",
    sealingBasis: "",
    earlyTerminationReasons: "",
    probationStartDate: "",
    probationLength: "",
    restitution: "",
    noNewOffenses: "",
    employment: "",
    education: "",
    serverName: "Jordan Mailer",
    serverStreet: "2 Example Avenue",
    serverCity: "Oakland",
    serverState: "CA",
    serverZip: "94612",
    serverAddressKind: "home",
    serviceMethod: "usps",
    serviceDate: "",
    serviceCity: "",
    serviceState: "",
    serverSignature: SERVER_SIGNATURE,
    serviceAgencies: [
      {
        name: "District Attorney",
        address: {
          street: "3 Court Street",
          city: "Santa Ana",
          state: "CA",
          zip: "92701",
        },
      },
    ],
    courtDocs: [`intake-uploads/${SUBMISSION_ID}/court/packet-abc123.pdf`],
    governmentId: `intake-uploads/${SUBMISSION_ID}/id/license-xyz.png`,
    veteran: "no",
    dd214: null,
    referralSource: "Google",
    agreedToTerms: true,
    acknowledged: true,
    signature: SIGNATURE,
    signDate: "December 13, 2026",
    flags: {
      warrants: false,
      pending: false,
      priorExpungements: false,
      federal: false,
      sexOffense: false,
      violentOffense: false,
    },
    submissionId: SUBMISSION_ID,
    returnToken: null,
    ...overrides,
  };
}

function felonyCase(overrides: Record<string, unknown> = {}) {
  return {
    caseNumber: "FAKE-2",
    county: "Kern",
    countyOfConviction: "Kern",
    year: "2016",
    recordType: "Felony",
    convictionDate: "2016-04-02",
    courtBranch: "",
    reduceToMisdemeanor: "no",
    reduceToInfraction: "yes",
    offenses: [{ code: "Penal", section: "487", offenseType: "Felony", description: "" }],
    ...overrides,
  };
}

/** Same path the form uses: validate, POST JSON.stringify(result.value), validate again. */
function serverAcceptsPostedIntake(draft: Record<string, unknown>) {
  const client = validateIntake(draft, NOW);
  assert.equal(client.ok, true, client.ok ? "" : JSON.stringify(client.errors));
  if (!client.ok) throw new Error("client validation failed");
  const posted = JSON.parse(JSON.stringify(client.value)) as unknown;
  const server = validateIntake(posted, NOW);
  assert.equal(server.ok, true, server.ok ? "" : JSON.stringify(server.errors));
  if (!server.ok) throw new Error("server validation failed");
  return { client: client.value, posted, server: server.value };
}

test("misdemeanor expungement JSON payload passes server validation", () => {
  const { client, server } = serverAcceptsPostedIntake(clientDraft());
  assert.equal(client.reduceToMisdemeanor, "no");
  assert.equal(server.serviceType, "Expungement");
  assert.equal(server.recordType, "Misdemeanor");
  assert.equal(server.phone, "(415) 555-0100");
  assert.equal(server.ssn4, "1234");
  assert.equal(server.courtBranch, "Central Justice Center");
  assert.equal(server.mailingAddress.city, "Oakland");
  assert.equal(server.serviceAgencies[0]?.address.city, "Santa Ana");
  assert.equal(server.flags.warrants, false);
  assert.equal(server.courtDocs.length, 1);
});

test("felony expungement JSON payload keeps reduction answers for the server", () => {
  const { client, posted, server } = serverAcceptsPostedIntake(
    clientDraft({
      recordType: "Felony",
      reduceToMisdemeanor: "yes",
      reduceToInfraction: "no",
      offenses: [{ code: "Penal", section: "459", offenseType: "Felony", description: "" }],
    })
  );
  assert.equal(client.reduceToMisdemeanor, "yes");
  assert.equal(client.reduceToInfraction, "no");
  assert.equal((posted as { reduceToMisdemeanor?: string }).reduceToMisdemeanor, "yes");
  assert.equal(server.reduceToMisdemeanor, "yes");
  assert.equal(server.offenses[0]?.reduceToMisdemeanor, "yes");
});

test("felony reduction 17(b) JSON payload passes server validation", () => {
  const { server } = serverAcceptsPostedIntake(
    clientDraft({
      serviceType: "Felony Reduction (17(b))",
      recordType: "Felony",
      reduceToMisdemeanor: "yes",
      reduceToInfraction: "no",
      reliefStatute: "17(b)",
      reliefBasis: "",
      offenses: [{ code: "Penal", section: "459", offenseType: "Felony", description: "" }],
    })
  );
  assert.equal(server.serviceType, "Felony Reduction (17(b))");
  assert.equal(server.reliefStatute, "17(b)");
  assert.equal(server.reduceToMisdemeanor, "yes");
  assert.equal(server.reduceToInfraction, "no");
});

test("record sealing JSON payload passes server validation", () => {
  const { server } = serverAcceptsPostedIntake(
    clientDraft({
      serviceType: "Record Sealing",
      recordType: "Arrest Only",
      probationCompleted: "no",
      currentlyOnProbation: "no",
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
    })
  );
  assert.equal(server.serviceType, "Record Sealing");
  assert.equal(server.sealingBasis, "interests_of_justice");
  assert.equal(server.reliefBasis, "interests_of_justice");
  assert.equal(server.convictionDate, "");
});

test("early termination JSON payload passes server validation", () => {
  const { server } = serverAcceptsPostedIntake(
    clientDraft({
      serviceType: "Early Termination of Probation",
      currentlyOnProbation: "yes",
      probationCompleted: "no",
      reliefStatute: "",
      reliefBasis: "",
      earlyTerminationReasons: "Need to take a job out of county.",
      probationStartDate: "2019-01-01",
      probationLength: "3 years",
      restitution: "paid",
      noNewOffenses: "yes",
      employment: "Example job",
      education: "Example school",
    })
  );
  assert.equal(server.serviceType, "Early Termination of Probation");
  assert.equal(server.reliefStatute, "1203.3");
  assert.equal(server.earlyTerminationReasons, "Need to take a job out of county.");
  assert.equal(server.restitution, "paid");
});

test("multi-case felony JSON payload keeps each case reduction answer", () => {
  const { client, posted, server } = serverAcceptsPostedIntake(
    clientDraft({
      recordType: "Felony",
      reduceToMisdemeanor: "yes",
      reduceToInfraction: "no",
      offenses: [{ code: "Penal", section: "459", offenseType: "Felony", description: "" }],
      multipleCases: "yes",
      additionalCases: [
        felonyCase(),
        {
          caseNumber: "CR-9",
          county: "Kern",
          countyOfConviction: "Kern",
          year: "2015",
          recordType: "Misdemeanor",
          convictionDate: "2015-02-02",
          courtBranch: "",
          reduceToMisdemeanor: "",
          reduceToInfraction: "",
          offenses: [{ code: "Penal", section: "484(a)", offenseType: "Misdemeanor" }],
        },
      ],
    })
  );
  assert.equal(client.additionalCases.length, 2);
  assert.equal(client.additionalCases[0]?.reduceToMisdemeanor, "no");
  assert.equal(client.additionalCases[0]?.reduceToInfraction, "yes");
  const postedCases = (posted as { additionalCases: Array<Record<string, unknown>> }).additionalCases;
  assert.equal(postedCases[0]?.reduceToMisdemeanor, "no");
  assert.equal(postedCases[0]?.reduceToInfraction, "yes");
  assert.equal(server.additionalCases[0]?.offenses[0]?.reduceToInfraction, "yes");
  assert.equal(server.additionalCases[1]?.reduceToMisdemeanor, "no");
});

test("San Diego two-felony submission round-trips ssnFull and reduction answers", () => {
  const { server } = serverAcceptsPostedIntake(
    clientDraft({
      recordType: "Felony",
      countyResidence: "San Diego",
      countyFiling: "San Diego",
      countyConviction: "San Diego",
      courtBranch: "Central",
      ssn4: "",
      ssnFull: "000-00-1234",
      reduceToMisdemeanor: "yes",
      reduceToInfraction: "no",
      offenses: [{ code: "Penal", section: "459", offenseType: "Felony", description: "" }],
      multipleCases: "yes",
      additionalCases: [
        felonyCase({
          caseNumber: "FAKE-SD-2",
          county: "San Diego",
          countyOfConviction: "San Diego",
          courtBranch: "East",
          reduceToMisdemeanor: "yes",
          reduceToInfraction: "no",
        }),
      ],
    })
  );
  assert.equal(server.ssnFull, "000001234");
  assert.equal(server.ssn4, "1234");
  assert.equal(server.courtBranch, "Central");
  assert.equal(server.reduceToMisdemeanor, "yes");
  assert.equal(server.additionalCases[0]?.courtBranch, "East");
  assert.equal(server.additionalCases[0]?.reduceToMisdemeanor, "yes");
});

test("server still accepts a posted intake that kept reduction answers only on offenses", () => {
  const client = validateIntake(
    clientDraft({
      recordType: "Felony",
      reduceToMisdemeanor: "yes",
      reduceToInfraction: "no",
      offenses: [{ code: "Penal", section: "459", offenseType: "Felony", description: "" }],
      multipleCases: "yes",
      additionalCases: [felonyCase()],
    }),
    NOW
  );
  assert.equal(client.ok, true);
  if (!client.ok) return;
  const posted = JSON.parse(JSON.stringify(client.value)) as Record<string, unknown>;
  delete posted.reduceToMisdemeanor;
  delete posted.reduceToInfraction;
  const cases = posted.additionalCases as Array<Record<string, unknown>>;
  delete cases[0]?.reduceToMisdemeanor;
  delete cases[0]?.reduceToInfraction;
  const server = validateIntake(posted, NOW);
  assert.equal(server.ok, true, server.ok ? "" : JSON.stringify(server.errors));
  if (!server.ok) return;
  assert.equal(server.value.reduceToMisdemeanor, "yes");
  assert.equal(server.value.additionalCases[0]?.reduceToInfraction, "yes");
});

test("422 field errors map onto the first intake step that owns them", () => {
  const fields = fieldErrorsFromResponse({
    reduceToMisdemeanor: "Choose Yes or No.",
    additionalCases: "Additional case 1: choose whether to reduce the felony to a misdemeanor.",
    ignored: 12,
  });
  assert.equal(fields.reduceToMisdemeanor, "Choose Yes or No.");
  assert.equal(fields.additionalCases?.includes("Additional case 1"), true);
  assert.equal(fields.ignored, undefined);
  assert.equal(firstStepWithErrors(fields), 1);
  assert.equal(firstStepWithErrors({ additionalCases: fields.additionalCases }), 2);
  assert.equal(firstStepWithErrors({}), -1);
});

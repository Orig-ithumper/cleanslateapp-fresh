import assert from "node:assert/strict";
import test from "node:test";
import { filingAnswers, intakeBlocks } from "./intake-record.ts";
import { validateIntake, type ValidIntake } from "./intake-validation.ts";

const NOW = new Date("2026-12-13T20:00:00.000Z");

function accepted(): ValidIntake {
  const result = validateIntake(
    {
      serviceType: "Record Sealing",
      state: "California",
      fullName: "Ada Lopez",
      dob: "1990-01-15",
      email: "ada@example.com",
      phone: "4155550100",
      contactMethod: "Text",
      ssn4: "9876",
      recordType: "Arrest Only",
      caseNumber: "",
      countyResidence: "Fresno",
      countyFiling: "Fresno",
      countyConviction: "Fresno",
      year: "2020",
      mailingAddress: {
        street: "1 Example Street",
        city: "Fresno",
        state: "CA",
        zip: "93721",
      },
      sealingBasis: "matter_of_right",
      arrestDate: "2020-03-04",
      arrestLocation: "Fresno",
      arrestAgency: "Example Police Department",
      arrestOffenses: "Example arrest, no conviction",
      prosecutorFiled: "no",
      serverName: "Jordan Mailer",
      serverStreet: "2 Example Avenue",
      serverCity: "Fresno",
      serverState: "CA",
      serverZip: "93721",
      serverAddressKind: "home",
      serviceMethod: "usps",
      serverSignature: `data:image/png;base64,${"b".repeat(40)}`,
      caseDescription: "Arrest only. No conviction.",
      probationCompleted: "no",
      outstandingFines: "no",
      currentlyOnProbation: "yes",
      multipleCases: "no",
      referralSource: "Friend/Family",
      signature: `data:image/png;base64,${"a".repeat(40)}`,
      agreedToTerms: true,
      acknowledged: true,
      flags: { sexOffense: true },
      submissionId: "11111111-1111-4111-8111-111111111111",
    },
    NOW
  );
  assert.equal(result.ok, true);
  if (!result.ok) throw new Error("fixture intake was rejected");
  return result.value;
}

test("Notion body is readable and does not contain the SSN", () => {
  const intake = accepted();
  const blocks = intakeBlocks(intake, "signatures/ada-abc.png");
  const text = JSON.stringify(blocks);
  assert.equal(text.includes("9876"), false);
  assert.equal(text.toLowerCase().includes("ssn"), false);
  assert.match(text, /Preferred contact method: Text/);
  assert.match(text, /Type of record: Arrest Only/);
  assert.match(text, /County of residence: Fresno/);
  assert.match(text, /County of filing: Fresno/);
  assert.match(text, /County of conviction: Fresno/);
  assert.match(text, /Seal the arrest as a matter of right/);
  assert.match(text, /1 Example Street/);
  assert.match(text, /Driver license: Not provided/);
  assert.match(text, /Jordan Mailer/);
  assert.equal(text.includes("data:image"), false);
  assert.match(text, /Arrest only. No conviction./);
  assert.match(text, /Have you completed probation\? No/);
  assert.match(text, /Friend\/Family/);
  assert.match(text, /signatures\/ada-abc.png/);
  assert.match(text, /Agreed to the terms and conditions: Yes/);
  assert.match(text, /not a law firm/);
  assert.match(text, /Sex offense/);
  assert.match(text, /Veteran discount/);
  assert.match(text, /U\.S\. military veteran: Not answered/);
  assert.match(text, /DD214 uploaded: No/);
  assert.match(text, /Refund due after DD214 verification: \$0\.00/);
});

test("filing answers include the new fields and the SSN only for the backend", () => {
  const intake = accepted();
  const answers = filingAnswers(intake, {
    notionRecordId: "page-1",
    signaturePath: "signatures/ada-abc.png",
  });
  assert.equal(answers.ssn4, "9876");
  assert.equal(answers.signature, intake.signature);
  assert.equal(String(answers.signature).startsWith("data:image/png;base64,"), true);
  assert.deepEqual(answers.mailingAddress, {
    street: "1 Example Street",
    city: "Fresno",
    state: "CA",
    zip: "93721",
  });
  assert.equal(answers.arrestDate, "2020-03-04");
  assert.equal(answers.arrestOffenses, "Example arrest, no conviction");
  assert.equal(answers.serverName, "Jordan Mailer");
  assert.equal(answers.serverAddressKind, "home");
  assert.equal(answers.serviceMethod, "usps");
  assert.equal("cases" in answers, false);
  assert.equal("hearingDate" in answers, false);
  assert.equal("ssn" in answers, false);
  assert.equal("ssn_full" in answers, false);
  assert.equal(answers.recordType, "Arrest Only");
  assert.equal(answers.county, "Fresno");
  assert.equal(answers.referralSource, "Friend/Family");
  assert.equal(answers.caseDescription, "Arrest only. No conviction.");
  assert.equal(answers.contactMethod, "Text");
  assert.equal(answers.agreedToTerms, true);
  assert.equal(answers.acknowledged, true);

  const withoutSsn = { ...intake, ssn4: null };
  const omitted = filingAnswers(withoutSsn, {
    notionRecordId: "page-1",
    signaturePath: "signatures/ada-abc.png",
  });
  assert.equal("ssn4" in omitted, false);
  assert.equal("ssn_full" in omitted, false);
  assert.equal("eligibilityStatus" in omitted, false);
  assert.equal("clientOutcome" in omitted, false);
});

test("filing answers can carry the staff screening suggestion", () => {
  const intake = accepted();
  const answers = filingAnswers(intake, {
    notionRecordId: "page-1",
    signaturePath: "signatures/ada-abc.png",
    screening: {
      status: "Needs manual review",
      pathway: "Manual review",
      needsAttorneyReview: true,
      reasons: ["The record type needs a person to look at it."],
    },
  });
  assert.equal(answers.eligibilityStatus, "Needs manual review");
  assert.equal(answers.suggestedPathway, "Manual review");
  assert.equal(answers.needsAttorneyReview, true);
  assert.equal(answers.clientOutcome, "Attorney referral");
  assert.deepEqual(answers.eligibilityReasons, [
    "The record type needs a person to look at it.",
  ]);
  assert.equal(answers.ssn4, "9876");
});

test("a San Diego case sends ssn_full to the filing engine and not to Notion", () => {
  const result = validateIntake(
    {
      serviceType: "Expungement",
      state: "California",
      fullName: "Ada Lopez",
      dob: "1990-01-15",
      email: "ada@example.com",
      phone: "4155550100",
      ssnFull: "000-00-1234",
      recordType: "Misdemeanor",
      caseNumber: "FAKE-SD-1",
      countyResidence: "Orange",
      countyFiling: "Orange",
      countyConviction: "San Diego",
      courtBranch: "Central",
      year: "2018",
      convictionDate: "2018-06-01",
      mailingAddress: {
        street: "1 Example Street",
        city: "Santa Ana",
        state: "CA",
        zip: "92701",
      },
      offenses: [
        { code: "Penal", section: "484(a)", offenseType: "Misdemeanor" },
      ],
      reliefStatute: "1203.4",
      reliefBasis: "fulfilled",
      serverName: "Jordan Mailer",
      serverStreet: "2 Example Avenue",
      serverCity: "Santa Ana",
      serverState: "CA",
      serverZip: "92701",
      serverAddressKind: "home",
      serviceMethod: "usps",
      serverSignature: `data:image/png;base64,${"b".repeat(40)}`,
      caseDescription: "Example case for a form test.",
      probationCompleted: "yes",
      outstandingFines: "no",
      currentlyOnProbation: "no",
      multipleCases: "no",
      signature: `data:image/png;base64,${"a".repeat(40)}`,
      agreedToTerms: true,
      acknowledged: true,
      flags: {},
    },
    NOW
  );
  assert.equal(result.ok, true);
  if (!result.ok) return;
  assert.equal(result.value.ssnFull, "000001234");
  assert.equal(result.value.ssn4, "1234");

  const blocks = JSON.stringify(intakeBlocks(result.value, "signatures/ada-abc.png"));
  assert.equal(blocks.includes("000001234"), false);
  assert.equal(blocks.includes("000-00-1234"), false);
  assert.equal(blocks.includes("1234"), false);
  assert.equal(blocks.toLowerCase().includes("ssn"), false);

  const answers = filingAnswers(result.value, {
    notionRecordId: "page-1",
    signaturePath: "signatures/ada-abc.png",
  });
  assert.equal(answers.ssn_full, "000001234");
  assert.equal(answers.ssn4, "1234");
  assert.equal(answers.countyConviction, "San Diego");
});

test("a verified-later veteran refund is recorded without changing the fee", () => {
  const intake = accepted();
  const veteran = {
    ...intake,
    veteran: "yes" as const,
    dd214: "intake-uploads/11111111-1111-4111-8111-111111111111/dd214/DD214.pdf",
  };
  const blocks = JSON.stringify(intakeBlocks(veteran, "signatures/ada-abc.png"));
  assert.match(blocks, /U\.S\. military veteran: Yes/);
  assert.match(blocks, /DD214 uploaded: Yes/);
  assert.match(blocks, /DD214 file: intake-uploads\/11111111-1111-4111-8111-111111111111\/dd214\/DD214.pdf/);
  assert.match(blocks, /Refund due after DD214 verification: \$19\.90/);
  const answers = filingAnswers(veteran, {
    notionRecordId: "page-1",
    signaturePath: "signatures/ada-abc.png",
  });
  assert.equal(answers.veteran, "yes");
  assert.equal(answers.veteranRefundCents, 1990);
  assert.equal(answers.serviceType, "Record Sealing");
});

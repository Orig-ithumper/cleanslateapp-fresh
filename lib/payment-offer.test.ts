import assert from "node:assert/strict";
import test from "node:test";
import { screenEligibility } from "./eligibility.ts";
import { validateIntake } from "./intake-validation.ts";
import { offerPaymentIfQualified } from "./payment-offer.ts";

const NOW = new Date("2026-12-13T20:00:00.000Z");

function payload(overrides: Record<string, unknown> = {}) {
  return {
    serviceType: "Expungement",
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
    multipleCases: "no",
    additionalCases: [],
    courtDocs: [],
    governmentId: null,
    veteran: "no",
    dd214: null,
    referralSource: "Google",
    signature: `data:image/png;base64,${"a".repeat(40)}`,
    signDate: "December 13, 2026",
    agreedToTerms: true,
    acknowledged: true,
    flags: {
      warrants: false,
      pending: false,
      priorExpungements: false,
      federal: false,
      sexOffense: false,
      violentOffense: false,
    },
    submissionId: "11111111-1111-4111-8111-111111111111",
    ...overrides,
  };
}

function intake(overrides: Record<string, unknown> = {}) {
  const parsed = validateIntake(payload(overrides), NOW);
  assert.equal(parsed.ok, true);
  if (!parsed.ok) throw new Error("fixture intake failed validation");
  return parsed.value;
}

test("qualified intake sends a payment-link email", async () => {
  process.env.PAYMENT_LINK_SECRET = "test-payment-link-secret";
  process.env.NEXT_PUBLIC_BASE_URL = "https://apply.my-clean-slate.com";
  const value = intake();
  const screening = screenEligibility(value);
  const sent: { to: string; html: string }[] = [];
  const result = await offerPaymentIfQualified({
    intake: value,
    recordId: "aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee",
    screening,
    deps: {
      sendEmail: async (message) => {
        sent.push({ to: message.to, html: message.html });
        return { ok: true };
      },
    },
  });
  assert.equal(result.qualifiesForPayment, true);
  assert.equal(result.emailAttempted, true);
  assert.equal(result.emailSent, true);
  assert.ok(result.paymentUrl?.includes("/pay?token="));
  assert.equal(sent.length, 1);
  assert.equal(sent[0]?.to, "ada@example.com");
  assert.match(sent[0]?.html ?? "", /personal payment link|Open your payment page/);
  assert.match(sent[0]?.html ?? "", /Filing Engine v2\.0/);
  assert.match(sent[0]?.html ?? "", /not a law firm/);
  assert.equal((sent[0]?.html ?? "").includes("Plus applicable California sales tax"), false);
});

test("qualified payment-link email notes California sales tax only when the tax flag is on", async () => {
  process.env.PAYMENT_LINK_SECRET = "test-payment-link-secret";
  process.env.NEXT_PUBLIC_BASE_URL = "https://apply.my-clean-slate.com";
  const previous = process.env.STRIPE_AUTOMATIC_TAX;
  process.env.STRIPE_AUTOMATIC_TAX = "true";
  try {
    const value = intake();
    const sent: { html: string }[] = [];
    const result = await offerPaymentIfQualified({
      intake: value,
      recordId: "aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee",
      screening: screenEligibility(value),
      deps: {
        sendEmail: async (message) => {
          sent.push({ html: message.html });
          return { ok: true };
        },
      },
    });
    assert.equal(result.emailSent, true);
    assert.match(sent[0]?.html ?? "", /Plus applicable California sales tax/);
    assert.match(sent[0]?.html ?? "", /Filing Engine v2\.0/);
    assert.match(sent[0]?.html ?? "", /not included/);
  } finally {
    if (previous === undefined) delete process.env.STRIPE_AUTOMATIC_TAX;
    else process.env.STRIPE_AUTOMATIC_TAX = previous;
  }
});

test("misdemeanor intake that chose 1203.42 does not send a payment-link email", async () => {
  process.env.PAYMENT_LINK_SECRET = "test-payment-link-secret";
  const value = intake({
    reliefStatute: "1203.42",
    reliefBasis: "",
    interestsOfJusticeExplanation: "Finished the sentence and asking the court to dismiss.",
  });
  const screening = screenEligibility(value);
  assert.equal(screening.status, "Needs manual review");
  assert.equal(screening.reliefAnswerConflict, true);
  assert.equal(screening.pathway, "PC 1203.42 / CR-180 (attorney review)");
  let calls = 0;
  const result = await offerPaymentIfQualified({
    intake: value,
    recordId: "aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee",
    screening,
    deps: {
      sendEmail: async () => {
        calls += 1;
        return { ok: true };
      },
    },
  });
  assert.equal(result.qualifiesForPayment, false);
  assert.equal(result.paymentUrl, null);
  assert.equal(result.emailAttempted, false);
  assert.equal(result.emailSent, false);
  assert.equal(calls, 0);
});

test("attorney referral intake does not send a payment-link email", async () => {
  process.env.PAYMENT_LINK_SECRET = "test-payment-link-secret";
  const value = intake({
    recordType: "Felony",
    reduceToMisdemeanor: "no",
    reduceToInfraction: "no",
    offenses: [
      {
        code: "Penal",
        section: "459",
        offenseType: "Felony",
        description: "Example burglary",
      },
    ],
  });
  const screening = screenEligibility(value);
  assert.equal(screening.status, "Needs attorney review");
  let calls = 0;
  const result = await offerPaymentIfQualified({
    intake: value,
    recordId: "aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee",
    screening,
    deps: {
      sendEmail: async () => {
        calls += 1;
        return { ok: true };
      },
    },
  });
  assert.equal(result.qualifiesForPayment, false);
  assert.equal(result.paymentUrl, null);
  assert.equal(result.emailAttempted, false);
  assert.equal(result.emailSent, false);
  assert.equal(calls, 0);
});

test("ineligible intake does not send a payment-link email", async () => {
  process.env.PAYMENT_LINK_SECRET = "test-payment-link-secret";
  const value = intake({
    currentlyOnProbation: "yes",
    flags: {
      warrants: false,
      pending: true,
      priorExpungements: false,
      federal: false,
      sexOffense: false,
      violentOffense: false,
    },
  });
  const screening = screenEligibility(value);
  assert.equal(screening.status, "Likely not eligible");
  let calls = 0;
  const result = await offerPaymentIfQualified({
    intake: value,
    recordId: "aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee",
    screening,
    deps: {
      sendEmail: async () => {
        calls += 1;
        return { ok: true };
      },
    },
  });
  assert.equal(result.qualifiesForPayment, false);
  assert.equal(result.paymentUrl, null);
  assert.equal(result.emailAttempted, false);
  assert.equal(result.emailSent, false);
  assert.equal(calls, 0);
});

test("missing email configuration does not throw on a qualified intake", async () => {
  process.env.PAYMENT_LINK_SECRET = "test-payment-link-secret";
  delete process.env.RESEND_API_KEY;
  const value = intake();
  const result = await offerPaymentIfQualified({
    intake: value,
    recordId: "aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee",
    screening: screenEligibility(value),
  });
  assert.equal(result.qualifiesForPayment, true);
  assert.equal(result.emailAttempted, true);
  assert.equal(result.emailSent, false);
  assert.ok(result.paymentUrl);
});

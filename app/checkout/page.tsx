"use client";

import { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import LegalDisclosure from "../components/legal-disclosure";
import {
  CALIFORNIA,
  FLAG_LABELS,
  VETERAN_REFUND_NOTE,
  formatUsdFromCents,
  serviceByType,
  veteranRefundCents,
  type FlagKey,
} from "../../lib/catalog";
import { reliefSummary, SERVER_ADDRESS_KINDS, SERVICE_METHODS } from "../../lib/filing-contract";
import { YES_NO_QUESTIONS } from "../../lib/intake-options";
import {
  CHECKOUT_INTAKE_TTL_MS,
  FORM_RESUME_KEY,
  mergeCheckoutSecrets,
  packBrowserDraft,
  readBrowserDraft,
  recallCheckoutSecrets,
  rememberCheckoutSecrets,
} from "../../lib/intake-browser-store";
import {
  isPreviousFormIntake,
  incompleteIntakeDraft,
  intakeWarnings,
  INTAKE_DRAFT_KEY,
  validateIntake,
  type ValidIntake,
  type YesNo,
} from "../../lib/intake-validation";

function ReviewRow({ label, value }: { label: string; value: string }) {
  return (
    <>
      <dt className="min-w-0 break-words text-gray-600">{label}</dt>
      <dd className="mb-3 min-w-0 break-words text-gray-900 sm:mb-0">{value}</dd>
    </>
  );
}

function shown(value: string): string {
  return value.trim() ? value : "Not provided";
}

function yesNoText(value: YesNo): string {
  if (value === "yes") return "Yes";
  if (value === "no") return "No";
  return "Not answered";
}

function fileName(pathname: string): string {
  return pathname.split("/").pop() || pathname;
}

function choiceLabel(options: readonly { value: string; label: string }[], value: string): string {
  return options.find((option) => option.value === value)?.label ?? (value.trim() ? value : "Not provided");
}

function CheckoutPageInner() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const [data, setData] = useState<ValidIntake | null>(null);
  const [notFound, setNotFound] = useState(false);
  const [outdated, setOutdated] = useState(false);
  const [returning, setReturning] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  useEffect(() => {
    const token = searchParams.get("token");
    if (!token) {
      setNotFound(true);
      return;
    }
    const raw = sessionStorage.getItem(`intake:${token}`);
    if (!raw) {
      setNotFound(true);
      return;
    }
    const stored = readBrowserDraft(raw, Date.now(), CHECKOUT_INTAKE_TTL_MS);
    if (!stored) {
      sessionStorage.removeItem(`intake:${token}`);
      setNotFound(true);
      return;
    }
    if (stored.rewritten) sessionStorage.setItem(`intake:${token}`, stored.rewritten);
    try {
      const saved = mergeCheckoutSecrets(stored.data, recallCheckoutSecrets(token));
      if (isPreviousFormIntake(saved)) {
        setOutdated(true);
        return;
      }
      const parsed = validateIntake(saved);
      if (!parsed.ok) {
        const draft = incompleteIntakeDraft(saved);
        if (draft) {
          const secrets = recallCheckoutSecrets(token);
          if (secrets && (secrets.ssn4 || secrets.ssnFull || secrets.signature || secrets.serverSignature)) {
            rememberCheckoutSecrets(FORM_RESUME_KEY, secrets);
          }
          sessionStorage.setItem(INTAKE_DRAFT_KEY, packBrowserDraft(draft));
          setReturning(true);
          router.replace("/?fix=1");
          return;
        }
        setNotFound(true);
        return;
      }
      setData(parsed.value);
    } catch {
      setNotFound(true);
    }
  }, [router, searchParams]);

  async function handleSubmit() {
    if (!data) return;
    setSubmitting(true);
    setSubmitError(null);
    try {
      const res = await fetch("/api/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data),
      });
      const result = (await res.json().catch(() => ({}))) as {
        error?: string;
        checkoutUrl?: string;
      };
      if (!res.ok) {
        setSubmitError(result.error ?? "Submission failed. Please try again.");
        return;
      }
      if (result.checkoutUrl) {
        window.location.href = result.checkoutUrl;
        return;
      }
      setSubmitError("Payment setup did not return a checkout link. Please try again.");
    } catch {
      setSubmitError("Network error. Please try again.");
    } finally {
      setSubmitting(false);
    }
  }

  if (returning) {
    return (
      <main className="min-h-screen bg-gray-50 px-4 py-10" role="status">
        <p className="text-center text-gray-700">
          Taking you back to the missing answers.
        </p>
      </main>
    );
  }

  if (outdated) {
    return (
      <main className="min-h-screen bg-gray-50 px-4 py-10">
        <div className="mx-auto max-w-xl rounded-lg bg-white p-8 text-center shadow-md">
          <h1 className="mb-3 text-xl font-bold text-gray-800">
            This checkout used the previous form
          </h1>
          <p className="mb-6 text-gray-600">
            Please start the intake again. We need the additional case details
            and your agreement to the terms before payment.
          </p>
          <button
            type="button"
            onClick={() => router.push("/")}
            className="rounded-lg bg-indigo-600 px-6 py-3 font-semibold text-white shadow hover:bg-indigo-700"
          >
            Start the intake again
          </button>
        </div>
      </main>
    );
  }

  if (notFound) {
    return (
      <main className="min-h-screen bg-gray-50 px-4 py-10">
        <div className="mx-auto max-w-xl rounded-lg bg-white p-8 text-center shadow-md">
          <h1 className="mb-3 text-xl font-bold text-gray-800">
            We couldn&apos;t find your intake details
          </h1>
          <p className="mb-6 text-gray-600">
            Your session may have expired, or this link was opened in a new tab.
            Please start over from the intake form.
          </p>
          <button
            type="button"
            onClick={() => router.push("/")}
            className="rounded-lg bg-indigo-600 px-6 py-3 font-semibold text-white shadow hover:bg-indigo-700"
          >
            Back to Intake Form
          </button>
        </div>
      </main>
    );
  }

  if (!data) {
    return (
      <main className="min-h-screen bg-gray-50 px-4 py-10" role="status" aria-live="polite">
        Loading…
      </main>
    );
  }

  const service = serviceByType(data.serviceType);
  const serviceFee = service?.fee ?? 0;
  const warnings = intakeWarnings(data);
  const activeFlags = (Object.keys(data.flags) as FlagKey[]).filter((key) => data.flags[key]);
  const listClass =
    "grid grid-cols-1 text-sm sm:grid-cols-[minmax(0,220px)_1fr] sm:gap-x-6 sm:gap-y-2";

  return (
    <main className="min-h-screen bg-gray-50 px-4 py-10">
      <div className="mx-auto max-w-2xl rounded-lg bg-white p-6 shadow-md sm:p-8">
        <h1 className="mb-2 text-3xl font-extrabold text-indigo-700">Review & Checkout</h1>
        <p className="mb-8 text-gray-600">
          Please confirm your details before proceeding to payment.
        </p>

        <section className="mb-8">
          <h2 className="mb-3 text-lg font-bold text-gray-800">State & Filing</h2>
          <dl className={listClass}>
            <ReviewRow label="Service" value={data.serviceType} />
            <ReviewRow label="State" value={data.state} />
            <ReviewRow
              label="Estimated Court Filing Fee"
              value={`$${CALIFORNIA.estimatedCourtFilingFee.toFixed(2)}`}
            />
            <ReviewRow label="Waiver Available" value={CALIFORNIA.waiverAvailable ? "Yes" : "No"} />
            <ReviewRow label="Service Fee" value={`$${serviceFee.toFixed(2)}`} />
            <ReviewRow label="U.S. military veteran" value={yesNoText(data.veteran)} />
            {data.veteran === "yes" ? (
              <ReviewRow
                label="Refund after DD214 verification"
                value={formatUsdFromCents(veteranRefundCents(serviceFee))}
              />
            ) : null}
          </dl>
          <div className="mt-3 grid grid-cols-1 border-t pt-3 text-sm sm:grid-cols-[minmax(0,220px)_1fr] sm:gap-x-6">
            <div className="font-semibold text-gray-700">Service Fee Due Now</div>
            <div className="font-semibold text-gray-900">${serviceFee.toFixed(2)}</div>
          </div>
          <p className="mt-3 text-sm text-gray-600">
            {VETERAN_REFUND_NOTE}
            {serviceFee > 0
              ? ` On this service, that refund is ${formatUsdFromCents(veteranRefundCents(serviceFee))}.`
              : ""}
          </p>
        </section>

        <section className="mb-8">
          <h2 className="mb-3 text-lg font-bold text-gray-800">Personal Information</h2>
          <dl className={listClass}>
            <ReviewRow label="Full Name" value={data.fullName} />
            <ReviewRow label="Date of Birth" value={data.dob} />
            <ReviewRow label="Email" value={data.email} />
            <ReviewRow label="Phone" value={data.phone} />
            <ReviewRow
              label="Mailing address"
              value={`${data.mailingAddress.street}, ${data.mailingAddress.city}, ${data.mailingAddress.state} ${data.mailingAddress.zip}`}
            />
            <ReviewRow label="Preferred Contact Method" value={shown(data.contactMethod)} />
            <ReviewRow
              label={data.ssnFull ? "Social Security number" : "Last 4 of SSN"}
              value={data.ssnFull || data.ssn4 ? "Provided (not shown)" : "Not provided"}
            />
          </dl>
        </section>

        <section className="mb-8">
          <h2 className="mb-3 text-lg font-bold text-gray-800">Case Information</h2>
          <dl className={listClass}>
            <ReviewRow label="Type of Record" value={shown(data.recordType)} />
            <ReviewRow label="Case Number" value={shown(data.caseNumber)} />
            {warnings.caseNumber ? (
              <p className="mb-3 text-sm text-amber-800 sm:col-span-2">{warnings.caseNumber}</p>
            ) : null}
            <ReviewRow label="County of Residence" value={data.countyResidence} />
            <ReviewRow label="County of Filing" value={data.countyFiling} />
            <ReviewRow label="County of Conviction" value={shown(data.countyConviction)} />
            <ReviewRow label="Courthouse" value={shown(data.courtBranch)} />
            <ReviewRow label="Date of conviction" value={shown(data.convictionDate)} />
            <ReviewRow label="Approximate Year of Incident" value={shown(data.year)} />
            <ReviewRow
              label="What you are asking"
              value={reliefSummary(data.reliefStatute, data.reliefBasis, data.sealingBasis)}
            />
          </dl>
          {data.caseDescription ? (
            <div className="mt-3">
              <p className="mb-1 text-sm text-gray-600">Describe the incident or case</p>
              <p className="max-h-40 overflow-y-auto whitespace-pre-wrap break-words text-sm text-gray-900">
                {data.caseDescription}
              </p>
            </div>
          ) : null}
          <dl className={`${listClass} mt-3`}>
            {YES_NO_QUESTIONS.map((question) => (
              <ReviewRow
                key={question.key}
                label={question.label}
                value={yesNoText(data[question.key])}
              />
            ))}
          </dl>
          {data.offenses.length > 0 ? (
            <ul className="mt-3 list-disc pl-5 text-sm text-gray-800">
              {data.offenses.map((offense, index) => (
                <li key={`${offense.code}-${offense.section}-${index}`}>
                  {offense.code} {offense.section}
                  {offense.offenseType ? ` (${offense.offenseType})` : ""}
                </li>
              ))}
            </ul>
          ) : null}
          {warnings.additionalCaseNumbers ? (
            <p className="mt-3 text-sm text-amber-800">{warnings.additionalCaseNumbers}</p>
          ) : null}
          {data.multipleCases === "yes" && data.additionalCases.length > 0 && (
            <ul className="mt-3 list-disc pl-5 text-sm text-gray-800">
              {data.additionalCases.map((item, index) => {
                const charges = item.offenses
                  .map((offense) =>
                    [offense.code, offense.section, offense.offenseType ? `(${offense.offenseType})` : ""]
                      .filter(Boolean)
                      .join(" ")
                  )
                  .filter(Boolean)
                  .join("; ");
                return (
                  <li key={`${item.caseNumber}-${item.county}-${index}`} className="break-words">
                    Additional case {index + 1}: {shown(item.caseNumber)},{" "}
                    {shown(item.countyOfConviction || item.county)}
                    {item.courtBranch ? `, ${item.courtBranch}` : ""}, {shown(item.convictionDate)},{" "}
                    {shown(item.year)}, {shown(item.recordType)}
                    {charges ? `. ${charges}` : ""}
                    {!item.caseNumber.trim() ? (
                      <span className="text-amber-800">
                        {" "}
                        Add this case number before the packet can be printed.
                      </span>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        <section className="mb-8">
          <h2 className="mb-3 text-lg font-bold text-gray-800">Documents</h2>
          <dl className={listClass}>
            <ReviewRow
              label="Court Documents"
              value={
                data.courtDocs.length
                  ? data.courtDocs.map(fileName).join(", ")
                  : "None uploaded"
              }
            />
            <ReviewRow
              label="Government-Issued ID"
              value={data.governmentId ? fileName(data.governmentId) : "None uploaded"}
            />
            <ReviewRow
              label="DD214"
              value={
                data.veteran === "yes"
                  ? data.dd214
                    ? fileName(data.dd214)
                    : "None uploaded"
                  : "Not requested"
              }
            />
            <ReviewRow label="Person who will mail the papers" value={shown(data.serverName)} />
            <ReviewRow
              label="Mailer's address"
              value={shown(
                [data.serverStreet, data.serverCity, data.serverState, data.serverZip]
                  .filter(Boolean)
                  .join(", ")
              )}
            />
            <ReviewRow
              label="Mailer's signature"
              value={data.serverSignature ? "Provided (not shown)" : "Not provided"}
            />
            <ReviewRow
              label="Address type"
              value={choiceLabel(SERVER_ADDRESS_KINDS, data.serverAddressKind)}
            />
            <ReviewRow
              label="How the papers are sent"
              value={choiceLabel(SERVICE_METHODS, data.serviceMethod)}
            />
            <ReviewRow
              label="Where they are mailed"
              value={
                data.serviceCity || data.serviceState
                  ? [data.serviceCity, data.serviceState].filter(Boolean).join(", ")
                  : "Same as the mailer's city and state"
              }
            />
            <ReviewRow label="Date mailed" value={shown(data.serviceDate)} />
            {warnings.serviceDate ? (
              <p className="mb-3 text-sm text-amber-800 sm:col-span-2">{warnings.serviceDate}</p>
            ) : null}
            <ReviewRow
              label="Offices that get a copy"
              value={
                data.serviceAgencies.length
                  ? data.serviceAgencies
                      .map((agency) =>
                        [
                          agency.name,
                          agency.address.street,
                          agency.address.city,
                          agency.address.state,
                          agency.address.zip,
                        ]
                          .filter(Boolean)
                          .join(", ")
                      )
                      .join("; ")
                  : "Prosecutor on file for the county"
              }
            />
            <ReviewRow label="How did you hear about My-Clean-Slate?" value={shown(data.referralSource)} />
            <ReviewRow label="Date" value={data.signDate} />
          </dl>
        </section>

        {activeFlags.length > 0 && (
          <section className="mb-8">
            <h2 className="mb-3 text-lg font-bold text-gray-800">Flagged Items</h2>
            <ul className="list-disc pl-5 text-sm text-gray-700">
              {activeFlags.map((flag) => (
                <li key={flag}>{FLAG_LABELS[flag]}</li>
              ))}
            </ul>
          </section>
        )}

        <LegalDisclosure className="mb-4" />
        {submitError && (
          <p role="alert" className="mb-3 text-sm text-red-700">
            {submitError}
          </p>
        )}
        <button
          type="button"
          className="w-full rounded-lg bg-green-600 px-6 py-3 font-semibold text-white shadow hover:bg-green-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-green-800 disabled:opacity-50"
          disabled={submitting || serviceFee <= 0}
          aria-busy={submitting}
          onClick={handleSubmit}
        >
          {submitting ? "Processing…" : `Pay $${serviceFee.toFixed(2)} & Submit`}
        </button>
        <p className="mt-3 text-center text-xs text-gray-600">
          By clicking Pay & Submit you agree to our{" "}
          <Link href="/terms" className="underline">Terms of Service</Link> and{" "}
          <Link href="/privacy" className="underline">Privacy Policy</Link>, and acknowledge that
          My-Clean-Slate is not a law firm and does not provide legal advice.
        </p>
      </div>
    </main>
  );
}

export default function CheckoutPage() {
  return (
    <Suspense
      fallback={
        <main className="min-h-screen bg-gray-50 px-4 py-10" role="status">
          Loading…
        </main>
      }
    >
      <CheckoutPageInner />
    </Suspense>
  );
}

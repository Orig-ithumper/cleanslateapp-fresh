"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import LegalDisclosure from "./components/legal-disclosure";
import SignaturePad from "./components/SignaturePad";
import {
  CALIFORNIA,
  CONTACT_METHODS,
  FLAG_KEYS,
  FLAG_LABELS,
  SERVICES,
  type FlagKey,
} from "../lib/catalog";
import { validateIntake, type FieldErrors } from "../lib/intake-validation";

const inputClass = "w-full rounded-md border px-3 py-2";

function newId(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return crypto.randomUUID();
  }
  return Math.random().toString(36).slice(2) + Date.now().toString(36);
}

export default function DynamicIntakeForm() {
  const router = useRouter();
  const summaryRef = useRef<HTMLDivElement>(null);
  const submissionId = useRef(newId());

  const [serviceType, setServiceType] = useState("");
  const [acknowledged, setAcknowledged] = useState(false);
  const [selectedState, setSelectedState] = useState("");
  const [fullName, setFullName] = useState("");
  const [dob, setDob] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [contactMethod, setContactMethod] = useState("");
  const [caseNumber, setCaseNumber] = useState("");
  const [county, setCounty] = useState("");
  const [year, setYear] = useState("");
  const [charge, setCharge] = useState("");
  const [disposition, setDisposition] = useState("");
  const [signature, setSignature] = useState<string | null>(null);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [flags, setFlags] = useState<Record<FlagKey, boolean>>({
    warrants: false,
    pending: false,
    priorExpungements: false,
    federal: false,
    sexOffense: false,
    violentOffense: false,
  });

  const selectedService = SERVICES.find((service) => service.value === serviceType) ?? null;
  const showRecord = selectedState === CALIFORNIA.name;

  function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    const token = newId();
    const result = validateIntake({
      serviceType,
      state: selectedState,
      fullName,
      dob,
      email,
      phone,
      contactMethod,
      caseNumber,
      county,
      year,
      charge,
      disposition,
      signature: signature ?? "",
      acknowledged,
      flags,
      submissionId: submissionId.current,
      returnToken: token,
    });

    if (!result.ok) {
      setErrors(result.errors);
      summaryRef.current?.focus();
      return;
    }

    setErrors({});
    sessionStorage.setItem(
      `intake:${token}`,
      JSON.stringify({ ...result.value, signature })
    );
    router.push(`/checkout?token=${token}`);
  }

  const errorItems = Object.entries(errors);

  return (
    <main className="min-h-screen bg-gray-50 px-4 py-10">
      <div className="mx-auto max-w-3xl rounded-lg bg-white p-6 shadow-md sm:p-8">
        <h1 className="mb-6 text-center text-3xl font-extrabold text-indigo-700 sm:text-4xl">
          Expungement Intake Form
        </h1>

        <p className="mb-8 text-center text-gray-600">
          Your answers allow us to generate county-specific California
          record-relief paperwork.
        </p>

        <LegalDisclosure variant="banner" className="mb-8" />

        {errorItems.length > 0 && (
          <div
            ref={summaryRef}
            tabIndex={-1}
            role="alert"
            className="mb-6 rounded-md border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
          >
            <p className="font-semibold">Please fix the following:</p>
            <ul className="mt-2 list-disc pl-5">
              {errorItems.map(([field, message]) => (
                <li key={field}>
                  <a href={`#${field}`} className="underline">
                    {message}
                  </a>
                </li>
              ))}
            </ul>
          </div>
        )}

        <form noValidate onSubmit={handleSubmit} className="space-y-8">
          <fieldset id="serviceType">
            <legend className="mb-2 block text-sm font-medium">
              Select your service
            </legend>
            <div className="space-y-2">
              {SERVICES.map((option) => (
                <label
                  key={option.value}
                  className="flex cursor-pointer items-start justify-between gap-3 rounded-md border px-3 py-3"
                >
                  <span className="flex items-start gap-3">
                    <input
                      type="radio"
                      name="serviceType"
                      value={option.value}
                      checked={serviceType === option.value}
                      onChange={(event) => setServiceType(event.target.value)}
                      className="mt-1"
                    />
                    <span>
                      <span className="block font-medium">{option.label}</span>
                      <span className="block text-sm text-gray-600">
                        {option.description}
                      </span>
                    </span>
                  </span>
                  <span className="whitespace-nowrap text-sm font-semibold text-gray-700">
                    ${option.fee}
                  </span>
                </label>
              ))}
            </div>
          </fieldset>

          <div id="state">
            <label htmlFor="state-select" className="mb-2 block text-sm font-medium">
              Select your state
            </label>
            <p className="mb-2 text-xs text-gray-600">
              We currently serve California only (all 58 counties).
            </p>
            <select
              id="state-select"
              value={selectedState}
              onChange={(event) => setSelectedState(event.target.value)}
              className={inputClass}
            >
              <option value="">Choose a state...</option>
              <option value={CALIFORNIA.name}>{CALIFORNIA.name}</option>
            </select>
            {showRecord && selectedService && (
              <div className="mt-4 space-y-1 rounded-md bg-indigo-50 p-4">
                <p className="font-semibold text-indigo-700">
                  Estimated Court Filing Fee: ${CALIFORNIA.estimatedCourtFilingFee}
                </p>
                <p className="text-sm text-gray-700">
                  Waiver Available: {CALIFORNIA.waiverAvailable ? "Yes" : "No"}
                </p>
                <p className="text-sm text-gray-700">
                  Service Fee ({selectedService.label}): ${selectedService.fee}
                </p>
                <p className="mt-1 border-t border-indigo-200 pt-1 font-semibold text-indigo-700">
                  Service Fee Due Now: ${selectedService.fee}
                </p>
              </div>
            )}
          </div>

          <div className="space-y-4">
            <h2 className="text-xl font-bold text-gray-800">Personal Information</h2>
            <div id="fullName">
              <label htmlFor="full-name" className="mb-1 block text-sm font-medium text-gray-700">
                Full legal name
              </label>
              <input
                id="full-name"
                type="text"
                autoComplete="name"
                value={fullName}
                onChange={(event) => setFullName(event.target.value)}
                className={inputClass}
              />
            </div>
            <div id="dob">
              <label htmlFor="dob-input" className="mb-1 block text-sm font-medium text-gray-700">
                Date of birth
                <span id="dob-format" className="block text-xs font-normal text-gray-600">
                  You must be 18 or older. Format: MM/DD/YYYY
                </span>
              </label>
              <input
                id="dob-input"
                name="dob"
                type="date"
                autoComplete="bday"
                value={dob}
                onChange={(event) => setDob(event.target.value)}
                aria-describedby="dob-format"
                className={inputClass}
              />
            </div>
            <div id="email">
              <label htmlFor="email-input" className="mb-1 block text-sm font-medium text-gray-700">
                Email address
              </label>
              <input
                id="email-input"
                type="email"
                autoComplete="email"
                spellCheck={false}
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                className={inputClass}
              />
            </div>
            <div id="phone">
              <label htmlFor="phone-input" className="mb-1 block text-sm font-medium text-gray-700">
                Phone number
              </label>
              <input
                id="phone-input"
                type="tel"
                autoComplete="tel"
                value={phone}
                onChange={(event) => setPhone(event.target.value)}
                className={inputClass}
              />
            </div>
            <div id="contactMethod">
              <label htmlFor="contact-method" className="mb-1 block text-sm font-medium text-gray-700">
                Preferred contact method
              </label>
              <select
                id="contact-method"
                value={contactMethod}
                onChange={(event) => setContactMethod(event.target.value)}
                className={inputClass}
              >
                <option value="">Select one</option>
                {CONTACT_METHODS.map((method) => (
                  <option key={method} value={method}>
                    {method}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {showRecord && (
            <div className="space-y-4">
              <h2 className="text-xl font-bold text-gray-800">Record Details</h2>
              <div id="caseNumber">
                <label htmlFor="case-number" className="mb-1 block text-sm font-medium text-gray-700">
                  Case number
                </label>
                <input
                  id="case-number"
                  type="text"
                  spellCheck={false}
                  value={caseNumber}
                  onChange={(event) => setCaseNumber(event.target.value)}
                  className={inputClass}
                />
              </div>
              <div id="county">
                <label htmlFor="county-input" className="mb-1 block text-sm font-medium text-gray-700">
                  County of conviction
                </label>
                <input
                  id="county-input"
                  type="text"
                  value={county}
                  onChange={(event) => setCounty(event.target.value)}
                  className={inputClass}
                />
              </div>
              <div id="year">
                <label htmlFor="year-input" className="mb-1 block text-sm font-medium text-gray-700">
                  Year of conviction
                </label>
                <input
                  id="year-input"
                  type="number"
                  inputMode="numeric"
                  min={1900}
                  max={new Date().getFullYear()}
                  value={year}
                  onChange={(event) => setYear(event.target.value)}
                  className={inputClass}
                />
              </div>
              <div id="charge">
                <label htmlFor="charge-input" className="mb-1 block text-sm font-medium text-gray-700">
                  Charge
                </label>
                <input
                  id="charge-input"
                  type="text"
                  value={charge}
                  onChange={(event) => setCharge(event.target.value)}
                  className={inputClass}
                />
              </div>
              <div id="disposition">
                <label htmlFor="disposition-input" className="mb-1 block text-sm font-medium text-gray-700">
                  Disposition <span className="font-normal text-gray-600">(optional)</span>
                </label>
                <input
                  id="disposition-input"
                  type="text"
                  value={disposition}
                  onChange={(event) => setDisposition(event.target.value)}
                  className={inputClass}
                />
              </div>
            </div>
          )}

          {showRecord && (
            <fieldset id="flags">
              <legend className="mb-4 text-xl font-bold text-gray-800">
                Eligibility flags
              </legend>
              {FLAG_KEYS.map((key) => (
                <label key={key} className="mb-2 flex items-center gap-3">
                  <input
                    type="checkbox"
                    checked={flags[key]}
                    onChange={() =>
                      setFlags((previous) => ({ ...previous, [key]: !previous[key] }))
                    }
                  />
                  <span>{FLAG_LABELS[key]}</span>
                </label>
              ))}
            </fieldset>
          )}

          <div id="signature">
            <h2 className="mb-4 text-xl font-bold text-gray-800">Electronic signature</h2>
            <p id="signature-help" className="mb-3 text-sm text-gray-600">
              Sign below using your mouse or finger. A keyboard-only signature is not available on this form.
            </p>
            <SignaturePad onChange={setSignature} />
          </div>

          <label id="acknowledged" className="flex items-start gap-3 text-sm text-gray-700">
            <input
              type="checkbox"
              checked={acknowledged}
              onChange={(event) => setAcknowledged(event.target.checked)}
              className="mt-1"
            />
            <span>
              I understand that My-Clean-Slate is an automated document
              generation system, not a law firm; that it does not provide
              legal advice; and that no attorney-client relationship is
              created. I have read the{" "}
              <Link href="/terms" className="underline" target="_blank" rel="noopener noreferrer">
                Terms of Service
                <span className="sr-only"> (opens in a new tab)</span>
              </Link>{" "}
              and{" "}
              <Link href="/privacy" className="underline" target="_blank" rel="noopener noreferrer">
                Privacy Policy
                <span className="sr-only"> (opens in a new tab)</span>
              </Link>
              .
            </span>
          </label>

          <button
            type="submit"
            className="w-full rounded-lg bg-green-600 px-6 py-3 font-semibold text-white shadow hover:bg-green-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-green-800"
          >
            Continue to Checkout
          </button>
        </form>
      </div>
    </main>
  );
}

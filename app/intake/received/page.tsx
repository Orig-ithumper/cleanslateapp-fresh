"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import LegalDisclosure from "../../components/legal-disclosure";
import type { ClientEligibilityView } from "../../../lib/eligibility-offer";

const RESULT_KEY = "intake-result";

type IntakeResult = {
  recordId?: string;
  eligibility?: ClientEligibilityView;
  paymentUrl?: string | null;
  emailSent?: boolean;
};

export default function IntakeReceivedPage() {
  const [result, setResult] = useState<IntakeResult | null>(null);
  const [missing, setMissing] = useState(false);

  useEffect(() => {
    try {
      const raw = sessionStorage.getItem(RESULT_KEY);
      if (!raw) {
        setMissing(true);
        return;
      }
      const parsed = JSON.parse(raw) as IntakeResult;
      setResult(parsed);
    } catch {
      setMissing(true);
    }
  }, []);

  if (missing) {
    return (
      <main className="min-h-screen bg-gray-50 px-4 py-10">
        <div className="mx-auto max-w-xl rounded-lg bg-white p-8 shadow-md">
          <h1 className="mb-3 text-3xl font-extrabold text-indigo-700">Intake received</h1>
          <p className="mb-6 text-gray-700">
            If you just submitted the form, check the email address you entered. A personal
            payment link is emailed only when you appear likely eligible.
          </p>
          <Link
            href="/"
            className="inline-block rounded-lg bg-indigo-600 px-6 py-3 font-semibold text-white shadow hover:bg-indigo-700"
          >
            Back to Intake Form
          </Link>
          <div className="mt-6">
            <LegalDisclosure />
          </div>
        </div>
      </main>
    );
  }

  if (!result?.eligibility) {
    return (
      <main className="min-h-screen bg-gray-50 px-4 py-10" role="status">
        Loading…
      </main>
    );
  }

  const { eligibility, paymentUrl, emailSent } = result;
  const qualifies = eligibility.outcome === "Qualified" && eligibility.qualifiesForPayment;

  return (
    <main className="min-h-screen bg-gray-50 px-4 py-10">
      <div className="mx-auto max-w-xl rounded-lg bg-white p-8 shadow-md">
        <h1 className="mb-3 text-3xl font-extrabold text-indigo-700">{eligibility.headline}</h1>
        <p className="mb-4 text-gray-700">{eligibility.summary}</p>
        {qualifies && !emailSent ? (
          <p className="mb-4 text-sm text-gray-700">
            {paymentUrl
              ? "Your personal payment link is ready below. After you pay, Filing Engine v2.0 generates your county-specific packet."
              : "We saved your intake. We will email your personal payment link as soon as payment setup is available."}
          </p>
        ) : null}
        <ol className="mb-6 list-decimal space-y-2 pl-5 text-sm text-gray-700">
          {eligibility.nextSteps.map((step) => (
            <li key={step}>{step}</li>
          ))}
        </ol>
        {qualifies && paymentUrl ? (
          <a
            href={paymentUrl}
            className="mb-4 inline-block rounded-lg bg-green-600 px-6 py-3 font-semibold text-white shadow hover:bg-green-700"
          >
            Open your payment page
          </a>
        ) : null}
        <div className="mt-6">
          <LegalDisclosure />
        </div>
      </div>
    </main>
  );
}

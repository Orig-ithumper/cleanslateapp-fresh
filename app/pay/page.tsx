"use client";

import { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import LegalDisclosure from "../components/legal-disclosure";
import { CALIFORNIA, CALIFORNIA_SALES_TAX_NOTE, VETERAN_REFUND_NOTE } from "../../lib/catalog";

type PaySummary = {
  paid?: boolean;
  waived?: boolean;
  mayPay?: boolean;
  firstName?: string;
  serviceType?: string;
  serviceFee?: number;
  filingFee?: number;
  county?: string;
  caseNumber?: string;
  automaticTax?: boolean;
  error?: string;
};

function PayPageInner() {
  const searchParams = useSearchParams();
  const token = searchParams.get("token") ?? "";
  const [summary, setSummary] = useState<PaySummary | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!token) {
      setError("This payment link is missing.");
      return;
    }
    let cancelled = false;
    void fetch(`/api/pay?token=${encodeURIComponent(token)}`)
      .then(async (response) => {
        const body = (await response.json().catch(() => ({}))) as PaySummary;
        if (cancelled) return;
        if (!response.ok) {
          setError(body.error ?? "We couldn't open this payment page.");
          return;
        }
        setSummary(body);
      })
      .catch(() => {
        if (!cancelled) setError("Network error. Please try again.");
      });
    return () => {
      cancelled = true;
    };
  }, [token]);

  async function startCheckout() {
    setSubmitting(true);
    setError(null);
    try {
      const response = await fetch("/api/pay", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token }),
      });
      const body = (await response.json().catch(() => ({}))) as {
        error?: string;
        checkoutUrl?: string;
      };
      if (!response.ok) {
        setError(body.error ?? "Payment setup failed. Please try again.");
        return;
      }
      if (body.checkoutUrl) {
        window.location.href = body.checkoutUrl;
        return;
      }
      setError("Payment setup did not return a checkout link. Please try again.");
    } catch {
      setError("Network error. Please try again.");
    } finally {
      setSubmitting(false);
    }
  }

  if (error && !summary) {
    return (
      <main className="min-h-screen bg-gray-50 px-4 py-10">
        <div className="mx-auto max-w-xl rounded-lg bg-white p-8 text-center shadow-md">
          <h1 className="mb-3 text-xl font-bold text-gray-800">Payment link unavailable</h1>
          <p className="mb-6 text-gray-600">{error}</p>
          <LegalDisclosure className="mb-6 text-left" />
          <Link
            href="/"
            className="inline-block rounded-lg bg-indigo-600 px-6 py-3 font-semibold text-white shadow hover:bg-indigo-700"
          >
            Back to Intake Form
          </Link>
        </div>
      </main>
    );
  }

  if (!summary) {
    return (
      <main className="min-h-screen bg-gray-50 px-4 py-10" role="status">
        Loading…
      </main>
    );
  }

  const fee = summary.serviceFee ?? 0;

  return (
    <main className="min-h-screen bg-gray-50 px-4 py-10">
      <div className="mx-auto max-w-xl rounded-lg bg-white p-8 shadow-md">
        <h1 className="mb-2 text-3xl font-extrabold text-indigo-700">Your payment page</h1>
        <p className="mb-6 text-gray-600">
          {summary.firstName ? `Hi ${summary.firstName}. ` : ""}
          Review the service below, then continue to secure checkout.
        </p>
        <dl className="mb-6 grid grid-cols-1 text-sm sm:grid-cols-[minmax(0,180px)_1fr] sm:gap-x-6 sm:gap-y-2">
          <dt className="text-gray-600">Service</dt>
          <dd className="mb-3 text-gray-900 sm:mb-0">{summary.serviceType || "Not provided"}</dd>
          <dt className="text-gray-600">County</dt>
          <dd className="mb-3 text-gray-900 sm:mb-0">{summary.county || "Not provided"}</dd>
          <dt className="text-gray-600">Case number</dt>
          <dd className="mb-3 text-gray-900 sm:mb-0">{summary.caseNumber || "Not provided"}</dd>
          <dt className="text-gray-600">Service fee</dt>
          <dd className="mb-3 font-semibold text-gray-900 sm:mb-0">
            ${fee.toFixed(2)}
            {summary.automaticTax ? (
              <span className="mt-1 block text-sm font-normal text-gray-600">
                {CALIFORNIA_SALES_TAX_NOTE}
              </span>
            ) : null}
          </dd>
          <dt className="text-gray-600">Estimated court filing fee</dt>
          <dd className="text-gray-900">
            ${(summary.filingFee ?? CALIFORNIA.estimatedCourtFilingFee).toFixed(2)} (not collected here)
          </dd>
        </dl>
        <p className="mb-4 text-sm text-gray-600">{VETERAN_REFUND_NOTE}</p>
        <LegalDisclosure className="mb-4" />
        {summary.paid ? (
          <p className="rounded-md border border-green-200 bg-green-50 px-4 py-3 text-sm text-green-950">
            {summary.waived
              ? "This intake service fee is already waived. Filing Engine v2.0 generates your county-specific packet."
              : "This intake is already paid. After payment, Filing Engine v2.0 generates your county-specific packet."}
          </p>
        ) : !summary.mayPay ? (
          <p className="rounded-md border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-950">
            This intake is not ready for payment. If you were told you appear likely eligible,
            contact us. If you received an ineligibility notice or an attorney referral, no
            payment is requested.
          </p>
        ) : (
          <>
            {error ? (
              <p role="alert" className="mb-3 text-sm text-red-700">
                {error}
              </p>
            ) : null}
            <button
              type="button"
              className="w-full rounded-lg bg-green-600 px-6 py-3 font-semibold text-white shadow hover:bg-green-700 disabled:opacity-50"
              disabled={submitting || fee <= 0}
              aria-busy={submitting}
              onClick={() => void startCheckout()}
            >
              {submitting ? "Processing…" : `Pay $${fee.toFixed(2)}`}
            </button>
            <p className="mt-3 text-center text-xs text-gray-600">
              If you have a promotion code, you can enter it on the Stripe checkout page.
            </p>
            <p className="mt-3 text-center text-xs text-gray-600">
              By clicking Pay you agree to our{" "}
              <Link href="/terms" className="underline">
                Terms of Service
              </Link>{" "}
              and{" "}
              <Link href="/privacy" className="underline">
                Privacy Policy
              </Link>
              , and acknowledge that My-Clean-Slate is not a law firm and does not provide legal
              advice.
            </p>
          </>
        )}
      </div>
    </main>
  );
}

export default function PayPage() {
  return (
    <Suspense
      fallback={
        <main className="min-h-screen bg-gray-50 px-4 py-10" role="status">
          Loading…
        </main>
      }
    >
      <PayPageInner />
    </Suspense>
  );
}

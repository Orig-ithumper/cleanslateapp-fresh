import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import LegalDisclosure from "../components/legal-disclosure";
import ClearIntakeDraft from "./clear-draft";

export const metadata: Metadata = {
  title: "Payment received",
  robots: { index: false, follow: false },
};

const RECORD_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function ConfirmationPage({
  searchParams,
}: {
  searchParams: Promise<{ id?: string }>;
}) {
  const params = await searchParams;
  const paid = typeof params.id === "string" && RECORD_ID.test(params.id);

  return (
    <main className="min-h-screen bg-gray-50 px-4 py-10">
      <Suspense fallback={null}>
        <ClearIntakeDraft />
      </Suspense>
      <div className="mx-auto max-w-xl rounded-lg bg-white p-8 shadow-md">
        {paid ? (
          <>
            <h1 className="mb-3 text-3xl font-extrabold text-indigo-700">Payment Successful</h1>
            <p className="mb-2 text-gray-700">
              Thank you. Your payment has been received and your intake has been submitted
              successfully.
            </p>
            <p className="mb-6 text-gray-700">
              You may close this page. We will prepare your documents from the answers you
              provided and contact you at the email address on file. A confirmation email
              will follow. Check your junk or spam folder if you do not see it.
            </p>
          </>
        ) : (
          <>
            <h1 className="mb-3 text-3xl font-extrabold text-indigo-700">No payment to confirm</h1>
            <p className="mb-6 text-gray-700">
              This page does not show a completed checkout. If you still need to submit an
              intake, start again from the form.
            </p>
            <Link
              href="/"
              className="inline-block rounded-lg bg-indigo-600 px-6 py-3 font-semibold text-white shadow hover:bg-indigo-700"
            >
              Back to Intake Form
            </Link>
          </>
        )}
        <div className="mt-6">
          <LegalDisclosure />
        </div>
      </div>
    </main>
  );
}

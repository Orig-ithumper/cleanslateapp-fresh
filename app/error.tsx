"use client";

import Link from "next/link";

export default function Error({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <main className="px-4 py-16">
      <div className="mx-auto max-w-xl rounded-lg bg-white p-8 text-center shadow-md">
        <h1 className="mb-3 text-2xl font-extrabold text-indigo-700">Something went wrong</h1>
        <p className="mb-6 text-gray-700">
          This page could not be loaded. You can try again, or return to the intake form.
        </p>
        <div className="flex flex-col justify-center gap-3 sm:flex-row">
          <button
            type="button"
            onClick={() => reset()}
            className="rounded-lg bg-indigo-600 px-6 py-3 font-semibold text-white shadow hover:bg-indigo-700"
          >
            Try again
          </button>
          <Link
            href="/"
            className="rounded-lg border border-gray-300 px-6 py-3 font-semibold text-gray-800 hover:bg-gray-50"
          >
            Back to Intake Form
          </Link>
        </div>
      </div>
    </main>
  );
}

import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: "Where we serve",
  description: "My-Clean-Slate currently prepares documents for California only.",
  alternates: { canonical: "/state-status" },
};

export default function StateStatusPage() {
  return (
    <main className="px-4 py-10">
      <article className="mx-auto max-w-3xl rounded-lg bg-white p-8 shadow-md text-gray-700">
        <h1 className="mb-4 text-3xl font-extrabold text-indigo-700">
          Where we can prepare documents
        </h1>
        <p className="mb-4">
          We currently serve California only (all 58 counties).
        </p>
        <p className="mb-6">
          Document preparation for other states is not available on this site.
        </p>
        {/* TODO(David): List other states here only after you approve each service and its fee. Do not publish fees that are not on the live intake form. */}
        <Link
          href="/"
          className="inline-block rounded-lg bg-indigo-600 px-6 py-3 font-semibold text-white shadow hover:bg-indigo-700"
        >
          Start a California intake
        </Link>
      </article>
    </main>
  );
}

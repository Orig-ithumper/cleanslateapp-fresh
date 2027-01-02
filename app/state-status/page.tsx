import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: "Where we serve",
  description:
    "My-Clean-Slate currently prepares documents for California. Texas and Michigan are coming soon.",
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
          We currently prepare documents for California only (all 58 counties).
        </p>
        <p className="mb-4">
          Texas and Michigan are coming soon. You can join a waitlist, and we will
          email you if document preparation opens there. Joining the waitlist is
          not an intake, and it does not ask for payment.
        </p>
        <ul className="mb-6 list-disc space-y-2 pl-5">
          <li>
            <Link href="/?state=Texas" className="font-medium text-indigo-700 underline">
              Texas — coming soon, join the waitlist
            </Link>
          </li>
          <li>
            <Link href="/?state=Michigan" className="font-medium text-indigo-700 underline">
              Michigan — coming soon, join the waitlist
            </Link>
          </li>
        </ul>
        <p className="mb-6">
          Document preparation for other states is not available on this site.
        </p>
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

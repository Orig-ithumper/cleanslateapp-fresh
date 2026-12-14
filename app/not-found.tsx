import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: "Page not found",
  robots: { index: false, follow: false },
};

export default function NotFound() {
  return (
    <main className="px-4 py-16">
      <div className="mx-auto max-w-xl rounded-lg bg-white p-8 text-center shadow-md">
        <h1 className="mb-3 text-2xl font-extrabold text-indigo-700">Page not found</h1>
        <p className="mb-6 text-gray-700">That page is not on this site.</p>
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

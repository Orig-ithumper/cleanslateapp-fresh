import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Privacy Policy",
  alternates: { canonical: "/privacy" },
};

// TODO(David): Add a mailing address and a direct privacy-request email. Do not invent either.
export default function PrivacyPage() {
  return (
    <main className="py-10 px-4">
      <article className="max-w-3xl mx-auto bg-white shadow-md rounded-lg p-8 space-y-3 text-gray-700 leading-relaxed [&_a]:underline [&_ul]:list-disc [&_ul]:pl-6 [&_ul]:space-y-1 [&_h2]:text-gray-900">
        <h1 className="text-3xl font-extrabold text-indigo-700">Privacy Policy</h1>
        <p className="text-sm text-gray-500">Last updated: December 17, 2026</p>

        <p>
          My-Clean-Slate LLC (“we”, “us”) respects your privacy. This policy explains what we
          collect through this intake service, how we use it, and the choices you have.
        </p>

        <h2 className="text-xl font-bold mt-6">Information we collect</h2>
        <ul>
          <li>
            <strong>Intake details you enter:</strong> name, date of birth, email, phone,
            preferred contact method, mailing address, the optional last 4 digits of
            your Social Security number, case counties, case
            number, conviction or arrest details, the code sections you enter, who will
            mail the court papers and the signature of that person, eligibility answers, how
            you heard about us, and your electronic signature.
            When the county of filing or a county of conviction is San Diego, we also
            collect the full 9-digit Social Security number because San Diego Superior
            Court form SDSC CRM-205 requires it. Other counties are asked for the last
            4 digits only.
            Social Security numbers are not saved in our Notion workspace and are not
            placed in payment records. The last 4 digits, and the full number when a
            San Diego case requires it, are sent only to our private case system when
            that system is connected, so the court form can be filled in.
          </li>
          <li>
            <strong>Texas and Michigan waitlist:</strong> if you join the waitlist, we
            collect your name, email, optional phone number, county, and an optional
            short note about what is on your record. Waitlist signups are stored
            privately and are not used to start a California intake or a payment.
          </li>
          <li>
            <strong>Documents you upload:</strong> optional court papers, a government-issued
            ID, and, if you ask for the veteran refund, an optional DD214. These files are
            stored privately and are not published on the web.
          </li>
          <li>
            <strong>Payment information:</strong> processed by Stripe. We never see or store
            your full card number; we receive a payment confirmation and a transaction ID.
          </li>
          <li>
            <strong>Technical data:</strong> standard server logs (IP address, browser type,
            timestamps) used for security and reliability.
          </li>
        </ul>

        <h2 className="text-xl font-bold mt-6">How we use it</h2>
        <ul>
          <li>To generate your document packet and filing instructions.</li>
          <li>To process payment and send you transactional emails about your intake.</li>
          <li>To email Texas or Michigan waitlist signups if document preparation opens in that state.</li>
          <li>To maintain records of your order and respond to your requests.</li>
          <li>To prevent fraud and keep the service secure.</li>
        </ul>
        <p>We do not sell your personal information and we do not use it for advertising.</p>

        <h2 className="text-xl font-bold mt-6">Who we share it with</h2>
        <p>
          Service providers who help us operate: Stripe (payments), our hosting and database
          providers, and our case-tracking system. Each processes data only on our instructions.
          We may also disclose information when required by law.
        </p>

        <h2 className="text-xl font-bold mt-6">Sensitive information</h2>
        <p>
          Criminal-history details are sensitive. We collect only what is needed to prepare your
          forms, restrict access to staff who need it, and transmit it over encrypted
          connections.
        </p>

        <h2 className="text-xl font-bold mt-6">Retention</h2>
        <p>
          We keep intake records for as long as needed to complete your order and meet legal
          and accounting obligations, then delete or anonymize them. We keep waitlist signups
          until document preparation opens in that state or you ask us to delete them, then
          delete them.
        </p>

        <h2 className="text-xl font-bold mt-6">Your rights</h2>
        <p>
          California residents may request access to, correction of, or deletion of their
          personal information, and may ask what we have collected. To exercise these rights,{" "}
          <a href="https://www.my-clean-slate.com/contact">contact us</a>. We will verify your
          identity before acting on a request.
        </p>

        <h2 className="text-xl font-bold mt-6">Children</h2>
        <p>This service is for adults 18 and older. We do not knowingly collect data from children.</p>

        <h2 className="text-xl font-bold mt-6">Changes</h2>
        <p>We may update this policy; the “Last updated” date will change when we do.</p>
      </article>
    </main>
  );
}

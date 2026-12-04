"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import LegalDisclosure from "./components/legal-disclosure";
import SignaturePad from "./components/SignaturePad";

const stateConfig = {
  California: {
    fee: 120,
    requiresCaseNumber: true,
    requiresCounty: true,
    waiverAvailable: true,
  },
};

const serviceTypeOptions = [
  {
    value: "Expungement",
    label: "Expungement",
    fee: 249,
    description:
      "Complete packet + county-specific forms + filing instructions.",
  },
  {
    value: "Record Sealing",
    label: "Record Sealing",
    fee: 249,
    description:
      "For eligible arrests or cases that did not result in conviction.",
  },
  {
    value: "Felony Reduction (17(b))",
    label: "Felony Reduction (17(b))",
    fee: 149,
    description: "Reduce eligible felonies to misdemeanors.",
  },
  {
    value: "Early Termination of Probation",
    label: "Early Termination of Probation",
    fee: 149,
    description: "Shorten probation and unlock opportunities sooner.",
  },
];

type Flags = {
  warrants: boolean;
  pending: boolean;
  priorExpungements: boolean;
  federal: boolean;
  sexOffense: boolean;
  violentOffense: boolean;
};

export default function DynamicIntakeForm() {
  const router = useRouter();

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

  const [flags, setFlags] = useState<Flags>({
    warrants: false,
    pending: false,
    priorExpungements: false,
    federal: false,
    sexOffense: false,
    violentOffense: false,
  });

  const config = selectedState
    ? stateConfig[selectedState as keyof typeof stateConfig]
    : null;

  const selectedService =
    serviceTypeOptions.find((service) => service.value === serviceType) ?? null;

  const serviceFee = selectedService ? selectedService.fee : 0;
  const totalDue = serviceFee;

  const handleSubmit = () => {
    if (
      !serviceType ||
      !selectedState ||
      !config ||
      !signature ||
      !acknowledged
    ) {
      return;
    }

    const payload = {
      serviceType,
      serviceFee: String(serviceFee),
      state: selectedState,
      fee: String(config.fee),
      waiver: String(config.waiverAvailable),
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
      signature,
      flags,
    };

    const token =
      typeof crypto !== "undefined" && "randomUUID" in crypto
        ? crypto.randomUUID()
        : Math.random().toString(36).slice(2) +
          Date.now().toString(36);

    sessionStorage.setItem(
      `intake:${token}`,
      JSON.stringify(payload)
    );

    router.push(`/checkout?token=${token}`);
  };

  return (
    <main className="min-h-screen bg-gray-50 px-4 py-10">
      <div className="mx-auto max-w-3xl rounded-lg bg-white p-8 shadow-md">
        <h1 className="mb-6 text-center text-4xl font-extrabold text-indigo-700">
          Expungement Intake Form
        </h1>

        <p className="mb-8 text-center text-gray-600">
          Your answers allow us to generate county-specific California
          record-relief paperwork.
        </p>

        <LegalDisclosure
          variant="banner"
          className="mb-8"
        />

        <div className="mb-8">
          <label className="mb-2 block text-sm font-medium">
            Select Your Service
          </label>

          <div className="space-y-2">
            {serviceTypeOptions.map((option) => (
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
                    onChange={(event) =>
                      setServiceType(event.target.value)
                    }
                    className="mt-1"
                  />

                  <span>
                    <span className="block font-medium">
                      {option.label}
                    </span>

                    <span className="block text-sm text-gray-500">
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
        </div>

        <div className="mb-8">
          <label className="mb-2 block text-sm font-medium">
            Select Your State
          </label>

          <p className="mb-2 text-xs text-gray-500">
            We currently serve California only (all 58 counties).
          </p>

          <select
            value={selectedState}
            onChange={(event) =>
              setSelectedState(event.target.value)
            }
            className="w-full rounded-md border px-3 py-2"
          >
            <option value="">Choose a state...</option>

            {Object.keys(stateConfig).map((state) => (
              <option key={state} value={state}>
                {state}
              </option>
            ))}
          </select>

          {config && (
            <div className="mt-4 space-y-1 rounded-md bg-indigo-50 p-4">
              <p className="font-semibold text-indigo-700">
                Estimated Court Filing Fee: ${config.fee}
              </p>

              <p className="text-sm text-gray-700">
                Waiver Available:{" "}
                {config.waiverAvailable ? "Yes" : "No"}
              </p>

              {selectedService && (
                <>
                  <p className="text-sm text-gray-700">
                    Service Fee ({selectedService.label}): $
                    {serviceFee}
                  </p>

                  <p className="mt-1 border-t border-indigo-200 pt-1 font-semibold text-indigo-700">
                    Service Fee Due Now: ${totalDue}
                  </p>
                </>
              )}
            </div>
          )}
        </div>

        <div className="mb-10 space-y-4">
          <h2 className="text-xl font-bold text-gray-800">
            Personal Information
          </h2>

          <input
            type="text"
            placeholder="Full Legal Name"
            value={fullName}
            onChange={(event) =>
              setFullName(event.target.value)
            }
            className="w-full rounded-md border px-3 py-2"
          />

          <div>
            <label
              htmlFor="dob"
              className="mb-1 block text-sm font-medium text-gray-700"
            >
              <span>Date of Birth (DOB)</span>

              <span
                id="dob-format"
                className="block text-xs font-normal text-gray-500"
              >
                Format: MM/DD/YYYY
              </span>
            </label>

            <input
              id="dob"
              name="dob"
              type="date"
              value={dob}
              onChange={(event) =>
                setDob(event.target.value)
              }
              aria-describedby="dob-format"
              className="w-full rounded-md border px-3 py-2"
            />
          </div>

          <input
            type="email"
            placeholder="Email Address"
            value={email}
            onChange={(event) =>
              setEmail(event.target.value)
            }
            className="w-full rounded-md border px-3 py-2"
          />

          <input
            type="tel"
            placeholder="Phone Number"
            value={phone}
            onChange={(event) =>
              setPhone(event.target.value)
            }
            className="w-full rounded-md border px-3 py-2"
          />

          <select
            value={contactMethod}
            onChange={(event) =>
              setContactMethod(event.target.value)
            }
            className="w-full rounded-md border px-3 py-2"
          >
            <option value="">Preferred Contact Method</option>
            <option value="Phone">Phone</option>
            <option value="Email">Email</option>
            <option value="Text">Text</option>
          </select>
        </div>

        {config && (
          <div className="mb-10 space-y-4">
            <h2 className="text-xl font-bold text-gray-800">
              Record Details
            </h2>

            {config.requiresCaseNumber && (
              <input
                type="text"
                placeholder="Case Number"
                value={caseNumber}
                onChange={(event) =>
                  setCaseNumber(event.target.value)
                }
                className="w-full rounded-md border px-3 py-2"
              />
            )}

            {config.requiresCounty && (
              <input
                type="text"
                placeholder="County of Conviction"
                value={county}
                onChange={(event) =>
                  setCounty(event.target.value)
                }
                className="w-full rounded-md border px-3 py-2"
              />
            )}

            <input
              type="number"
              placeholder="Year of Conviction"
              value={year}
              onChange={(event) =>
                setYear(event.target.value)
              }
              className="w-full rounded-md border px-3 py-2"
            />

            <input
              type="text"
              placeholder="Charge"
              value={charge}
              onChange={(event) =>
                setCharge(event.target.value)
              }
              className="w-full rounded-md border px-3 py-2"
            />

            <input
              type="text"
              placeholder="Disposition"
              value={disposition}
              onChange={(event) =>
                setDisposition(event.target.value)
              }
              className="w-full rounded-md border px-3 py-2"
            />
          </div>
        )}

        {config && (
          <div className="mb-10">
            <h2 className="mb-4 text-xl font-bold text-gray-800">
              Eligibility Flags
            </h2>

            {(Object.keys(flags) as (keyof Flags)[]).map((key) => (
              <label
                key={key}
                className="mb-2 flex items-center gap-3"
              >
                <input
                  type="checkbox"
                  checked={flags[key]}
                  onChange={() =>
                    setFlags((previous) => ({
                      ...previous,
                      [key]: !previous[key],
                    }))
                  }
                />

                <span className="capitalize">
                  {key.replace(/([A-Z])/g, " $1")}
                </span>
              </label>
            ))}
          </div>
        )}

        <div className="mb-10">
          <h2 className="mb-4 text-xl font-bold text-gray-800">
            Electronic Signature
          </h2>

          <p className="mb-3 text-sm text-gray-600">
            Sign below using your mouse or finger.
          </p>

          <SignaturePad onChange={setSignature} />
        </div>

        <label className="mb-6 flex items-start gap-3 text-sm text-gray-700">
          <input
            type="checkbox"
            checked={acknowledged}
            onChange={(event) =>
              setAcknowledged(event.target.checked)
            }
            className="mt-1"
          />

          <span>
            I understand that My-Clean-Slate is an automated document
            generation system, not a law firm; that it does not provide
            legal advice; and that no attorney-client relationship is
            created. I have read the{" "}
            <a
              href="/terms"
              className="underline"
              target="_blank"
              rel="noopener noreferrer"
            >
              Terms of Service
            </a>{" "}
            and{" "}
            <a
              href="/privacy"
              className="underline"
              target="_blank"
              rel="noopener noreferrer"
            >
              Privacy Policy
            </a>
            .
          </span>
        </label>

        <button
          onClick={handleSubmit}
          disabled={
            !serviceType ||
            !selectedState ||
            !signature ||
            !acknowledged
          }
          className="w-full rounded-lg bg-green-600 px-6 py-3 font-semibold text-white shadow hover:bg-green-700 disabled:opacity-50"
        >
          Continue to Checkout
        </button>
      </div>
    </main>
  );
}

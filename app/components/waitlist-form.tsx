"use client";

import { useState, type FormEvent } from "react";
import {
  WAITLIST_NOTE_MAX,
  countiesForWaitlistState,
  validateWaitlistSignup,
  type WaitlistFieldErrors,
  type WaitlistState,
} from "../../lib/waitlist";

const controlClass =
  "w-full rounded-lg border border-gray-300 px-3 py-2 text-sm text-gray-900 shadow-sm focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-200";

function formatPhoneInput(value: string): string {
  let digits = value.replace(/\D/g, "");
  if (digits.length >= 11 && digits.startsWith("1")) digits = digits.slice(1);
  digits = digits.slice(0, 10);
  if (digits.length <= 3) return digits ? `(${digits}` : "";
  if (digits.length <= 6) return `(${digits.slice(0, 3)}) ${digits.slice(3)}`;
  return `(${digits.slice(0, 3)}) ${digits.slice(3, 6)}-${digits.slice(6)}`;
}

function FieldError({ id, message }: { id: string; message?: string }) {
  if (!message) return null;
  return (
    <p id={id} className="mt-1 text-sm text-red-700">
      {message}
    </p>
  );
}

export default function WaitlistForm({ state }: { state: WaitlistState }) {
  const counties = countiesForWaitlistState(state);
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [county, setCounty] = useState("");
  const [note, setNote] = useState("");
  const [adult, setAdult] = useState(false);
  const [errors, setErrors] = useState<WaitlistFieldErrors>({});
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [joined, setJoined] = useState(false);

  const inputBorder = (key: string) =>
    errors[key] ? `${controlClass} border-red-500` : controlClass;

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    const parsed = validateWaitlistSignup({
      state,
      fullName,
      email,
      phone,
      county,
      note,
      adult,
    });
    if (!parsed.ok) {
      setErrors(parsed.errors);
      setSubmitError(null);
      return;
    }

    setSubmitting(true);
    setSubmitError(null);
    setErrors({});
    try {
      const response = await fetch("/api/waitlist", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(parsed.value),
      });
      const payload = (await response.json().catch(() => ({}))) as {
        error?: string;
        fields?: WaitlistFieldErrors;
      };
      if (!response.ok) {
        if (payload.fields && typeof payload.fields === "object") {
          setErrors(payload.fields);
        }
        setSubmitError(payload.error ?? "We couldn't save your waitlist signup. Please try again.");
        return;
      }
      setJoined(true);
    } catch {
      setSubmitError("We couldn't save your waitlist signup. Please try again.");
    } finally {
      setSubmitting(false);
    }
  }

  if (joined) {
    return (
      <div
        role="status"
        className="rounded-md border border-green-200 bg-green-50 px-4 py-4 text-sm text-green-950"
      >
        <p className="font-semibold">You are on the {state} waitlist.</p>
        <p className="mt-2">
          Thanks, {fullName.trim().split(/\s+/)[0] || "there"}. We saved your note and will
          email you if document preparation opens in {state}. This is not an intake, and no
          payment is requested.
        </p>
      </div>
    );
  }

  return (
    <form noValidate onSubmit={onSubmit} className="space-y-5">
      <div className="rounded-md border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-950">
        <p className="font-semibold">{state} is coming soon.</p>
        <p className="mt-1">
          We cannot prepare {state} court papers yet. Join the waitlist and we will email you
          if that changes. This form does not start a California intake, check eligibility, or
          ask for payment.
        </p>
      </div>

      <div id="fullName">
        <label htmlFor="waitlist-name" className="mb-1.5 block text-sm font-medium text-gray-800">
          Name *
        </label>
        <input
          id="waitlist-name"
          type="text"
          autoComplete="name"
          value={fullName}
          onChange={(event) => setFullName(event.target.value)}
          aria-invalid={Boolean(errors.fullName)}
          aria-describedby={errors.fullName ? "waitlist-name-error" : undefined}
          className={inputBorder("fullName")}
        />
        <FieldError id="waitlist-name-error" message={errors.fullName} />
      </div>

      <div id="email">
        <label htmlFor="waitlist-email" className="mb-1.5 block text-sm font-medium text-gray-800">
          Email *
        </label>
        <input
          id="waitlist-email"
          type="email"
          autoComplete="email"
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          aria-invalid={Boolean(errors.email)}
          aria-describedby={errors.email ? "waitlist-email-error" : undefined}
          className={inputBorder("email")}
        />
        <FieldError id="waitlist-email-error" message={errors.email} />
      </div>

      <div id="phone">
        <label htmlFor="waitlist-phone" className="mb-1.5 block text-sm font-medium text-gray-800">
          Phone (optional)
        </label>
        <input
          id="waitlist-phone"
          type="tel"
          autoComplete="tel"
          value={phone}
          onChange={(event) => setPhone(formatPhoneInput(event.target.value))}
          aria-invalid={Boolean(errors.phone)}
          aria-describedby={errors.phone ? "waitlist-phone-error" : undefined}
          className={inputBorder("phone")}
        />
        <FieldError id="waitlist-phone-error" message={errors.phone} />
      </div>

      <div id="county">
        <label htmlFor="waitlist-county" className="mb-1.5 block text-sm font-medium text-gray-800">
          County *
        </label>
        <select
          id="waitlist-county"
          value={county}
          onChange={(event) => setCounty(event.target.value)}
          aria-invalid={Boolean(errors.county)}
          aria-describedby={errors.county ? "waitlist-county-error" : undefined}
          className={inputBorder("county")}
        >
          <option value="">Choose a county...</option>
          {counties.map((name) => (
            <option key={name} value={name}>
              {name}
            </option>
          ))}
        </select>
        <FieldError id="waitlist-county-error" message={errors.county} />
      </div>

      <div id="note">
        <label htmlFor="waitlist-note" className="mb-1.5 block text-sm font-medium text-gray-800">
          What&apos;s on your record? (optional)
        </label>
        <p id="waitlist-note-help" className="mb-2 text-xs text-gray-600">
          A short note is enough. Please do not include a Social Security number.
        </p>
        <textarea
          id="waitlist-note"
          rows={4}
          maxLength={WAITLIST_NOTE_MAX}
          value={note}
          onChange={(event) => setNote(event.target.value)}
          aria-invalid={Boolean(errors.note)}
          aria-describedby={errors.note ? "waitlist-note-error" : "waitlist-note-help"}
          className={inputBorder("note")}
        />
        <FieldError id="waitlist-note-error" message={errors.note} />
      </div>

      <div id="adult">
        <label className="flex items-start gap-2 text-sm text-gray-800">
          <input
            id="waitlist-adult"
            type="checkbox"
            checked={adult}
            onChange={(event) => setAdult(event.target.checked)}
            aria-invalid={Boolean(errors.adult)}
            aria-describedby={errors.adult ? "waitlist-adult-error" : undefined}
            className="mt-1"
          />
          <span>I am 18 or older. *</span>
        </label>
        <FieldError id="waitlist-adult-error" message={errors.adult} />
      </div>

      {Object.keys(errors).length > 0 ? (
        <p role="alert" className="text-sm text-red-700">
          Please fix the highlighted fields and try again.
        </p>
      ) : null}

      {submitError ? (
        <p role="alert" className="text-sm text-red-700">
          {submitError}
        </p>
      ) : null}

      <button
        type="submit"
        disabled={submitting}
        aria-busy={submitting}
        className="rounded-xl bg-indigo-800 px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50 sm:px-6 sm:text-base"
      >
        {submitting ? "Saving…" : `Join the ${state} waitlist`}
      </button>
    </form>
  );
}

"use client";

import { FormEvent, useEffect, useState } from "react";

type FounderCase = {
  recordId: string;
  fullName: string;
  email: string;
  county: string;
  caseNumber: string;
  serviceType: string;
  paymentStatus: string;
  eligibilityStatus: string;
  standardFee: number;
  settled: boolean;
  waived: boolean;
};

const DEFAULT_REASON = "Founder comp";

function money(value: number): string {
  return `$${value.toFixed(2)}`;
}

export default function FounderCompPage() {
  const [configured, setConfigured] = useState<boolean | null>(null);
  const [authenticated, setAuthenticated] = useState(false);
  const [secret, setSecret] = useState("");
  const [query, setQuery] = useState("");
  const [reason, setReason] = useState(DEFAULT_REASON);
  const [matches, setMatches] = useState<FounderCase[]>([]);
  const [selected, setSelected] = useState<FounderCase | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    void fetch("/api/founder/session")
      .then(async (response) => {
        const body = (await response.json().catch(() => ({}))) as {
          authenticated?: boolean;
          configured?: boolean;
        };
        if (cancelled) return;
        setConfigured(body.configured !== false && response.status !== 503);
        setAuthenticated(Boolean(body.authenticated));
      })
      .catch(() => {
        if (!cancelled) {
          setConfigured(false);
          setError("Could not check founder sign-in. Please refresh.");
        }
      });
    return () => {
      cancelled = true;
    };
  }, []);

  async function signIn(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const response = await fetch("/api/founder/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ secret: secret.trim() }),
      });
      const body = (await response.json().catch(() => ({}))) as { error?: string };
      if (!response.ok) {
        setError(body.error ?? "Sign-in failed.");
        return;
      }
      setAuthenticated(true);
      setSecret("");
    } catch {
      setError("Network error. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  async function signOut() {
    setBusy(true);
    setError(null);
    try {
      await fetch("/api/founder/logout", { method: "POST" });
    } finally {
      setAuthenticated(false);
      setMatches([]);
      setSelected(null);
      setConfirming(false);
      setNotice(null);
      setBusy(false);
    }
  }

  async function lookup(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    setNotice(null);
    setConfirming(false);
    setSelected(null);
    try {
      const response = await fetch("/api/founder/lookup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ query: query.trim() }),
      });
      const body = (await response.json().catch(() => ({}))) as {
        error?: string;
        matches?: FounderCase[];
      };
      if (!response.ok) {
        setMatches([]);
        setError(body.error ?? "Lookup failed.");
        return;
      }
      const next = body.matches ?? [];
      setMatches(next);
      setSelected(next.length === 1 ? next[0] : null);
    } catch {
      setError("Network error. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  async function compSelected() {
    if (!selected) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const response = await fetch("/api/founder/comp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          recordId: selected.recordId,
          reason: reason.trim() || DEFAULT_REASON,
        }),
      });
      const body = (await response.json().catch(() => ({}))) as {
        error?: string;
        case?: FounderCase | null;
      };
      if (body.case) {
        setSelected(body.case);
        setMatches((current) =>
          current.map((item) => (item.recordId === body.case?.recordId ? body.case! : item))
        );
      }
      if (!response.ok) {
        setConfirming(false);
        setError(body.error ?? "The case could not be comped.");
        return;
      }
      setConfirming(false);
      setNotice("This case is now waived at $0.00. A confirmation email was sent.");
    } catch {
      setError("Network error. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  if (configured === null) {
    return (
      <main className="min-h-screen bg-white px-4 py-10 text-gray-950">
        <p className="text-xl" role="status">
          Loading…
        </p>
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-white px-4 py-10 text-gray-950">
      <div className="mx-auto flex max-w-2xl flex-col gap-8">
        <header className="flex flex-col gap-4">
          <div>
            <h1 className="text-4xl font-extrabold text-gray-950">Founder Comp</h1>
            <p className="mt-3 text-lg leading-7 text-gray-800">
              Waive the CleanSlate service fee for one client. Court filing fees stay separate.
            </p>
          </div>
          {authenticated ? (
            <button
              type="button"
              className="min-h-14 w-full rounded-lg border-2 border-gray-900 bg-white px-6 py-3 text-lg font-semibold text-gray-950 hover:bg-gray-100 disabled:opacity-50 sm:w-auto sm:self-start"
              onClick={() => void signOut()}
              disabled={busy}
            >
              Sign out
            </button>
          ) : null}
        </header>

        {configured === false ? (
          <p role="alert" className="rounded-lg border-2 border-red-800 bg-red-50 px-5 py-4 text-lg text-red-950">
            Founder comp is not configured. Access stays closed until FOUNDER_COMP_SECRET is set.
          </p>
        ) : null}

        {error ? (
          <p role="alert" className="rounded-lg border-2 border-red-800 bg-red-50 px-5 py-4 text-lg text-red-950">
            {error}
          </p>
        ) : null}
        {notice ? (
          <p role="status" className="rounded-lg border-2 border-green-800 bg-green-50 px-5 py-4 text-lg text-green-950">
            {notice}
          </p>
        ) : null}

        {configured && !authenticated ? (
          <form onSubmit={(event) => void signIn(event)} className="flex flex-col gap-5 rounded-xl border-2 border-gray-900 p-6">
            <label htmlFor="founder-secret" className="text-xl font-semibold">
              Founder secret
            </label>
            <input
              id="founder-secret"
              type="password"
              autoComplete="current-password"
              value={secret}
              onChange={(event) => setSecret(event.target.value)}
              className="min-h-14 rounded-lg border-2 border-gray-900 px-4 text-xl"
            />
            <button
              type="submit"
              className="min-h-14 rounded-lg bg-gray-950 px-6 py-3 text-xl font-semibold text-white hover:bg-gray-800 disabled:bg-gray-700 disabled:opacity-100"
              disabled={busy || !secret.trim()}
            >
              {busy ? "Signing in…" : "Sign in"}
            </button>
          </form>
        ) : null}

        {authenticated ? (
          <>
            <form onSubmit={(event) => void lookup(event)} className="flex flex-col gap-5 rounded-xl border-2 border-gray-900 p-6">
              <label htmlFor="founder-query" className="text-xl font-semibold">
                Payment link, intake ID, or client email
              </label>
              <input
                id="founder-query"
                type="text"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                className="min-h-14 rounded-lg border-2 border-gray-900 px-4 text-xl"
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
              />
              <button
                type="submit"
                className="min-h-14 rounded-lg bg-gray-950 px-6 py-3 text-xl font-semibold text-white hover:bg-gray-800 disabled:bg-gray-700 disabled:opacity-100"
                disabled={busy || !query.trim()}
              >
                {busy ? "Looking up…" : "Look up case"}
              </button>
            </form>

            {matches.length > 1 ? (
              <section className="flex flex-col gap-4" aria-label="Matching cases">
                <h2 className="text-2xl font-bold">Choose a case</h2>
                {matches.map((item) => (
                  <button
                    key={item.recordId}
                    type="button"
                    className="min-h-14 rounded-lg border-2 border-gray-900 px-5 py-4 text-left text-lg hover:bg-gray-100"
                    onClick={() => {
                      setSelected(item);
                      setConfirming(false);
                    }}
                  >
                    {item.fullName || "Unnamed client"} · {item.email} · {item.paymentStatus}
                  </button>
                ))}
              </section>
            ) : null}

            {selected ? (
              <section className="flex flex-col gap-5 rounded-xl border-2 border-gray-900 p-6" aria-live="polite">
                <h2 className="text-2xl font-bold">Case summary</h2>
                <dl className="grid grid-cols-1 gap-3 text-lg sm:grid-cols-[minmax(0,180px)_1fr]">
                  <dt className="font-semibold">Client</dt>
                  <dd>{selected.fullName || "Not provided"}</dd>
                  <dt className="font-semibold">Email</dt>
                  <dd>{selected.email || "Not provided"}</dd>
                  <dt className="font-semibold">County</dt>
                  <dd>{selected.county || "Not provided"}</dd>
                  <dt className="font-semibold">Case number</dt>
                  <dd>{selected.caseNumber || "Not provided"}</dd>
                  <dt className="font-semibold">Service</dt>
                  <dd>{selected.serviceType || "Not provided"}</dd>
                  <dt className="font-semibold">Status</dt>
                  <dd>{selected.paymentStatus}</dd>
                  <dt className="font-semibold">Eligibility</dt>
                  <dd>{selected.eligibilityStatus || "Not recorded"}</dd>
                  <dt className="font-semibold">Standard fee</dt>
                  <dd>{money(selected.standardFee)}</dd>
                </dl>

                {selected.settled ? (
                  <p className="rounded-lg border-2 border-amber-800 bg-amber-50 px-5 py-4 text-lg text-amber-950">
                    {selected.waived
                      ? "This case is already comped. It will not be processed again."
                      : "This case is already paid. It will not be processed again."}
                  </p>
                ) : (
                  <>
                    <label htmlFor="founder-reason" className="text-xl font-semibold">
                      Reason (optional)
                    </label>
                    <input
                      id="founder-reason"
                      type="text"
                      value={reason}
                      onChange={(event) => setReason(event.target.value)}
                      className="min-h-14 rounded-lg border-2 border-gray-900 px-4 text-xl"
                    />
                    {confirming ? (
                      <div className="flex flex-col gap-4">
                        <p className="text-lg leading-7">
                          Confirm: waive the {money(selected.standardFee)} service fee for{" "}
                          {selected.fullName || "this client"} and charge $0.00.
                        </p>
                        <button
                          type="button"
                          className="min-h-16 rounded-lg bg-green-800 px-6 py-4 text-xl font-semibold text-white hover:bg-green-900 disabled:opacity-50"
                          disabled={busy}
                          onClick={() => void compSelected()}
                        >
                          {busy ? "Comping…" : "Confirm comp ($0.00)"}
                        </button>
                        <button
                          type="button"
                          className="min-h-14 rounded-lg border-2 border-gray-900 px-6 py-3 text-lg font-semibold hover:bg-gray-100"
                          disabled={busy}
                          onClick={() => setConfirming(false)}
                        >
                          Cancel
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        className="min-h-16 rounded-lg bg-green-800 px-6 py-4 text-xl font-semibold text-white hover:bg-green-900 disabled:opacity-50"
                        disabled={busy}
                        onClick={() => setConfirming(true)}
                      >
                        Comp This Case ($0.00)
                      </button>
                    )}
                  </>
                )}
              </section>
            ) : null}
          </>
        ) : null}
      </div>
    </main>
  );
}

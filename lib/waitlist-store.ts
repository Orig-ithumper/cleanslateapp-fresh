/**
 * Waitlist signups are stored as private JSON in the existing Vercel Blob store.
 * This does not write to the CleanSlate Intake Notion database.
 */

import { randomUUID } from "node:crypto";
import { del, put } from "@vercel/blob";
import { missingBlobConfigNames, blobStoreConfigured } from "./blob-auth.ts";
import { errorSummary } from "./error-summary.ts";
import { isPrivateBlobUrl } from "./uploads.ts";
import type { ValidWaitlistSignup } from "./waitlist.ts";

export type WaitlistStoreSuccess = {
  ok: true;
  id: string;
};

export type WaitlistStoreFailure = {
  ok: false;
  status: number;
  error: string;
};

export type WaitlistStoreResult = WaitlistStoreSuccess | WaitlistStoreFailure;

export type WaitlistPut = (
  pathname: string,
  body: string,
  options: {
    access: "private";
    contentType: string;
    addRandomSuffix: boolean;
  }
) => Promise<{ url: string; pathname: string }>;

export type WaitlistStoreDeps = {
  put?: WaitlistPut;
  del?: (pathname: string) => Promise<unknown>;
  configured?: () => boolean;
  now?: () => Date;
  id?: () => string;
};

const UNAVAILABLE =
  "The waitlist is temporarily unavailable. Please try again later.";

export function waitlistPathname(state: string, id: string): string {
  const folder = state === "Michigan" ? "michigan" : "texas";
  return `waitlist/${folder}/${id}.json`;
}

export async function saveWaitlistSignup(
  signup: ValidWaitlistSignup,
  deps: WaitlistStoreDeps = {}
): Promise<WaitlistStoreResult> {
  const configured = deps.configured ?? blobStoreConfigured;
  if (!configured()) {
    console.error(
      `[waitlist] Missing configuration: ${missingBlobConfigNames().join(", ") || "blob store"}`
    );
    return { ok: false, status: 503, error: UNAVAILABLE };
  }

  const id = (deps.id ?? randomUUID)();
  const pathname = waitlistPathname(signup.state, id);
  const body = JSON.stringify({
    id,
    kind: "waitlist",
    state: signup.state,
    fullName: signup.fullName,
    email: signup.email,
    phone: signup.phone,
    county: signup.county,
    note: signup.note,
    createdAt: (deps.now ?? (() => new Date()))().toISOString(),
  });

  const putObject = deps.put ?? put;
  const deleteObject = deps.del ?? del;

  try {
    const blob = await putObject(pathname, body, {
      access: "private",
      contentType: "application/json; charset=utf-8",
      addRandomSuffix: false,
    });
    if (!isPrivateBlobUrl(blob.url)) {
      try {
        await deleteObject(blob.pathname);
      } catch (err) {
        console.error("[waitlist] Public waitlist file could not be removed", errorSummary(err));
      }
      return {
        ok: false,
        status: 502,
        error: "We couldn't securely save your waitlist signup. Please try again.",
      };
    }
    return { ok: true, id };
  } catch (err) {
    console.error("[waitlist] Save failed", errorSummary(err));
    return { ok: false, status: 502, error: UNAVAILABLE };
  }
}

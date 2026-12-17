import { createHash, randomUUID } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { Client } from "@notionhq/client";
import { del, head, put } from "@vercel/blob";
import { blobStoreConfigured, missingBlobConfigNames, missingEnvNames } from "../../../lib/blob-auth";
import { deleteBlobWithRetry } from "../../../lib/blob-delete";
import Stripe from "stripe";
import { CALIFORNIA, serviceByType } from "../../../lib/catalog";
import {
  VETERAN_DISCOUNT_PROPERTY,
  checkboxIfPresent,
  notionSchemaProperties,
  screenEligibility,
  screeningBlocks,
  screeningNotionProperties,
  type ScreeningResult,
} from "../../../lib/eligibility";
import { filingIntakeId } from "../../../lib/filing-intake-id";
import { filingAnswers, intakeBlocks, type IntakeBlock } from "../../../lib/intake-record";
import {
  decodeSignaturePng,
  validateIntake,
  type ValidIntake,
} from "../../../lib/intake-validation";
import { browserCorsHeaders, isAllowedBrowserOrigin } from "../../../lib/origin";
import { clientAddress, createRateLimiter } from "../../../lib/rate-limit";
import { errorSummary } from "../../../lib/error-summary";
import { httpsServiceBase } from "../../../lib/filing-url";
import { siteOrigin } from "../../../lib/site";
import { protectionPathname, submissionLabel } from "../../../lib/blob-ref";
import {
  MAX_UPLOAD_BYTES,
  isAllowedContentType,
  isPrivateBlobUrl,
  uploadUrlIsPublic,
} from "../../../lib/uploads";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const checkoutLimiter = createRateLimiter(8, 10 * 60 * 1000);

type CheckoutBody = Record<string, unknown>;

type CheckoutResult = {
  status: number;
  body: CheckoutBody;
};

const successCache = new Map<string, CheckoutResult & { expires: number }>();
const inflight = new Map<string, Promise<CheckoutResult>>();
const savedIntakes = new Map<string, { recordId: string; expires: number }>();

function json(req: NextRequest, body: CheckoutBody, status: number) {
  return NextResponse.json(body, {
    status,
    headers: {
      "Cache-Control": "no-store",
      ...browserCorsHeaders(req),
    },
  });
}

function getNotion(): Client {
  const auth = process.env.NOTION_API_KEY;
  if (!auth) throw new Error("NOTION_API_KEY is not configured");
  return new Client({ auth });
}

function getStripe(): Stripe {
  const key = process.env.STRIPE_SECRET_KEY;
  if (!key) throw new Error("STRIPE_SECRET_KEY is not configured");
  return new Stripe(key);
}

function serviceToken(): string | null {
  const primary = process.env.INTAKE_SERVICE_TOKEN?.trim();
  const legacy = process.env.CASE_MASTER_API_TOKEN?.trim();
  if (primary && legacy && primary !== legacy) {
    console.warn(
      "[checkout] INTAKE_SERVICE_TOKEN and CASE_MASTER_API_TOKEN differ; using INTAKE_SERVICE_TOKEN"
    );
  }
  return primary || legacy || null;
}

function cacheKey(intake: ValidIntake): string | null {
  if (!intake.submissionId) return null;
  const {
    signature,
    serverSignature,
    ssn4,
    ssnFull,
    returnToken: _returnToken,
    ...rest
  } = intake;
  const signatureMark = createHash("sha256").update(signature).digest("hex").slice(0, 16);
  const serverMark = serverSignature
    ? createHash("sha256").update(serverSignature).digest("hex").slice(0, 16)
    : "";
  // Hash only. The raw last 4 and the full number must not appear in this string.
  const ssnMark = createHash("sha256")
    .update(`${ssn4 ?? ""}\n${ssnFull ?? ""}`)
    .digest("hex")
    .slice(0, 16);
  return `${intake.submissionId}|${signatureMark}|${serverMark}|${ssnMark}|${JSON.stringify(rest)}`;
}

async function fetchWithTimeout(
  url: string,
  init: RequestInit,
  timeoutMs = 4000
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal, redirect: "manual" });
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Best-effort sync. County routing often returns 422 until real court data
 * is entered on the backend, and that must not block a paid intake.
 * The answers object can contain a Social Security number: the last 4, and
 * for a San Diego case the full 9 digits in `ssn_full`. Log only the error
 * name, code, or status so that value is never written to logs.
 */
async function syncToFilingEngine(params: {
  recordId: string;
  intake: ValidIntake;
  signaturePath: string;
  serverSignaturePath: string;
  screening: ScreeningResult | null;
}): Promise<void> {
  const configuredUrl = process.env.CASE_MASTER_API_URL?.trim() ?? "";
  const token = serviceToken();
  if (!configuredUrl || !token) {
    console.warn(
      "[checkout] CASE_MASTER_API_URL or service token is not configured; skipped filing sync"
    );
    return;
  }
  if (!configuredUrl.startsWith("https://")) {
    console.warn("[checkout] CASE_MASTER_API_URL is not https; skipped filing sync");
    return;
  }
  const baseUrl = httpsServiceBase(configuredUrl);
  if (!baseUrl) {
    console.warn("[checkout] CASE_MASTER_API_URL is not a usable https address; skipped filing sync");
    return;
  }

  const headers = {
    "Content-Type": "application/json",
    "X-Service-Token": token,
  };
  const { intake, recordId, signaturePath, serverSignaturePath, screening } = params;
  const answers = filingAnswers(intake, {
    notionRecordId: recordId,
    signaturePath,
    serverSignaturePath,
    screening,
  });

  let intakeId: string | number | null = null;
  try {
    const res = await fetchWithTimeout(`${baseUrl}/intake/`, {
      method: "POST",
      headers,
      body: JSON.stringify({
        name: intake.fullName,
        email: intake.email,
        phone: intake.phone,
        answers,
      }),
    });
    if (res.status >= 300 && res.status < 400) {
      console.error("[checkout] Refused redirect from filing engine /intake/");
      return;
    }
    if (!res.ok) {
      console.error(`[checkout] Filing engine /intake/ failed (${res.status})`);
      return;
    }
    intakeId = filingIntakeId(await res.json());
    if (intakeId === null) {
      console.error("[checkout] Filing engine /intake/ response had no id");
      return;
    }
  } catch (err) {
    console.error(
      "[checkout] Filing engine /intake/ error:",
      err instanceof Error ? err.name : "unknown"
    );
    return;
  }

  try {
    const res = await fetchWithTimeout(`${baseUrl}/filing/`, {
      method: "POST",
      headers,
      body: JSON.stringify({
        intake_id: intakeId,
        case_type: intake.serviceType,
        county: intake.county,
        court_filing_fee: CALIFORNIA.estimatedCourtFilingFee,
        // The form records that a waiver may be available. It does not ask
        // the client to request one, so this stays false.
        fee_waiver_requested: false,
      }),
    });
    if (!res.ok) {
      console.warn(
        `[checkout] Filing engine /filing/ was not created (${res.status})`
      );
    }
  } catch (err) {
    console.error(
      "[checkout] Filing engine /filing/ error:",
      err instanceof Error ? err.name : "unknown"
    );
  }
}

function richText(value: string) {
  const content = (value.trim() || "Not provided").slice(0, 2000);
  return { rich_text: [{ text: { content } }] };
}

function suggestEligibility(intake: ValidIntake): ScreeningResult | null {
  try {
    return screenEligibility(intake);
  } catch (err) {
    console.error(
      "[checkout] Eligibility screening failed",
      err instanceof Error ? err.name : "unknown"
    );
    return null;
  }
}

function pageBlocks(
  intake: ValidIntake,
  signaturePath: string,
  screening: ScreeningResult | null
): IntakeBlock[] {
  const body = intakeBlocks(intake, signaturePath);
  if (!screening) return body;
  return [...screeningBlocks(screening), ...body];
}

const STAFF_COLUMN_BUDGET_MS = 2500;

function withDeadline<T>(work: Promise<T>, ms: number): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("deadline")), ms);
    work.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error) => {
        clearTimeout(timer);
        reject(error);
      }
    );
  });
}

/**
 * Optional columns are read before the page is created and included in that
 * one write. A slow lookup is abandoned. A rejected column is omitted and
 * the page is created again without it. There is no later update, so a staff
 * edit cannot be overwritten, and checkout is not left waiting on Notion
 * after the page exists.
 */
async function staffColumnsForCreate(
  screening: ScreeningResult | null,
  veteranRequested: boolean
): Promise<ReturnType<typeof screeningNotionProperties>> {
  const dataSourceId = process.env.NOTION_DATA_SOURCE_ID;
  if (!dataSourceId) return {};
  try {
    const source = await withDeadline(
      getNotion().dataSources.retrieve({ data_source_id: dataSourceId }),
      STAFF_COLUMN_BUDGET_MS
    );
    const schema = notionSchemaProperties(source);
    return {
      ...(screening ? screeningNotionProperties(schema, screening) : {}),
      ...checkboxIfPresent(schema, VETERAN_DISCOUNT_PROPERTY, veteranRequested),
    };
  } catch (err) {
    console.error(
      "[checkout] Optional Notion columns were skipped",
      err instanceof Error ? err.name : "unknown"
    );
    return {};
  }
}

function notionRejectedProperty(err: unknown): boolean {
  if (!err || typeof err !== "object") return false;
  const code = (err as { code?: unknown }).code;
  return code === "validation_error";
}

function notionBlock(block: IntakeBlock) {
  const rich_text = [{ type: "text" as const, text: { content: block.text } }];
  if (block.type === "heading_2") {
    return { object: "block" as const, type: "heading_2" as const, heading_2: { rich_text } };
  }
  if (block.type === "bulleted_list_item") {
    return {
      object: "block" as const,
      type: "bulleted_list_item" as const,
      bulleted_list_item: { rich_text },
    };
  }
  return { object: "block" as const, type: "paragraph" as const, paragraph: { rich_text } };
}

async function storedFileProblem(pathname: string): Promise<string | null> {
  try {
    const meta = await head(pathname);
    if (uploadUrlIsPublic(meta.url)) {
      const removed = await deleteBlobWithRetry(pathname, (target) => del(target));
      if (!removed) {
        console.error("[checkout] Public upload is still stored", submissionLabel(pathname));
      }
      return "An uploaded file was not stored privately. Please upload it again.";
    }
    if (!isPrivateBlobUrl(meta.url) || meta.pathname !== pathname) {
      return "An uploaded file was not stored privately. Please upload it again.";
    }
    if (meta.size <= 0 || meta.size > MAX_UPLOAD_BYTES) {
      return "Each file must be 25 MB or smaller.";
    }
    if (!isAllowedContentType(meta.contentType)) {
      return "Use a PDF, JPG, PNG, or DOCX file.";
    }
    return null;
  } catch {
    return "We couldn't find an uploaded file. Please upload it again.";
  }
}

async function createCheckout(intake: ValidIntake): Promise<CheckoutResult> {
  const service = serviceByType(intake.serviceType);
  if (!service || service.fee <= 0) {
    return {
      status: 422,
      body: { error: "That service is not available for payment." },
    };
  }

  const missing = [
    ...missingEnvNames(["NOTION_API_KEY", "NOTION_DATA_SOURCE_ID", "STRIPE_SECRET_KEY"]),
    ...missingBlobConfigNames(),
  ];
  if (missing.length > 0) {
    console.error(`[checkout] Missing configuration: ${missing.join(", ")}`);
    return {
      status: 503,
      body: { error: "Checkout is temporarily unavailable. Please try again later." },
    };
  }

  if (intake.submissionId) {
    const marker = protectionPathname(intake.submissionId);
    if (marker) {
      try {
        await put(marker, intake.submissionId.toLowerCase(), {
          access: "private",
          contentType: "text/plain; charset=utf-8",
          addRandomSuffix: false,
          allowOverwrite: true,
          cacheControlMaxAge: 60,
        });
      } catch (err) {
        console.error(
          "[checkout] Could not mark submission in progress",
          submissionLabel(marker),
          errorSummary(err)
        );
      }
    }
  }

  const signature = decodeSignaturePng(intake.signature);
  if (!signature.ok) {
    return { status: 422, body: { error: signature.message } };
  }
  const serverSignature = decodeSignaturePng(intake.serverSignature);
  if (!serverSignature.ok) {
    return {
      status: 422,
      body: { error: "The mailer's signature image could not be read. Please sign again." },
    };
  }

  const uploads = [
    ...intake.courtDocs,
    ...(intake.governmentId ? [intake.governmentId] : []),
    ...(intake.dd214 ? [intake.dd214] : []),
  ];
  for (const pathname of uploads) {
    const problem = await storedFileProblem(pathname);
    if (problem) return { status: 422, body: { error: problem } };
  }

  const key = cacheKey(intake);
  const saved = key ? savedIntakes.get(key) : undefined;
  if (saved && saved.expires > Date.now()) {
    return openStripeSession(intake, service.fee, saved.recordId);
  }

  const screening = suggestEligibility(intake);
  const staffColumns = await staffColumnsForCreate(screening, intake.veteran === "yes");
  const activeFlags = Object.entries(intake.flags)
    .filter(([, value]) => value)
    .map(([key]) => key)
    .join(", ");

  let signaturePath: string;
  try {
    const signatureKey = intake.submissionId ?? randomUUID();
    const blob = await put(`signatures/${signatureKey}.png`, signature.bytes, {
      access: "private",
      contentType: "image/png",
      addRandomSuffix: true,
    });
    if (!isPrivateBlobUrl(blob.url)) {
      const removed = await deleteBlobWithRetry(blob.pathname, (target) => del(target));
      if (!removed) {
        console.error("[checkout] Public signature is still stored", submissionLabel(blob.pathname));
      }
      return {
        status: 502,
        body: { error: "We couldn't securely save your signature. Please try again." },
      };
    }
    signaturePath = blob.pathname;
  } catch (err) {
    console.error("[checkout] Private signature upload failed", errorSummary(err));
    return {
      status: 502,
      body: { error: "We couldn't securely save your signature. Please try again." },
    };
  }

  let serverSignaturePath: string;
  try {
    const signatureKey = intake.submissionId ?? randomUUID();
    const blob = await put(`signatures/${signatureKey}-server.png`, serverSignature.bytes, {
      access: "private",
      contentType: "image/png",
      addRandomSuffix: true,
    });
    if (!isPrivateBlobUrl(blob.url)) {
      const removedPublic = await deleteBlobWithRetry(blob.pathname, (target) => del(target));
      const removedPetitioner = await deleteBlobWithRetry(signaturePath, (target) => del(target));
      if (!removedPublic) {
        console.error(
          "[checkout] Public mailer signature is still stored",
          submissionLabel(blob.pathname)
        );
      }
      if (!removedPetitioner) {
        console.error(
          "[checkout] Signature blob remains after a failed save",
          submissionLabel(signaturePath)
        );
      }
      return {
        status: 502,
        body: { error: "We couldn't securely save the mailer's signature. Please try again." },
      };
    }
    serverSignaturePath = blob.pathname;
  } catch (err) {
    const removedPetitioner = await deleteBlobWithRetry(signaturePath, (target) => del(target));
    if (!removedPetitioner) {
      console.error(
        "[checkout] Signature blob remains after a failed save",
        submissionLabel(signaturePath)
      );
    }
    console.error("[checkout] Private mailer signature upload failed", errorSummary(err));
    return {
      status: 502,
      body: { error: "We couldn't securely save the mailer's signature. Please try again." },
    };
  }

  const intakeProperties = {
    Name: { title: [{ text: { content: intake.fullName } }] },
    Email: { email: intake.email },
    Phone: { phone_number: intake.phone },
    State: { select: { name: intake.state } },
    DOB: { date: { start: intake.dob } },
    "Case Number": richText(intake.caseNumber),
    County: richText(intake.county),
    Year: richText(intake.year),
    Charge: richText(intake.recordType),
    Disposition: richText(""),
    "Service Type": { select: { name: intake.serviceType } },
    "Service Fee": { number: service.fee },
    "Filing Fee": { number: CALIFORNIA.estimatedCourtFilingFee },
    "Waiver Available": { checkbox: CALIFORNIA.waiverAvailable },
    Flags: { rich_text: [{ text: { content: activeFlags || "None" } }] },
    "Payment Status": { select: { name: "Pending" } },
  };
  const pageChildren = pageBlocks(intake, signaturePath, screening).map(notionBlock);

  let recordId: string;
  try {
    const notion = getNotion();
    const parent = { data_source_id: process.env.NOTION_DATA_SOURCE_ID! };
    try {
      const page = await notion.pages.create({
        parent,
        properties: { ...intakeProperties, ...staffColumns },
        children: pageChildren,
      });
      recordId = page.id;
    } catch (err) {
      if (Object.keys(staffColumns).length === 0 || !notionRejectedProperty(err)) throw err;
      console.error(
        "[checkout] Optional Notion columns were rejected; saving without them",
        errorSummary(err)
      );
      const page = await notion.pages.create({
        parent,
        properties: intakeProperties,
        children: pageChildren,
      });
      recordId = page.id;
    }
  } catch (err) {
    console.error("[checkout] Notion write failed", errorSummary(err));
    const removed = await deleteBlobWithRetry(signaturePath, (target) => del(target));
    const removedServer = await deleteBlobWithRetry(serverSignaturePath, (target) => del(target));
    if (!removed) {
      console.error(
        "[checkout] Signature blob remains after a failed save",
        submissionLabel(signaturePath)
      );
    }
    if (!removedServer) {
      console.error(
        "[checkout] Mailer signature blob remains after a failed save",
        submissionLabel(serverSignaturePath)
      );
    }
    return {
      status: 502,
      body: { error: "We couldn't save your intake. Please try again shortly." },
    };
  }

  if (key) {
    savedIntakes.set(key, { recordId, expires: Date.now() + 15 * 60 * 1000 });
  }

  await syncToFilingEngine({
    recordId,
    intake,
    signaturePath,
    serverSignaturePath,
    screening,
  });
  return openStripeSession(intake, service.fee, recordId);
}

async function openStripeSession(
  intake: ValidIntake,
  fee: number,
  recordId: string
): Promise<CheckoutResult> {
  try {
    const origin = siteOrigin();
    const tokenQuery = intake.returnToken
      ? `&token=${encodeURIComponent(intake.returnToken)}`
      : "";
    const session = await getStripe().checkout.sessions.create({
      mode: "payment",
      payment_method_types: ["card"],
      customer_email: intake.email,
      line_items: [
        {
          price_data: {
            currency: "usd",
            product_data: { name: `${intake.serviceType} Service Fee` },
            // Full service fee. A verified DD214 is refunded later, not discounted here.
            unit_amount: fee * 100,
          },
          quantity: 1,
        },
      ],
      metadata: {
        notionRecordId: recordId,
        serviceType: intake.serviceType,
        ...(intake.submissionId ? { submissionId: intake.submissionId } : {}),
        // Social Security numbers stay out of Stripe. Do not add ssn4 or ssnFull here.
      },
      success_url: `${origin}/confirmation?id=${encodeURIComponent(recordId)}${tokenQuery}`,
      cancel_url: intake.returnToken
        ? `${origin}/checkout?token=${encodeURIComponent(intake.returnToken)}`
        : `${origin}/checkout`,
    });

    if (!session.url) {
      console.error("[checkout] Stripe session had no URL");
      return {
        status: 502,
        body: {
          error: "Your intake was saved, but payment setup failed. Please contact support.",
        },
      };
    }

    return {
      status: 200,
      body: { ok: true, recordId, checkoutUrl: session.url },
    };
  } catch (err) {
    console.error("[checkout] Stripe session creation failed", errorSummary(err));
    return {
      status: 502,
      body: {
        error: "Your intake was saved, but payment setup failed. Please contact support.",
      },
    };
  }
}

export function OPTIONS(req: NextRequest) {
  if (!isAllowedBrowserOrigin(req)) {
    return new NextResponse(null, { status: 403, headers: { Vary: "Origin" } });
  }
  return new NextResponse(null, { status: 204, headers: browserCorsHeaders(req) });
}

export async function POST(req: NextRequest) {
  if (!isAllowedBrowserOrigin(req)) {
    return json(req, { error: "This origin is not allowed." }, 403);
  }

  if (!checkoutLimiter(clientAddress(req.headers))) {
    return json(req, { error: "Too many checkout attempts. Please wait and try again." }, 429);
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return json(req, { error: "Invalid JSON body" }, 400);
  }

  const parsed = validateIntake(body);
  if (!parsed.ok) {
    return json(
      req,
      { error: "Check the form and try again.", fields: parsed.errors },
      422
    );
  }

  const key = cacheKey(parsed.value);
  if (key) {
    const cached = successCache.get(key);
    if (cached && cached.expires > Date.now()) {
      return json(req, cached.body, cached.status);
    }
    const pending = inflight.get(key);
    if (pending) {
      const result = await pending;
      return json(req, result.body, result.status);
    }
  }

  const work = createCheckout(parsed.value);
  if (key) inflight.set(key, work);

  try {
    const result = await work;
    if (key && result.status === 200) {
      successCache.set(key, { ...result, expires: Date.now() + 15 * 60 * 1000 });
    }
    return json(req, result.body, result.status);
  } finally {
    if (key) inflight.delete(key);
  }
}

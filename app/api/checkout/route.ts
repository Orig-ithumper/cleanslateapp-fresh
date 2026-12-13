import { NextRequest, NextResponse } from "next/server";
import { Client } from "@notionhq/client";
import { put } from "@vercel/blob";
import Stripe from "stripe";
import { CALIFORNIA, serviceByType } from "../../../lib/catalog";
import {
  decodeSignaturePng,
  validateIntake,
  type ValidIntake,
} from "../../../lib/intake-validation";
import { browserCorsHeaders, isAllowedBrowserOrigin } from "../../../lib/origin";
import { clientAddress, createRateLimiter } from "../../../lib/rate-limit";
import { siteOrigin } from "../../../lib/site";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const checkoutLimiter = createRateLimiter(8, 10 * 60 * 1000);

type CheckoutBody = Record<string, unknown>;

type CheckoutResult = {
  status: number;
  body: CheckoutBody;
};

const successCache = new Map<string, CheckoutResult & { expires: number }>();
const inflight = new Map<string, Promise<CheckoutResult>>();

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
 * Failures are logged without response bodies, which can echo client PII.
 */
async function syncToFilingEngine(params: {
  recordId: string;
  intake: ValidIntake;
  signaturePath: string;
}): Promise<void> {
  const baseUrl = process.env.CASE_MASTER_API_URL?.replace(/\/+$/, "");
  const token = serviceToken();
  if (!baseUrl || !token) {
    console.warn(
      "[checkout] CASE_MASTER_API_URL or service token is not configured; skipped filing sync"
    );
    return;
  }

  const headers = {
    "Content-Type": "application/json",
    "X-Service-Token": token,
  };
  const { intake, recordId, signaturePath } = params;

  let intakeId: number | null = null;
  try {
    const res = await fetchWithTimeout(`${baseUrl}/intake/`, {
      method: "POST",
      headers,
      body: JSON.stringify({
        name: intake.fullName,
        email: intake.email,
        phone: intake.phone,
        answers: {
          notionRecordId: recordId,
          serviceType: intake.serviceType,
          state: intake.state,
          county: intake.county,
          caseNumber: intake.caseNumber,
          year: intake.year,
          charge: intake.charge,
          disposition: intake.disposition,
          dob: intake.dob,
          contactMethod: intake.contactMethod,
          flags: intake.flags,
          signaturePath,
          submissionId: intake.submissionId,
        },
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
    const created = (await res.json()) as { id?: number };
    if (typeof created.id !== "number") {
      console.error("[checkout] Filing engine /intake/ response had no id");
      return;
    }
    intakeId = created.id;
  } catch (err) {
    console.error("[checkout] Filing engine /intake/ error:", err);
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
    console.error("[checkout] Filing engine /filing/ error:", err);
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

  if (
    !process.env.NOTION_API_KEY ||
    !process.env.NOTION_DATA_SOURCE_ID ||
    !process.env.STRIPE_SECRET_KEY ||
    !process.env.BLOB_READ_WRITE_TOKEN
  ) {
    console.error("[checkout] Missing Notion, Stripe, or Blob configuration");
    return {
      status: 503,
      body: { error: "Checkout is temporarily unavailable. Please try again later." },
    };
  }

  const signature = decodeSignaturePng(intake.signature);
  if (!signature.ok) {
    return { status: 422, body: { error: signature.message } };
  }

  const activeFlags = Object.entries(intake.flags)
    .filter(([, value]) => value)
    .map(([key]) => key)
    .join(", ");

  let recordId: string;
  try {
    const page = await getNotion().pages.create({
      parent: { data_source_id: process.env.NOTION_DATA_SOURCE_ID! },
      properties: {
        Name: { title: [{ text: { content: intake.fullName } }] },
        Email: { email: intake.email },
        Phone: { phone_number: intake.phone },
        State: { select: { name: intake.state } },
        DOB: { date: { start: intake.dob } },
        "Case Number": { rich_text: [{ text: { content: intake.caseNumber } }] },
        County: { rich_text: [{ text: { content: intake.county } }] },
        Year: { rich_text: [{ text: { content: intake.year } }] },
        Charge: { rich_text: [{ text: { content: intake.charge } }] },
        Disposition: {
          rich_text: [{ text: { content: intake.disposition || "Not provided" } }],
        },
        "Service Type": { select: { name: intake.serviceType } },
        "Service Fee": { number: service.fee },
        "Filing Fee": { number: CALIFORNIA.estimatedCourtFilingFee },
        "Waiver Available": { checkbox: CALIFORNIA.waiverAvailable },
        Flags: { rich_text: [{ text: { content: activeFlags || "None" } }] },
        "Payment Status": { select: { name: "Pending" } },
      },
    });
    recordId = page.id;
  } catch (err) {
    console.error("[checkout] Notion write failed", err);
    return {
      status: 502,
      body: { error: "We couldn't save your intake. Please try again shortly." },
    };
  }

  let signaturePath: string;
  try {
    const blob = await put(`signatures/${recordId}.png`, signature.bytes, {
      access: "private",
      contentType: "image/png",
      addRandomSuffix: true,
    });
    signaturePath = blob.pathname;
  } catch (err) {
    console.error("[checkout] Private signature upload failed", err);
    return {
      status: 502,
      body: { error: "We couldn't securely save your signature. Please try again." },
    };
  }

  await syncToFilingEngine({ recordId, intake, signaturePath });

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
            unit_amount: service.fee * 100,
          },
          quantity: 1,
        },
      ],
      metadata: {
        notionRecordId: recordId,
        serviceType: intake.serviceType,
        ...(intake.submissionId ? { submissionId: intake.submissionId } : {}),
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
    console.error("[checkout] Stripe session creation failed", err);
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

  const cacheKey = parsed.value.submissionId
    ? [
        parsed.value.submissionId,
        parsed.value.serviceType,
        parsed.value.email,
        parsed.value.fullName,
        parsed.value.caseNumber,
        parsed.value.county,
        parsed.value.dob,
      ].join("|")
    : null;
  if (cacheKey) {
    const cached = successCache.get(cacheKey);
    if (cached && cached.expires > Date.now()) {
      return json(req, cached.body, cached.status);
    }
    const pending = inflight.get(cacheKey);
    if (pending) {
      const result = await pending;
      return json(req, result.body, result.status);
    }
  }

  const work = createCheckout(parsed.value);
  if (cacheKey) inflight.set(cacheKey, work);

  try {
    const result = await work;
    if (cacheKey && result.status === 200) {
      successCache.set(cacheKey, { ...result, expires: Date.now() + 15 * 60 * 1000 });
    }
    return json(req, result.body, result.status);
  } finally {
    if (cacheKey) inflight.delete(cacheKey);
  }
}

import { NextRequest, NextResponse } from "next/server";
import Stripe from "stripe";
import { serviceByType, serviceFeeCents } from "../../../lib/catalog";
import { errorSummary } from "../../../lib/error-summary";
import {
  notionNeedsAttorneyReview,
  savedIntakeFromNotionPage,
  savedIntakeMayPay,
} from "../../../lib/notion-intake";
import { browserCorsHeaders, isAllowedBrowserOrigin } from "../../../lib/origin";
import { verifyPaymentLinkToken } from "../../../lib/payment-link";
import { paymentStatusIsSettled } from "../../../lib/payment-status";
import { clientAddress, createRateLimiter } from "../../../lib/rate-limit";
import { siteOrigin } from "../../../lib/site";
import { Client } from "@notionhq/client";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const payLimiter = createRateLimiter(12, 10 * 60 * 1000);

function json(req: NextRequest, body: Record<string, unknown>, status: number) {
  return NextResponse.json(body, {
    status,
    headers: {
      "Cache-Control": "no-store",
      ...browserCorsHeaders(req),
    },
  });
}

function getStripe(): Stripe {
  const key = process.env.STRIPE_SECRET_KEY;
  if (!key) throw new Error("STRIPE_SECRET_KEY is not configured");
  return new Stripe(key);
}

async function loadPage(recordId: string) {
  const auth = process.env.NOTION_API_KEY;
  if (!auth) return null;
  const notion = new Client({ auth });
  return notion.pages.retrieve({ page_id: recordId });
}

type PayLookupError = { error: string; status: number };
type PayLookupOk = {
  verified: { recordId: string; exp: number };
  summary: NonNullable<ReturnType<typeof savedIntakeFromNotionPage>>;
  mayPay: boolean;
};

async function summaryForToken(token: string): Promise<PayLookupError | PayLookupOk> {
  const verified = verifyPaymentLinkToken(token);
  if (!verified) {
    return { error: "This payment link is invalid or has expired.", status: 404 };
  }
  if (!process.env.NOTION_API_KEY) {
    return { error: "Payment is temporarily unavailable. Please try again later.", status: 503 };
  }
  try {
    const page = await loadPage(verified.recordId);
    const summary = page ? savedIntakeFromNotionPage(verified.recordId, page) : null;
    if (!page || !summary) {
      return { error: "We couldn't find that intake.", status: 404 };
    }
    return {
      verified,
      summary,
      mayPay: savedIntakeMayPay(summary, notionNeedsAttorneyReview(page)),
    };
  } catch (err) {
    console.error("[pay] Notion lookup failed", errorSummary(err));
    return { error: "We couldn't load this payment page. Please try again later.", status: 502 };
  }
}

export function OPTIONS(req: NextRequest) {
  if (!isAllowedBrowserOrigin(req)) {
    return new NextResponse(null, { status: 403, headers: { Vary: "Origin" } });
  }
  return new NextResponse(null, { status: 204, headers: browserCorsHeaders(req) });
}

export async function GET(req: NextRequest) {
  if (!isAllowedBrowserOrigin(req)) {
    return json(req, { error: "This origin is not allowed." }, 403);
  }
  const token = req.nextUrl.searchParams.get("token") ?? "";
  const loaded = await summaryForToken(token);
  if ("error" in loaded) {
    return json(req, { error: loaded.error }, loaded.status);
  }
  const { summary, mayPay } = loaded;
  const service = serviceByType(summary.serviceType);
  return json(
    req,
    {
      ok: true,
      paid: paymentStatusIsSettled(summary.paymentStatus),
      waived: summary.paymentStatus === "Waived",
      mayPay,
      firstName: summary.fullName.trim().split(/\s+/)[0] || "",
      serviceType: summary.serviceType,
      serviceFee: service?.fee ?? summary.serviceFee,
      filingFee: summary.filingFee,
      county: summary.county,
      caseNumber: summary.caseNumber,
    },
    200
  );
}

export async function POST(req: NextRequest) {
  if (!isAllowedBrowserOrigin(req)) {
    return json(req, { error: "This origin is not allowed." }, 403);
  }
  if (!payLimiter(clientAddress(req.headers))) {
    return json(req, { error: "Too many payment attempts. Please wait and try again." }, 429);
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return json(req, { error: "Invalid JSON body" }, 400);
  }
  const token =
    body && typeof body === "object" && typeof (body as { token?: unknown }).token === "string"
      ? (body as { token: string }).token
      : "";

  const loaded = await summaryForToken(token);
  if ("error" in loaded) {
    return json(req, { error: loaded.error }, loaded.status);
  }
  const { summary, verified, mayPay } = loaded;
  if (paymentStatusIsSettled(summary.paymentStatus)) {
    return json(
      req,
      {
        error:
          summary.paymentStatus === "Waived"
            ? "This intake fee is already waived."
            : "This intake is already paid.",
        paid: true,
        recordId: summary.recordId,
      },
      409
    );
  }
  if (!mayPay) {
    return json(
      req,
      { error: "This intake is not ready for payment. We will contact you after review." },
      403
    );
  }

  const service = serviceByType(summary.serviceType);
  const expectedCents = serviceFeeCents(summary.serviceType);
  if (!service || expectedCents == null || !summary.email) {
    return json(req, { error: "That service is not available for payment." }, 422);
  }
  if (!process.env.STRIPE_SECRET_KEY) {
    console.error("[pay] STRIPE_SECRET_KEY is not configured");
    return json(req, { error: "Payment is temporarily unavailable. Please try again later." }, 503);
  }

  try {
    const origin = siteOrigin();
    const session = await getStripe().checkout.sessions.create({
      mode: "payment",
      payment_method_types: ["card"],
      customer_email: summary.email,
      line_items: [
        {
          price_data: {
            currency: "usd",
            product_data: { name: `${summary.serviceType} Service Fee` },
            unit_amount: expectedCents,
          },
          quantity: 1,
        },
      ],
      metadata: {
        notionRecordId: verified.recordId,
        serviceType: summary.serviceType,
      },
      allow_promotion_codes: true,
      success_url: `${origin}/confirmation?id=${encodeURIComponent(verified.recordId)}`,
      cancel_url: `${origin}/pay?token=${encodeURIComponent(token)}`,
    });
    if (!session.url) {
      console.error("[pay] Stripe session had no URL");
      return json(req, { error: "Payment setup failed. Please try again." }, 502);
    }
    return json(req, { ok: true, checkoutUrl: session.url, recordId: verified.recordId }, 200);
  } catch (err) {
    console.error("[pay] Stripe session creation failed", errorSummary(err));
    return json(req, { error: "Payment setup failed. Please try again." }, 502);
  }
}

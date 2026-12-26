import { NextRequest, NextResponse } from "next/server";
import Stripe from "stripe";
import { Client } from "@notionhq/client";
import { formatUsdFromCents, serviceFeeCents } from "../../../../lib/catalog";
import { paymentConfirmationEmail } from "../../../../lib/email/Payment-Confirmation";
import { errorSummary } from "../../../../lib/error-summary";
import { siteOrigin } from "../../../../lib/site";
import {
  chargedAmountCents,
  checkoutPaymentIsSettled,
  validateCheckoutPayment,
} from "../../../../lib/stripe-checkout";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function json(body: Record<string, unknown>, status = 200) {
  return NextResponse.json(body, {
    status,
    headers: { "Cache-Control": "no-store" },
  });
}

function getStripe(): Stripe | null {
  const key = process.env.STRIPE_SECRET_KEY;
  if (!key) return null;
  return new Stripe(key);
}

function getNotion(): Client | null {
  const auth = process.env.NOTION_API_KEY;
  if (!auth) return null;
  return new Client({ auth });
}

function asRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== "object") return null;
  return value as Record<string, unknown>;
}

function getTitle(property: unknown): string {
  const title = asRecord(property)?.title;
  if (!Array.isArray(title)) return "";
  return title
    .map((item) => {
      const record = asRecord(item);
      const plain = record?.plain_text;
      if (typeof plain === "string") return plain;
      const text = asRecord(record?.text);
      return typeof text?.content === "string" ? text.content : "";
    })
    .join("");
}

function getRichText(property: unknown): string {
  const richText = asRecord(property)?.rich_text;
  if (!Array.isArray(richText)) return "";
  return richText
    .map((item) => {
      const record = asRecord(item);
      const plain = record?.plain_text;
      if (typeof plain === "string") return plain;
      const text = asRecord(record?.text);
      return typeof text?.content === "string" ? text.content : "";
    })
    .join("");
}

function selectName(property: unknown): string {
  const name = asRecord(asRecord(property)?.select)?.name;
  return typeof name === "string" ? name : "";
}

function numberValue(property: unknown): number {
  const value = asRecord(property)?.number;
  return typeof value === "number" ? value : 0;
}

function formatMoney(value: number): string {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
  }).format(value || 0);
}

export async function POST(req: NextRequest) {
  const stripe = getStripe();
  const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET;
  if (!stripe || !webhookSecret) {
    console.error("[stripe-webhook] Stripe is not configured");
    return json({ error: "Webhook is not configured" }, 500);
  }

  const body = await req.text();
  const signature = req.headers.get("stripe-signature");
  if (!signature) {
    return json({ error: "Missing signature" }, 400);
  }

  let event: Stripe.Event;
  try {
    event = stripe.webhooks.constructEvent(body, signature, webhookSecret);
  } catch (err) {
    console.error("[stripe-webhook] Signature verification failed", errorSummary(err));
    return json({ error: "Invalid signature" }, 400);
  }

  if (event.type !== "checkout.session.completed") {
    return json({ received: true });
  }

  const session = event.data.object as Stripe.Checkout.Session;
  if (!checkoutPaymentIsSettled(session.payment_status) || session.mode !== "payment") {
    console.warn(
      `[stripe-webhook] Ignoring session ${session.id} with payment_status=${session.payment_status}`
    );
    return json({ received: true });
  }

  const recordId = session.metadata?.notionRecordId;
  if (!recordId) {
    console.warn("[stripe-webhook] Completed checkout is missing notionRecordId");
    return json({ received: true });
  }

  const serviceType = session.metadata?.serviceType;
  const expected = serviceType ? serviceFeeCents(serviceType) : null;
  const validation =
    expected == null
      ? { ok: false as const, kind: "mismatch" as const, message: "unknown service" }
      : validateCheckoutPayment(session, expected);
  if (!validation.ok) {
    console.error(
      `[stripe-webhook] Amount mismatch for session ${session.id}: expected ${expected} ${serviceType}, received subtotal=${session.amount_subtotal} total=${session.amount_total} discount=${session.total_details?.amount_discount} ${session.currency} (${validation.message})`
    );
    return json({ error: "Payment amount did not match the service fee" }, 500);
  }

  const notion = getNotion();
  if (!notion || !process.env.RESEND_API_KEY) {
    console.error("[stripe-webhook] Notion or Resend is not configured");
    return json({ error: "Webhook processing is not configured" }, 500);
  }

  try {
    const existing = await notion.pages.retrieve({ page_id: recordId });
    const properties = asRecord(asRecord(existing)?.properties) ?? {};
    const alreadyPaid = selectName(properties["Payment Status"]) === "Paid";

    if (!alreadyPaid) {
      await notion.pages.update({
        page_id: recordId,
        properties: {
          "Payment Status": { select: { name: "Paid" } },
        },
      });
    }

    const customerName = getTitle(properties.Name);
    const customerEmail =
      typeof asRecord(properties.Email)?.email === "string"
        ? (asRecord(properties.Email)?.email as string)
        : "";
    if (!customerEmail) {
      throw new Error("Notion record does not contain a customer email");
    }

    const customerFirstName = customerName.trim().split(/\s+/)[0] || "Customer";
    const emailHtml = paymentConfirmationEmail({
      customerFirstName,
      customerName,
      customerEmail,
      orderId: session.id,
      serviceType: selectName(properties["Service Type"]) || serviceType || "Not provided",
      county: getRichText(properties.County) || "Not provided",
      caseNumber: getRichText(properties["Case Number"]) || "Not provided",
      paymentDate: new Date(session.created * 1000).toLocaleDateString("en-US", {
        year: "numeric",
        month: "long",
        day: "numeric",
        timeZone: "America/Los_Angeles",
      }),
      serviceFee: formatUsdFromCents(chargedAmountCents(session)),
      estimatedCourtFilingFee: formatMoney(numberValue(properties["Filing Fee"])),
      siteUrl: siteOrigin(),
    });

    const resendResponse = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
        "Content-Type": "application/json",
        "Idempotency-Key": `payment-confirmation/${session.id}`,
      },
      body: JSON.stringify({
        from: "My-Clean-Slate <payments@notifications.my-clean-slate.com>",
        to: [customerEmail],
        subject: "Payment Confirmed | My-Clean-Slate",
        html: emailHtml,
      }),
    });

    if (!resendResponse.ok) {
      console.error(
        `[stripe-webhook] Resend failed (${resendResponse.status}) for session ${session.id}`
      );
      return json({ error: "Confirmation email failed" }, 500);
    }

    console.log(`[stripe-webhook] Confirmation recorded for session ${session.id}`);
    return json({ received: true });
  } catch (err) {
    console.error("[stripe-webhook] Failed to process completed checkout", errorSummary(err));
    return json({ error: "Webhook processing failed" }, 500);
  }
}

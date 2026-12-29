import { NextRequest, NextResponse } from "next/server";
import Stripe from "stripe";
import { Client } from "@notionhq/client";
import { serviceFeeCents } from "../../../../lib/catalog";
import { errorSummary } from "../../../../lib/error-summary";
import {
  optionalCheckoutAmountProperties,
  savedIntakeFromNotionPage,
} from "../../../../lib/notion-intake";
import { paymentStatusIsSettled } from "../../../../lib/payment-status";
import { sendSettlementConfirmation } from "../../../../lib/payment-settlement";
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
      `[stripe-webhook] Amount mismatch for session ${session.id}: expected ${expected} ${serviceType}, received subtotal=${session.amount_subtotal} total=${session.amount_total} discount=${session.total_details?.amount_discount} tax=${session.total_details?.amount_tax} ${session.currency} (${validation.message})`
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
    const summary = savedIntakeFromNotionPage(recordId, existing);
    if (!summary) {
      throw new Error("Notion record could not be read");
    }
    const alreadySettled = paymentStatusIsSettled(summary.paymentStatus);

    if (!alreadySettled) {
      const amountProperties = optionalCheckoutAmountProperties(existing, {
        taxCents: validation.taxCents,
        chargedCents: chargedAmountCents(session),
      });
      try {
        await notion.pages.update({
          page_id: recordId,
          properties: {
            "Payment Status": { select: { name: "Paid" } },
            ...amountProperties,
          },
        });
      } catch (err) {
        if (Object.keys(amountProperties).length === 0) throw err;
        console.error(
          "[stripe-webhook] Optional tax or amount columns were rejected; marking Paid only",
          errorSummary(err)
        );
        await notion.pages.update({
          page_id: recordId,
          properties: {
            "Payment Status": { select: { name: "Paid" } },
          },
        });
      }
    }

    if (!summary.email) {
      throw new Error("Notion record does not contain a customer email");
    }

    const email = await sendSettlementConfirmation({
      summary: {
        ...summary,
        serviceType: summary.serviceType || serviceType || "Not provided",
      },
      orderId: session.id,
      chargedCents: chargedAmountCents(session),
      paymentDate: new Date(session.created * 1000),
      idempotencyKey: `payment-confirmation/${session.id}`,
    });

    if (!email.ok) {
      console.error(
        `[stripe-webhook] Resend failed for session ${session.id}`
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

import { errorSummary } from "../error-summary.ts";

export const RESEND_FROM =
  "My-Clean-Slate <payments@notifications.my-clean-slate.com>";

export type ResendSendResult =
  | { ok: true }
  | { ok: false; reason: "unconfigured" | "failed" };

export async function sendResendEmail(params: {
  to: string;
  subject: string;
  html: string;
  idempotencyKey: string;
}): Promise<ResendSendResult> {
  const apiKey = process.env.RESEND_API_KEY?.trim();
  if (!apiKey) {
    console.warn("[email] RESEND_API_KEY is not configured; skipped send");
    return { ok: false, reason: "unconfigured" };
  }

  try {
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
        "Idempotency-Key": params.idempotencyKey,
      },
      body: JSON.stringify({
        from: process.env.RESEND_FROM_EMAIL?.trim() || RESEND_FROM,
        to: [params.to],
        subject: params.subject,
        html: params.html,
      }),
    });
    if (!response.ok) {
      console.error(`[email] Resend failed (${response.status})`);
      return { ok: false, reason: "failed" };
    }
    return { ok: true };
  } catch (err) {
    console.error("[email] Resend error", errorSummary(err));
    return { ok: false, reason: "failed" };
  }
}

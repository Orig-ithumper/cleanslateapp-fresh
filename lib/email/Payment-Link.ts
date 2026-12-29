export type PaymentLinkEmailData = {
  customerFirstName: string;
  customerName: string;
  serviceType: string;
  county: string;
  caseNumber: string;
  serviceFee: string;
  estimatedCourtFilingFee: string;
  paymentUrl: string;
  siteUrl: string;
  salesTaxNote?: string | null;
};

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

export function paymentLinkEmail(data: PaymentLinkEmailData): string {
  const customerFirstName = escapeHtml(data.customerFirstName);
  const customerName = escapeHtml(data.customerName);
  const serviceType = escapeHtml(data.serviceType);
  const county = escapeHtml(data.county || "Not provided");
  const caseNumber = escapeHtml(data.caseNumber || "Not provided");
  const serviceFee = escapeHtml(data.serviceFee);
  const estimatedCourtFilingFee = escapeHtml(
    data.estimatedCourtFilingFee || "Not provided"
  );
  const salesTaxNote = data.salesTaxNote ? escapeHtml(data.salesTaxNote) : "";
  const paymentUrl = escapeHtml(data.paymentUrl);
  const siteUrl = escapeHtml(data.siteUrl);

  return `
  <!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Your payment link | My-Clean-Slate</title>
</head>
<body style="margin:0;padding:0;background-color:#F7F9FC;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Arial,sans-serif;">
<table width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:#F7F9FC;padding:32px 16px;">
  <tr>
    <td align="center">
      <table width="600" cellpadding="0" cellspacing="0" border="0" style="max-width:600px;width:100%;background-color:#ffffff;border:1px solid #dde3ea;">
        <tr>
          <td style="background-color:#1A3C5E;padding:28px 32px;text-align:center;">
            <div style="font-size:22px;font-weight:700;color:#ffffff;letter-spacing:1px;margin-bottom:4px;">My-Clean-Slate</div>
            <div style="font-size:11px;color:#4CAF8C;letter-spacing:2px;text-transform:uppercase;font-weight:600;">California Record Relief Document Preparation</div>
          </td>
        </tr>
        <tr>
          <td style="background-color:#4CAF8C;height:4px;font-size:0;line-height:0;">&nbsp;</td>
        </tr>
        <tr>
          <td style="padding:36px 40px 24px;text-align:center;">
            <div style="font-size:28px;font-weight:700;color:#1A3C5E;margin-bottom:8px;">You appear likely eligible</div>
            <div style="font-size:15px;color:#555555;line-height:1.6;">
              Thank you, ${customerFirstName}. We received your intake and your personal payment link is ready.
            </div>
          </td>
        </tr>
        <tr>
          <td style="padding:0 40px 28px;font-size:15px;color:#333333;line-height:1.7;">
            <p style="margin:0 0 16px;">Hi <strong>${customerFirstName}</strong>,</p>
            <p style="margin:0 0 16px;">
              Based on the answers you provided, you appear likely eligible for the
              record-relief paperwork you requested. This screening is not legal advice
              and is not a court decision.
            </p>
            <p style="margin:0 0 16px;">
              Use the personal payment link below when you are ready. After payment,
              Filing Engine v2.0 generates your county-specific packet from the answers
              you submitted.
            </p>
            <p style="margin:0 0 24px;text-align:center;">
              <a href="${paymentUrl}" style="display:inline-block;background-color:#1A3C5E;color:#ffffff;text-decoration:none;padding:12px 22px;border-radius:6px;font-weight:700;">
                Open your payment page
              </a>
            </p>
            <p style="margin:0 0 16px;font-size:13px;color:#555555;">
              If the button does not work, copy and paste this link:<br>
              <a href="${paymentUrl}" style="color:#1A3C5E;word-break:break-all;">${paymentUrl}</a>
            </p>
          </td>
        </tr>
        <tr>
          <td style="padding:0 40px 28px;">
            <table width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:#F0F4F8;border:1px solid #ccd5e0;border-left:4px solid #1A3C5E;">
              <tr>
                <td style="padding:20px 24px 8px;font-size:11px;font-weight:700;color:#1A3C5E;letter-spacing:1.5px;text-transform:uppercase;">Intake summary</td>
              </tr>
              <tr>
                <td style="padding:4px 24px 20px;font-size:14px;color:#222222;line-height:1.7;">
                  <div>Name: ${customerName}</div>
                  <div>Service: ${serviceType}</div>
                  <div>County: ${county}</div>
                  <div>Case number: ${caseNumber}</div>
                  <div>Service fee: <strong>${serviceFee}</strong></div>
                  ${salesTaxNote ? `<div>${salesTaxNote}</div>` : ""}
                </td>
              </tr>
            </table>
          </td>
        </tr>
        <tr>
          <td style="padding:0 40px 28px;">
            <table width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:#FFF8E7;border:1px solid #f0d080;border-left:4px solid #cc7a00;">
              <tr>
                <td style="padding:18px 20px;font-size:13px;color:#555555;line-height:1.6;">
                  Estimated court filing fee: <strong>${estimatedCourtFilingFee}</strong><br><br>
                  This estimated court filing fee is <strong>not included</strong> in the service fee.
                  Court fees are separate and may vary depending on the court and circumstances of the filing.
                </td>
              </tr>
            </table>
          </td>
        </tr>
        <tr>
          <td style="padding:0 40px 28px;">
            <table width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:#F7F9FC;border:1px solid #dde3ea;">
              <tr>
                <td style="padding:18px 20px;font-size:13px;color:#555555;line-height:1.6;">
                  My-Clean-Slate is not a law firm and does not provide legal advice or legal representation.
                  No court result or record-relief outcome is guaranteed.
                </td>
              </tr>
            </table>
          </td>
        </tr>
        <tr>
          <td style="background-color:#1A3C5E;padding:22px 32px;text-align:center;">
            <div style="font-size:10px;color:#9ab0c8;line-height:1.7;">
              My-Clean-Slate LLC is not a law firm and does not provide legal advice or legal representation.
              No attorney-client relationship is created by use of the service.
              <br><br>
              <a href="${siteUrl}/terms" style="color:#4CAF8C;">Terms of Service</a>
              &nbsp; | &nbsp;
              <a href="${siteUrl}/privacy" style="color:#4CAF8C;">Privacy Policy</a>
              <br><br>
              © 2026 My-Clean-Slate LLC. All rights reserved.
            </div>
          </td>
        </tr>
      </table>
    </td>
  </tr>
</table>
<p style="margin:16px 0;color:#666;font-size:13px;text-align:center;">If you do not see this email, check your Junk or Spam folder.</p>
</body>
</html>
  `;
}

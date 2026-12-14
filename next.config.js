/** @type {import('next').NextConfig} */
const isDev = process.env.NODE_ENV !== "production";

const nextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  async headers() {
    const securityHeaders = [
      { key: "X-Content-Type-Options", value: "nosniff" },
      { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
      {
        key: "Permissions-Policy",
        value: "camera=(), microphone=(), geolocation=()",
      },
      {
        key: "Strict-Transport-Security",
        value: "max-age=15552000",
      },
      { key: "X-Frame-Options", value: "DENY" },
      {
        // No third-party scripts are loaded. Stripe hosts are listed so
        // Checkout can open and so Stripe.js can be added without a policy rewrite.
        // vercel.com is the Blob upload API used for private court documents and ID.
        // Next.js inlines its bootstrap script, so 'unsafe-inline' stays.
        key: "Content-Security-Policy",
        value: [
          "default-src 'self'",
          `script-src 'self' 'unsafe-inline' https://js.stripe.com${isDev ? " 'unsafe-eval'" : ""}`,
          "style-src 'self' 'unsafe-inline'",
          "img-src 'self' data: blob: https://*.stripe.com",
          "font-src 'self' https://js.stripe.com",
          "connect-src 'self' https://api.stripe.com https://checkout.stripe.com https://r.stripe.com https://m.stripe.network https://vercel.com",
          "frame-src https://js.stripe.com https://hooks.stripe.com https://checkout.stripe.com",
          "frame-ancestors 'none'",
          "base-uri 'self'",
          "form-action 'self' https://checkout.stripe.com",
          "object-src 'none'",
        ].join("; "),
      },
    ];

    return [
      {
        source: "/:path*",
        headers: securityHeaders,
      },
      {
        source: "/api/:path*",
        headers: [{ key: "Cache-Control", value: "no-store" }],
      },
    ];
  },
};

module.exports = nextConfig;

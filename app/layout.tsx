import type { Metadata } from "next";
import { Inter } from "next/font/google";
import "./globals.css";
import SiteFooter from "./components/site-footer";
import { siteOrigin } from "../lib/site";

const inter = Inter({
  subsets: ["latin"],
  variable: "--font-inter",
});

const description =
  "Start your California expungement, record sealing, felony reduction, or early termination of probation paperwork. Automated document generation system - not a law firm.";

export const metadata: Metadata = {
  metadataBase: new URL(siteOrigin()),
  title: {
    default: "My-Clean-Slate | Expungement & Record Relief Intake",
    template: "%s | My-Clean-Slate",
  },
  description,
  applicationName: "My-Clean-Slate",
  openGraph: {
    title: "My-Clean-Slate | Expungement & Record Relief Intake",
    description,
    url: "/",
    siteName: "My-Clean-Slate",
    type: "website",
    locale: "en_US",
  },
  twitter: {
    card: "summary_large_image",
    title: "My-Clean-Slate | Expungement & Record Relief Intake",
    description,
  },
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body className={inter.variable + " font-sans antialiased bg-gray-50 flex min-h-screen flex-col"}>
        <a
          href="#content"
          className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-50 focus:rounded focus:bg-white focus:px-3 focus:py-2 focus:shadow"
        >
          Skip to content
        </a>
        <div id="content" className="flex-1">{children}</div>
        <SiteFooter />
      </body>
    </html>
  );
}

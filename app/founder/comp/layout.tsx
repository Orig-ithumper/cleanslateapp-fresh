import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Founder Comp",
  robots: { index: false, follow: false },
};

export default function FounderCompLayout({ children }: { children: React.ReactNode }) {
  return children;
}

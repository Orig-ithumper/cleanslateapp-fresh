import type { Metadata } from "next";
import IntakeForm from "./intake-form";

export const metadata: Metadata = {
  alternates: { canonical: "/" },
};

export default function HomePage() {
  return <IntakeForm />;
}

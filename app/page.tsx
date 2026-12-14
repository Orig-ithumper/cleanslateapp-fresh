import type { Metadata } from "next";
import { blobClientUploadMode } from "../lib/blob-auth";
import IntakeForm from "./intake-form";

export const metadata: Metadata = {
  alternates: { canonical: "/" },
};

export default function HomePage() {
  return <IntakeForm blobUploadMode={blobClientUploadMode() ?? "token"} />;
}

"use client";

import { useEffect } from "react";
import { clearIntakeBrowserState, forgetCheckoutSecrets } from "../../lib/intake-browser-store";

export default function ClearIntakeDraft() {
  useEffect(() => {
    try {
      clearIntakeBrowserState(window.sessionStorage);
    } catch {
      forgetCheckoutSecrets();
    }
  }, []);

  return null;
}

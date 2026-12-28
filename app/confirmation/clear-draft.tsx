"use client";

import { useEffect } from "react";
import { clearIntakeBrowserState, forgetCheckoutSecrets } from "../../lib/intake-browser-store";

export default function ClearIntakeDraft() {
  useEffect(() => {
    try {
      let local: Storage | null = null;
      let session: Storage | null = null;
      try {
        local = window.localStorage;
      } catch {
        local = null;
      }
      try {
        session = window.sessionStorage;
      } catch {
        session = null;
      }
      clearIntakeBrowserState(local, session);
    } catch {
      forgetCheckoutSecrets();
    }
  }, []);

  return null;
}

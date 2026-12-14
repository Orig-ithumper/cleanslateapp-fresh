"use client";

import { useEffect } from "react";
import { useSearchParams } from "next/navigation";

export default function ClearIntakeDraft() {
  const params = useSearchParams();

  useEffect(() => {
    const token = params.get("token");
    if (token && /^[0-9a-f-]{36}$/i.test(token)) {
      sessionStorage.removeItem(`intake:${token}`);
      sessionStorage.removeItem("mcs-intake-draft");
    }
  }, [params]);

  return null;
}

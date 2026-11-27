"use client";

// Corporate360's dashboard opens this page to sign someone in to OpsPick for a company (lib/c360.ts).
import { Suspense, useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { startC360 } from "@/lib/c360";
import { SsoMessage } from "../sso-message";

function Start() {
  const params = useSearchParams();
  const [error, setError] = useState<string | null>(null);
  const started = useRef(false);

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    startC360(new URLSearchParams(params.toString()))
      .then(({ url, error: e }) => (url ? window.location.replace(url) : setError(e ?? "Could not start sign-in.")))
      .catch(() => setError("Could not reach OpsPick. Try again."));
  }, [params]);

  return <SsoMessage error={error} waiting="Opening Corporate360…" />;
}

export default function C360StartPage() {
  return (
    <Suspense fallback={<SsoMessage error={null} waiting="Opening Corporate360…" />}>
      <Start />
    </Suspense>
  );
}

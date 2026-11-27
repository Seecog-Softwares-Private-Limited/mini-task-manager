"use client";

// Corporate360 sends the browser back here with a code; the API trades it for an OpsPick sign-in (lib/c360.ts).
import { Suspense, useEffect, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { finishC360 } from "@/lib/c360";
import { setStoredToken } from "@/services/api/client";
import { useTenant } from "@/context/tenant-context";
import { SsoMessage } from "../sso-message";

function Callback() {
  const params = useSearchParams();
  const router = useRouter();
  const { setOrgId } = useTenant();
  const [error, setError] = useState<string | null>(null);
  const done = useRef(false);

  useEffect(() => {
    // The code works once, so trade it once even if React runs this effect twice.
    if (done.current) return;
    done.current = true;
    finishC360(new URLSearchParams(params.toString()))
      .then((result) => {
        if ("error" in result) {
          if (result.cancelled) router.replace("/login");
          else setError(result.error);
          return;
        }
        setStoredToken(result.accessToken);
        // Through the tenant context, so a workspace this browser had open before is replaced everywhere.
        setOrgId(result.organizationId);
        window.dispatchEvent(new CustomEvent("auth:login"));
        router.replace(result.path || "/dashboard");
      })
      .catch(() => setError("Could not reach OpsPick. Try again."));
  }, [params, router, setOrgId]);

  return <SsoMessage error={error} waiting="Signing you in…" />;
}

export default function C360CallbackPage() {
  return (
    <Suspense fallback={<SsoMessage error={null} waiting="Signing you in…" />}>
      <Callback />
    </Suspense>
  );
}

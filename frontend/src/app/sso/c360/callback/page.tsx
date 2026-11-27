"use client";

// Corporate360 sends the browser back here with a code; the API trades it for an OpsPick sign-in (lib/c360.ts).
// The first time a company's owner comes, they may be asked to connect a workspace they already run here.
import { Suspense, useCallback, useEffect, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { chooseC360, corporate360Url, finishC360, type C360Choice, type C360Failure, type C360SignIn } from "@/lib/c360";
import { setStoredToken } from "@/services/api/client";
import { useTenant } from "@/context/tenant-context";
import { SsoMessage } from "../sso-message";
import { ConnectChoice } from "../connect-choice";

function Callback() {
  const params = useSearchParams();
  const router = useRouter();
  const { setOrgId } = useTenant();
  const [error, setError] = useState<string | null>(null);
  const [choice, setChoice] = useState<C360Choice | null>(null);
  const [backUrl, setBackUrl] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const done = useRef(false);

  const signIn = useCallback(
    (result: C360SignIn) => {
      setStoredToken(result.accessToken);
      // Through the tenant context, so a workspace this browser had open before is replaced everywhere.
      setOrgId(result.organizationId);
      window.dispatchEvent(new CustomEvent("auth:login"));
      router.replace(result.path || "/dashboard");
    },
    [router, setOrgId]
  );

  const fail = useCallback((result: C360Failure) => {
    setChoice(null);
    setError(result.error);
    corporate360Url(result.companyId).then(setBackUrl);
  }, []);

  useEffect(() => {
    // The code works once, so trade it once even if React runs this effect twice.
    if (done.current) return;
    done.current = true;
    finishC360(new URLSearchParams(params.toString()))
      .then((result) => {
        if ("error" in result) {
          if (result.cancelled) router.replace("/login");
          else fail(result);
          return;
        }
        if ("needsChoice" in result) {
          setChoice(result);
          corporate360Url(result.company.id).then(setBackUrl);
          return;
        }
        signIn(result);
      })
      .catch(() => fail({ error: "Could not reach OpsPick. Try again." }));
  }, [params, router, signIn, fail]);

  const answer = (a: Parameters<typeof chooseC360>[1]) => {
    if (!choice) return;
    setBusy(true);
    chooseC360(choice, a)
      .then((result) => ("error" in result ? fail(result) : signIn(result)))
      .catch(() => fail({ error: "Could not reach OpsPick. Try again.", companyId: choice.company.id }))
      .finally(() => setBusy(false));
  };

  if (choice && !error) {
    return (
      <ConnectChoice
        choice={choice}
        backUrl={backUrl}
        busy={busy}
        onConnect={(organizationId) => answer({ choice: "connect", organizationId })}
        onCreateNew={() => answer({ choice: "new" })}
      />
    );
  }
  return <SsoMessage error={error} waiting="Signing you in…" backUrl={backUrl} />;
}

export default function C360CallbackPage() {
  return (
    <Suspense fallback={<SsoMessage error={null} waiting="Signing you in…" />}>
      <Callback />
    </Suspense>
  );
}

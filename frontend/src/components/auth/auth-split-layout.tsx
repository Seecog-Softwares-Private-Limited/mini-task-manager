"use client";

import { useCallback, type ReactNode } from "react";
import { usePathname, useRouter } from "next/navigation";
import { AuthBrandPanel } from "@/components/auth/premium-auth-shell";
import { AuthExchangeContext } from "@/components/auth/auth-exchange-context";

export function AuthSplitLayout({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const isSignup = pathname.startsWith("/signup");
  const dataCy = isSignup ? "signup-page" : "login-page";

  const navigateWithExchange = useCallback(
    (href: string) => {
      router.push(href);
    },
    [router]
  );

  return (
    <AuthExchangeContext.Provider value={{ navigateWithExchange }}>
      <div
        className="grid min-h-screen grid-cols-1 bg-background lg:grid-cols-2"
        data-cy={dataCy}
        data-auth-shell
      >
        <aside className="auth-split-brand relative hidden min-h-screen items-center justify-center overflow-hidden border-r border-border/60 px-10 py-12 lg:flex lg:px-14 xl:px-20">
          <div className="auth-ambient-blob pointer-events-none absolute -left-24 top-0 -z-10 h-80 w-80 rounded-full bg-primary/15 blur-3xl" />
          <div className="auth-ambient-blob auth-ambient-blob--alt pointer-events-none absolute -right-20 bottom-0 -z-10 h-72 w-72 rounded-full bg-sky-300/25 blur-3xl [animation-delay:-5s]" />
          <div className="auth-grid pointer-events-none absolute inset-0 -z-10 bg-[linear-gradient(rgba(148,163,184,0.06)_1px,transparent_1px),linear-gradient(90deg,rgba(148,163,184,0.05)_1px,transparent_1px)] bg-[size:42px_42px] [mask-image:radial-gradient(ellipse_at_center,black_55%,transparent_100%)]" />
          <div className="auth-vignette pointer-events-none absolute inset-0 -z-10" />
          <div className="w-full max-w-[26rem]">
            <AuthBrandPanel />
          </div>
        </aside>

        <main className="flex min-h-screen items-center justify-center px-6 py-10 sm:px-10 lg:px-14 xl:px-20">
          <div className="w-full max-w-[400px]">{children}</div>
        </main>
      </div>
    </AuthExchangeContext.Provider>
  );
}

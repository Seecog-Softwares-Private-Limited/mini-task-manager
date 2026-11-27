import { buttonVariants } from "@/components/ui/button";

/** The waiting spinner, or what went wrong, while signing in with Corporate360. */
export function SsoMessage({ error, waiting, backUrl }: { error: string | null; waiting: string; backUrl?: string | null }) {
  if (error) {
    return (
      <div className="flex min-h-screen items-center justify-center p-4">
        <div className="glass-card max-w-md p-8 text-center" role="alert">
          <h1 className="text-xl font-bold text-destructive">Sign-in failed</h1>
          <p className="mt-2 text-sm text-muted-foreground">{error}</p>
          {backUrl && (
            <a href={backUrl} className={buttonVariants({ className: "mt-5 w-full" })}>
              Back to Corporate360
            </a>
          )}
          <a href="/login" className="mt-4 inline-block text-primary hover:underline">
            Back to Sign in
          </a>
        </div>
      </div>
    );
  }
  return (
    <div className="flex min-h-screen items-center justify-center">
      <div className="flex flex-col items-center gap-4">
        <svg className="h-10 w-10 animate-spin text-primary" viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
          <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
        </svg>
        <p className="text-muted-foreground">{waiting}</p>
      </div>
    </div>
  );
}

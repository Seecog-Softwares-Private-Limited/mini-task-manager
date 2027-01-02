"use client";

import * as React from "react";
import { CheckCircle2, Loader2 } from "lucide-react";
import { cn } from "@/lib/utils";

/** How long "Saved" stays on screen. */
const SAVED_MS = 4000;

/** A "saved" flag that turns itself off; saving again restarts the time. */
export function useSavedFlag() {
  const [savedAt, setSavedAt] = React.useState<number | null>(null);

  React.useEffect(() => {
    if (savedAt === null) return;
    const timer = setTimeout(() => setSavedAt(null), SAVED_MS);
    return () => clearTimeout(timer);
  }, [savedAt]);

  const markSaved = React.useCallback(() => setSavedAt(Date.now()), []);
  const clearSaved = React.useCallback(() => setSavedAt(null), []);
  return { saved: savedAt !== null, markSaved, clearSaved };
}

/** "Saving…", then a green tick with "Saved". Phones show only the icon. */
export function SaveStatus({
  saving,
  saved,
  className,
}: {
  saving: boolean;
  saved: boolean;
  className?: string;
}) {
  return (
    <div role="status" className={cn("shrink-0 text-sm font-medium", className)}>
      {saving ? (
        <span className="flex items-center gap-1.5 text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
          <span className="sr-only sm:not-sr-only">Saving…</span>
        </span>
      ) : saved ? (
        <span className="flex items-center gap-1.5 text-emerald-600 duration-200 animate-in fade-in-0 zoom-in-95 dark:text-emerald-400">
          <CheckCircle2 className="h-5 w-5" aria-hidden />
          <span className="sr-only sm:not-sr-only">Saved</span>
        </span>
      ) : null}
    </div>
  );
}

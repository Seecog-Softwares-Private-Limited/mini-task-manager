"use client";

import * as React from "react";
import { Check, Lightbulb, Loader2, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { suggestSubtasks } from "@/services/api/ai.api";
import { parseApiError } from "@/services/api/client";
import { ICON_TILE, ICON_TILE_BUTTON } from "@/lib/icon-tones";
import { cn } from "@/lib/utils";

// Limits of the suggestions API.
const MAX_DESCRIPTION = 10000;
const MAX_EXISTING = 100;
const MAX_EXCLUDED = 40;

interface SubtaskSuggestionsSheetProps {
  taskTitle: string;
  /** Description as it is now, including unsaved edits. */
  taskDescription: string;
  existingTitles: string[];
  disabled?: boolean;
  note?: string;
  /** Rejects when the subtasks could not be saved; the caller reports why. */
  onAdd: (titles: string[]) => Promise<void>;
}

function titleKey(title: string): string {
  return title.toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu, " ").trim();
}

/**
 * Description without its tags. "<" stays encoded because the server strips tags once more
 * before decoding, and would otherwise drop the text after it.
 */
export function descriptionForSuggestions(html: string): string {
  return html
    .replace(/<\/?[a-z!][^>]*>/gi, " ")
    .replace(/</g, "&lt;")
    .replace(/(?:\s|&nbsp;)+/gi, " ")
    .trim()
    .slice(0, MAX_DESCRIPTION);
}

/** Lightbulb button that opens a drawer of AI-suggested subtasks to pick from. */
export function SubtaskSuggestionsSheet({
  taskTitle,
  taskDescription,
  existingTitles,
  disabled,
  note,
  onAdd,
}: SubtaskSuggestionsSheetProps) {
  const [open, setOpen] = React.useState(false);
  const [suggestions, setSuggestions] = React.useState<string[]>([]);
  const [selected, setSelected] = React.useState<ReadonlySet<string>>(new Set());
  const [loading, setLoading] = React.useState(false);
  const [saving, setSaving] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  /** Everything offered for this version of the task, so "More ideas" does not repeat it. */
  const offeredRef = React.useRef<string[]>([]);
  const askedForRef = React.useRef<string | null>(null);
  const requestRef = React.useRef(0);

  const existingKeys = new Set(existingTitles.map(titleKey));
  // Saving puts the new subtasks on the checklist at once; keep showing them until it is done.
  const visible = suggestions.filter((title) => saving || !existingKeys.has(titleKey(title)));
  const chosen = visible.filter((title) => selected.has(title));
  const allChosen = visible.length > 0 && chosen.length === visible.length;

  /** Shows `keep` plus new ideas, or `previous` again if the request fails. */
  const load = async (keep: string[], previous: string[]) => {
    const request = ++requestRef.current;
    setLoading(true);
    setError(null);
    setSuggestions(keep);
    try {
      const result = await suggestSubtasks({
        draft: {
          title: taskTitle.trim().slice(0, 300),
          description: descriptionForSuggestions(taskDescription) || undefined,
          subtasks: existingTitles
            .map((title) => ({ title: title.trim().slice(0, 200) }))
            .filter((item) => item.title)
            .slice(0, MAX_EXISTING),
        },
        ...(offeredRef.current.length ? { excludeTitles: offeredRef.current.slice(-MAX_EXCLUDED) } : {}),
      });
      if (request !== requestRef.current) return;
      const taken = new Set([...keep, ...offeredRef.current].map(titleKey));
      const fresh = result.suggestions.map((item) => item.title).filter((title) => !taken.has(titleKey(title)));
      offeredRef.current = [...offeredRef.current, ...fresh];
      setSuggestions([...keep, ...fresh]);
    } catch (err) {
      if (request !== requestRef.current) return;
      setSuggestions(previous);
      setError(parseApiError(err));
    } finally {
      if (request === requestRef.current) setLoading(false);
    }
  };

  const openSheet = () => {
    setOpen(true);
    // Reopening shows the same list, unless the task changed or there is nothing left to pick.
    const version = `${taskTitle}\n${taskDescription}`;
    const sameTask = askedForRef.current === version;
    if (sameTask && (loading || visible.length > 0)) return;
    if (!sameTask) offeredRef.current = [];
    askedForRef.current = version;
    setSelected(new Set());
    void load([], []);
  };

  const toggle = (title: string) =>
    setSelected((current) => {
      const next = new Set(current);
      if (!next.delete(title)) next.add(title);
      return next;
    });

  const add = async () => {
    if (!chosen.length || saving) return;
    setSaving(true);
    try {
      await onAdd(chosen);
      setSuggestions((current) => current.filter((title) => !chosen.includes(title)));
      setSelected(new Set());
      setOpen(false);
    } catch {
      // Already reported; keep the selection so the user can try again.
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <Button
        type="button"
        variant="ghost"
        size="icon"
        className={cn("h-8 w-8 shrink-0 rounded-lg", ICON_TILE.amber, ICON_TILE_BUTTON.amber)}
        disabled={disabled}
        onClick={openSheet}
        aria-label="Suggest subtasks with AI"
        title="Suggest subtasks with AI"
      >
        <Lightbulb className="h-4 w-4" aria-hidden />
      </Button>
      <Sheet open={open} onOpenChange={(next) => !saving && setOpen(next)}>
        <SheetContent side="right" overlayClassName="bg-slate-950/50" className="flex flex-col gap-0 p-0 sm:max-w-md">
          <div className="flex shrink-0 items-center gap-3.5 border-b bg-gradient-to-r from-amber-500/10 via-amber-500/[0.04] to-transparent py-5 pl-6 pr-14">
            <span
              className={cn("flex h-10 w-10 shrink-0 items-center justify-center rounded-xl", ICON_TILE.amber)}
              aria-hidden
            >
              <Lightbulb className="h-5 w-5" />
            </span>
            <div className="min-w-0">
              <SheetTitle className="leading-snug">Suggested subtasks</SheetTitle>
              <SheetDescription className="mt-0.5 truncate text-xs">For “{taskTitle}”</SheetDescription>
            </div>
          </div>

          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-6 py-5" aria-busy={loading}>
            {visible.length > 0 ? (
              <>
                <div className="mb-3 flex items-center justify-between gap-2 text-xs text-muted-foreground">
                  <span>Pick the ones you want to add.</span>
                  <button
                    type="button"
                    className="shrink-0 rounded font-semibold text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                    disabled={saving}
                    onClick={() => setSelected(new Set(allChosen ? [] : visible))}
                  >
                    {allChosen ? "Clear all" : "Select all"}
                  </button>
                </div>
                <ul className="space-y-2">
                  {visible.map((title) => {
                    const checked = selected.has(title);
                    return (
                      <li key={title}>
                        <button
                          type="button"
                          role="checkbox"
                          aria-checked={checked}
                          disabled={saving}
                          onClick={() => toggle(title)}
                          className={cn(
                            "flex w-full items-start gap-3 rounded-xl border px-3.5 py-3 text-left text-sm leading-snug transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary",
                            checked ? "border-primary/50 bg-primary/[0.07]" : "border-border/70 hover:bg-muted/40"
                          )}
                        >
                          <span
                            className={cn(
                              "mt-px flex h-[18px] w-[18px] shrink-0 items-center justify-center rounded-[6px] border",
                              checked ? "border-primary bg-primary text-primary-foreground" : "border-border bg-background"
                            )}
                            aria-hidden
                          >
                            {checked ? <Check className="h-3 w-3" strokeWidth={3} /> : null}
                          </span>
                          <span className="min-w-0 flex-1 break-words">{title}</span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </>
            ) : null}

            {loading ? (
              <div className={cn("space-y-2", visible.length > 0 && "mt-2")} role="status">
                <p className="pb-1 text-xs text-muted-foreground">Reading the task and planning the steps…</p>
                {[0, 1, 2, 3].map((row) => (
                  <Skeleton key={row} className="h-12 w-full rounded-xl" />
                ))}
              </div>
            ) : error ? (
              <p
                className="mt-3 rounded-xl border border-destructive/30 bg-destructive/5 px-4 py-3 text-sm text-destructive"
                role="alert"
              >
                {error}
              </p>
            ) : visible.length === 0 ? (
              <p className="py-10 text-center text-sm text-muted-foreground">
                No more subtasks to suggest. Adding detail to the description can help.
              </p>
            ) : null}
          </div>

          <div className="shrink-0 border-t px-6 py-4">
            {note ? <p className="mb-3 text-xs text-muted-foreground">{note}</p> : null}
            <div className="flex items-center justify-between gap-2">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="h-10"
                disabled={loading || saving}
                onClick={() => void load(chosen, visible)}
              >
                <RefreshCw className="mr-1.5 h-3.5 w-3.5" aria-hidden />
                {error ? "Try again" : "More ideas"}
              </Button>
              <Button
                type="button"
                size="sm"
                className="h-10 px-4"
                disabled={!chosen.length || saving || disabled}
                onClick={() => void add()}
              >
                {saving ? <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" aria-hidden /> : null}
                {chosen.length === 0
                  ? "Add subtasks"
                  : `Add ${chosen.length} subtask${chosen.length === 1 ? "" : "s"}`}
              </Button>
            </div>
          </div>
        </SheetContent>
      </Sheet>
    </>
  );
}

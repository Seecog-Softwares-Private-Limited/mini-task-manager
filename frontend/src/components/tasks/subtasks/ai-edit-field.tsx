"use client";

import * as React from "react";
import DOMPurify from "dompurify";
import { Loader2, Sparkles, WandSparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useToast } from "@/components/ui/use-toast";
import { editTextWithAi } from "@/services/api/ai.api";
import { parseApiError } from "@/services/api/client";
import { cn } from "@/lib/utils";
import { normalizeDescriptionHtml } from "@/lib/task-description-html";
import { ICON_TILE, ICON_TILE_BUTTON, ICON_TONE } from "@/lib/icon-tones";

const FORMAT_DESCRIPTION_PROMPT =
  "Go through the description properly with proper understanding and then format the content properly in premium manner with emojis";

export interface AiEditFieldHandle {
  /** Runs a ready-made instruction, with the same progress, Undo and errors as a typed one. */
  run: (instruction: string) => void;
}

interface AiEditFieldProps {
  /** Current HTML of the description being edited. */
  value: string;
  onChange: (html: string) => void;
  onBusyChange: (busy: boolean) => void;
  disabled?: boolean;
  className?: string;
  /** Shown beside Undo after an edit. */
  appliedHint?: string;
}

/** The editor can tidy the HTML it is given and report that as a change. It does so at once. */
const EDITOR_TIDY_MS = 1000;

/** One-line prompt that rewrites a description with AI. Give it a `key` per item being edited. */
export const AiEditField = React.forwardRef<AiEditFieldHandle, AiEditFieldProps>(function AiEditField(
  { value, onChange, onBusyChange, disabled, className, appliedHint = "Check it before you save." },
  ref
) {
  const { toast } = useToast();
  const [instruction, setInstruction] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const [previous, setPrevious] = React.useState<string | null>(null);
  const applied = React.useRef({ value: "", at: 0 });
  const mounted = React.useRef(true);

  React.useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      onBusyChange(false);
    };
  }, [onBusyChange]);

  // Undo would also drop anything typed since the AI edit, so stop offering it.
  React.useEffect(() => {
    if (previous === null || value === applied.current.value) return;
    if (Date.now() - applied.current.at < EDITOR_TIDY_MS) applied.current.value = value;
    else setPrevious(null);
  }, [value, previous]);

  const canApply = instruction.trim().length > 0 && !busy && !disabled;

  const runInstruction = async (text: string): Promise<boolean> => {
    if (busy || disabled) return false;
    setBusy(true);
    onBusyChange(true);
    try {
      const html = await editTextWithAi({ text: value, format: "html", instruction: text });
      // The user may have moved to another subtask while waiting.
      if (!mounted.current) return false;
      const edited = DOMPurify.sanitize(html);
      applied.current = { value: edited, at: Date.now() };
      setPrevious(value);
      onChange(edited);
      return true;
    } catch (err) {
      if (!mounted.current) return false;
      toast({ title: "AI edit failed", description: parseApiError(err), variant: "error" });
      return false;
    } finally {
      if (mounted.current) {
        setBusy(false);
        onBusyChange(false);
      }
    }
  };

  const apply = async () => {
    if (canApply && (await runInstruction(instruction.trim()))) setInstruction("");
  };

  React.useImperativeHandle(ref, () => ({ run: (text) => void runInstruction(text) }));

  return (
    <div className="space-y-1">
      <div className="flex items-center gap-2">
        <div className="relative min-w-0 flex-1">
          <Sparkles
            className={cn("pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2", ICON_TONE.violet)}
            aria-hidden
          />
          <Input
            value={instruction}
            onChange={(e) => setInstruction(e.target.value)}
            onKeyDown={(e) => {
              if (e.key !== "Enter" || e.nativeEvent.isComposing) return;
              e.preventDefault();
              void apply();
            }}
            maxLength={1000}
            disabled={disabled || busy}
            aria-label="Ask AI to edit the description"
            placeholder="Ask AI: format as a list, add up the total…"
            className={cn("h-10 pl-9 text-sm", className)}
          />
        </div>
        <Button type="button" size="sm" className="h-10 shrink-0 px-4" disabled={!canApply} onClick={() => void apply()}>
          {busy ? (
            <>
              <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" aria-hidden />
              Working…
            </>
          ) : (
            "Apply"
          )}
        </Button>
      </div>
      {previous !== null && !busy ? (
        <p className="text-xs text-muted-foreground" role="status">
          Description updated. {appliedHint}{" "}
          <button
            type="button"
            className="rounded font-semibold text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
            disabled={disabled}
            onClick={() => {
              onChange(previous);
              setPrevious(null);
            }}
          >
            Undo
          </button>
        </p>
      ) : null}
    </div>
  );
});

interface FormatDescriptionButtonProps {
  /** The AI field that does the work and offers Undo. */
  fieldRef: React.RefObject<AiEditFieldHandle | null>;
  value: string;
  busy: boolean;
  disabled?: boolean;
}

/** Wand icon that formats the whole description in one click. */
export function FormatDescriptionButton({ fieldRef, value, busy, disabled }: FormatDescriptionButtonProps) {
  return (
    <Button
      type="button"
      variant="ghost"
      size="icon"
      className={cn("h-7 w-7 rounded-lg", ICON_TILE.violet, ICON_TILE_BUTTON.violet)}
      disabled={disabled || busy || !normalizeDescriptionHtml(value)}
      onClick={() => fieldRef.current?.run(FORMAT_DESCRIPTION_PROMPT)}
      aria-label="Format description with AI"
      title="Format description with AI"
    >
      {busy ? (
        <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
      ) : (
        <WandSparkles className="h-4 w-4" aria-hidden />
      )}
    </Button>
  );
}

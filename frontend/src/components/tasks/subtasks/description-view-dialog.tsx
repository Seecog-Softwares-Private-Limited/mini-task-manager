"use client";

import * as React from "react";
import { Eye, FileText } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import {
  normalizeDescriptionHtml,
  sanitizeTaskDescriptionHtml,
  taskDescriptionLooksLikeHtml,
} from "@/lib/task-description-html";
import { cn } from "@/lib/utils";
import { ICON_TILE, ICON_TILE_BUTTON } from "@/lib/icon-tones";

const CONTENT_CLASS = cn(
  "break-words text-[15px] leading-[1.75] text-foreground/90",
  "[&>*:first-child]:mt-0 [&>*:last-child]:mb-0 [&_p]:mb-3",
  "[&_ul]:my-3 [&_ul]:list-disc [&_ul]:pl-6 [&_ol]:my-3 [&_ol]:list-decimal [&_ol]:pl-6 [&_li]:my-1 [&_li]:marker:text-primary",
  "[&_h1]:mb-2 [&_h1]:mt-6 [&_h1]:text-xl [&_h1]:font-semibold [&_h2]:mb-2 [&_h2]:mt-6 [&_h2]:text-lg [&_h2]:font-semibold",
  "[&_h3]:mb-2 [&_h3]:mt-5 [&_h3]:text-base [&_h3]:font-semibold [&_h4]:mb-1 [&_h4]:mt-4 [&_h4]:font-semibold",
  "[&_a]:font-medium [&_a]:text-primary [&_a]:underline [&_a]:underline-offset-2",
  "[&_blockquote]:my-3 [&_blockquote]:border-l-2 [&_blockquote]:border-primary/40 [&_blockquote]:pl-4 [&_blockquote]:italic",
  "[&_code]:rounded [&_code]:bg-muted/60 [&_code]:px-1 [&_code]:font-mono [&_code]:text-sm",
  "[&_pre]:my-3 [&_pre]:overflow-x-auto [&_pre]:rounded-lg [&_pre]:bg-muted/60 [&_pre]:p-3",
  "[&_table]:my-3 [&_table]:block [&_table]:max-w-full [&_table]:overflow-x-auto [&_table]:border-collapse [&_table]:text-sm",
  "[&_td]:border [&_td]:px-3 [&_td]:py-2 [&_th]:border [&_th]:bg-muted/50 [&_th]:px-3 [&_th]:py-2 [&_th]:text-left [&_th]:font-semibold",
  "[&_hr]:my-5 [&_img]:my-3 [&_img]:h-auto [&_img]:max-w-full [&_img]:rounded-lg"
);

interface DescriptionViewDialogProps {
  kind?: "Task" | "Subtask";
  title: string;
  /** Description as it is now, including unsaved edits. */
  value: string;
}

/** View icon that opens the full description, read-only, in a large popup. */
export function DescriptionViewDialog({ kind = "Subtask", title, value }: DescriptionViewDialogProps) {
  const [open, setOpen] = React.useState(false);
  const isEmpty = !normalizeDescriptionHtml(value) && !/<img\b/i.test(value);
  const isHtml = taskDescriptionLooksLikeHtml(value);
  const safeHtml = React.useMemo(
    () => (open && isHtml ? sanitizeTaskDescriptionHtml(value, { fullContent: true }) : ""),
    [open, isHtml, value]
  );

  // Following a link in this tab would lose unsaved edits.
  const openLinkInNewTab = (event: React.MouseEvent) => {
    const link = (event.target as HTMLElement).closest("a");
    if (!link?.href) return;
    event.preventDefault();
    window.open(link.href, "_blank", "noopener,noreferrer");
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className={cn("h-7 w-7 rounded-lg", ICON_TILE.sky, ICON_TILE_BUTTON.sky)}
          disabled={isEmpty}
          aria-label="View full description"
          title="View full description"
        >
          <Eye className="h-4 w-4" aria-hidden />
        </Button>
      </DialogTrigger>
      <DialogContent
        data-description-view
        // The slide classes keep the popup centred while it zooms in and out.
        className="flex max-h-[85dvh] w-[calc(100%-2rem)] max-w-3xl flex-col gap-0 overflow-hidden rounded-2xl p-0 data-[state=closed]:slide-out-to-left-1/2 data-[state=closed]:slide-out-to-top-1/2 data-[state=open]:slide-in-from-left-1/2 data-[state=open]:slide-in-from-top-1/2 sm:rounded-2xl"
        overlayClassName="bg-slate-950/60 backdrop-blur-sm"
        closeButtonClassName="right-4 top-5"
      >
        <div className="flex shrink-0 items-center gap-3.5 border-b bg-gradient-to-r from-primary/10 via-primary/[0.04] to-transparent py-5 pl-6 pr-16">
          <span
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary ring-1 ring-primary/20"
            aria-hidden
          >
            <FileText className="h-5 w-5" />
          </span>
          <div className="min-w-0">
            <DialogDescription className="text-xs font-medium">{kind} description</DialogDescription>
            <DialogTitle className="mt-0.5 line-clamp-2 break-words text-lg leading-snug">
              {title.trim() || `Untitled ${kind.toLowerCase()}`}
            </DialogTitle>
          </div>
        </div>
        <div
          className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-6 py-6 focus-visible:outline-none sm:px-8"
          tabIndex={0}
          role="region"
          aria-label="Full description"
        >
          {isHtml ? (
            <div
              className={CONTENT_CLASS}
              onClick={openLinkInNewTab}
              dangerouslySetInnerHTML={{ __html: safeHtml }}
            />
          ) : (
            <p className="whitespace-pre-wrap break-words text-[15px] leading-[1.75] text-foreground/90">{value}</p>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}

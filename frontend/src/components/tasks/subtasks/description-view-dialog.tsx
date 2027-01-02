"use client";

import * as React from "react";
import { CheckCircle2, Eye, FileText, Loader2, Pencil } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import {
  AiEditField,
  FormatDescriptionButton,
  type AiEditFieldHandle,
} from "@/components/tasks/subtasks/ai-edit-field";
import { useTinyMceInDialog } from "@/hooks/use-tinymce-in-dialog";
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

/** How long "Saved" stays in the header. */
const SAVED_MS = 4000;

/** What the popup hands to the editor it shows. */
export interface DescriptionDialogEditorProps {
  value: string;
  onChange: (html: string) => void;
  onReady: (html: string) => void;
  onEscape: () => void;
  disabled: boolean;
}

/** Older descriptions are plain text, whose line breaks the editor would drop. */
function toEditorHtml(value: string): string {
  if (!value.trim() || taskDescriptionLooksLikeHtml(value)) return value;
  const escaped = value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  return `<p>${escaped.replace(/\r?\n/g, "<br>")}</p>`;
}

const hasContent = (html: string) => Boolean(normalizeDescriptionHtml(html)) || /<img\b/i.test(html);

interface DescriptionViewDialogProps {
  kind?: "Task" | "Subtask";
  title: string;
  /** Description as it is now, including unsaved edits. */
  value: string;
  /** Saves an edit. A rejection keeps the popup in edit mode; the caller reports the error. */
  onSave?: (html: string) => Promise<unknown>;
  renderEditor?: (props: DescriptionDialogEditorProps) => React.ReactNode;
  /** Blocks starting an edit, e.g. while AI rewrites the description. */
  editDisabled?: boolean;
  /** Shows the AI prompt and one-click formatting above the editor. */
  canUseAi?: boolean;
  /** Attached files, shown under the description. */
  attachments?: React.ReactNode;
}

/** View icon that opens the full description in a popup (a full page on desktop), where it can also be edited. */
export function DescriptionViewDialog({
  kind = "Subtask",
  title,
  value,
  onSave,
  renderEditor,
  editDisabled = false,
  canUseAi = false,
  attachments,
}: DescriptionViewDialogProps) {
  const [open, setOpen] = React.useState(false);
  const [editing, setEditing] = React.useState(false);
  const [html, setHtml] = React.useState("");
  const [saving, setSaving] = React.useState(false);
  const [saved, setSaved] = React.useState(false);
  const [aiBusy, setAiBusy] = React.useState(false);
  const aiEditRef = React.useRef<AiEditFieldHandle>(null);
  const [discardOpen, setDiscardOpen] = React.useState(false);
  const closeAfterDiscardRef = React.useRef(false);
  const baselineRef = React.useRef("");
  useTinyMceInDialog(open && editing);

  const canEdit = Boolean(onSave && renderEditor);
  const isEmpty = !hasContent(value);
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

  React.useEffect(() => {
    if (!saved) return;
    const timer = setTimeout(() => setSaved(false), SAVED_MS);
    return () => clearTimeout(timer);
  }, [saved]);

  const startEditing = () => {
    setSaved(false);
    const initial = toEditorHtml(value);
    baselineRef.current = initial;
    setHtml(initial);
    setEditing(true);
  };

  const stopEditing = (close: boolean) => {
    setEditing(false);
    if (close) setOpen(false);
  };

  /** Leaves edit mode, asking first if that would lose changes. */
  const requestStopEditing = (close: boolean) => {
    if (saving) return;
    if (html !== baselineRef.current) {
      closeAfterDiscardRef.current = close;
      setDiscardOpen(true);
      return;
    }
    stopEditing(close);
  };
  // There is nothing to go back to when the description is empty.
  const cancelEditing = () => requestStopEditing(isEmpty);

  const handleEscape = () => {
    // Escape closes the editor's own menu, link dialog or color picker first.
    if (document.querySelector(".tox-menu, .tox-dialog, .premium-color-popover")) return;
    cancelEditing();
  };

  const handleOpenChange = (nextOpen: boolean) => {
    if (!nextOpen && editing) {
      requestStopEditing(true);
      return;
    }
    setOpen(nextOpen);
    setSaved(false);
    if (nextOpen && isEmpty && canEdit) startEditing();
  };

  const save = async () => {
    if (!onSave || saving || aiBusy) return;
    if (html === baselineRef.current) {
      stopEditing(isEmpty);
      return;
    }
    const next = hasContent(html) ? html.trim() : "";
    setSaving(true);
    try {
      await onSave(next);
      stopEditing(false);
      setSaved(true);
    } catch {
      // Reported by the caller. Stay in edit mode so nothing typed is lost.
    } finally {
      setSaving(false);
    }
  };

  const triggerLabel = isEmpty && canEdit ? "Add description" : "View full description";

  const editActions = (
    <>
      <Button type="button" variant="ghost" size="sm" disabled={saving} onClick={cancelEditing}>
        Cancel
      </Button>
      <Button
        type="button"
        size="sm"
        className="min-w-[5rem]"
        disabled={saving || aiBusy}
        onClick={() => void save()}
      >
        Save
      </Button>
    </>
  );

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className={cn("h-7 w-7 rounded-lg", ICON_TILE.sky, ICON_TILE_BUTTON.sky)}
          disabled={isEmpty && (!canEdit || editDisabled)}
          aria-label={triggerLabel}
          title={triggerLabel}
        >
          <Eye className="h-4 w-4" aria-hidden />
        </Button>
      </DialogTrigger>
      <DialogContent
        data-description-view
        onInteractOutside={(event) => {
          // A stray click must not end an edit; the editor's menus also render outside the popup.
          const onErrorBanner = (event.target as Element | null)?.closest?.("[data-error-banner]");
          if (editing || onErrorBanner) event.preventDefault();
        }}
        onEscapeKeyDown={(event) => {
          if (!editing) return;
          event.preventDefault();
          handleEscape();
        }}
        // The slide classes keep the popup centred while it zooms in and out.
        className={cn(
          "flex max-h-[85dvh] w-[calc(100%-2rem)] max-w-3xl flex-col gap-0 overflow-hidden rounded-2xl p-0 data-[state=closed]:slide-out-to-left-1/2 data-[state=closed]:slide-out-to-top-1/2 data-[state=open]:slide-in-from-left-1/2 data-[state=open]:slide-in-from-top-1/2 sm:rounded-2xl",
          // On desktop it is a full page, to leave room for writing.
          "lg:left-0 lg:top-0 lg:h-dvh lg:max-h-none lg:w-screen lg:max-w-none lg:translate-x-0 lg:translate-y-0 lg:rounded-none lg:border-0",
          // Makes room for the error banner, which would cover the Save button.
          "lg:[body:has([data-error-banner])_&]:top-[2.875rem] lg:[body:has([data-error-banner])_&]:h-[calc(100dvh-2.875rem)]",
          "lg:data-[state=closed]:slide-out-to-left-0 lg:data-[state=closed]:slide-out-to-top-0 lg:data-[state=open]:slide-in-from-left-0 lg:data-[state=open]:slide-in-from-top-0"
        )}
        overlayClassName="bg-slate-950/60 backdrop-blur-sm"
        closeButtonClassName="right-4 top-5 lg:top-[1.375rem]"
      >
        <div className="flex shrink-0 items-center gap-3.5 border-b bg-gradient-to-r from-primary/10 via-primary/[0.04] to-transparent py-5 pl-6 pr-16 lg:py-4 lg:pl-8">
          <span
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary ring-1 ring-primary/20"
            aria-hidden
          >
            <FileText className="h-5 w-5" />
          </span>
          <div className="min-w-0 flex-1">
            <DialogDescription className="text-xs font-medium">{kind} description</DialogDescription>
            <DialogTitle className="mt-0.5 line-clamp-2 break-words text-lg leading-snug">
              {title.trim() || `Untitled ${kind.toLowerCase()}`}
            </DialogTitle>
          </div>
          <div role="status" className="shrink-0 text-sm font-medium">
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
          {canEdit && !editing ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="shrink-0 gap-1.5"
              disabled={editDisabled}
              onClick={startEditing}
            >
              <Pencil className="h-3.5 w-3.5" aria-hidden />
              Edit
            </Button>
          ) : null}
          {editing ? <div className="hidden shrink-0 items-center gap-2 lg:flex">{editActions}</div> : null}
        </div>
        <div
          className={cn(
            "min-h-0 flex-1 overflow-y-auto overscroll-contain lg:overflow-hidden",
            attachments && "lg:grid lg:grid-cols-[minmax(0,1fr)_25rem]"
          )}
        >
          {editing && renderEditor ? (
            <div className="space-y-4 p-4 sm:p-6 lg:flex lg:h-full lg:min-h-0 lg:flex-col lg:gap-4 lg:space-y-0 lg:overflow-y-auto lg:px-8">
              {canUseAi ? (
                <div className="flex shrink-0 items-start gap-2">
                  <div className="min-w-0 flex-1">
                    <AiEditField
                      ref={aiEditRef}
                      value={html}
                      onChange={setHtml}
                      onBusyChange={setAiBusy}
                      disabled={saving}
                    />
                  </div>
                  <div className="flex h-10 items-center">
                    <FormatDescriptionButton
                      fieldRef={aiEditRef}
                      value={html}
                      busy={aiBusy}
                      disabled={saving}
                    />
                  </div>
                </div>
              ) : null}
              <div className="lg:min-h-[20rem] lg:flex-1">
                {renderEditor({
                  value: html,
                  onChange: setHtml,
                  onReady: (initial) => {
                    baselineRef.current = initial;
                    setHtml(initial);
                  },
                  onEscape: handleEscape,
                  disabled: saving || aiBusy,
                })}
              </div>
            </div>
          ) : (
            <div
              className="px-6 py-6 focus-visible:outline-none sm:px-8 lg:h-full lg:overflow-y-auto lg:px-12 lg:py-10"
              tabIndex={0}
              role="region"
              aria-label="Full description"
            >
              <div className="lg:mx-auto lg:max-w-[54rem]">
                {isEmpty ? (
                  <p className="text-[15px] italic text-muted-foreground">No description yet</p>
                ) : isHtml ? (
                  <div
                    className={CONTENT_CLASS}
                    onClick={openLinkInNewTab}
                    dangerouslySetInnerHTML={{ __html: safeHtml }}
                  />
                ) : (
                  <p className="whitespace-pre-wrap break-words text-[15px] leading-[1.75] text-foreground/90 lg:text-base lg:leading-[1.75]">
                    {value}
                  </p>
                )}
              </div>
            </div>
          )}
          {attachments ? (
            <aside className="mx-4 border-t pb-6 pt-5 sm:mx-6 lg:mx-0 lg:h-full lg:overflow-y-auto lg:border-l lg:border-t-0 lg:bg-muted/20 lg:p-5">
              {attachments}
            </aside>
          ) : null}
        </div>
        {editing ? (
          <div className="flex shrink-0 items-center justify-end gap-2 border-t px-4 py-3 sm:px-6 lg:hidden">
            {editActions}
          </div>
        ) : null}
        <ConfirmDialog
          open={discardOpen}
          onOpenChange={setDiscardOpen}
          title="Discard changes?"
          description="Your edits to this description have not been saved."
          confirmLabel="Discard"
          cancelLabel="Keep editing"
          variant="destructive"
          elevated
          onConfirm={() => stopEditing(closeAfterDiscardRef.current)}
        />
      </DialogContent>
    </Dialog>
  );
}

"use client";

import * as React from "react";
import { Editor } from "@tinymce/tinymce-react";
import type { Editor as TinyMceEditorType } from "tinymce";
import { useTheme } from "next-themes";
import { cn } from "@/lib/utils";
import { useTaskDescriptionImagePaste } from "@/hooks/use-task-description-image-paste";
import { TaskDescriptionImagePreviews } from "@/components/tasks/task-description-image-previews";
import {
  getClipboardImageFile,
  normalizePastedImageFile,
} from "@/lib/task-clipboard-image";
import { registerPremiumColorButton } from "@/lib/tinymce-color-picker";

import type { TaskAttachment } from "@/types/api";

const TINYMCE_VERSION = "7.6.1";
const TINYMCE_SCRIPT = `https://cdn.jsdelivr.net/npm/tinymce@${TINYMCE_VERSION}/tinymce.min.js`;

export interface TaskDescriptionEditorProps {
  value: string;
  onChange: (html: string) => void;
  onCancel: () => void;
  disabled?: boolean;
  className?: string;
  /** When set, pasted screenshots upload as task attachments. */
  taskId?: string | null;
  /** Persisted image attachments shown under Pasted Images when editing. */
  existingImageAttachments?: TaskAttachment[];
  onAttachmentUploaded?: () => void;
  onPasteError?: (message: string) => void;
  /** Taller editor for the description popup, which has its own Save button. */
  inDialog?: boolean;
  /** Called with the content as the editor first renders it, which can differ from `value`. */
  onReady?: (html: string) => void;
}

/**
 * TinyMCE rich-text editor for task descriptions.
 * Loads TinyMCE from jsDelivr; uses GPL license key for open-source use.
 */
export function TaskDescriptionEditor({
  value,
  onChange,
  onCancel,
  disabled,
  className,
  taskId,
  existingImageAttachments = [],
  onAttachmentUploaded,
  onPasteError,
  inDialog = false,
  onReady,
}: TaskDescriptionEditorProps) {
  const { resolvedTheme } = useTheme();
  const isDark = resolvedTheme === "dark";
  const onCancelRef = React.useRef(onCancel);
  onCancelRef.current = onCancel;

  const { items, addPastedFile, removeItem } = useTaskDescriptionImagePaste({
    taskId,
    disabled,
    existingAttachments: existingImageAttachments,
    onUploadSuccess: onAttachmentUploaded,
    onError: onPasteError,
  });

  const handleEditorPaste = React.useCallback(
    (editor: TinyMceEditorType, event: ClipboardEvent) => {
      if (disabled) return;
      const rawFile = getClipboardImageFile(event.clipboardData);
      if (!rawFile) return;

      event.preventDefault();
      event.stopPropagation();

      if (!taskId) {
        onPasteError?.("Save the task before pasting screenshots into the description.");
        return;
      }

      const error = addPastedFile(rawFile);
      if (error) return;

      const file = normalizePastedImageFile(rawFile);
      editor.insertContent(
        `<p><em>Pasted image: ${file.name} (added to attachments)</em></p>`
      );
    },
    [disabled, taskId, addPastedFile, onPasteError]
  );

  const init = React.useMemo(
    () => ({
      height: inDialog ? "42vh" : 300,
      min_height: 220,
      menubar: false,
      statusbar: false,
      branding: false,
      promotion: false,
      resize: true,
      skin: isDark ? "oxide-dark" : "oxide",
      content_css: isDark ? "dark" : "default",
      plugins: "lists link autolink code emoticons",
      toolbar:
        "undo redo | blocks | bold italic underline strikethrough premiumforecolor emoticons | bullist numlist | link unlink | removeformat | code",
      block_formats: "Paragraph=p; Heading 2=h2; Heading 3=h3",
      placeholder: "Add description…",
      link_default_target: "_blank",
      link_rel_list: [
        { title: "No referrer", value: "noreferrer noopener" },
        { title: "No follow", value: "nofollow" },
      ],
      content_style: `
        body {
          font-family: ui-sans-serif, system-ui, sans-serif;
          font-size: 15px;
          line-height: 1.65;
          margin: 12px 14px;
        }
        ${inDialog ? "@media (min-width: 700px) { body { font-size: 16px; line-height: 1.75; max-width: 54rem; margin: 28px auto; padding: 0 32px; } }" : ""}
      `,
      setup(editor: TinyMceEditorType) {
        registerPremiumColorButton(editor);
        editor.on("keydown", (e: KeyboardEvent) => {
          if (e.key === "Escape") {
            e.preventDefault();
            e.stopPropagation();
            onCancelRef.current();
          }
        });
        editor.on("paste", (e: ClipboardEvent) => {
          void handleEditorPaste(editor, e);
        });
      },
    }),
    [isDark, inDialog, handleEditorPaste]
  );

  return (
    <div className={cn("space-y-3", inDialog && "lg:flex lg:h-full lg:flex-col", className)}>
      <div
        className={cn(
          "task-description-editor overflow-hidden rounded-[0.875rem] ring-1 ring-black/[0.06] dark:ring-white/10",
          inDialog &&
            "lg:flex lg:min-h-0 lg:flex-1 lg:flex-col lg:[&_.tox-tinymce]:!h-auto lg:[&_.tox-tinymce]:min-h-0 lg:[&_.tox-tinymce]:flex-1"
        )}
      >
        <Editor
          tinymceScriptSrc={TINYMCE_SCRIPT}
          licenseKey="gpl"
          disabled={disabled}
          value={value}
          onEditorChange={(content) => onChange(content)}
          init={init}
          onInit={(_evt, editor) => {
            onReady?.(editor.getContent());
            window.setTimeout(() => editor.focus(), 0);
          }}
        />
        <p className="border-t border-border/40 bg-muted/20 px-3 py-2 text-[11px] text-muted-foreground/80">
          <kbd className="rounded border border-border/60 bg-background/80 px-1 py-0.5 font-mono text-[10px]">Esc</kbd>{" "}
          to cancel · Paste screenshots with Ctrl+V / ⌘V{inDialog ? null : " · Edits save when you click outside the editor"}
        </p>
      </div>
      <TaskDescriptionImagePreviews items={items} onRemove={removeItem} />
    </div>
  );
}

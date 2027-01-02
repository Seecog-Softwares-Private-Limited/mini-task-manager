"use client";

import * as React from "react";
import { Editor } from "@tinymce/tinymce-react";
import type { Editor as TinyMceEditorType } from "tinymce";
import { useTheme } from "next-themes";
import { cn } from "@/lib/utils";
import { registerPremiumColorButton } from "@/lib/tinymce-color-picker";

const TINYMCE_VERSION = "7.6.1";
const TINYMCE_SCRIPT = `https://cdn.jsdelivr.net/npm/tinymce@${TINYMCE_VERSION}/tinymce.min.js`;

export interface SubtaskDescriptionEditorProps {
  value: string;
  onChange: (html: string) => void;
  disabled?: boolean;
  className?: string;
  /** Raw clipboard paste — caller decides how to handle images (e.g. upload as a subtask attachment). */
  onPaste?: (event: ClipboardEvent) => void;
  /** Roomier editor with headings, for the description popup. */
  large?: boolean;
  /** Called with the content as the editor first renders it, which can differ from `value`. */
  onReady?: (html: string) => void;
  /** Called on Escape while typing in the editor. */
  onEscape?: () => void;
}

/**
 * Compact TinyMCE rich-text editor for subtask descriptions — same toolbar
 * language as the task description editor, sized for the checklist panel.
 */
export function SubtaskDescriptionEditor({
  value,
  onChange,
  disabled,
  className,
  onPaste,
  large = false,
  onReady,
  onEscape,
}: SubtaskDescriptionEditorProps) {
  const { resolvedTheme } = useTheme();
  const isDark = resolvedTheme === "dark";
  const onPasteRef = React.useRef(onPaste);
  onPasteRef.current = onPaste;
  const onEscapeRef = React.useRef(onEscape);
  onEscapeRef.current = onEscape;

  const init = React.useMemo(
    () => ({
      height: large ? "42vh" : 220,
      min_height: 160,
      menubar: false,
      statusbar: false,
      branding: false,
      promotion: false,
      resize: true,
      skin: isDark ? "oxide-dark" : "oxide",
      content_css: isDark ? "dark" : "default",
      plugins: "lists link autolink code emoticons",
      toolbar:
        (large ? "undo redo | blocks | " : "undo redo | ") +
        "bold italic underline strikethrough premiumforecolor emoticons | bullist numlist | link unlink | removeformat | code",
      block_formats: "Paragraph=p; Heading 2=h2; Heading 3=h3",
      placeholder: "Add a description…",
      link_default_target: "_blank",
      link_rel_list: [
        { title: "No referrer", value: "noreferrer noopener" },
        { title: "No follow", value: "nofollow" },
      ],
      content_style: `
        body {
          font-family: ui-sans-serif, system-ui, sans-serif;
          font-size: ${large ? 15 : 14}px;
          line-height: 1.6;
          margin: 10px 12px;
        }
        ${large ? "@media (min-width: 700px) { body { font-size: 16px; line-height: 1.75; max-width: 54rem; margin: 28px auto; padding: 0 32px; } }" : ""}
      `,
      setup(editor: TinyMceEditorType) {
        registerPremiumColorButton(editor);
        editor.on("paste", (e: ClipboardEvent) => {
          onPasteRef.current?.(e);
        });
        editor.on("keydown", (e: KeyboardEvent) => {
          if (e.key !== "Escape" || !onEscapeRef.current) return;
          e.preventDefault();
          onEscapeRef.current();
        });
      },
    }),
    [isDark, large]
  );

  return (
    <div
      className={cn(
        "subtask-description-editor overflow-hidden rounded-xl ring-1 ring-black/[0.06] dark:ring-white/10",
        large && "lg:flex lg:h-full lg:flex-col lg:[&_.tox-tinymce]:!h-auto lg:[&_.tox-tinymce]:min-h-0 lg:[&_.tox-tinymce]:flex-1",
        className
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
          if (large) window.setTimeout(() => editor.focus(), 0);
        }}
      />
    </div>
  );
}

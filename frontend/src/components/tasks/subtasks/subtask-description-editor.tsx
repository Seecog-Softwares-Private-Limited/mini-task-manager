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
}: SubtaskDescriptionEditorProps) {
  const { resolvedTheme } = useTheme();
  const isDark = resolvedTheme === "dark";
  const onPasteRef = React.useRef(onPaste);
  onPasteRef.current = onPaste;

  const init = React.useMemo(
    () => ({
      height: 220,
      min_height: 160,
      menubar: false,
      statusbar: false,
      branding: false,
      promotion: false,
      resize: true,
      skin: isDark ? "oxide-dark" : "oxide",
      content_css: isDark ? "dark" : "default",
      plugins: "lists link autolink code",
      toolbar:
        "undo redo | bold italic underline strikethrough premiumforecolor | bullist numlist | link unlink | removeformat | code",
      block_formats: "Paragraph=p; Heading 2=h2; Heading 3=h3",
      placeholder: "Add a description…",
      link_default_target: "_blank",
      link_rel_list: [
        { title: "No referrer", value: "noreferrer noopener" },
        { title: "No follow", value: "nofollow" },
      ],
      content_style: `
        body {
          font-family: var(--font-geist-sans), var(--font-inter), ui-sans-serif, system-ui, sans-serif;
          font-size: 14px;
          line-height: 1.6;
          margin: 10px 12px;
        }
      `,
      setup(editor: TinyMceEditorType) {
        registerPremiumColorButton(editor);
        editor.on("paste", (e: ClipboardEvent) => {
          onPasteRef.current?.(e);
        });
      },
    }),
    [isDark]
  );

  return (
    <div
      className={cn(
        "subtask-description-editor overflow-hidden rounded-xl ring-1 ring-black/[0.06] dark:ring-white/10",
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
      />
    </div>
  );
}

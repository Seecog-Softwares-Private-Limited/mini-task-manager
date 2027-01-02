"use client";

import * as React from "react";
import { Download, Loader2, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { ICON_TONE } from "@/lib/icon-tones";
import {
  formatFileSize,
  formatAttachmentDisplayName,
} from "@/lib/attachment-file-meta";
import { AttachmentThumbnail } from "@/components/tasks/subtasks/attachment-thumbnail";
import type { AttachmentPreviewTarget } from "@/components/tasks/subtasks/attachment-preview-modal";

export type AttachmentCardItem = {
  id: string;
  fileName: string;
  mimeType?: string;
  fileSize: number;
  status: "pending" | "queued" | "uploading" | "done" | "error";
  error?: string;
  /** Share of the file sent so far (0 to 1) while uploading. */
  progress?: number;
  /** Blob URL for local pending image thumbnails. */
  localPreviewUrl?: string;
  /** Persisted attachment id for download/preview. */
  attachmentId?: string;
};

interface EntityAttachmentCardProps {
  item: AttachmentCardItem;
  /** Which API holds the file. */
  source?: AttachmentPreviewTarget["source"];
  onPreview?: (target: AttachmentPreviewTarget) => void;
  onDownload?: (item: AttachmentCardItem) => void;
  onDelete?: (item: AttachmentCardItem) => void;
  /** When true, only delete is disabled — preview and download stay available. */
  disabled?: boolean;
}

/** Lays tiles out in as many columns as fit. */
export function AttachmentGrid({ children }: { children: React.ReactNode }) {
  return (
    <div className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,10rem),1fr))] gap-3">
      {children}
    </div>
  );
}

/** A tile with a picture of what is in the file. Clicking the picture opens the file. */
export function EntityAttachmentCard({
  item,
  source,
  onPreview,
  onDownload,
  onDelete,
  disabled,
}: EntityAttachmentCardProps) {
  const displayName = formatAttachmentDisplayName(item.fileName, { mimeType: item.mimeType });
  const uploading = item.status === "uploading";
  const progress = uploading ? item.progress : undefined;
  const percent = progress === undefined ? 0 : Math.floor(progress * 100);
  const sentBytes = Math.round(item.fileSize * (progress ?? 0));
  const target: AttachmentPreviewTarget = {
    id: item.attachmentId ?? (item.status === "done" ? item.id : undefined),
    fileName: item.fileName,
    mimeType: item.mimeType,
    localPreviewUrl: item.localPreviewUrl,
    source,
  };

  return (
    <div
      className={cn(
        "flex min-w-0 flex-col overflow-hidden rounded-xl border border-border/60 bg-background/80 shadow-sm transition-shadow hover:shadow-md",
        item.status === "error" && "border-destructive/40 bg-destructive/5"
      )}
    >
      <div className="relative aspect-[4/3] border-b border-border/50 bg-muted/40">
        <AttachmentThumbnail target={target} fileSize={item.fileSize} />
        {uploading ? (
          <div className="absolute inset-0 flex items-center justify-center bg-background/60">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-background px-2.5 py-1 text-[11px] font-medium text-primary shadow-sm">
              <Loader2 className="h-3 w-3 animate-spin" />
              {progress === undefined ? "Uploading…" : percent < 100 ? `${percent}%` : "Finishing…"}
            </span>
          </div>
        ) : onPreview ? (
          <button
            type="button"
            className="absolute inset-0 outline-none transition-colors hover:bg-black/5 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary"
            onClick={() => onPreview(target)}
            aria-label={`Preview ${displayName}`}
          />
        ) : null}
      </div>
      {progress !== undefined ? (
        <div
          role="progressbar"
          aria-label={`Uploading ${displayName}`}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={percent}
          className="h-1 bg-primary/15"
        >
          <div
            className="h-full bg-primary transition-[width] duration-300 ease-out"
            style={{ width: `${percent}%` }}
          />
        </div>
      ) : null}
      <div className="px-2.5 pb-1.5 pt-2">
        <p className="truncate text-xs font-medium text-foreground" title={displayName}>
          {displayName}
        </p>
        <div className="flex min-h-7 items-center gap-0.5">
          <p className="min-w-0 flex-1 truncate text-[11px] text-muted-foreground">
            {item.status === "error" ? (
              <span className="text-destructive" title={item.error}>
                {item.error ?? "Failed"}
              </span>
            ) : progress !== undefined ? (
              `${sentBytes > 0 ? formatFileSize(sentBytes) : "0 KB"} of ${formatFileSize(item.fileSize)}`
            ) : (
              <>
                {formatFileSize(item.fileSize)}
                {item.status === "queued" ? " · Saves with task" : null}
                {item.status === "pending" ? " · Pending" : null}
              </>
            )}
          </p>
          {onDownload ? (
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="h-7 w-7 shrink-0"
              disabled={item.status !== "done"}
              onClick={() => onDownload(item)}
              aria-label={`Download ${displayName}`}
            >
              <Download className={cn("h-3.5 w-3.5", ICON_TONE.emerald)} />
            </Button>
          ) : null}
          {onDelete ? (
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="h-7 w-7 shrink-0"
              disabled={disabled || uploading}
              onClick={() => onDelete(item)}
              aria-label={`Delete ${displayName}`}
            >
              <Trash2 className={cn("h-3.5 w-3.5", ICON_TONE.rose)} />
            </Button>
          ) : null}
        </div>
      </div>
    </div>
  );
}

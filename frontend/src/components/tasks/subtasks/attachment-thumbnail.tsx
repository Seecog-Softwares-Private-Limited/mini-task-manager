"use client";

import * as React from "react";
import DOMPurify from "dompurify";
import { Play } from "lucide-react";
import { ICON_TONE } from "@/lib/icon-tones";
import { cn } from "@/lib/utils";
import {
  getAttachmentFileIcon,
  isImageMime,
  isPdfMime,
  isTextPreviewMime,
  isVideoMime,
} from "@/lib/attachment-file-meta";
import { isOfficeDocumentPreviewable } from "@/lib/attachment-document-preview";
import { drawPdfFirstPage } from "@/lib/pdf-thumbnail";
import {
  fetchAttachmentLink,
  tryFetchRenderedOfficePreview,
  type AttachmentPreviewTarget,
} from "@/components/tasks/subtasks/attachment-preview-modal";

/** Bigger documents are slow to convert, so their tile shows an icon. */
const MAX_OFFICE_BYTES = 5 * 1024 * 1024;
const TEXT_BYTES = 1500;

type Kind = "image" | "video" | "pdf" | "text" | "office" | "icon";

function kindOf({ mimeType, fileName, localPreviewUrl }: AttachmentPreviewTarget, size: number): Kind {
  if (isImageMime(mimeType, fileName)) return "image";
  if (isVideoMime(mimeType, fileName)) return "video";
  if (isPdfMime(mimeType, fileName)) return "pdf";
  if (isTextPreviewMime(mimeType, fileName)) return "text";
  // The server turns documents into a preview, so one that is not uploaded yet has none.
  if (!localPreviewUrl && size <= MAX_OFFICE_BYTES && isOfficeDocumentPreviewable(mimeType, fileName)) {
    return "office";
  }
  return "icon";
}

function formatDuration(seconds: number): string {
  const total = Math.round(seconds);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = String(total % 60).padStart(2, "0");
  return h ? `${h}:${String(m).padStart(2, "0")}:${s}` : `${m}:${s}`;
}

async function readStart(url: string, signal: AbortSignal): Promise<string> {
  const res = await fetch(url, { headers: { Range: `bytes=0-${TEXT_BYTES - 1}` }, signal });
  if (!res.ok) throw new Error(`Could not read the file (${res.status})`);
  return (await res.blob()).slice(0, TEXT_BYTES).text();
}

interface AttachmentThumbnailProps {
  target: AttachmentPreviewTarget;
  fileSize: number;
}

/** What is inside a file, as the picture on its tile. Falls back to an icon for its type. */
export function AttachmentThumbnail({ target, fileSize }: AttachmentThumbnailProps) {
  const { id, fileName, mimeType, localPreviewUrl, source } = target;
  const kind = kindOf(target, fileSize);
  const { Icon, label } = getAttachmentFileIcon(mimeType, fileName);
  const rootRef = React.useRef<HTMLDivElement>(null);
  const canvasRef = React.useRef<HTMLCanvasElement>(null);
  const [visible, setVisible] = React.useState(false);
  const [ready, setReady] = React.useState(false);
  const [brokenImage, setBrokenImage] = React.useState<string>();
  const [videoUrl, setVideoUrl] = React.useState<string>();
  const [duration, setDuration] = React.useState<number>();
  const [text, setText] = React.useState<string>();
  const [html, setHtml] = React.useState<string>();

  // Files further down the page are left alone until they are scrolled to.
  React.useEffect(() => {
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry?.isIntersecting) setVisible(true);
      },
      { rootMargin: "200px" }
    );
    observer.observe(rootRef.current!);
    return () => observer.disconnect();
  }, []);

  React.useEffect(() => {
    setReady(false);
    setVideoUrl(undefined);
    if (!visible || kind === "image" || kind === "icon") return;
    const abort = new AbortController();
    const { signal } = abort;
    const file = { id, fileName, mimeType, localPreviewUrl, source };

    void (async () => {
      if (kind === "office") {
        const content = await tryFetchRenderedOfficePreview(file);
        if (signal.aborted || !content) return;
        // No links or ids: this is a picture of the page, not the page.
        setHtml(DOMPurify.sanitize(content, { FORBID_ATTR: ["href", "id"] }));
        setReady(true);
        return;
      }
      const url = await fetchAttachmentLink(file);
      signal.throwIfAborted();
      if (kind === "video") {
        // Safari shows a frame only when asked for a time after the start.
        setVideoUrl(`${url}#t=0.5`);
        return;
      }
      if (kind === "text") setText(await readStart(url, signal));
      else await drawPdfFirstPage(url, canvasRef.current!, 480, signal);
      if (!signal.aborted) setReady(true);
    })().catch(() => {
      /* The icon stays. */
    });
    return () => abort.abort();
  }, [visible, kind, id, fileName, mimeType, localPreviewUrl, source]);

  const shown = ready ? "opacity-100" : "opacity-0";

  return (
    <div ref={rootRef} className="absolute inset-0 overflow-hidden" aria-hidden>
      <div className="absolute inset-0 flex flex-col items-center justify-center gap-1.5">
        <Icon className={cn("h-8 w-8", ICON_TONE.indigo)} />
        <span className="text-[10px] font-medium text-muted-foreground">{label}</span>
      </div>
      {kind === "image" && localPreviewUrl && localPreviewUrl !== brokenImage ? (
        <img
          src={localPreviewUrl}
          alt=""
          onError={() => setBrokenImage(localPreviewUrl)}
          className="absolute inset-0 h-full w-full bg-muted object-cover"
        />
      ) : null}
      {kind === "video" && videoUrl ? (
        <div className={cn("absolute inset-0 bg-black transition-opacity", shown)}>
          <video
            src={videoUrl}
            muted
            playsInline
            preload="metadata"
            tabIndex={-1}
            className="h-full w-full object-cover"
            onLoadedMetadata={(e) => setDuration(e.currentTarget.duration)}
            onLoadedData={(e) => setReady(e.currentTarget.videoWidth > 0)}
            onError={() => setReady(false)}
          />
          <span className="absolute inset-0 m-auto flex h-10 w-10 items-center justify-center rounded-full bg-black/55 text-white">
            <Play className="ml-0.5 h-5 w-5 fill-current" />
          </span>
          {duration && Number.isFinite(duration) ? (
            <span className="absolute bottom-1.5 right-1.5 rounded bg-black/70 px-1.5 py-0.5 text-[10px] font-medium tabular-nums text-white">
              {formatDuration(duration)}
            </span>
          ) : null}
        </div>
      ) : null}
      {kind === "pdf" ? (
        <canvas
          ref={canvasRef}
          className={cn("absolute inset-x-0 top-0 h-auto w-full bg-white transition-opacity", shown)}
        />
      ) : null}
      {kind === "text" && text !== undefined ? (
        <pre className="absolute inset-0 overflow-hidden whitespace-pre-wrap break-words bg-white p-2.5 text-left font-mono text-[8px] leading-[1.5] text-slate-700">
          {text}
        </pre>
      ) : null}
      {kind === "office" && html ? (
        <div
          className="pointer-events-none absolute left-0 top-0 h-[250%] w-[250%] origin-top-left scale-[0.4] overflow-hidden bg-white p-5 text-left text-sm text-slate-900 [&_table]:border-collapse [&_td]:border [&_td]:border-slate-200 [&_td]:px-2 [&_td]:py-1 [&_th]:border [&_th]:border-slate-200 [&_th]:bg-slate-50 [&_th]:px-2 [&_th]:py-1 [&_p]:mb-2"
          dangerouslySetInnerHTML={{ __html: html }}
        />
      ) : null}
    </div>
  );
}

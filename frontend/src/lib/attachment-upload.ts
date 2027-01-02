import type { AxiosProgressEvent } from "axios";
import { formatFileSize } from "@/lib/attachment-file-meta";

/** The server refuses larger files; matches MAX_ATTACHMENT_BYTES in the API. */
export const MAX_ATTACHMENT_BYTES = 500 * 1024 * 1024;

/** Share of the file sent so far, from 0 to 1. */
export type UploadProgressHandler = (fraction: number) => void;

export function toAxiosUploadProgress(onProgress?: UploadProgressHandler) {
  if (!onProgress) return undefined;
  return (event: AxiosProgressEvent) => {
    if (event.total) onProgress(Math.min(1, event.loaded / event.total));
  };
}

/** Splits off files the server would refuse, with a message naming them. */
export function splitOversizedFiles(files: File[]): { accepted: File[]; message: string | null } {
  const accepted = files.filter((file) => file.size <= MAX_ATTACHMENT_BYTES);
  const tooLarge = files.filter((file) => file.size > MAX_ATTACHMENT_BYTES);
  if (!tooLarge.length) return { accepted, message: null };
  const names = tooLarge.map((file) => `${file.name} (${formatFileSize(file.size)})`).join(", ");
  return {
    accepted,
    message: `${names}. The limit is ${MAX_ATTACHMENT_BYTES / (1024 * 1024)} MB per file.`,
  };
}

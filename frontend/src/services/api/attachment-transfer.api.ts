import { config } from "@/config/env";
import { toAxiosUploadProgress, type UploadProgressHandler } from "@/lib/attachment-upload";
import { apiClient } from "@/services/api/client";

/** Above this, ask the server first rather than upload for minutes and be refused. */
const CHECK_FIRST_BYTES = 5 * 1024 * 1024;

/** Posts a form holding one file. Leaving the page asks first, as that would stop the upload. */
export async function postAttachment<T>(
  url: string,
  form: FormData,
  file: File,
  onProgress?: UploadProgressHandler
): Promise<T> {
  // A listener of its own per upload, so that one finishing does not end the warning for others.
  const warn = (event: BeforeUnloadEvent) => event.preventDefault();
  window.addEventListener("beforeunload", warn);
  try {
    if (file.size > CHECK_FIRST_BYTES) {
      await apiClient.post("/attachments/check-upload", { fileSize: file.size });
    }
    const { data } = await apiClient.post<T>(url, form, {
      onUploadProgress: toAxiosUploadProgress(onProgress),
    });
    return data;
  } finally {
    window.removeEventListener("beforeunload", warn);
  }
}

/** A link the browser can open by itself for a few hours. `base` is the attachment's API path. */
export async function fetchFileLink(base: string): Promise<string> {
  const { data } = await apiClient.get<{ path: string }>(`${base}/link`);
  return `${config.apiBaseUrl}${data.path}`;
}

/** Hands the download to the browser, which shows its progress and saves big files straight to disk. */
export async function downloadFile(base: string, fileName: string): Promise<void> {
  const a = document.createElement("a");
  a.href = `${await fetchFileLink(base)}?download=1`;
  a.download = fileName || "download";
  a.click();
}

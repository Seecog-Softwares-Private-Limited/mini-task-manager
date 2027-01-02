type PdfJs = typeof import("pdfjs-dist");

/** Decoders for scanned pages, which pdf.js asks for by name when a page needs one. */
const DECODERS: Record<string, () => URL> = {
  "jbig2.wasm": () => new URL("pdfjs-dist/wasm/jbig2.wasm", import.meta.url),
  "openjpeg.wasm": () => new URL("pdfjs-dist/wasm/openjpeg.wasm", import.meta.url),
  "qcms_bg.wasm": () => new URL("pdfjs-dist/wasm/qcms_bg.wasm", import.meta.url),
};

class DecoderFactory {
  async fetch({ filename }: { kind: string; filename: string }): Promise<Uint8Array> {
    const url = DECODERS[filename]?.();
    if (!url) throw new Error(`No ${filename}`);
    const res = await fetch(url);
    if (!res.ok) throw new Error(`Could not load ${filename}`);
    return new Uint8Array(await res.arrayBuffer());
  }
}

let pdfJs: Promise<PdfJs> | undefined;

/** Loaded on first use: most pages never show a PDF. */
function loadPdfJs(): Promise<PdfJs> {
  pdfJs ??= import("pdfjs-dist/legacy/build/pdf.mjs").then(
    (lib: PdfJs) => {
      lib.GlobalWorkerOptions.workerSrc = new URL(
        "pdfjs-dist/legacy/build/pdf.worker.min.mjs",
        import.meta.url
      ).toString();
      return lib;
    },
    (err) => {
      pdfJs = undefined;
      throw err;
    }
  );
  return pdfJs;
}

/** Draws the first page, `width` pixels wide. Reads only the parts of the file that it needs. */
export async function drawPdfFirstPage(
  url: string,
  canvas: HTMLCanvasElement,
  width: number,
  signal: AbortSignal
): Promise<void> {
  const lib = await loadPdfJs();
  signal.throwIfAborted();
  const task = lib.getDocument({
    url,
    disableAutoFetch: true,
    disableStream: true,
    BinaryDataFactory: DecoderFactory,
    useWorkerFetch: false,
  });
  const stop = () => void task.destroy();
  signal.addEventListener("abort", stop);
  try {
    const page = await (await task.promise).getPage(1);
    signal.throwIfAborted();
    const viewport = page.getViewport({ scale: width / page.getViewport({ scale: 1 }).width });
    canvas.width = Math.ceil(viewport.width);
    canvas.height = Math.ceil(viewport.height);
    await page.render({ canvas, viewport }).promise;
  } finally {
    signal.removeEventListener("abort", stop);
    stop();
  }
}

export type Draft = { title: string; body: string; selected: boolean };
export function splitPage(text: string, title: string, page: number) {
  const result: Draft[] = [];
  let remaining = text
    .replace(/[ \t]+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  while (remaining) {
    let cut = remaining.length;
    if (cut > 800) {
      const part = remaining.slice(0, 800);
      cut =
        Math.max(
          part.lastIndexOf(". "),
          part.lastIndexOf("\n"),
          part.lastIndexOf("। "),
        ) + 1;
      if (cut < 300) cut = part.lastIndexOf(" ") + 1 || 800;
    }
    const body = remaining.slice(0, cut).trim();
    result.push({
      title:
        title.slice(0, 115) +
        " · p. " +
        page +
        (result.length ? " · " + (result.length + 1) : ""),
      body,
      selected: true,
    });
    remaining = remaining.slice(cut).trimStart();
    if (result.length > 40)
      throw Error("Too much text. Choose a smaller page range.");
  }
  return result;
}
export async function extract(
  bytes: ArrayBuffer,
  ext: string,
  title: string,
  from: number,
  to: number,
  update: (s: string) => void,
  ocr = false,
) {
  const cards: Draft[] = [];
  const skipped: number[] = [];
  function append(text: string, n: number) {
    const part = splitPage(text, title, n);
    if (!part.length) skipped.push(n);
    cards.push(...part);
    if (cards.length > 40)
      throw Error(
        "More than 40 cards. Choose fewer pages or split the document.",
      );
  }
  if (ext === "pdf") {
    const pdf = await import("pdfjs-dist");
    pdf.GlobalWorkerOptions.workerSrc = "/vendor/pdf.worker.min.mjs";
    const task = pdf.getDocument({
      data: new Uint8Array(bytes),
      useWasm: false,
      disableFontFace: true,
    });
    let worker: import("tesseract.js").Worker | undefined;
    try {
      const doc = await task.promise;
      if (from > doc.numPages)
        throw Error(
          "This document has " +
            doc.numPages +
            " pages. Choose an earlier start.",
        );
      for (let n = from; n <= Math.min(to, doc.numPages); n++) {
        update("Reading page " + n + " of " + Math.min(to, doc.numPages));
        const page = await doc.getPage(n);
        const content = await page.getTextContent();
        let text = content.items
          .map((i) => ("str" in i ? i.str + (i.hasEOL ? "\n" : " ") : ""))
          .join("");
        if (ocr && !text.trim()) {
          update("Reading scanned page " + n + " on this device…");
          if (!worker) {
            const { createWorker, OEM } = await import("tesseract.js");
            worker = await createWorker("eng", OEM.LSTM_ONLY, {
              workerBlobURL: false,
              workerPath: "/vendor/ocr-worker.js",
              corePath: "/vendor/tesseract-core-lstm.wasm.js",
              langPath: "/vendor",
              cacheMethod: "none",
              errorHandler: () =>
                update("OCR unavailable. Retry or turn off OCR."),
            });
          }
          const base = page.getViewport({ scale: 1 });
          const viewport = page.getViewport({
            scale: Math.min(3, 2000 / Math.max(base.width, base.height)),
          });
          const canvas = document.createElement("canvas");
          canvas.width = viewport.width;
          canvas.height = viewport.height;
          await page.render({ canvas, viewport }).promise;
          text = (await worker.recognize(canvas)).data.text;
          canvas.width = canvas.height = 0;
        }
        append(text, n);
        page.cleanup();
      }
    } finally {
      await worker?.terminate();
      await task.destroy();
    }
  } else append(new TextDecoder().decode(bytes), 1);
  if (!cards.length)
    throw Error(
      "No readable text found. Enable OCR for English scans or try a clearer copy.",
    );
  return { cards, skipped };
}

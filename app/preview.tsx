"use client";
import { useEffect, useRef, useState } from "react";
import { Row, api } from "./shared";
export function Preview({ file }: { file: Row }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [n, page] = useState(1),
    [total, count] = useState(0),
    [text, display] = useState(""),
    [error, fail] = useState("");
  useEffect(() => {
    let stop = false,
      task: any;
    async function draw() {
      const { url } = await api("download", { uuid: file.uuid });
      const r = await fetch(url, { cache: "no-store" });
      if (!r.ok) throw Error();
      if (file.extension !== "pdf") {
        const body = await r.text();
        if (!stop) display(body.slice(0, 50000));
        return;
      }
      const pdf = await import("pdfjs-dist");
      pdf.GlobalWorkerOptions.workerSrc = "/vendor/pdf.worker.min.mjs";
      const bytes = await r.arrayBuffer();
      if (stop) return;
      task = pdf.getDocument({
        data: new Uint8Array(bytes),
        useWasm: false,
        disableFontFace: true,
      });
      const doc = await task.promise,
        p = await doc.getPage(n);
      if (stop || !ref.current) return;
      count(doc.numPages);
      const natural = p.getViewport({ scale: 1 }),
        viewport = p.getViewport({
          scale: Math.min(1200 / natural.width, 1800 / natural.height, 2),
        });
      ref.current.width = viewport.width;
      ref.current.height = viewport.height;
      await p.render({ canvas: ref.current, viewport }).promise;
    }
    draw().catch(() => {
      if (!stop) fail("Preview unavailable. Refresh to check file access.");
    });
    return () => {
      stop = true;
      task?.destroy();
    };
  }, [file.uuid, file.extension, n]);
  return (
    <div className="panel stack">
      <h2>{file.title}</h2>
      {error ||
        (file.extension === "pdf" ? (
          <>
            <div className="row">
              <button disabled={n <= 1} onClick={() => page(n - 1)}>
                Previous
              </button>
              {n} / {total || "…"}
              <button disabled={n >= total} onClick={() => page(n + 1)}>
                Next
              </button>
            </div>
            <canvas
              ref={ref}
              style={{ width: "100%" }}
              aria-label={"PDF page " + n}
            />
          </>
        ) : (
          <p className="whitespace-pre-wrap">{text}</p>
        ))}
    </div>
  );
}

import { mkdirSync, copyFileSync } from "node:fs";
mkdirSync("public/vendor", { recursive: true });
copyFileSync(
  "node_modules/pdfjs-dist/build/pdf.worker.min.mjs",
  "public/vendor/pdf.worker.min.mjs",
);
for (const [src, dest] of [
  ["tesseract.js/dist/worker.min.js", "ocr-worker.js"],
  [
    "tesseract.js-core/tesseract-core-lstm.wasm.js",
    "tesseract-core-lstm.wasm.js",
  ],
  [
    "@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz",
    "eng.traineddata.gz",
  ],
])
  copyFileSync("node_modules/" + src, "public/vendor/" + dest);

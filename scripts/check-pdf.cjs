// Parse untrusted PDFs in a time- and heap-limited process. Never render them here.
const { PDFDocument, PDFDict, PDFName, PDFStream } = require("pdf-lib");
const fs = require("node:fs");
const forbidden = new Set([
  "JavaScript",
  "JS",
  "Launch",
  "EmbeddedFiles",
  "EmbeddedFile",
  "Filespec",
  "RichMedia",
  "XFA",
  "SubmitForm",
  "ImportData",
  "GoToR",
  "GoToE",
  "AA",
]);
async function validate() {
  const data = fs.readFileSync(0);
  const doc = await PDFDocument.load(data, {
    throwOnInvalidObject: true,
    updateMetadata: false,
  });
  const pages = doc.getPageCount();
  if (!pages || pages > 200) throw Error();
  const seen = new Set();
  function inspect(obj) {
    if (!obj || seen.has(obj)) return;
    seen.add(obj);
    if (obj instanceof PDFName && forbidden.has(obj.decodeText()))
      throw Error();
    if (obj instanceof PDFStream) inspect(obj.dict);
    if (obj instanceof PDFDict)
      for (const [k, v] of obj.entries()) {
        inspect(k);
        inspect(v);
      }
    if (typeof obj.asArray === "function")
      for (const item of obj.asArray()) inspect(item);
  }
  for (const [, obj] of doc.context.enumerateIndirectObjects()) inspect(obj);
}
validate().catch(() => (process.exitCode = 1));

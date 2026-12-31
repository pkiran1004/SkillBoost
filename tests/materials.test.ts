import { expect, it } from "vitest";
import { splitPage } from "../lib/extract";
import { sign, validLink, validateFile } from "../lib/materials";
import { PDFDocument } from "pdf-lib";
it("splits long text without dropping words and preserves page numbers", () => {
  const text = "Read the chapter. ".repeat(180).trim();
  const cards = splitPage(text, "Chapter", 4);
  expect(cards.map((c) => c.body).join(" ")).toBe(text);
  expect(
    cards.every((c) => c.body.length <= 800 && c.title.includes("p. 4")),
  ).toBe(true);
  expect(splitPage(" ", "No text", 5)).toHaveLength(0);
});
it("rejects expired, changed and cross-session tickets", () => {
  const r = { uuid: "doc", rev: 1 },
    exp = Date.now() + 120000;
  const sig = sign("session", r.uuid, r.rev, exp);
  expect(validLink("session", r, exp, sig)).toBe(true);
  expect(validLink("session", { ...r, rev: 2 }, exp, sig)).toBe(false);
  expect(validLink("another", r, exp, sig)).toBe(false);
  const past = Date.now() - 100;
  expect(
    validLink("session", r, past, sign("session", r.uuid, r.rev, past)),
  ).toBe(false);
});
it("rejects PDF scripts, binary text and large files", async () => {
  const pdf = await PDFDocument.create();
  pdf.addPage();
  pdf.addJavaScript("example", "void 0");
  await expect(
    validateFile(Buffer.from(await pdf.save()), "pdf"),
  ).rejects.toThrow();
  await expect(validateFile(Buffer.from([255, 0]), "txt")).rejects.toThrow();
  await expect(validateFile(Buffer.alloc(5242881), "txt")).rejects.toThrow();
});

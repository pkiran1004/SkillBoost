import { test, expect, type BrowserContext } from "@playwright/test";
import { PDFDocument } from "pdf-lib";
const headers = { Origin: "http://localhost:3000" };
const api = (ctx: BrowserContext, a: string, b: object = {}) =>
  ctx.request.post("/api", { headers, data: { ...b, a } });
async function user(ctx: BrowserContext, handle: string) {
  const res = await api(ctx, "register", {
    handle,
    name: handle,
    category: "Student",
    domain: 1,
    private: true,
    email: handle + "@example.org",
    password: "materials-test-only",
    consent: true,
  });
  expect(res.status(), await res.text()).toBe(200);
}
test("category, PDF upload, selectable extraction, saved notes and download on mobile", async ({
  page,
  context,
}) => {
  await user(context, "readerpdf");
  page.setDefaultTimeout(15000);
  const pdf = await PDFDocument.create();
  pdf.addPage().drawText("Container images store layered files.");
  pdf.addPage().drawText("A deployment manages replicas.");
  const buffer = Buffer.from(await pdf.save());
  page.on("pageerror", (e) => console.error(e.message));
  page.on("console", (msg) => {
    if (msg.type() === "error") console.log(msg.text().slice(0, 300));
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/materials");
  await page.getByRole("button", { name: "Upload", exact: true }).click();
  await page
    .getByRole("combobox", { name: "Category", exact: true })
    .selectOption("1");
  await page.getByLabel("Study file").setInputFiles({
    name: "Docker basics.pdf",
    mimeType: "application/pdf",
    buffer,
  });
  await page.getByLabel("Subject or technology").fill("Docker");
  await page.getByLabel("Convert to cards after upload").check();
  await page.getByText("Upload and review pages").click();
  await page.getByText("Preview cards").click();
  await expect(page.getByLabel("Card text 1")).toHaveValue(
    "Container images store layered files.",
    { timeout: 12000 },
  );
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
    390,
  );
  await page.getByLabel("Card 2", { exact: true }).uncheck();
  await page.getByLabel("Card title 1").fill("Image layers");
  await page.locator(".materials section").screenshot({
    path: "docs/pdf-cards.png",
    style: "nav {visibility:hidden}",
  });
  await page.getByText("Save 1 private card").click();
  await expect(page.getByText("Image layers")).toBeVisible();
  const notes = await (await api(context, "feed", { mode: "Notes" })).json();
  expect(notes.cards).toHaveLength(1);
  expect(notes.cards[0]).toMatchObject({
    domain: 1,
    tech: "Docker",
    audience: "me",
    status: "note",
  });
  await page.goto("/materials");
  await expect(page.getByText("Docker basics", { exact: true })).toBeVisible();
  const event = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download", exact: true }).click();
  const file = await event;
  expect(file.suggestedFilename()).toBe("Docker basics.pdf");
  await page.setViewportSize({ width: 1400, height: 940 });
  await page.screenshot({ path: "docs/materials.png" });
});
test("session-bound links, permission changes, invalid files and deletion", async ({
  browser,
}) => {
  const owner = await browser.newContext(),
    reader = await browser.newContext(),
    outsider = await browser.newContext();
  await user(owner, "writerfiles");
  await user(reader, "followerfiles");
  const meta = {
    title: "QA checklist",
    subject: "Testing",
    domain: "2",
    audience: "followers",
  };
  const upload = (name: string, buffer: Buffer, m = meta) =>
    owner.request.post("/api/materials", {
      headers,
      multipart: {
        ...m,
        file: { name, buffer, mimeType: "application/octet-stream" },
      },
    });
  expect((await upload("disguised.pdf", Buffer.from("bad"))).status()).toBe(
    400,
  );
  expect((await upload("file.exe", Buffer.from("abcd"))).status()).toBe(400);
  expect(
    (
      await upload("file.txt", Buffer.from("stuff"), {
        ...meta,
        audience: "public",
      })
    ).status(),
  ).toBe(403);
  const data = Buffer.from("Test edge cases.");
  const response = await upload("checks.md", data);
  expect(response.status(), await response.text()).toBe(201);
  const { uuid } = await response.json();
  const find = async () =>
    (await (await api(reader, "materials", { uuid })).json()).items;
  await api(reader, "follow", { handle: "writerfiles" });
  expect(await find()).toHaveLength(0);
  expect((await api(reader, "download", { uuid })).status()).toBe(404);
  await api(owner, "approve", { handle: "followerfiles" });
  const [row] = await find();
  expect(row.storageKey).toBeUndefined();
  const { url } = await (await api(reader, "download", { uuid })).json();
  expect(await (await reader.request.get(url)).body()).toEqual(data);
  expect((await owner.request.get(url)).status()).toBe(404);
  expect((await outsider.request.get(url)).status()).toBe(404);
  expect((await reader.request.get(url + "1")).status()).toBe(404);
  expect((await api(reader, "removeMaterial", row)).status()).toBe(403);
  await api(owner, "remove", { handle: "followerfiles" });
  expect((await reader.request.get(url)).status()).toBe(404);
  const old = await (await api(owner, "download", { uuid })).json();
  expect(
    (await api(owner, "editMaterial", { ...row, audience: "me" })).status(),
  ).toBe(200);
  expect((await owner.request.get(old.url)).status()).toBe(404);
  expect((await api(owner, "removeMaterial", { uuid, rev: 2 })).status()).toBe(
    200,
  );
  expect((await api(owner, "download", { uuid })).status()).toBe(404);
});
test("public documents require sign-in and become restricted permanently on privacy change", async ({
  browser,
}) => {
  const owner = await browser.newContext(),
    reader = await browser.newContext(),
    guest = await browser.newContext();
  await user(owner, "publicfiles");
  await user(reader, "memberfiles");
  const profile = {
    name: "Public creator",
    category: "Student",
    domain: 1,
    private: false,
  };
  await api(owner, "profile", profile);
  const r = await owner.request.post("/api/materials", {
    headers,
    multipart: {
      title: "Linux command notes",
      subject: "Linux",
      domain: "1",
      audience: "public",
      file: {
        name: "commands.txt",
        buffer: Buffer.from("List all files"),
        mimeType: "text/plain",
      },
    },
  });
  expect(r.status()).toBe(201);
  const { uuid } = await r.json();
  expect((await api(guest, "download", { uuid })).status()).toBe(401);
  expect(
    (
      await (
        await api(reader, "materials", { domain: 1, search: "Linux command" })
      ).json()
    ).items[0].uuid,
  ).toBe(uuid);
  expect(
    (await (await api(reader, "materials", { domain: 2, uuid })).json()).items,
  ).toHaveLength(0);
  const { url } = await (await api(reader, "download", { uuid })).json();
  expect((await reader.request.get(url)).status()).toBe(200);
  await api(owner, "profile", { ...profile, private: true, confirm: true });
  await api(owner, "profile", profile);
  expect((await reader.request.get(url)).status()).toBe(404);
  expect((await api(reader, "download", { uuid })).status()).toBe(404);
  await api(owner, "erase", { confirm: "publicfiles" });
});
test("English image-only PDF converts to editable cards without an external OCR service", async ({
  page,
  context,
}) => {
  await user(context, "scannedpages");
  const pdf = await PDFDocument.create();
  const data = await page.evaluate(() => {
    const c = document.createElement("canvas");
    c.width = 1000;
    c.height = 400;
    const g = c.getContext("2d")!;
    g.fillStyle = "white";
    g.fillRect(0, 0, 1000, 400);
    g.fillStyle = "black";
    g.font = "52px sans-serif";
    g.fillText("Docker containers run applications", 40, 200);
    return c.toDataURL();
  });
  const img = await pdf.embedPng(data);
  pdf.addPage([500, 200]).drawImage(img, { width: 500, height: 200 });
  await page.goto("/materials");
  await page.getByRole("button", { name: "Upload", exact: true }).click();
  await page
    .getByRole("combobox", { name: "Category", exact: true })
    .selectOption("1");
  await page
    .getByLabel("Study file")
    .setInputFiles({
      name: "Scan.pdf",
      mimeType: "application/pdf",
      buffer: Buffer.from(await pdf.save()),
    });
  await page.getByLabel("Subject or technology").fill("Docker");
  await page.getByLabel("Convert to cards after upload").check();
  await page.getByText("Upload and review pages").click();
  await page.getByLabel(/English OCR/).check();
  await page.getByText("Preview cards").click();
  await expect(page.getByLabel("Card text 1")).toHaveValue(
    /Docker containers/i,
    { timeout: 20000 },
  );
});

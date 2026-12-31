import { test, expect, type BrowserContext } from "@playwright/test";
import sharp from "sharp";
import { execFileSync } from "node:child_process";
const call = (c: BrowserContext, a: string, b: object = {}) =>
  c.request.post("/api", {
    headers: { Origin: "http://localhost:3000" },
    data: { a, ...b },
  });
const signup = (c: BrowserContext, handle: string) =>
  call(c, "register", {
    handle,
    email: handle + "@example.org",
    name: handle,
    consent: true,
    password: "only-for-fixtures",
    domain: 1,
    category: "Student",
    private: true,
  });
const post = {
  title: "Private Docker tutorial",
  body: "Read the logs",
  tech: "Docker",
  kind: "Lesson",
  difficulty: "Beginner",
  domain: 1,
  status: "live",
  audience: "followers",
};
test("approval, media, removal, blocking and audience changes", async ({
  browser,
}) => {
  const [asha, ravi, third] = await Promise.all([
    browser.newContext(),
    browser.newContext(),
    browser.newContext(),
  ]);
  for (const [i, c] of [asha, ravi, third].entries()) {
    const r = await signup(c, ["asha", "ravi", "third"][i]);
    expect(r.status(), await r.text()).toBe(200);
  }
  const image =
    "data:image/webp;base64," +
    (await sharp("public/logo.webp").webp().toBuffer()).toString("base64");
  const created = await call(asha, "write", { ...post, image, alt: "Logo" });
  expect(created.status(), await created.text()).toBe(200);
  const { id } = await created.json();
  const visible = async (c: BrowserContext) =>
    (await (await call(c, "feed", { id })).json()).cards.length;
  const media = async () =>
    (await ravi.request.get("/api/media?id=" + id)).status();
  const handle = "asha";
  await call(ravi, "follow", { handle });
  await call(ravi, "follow", { handle });
  expect((await (await call(asha, "inbox")).json()).links).toHaveLength(1);
  expect(await visible(ravi)).toBe(0);
  expect(await media()).toBe(404);
  expect(
    (await (await call(ravi, "creator", { handle })).json()).creator.bio,
  ).toBeUndefined();
  await call(asha, "approve", { handle: "ravi" });
  expect(await visible(ravi)).toBe(1);
  expect(await media()).toBe(200);
  expect(await visible(third)).toBe(0);
  expect(
    (await (await call(ravi, "feed", { mode: "Following" })).json()).cards[0]
      .id,
  ).toBe(id);
  const page = await ravi.newPage();
  await page.goto("/post/" + id);
  await expect(page.getByText(post.title)).toBeVisible();
  await call(ravi, "saved", { id });
  await call(asha, "remove", { handle: "ravi" });
  expect(await visible(ravi)).toBe(0);
  expect(await media()).toBe(404);
  expect(
    (await (await call(ravi, "feed", { mode: "Saved" })).json()).cards,
  ).toHaveLength(0);
  await page.reload();
  await expect(page.getByText("This post is unavailable.")).toBeVisible();
  const profile = {
    name: "Asha",
    category: "Student",
    domain: 1,
    private: false,
  };
  await call(asha, "profile", profile);
  await call(ravi, "follow", { handle });
  expect(await visible(ravi)).toBe(1);
  await call(asha, "write", { ...post, id, rev: 1, audience: "public" });
  expect(await visible(third)).toBe(1);
  await call(asha, "profile", { ...profile, private: true, confirm: true });
  await call(asha, "profile", profile);
  expect(await visible(third)).toBe(0);
  await call(asha, "block", { handle: "ravi" });
  expect(await visible(ravi)).toBe(0);
  expect((await call(ravi, "follow", { handle })).status()).toBe(403);
  expect((await call(ravi, "admin")).status()).toBe(403);
  expect((await call(asha, "write", { ...post, kind: "Video" })).status()).toBe(
    403,
  );
  await call(asha, "delete", { id });
});
test("desktop and mobile layout, sign up, notes, planner and admin", async ({
  page,
  context,
}) => {
  await page.setViewportSize({ width: 1400, height: 950 });
  await page.goto("/");
  await expect(page.getByText("Read the last 50 container logs")).toBeVisible();
  await page.screenshot({ path: "docs/home.png" });
  await page.setViewportSize({ width: 390, height: 844 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
    390,
  );
  await page.screenshot({ path: "docs/mobile.png" });
  await page.getByText("Sign in").first().click();
  await page.getByText("Create account").click();
  for (const [key, value] of [
    ["Email", "test@example.org"],
    ["Password", "only-for-fixtures"],
    ["Username", "tester"],
    ["Display name", "Tester"],
  ])
    await page.getByLabel(key).fill(value);
  await page.getByText("I accept", { exact: false }).click();
  await page.getByText("Join SkillBoost").click();
  await expect(page.getByText("Welcome, Tester")).toBeVisible();
  await page.locator("nav").getByText("Learning").click();
  await page
    .locator("main")
    .getByRole("button", { name: "Notes", exact: true })
    .click();
  await page.getByText("Add private note").click();
  await page.getByLabel("Title").fill("Test note");
  await page
    .getByLabel("Content · Markdown supported")
    .fill("Only I can see this");
  await page.getByText("Save note").click();
  await expect(page.getByText("Test note")).toBeVisible();
  await page.locator("nav").getByText("Learning").click();
  await page
    .locator("main")
    .getByRole("button", { name: "Plans", exact: true })
    .click();
  await page.getByLabel("Goal or target role").fill("Release engineer");
  await page.getByLabel("Topics in prerequisite order").fill("Linux, Docker");
  await page.getByText("Generate plan").click();
  await expect(page.getByText("Release engineer · 0%")).toBeVisible();
  await page.screenshot({ path: "docs/plan.png" });
  expect((await call(context, "admin")).status()).toBe(403);
  execFileSync(process.execPath, [
    "migrate.mjs",
    "promote",
    "test@example.org",
  ]);
  expect((await call(context, "admin")).status()).toBe(401);
});
test("group permissions, edit conflicts, private notes, independent copies and practice", async ({
  browser,
}) => {
  const a = await browser.newContext(),
    b = await browser.newContext();
  await signup(a, "author");
  await signup(b, "reader");
  const send = async (c: BrowserContext, action: string, d = {}) => {
    const r = await call(c, action, d);
    expect(r.status(), action + " " + (await r.text())).toBe(200);
    return r.json();
  };
  await send(a, "group", { name: "Release team", goal: "Deploy a project" });
  const gid = (await send(a, "groups")).groups[0].id;
  expect((await call(b, "workspace", { gid })).status()).toBe(403);
  await send(b, "follow", { handle: "author" });
  await send(a, "approve", { handle: "reader" });
  await send(a, "member", { gid, handle: "reader" });
  await send(a, "document", { gid, title: "Runbook", body: "First step" });
  const doc = (await send(b, "workspace", { gid })).docs[0];
  await send(b, "document", { ...doc, body: "Updated" });
  expect((await call(a, "document", doc)).status()).toBe(409);
  const n = await send(a, "write", { ...post, status: "note" });
  await send(a, "write", {
    ...post,
    id: n.id,
    rev: 1,
    status: "note",
    body: "Private revision",
  });
  expect((await send(a, "history", { id: n.id })).versions[0].body).toBe(
    post.body,
  );
  expect((await send(b, "feed", { id: n.id })).cards).toHaveLength(0);
  const copy = await send(a, "write", post);
  expect((await send(b, "feed", { id: copy.id })).cards[0].body).toBe(
    post.body,
  );
  await send(a, "block", { handle: "reader" });
  expect((await call(b, "workspace", { gid })).status()).toBe(403);
  const question = (await send(b, "feed", { mode: "Interview" })).cards[0];
  expect(question.answer).toBe("");
  const result = await send(b, "attempt", { id: question.id, response: "" });
  expect(result.score).toBe(0);
  await send(b, "attempt", { id: question.id, response: result.model });
  await send(b, "attempt", { id: question.id, response: result.model });
  expect((await send(b, "plans")).xp).toBe(10);
  await send(b, "review", { id: question.id });
  expect((await send(b, "feed", { mode: "Review" })).cards[0].id).toBe(
    question.id,
  );
  expect(
    (await send(a, "summary", { body: "Local only.", provider: "groq" }))
      .source,
  ).toBe("Local excerpt");
  expect(
    (
      await call(a, "write", {
        ...post,
        image: "data:image/svg+xml;base64,AAAA",
        alt: "Rejected",
      })
    ).status(),
  ).toBe(403);
});

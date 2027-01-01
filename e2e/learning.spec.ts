import { test, expect, type BrowserContext } from "@playwright/test";
const headers = { Origin: "http://localhost:3000" };
const req = (ctx: BrowserContext, a: string, b = {}) =>
  ctx.request.post("/api", { headers, data: { a, ...b } });
async function ok(ctx: BrowserContext, a: string, b = {}) {
  const r = await req(ctx, a, b);
  expect(r.status(), a + " " + (await r.text())).toBe(200);
  return r.json();
}
const signup = (ctx: BrowserContext, handle: string) =>
  ok(ctx, "register", {
    handle,
    consent: true,
    name: handle,
    email: handle + "@example.org",
    category: "Student",
    domain: 1,
    password: "only-for-fixtures",
    private: false,
  });
const card = {
  title: "Weekly poll",
  body: "Linux\nDocker",
  kind: "Poll",
  status: "live",
  tech: "Docker",
  domain: 1,
  difficulty: "Beginner",
  audience: "public",
};
test("private quiz, mistakes, scores and no duplicate points", async ({
  browser,
}) => {
  const a = await browser.newContext(),
    b = await browser.newContext();
  await signup(a, "quizowner");
  await signup(b, "quizother");
  await ok(a, "quizBuild", {
    tech: "Containers",
    chunks: [
      {
        title: "Concepts",
        body: "Immutable containers keep application dependencies consistent.",
      },
    ],
  });
  let data = await ok(a, "dashboard");
  expect(data.quizzes).toHaveLength(1);
  expect((await ok(b, "dashboard")).quizzes).toHaveLength(0);
  const { id } = data.quizzes[0];
  expect((await req(b, "quizAnswer", { id, choice: "other" })).status()).toBe(
    403,
  );
  const wrong = await ok(a, "quizAnswer", { id, choice: "skip" });
  expect((await ok(a, "dashboard")).quizzes[0].missed).toBe(1);
  await ok(a, "quizAnswer", { id, choice: wrong.solution });
  const ans = await ok(a, "challengeAnswer", { index: 0, choice: "WORKDIR" });
  expect(ans.correct).toBeTruthy();
  expect(
    (await req(a, "challengeAnswer", { index: 0, choice: "WORKDIR" })).status(),
  ).toBe(403);
  data = await ok(a, "dashboard");
  expect(data.points).toBe(10);
  expect(data.quizzes).toHaveLength(0);
  expect(data.streak).toBe(1);
  expect(data.ranks).toHaveLength(0);
  await ok(a, "preferences", {
    skills: "Linux",
    experience: "2 years",
    portfolio: "My first lab",
    url: "",
    ranked: true,
    matchable: true,
  });
  expect(
    (await ok(b, "discover")).partners.some(
      (u: any) => u.handle === "quizowner",
    ),
  ).toBeTruthy();
  expect((await ok(b, "dashboard")).ranks[0].points).toBe(10);
  await ok(a, "block", { handle: "quizother" });
  expect((await ok(b, "dashboard")).ranks).toHaveLength(0);
});
test("community controls, collections, shared authorship and session revocation", async ({
  browser,
}) => {
  const a = await browser.newContext(),
    b = await browser.newContext(),
    device = await browser.newContext();
  await signup(a, "coach");
  await signup(b, "teammate");
  await ok(b, "follow", { handle: "coach" });
  await ok(a, "follow", { handle: "teammate" });
  const { id } = await ok(a, "write", card);
  await ok(b, "vote", { id, choice: 0 });
  expect((await ok(b, "vote", { id, choice: 1 })).mine).toBe(0);
  await ok(b, "organize", { id, folder: "Tools" });
  expect(
    (await ok(b, "feed", { mode: "Saved", folder: "Tools" })).cards,
  ).toHaveLength(1);
  await ok(a, "coauthor", { id, handle: "teammate" });
  expect((await ok(b, "notifications")).invites[0].id).toBe(id);
  await ok(b, "respond", { id, accept: true });
  const owner = (await ok(b, "init")).me.id;
  expect(
    (await ok(a, "feed", { mode: "Creator", owner })).cards[0].coauthor,
  ).toBe("teammate");
  await ok(a, "duel", { handle: "teammate" });
  expect((await ok(b, "notifications")).duels[0].points).toBeNull();
  await ok(b, "duel", { handle: "coach" });
  expect((await ok(a, "notifications")).duels[0].points).not.toBeNull();
  if (process.env.SB_DATA_KEY) {
    await ok(b, "message", { handle: "coach", body: "Meet at 6" });
    expect(
      (await ok(a, "thread", { handle: "teammate" })).messages[0].body,
    ).toBe("Meet at 6");
  }
  await ok(device, "login", {
    email: "coach@example.org",
    password: "only-for-fixtures",
  });
  expect((await ok(a, "settings")).devices).toHaveLength(2);
  await ok(a, "revoke", { all: true });
  expect((await ok(device, "init")).me).toBeNull();
  await ok(a, "block", { handle: "teammate" });
  expect((await req(b, "duel", { handle: "coach" })).status()).toBe(403);
  expect(
    (await req(b, "message", { handle: "coach", body: "hello" })).status(),
  ).toBe(403);
  expect((await ok(b, "feed", { mode: "Saved" })).cards).toHaveLength(0);
});
test("member can disable document downloads and bookmark history remains private", async ({
  browser,
}) => {
  const a = await browser.newContext(),
    b = await browser.newContext();
  await signup(a, "pdfteacher");
  await signup(b, "pdfstudent");
  const r = await a.request.post("/api/materials", {
    headers,
    multipart: {
      title: "Lecture notes",
      domain: "1",
      audience: "public",
      subject: "Containers",
      file: {
        name: "s.txt",
        buffer: Buffer.from("Study containers and deployment"),
        mimeType: "text/plain",
      },
    },
  });
  const { uuid } = await r.json();
  const { url } = await ok(b, "download", { uuid });
  expect((await b.request.get(url)).status()).toBe(200);
  await ok(b, "bookmarkFile", { uuid });
  expect((await ok(b, "materials", { tab: "stars" })).items).toHaveLength(1);
  expect((await ok(b, "materials", { tab: "history" })).items).toHaveLength(1);
  expect((await ok(a, "materials", { tab: "stars" })).items).toHaveLength(0);
  const [row] = (await ok(a, "materials", { uuid })).items;
  await ok(a, "editMaterial", { ...row, downloadable: false });
  expect((await req(b, "download", { uuid })).status()).toBe(403);
  expect((await b.request.get(url)).status()).toBe(404);
  await ok(a, "removeMaterial", { uuid, rev: 2 });
});
test("mobile hub, daily session, global search, portfolio and planning", async ({
  page,
  context,
}) => {
  page.setDefaultTimeout(9000);
  await signup(context, "learninghub");
  await page.setViewportSize({ width: 390, height: 844 });
  page.on("pageerror", (e) => console.error(e.message));
  await page.goto("/learning");
  await expect(page.getByText("Ten-minute session")).toBeVisible();
  await page.getByText("Start timer").click();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
    390,
  );
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({ path: "docs/learning.png" });
  await page.locator("nav").getByText("Create").click();
  await page.getByText("Create quiz", { exact: true }).click();
  await page
    .getByLabel("Paste study text")
    .fill("Kubernetes manages container scheduling across nodes.");
  await page.getByText("Build quiz").click();
  await expect(page.getByText("Due for recall")).toBeVisible();
  await page.goto("/discover");
  await page
    .getByPlaceholder("People, subjects, cards, files and plans")
    .fill("Docker");
  await expect(page.getByText("Read the last 50 container logs")).toBeVisible();
  await page.goto("/privacy");
  await expect(page.getByText("Active devices")).toBeVisible();
  await page.goto("/career");
  await page.getByLabel("Target role").fill("DevOps");
  await page.getByLabel("Job description").fill("Linux and Kubernetes");
  await expect(page.getByText(/Suggested gaps.*Linux/)).toBeVisible();
  await page.getByText("Create dated plan").click();
  await expect(page.getByText("DevOps · 0%")).toBeVisible();
});
test("revoking plan editor access leaves sessions intact", async ({
  browser,
}) => {
  const a = await browser.newContext(),
    b = await browser.newContext();
  await signup(a, "planwriter");
  await signup(b, "planfriend");
  await ok(a, "plan", {
    title: "Containers",
    start: "2030-01-01",
    deadline: "2030-01-10",
    weekday: 90,
    weekend: 90,
    topics: "Docker",
    level: "Beginner",
    interview: false,
  });
  const { id, rev } = (await ok(a, "plans")).plans[0],
    info = { id, rev, handle: "planfriend" };
  await ok(a, "invite", info);
  expect((await ok(b, "plans")).plans).toHaveLength(1);
  await ok(a, "removeEditor", info);
  expect((await ok(b, "plans")).plans).toHaveLength(0);
  expect((await ok(a, "plans")).plans).toHaveLength(1);
  await a.close();
  await b.close();
});

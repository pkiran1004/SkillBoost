import { test, expect } from "@playwright/test";
test("guest privacy, cookie choices and public pages", async ({
  page,
  request,
}) => {
  const send = (a: string, b = {}) =>
    request.post("/api", {
      headers: { Origin: "http://localhost:3000" },
      data: { a, ...b },
    });
  for (const a of [
    "remind",
    "console",
    "broadcast",
    "purgeCache",
    "backupJob",
    "promotion",
  ])
    expect((await send(a)).status()).toBe(401);
  expect((await send("contact")).status()).toBe(503);
  expect(
    (await (await send("people")).json()).people.every(
      (x: { private: number }) => !x.private,
    ),
  ).toBe(true);
  await page.goto("/cookies");
  await page.getByText("Reject optional", { exact: true }).click();
  await expect(page.getByText("Current choice · Essential only")).toBeVisible();
  await page.getByText("Accept optional", { exact: true }).click();
  await expect(
    page.getByText("Current choice · Optional enabled"),
  ).toBeVisible();
  for (const [path, h] of [
    ["about", "About SkillBoost"],
    ["privacy-policy", "Privacy policy"],
    ["terms", "Terms and conditions"],
    ["contact", "Contact us"],
  ]) {
    await page.goto("/" + path);
    await expect(
      page.getByRole("heading", { name: h, exact: true }),
    ).toBeVisible();
  }
  await page.goto("/register");
  await expect(
    page.getByText("Join SkillBoost", { exact: true }),
  ).toBeVisible();
});
test("members may change avatars but not access site operations", async ({
  page,
}) => {
  const send = (a: string, b = {}) =>
    page.request.post("/api", {
      headers: { Origin: "http://localhost:3000" },
      data: { a, ...b },
    });
  expect(
    (
      await send("register", {
        name: "Avatar learner",
        handle: "avatar_learner",
        email: "avatar_learner@example.org",
        category: "Student",
        domain: 1,
        password: "testing-only-example",
        consent: true,
        private: true,
      })
    ).status(),
  ).toBe(200);
  for (const a of [
    "console",
    "backupJob",
    "broadcast",
    "promotion",
    "purgeCache",
    "recipients",
  ])
    expect((await send(a)).status()).toBe(403);
  await page.goto("/privacy");
  await page.getByLabel("Default avatar").selectOption("man");
  await page.getByText("Save avatar").click();
  await expect(page.getByText("Updated", { exact: true })).toBeVisible();
  expect((await (await send("settings")).json()).portrait).toBe("man");
});

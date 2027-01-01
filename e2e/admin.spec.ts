import { test, expect } from "@playwright/test";
import mysql from "mysql2/promise";
import { randomBytes } from "node:crypto";
import { createServer } from "node:net";
import { promisify } from "node:util";
import { execFile, execFileSync } from "node:child_process";
test("privileged login requires a second code and flags reject writes", async ({
  request,
  page,
}) => {
  test.skip(!process.env.TEST_SMTP, "Requires dedicated local SMTP sink");
  const { server, read, clear } = await mailbox();
  try {
    const send = (a: string, d = {}) =>
      request.post("/api", {
        headers: { Origin: "http://localhost:3000" },
        data: { a, ...d },
      });
    const account = {
      email: "admin@example.org",
      password: "only-for-fixtures",
    };
    await send("register", {
      ...account,
      name: "Admin",
      handle: "owner",
      category: "Student",
      private: true,
      domain: 1,
      consent: true,
    });
    execFileSync(process.execPath, ["migrate.mjs", "promote", account.email]);
    expect((await send("admin")).status()).toBe(401);
    const { challenge, challengeId } = await (
      await send("login", account)
    ).json();
    expect(challenge).toBe(true);
    expect(read()).toContain("SkillBoost");
    const code = read().match(/\r\n(\d{6})\r\n/)?.[1];
    expect(code).toBeTruthy();
    expect((await send("code", { code, challengeId })).status()).toBe(200);
    expect((await send("admin")).status()).toBe(200);
    expect((await send("ops")).status()).toBe(200);
    expect((await send("console")).status()).toBe(200);
    await page.context().addCookies((await request.storageState()).cookies);
    await page.goto("/admin");
    await page.getByText("Backups and restoration", { exact: true }).click();
    await expect(
      page.getByText("Back up full site", { exact: true }),
    ).toBeVisible();
    await page
      .getByText("Sign-in prompt and promotions", { exact: true })
      .click();
    await expect(
      page.getByText("Schedule promotion", { exact: true }),
    ).toBeVisible();
    await page.goto("about:blank");

    const { me } = await (await send("init")).json();
    expect(
      (
        await send("memberOptions", { portrait: "woman", mailOpt: true })
      ).status(),
    ).toBe(200);
    const audience = await (
      await send("recipients", {
        category: "Student",
        domain: 1,
        search: "owner",
      })
    ).json();
    expect(audience.rows[0].id).toBe(me.id);
    expect(
      (
        await send("broadcast", {
          ids: [me.id],
          title: "Weekly session",
          body: "Join us",
        })
      ).status(),
    ).toBe(200);
    clear();
    await promisify(execFile)(process.execPath, ["scripts/worker.mjs"]);
    expect(read()).toContain("Weekly session");
    expect((await (await send("console")).json()).deliveries[0].state).toBe(
      "sent",
    );
    expect(
      (
        await send("memberOptions", { portrait: "woman", mailOpt: false })
      ).status(),
    ).toBe(200);
    expect(
      (
        await send("broadcast", {
          ids: [me.id],
          title: "Weekly session",
          body: "Join us",
        })
      ).status(),
    ).toBe(403);
    expect(
      (
        await send("remind", {
          title: "Docker",
          when: new Date(Date.now() + 3600000).toISOString(),
        })
      ).status(),
    ).toBe(200);
    const settings = await (await send("settings")).json();
    expect(settings.portrait).toBe("woman");
    expect(
      (await send("cancelReminder", { id: settings.reminders[0].id })).status(),
    ).toBe(200);
    const promo = {
      title: "Test",
      body: "Check dates",
      placement: "banner",
      routeName: "home",
      audience: "members",
      starts: new Date(Date.now() - 60000).toISOString(),
      ends: new Date(Date.now() + 3600000).toISOString(),
    };
    expect(
      (
        await send("promotion", { ...promo, url: "javascript:alert(1)" })
      ).status(),
    ).toBe(400);
    expect(
      (
        await send("promotion", { ...promo, url: "https://example.org/" })
      ).status(),
    ).toBe(200);
    const init = await (await send("init")).json();
    expect(init.site.promos[0].title).toBe("Test");
    expect(
      (await send("deletePromotion", { id: init.site.promos[0].id })).status(),
    ).toBe(200);
    expect((await send("purgeCache", { cloud: false })).status()).toBe(200);
    expect((await send("promptSettings", { seconds: 12 })).status()).toBe(200);
    expect(
      (
        await send("backupSchedule", { hour: -1, day: -1, sync: false })
      ).status(),
    ).toBe(200);

    if (process.env.SB_DATA_KEY)
      expect((await send("flag", { name: "messaging" })).status()).toBe(200);
    await send("flag", { name: "maintenance" });
    expect((await send("admin")).status()).toBe(200);
    await send("flag", { name: "maintenance" });
    expect((await send("code", { code, challengeId })).status()).toBe(403);
    await send("flag", { name: "registration" });
    expect(
      (await send("register", { ...account, consent: true })).status(),
    ).toBe(403);
    await send("flag", { name: "registration" });
    await send("logout");
    for (const a of [
      "write",
      "vote",
      "comment",
      "message",
      "follow",
      "plan",
      "importCards",
      "googleRegister",
    ]) {
      expect((await send(a)).status()).toBe(a === "googleRegister" ? 403 : 401);
    }
    const learner = {
      email: "codes@example.org",
      password: "testing-only-password",
    };
    await send("register", {
      ...learner,
      name: "Learner",
      handle: "codes",
      category: "Student",
      private: true,
      domain: 1,
      consent: true,
    });
    const reset = await (await send("reset", learner)).json();
    const readCode = () => read().match(/\r\n(\d{6})\r\n/)?.[1];
    expect(
      (
        await send("code", {
          ...reset,
          code: readCode(),
          password: "changed-password",
        })
      ).status(),
    ).toBe(200);
    expect((await send("write")).status()).toBe(401);
    expect((await send("login", learner)).status()).toBe(403);
    const first = await (await send("otp", learner)).json();
    const old = readCode();
    const second = await (await send("otp", learner)).json();
    expect((await send("code", { ...first, code: old })).status()).toBe(403);
    expect((await send("code", { ...second, code: readCode() })).status()).toBe(
      200,
    );
    expect((await send("code", { ...second, code: readCode() })).status()).toBe(
      403,
    );
    expect(
      (
        await send("mfa", { enabled: true, password: "changed-password" })
      ).status(),
    ).toBe(200);
    await send("logout");
    clear();
    const denied = await (await send("otp", learner)).json();
    expect(read()).toBe("");
    for (let i = 0; i < 6; i++)
      expect(
        (
          await send("code", {
            ...denied,
            code: "000000",
            email: i + "@example.org",
          })
        ).status(),
      ).toBe(i === 5 ? 429 : 403);
  } finally {
    server.close();
  }
});

async function mailbox() {
  let mail = "";
  const server = createServer((socket) => {
    socket.write("220 localhost ESMTP\r\n");
    let data = false;
    socket.on("data", (chunk) => {
      const s = chunk.toString();
      if (data) {
        mail += s;
        if (mail.includes("\r\n.\r\n")) {
          socket.write("250 sent\r\n");
          data = false;
        }
        return;
      }
      if (s.startsWith("DATA")) {
        mail = "";
        data = true;
        socket.write("354 send\r\n");
      } else if (s.startsWith("QUIT")) socket.end("221 bye\r\n");
      else socket.write("250 localhost\r\n");
    });
  });
  await new Promise<void>((resolve) =>
    server.listen(2555, "127.0.0.1", resolve),
  );
  return {
    server,
    read: () => mail,
    clear: () => {
      mail = "";
    },
  };
}
test("verified registration and Google profile completion", async ({
  page,
  browser,
}) => {
  test.skip(
    !process.env.TEST_VERIFIED,
    "Separate server with verification on and a disposable database required",
  );
  const { server, read } = await mailbox();
  const url = "http://localhost:3000";
  try {
    await page.goto("/settings");
    await page.getByText("Create account").click();
    await page
      .getByLabel("Email", { exact: true })
      .fill("verified@example.org");
    await page.getByLabel("Password ·").fill("only-for-fixtures");
    await page.getByLabel("Username").fill("verified_user");
    await page.getByLabel("Display name").fill("Verified Learner");
    await page.getByText("I accept", { exact: false }).click();
    await page.getByText("Join SkillBoost").click();
    const input = page.getByLabel("Six-digit email code");
    await expect(input).toBeVisible();
    const post = await page.request.post("/api", {
      headers: { Origin: url },
      data: { a: "write" },
    });
    expect(post.status()).toBe(401);
    await input.fill(read().match(/\r\n(\d{6})\r\n/)![1]);
    await page.getByRole("button", { name: "Verify", exact: true }).click();
    await expect(page.getByText("Welcome, Verified")).toBeVisible();
    const ticket = randomBytes(32).toString("hex");
    const db = await mysql.createConnection(process.env.DATABASE_URL!);
    try {
      await db.execute(
        "INSERT INTO google_signup VALUES(SHA2(?,256),'test-subject','testgoogle@example.org',NOW()+INTERVAL 10 MINUTE)",
        [ticket],
      );
    } finally {
      await db.end();
    }
    const other = await browser.newContext();
    await other.addCookies([
      { name: "sbJoin", value: ticket, url, httpOnly: true },
    ]);
    const join = await other.newPage();
    await join.goto(url + "/settings");
    await expect(join.getByText("Complete your Google profile")).toBeVisible();
    await join.getByLabel("Username").fill("google_user");
    await join.getByLabel("Display name").fill("Google Learner");
    await join.getByText("I accept", { exact: false }).click();
    await join.getByText("Join SkillBoost").click();
    await expect(join.getByText("Welcome, Google")).toBeVisible();
    expect(
      (
        await other.request.post(url + "/api", {
          headers: { Origin: url },
          data: { a: "disconnect" },
        })
      ).status(),
    ).toBe(403);
    await other.close();
  } finally {
    server.close();
  }
});

test("first install initializes MySQL, verifies the owner and closes setup", async ({
  page,
}) => {
  test.skip(
    !process.env.TEST_INSTALL,
    "Use a new disposable database and SMTP sink",
  );
  const key = process.env.SB_INSTALL_TOKEN!;
  const { server, read, clear } = await mailbox();
  const send = (path: string, b: object) =>
    page.request.post(path, {
      headers: { Origin: "http://localhost:3000" },
      data: b,
    });
  try {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/");
    await expect(page.getByText("Connect your database")).toBeVisible();
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBe(390);
    expect(
      (
        await send("/api/install", { key: "incorrect", action: "connect" })
      ).status(),
    ).toBe(403);
    await page.getByLabel("Private setup key").fill(key);
    if (process.env.TEST_INSTALL_FORM) {
      const fixture = new URL(process.env.TEST_INSTALL_FORM);
      await page.getByLabel("Database name").fill(fixture.pathname.slice(1));
      await page.getByLabel("Database user").fill(fixture.username);
      await page
        .getByLabel("Database password")
        .fill(decodeURIComponent(fixture.password));
      await page.getByLabel("Create the database if missing").check();
    }
    await page.getByText("Connect and initialize").click();
    await expect(page.getByText("Create the first admin")).toBeVisible();
    expect((await send("/api", { a: "register" })).status()).toBe(503);
    await page.getByLabel("Display name").fill("First Owner");
    await page.getByLabel("Username").fill("first_owner");
    await page.getByLabel("Admin email").fill("first-owner@example.org");
    await page.getByLabel("Admin password").fill("test-owner-passphrase");
    await page.getByLabel("Confirm password").fill("test-owner-passphrase");
    await page.getByText("Send verification code").click();
    const code = page.getByLabel("Verification code");
    await expect(code).toBeVisible();
    const otp = () => read().match(/\r\n(\d{6})\r\n/)![1];
    const correct = otp();
    await code.fill(correct === "000000" ? "000001" : "000000");
    await page.getByText("Finish installation").click();
    await expect(page.locator("form [role=alert]")).toContainText("Incorrect");
    await code.fill(correct);
    await page.getByText("Finish installation").click();
    await expect(page.getByText("SkillBoost is installed")).toBeVisible();
    expect(
      (await send("/api/install", { key, action: "connect" })).status(),
    ).toBe(409);
    clear();
    const auth = await (
      await send("/api", {
        a: "login",
        email: "first-owner@example.org",
        password: "test-owner-passphrase",
      })
    ).json();
    expect(
      (
        await send("/api", {
          a: "code",
          challengeId: auth.challengeId,
          code: otp(),
        })
      ).status(),
    ).toBe(200);
    expect((await send("/api", { a: "console" })).status()).toBe(200);
    await page.goto("/");
    await expect(page.getByText("Welcome, First")).toBeVisible();
  } finally {
    server.close();
  }
});

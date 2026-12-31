import { test, expect } from "@playwright/test";
import { createServer } from "node:net";
import { execFileSync } from "node:child_process";
test("privileged login requires a second code and flags reject writes", async ({
  request,
}) => {
  test.skip(!process.env.TEST_SMTP, "Requires dedicated local SMTP sink");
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
        data = true;
        socket.write("354 send\r\n");
      } else if (s.startsWith("QUIT")) socket.end("221 bye\r\n");
      else socket.write("250 localhost\r\n");
    });
  });
  await new Promise<void>((resolve) =>
    server.listen(2555, "127.0.0.1", resolve),
  );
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
    expect((await (await send("login", account)).json()).challenge).toBe(true);
    const code = mail.match(/[0-9a-f]{64}/)?.[0];
    expect(code).toBeTruthy();
    expect((await send("code", { code })).status()).toBe(200);
    expect((await send("admin")).status()).toBe(200);
    expect((await send("ops")).status()).toBe(200);
    if (process.env.SB_DATA_KEY)
      expect((await send("flag", { name: "messaging" })).status()).toBe(200);
    await send("flag", { name: "maintenance" });
    expect((await send("admin")).status()).toBe(200);
    await send("flag", { name: "maintenance" });
    expect((await send("code", { code })).status()).toBe(403);
    await send("flag", { name: "registration" });
    expect(
      (await send("register", { ...account, consent: true })).status(),
    ).toBe(403);
    await send("flag", { name: "registration" });
  } finally {
    server.close();
  }
});

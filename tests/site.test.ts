import { vi, test, afterEach, expect } from "vitest";
import { operations } from "../lib/operations";
import { bulletin } from "../scripts/delivery.mjs";
import type { DB } from "../lib/db";
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});
const db = () =>
  ({
    one: vi.fn().mockResolvedValue({ hits: 1 }),
    q: vi.fn(),
  }) as unknown as DB;
test("contact only accepts the expected hostname and action", async () => {
  vi.stubEnv("TURNSTILE_SITE_KEY", "fixture");
  vi.stubEnv("TURNSTILE_SECRET_KEY", "test");
  vi.stubEnv("APP_URL", "https://example.org");
  const mock = vi.fn();
  vi.stubGlobal("fetch", mock);
  const c = db(),
    data = {
      token: "token",
      email: "someone@example.org",
      subject: "Help",
      body: "Details",
    };
  for (const [hostname, action, success] of [
    ["other.org", "contact", true],
    ["example.org", "other", true],
    ["example.org", "contact", false],
  ]) {
    mock.mockResolvedValueOnce({
      ok: true,
      json: async () => ({ success, hostname, action }),
    });
    await expect(operations(c, "contact", data, null)).rejects.toMatchObject({
      status: 403,
    });
  }
  expect(c.q).not.toHaveBeenCalled();
  mock.mockResolvedValueOnce({
    ok: true,
    json: async () => ({
      success: true,
      hostname: "example.org",
      action: "contact",
    }),
  });
  await operations(c, "contact", data, null);
  expect(c.q).toHaveBeenCalledTimes(2);
});
test("cache purge stays scoped to the application origin", async () => {
  vi.stubEnv("CF_ZONE_ID", "a".repeat(32));
  vi.stubEnv("CF_PURGE_TOKEN", "test");
  vi.stubEnv("APP_URL", "https://example.org");
  const mock = vi
    .fn()
    .mockResolvedValue({ ok: true, json: async () => ({ success: true }) });
  vi.stubGlobal("fetch", mock);
  const c = db();
  await expect(
    operations(c, "purgeCache", { cloud: true }, { role: "moderator" }),
  ).rejects.toMatchObject({ status: 403 });
  expect(mock).not.toHaveBeenCalled();
  await operations(c, "purgeCache", { cloud: true }, { id: 1, role: "admin" });
  const req = JSON.parse(mock.mock.calls[0][1].body);
  expect(
    req.files.every(
      (url: string) => new URL(url).origin === "https://example.org",
    ),
  ).toBe(true);
  expect(req.purge_everything).toBeUndefined();
});
test("announcement HTML escapes submitted content and includes preferences", () => {
  vi.stubEnv("APP_URL", "https://example.org");
  const { html } = bulletin("broadcast", "Testing", "<img src=x>");
  expect(html).not.toContain("<img");
  expect(html).toContain("https://example.org/privacy");
});

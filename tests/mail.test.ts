import { afterEach, expect, test, vi } from "vitest";
import { sendCode, template } from "../lib/mail";
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});
test("Brevo receives a branded multipart message without disclosing codes in subjects", async () => {
  vi.stubEnv("MAIL_FROM", "hello@example.org");
  vi.stubEnv("BREVO_API_KEY", "fixture");
  const request = vi.fn().mockResolvedValue({ ok: true });
  vi.stubGlobal("fetch", request);
  await sendCode("user@example.org", "verify", "001234");
  const [url, init] = request.mock.calls[0];
  expect(url).toBe("https://api.brevo.com/v3/smtp/email");
  expect(init.headers["api-key"]).toBe("fixture");
  const body = JSON.parse(init.body);
  expect(body.sender.name).toBe("SkillBoost");
  expect(body.subject).not.toContain("001234");
  expect(body.htmlContent).toContain("001234");
  expect(body.textContent).toContain("001234");
  expect(template("second", "012345").subject).not.toBe(
    template("reset", "012345").subject,
  );
});
test("provider errors fail closed", async () => {
  vi.stubEnv("MAIL_FROM", "hello@example.org");
  vi.stubEnv("BREVO_API_KEY", "fixture");
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: false, status: 429 }));
  await expect(
    sendCode("user@example.org", "otp", "001234"),
  ).rejects.toMatchObject({ status: 503 });
});

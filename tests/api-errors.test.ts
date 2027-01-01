import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { NextRequest } from "next/server";
import type { Pool } from "mysql2/promise";
import { POST } from "../app/api/route";
import { GET as health } from "../app/api/health/route";
import * as db from "../lib/db";
import { readApiResponse } from "../lib/api-response";

const origin = "https://skillboost.example";
function request(body: string, source = origin) {
  return new NextRequest(origin + "/api", {
    method: "POST",
    headers: {
      origin: source,
      "content-type": "application/json",
      "content-length": String(Buffer.byteLength(body)),
    },
    body,
  });
}
beforeEach(() => {
  vi.stubEnv("APP_URL", origin);
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});
describe("API error handling", () => {
  test("database connection rejection returns no-store JSON without credentials", async () => {
    const acquire = vi
      .fn()
      .mockRejectedValue(
        Object.assign(new Error("secret DSN"), { code: "ECONNREFUSED" }),
      );
    vi.spyOn(db, "pool").mockReturnValue({
      getConnection: acquire,
    } as unknown as Pool);
    const response = await POST(request('{"a":"init"}'));
    expect(response.status).toBe(503);
    expect(response.headers.get("cache-control")).toContain("no-store");
    expect(response.headers.get("content-type")).toContain("application/json");
    expect(await response.json()).toEqual({
      error: "SkillBoost is temporarily unavailable. Please retry later.",
    });
    expect(console.error).toHaveBeenCalledWith(
      expect.stringContaining("ECONNREFUSED"),
    );
    expect(console.error).not.toHaveBeenCalledWith(
      expect.stringContaining("secret DSN"),
    );
  });
  test("foreign origin and malformed JSON are rejected before acquiring a connection", async () => {
    const pool = vi.spyOn(db, "pool");
    expect(
      (await POST(request('{"a":"init"}', "https://other.example"))).status,
    ).toBe(403);
    const response = await POST(request('{"a":'));
    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ error: "Invalid JSON request." });
    expect(pool).not.toHaveBeenCalled();
  });
  test("rollback failure cannot swallow a JSON error or leave the connection open", async () => {
    const connection = {
      beginTransaction: vi.fn().mockResolvedValue(undefined),
      execute: vi
        .fn()
        .mockRejectedValue(
          Object.assign(new Error("SQL details"), { code: "ER_NO_SUCH_TABLE" }),
        ),
      rollback: vi.fn().mockRejectedValue(new Error("broken connection")),
      destroy: vi.fn(),
      release: vi.fn(),
    };
    vi.spyOn(db, "pool").mockReturnValue({
      getConnection: vi.fn().mockResolvedValue(connection),
    } as unknown as Pool);
    const response = await POST(request('{"a":"init"}'));
    expect(response.status).toBe(503);
    expect(await response.json()).toHaveProperty("error");
    expect(connection.rollback).toHaveBeenCalledOnce();
    expect(connection.destroy).toHaveBeenCalledOnce();
    expect(connection.release).toHaveBeenCalledOnce();
  });
  test("missing database configuration returns JSON readiness failure", async () => {
    vi.stubEnv("DATABASE_URL", "");
    const response = await health();
    expect(response.status).toBe(503);
    expect(response.headers.get("cache-control")).toContain("no-store");
    expect(await response.json()).toEqual({ ok: false });
    expect(console.error).toHaveBeenCalledWith(
      expect.stringContaining("DB_CONFIG_MISSING"),
    );
  });
});
describe("browser response handling", () => {
  test.each(["", "<html>Internal server error</html>"])(
    "handles non-JSON 500 responses",
    async (body) => {
      await expect(
        readApiResponse(new Response(body, { status: 500 })),
      ).rejects.toThrow("HTTP 500");
    },
  );
  test("handles invalid JSON from successful HTTP response", async () => {
    await expect(readApiResponse(new Response("not json"))).rejects.toThrow(
      "invalid response",
    );
  });
  test("keeps server validation messages", async () => {
    await expect(
      readApiResponse(
        Response.json({ error: "Sign in first" }, { status: 401 }),
      ),
    ).rejects.toThrow("Sign in first");
  });
  test("returns valid API payloads", async () => {
    await expect(readApiResponse(Response.json({ me: null }))).resolves.toEqual(
      { me: null },
    );
  });
});

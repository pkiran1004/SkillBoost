import { test, vi, expect } from "vitest";
import { mkdtemp, writeFile, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
vi.mock("google-auth-library", () => ({
  OAuth2Client: class {
    setCredentials() {}
    async getAccessToken() {
      return { token: "fixture" };
    }
  },
}));
test("Drive uploads in chunks and retrieves the named file without overwriting a local copy", async () => {
  const folder = await mkdtemp(join(tmpdir(), "sb-drive-"));
  const file = join(folder, "sample.sbk"),
    download = join(folder, "retrieved.sbk");
  try {
    for (const key of [
      "DRIVE_CLIENT_ID",
      "DRIVE_CLIENT_SECRET",
      "DRIVE_REFRESH_TOKEN",
    ])
      vi.stubEnv(key, "test");
    const { drive } = await import("../scripts/drive.mjs");
    await writeFile(file, Buffer.alloc(4194306));
    const request = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(null, {
          headers: { Location: "https://www.googleapis.com/upload/session" },
        }),
      )
      .mockResolvedValueOnce(
        new Response(null, {
          status: 308,
          headers: { Range: "bytes=0-4194303" },
        }),
      )
      .mockResolvedValueOnce(Response.json({ id: "file" }));
    vi.stubGlobal("fetch", request);
    await drive("upload", "sample.sbk", file);
    expect(request.mock.calls[2][1].headers["Content-Range"]).toBe(
      "bytes 4194304-4194305/4194306",
    );
    for (let i = 0; i < 2; i++)
      request
        .mockResolvedValueOnce(
          Response.json({ files: [{ name: "sample.sbk", id: "file" }] }),
        )
        .mockResolvedValueOnce(new Response("fixture"));
    await drive("download", "sample.sbk", download);
    expect(await readFile(download, "utf8")).toBe("fixture");
    await expect(
      drive("download", "sample.sbk", download),
    ).rejects.toMatchObject({ code: "EEXIST" });
  } finally {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
    await rm(folder, { force: true, recursive: true });
  }
});

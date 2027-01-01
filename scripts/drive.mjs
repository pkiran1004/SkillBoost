import { OAuth2Client } from "google-auth-library";
import { createWriteStream } from "node:fs";
import { open, stat } from "node:fs/promises";
import { pipeline } from "node:stream/promises";
const {
  DRIVE_CLIENT_ID,
  DRIVE_CLIENT_SECRET,
  DRIVE_REFRESH_TOKEN,
  DRIVE_FOLDER_ID,
} = process.env;
export async function drive(op, name, path) {
  if (!DRIVE_CLIENT_ID || !DRIVE_CLIENT_SECRET || !DRIVE_REFRESH_TOKEN)
    throw Error("Drive credentials missing");
  const auth = new OAuth2Client(DRIVE_CLIENT_ID, DRIVE_CLIENT_SECRET);
  auth.setCredentials({ refresh_token: DRIVE_REFRESH_TOKEN });
  const request = async (url, init = {}) => {
    const { token } = await auth.getAccessToken();
    const r = await fetch(url, {
      ...init,
      headers: { ...init.headers, Authorization: "Bearer " + token },
      redirect: "error",
      signal: AbortSignal.timeout(120000),
    });
    if (!r.ok && r.status !== 308)
      throw Error("Drive request failed " + r.status);
    return r;
  };
  const base = "https://www.googleapis.com/drive/v3/files";
  if (op === "upload") {
    const { size } = await stat(path);
    const r = await request(
      "https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable",
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Upload-Content-Length": String(size),
        },
        body: JSON.stringify({
          name,
          ...(DRIVE_FOLDER_ID ? { parents: [DRIVE_FOLDER_ID] } : {}),
        }),
      },
    );
    const url = new URL(r.headers.get("location"));
    if (url.origin !== "https://www.googleapis.com")
      throw Error("Invalid Drive endpoint");
    const fd = await open(path, "r");
    try {
      let offset = 0;
      while (offset < size) {
        const buf = Buffer.alloc(Math.min(4194304, size - offset));
        const { bytesRead } = await fd.read(buf, 0, buf.length, offset);
        if (bytesRead !== buf.length) throw Error("Short read");
        const end = offset + bytesRead;
        const sent = await request(url, {
          method: "PUT",
          headers: {
            "Content-Range": "bytes " + offset + "-" + (end - 1) + "/" + size,
          },
          body: buf,
        });
        if (sent.status === 308) {
          const next =
            Number(sent.headers.get("range")?.match(/^bytes=0-(\d+)$/)?.[1]) +
            1;
          if (!(next > offset && next <= end && next < size))
            throw Error("Incomplete Drive transfer");
          offset = next;
        } else {
          if (end !== size || !(await sent.json()).id)
            throw Error("Drive upload incomplete");
          return;
        }
      }
    } finally {
      await fd.close();
    }
  } else {
    const params = new URLSearchParams({
      q: "trashed=false and name='" + name + "'",
      fields: "files(id,name)",
      orderBy: "createdTime desc",
      pageSize: "1",
    });
    const f = (await (await request(base + "?" + params)).json()).files?.[0];
    if (!f || f.name !== name) throw Error("Drive archive unavailable");
    await pipeline(
      (await request(base + "/" + encodeURIComponent(f.id) + "?alt=media"))
        .body,
      createWriteStream(path, { mode: 0o600, flags: "wx" }),
    );
  }
}

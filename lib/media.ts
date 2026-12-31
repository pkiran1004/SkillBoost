import sharp from "sharp";
import { randomUUID } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import { isAbsolute, join } from "node:path";
import { check } from "./db";
export function location(key: string) {
  const root = process.env.MEDIA_DIR;
  check(
    root &&
      isAbsolute(root) &&
      !root.includes("/public") &&
      /^[a-f0-9-]{36}$/.test(key),
    "Protected storage unavailable",
  );
  return join(root, key + ".webp");
}
export async function upload(image: string, external: boolean) {
  check(
    /^data:image\/webp;base64,/.test(image) && image.length < 2800000,
    "Expected WebP under 2 MB",
  );
  const src = Buffer.from(image.split(",")[1], "base64");
  const pipeline = sharp(src, {
    limitInputPixels: 12000000,
    failOn: "warning",
  });
  const meta = await pipeline.metadata();
  check(
    meta.format === "webp" && (!meta.pages || meta.pages === 1),
    "Invalid image",
  );
  const data = await pipeline
    .rotate()
    .resize(1600, 1600, { fit: "inside", withoutEnlargement: true })
    .webp({ quality: 83 })
    .toBuffer();
  const key = randomUUID(),
    path = location(key);
  await mkdir(process.env.MEDIA_DIR!, { recursive: true, mode: 0o700 });
  await writeFile(path, data, { flag: "wx", mode: 0o600 });
  let url = null;
  if (external && process.env.IMGBB_API_KEY)
    try {
      const res = await fetch("https://api.imgbb.com/1/upload", {
        method: "POST",
        redirect: "error",
        signal: AbortSignal.timeout(5000),
        body: new URLSearchParams({
          key: process.env.IMGBB_API_KEY,
          image: data.toString("base64"),
        }),
      });
      const value = (await res.json()).data?.url;
      if (
        res.ok &&
        /^https:\/\/i\.ibb\.co\/[\w./-]+$/.test(value) &&
        value.length <= 255
      )
        url = value;
    } catch {
      /* Keep local copy */
    }
  return { key, url, bytes: data.length };
}

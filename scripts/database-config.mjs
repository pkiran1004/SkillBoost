import { homedir } from "node:os";
import { isAbsolute, join, resolve, sep } from "node:path";
import { createHash, randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import {
  mkdir,
  writeFile,
  unlink,
  link,
  realpath,
  stat,
} from "node:fs/promises";

// The web process and scheduled workers must resolve the same private file.
function folder() {
  const site = createHash("sha256")
    .update(process.env.APP_URL || "")
    .digest("hex")
    .slice(0, 24);
  const base = process.env.SB_CONFIG_DIR || join(homedir(), ".skillboost");
  if (!isAbsolute(base)) throw Error("Private config path must be absolute");
  const dir = resolve(base, site);
  if (
    dir.startsWith(process.cwd() + sep) ||
    dir
      .split(sep)
      .some((x) => ["public", "public_html", "www", ".next"].includes(x))
  )
    throw Error("Private config path required");
  return dir;
}
let saved;
export function databaseURL() {
  if (process.env.DATABASE_URL) return process.env.DATABASE_URL;
  if (!process.env.APP_URL) return undefined;
  const dir = folder();
  if (saved?.dir === dir) return saved.uri;
  try {
    const uri = readFileSync(join(dir, "mysql.url"), "utf8").trim();
    if (!uri.startsWith("mysql://")) throw Error("Invalid database file");
    saved = { dir, uri };
    return uri;
  } catch (e) {
    if (e.code !== "ENOENT") throw e;
  }
}
export async function saveDatabase(uri) {
  const dir = folder();
  await mkdir(dir, { recursive: true, mode: 0o700 });
  if ((await realpath(dir)) !== dir || (await stat(dir)).mode & 0o077)
    throw Error("Unsafe configuration folder");
  const tmp = join(dir, randomUUID());
  try {
    await writeFile(tmp, uri, { flag: "wx", mode: 0o600 });
    await link(tmp, join(dir, "mysql.url"));
  } finally {
    await unlink(tmp).catch(() => {});
  }
}

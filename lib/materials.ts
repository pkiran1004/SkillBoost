import { z } from "zod";
import { createHmac, timingSafeEqual } from "node:crypto";
import { join, isAbsolute, resolve, sep } from "node:path";
import { unlink } from "node:fs/promises";
import { execFile } from "node:child_process";
import { type DB, check } from "./db";

export const metadata = z.object({
  title: z.string().trim().min(1).max(120),
  subject: z.string().trim().max(80),
  domain: z.number().int().positive(),
  audience: z.enum(["me", "followers", "public"]),
});
export const maxBytes = 5 * 1024 * 1024;
export function materialPath(key: string) {
  const root = process.env.MEDIA_DIR;
  check(
    root &&
      isAbsolute(root) &&
      !resolve(root)
        .split(sep)
        .some((p) =>
          ["public", "public_html", ".next"].includes(p.toLowerCase()),
        ) &&
      z.uuid().safeParse(key).success,
    "Set a protected storage directory outside the web root.",
  );
  return join(root, "materials", key);
}
export async function purge(keys: string[], q: DB["q"]) {
  for (const key of keys) {
    try {
      await unlink(materialPath(key)).catch((e) => {
        if (e.code !== "ENOENT") throw e;
      });
      await q("DELETE FROM material_cleanup WHERE storageKey=?", key);
    } catch {
      console.warn("material_cleanup_queued");
    }
  }
}
export async function validateFile(bytes: Buffer, ext: string) {
  check(
    bytes.length > 0 && bytes.length <= maxBytes,
    "Choose a nonempty file up to 5 MB.",
    413,
  );
  if (ext === "pdf") {
    check(
      bytes.subarray(0, 5).toString() === "%PDF-" &&
        bytes.subarray(-2048).includes("%%EOF"),
      "This file does not appear to be a complete PDF.",
      400,
    );
    const valid = await new Promise<boolean>((done) => {
      const child = execFile(
        process.execPath,
        [
          "--max-old-space-size=96",
          join(process.cwd(), "scripts/check-pdf.cjs"),
        ],
        {
          env: { NODE_ENV: "production" },
          timeout: 6000,
          killSignal: "SIGKILL",
          maxBuffer: 8192,
        },
        (err) => done(!err),
      );
      child.stdin?.on("error", () => done(false));
      child.stdin?.end(bytes);
    });
    check(
      valid,
      "Choose an unencrypted PDF with up to 200 pages and no scripts or embedded files.",
      400,
    );
  } else {
    check(["txt", "md"].includes(ext), "Choose PDF, TXT or Markdown.", 400);
    let text = "";
    try {
      text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    } catch {}
    check(
      text.trim() && !text.includes("\0") && !text.startsWith("%PDF-"),
      "Choose a UTF-8 text file.",
      400,
    );
  }
}
export async function validateMeta(db: DB, me: any, input: unknown) {
  const m = metadata.parse(input);
  check(
    m.audience !== "public" || !me.private,
    "Private profiles may share with followers only.",
  );
  check(
    await db.one("SELECT id FROM domains WHERE active=1 AND id=?", m.domain),
    "Choose an active category.",
  );
  return m;
}
const fields =
  "COALESCE(fp.downloadable,1) downloadable,COALESCE(fp.watermark,0) watermark,m.uuid,m.id,m.owner,m.title,m.domain,m.subject,m.extension,m.bytes,m.audience,m.rev,m.created,u.handle,d.name AS category";
const source = ` FROM materials m JOIN users u ON u.id=m.owner JOIN domains d ON d.id=m.domain LEFT JOIN file_policy fp ON fp.material=m.id
WHERE u.disabled=0 AND (m.owner=? OR ((m.audience='public' AND u.private=0 OR m.audience='followers' AND EXISTS(SELECT 1 FROM links WHERE src=? AND dst=m.owner AND state='accepted'))
AND NOT EXISTS(SELECT 1 FROM links WHERE state='blocked' AND ((src=? AND dst=m.owner) OR (dst=? AND src=m.owner)))))`;
export async function authorized(db: DB, id: number, uuid: string) {
  const row = await db.one(
    "SELECT " + fields + ",m.storageKey" + source + " AND m.uuid=?",
    id,
    id,
    id,
    id,
    z.uuid().parse(uuid),
  );
  check(row, "Material unavailable or access has changed.", 404);
  return row;
}
export function sign(sid: string, uuid: string, rev: number, expires: number) {
  return createHmac("sha256", sid)
    .update([uuid, rev, expires].join("/"))
    .digest("hex");
}
export function validLink(sid: string, row: any, expires: number, sig: string) {
  return (
    expires > Date.now() &&
    expires <= Date.now() + 300000 &&
    /^[a-f0-9]{64}$/.test(sig) &&
    timingSafeEqual(
      Buffer.from(sig),
      Buffer.from(sign(sid, row.uuid, row.rev, expires)),
    )
  );
}
export async function materials(
  db: DB,
  me: any,
  a: string,
  b: any,
  flags: any,
  removed: string[],
) {
  const { one, q, sid } = db,
    id = me.id;
  check(
    flags.materials || a === "removeMaterial",
    "Study materials are disabled.",
  );
  if (a === "materials") {
    let query =
      "SELECT (SELECT starred FROM file_history fh WHERE fh.uid=" +
      id +
      " AND fh.material=m.id) starred,(SELECT opened FROM file_history fh WHERE fh.uid=" +
      id +
      " AND fh.material=m.id) opened," +
      fields +
      source;
    if (b.tab === "stars")
      query +=
        " AND EXISTS(SELECT 1 FROM file_history WHERE uid=" +
        id +
        " AND material=m.id AND starred=1)";
    if (b.tab === "history")
      query +=
        " AND EXISTS(SELECT 1 FROM file_history WHERE uid=" +
        id +
        " AND material=m.id AND opened IS NOT NULL)";
    const args: any[] = [id, id, id, id];
    if (b.uuid) {
      query += " AND m.uuid=?";
      args.push(z.uuid().parse(b.uuid));
    }
    if (b.mine) {
      query += " AND m.owner=?";
      args.push(id);
    }
    if (b.domain) {
      query += " AND m.domain=?";
      args.push(z.number().int().positive().parse(b.domain));
    }
    if (b.search) {
      query += " AND CONCAT_WS(' ',m.title,m.subject,d.name,u.handle) LIKE ?";
      args.push("%" + z.string().max(80).parse(b.search) + "%");
    }
    if (b.before) {
      query += " AND m.id<?";
      args.push(z.number().int().positive().parse(b.before));
    }
    const rows = await q(query + " ORDER BY m.id DESC LIMIT 21", ...args);
    return {
      items: rows.slice(0, 20),
      next: rows.length > 20 ? rows[19].id : 0,
      used: Number(
        (
          await one(
            "SELECT COALESCE(SUM(bytes),0) n FROM materials WHERE owner=?",
            id,
          )
        ).n,
      ),
    };
  }
  const row = await authorized(db, id, b.uuid);
  if (a === "bookmarkFile") {
    await q(
      "INSERT INTO file_history(uid,material,starred) VALUES(?,?,1) ON DUPLICATE KEY UPDATE starred=1-starred",
      id,
      row.id,
    );
    return {};
  }
  if (a === "download") {
    check(
      row.owner === id || row.downloadable,
      "The owner disabled downloads.",
    );
    const expires = Date.now() + 300000;
    return {
      url:
        "/api/materials?uuid=" +
        row.uuid +
        "&expires=" +
        expires +
        "&sig=" +
        sign(sid, row.uuid, row.rev, expires),
    };
  }
  check(row.owner === id);
  check(row.rev === b.rev, "This file changed. Refresh and retry.", 409);
  if (a === "removeMaterial") {
    await q("INSERT IGNORE INTO material_cleanup VALUES(?)", row.storageKey);
    await q("DELETE FROM materials WHERE uuid=? AND owner=?", row.uuid, id);
    removed.push(row.storageKey);
  } else if (a === "editMaterial") {
    const m = await validateMeta(db, me, b);
    await q(
      "REPLACE INTO file_policy VALUES(?,?,?)",
      row.id,
      b.downloadable === undefined ? row.downloadable : !!b.downloadable,
      !!b.watermark,
    );
    await q(
      "UPDATE materials SET domain=?,title=?,subject=?,audience=?,rev=rev+1 WHERE uuid=? AND owner=?",
      m.domain,
      m.title,
      m.subject,
      m.audience,
      row.uuid,
      id,
    );
  } else if (a === "importCards") {
    const cards = z
      .array(
        z.object({
          title: z.string().trim().min(1).max(150),
          body: z.string().trim().min(1).max(3500),
        }),
      )
      .min(1)
      .max(40)
      .parse(b.cards);
    for (const c of cards)
      await q(
        "INSERT INTO cards(owner,domain,tech,topic,title,body,kind,answer,difficulty,audience,status) VALUES(?,?,?,'',?,?,'Lesson','','Beginner','me','note')",
        id,
        row.domain,
        row.subject,
        c.title,
        c.body,
      );
    return { count: cards.length };
  }
  return {};
}

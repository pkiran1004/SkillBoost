import { execFile } from "node:child_process";
import { NextRequest } from "next/server";
import { randomUUID } from "node:crypto";
import { dirname } from "node:path";
import { mkdir, readFile, unlink, writeFile } from "node:fs/promises";
import {
  check,
  context,
  pool,
  Failure,
  databaseUnavailable,
  logFailure,
  rollback,
} from "../../../lib/db";
import type { PoolConnection } from "mysql2/promise";
import {
  authorized,
  materialPath,
  maxBytes,
  validateMeta,
  validateFile,
  validLink,
} from "../../../lib/materials";
export const dynamic = "force-dynamic";
const headers = {
  "Cache-Control": "private, no-store",
  "X-Content-Type-Options": "nosniff",
  "Cross-Origin-Resource-Policy": "same-origin",
  "Content-Security-Policy": "default-src 'none'; sandbox",
};
export async function GET(req: NextRequest) {
  let c: PoolConnection | undefined;
  try {
    c = await pool().getConnection();
    const db = context(c, req),
      me = await db.session(),
      p = req.nextUrl.searchParams;
    check(
      me &&
        (await db.one(
          "SELECT name FROM flags WHERE name='materials' AND enabled=1",
        )),
    );
    const row = await authorized(db, me.id, p.get("uuid") || "");
    check(
      !(await db.one(
        "SELECT name FROM flags WHERE name='maintenance' AND enabled=1",
      )),
    );
    check(row.owner === me.id || row.downloadable);
    check(validLink(db.sid, row, Number(p.get("expires")), p.get("sig") || ""));
    let file: Buffer = await readFile(materialPath(row.storageKey));
    if (row.watermark && row.extension === "pdf" && row.owner !== me.id) {
      const { PDFDocument, rgb } = await import("pdf-lib");
      const pdf = await PDFDocument.load(file);
      for (const page of pdf.getPages())
        page.drawText(
          "SkillBoost / @" +
            me.handle +
            " / " +
            new Date().toISOString().slice(0, 10),
          { x: 12, y: 12, size: 9, color: rgb(0.28, 0.28, 0.42), opacity: 0.7 },
        );
      file = Buffer.from(await pdf.save());
    }
    await db.q(
      "INSERT INTO file_history(uid,material,opened) VALUES(?,?,NOW()) ON DUPLICATE KEY UPDATE opened=NOW()",
      me.id,
      row.id,
    );
    const name =
      row.title.replace(/[^a-z0-9 _-]/gi, "_").slice(0, 90) +
      "." +
      row.extension;
    return new Response(new Uint8Array(file), {
      headers: {
        ...headers,
        "Content-Type": "application/octet-stream",
        "Content-Disposition": 'attachment; filename="' + name + '"',
        "Content-Length": String(file.length),
      },
    });
  } catch (e) {
    const unavailable = !c || databaseUnavailable(e);
    if (unavailable) logFailure("/api/materials", c ? "query" : "connect", e);
    return new Response(null, { status: unavailable ? 503 : 404, headers });
  } finally {
    c?.release();
  }
}
export async function POST(req: NextRequest) {
  let c: PoolConnection | undefined;
  let written = "";
  try {
    check(
      process.env.APP_URL &&
        req.headers.get("origin") === process.env.APP_URL &&
        req.headers.get("content-type")?.startsWith("multipart/form-data;"),
      "Invalid request.",
    );
    check(
      Number(req.headers.get("content-length") || Infinity) <= maxBytes + 16384,
      "Maximum file size is 5 MB.",
      413,
    );
    c = await pool().getConnection();
    const db = context(c, req),
      { one, q } = db;
    await c.beginTransaction();
    const me = await db.session();
    check(me, "Sign in to upload.", 401);
    check(
      !(await one(
        "SELECT name FROM flags WHERE name='maintenance' AND enabled=1",
      )),
      "Maintenance in progress.",
    );
    check(
      await one("SELECT name FROM flags WHERE name='materials' AND enabled=1"),
      "Uploads disabled.",
    );
    const bucket =
      "materials-" + me.id + "-" + Math.floor(Date.now() / 3600000);
    await q(
      "INSERT INTO limits_store VALUES(?,1,NOW()+INTERVAL 1 HOUR) ON DUPLICATE KEY UPDATE hits=hits+1",
      bucket,
    );
    const count = await one(
      "SELECT hits FROM limits_store WHERE bucket=?",
      bucket,
    );
    await c.commit();
    check(count.hits <= 30, "Hourly upload limit reached.", 429);
    const form = await req.formData(),
      file = form.get("file");
    check(file instanceof File, "Select a document.", 400);
    const ext = file.name.split(".").pop()?.toLowerCase() || "";
    const bytes = Buffer.from(await file.arrayBuffer());
    if (process.env.CLAMSCAN_PATH) {
      const clean = await new Promise<boolean>((done) => {
        const child = execFile(
          process.env.CLAMSCAN_PATH!,
          ["--no-summary", "-"],
          {
            timeout: 12000,
            killSignal: "SIGKILL",
            env: { NODE_ENV: "production" },
          },
          (err) => done(!err),
        );
        child.stdin?.on("error", () => done(false));
        child.stdin?.end(bytes);
      });
      check(clean, "Malware scan failed or detected unsafe content.");
    }
    await validateFile(bytes, ext);
    await c.beginTransaction();
    const current = await db.session();
    check(current?.id === me.id);
    const meta = await validateMeta(db, current, {
      ...Object.fromEntries(form),
      domain: Number(form.get("domain")),
    });
    check(
      await one(
        "SELECT name FROM flags WHERE name='materials' AND enabled=1 FOR UPDATE",
      ),
    );
    const usage = await one(
      "SELECT SUM(bytes) total,SUM(IF(owner=?,bytes,0)) personal FROM materials",
      me.id,
    );
    check(
      Number(usage.personal) + file.size <= 100 * 1024 * 1024 &&
        Number(usage.total) + file.size <= 2 * 1024 ** 3,
      "Storage limit reached. Remove files or contact the administrator.",
    );
    const key = randomUUID(),
      uuid = randomUUID(),
      path = materialPath(key);
    await mkdir(dirname(path), { recursive: true, mode: 0o700 });
    await writeFile(path, bytes, { flag: "wx", mode: 0o600 });
    written = path;
    await q(
      "INSERT INTO materials(uuid,storageKey,owner,domain,title,subject,extension,bytes,audience) VALUES(?,?,?,?,?,?,?,?,?)",
      uuid,
      key,
      me.id,
      meta.domain,
      meta.title,
      meta.subject,
      ext,
      file.size,
      meta.audience,
    );
    await q(
      "INSERT INTO file_policy SELECT id,?,? FROM materials WHERE uuid=?",
      form.get("downloadable") !== "false",
      form.get("watermark") === "true",
      uuid,
    );
    await c.commit();
    written = "";
    return Response.json({ uuid }, { headers, status: 201 });
  } catch (e: any) {
    if (c) await rollback(c, "/api/materials");
    const unavailable =
      !(e instanceof Failure) && (!c || databaseUnavailable(e));
    if (unavailable) logFailure("/api/materials", c ? "query" : "connect", e);
    if (written)
      await unlink(written).catch(() => console.warn("untracked_material"));
    return Response.json(
      {
        error:
          e instanceof Failure
            ? e.message
            : unavailable
              ? "SkillBoost is temporarily unavailable. Please retry later."
              : "Upload failed. Check the file and category.",
      },
      {
        headers,
        status: e instanceof Failure ? e.status : unavailable ? 503 : 400,
      },
    );
  } finally {
    c?.release();
  }
}

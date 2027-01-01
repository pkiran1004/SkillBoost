import { NextRequest } from "next/server";
import { pool, context, visible, join } from "../../../lib/db";
import { location } from "../../../lib/media";
import { readFile } from "node:fs/promises";
export async function GET(req: NextRequest) {
  const c = await pool().getConnection();
  try {
    const db = context(c, req),
      id = (await db.session())?.id || 0;
    const p = req.nextUrl.searchParams;
    if (
      (await db.one(
        "SELECT name FROM flags WHERE name='maintenance' AND enabled=1",
      )) &&
      !["super", "admin"].includes((await db.session())?.role)
    )
      return new Response(null, { status: 503 });
    if (p.has("photo") && !id) return new Response(null, { status: 404 });
    const field = p.get("photo") === "cover" ? "cover" : "avatar";
    const card = p.has("photo")
      ? await db.one(
          "SELECT x." +
            field +
            " media FROM preferences x JOIN users u ON x.uid=u.id WHERE u.id=? AND u.disabled=0 AND (u.id=? OR u.private=0 OR EXISTS(SELECT 1 FROM links WHERE src=? AND dst=u.id AND state='accepted')) AND NOT EXISTS(SELECT 1 FROM links WHERE state='blocked' AND ((src=? AND dst=u.id) OR (dst=? AND src=u.id)))",
          Number(p.get("id")),
          id,
          id,
          id,
          id,
        )
      : p.has("slide")
        ? await db.one(
            "SELECT s.storageKey media" +
              join +
              " JOIN slides s ON s.card=c.id WHERE c.id=? AND s.positionNo=? AND " +
              visible(id),
            Number(p.get("id")),
            Number(p.get("slide")),
          )
        : await db.one(
            "SELECT c.media" + join + "WHERE c.id=? AND " + visible(id),
            Number(req.nextUrl.searchParams.get("id")) || 0,
          );
    if (card?.media)
      return new Response(
        new Uint8Array(await readFile(location(card.media))),
        {
          headers: {
            "Content-Type": "image/webp",
            "Cache-Control": "private, no-store",
          },
        },
      );
  } catch {
  } finally {
    c.release();
  }
  return new Response(null, { status: 404 });
}

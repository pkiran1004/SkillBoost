import { NextRequest } from "next/server";
import { pool, context, visible, join } from "../../../lib/db";
import { location } from "../../../lib/media";
import { readFile } from "node:fs/promises";
export async function GET(req: NextRequest) {
  const c = await pool().getConnection();
  try {
    const db = context(c, req),
      id = (await db.session())?.id || 0;
    const card = await db.one(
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

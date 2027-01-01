import { health, logFailure } from "../../../lib/db";
export const dynamic = "force-dynamic";
const headers = { "Cache-Control": "private, no-store" };
export async function GET() {
  try {
    await health();
    return Response.json({ ok: true }, { headers });
  } catch (e) {
    logFailure("/api/health", "readiness", e);
    return Response.json({ ok: false }, { status: 503, headers });
  }
}

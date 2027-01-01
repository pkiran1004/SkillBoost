import { installed, localFixtures } from "../../../lib/installation";
import { NextRequest, NextResponse } from "next/server";
import { OAuth2Client } from "google-auth-library";
import {
  pool,
  context,
  hash,
  token,
  check,
  databaseUnavailable,
  logFailure,
  rollback,
} from "../../../lib/db";
import type { PoolConnection } from "mysql2/promise";
import { login } from "../../../lib/auth";
export async function GET(req: NextRequest) {
  const { APP_URL, GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET } = process.env;
  if (!APP_URL || !GOOGLE_CLIENT_ID || !GOOGLE_CLIENT_SECRET)
    return new Response(null, { status: 404 });
  const secure = APP_URL.startsWith("https://");
  const client = new OAuth2Client(
    GOOGLE_CLIENT_ID,
    GOOGLE_CLIENT_SECRET,
    APP_URL + "/api/google",
  );
  let c: PoolConnection | undefined;
  try {
    c = await pool().getConnection();
    if (!localFixtures())
      check(await installed(c), "Complete first-time installation first.", 503);
    const db = context(c, req),
      { one, q } = db,
      params = req.nextUrl.searchParams,
      code = params.get("code");
    const me = await db.session();
    check(!params.has("error"));
    if (!code) {
      check(req.headers.get("sec-fetch-site") === "same-origin");
      const state = token(),
        nonce = token();
      await q(
        "INSERT INTO oauth_states VALUES(?,?,?,NOW()+INTERVAL 5 MINUTE)",
        hash(state),
        me?.id || null,
        nonce,
      );
      const res = NextResponse.redirect(
        client.generateAuthUrl({
          scope: ["openid", "email"],
          state,
          nonce,
          prompt: "select_account",
        } as any),
      );
      res.cookies.set("sbState", state, {
        httpOnly: true,
        secure,
        sameSite: "lax",
        maxAge: 300,
        path: "/api/google",
      });
      return res;
    }
    const state = params.get("state");
    check(state && state === req.cookies.get("sbState")?.value);
    const row = await one(
      "SELECT * FROM oauth_states WHERE stateHash=? AND expires>NOW()",
      hash(state),
    );
    check(row && row.uid === (me?.id || null));
    check(
      (await q("DELETE FROM oauth_states WHERE stateHash=?", hash(state)))
        .affectedRows,
    );
    const { tokens } = await client.getToken(code);
    check(tokens.id_token);
    const claims = (
      await client.verifyIdToken({
        idToken: tokens.id_token,
        audience: GOOGLE_CLIENT_ID,
      })
    ).getPayload();
    check(
      claims?.sub &&
        claims.email &&
        claims.email_verified === true &&
        (claims as any).nonce === row.nonce,
    );
    await c.beginTransaction();
    const res = NextResponse.redirect(APP_URL + (me ? "/privacy" : "/"));
    if (me) {
      check((await db.session())?.id === me.id);
      check(
        await one(
          "SELECT id FROM users WHERE id=? AND email=? AND verified=1",
          me.id,
          claims.email,
        ),
      );
      await q("INSERT INTO identities VALUES(?,?)", me.id, claims.sub);
    } else {
      const u = await one(
        "SELECT u.id FROM users u JOIN identities i ON i.uid=u.id LEFT JOIN preferences p ON p.uid=u.id WHERE i.subject=? AND u.role='learner' AND u.disabled=0 AND u.verified=1 AND COALESCE(p.mfa,0)=0 AND NOT EXISTS(SELECT 1 FROM flags WHERE name='maintenance' AND enabled=1) FOR UPDATE",
        claims.sub,
      );
      if (!u) {
        check(!(await one("SELECT id FROM users WHERE email=?", claims.email)));
        check(
          !(await one(
            "SELECT uid FROM identities WHERE subject=?",
            claims.sub,
          )),
        );
        check(
          (await one("SELECT enabled FROM flags WHERE name='registration'"))
            ?.enabled &&
            !(await one("SELECT enabled FROM flags WHERE name='maintenance'"))
              ?.enabled,
        );
        const ticket = token();
        await q(
          "INSERT INTO google_signup VALUES(?,?,?,NOW()+INTERVAL 10 MINUTE)",
          hash(ticket),
          claims.sub,
          claims.email,
        );
        const join = NextResponse.redirect(APP_URL + "/settings");
        join.cookies.set("sbJoin", ticket, {
          httpOnly: true,
          secure,
          sameSite: "lax",
          maxAge: 600,
          path: "/",
        });
        await c.commit();
        return join;
      }
      const { cookie } = await login(db, u.id);
      res.cookies.set("sb", cookie, {
        httpOnly: true,
        secure,
        sameSite: "lax",
        maxAge: 604800,
        path: "/",
      });
    }
    await c.commit();
    return res;
  } catch (e) {
    if (!c || databaseUnavailable(e))
      logFailure("/api/google", c ? "query" : "connect", e);
    if (c) await rollback(c, "/api/google");
    return NextResponse.redirect(APP_URL + "/settings?google=unavailable");
  } finally {
    c?.release();
  }
}

import Link from "next/link";
import Workspace from "../workspace";
import Installer from "../installer";
import { setupStatus } from "../../lib/installation";
import { databaseURL } from "../../scripts/database-config.mjs";
export const dynamic = "force-dynamic";
export default async function Page() {
  const status = await setupStatus().catch(() => "offline");
  if (status === "ready") return <Workspace />;
  if (status === "offline")
    return (
      <div className="shell install">
        <section className="panel stack">
          <h1>SkillBoost is temporarily unavailable</h1>
          <p>
            The database could not be reached. Your existing setup is protected.
            Check the server connection and retry.
          </p>
          <Link href="/" prefetch={false}>
            Retry connection
          </Link>
        </section>
      </div>
    );
  return (
    <Installer
      configured={!!databaseURL()}
      pinned={!!process.env.SB_DB_HOST}
      enabled={
        !!process.env.APP_URL &&
        (process.env.SB_INSTALL_TOKEN?.length || 0) >= 32
      }
    />
  );
}

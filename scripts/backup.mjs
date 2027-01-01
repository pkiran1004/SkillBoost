import env from "@next/env";
import { databaseURL } from "./database-config.mjs";
env.loadEnvConfig(process.cwd());
const configured = databaseURL();
if (configured) process.env.DATABASE_URL = configured;

const [op = "create", name] = process.argv.slice(2);
if (/^\d{17}$/.test(name || "") && ["verify", "restore"].includes(op))
  await import("./legacy-backup.mjs");
else {
  const { runArchive } = await import("./archive.mjs");
  try {
    console.log(
      op,
      "complete",
      await runArchive(op === "create" ? name || "full" : op, name),
    );
  } catch (e) {
    console.error("Backup operation failed", e.code || e.name);
    process.exitCode = 1;
  }
}

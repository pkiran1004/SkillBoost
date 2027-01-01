// Run on the operator's own workstation. Never run this helper on a public host.
import env from "@next/env";
import { OAuth2Client, CodeChallengeMethod } from "google-auth-library";
import { createServer } from "node:http";
import { randomBytes } from "node:crypto";
import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { homedir } from "node:os";
env.loadEnvConfig(process.cwd());
const { DRIVE_CLIENT_ID, DRIVE_CLIENT_SECRET } = process.env;
if (!DRIVE_CLIENT_ID || !DRIVE_CLIENT_SECRET)
  throw Error("Configure the Drive desktop client in .env.local");
const state = randomBytes(32).toString("hex");
const server = createServer();
server.listen(0, "127.0.0.1", async () => {
  const redirectUri = "http://127.0.0.1:" + server.address().port + "/";
  const client = new OAuth2Client(
    DRIVE_CLIENT_ID,
    DRIVE_CLIENT_SECRET,
    redirectUri,
  );
  const { codeVerifier, codeChallenge } =
    await client.generateCodeVerifierAsync();
  const file = join(
    homedir(),
    ".skillboost-drive-" + state.slice(0, 8) + ".env",
  );
  const timeout = setTimeout(() => server.close(), 300000);
  server.on("request", async (req, res) => {
    const u = new URL(req.url, redirectUri);
    if (
      u.pathname !== "/" ||
      u.searchParams.get("state") !== state ||
      !u.searchParams.has("code")
    ) {
      res.writeHead(400);
      res.end("Invalid response");
      return;
    }
    clearTimeout(timeout);
    server.close();
    try {
      const { tokens } = await client.getToken({
        code: u.searchParams.get("code"),
        codeVerifier,
        redirect_uri: redirectUri,
      });
      if (!tokens.refresh_token) throw Error();
      client.setCredentials(tokens);
      const { data } = await client.request({
        url: "https://www.googleapis.com/drive/v3/files",
        method: "POST",
        data: {
          name: "SkillBoost backups",
          mimeType: "application/vnd.google-apps.folder",
        },
      });
      if (!data.id) throw Error();
      await writeFile(
        file,
        "DRIVE_REFRESH_TOKEN=" +
          tokens.refresh_token +
          "\nDRIVE_FOLDER_ID=" +
          data.id +
          "\n",
        { mode: 0o600, flag: "wx" },
      );
      console.log("Private configuration saved to", file);
      res.end("Drive connected. Return to your terminal.");
    } catch {
      res.writeHead(500);
      res.end("Setup failed. Check Drive API access and repeat authorization.");
      process.exitCode = 1;
    }
  });
  console.log(
    "Open in your own browser within five minutes:",
    client.generateAuthUrl({
      state,
      scope: ["https://www.googleapis.com/auth/drive.file"],
      access_type: "offline",
      prompt: "consent",
      code_challenge: codeChallenge,
      code_challenge_method: CodeChallengeMethod.S256,
    }),
  );
});

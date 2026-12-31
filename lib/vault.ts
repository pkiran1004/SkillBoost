import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { check } from "./db";
function key() {
  const value = process.env.SB_DATA_KEY || "";
  check(
    /^[a-f0-9]{64}$/i.test(value),
    "Messaging needs a server encryption key.",
  );
  return Buffer.from(value, "hex");
}
export function seal(body: string, context: string) {
  const nonce = randomBytes(12),
    c = createCipheriv("aes-256-gcm", key(), nonce);
  c.setAAD(Buffer.from(context));
  const data = Buffer.concat([c.update(body, "utf8"), c.final()]);
  return Buffer.concat([nonce, c.getAuthTag(), data]).toString("base64");
}
export function open(value: string, context: string) {
  const bytes = Buffer.from(value, "base64"),
    d = createDecipheriv("aes-256-gcm", key(), bytes.subarray(0, 12));
  d.setAAD(Buffer.from(context));
  d.setAuthTag(bytes.subarray(12, 28));
  return Buffer.concat([d.update(bytes.subarray(28)), d.final()]).toString();
}

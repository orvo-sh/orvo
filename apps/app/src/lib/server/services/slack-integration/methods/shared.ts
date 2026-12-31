import { createHash } from "node:crypto";

const hashLinkState = (value: string) =>
  createHash("sha256").update(value).digest("base64url");

export { hashLinkState };

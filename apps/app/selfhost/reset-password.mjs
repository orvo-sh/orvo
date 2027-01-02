// Prints a one-time password reset link, for installs that do not send email:
//   docker compose exec app node selfhost/reset-password.mjs you@example.com
import "./load-env.mjs";

import { randomBytes } from "node:crypto";

import pg from "pg";

const email = process.argv[2]?.trim().toLowerCase();
if (!email) {
  console.error("Usage: node selfhost/reset-password.mjs you@example.com");
  process.exit(1);
}

const client = new pg.Client({ connectionString: process.env.POSTGRES_URL });
await client.connect();
try {
  const { rows } = await client.query(
    'SELECT id FROM "user" WHERE lower(email) = $1',
    [email],
  );
  if (!rows[0]) {
    console.error(`No account uses ${email}.`);
    process.exitCode = 1;
  } else {
    // The same record Better Auth writes when it emails a reset link.
    const token = randomBytes(24).toString("hex");
    await client.query(
      `INSERT INTO verification (id, identifier, value, expires_at, created_at, updated_at)
       VALUES ($1, $2, $3, now() + interval '1 hour', now(), now())`,
      [
        `vrfy_${randomBytes(13).toString("hex")}`,
        `reset-password:${token}`,
        rows[0].id,
      ],
    );
    const link = new URL("/reset-password", process.env.ORIGIN);
    link.searchParams.set("token", token);
    console.log(
      `Open this link within one hour to choose a new password:\n${link}`,
    );
  }
} finally {
  await client.end();
}

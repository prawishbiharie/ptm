// Turns two-factor authentication off for one account that is locked out (lost phone and no recovery codes).
// Run by the people who run the server, after making sure the person really is who they say they are: this removes
// the second step, so anyone who knows the password could then sign in. It also signs the account out everywhere.
//
//   DATABASE_ADMIN_URL=... node scripts/reset-two-factor.mjs person@example.com
//   In the container:  node /migrate/reset-two-factor.mjs person@example.com
//   Locally:           pnpm db:reset-2fa -- person@example.com
//
// Uses only `pg`, like migrate.mjs and purge.mjs. The person can turn it on again in Account settings.
import pg from "pg";

const url = process.env.DATABASE_ADMIN_URL ?? process.env.DATABASE_URL;
const email = (process.argv[2] ?? "").trim().toLowerCase();
if (!url || !email.includes("@")) {
  console.error("Usage: DATABASE_ADMIN_URL=... node scripts/reset-two-factor.mjs person@example.com");
  process.exit(1);
}

const client = new pg.Client({ connectionString: url });
await client.connect();
try {
  await client.query("begin");
  const { rows } = await client.query("select id from users where lower(email) = $1", [email]);
  if (rows.length === 0) {
    console.error("No account has that email address.");
    await client.query("rollback");
    process.exit(1);
  }
  const id = rows[0].id;
  await client.query("delete from two_factors where user_id = $1", [id]);
  await client.query("delete from two_factor_used_codes where user_id = $1", [id]);
  await client.query("update users set two_factor_enabled = false, updated_at = now() where id = $1", [id]);
  const { rowCount } = await client.query("delete from sessions where user_id = $1", [id]);
  await client.query("commit");
  console.log(JSON.stringify({ level: "info", event: "two_factor_lockout_reset", userId: Number(id), sessionsEnded: rowCount }));
} catch (error) {
  await client.query("rollback").catch(() => {});
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
} finally {
  await client.end();
}

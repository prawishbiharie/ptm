import { defineConfig } from "drizzle-kit";

// drizzle-kit does not read Next's env files, so load .env.local ourselves (Node 20.12+).
try {
  process.loadEnvFile(".env.local");
} catch {
  // No .env.local: DATABASE_URL must come from the environment (CI, production).
}

// Schema tools run as the owner role (DATABASE_ADMIN_URL), not the restricted one the app runs as.
const databaseUrl = process.env.DATABASE_ADMIN_URL ?? process.env.DATABASE_URL;
if (!databaseUrl) {
  throw new Error("DATABASE_ADMIN_URL (or DATABASE_URL) is not set. Copy .env.example to .env.local.");
}

export default defineConfig({
  dialect: "postgresql",
  schema: "./src/server/db/schema",
  out: "./src/server/db/migrations",
  dbCredentials: { url: databaseUrl },
  casing: "snake_case",
  strict: true,
  verbose: true,
});

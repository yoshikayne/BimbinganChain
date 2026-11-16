import fs from "node:fs";
import { PGlite } from "@electric-sql/pglite";

const MIGRATIONS = ["offchain_schema.sql", "siwe_nonces.sql"].map((name) => new URL(`../../../supabase/migrations/${name}`, import.meta.url));

/** Fresh in-memory Postgres with the real migration applied. */
export async function createTestDb() {
  const pg = new PGlite();
  for (const migration of MIGRATIONS) await pg.exec(fs.readFileSync(migration, "utf8"));
  const wrap = (runner) => ({ async query(text, params = []) { return (await runner.query(text, params)).rows; } });
  return { ...wrap(pg), transaction: (fn) => pg.transaction((tx) => fn(wrap(tx))), raw: pg };
}

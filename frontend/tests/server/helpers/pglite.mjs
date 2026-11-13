import fs from "node:fs";
import { PGlite } from "@electric-sql/pglite";

const MIGRATION = new URL("../../../supabase/migrations/offchain_schema.sql", import.meta.url);

/** Fresh in-memory Postgres with the real migration applied. */
export async function createTestDb() {
  const pg = new PGlite();
  await pg.exec(fs.readFileSync(MIGRATION, "utf8"));
  const wrap = (runner) => ({ async query(text, params = []) { return (await runner.query(text, params)).rows; } });
  return { ...wrap(pg), transaction: (fn) => pg.transaction((tx) => fn(wrap(tx))), raw: pg };
}

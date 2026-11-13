// Minimal DB boundary: Supabase Postgres in production, PGlite in tests.
// Always use $1, $2 ... placeholders; never build SQL from user input.

export interface Queryable {
  query<T = Record<string, unknown>>(text: string, params?: unknown[]): Promise<T[]>;
}
export interface Db extends Queryable {
  /** Runs fn in one transaction; commits on resolve, rolls back on throw. */
  transaction<T>(fn: (tx: Queryable) => Promise<T>): Promise<T>;
}

type PostgresSql = {
  unsafe(text: string, params?: unknown[]): Promise<unknown>;
  begin<T>(fn: (tx: PostgresSql) => Promise<T>): Promise<T>;
};

let shared: PostgresSql | undefined;

/**
 * Supabase Postgres via DATABASE_URL (server-only secret).
 * prepare:false keeps it compatible with Supabase's transaction pooler (port 6543).
 */
export async function createPostgresDb(databaseUrl: string): Promise<Db> {
  if (!shared) {
    const { default: postgres } = await import("postgres");
    shared = postgres(databaseUrl, { prepare: false, max: 5, idle_timeout: 20 }) as unknown as PostgresSql;
  }
  const sql = shared;
  const wrap = (runner: PostgresSql): Queryable => ({
    async query<T>(text: string, params: unknown[] = []) { return (await runner.unsafe(text, params)) as T[]; },
  });
  return {
    ...wrap(sql),
    transaction: (fn) => sql.begin((tx) => fn(wrap(tx))),
  };
}

export function isUniqueViolation(error: unknown): boolean {
  return typeof error === "object" && error !== null && "code" in error && (error as { code: unknown }).code === "23505";
}

import { PGlite } from "@electric-sql/pglite";
import { PostgresStore, type SqlPool, type SqlResult } from "../../src/storage/postgres.js";

export async function testPostgres() {
  const db = new PGlite();
  await db.waitReady;
  const query = async (sql: string, values?: any[]): Promise<SqlResult> => {
    const result = await db.query(sql, values);
    return { rows: result.rows as Record<string, any>[], rowCount: result.affectedRows ?? null };
  };
  const pool: SqlPool = {
    query,
    connect: async () => ({ query, release() {} }),
    end: async () => {}
  };
  const store = new PostgresStore(pool);
  await store.migrate();
  return { db, store, pool };
}

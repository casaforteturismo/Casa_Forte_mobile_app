import { Pool, type PoolConfig } from "pg";
import { HttpError } from "../shared/http.js";

// Keep the current aggregate model, including CRM/office extensions, losslessly.
// Revisions protect read/modify/write operations across different API processes.
export type Snapshot<T> = { data: T; revision: string };
export type FileChange = { documentId: string; content: Buffer | null };
export type SqlResult = { rows: Record<string, any>[]; rowCount: number | null };
export interface SqlClient {
  query(sql: string, values?: any[]): Promise<SqlResult>;
  release(destroy?: boolean): void;
}
export interface SqlPool {
  connect(): Promise<SqlClient>;
  query(sql: string, values?: any[]): Promise<SqlResult>;
  end(): Promise<void>;
}

export const postgresConfig = (connectionString: string, options: { allowRenderInternalNoTls?: boolean } = {}): PoolConfig => {
  let url: URL;
  try { url = new URL(connectionString); }
  catch { throw new Error("DATABASE_URL must be a valid PostgreSQL connection string."); }
  if (!["postgres:", "postgresql:"].includes(url.protocol) || !url.hostname || url.pathname.length < 2) {
    throw new Error("DATABASE_URL must include a PostgreSQL host and database.");
  }
  const local = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
  const allowRenderInternalNoTls = options.allowRenderInternalNoTls ??
    (process.env.APP_HOSTING_MODE === "render" && process.env.DATABASE_SSL_MODE === "disable");
  const sslMode = url.searchParams.get("sslmode");
  if (!local) {
    if (allowRenderInternalNoTls) {
      url.searchParams.delete("sslmode");
    } else if (sslMode && !["require", "verify-ca", "verify-full"].includes(sslMode)) {
      throw new Error("Remote PostgreSQL connections require verified TLS.");
    } else {
      // pg parses SSL options from the URL; verify-full keeps certificate validation
      // even when a copied Neon URL originally used sslmode=require.
      url.searchParams.set("sslmode", "verify-full");
    }
    url.searchParams.delete("uselibpqcompat");
    for (const key of ["sslcert", "sslkey", "sslrootcert"]) {
      if (url.searchParams.has(key)) throw new Error("Use the standard Neon TLS connection string without certificate file parameters.");
    }
  }
  return {
    connectionString: url.toString(),
    max: 5,
    connectionTimeoutMillis: 15_000,
    idleTimeoutMillis: 30_000,
    statement_timeout: 30_000,
    enableChannelBinding: true,
    application_name: "casa-forte-api",
    allowExitOnIdle: true
  };
};

export const createPostgresStore = (connectionString: string) => {
  const pool = new Pool(postgresConfig(connectionString));
  pool.on("error", () => console.error("PostgreSQL idle connection failed; the pool will reconnect."));
  return new PostgresStore(pool);
};

export class PostgresStore {
  constructor(private readonly pool: SqlPool) {}

  private async transaction<T>(action: (client: SqlClient) => Promise<T>): Promise<T> {
    const client = await this.pool.connect();
    let discardClient = false;
    try {
      await client.query("BEGIN");
      const result = await action(client);
      await client.query("COMMIT");
      return result;
    } catch (error) {
      try { await client.query("ROLLBACK"); } catch { discardClient = true; }
      throw error;
    } finally { client.release(discardClient); }
  }

  async migrate() {
    await this.transaction(async (client) => {
      // Transaction-scoped advisory locks work through Neon's pooled endpoint.
      await client.query("SELECT pg_advisory_xact_lock(1862403101)");
      // Even CREATE SCHEMA IF NOT EXISTS requires CREATE on the database.
      // A runtime role may instead own only the pre-provisioned app schema.
      const namespace = await client.query("SELECT 1 FROM pg_namespace WHERE nspname = 'casa_forte'");
      if (!namespace.rows.length) await client.query("CREATE SCHEMA casa_forte");
      await client.query(`CREATE TABLE IF NOT EXISTS casa_forte.schema_migrations (
        version integer PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now()
      )`);
      const versions = await client.query("SELECT version FROM casa_forte.schema_migrations ORDER BY version");
      if (versions.rows.some((row) => row.version > 1)) {
        throw new Error("The database schema is newer than this backend. Update the backend before starting.");
      }
      if (!versions.rows.some((row) => row.version === 1)) {
        await client.query(`CREATE TABLE casa_forte.app_state (
          id integer PRIMARY KEY CHECK (id = 1),
          revision bigint NOT NULL DEFAULT 0,
          data jsonb NOT NULL CHECK (jsonb_typeof(data) = 'object'),
          updated_at timestamptz NOT NULL DEFAULT now()
        )`);
        await client.query(`CREATE TABLE casa_forte.document_files (
          document_id text PRIMARY KEY,
          content bytea NOT NULL CHECK (octet_length(content) > 0 AND octet_length(content) <= 26214400),
          updated_at timestamptz NOT NULL DEFAULT now()
        )`);
        await client.query("INSERT INTO casa_forte.schema_migrations (version) VALUES (1)");
      }
    });
  }

  async initialize<T>(seed: T, prepare: (data: T) => T) {
    await this.transaction(async (client) => {
      await client.query("INSERT INTO casa_forte.app_state (id, data) VALUES (1, $1::jsonb) ON CONFLICT (id) DO NOTHING", [JSON.stringify(seed)]);
      const result = await client.query("SELECT data FROM casa_forte.app_state WHERE id = 1 FOR UPDATE");
      const data = prepare(result.rows[0].data as T);
      await client.query("UPDATE casa_forte.app_state SET data = $1::jsonb, revision = revision + 1, updated_at = now() WHERE id = 1", [JSON.stringify(data)]);
    });
  }

  async read<T>(): Promise<Snapshot<T>> {
    const result = await this.pool.query("SELECT data, revision::text AS revision FROM casa_forte.app_state WHERE id = 1");
    if (!result.rows[0]) throw new Error("PostgreSQL storage is not initialized.");
    return result.rows[0] as Snapshot<T>;
  }

  async save<T>(snapshot: Snapshot<T>, files: FileChange[] = []) {
    const revision = await this.transaction(async (client) => {
      const result = await client.query(`UPDATE casa_forte.app_state
        SET data = $1::jsonb, revision = revision + 1, updated_at = now()
        WHERE id = 1 AND revision = $2::bigint RETURNING revision::text AS revision`, [JSON.stringify(snapshot.data), snapshot.revision]);
      if (!result.rows[0]) throw new HttpError(409, "Os dados foram alterados por outra operacao. Atualize e tente novamente.");
      for (const file of files) await this.writeFile(client, file);
      return result.rows[0].revision as string;
    });
    snapshot.revision = revision;
  }

  private async writeFile(client: SqlClient, file: FileChange) {
    if (file.content === null) {
      await client.query("DELETE FROM casa_forte.document_files WHERE document_id = $1", [file.documentId]);
    } else {
      await client.query(`INSERT INTO casa_forte.document_files (document_id, content) VALUES ($1, $2)
        ON CONFLICT (document_id) DO UPDATE SET content = EXCLUDED.content, updated_at = now()`, [file.documentId, file.content]);
    }
  }

  async readFile(documentId: string): Promise<Buffer | undefined> {
    const result = await this.pool.query("SELECT content FROM casa_forte.document_files WHERE document_id = $1", [documentId]);
    return result.rows[0] ? Buffer.from(result.rows[0].content) : undefined;
  }

  async hasState() {
    const result = await this.pool.query("SELECT 1 FROM casa_forte.app_state WHERE id = 1");
    return result.rows.length > 0;
  }

  async importLocal<T>(data: T, files: AsyncIterable<FileChange>) {
    await this.transaction(async (client) => {
      const result = await client.query("INSERT INTO casa_forte.app_state (id, data) VALUES (1, $1::jsonb) ON CONFLICT (id) DO NOTHING RETURNING id", [JSON.stringify(data)]);
      if (!result.rows.length) throw new Error("The target database already contains application data. Import was cancelled without replacing it.");
      for await (const file of files) await this.writeFile(client, file);
    });
  }

  async check() { await this.pool.query("SELECT 1 FROM casa_forte.app_state LIMIT 1"); }
  async close() { await this.pool.end(); }
}

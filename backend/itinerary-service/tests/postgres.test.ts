import { mkdtemp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { PostgresStore, postgresConfig } from "../src/storage/postgres.js";
import { importLocalData } from "../src/storage/importLocal.js";
import { testPostgres } from "./helpers/postgres.js";

describe("PostgreSQL persistence", () => {
  let fixture: Awaited<ReturnType<typeof testPostgres>>;
  beforeAll(async () => { fixture = await testPostgres(); }, 30_000);
  beforeEach(async () => { await fixture.db.exec("TRUNCATE casa_forte.app_state, casa_forte.document_files"); });
  afterAll(async () => { await fixture?.db.close(); });

  it("applies migrations repeatedly and preserves every application module across store instances", async () => {
    const data = { users: [{ name: "João '); DROP SCHEMA casa_forte; --" }], trips: [], crm: { contacts: [] }, office: { payments: [{ amount: 150 }] } };
    await fixture.store.initialize(data, (state) => state);
    await fixture.store.migrate();
    const reopened = new PostgresStore(fixture.pool);
    expect((await reopened.read()).data).toEqual(data);
    const versions = await fixture.db.query("SELECT version FROM casa_forte.schema_migrations");
    expect(versions.rows).toEqual([{ version: 1 }]);
  });

  it("rolls back initial state if administrator preparation fails", async () => {
    await expect(fixture.store.initialize({}, () => { throw new Error("Missing administrator"); })).rejects.toThrow("Missing administrator");
    expect(await fixture.store.hasState()).toBe(false);
  });

  it("allows a runtime role confined to the pre-provisioned application schema", async () => {
    await fixture.db.exec(`
      CREATE ROLE limited_casa_runtime;
      GRANT USAGE, CREATE ON SCHEMA casa_forte TO limited_casa_runtime;
      GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA casa_forte TO limited_casa_runtime;
      REVOKE CREATE ON DATABASE postgres FROM PUBLIC;
      SET ROLE limited_casa_runtime;
    `);
    try {
      await fixture.store.migrate();
      await fixture.store.initialize({ users: [] }, (state) => state);
      expect((await fixture.store.read()).data).toEqual({ users: [] });
    } finally { await fixture.db.exec("RESET ROLE"); }
  });

  it("rejects stale writes without losing the winning update or saving its PDFs", async () => {
    await fixture.store.initialize({ trips: [] as string[] }, (state) => state);
    const winner = await fixture.store.read<{ trips: string[] }>();
    const stale = await fixture.store.read<{ trips: string[] }>();
    winner.data.trips.push("winning-trip");
    await fixture.store.save(winner);
    stale.data.trips.push("lost-trip");
    await expect(fixture.store.save(stale, [{ documentId: "orphan", content: Buffer.from("%PDF-1.7") }])).rejects.toMatchObject({ statusCode: 409 });
    expect((await fixture.store.read()).data).toEqual({ trips: ["winning-trip"] });
    expect(await fixture.store.readFile("orphan")).toBeUndefined();
  });

  it("commits PDF metadata and bytes together and removes both atomically", async () => {
    await fixture.store.initialize({ documents: [] as string[] }, (state) => state);
    const snapshot = await fixture.store.read<{ documents: string[] }>();
    const pdf = Buffer.from("%PDF-1.7\n\0binary\xff\n%%EOF", "latin1");
    snapshot.data.documents.push("doc");
    await fixture.store.save(snapshot, [{ documentId: "doc", content: pdf }]);
    expect(await fixture.store.readFile("doc")).toEqual(pdf);
    snapshot.data.documents = [];
    await fixture.store.save(snapshot, [{ documentId: "doc", content: null }]);
    expect(await fixture.store.readFile("doc")).toBeUndefined();
    expect((await fixture.store.read()).data).toEqual({ documents: [] });
  });

  it("rolls back metadata and revision when the file fails a database constraint", async () => {
    await fixture.store.initialize({ title: "before" }, (state) => state);
    const snapshot = await fixture.store.read<{ title: string }>();
    const revision = snapshot.revision;
    snapshot.data.title = "after";
    await expect(fixture.store.save(snapshot, [{ documentId: "empty", content: Buffer.alloc(0) }])).rejects.toThrow();
    expect(await fixture.store.read()).toEqual({ data: { title: "before" }, revision });
    expect(snapshot.revision).toBe(revision);
  });

  it("imports local data and PDFs, preserves source files and rejects replacement", async () => {
    const root = await mkdtemp(join(tmpdir(), "casa-neon-import-"));
    try {
      await mkdir(join(root, "uploads"));
      const source = { users: [{ userId: "user" }], sessions: [{ token: "legacy", userId: "user", expiresAt: 999 }], trips: [], documents: [{ documentId: "doc", status: "AVAILABLE", localPath: "C:/old-machine/uploads/doc.pdf" }], uploads: [], downloads: [], crm: { contacts: [] }, office: { settings: { name: "Casa Forte" } } };
      const raw = JSON.stringify(source);
      const pdf = Buffer.from("%PDF-1.7\n%%EOF");
      await writeFile(join(root, "db.json"), raw);
      await writeFile(join(root, "uploads", "doc.pdf"), pdf);
      expect(await importLocalData(fixture.store, root)).toEqual({ users: 1, trips: 0, documents: 1 });
      const imported = (await fixture.store.read<any>()).data;
      expect(imported.office).toEqual(source.office);
      expect(imported.documents[0].localPath).toBeUndefined();
      expect(imported.sessions[0].token).toBeUndefined();
      expect(imported.sessions[0].tokenHash).toHaveLength(64);
      expect(await fixture.store.readFile("doc")).toEqual(pdf);
      expect(await readFile(join(root, "db.json"), "utf8")).toBe(raw);
      await expect(importLocalData(fixture.store, root)).rejects.toThrow("already contains");
    } finally { await rm(root, { recursive: true, force: true }); }
  });

  it("rolls back an import with a missing document", async () => {
    const root = await mkdtemp(join(tmpdir(), "casa-neon-missing-"));
    try {
      await writeFile(join(root, "db.json"), JSON.stringify({ users: [], sessions: [], trips: [], documents: [{ documentId: "missing", status: "AVAILABLE" }], uploads: [], downloads: [] }));
      await expect(importLocalData(fixture.store, root)).rejects.toThrow();
      expect(await fixture.store.hasState()).toBe(false);
    } finally { await rm(root, { recursive: true, force: true }); }
  });
});

describe("PostgreSQL connection configuration", () => {
  it("requires verified TLS for Neon and preserves pooled endpoint and channel binding", () => {
    const config = postgresConfig("postgresql://role:secret@ep-test-pooler.us-east-2.aws.neon.tech/neondb?sslmode=require&channel_binding=require");
    const url = new URL(config.connectionString!);
    expect(url.hostname).toContain("-pooler");
    expect(url.searchParams.get("sslmode")).toBe("verify-full");
    expect(url.searchParams.get("channel_binding")).toBe("require");
    expect(config.max).toBe(5);
    expect(config.enableChannelBinding).toBe(true);
    expect(() => postgresConfig("postgresql://role:secret@example.com/db?sslmode=disable")).toThrow("TLS");
  });

  it("allows isolated loopback PostgreSQL without TLS and redacts malformed URLs", () => {
    expect(postgresConfig("postgresql://test@localhost/test?sslmode=disable").connectionString).toContain("sslmode=disable");
    expect(() => postgresConfig("secret-password")).toThrow("valid PostgreSQL");
    expect(() => postgresConfig("https://example.com/db")).toThrow("PostgreSQL host");
  });

  it("allows explicit internal Render PostgreSQL URLs without TLS", () => {
    const config = postgresConfig("postgres://role:secret@dpg-internal:5432/casa_forte", { allowRenderInternalNoTls: true });
    expect(new URL(config.connectionString!).searchParams.has("sslmode")).toBe(false);
    expect(() => postgresConfig("postgres://role:secret@db.example.com/casa_forte?sslmode=disable")).toThrow("TLS");
  });
});

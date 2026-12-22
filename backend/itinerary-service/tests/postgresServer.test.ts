import { existsSync } from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { testPostgres } from "./helpers/postgres.js";
import type { PostgresStore } from "../src/storage/postgres.js";

const target = vi.hoisted(() => ({ store: undefined as PostgresStore | undefined }));
vi.mock("../src/storage/postgres.js", async (original) => ({
  ...await original<typeof import("../src/storage/postgres.js")>(),
  createPostgresStore: () => target.store!
}));
vi.mock("../src/services/activationEmail.js", () => ({
  sendActivationEmail: vi.fn().mockResolvedValue(undefined),
  assertActivationEmailConfigured: vi.fn().mockResolvedValue(undefined)
}));

describe("API with PostgreSQL storage", () => {
  let fixture: Awaited<ReturnType<typeof testPostgres>>;
  let api: typeof import("../src/local-server.js");
  let root: string;
  let baseUrl: string;
  let token: string;
  let tripId: string;
  let downloadUrl: string;
  let documentId: string;
  const email = "neon-admin@example.test";
  const password = "NeonAdminTest#2026";
  const pdf = Buffer.from("%PDF-1.7\nNeon document\n%%EOF");
  const post = (path: string, body: unknown) => fetch(`${baseUrl}${path}`, {
    method: "POST", headers: { authorization: `Bearer ${token}`, "content-type": "application/json" }, body: JSON.stringify(body)
  });

  beforeAll(async () => {
    fixture = await testPostgres();
    target.store = fixture.store;
    root = await mkdtemp(join(tmpdir(), "casa-neon-api-"));
    process.env.DATABASE_URL = "postgresql://test@localhost/test";
    process.env.LOCAL_DATA_DIR = join(root, "no-local-data");
    process.env.LOCAL_API_HOST = "127.0.0.1";
    process.env.LOCAL_API_PORT = "0";
    process.env.LOCAL_BOOTSTRAP_ADMIN_EMAIL = email;
    process.env.LOCAL_BOOTSTRAP_ADMIN_PASSWORD = password;
    process.env.CLIENT_ACTIVATION_BASE_URL = "https://portal.example.test";
    api = await import("../src/local-server.js");
    await api.startLocalServer();
    const address = api.server.address();
    if (!address || typeof address === "string") throw new Error("Missing API port");
    baseUrl = `http://127.0.0.1:${address.port}`;
    const auth = await post("/auth/login", { email, password });
    expect(auth.status).toBe(200);
    token = (await auth.json()).data.accessToken;
  }, 30_000);

  afterAll(async () => {
    if (api?.server.listening) await new Promise<void>((resolve, reject) => api.server.close((error) => error ? reject(error) : resolve()));
    await fixture?.db.close();
    if (root) await rm(root, { recursive: true, force: true });
  });

  it("bootstraps and authenticates without creating a local database or upload directory", async () => {
    expect(existsSync(process.env.LOCAL_DATA_DIR!)).toBe(false);
    const db = (await fixture.store.read<any>()).data;
    expect(db.users[0].email).toBe(email);
    expect(db.sessions[0].tokenHash).toHaveLength(64);
    expect(db.sessions[0].token).toBeUndefined();
    expect((await fetch(`${baseUrl}/office`, { headers: { authorization: `Bearer ${token}` } })).status).toBe(200);
    expect((await fetch(`${baseUrl}/crm`, { headers: { authorization: `Bearer ${token}` } })).status).toBe(200);
  });

  it("creates a client and trip and serializes concurrent API updates", async () => {
    const response = await post("/users", { name: "Cliente Neon", email: "neon-client@example.test", role: "CLIENT" });
    expect(response.status).toBe(201);
    const clientId = (await response.json()).data.user.userId;
    const trips = await Promise.all(["Lisboa", "Paris"].map((destination) => post("/trips", {
      title: `Viagem ${destination}`, destination, clientId, startDate: "2027-03-01", endDate: "2027-03-10", status: "CONFIRMED"
    })));
    expect(trips.map((trip) => trip.status)).toEqual([201, 201]);
    tripId = (await trips[0].json()).data.trip.tripId;
    expect((await fixture.store.read<any>()).data.trips).toHaveLength(2);
  });

  it("uploads, approves and downloads exact PDF bytes from PostgreSQL", async () => {
    const created = await post(`/trips/${tripId}/documents/upload-url`, { fileName: "voucher.pdf", contentType: "application/pdf", sizeBytes: pdf.length });
    expect(created.status).toBe(201);
    const data = (await created.json()).data;
    documentId = data.document.documentId;
    const uploaded = await fetch(data.upload.url, { method: "PUT", headers: { "content-type": "application/pdf" }, body: pdf });
    expect(uploaded.status).toBe(200);
    expect(await fixture.store.readFile(documentId)).toEqual(pdf);
    expect((await fixture.store.read<any>()).data.documents[0].localPath).toBeUndefined();
    expect((await post(`/trips/${tripId}/documents/${documentId}/status`, { status: "AVAILABLE" })).status).toBe(200);
    const download = await post(`/trips/${tripId}/documents/${documentId}/download-url`, {});
    expect(download.status).toBe(200);
    downloadUrl = (await download.json()).data.download.url;
    const result = await fetch(downloadUrl);
    expect(result.status).toBe(200);
    expect(Buffer.from(await result.arrayBuffer())).toEqual(pdf);
    expect(existsSync(process.env.LOCAL_DATA_DIR!)).toBe(false);
  });

  it("deletes PDF bytes and revokes existing download links", async () => {
    const response = await fetch(`${baseUrl}/trips/${tripId}/documents/${documentId}`, { method: "DELETE", headers: { authorization: `Bearer ${token}` } });
    expect(response.status).toBe(200);
    expect(await fixture.store.readFile(documentId)).toBeUndefined();
    expect((await fetch(downloadUrl)).status).toBe(404);
  });

  it("reports a database outage and does not expose connection secrets or fall back to JSON", async () => {
    const check = vi.spyOn(fixture.store, "check").mockRejectedValueOnce(new Error("postgresql://secret@private/db"));
    const health = await fetch(`${baseUrl}/health`);
    expect(health.status).toBe(503);
    expect(await health.text()).not.toContain("secret");
    check.mockRestore();
    const read = vi.spyOn(fixture.store, "read").mockRejectedValueOnce(new Error("postgresql://secret@private/db"));
    const response = await fetch(`${baseUrl}/trips`, { headers: { authorization: `Bearer ${token}` } });
    expect(response.status).toBe(500);
    expect(await response.text()).not.toContain("secret");
    expect(existsSync(process.env.LOCAL_DATA_DIR!)).toBe(false);
    read.mockRestore();
    expect((await fetch(`${baseUrl}/health`)).status).toBe(200);
  });
});

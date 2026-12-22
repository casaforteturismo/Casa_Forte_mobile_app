import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("../src/services/activationEmail.js", () => ({
  assertActivationEmailConfigured: vi.fn().mockResolvedValue(undefined),
  sendActivationEmail: vi.fn().mockResolvedValue(undefined),
}));
const root = await mkdtemp(join(tmpdir(), "casa-forte-commercial-"));
const dbPath = join(root, "db.json");
process.env.LOCAL_DATA_DIR = root;
process.env.LOCAL_API_PORT = "0";
process.env.LOCAL_API_HOST = "127.0.0.1";
process.env.LOCAL_BOOTSTRAP_ADMIN_EMAIL = "commercial-admin@example.test";
process.env.LOCAL_BOOTSTRAP_ADMIN_PASSWORD = "CommercialAdmin#2026";
process.env.CLIENT_ACTIVATION_BASE_URL = "https://portal.example.test";
const { server, startLocalServer } = await import("../src/local-server.js");
let base = "";
let admin = "";
let seller = "";
const request = (path: string, token?: string, method = "GET", body?: unknown) => fetch(`${base}${path}`, {
  method, headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) },
  ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
});
const login = async (email: string, password: string) => {
  const response = await request("/auth/login", undefined, "POST", { email, password });
  expect(response.status).toBe(200);
  return (await response.json()).data.accessToken as string;
};

describe("local CRM API", () => {
  beforeAll(async () => {
    await startLocalServer();
    const address = server.address();
    if (!address || typeof address === "string") throw new Error("No TCP port");
    base = `http://127.0.0.1:${address.port}`;
    admin = await login("commercial-admin@example.test", "CommercialAdmin#2026");
    expect((await request("/users", admin, "POST", { name: "Consultora", email: "commercial-seller@example.test", role: "SELLER", password: "CommercialSeller#2026" })).status).toBe(201);
    seller = await login("commercial-seller@example.test", "CommercialSeller#2026");
  });
  afterAll(async () => {
    if (server.listening) await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
    await rm(root, { recursive: true, force: true });
  });

  it("requires authentication and upgrades old databases without losing existing data", async () => {
    expect((await request("/crm")).status).toBe(401);
    const oldDb = JSON.parse(await readFile(dbPath, "utf8"));
    delete oldDb.crm;
    await writeFile(dbPath, JSON.stringify(oldDb));
    const response = await request("/crm", admin);
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect((await response.json()).data.opportunities).toEqual([]);
    const created = await request("/crm/opportunities", admin, "POST", { title: "Oportunidade da administração", contact: { name: "Pessoa sem acesso" }, nextAction: { title: "Retorno inicial", dueDate: "2027-01-10" } });
    expect(created.status).toBe(201);
    const db = JSON.parse(await readFile(dbPath, "utf8"));
    expect(db.users).toHaveLength(oldDb.users.length);
    expect(db.crm.contacts).toHaveLength(1);
    expect(db.crm.tasks).toHaveLength(1);
    expect((await (await request("/crm", seller)).json()).data.contacts).toEqual([]);
  });

  it("serializes concurrent updates and refuses cross-portfolio task mutations", async () => {
    const created = await request("/crm/opportunities", seller, "POST", { title: "Oportunidade da consultora", contact: { name: "Outro interessado" }, nextAction: { title: "Confirmar preferências", dueDate: "2027-01-11" } });
    const item = (await created.json()).data.opportunity;
    const results = await Promise.all([
      request(`/crm/opportunities/${item.opportunityId}`, seller, "PUT", { version: 1, stage: "QUALIFIED" }),
      request(`/crm/opportunities/${item.opportunityId}`, seller, "PUT", { version: 1, stage: "NEGOTIATION" }),
    ]);
    expect(results.map((response) => response.status).sort()).toEqual([200, 409]);
    const all = (await (await request("/crm", admin)).json()).data;
    const inaccessible = all.tasks.find((task: { opportunityId: string }) => task.opportunityId !== item.opportunityId);
    expect((await request(`/crm/tasks/${inaccessible.taskId}`, seller, "PUT", { version: 1, status: "DONE" })).status).toBe(404);
    const own = (await (await request("/crm", seller)).json()).data;
    expect(own.opportunities).toHaveLength(1);
    expect(own.opportunities[0].version).toBe(2);
    expect((await request(`/crm/tasks/${own.tasks[0].taskId}`, seller, "PUT", { version: 1, status: "DONE" })).status).toBe(200);
    const stored = JSON.parse(await readFile(dbPath, "utf8"));
    expect(stored.crm.tasks.find((task: { taskId: string }) => task.taskId === own.tasks[0].taskId).status).toBe("DONE");
    expect((await request("/crm/unknown", admin)).status).toBe(404);
  });

  it("persists standalone contacts and completes an activity with one next return under concurrent requests", async () => {
    const created = await request("/office/commands", seller, "POST", { command: "contact.create", payload: { name: "Contato independente", email: "contato@example.test" } });
    expect(created.status).toBe(200);
    const contactId = (await created.json()).data.result.contactId;
    const independent = (await (await request("/crm", seller)).json()).data;
    expect(independent.contacts.some((contact: { contactId: string }) => contact.contactId === contactId)).toBe(true);
    const opportunityResponse = await request("/crm/opportunities", seller, "POST", { title: "Oportunidade do contato", contactId, nextAction: { title: "Conferir preferências", dueDate: "2027-01-10" } });
    expect(opportunityResponse.status).toBe(201);
    const opportunity = (await opportunityResponse.json()).data.opportunity;
    const snapshot = (await (await request("/crm", seller)).json()).data;
    const task = snapshot.tasks.find((task: { opportunityId: string }) => task.opportunityId === opportunity.opportunityId);
    const change = { version: task.version, status: "DONE", nextAction: { title: "Confirmar orçamento", dueDate: "2027-01-11" } };
    const results = await Promise.all([request(`/crm/tasks/${task.taskId}`, seller, "PUT", change), request(`/crm/tasks/${task.taskId}`, seller, "PUT", change)]);
    expect(results.map((result) => result.status).sort()).toEqual([200, 409]);
    const stored = JSON.parse(await readFile(dbPath, "utf8"));
    expect(stored.crm.tasks.filter((item: { opportunityId: string }) => item.opportunityId === opportunity.opportunityId)).toHaveLength(2);
    expect(stored.crm.contacts.filter((item: { contactId: string }) => item.contactId === contactId)).toHaveLength(1);
  });
});

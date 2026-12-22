import { mkdtemp, readFile, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

const mail = vi.hoisted(() => ({ sendActivationEmail: vi.fn().mockResolvedValue(undefined), assertActivationEmailConfigured: vi.fn().mockResolvedValue(undefined) }));
vi.mock("../src/services/activationEmail.js", () => mail);
const root = await mkdtemp(join(tmpdir(), "casa-forte-office-api-"));
process.env.LOCAL_DATA_DIR = root; process.env.LOCAL_API_PORT = "0"; process.env.LOCAL_API_HOST = "127.0.0.1";
process.env.LOCAL_BOOTSTRAP_ADMIN_EMAIL = "office-admin@example.test"; process.env.LOCAL_BOOTSTRAP_ADMIN_PASSWORD = "OfficeAdmin#2026";
process.env.CLIENT_ACTIVATION_BASE_URL = "https://portal.example.test";
const { startLocalServer, server } = await import("../src/local-server.js");
let base = ""; let admin = ""; let seller = ""; let first = ""; let second = ""; let firstId = ""; let secondId = "";
let proposalId = ""; let revisionId = ""; let tripId = ""; let saleId = ""; let privateDocumentId = ""; let firstParticipantId = "";
const request = (path: string, token?: string, body?: unknown, method = body === undefined ? "GET" : "POST") => fetch(`${base}${path}`, { method, headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
const data = async (path: string, token?: string, body?: unknown) => {
  const response = await request(path, token, body); const payload = await response.json();
  expect(response.status, JSON.stringify(payload)).toBeLessThan(300); return payload.data;
};
const cmd = (command: string, payload: unknown, actor = admin) => data("/office/commands", actor, { command, payload });
const login = (email: string, password: string) => data("/auth/login", undefined, { email, password });
const createClient = async (email: string, name: string) => {
  const created = await data("/users", admin, { email, name, role: "CLIENT" });
  const sent = mail.sendActivationEmail.mock.calls.find(([input]) => input.email === email)?.[0];
  const token = new URLSearchParams(new URL(sent.activationUrl).hash.slice(1)).get("token");
  await data("/auth/activate", undefined, { token, password: "TravelerStrong#2026" });
  return { ...await login(email, "TravelerStrong#2026"), userId: created.user.userId };
};

describe("integrated office API", () => {
  beforeAll(async () => {
    await startLocalServer(); const address = server.address(); if (!address || typeof address === "string") throw new Error("No port"); base = `http://127.0.0.1:${address.port}`;
    admin = (await login("office-admin@example.test", "OfficeAdmin#2026")).accessToken;
    await data("/users", admin, { name: "Consultora", email: "office-seller@example.test", password: "OfficeSeller#2026", role: "SELLER" });
    seller = (await login("office-seller@example.test", "OfficeSeller#2026")).accessToken;
    const a = await createClient("office-first@example.test", "Primeiro viajante"); const b = await createClient("office-second@example.test", "Segundo viajante");
    first = a.accessToken; firstId = a.userId; second = b.accessToken; secondId = b.userId;
  });
  afterAll(async () => { if (server.listening) await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve())); await rm(root, { recursive: true, force: true }); });

  it("serves only published agency data and enforces role authorization on office commands", async () => {
    expect((await request("/office")).status).toBe(401);
    expect((await request("/office", first)).status).toBe(403);
    const agency = await data("/agency"); expect(agency.companyName).toBe("Casa Forte Turismo"); expect(agency.financeUserIds).toBeUndefined();
    expect((await request("/office/commands", seller, { command: "settings.publish", payload: { version: 1 } })).status).toBe(403);
  });

  it("keeps a readable daily database backup before replacing the database", async () => {
    const names = await readdir(join(root, "backups"));
    const today = `db-${new Date().toISOString().slice(0, 10)}.json`;
    expect(names).toContain(today);
    const backupPath = join(root, "backups", today);
    const original = await readFile(backupPath, "utf8");
    const saved = JSON.parse(original);
    expect(Array.isArray(saved.users)).toBe(true);
    expect(saved.trips).toEqual([]);
    expect(saved.office).toBeDefined();
    expect(await readFile(join(root, "db.json"), "utf8")).not.toBe(original);
    await cmd("notification.read", { all: true });
    expect(await readFile(backupPath, "utf8")).toBe(original);
  });

  it("accepts a public proposal and serializes duplicate conversions into a single sale and trip", async () => {
    const { opportunity } = await data("/crm/opportunities", admin, { title: "Portugal em grupo", contact: { name: "Compradora do grupo" }, nextAction: { title: "Preparar proposta", dueDate: "2027-01-01" } });
    const created = await cmd("proposal.save", { opportunityId: opportunity.opportunityId, revision: { title: "Portugal em grupo", introduction: "Oferta", origin: "Recife", destination: "Lisboa", startDate: "2027-04-01", endDate: "2027-04-10", validUntil: "2099-12-31", currency: "BRL", discountCents: 0, inclusions: "Hotel", exclusions: "Gastos pessoais", terms: "Condições", items: [{ title: "Hotel do grupo", kind: "HOTEL", description: "Apartamento", quantity: 2, unitPriceCents: 100000, costCents: 50000, supplierId: "" }] } });
    proposalId = created.result.proposalId; revisionId = created.result.revisionId;
    const shared = await cmd("proposal.share", { proposalId, revisionId, version: 1 });
    const publicView = await data("/public/action", undefined, { token: shared.result.token, kind: "PROPOSAL", action: "VIEW" });
    expect(JSON.stringify(publicView)).not.toContain("costCents");
    await data("/public/action", undefined, { token: shared.result.token, kind: "PROPOSAL", action: "ACCEPT", name: "Compradora do grupo" });
    const convert = { command: "proposal.convert", payload: { proposalId, revisionId, version: 3, dueDate: "2027-03-01" } };
    const converted = await Promise.all([data("/office/commands", admin, convert), data("/office/commands", admin, convert)]);
    expect(converted[0].result.saleId).toBe(converted[1].result.saleId);
    saleId = converted[0].result.saleId; tripId = converted[0].result.tripId;
    const snapshot = await data("/office", admin); expect(snapshot.sales).toHaveLength(1); expect(snapshot.trips).toHaveLength(1); expect(snapshot.financialEntries).toHaveLength(2);
    expect((await data("/office", seller)).sales).toEqual([]);
  });

  it("rejects malformed trip identities and cancellation through the legacy trip endpoint", async () => {
    expect((await request("/trips", admin, { destination: 123, startDate: "2027-04-01", endDate: "2027-04-10" })).status).toBe(400);
    const snapshot = await data("/office", admin);
    const trip = snapshot.trips.find((item: { tripId: string }) => item.tripId === tripId);
    const response = await request("/trips", admin, { ...trip, status: "CANCELLED", expectedUpdatedAt: trip.updatedAt });
    expect(response.status).toBe(409);
    expect((await data("/office", admin)).sales[0].status).toBe("CONFIRMED");
  });

  it("gives group members access to their trip while filtering and revoking private document downloads", async () => {
    const a = await cmd("participant.save", { tripId, name: "Primeiro viajante", email: "", phone: "", portalUserId: firstId, role: "TRAVELER", room: "101", notes: "Interno", active: true });
    firstParticipantId = a.result.participantId;
    await cmd("participant.save", { tripId, name: "Segundo viajante", email: "", phone: "", portalUserId: secondId, role: "TRAVELER", room: "102", notes: "Outro interno", active: true });
    expect((await data("/trips", first)).trips.some((trip: { tripId: string }) => trip.tripId === tripId)).toBe(true);
    const experience = await data(`/trips/${tripId}/experience`, second); expect(experience.participants).toHaveLength(1); expect(JSON.stringify(experience)).not.toContain("Interno");
    const file = new Blob(["%PDF-1.4\n1 0 obj\n<<>>\nendobj\n%%EOF"], { type: "application/pdf" });
    const upload = await data(`/trips/${tripId}/documents/upload-url`, admin, { fileName: "Primeiro-viajante.pdf", documentType: "OTHER", contentType: "application/pdf", sizeBytes: file.size, audience: "PARTICIPANTS", participantIds: [firstParticipantId] });
    const form = new FormData(); form.append("file", file, "Primeiro-viajante.pdf");
    const uploaded = await fetch(upload.upload.url, { method: "POST", body: form }); expect(uploaded.status).toBe(200);
    privateDocumentId = upload.document.documentId;
    await data(`/trips/${tripId}/documents/${privateDocumentId}/status`, admin, { status: "AVAILABLE" });
    expect((await data(`/trips/${tripId}/documents`, first)).documents).toHaveLength(1);
    expect((await data(`/trips/${tripId}/documents`, second)).documents).toHaveLength(0);
    expect((await request(`/trips/${tripId}/documents/${privateDocumentId}/download-url`, second, {})).status).toBe(403);
    const download = await data(`/trips/${tripId}/documents/${privateDocumentId}/download-url`, first, {});
    const doc = (await data("/office", admin)).documents.find((doc: { documentId: string }) => doc.documentId === privateDocumentId);
    await cmd("document.audience", { documentId: privateDocumentId, expectedUpdatedAt: doc.updatedAt, audience: "PARTICIPANTS", participantIds: [firstParticipantId] });
    expect((await fetch(download.download.url)).status).toBe(404);
  });

  it("prevents concurrent duplicate settlements and supports traveler checklists without leaking another account", async () => {
    const snapshot = await data("/office", admin); const entry = snapshot.financialEntries.find((entry: { direction: string }) => entry.direction === "RECEIVABLE");
    const payload = { command: "finance.settle", payload: { entryId: entry.entryId, version: entry.version, amountCents: 25000, paidOn: "2027-03-01" } };
    const results = await Promise.all([request("/office/commands", admin, payload), request("/office/commands", admin, payload)]);
    expect(results.map((item) => item.status).sort()).toEqual([200, 409]);
    expect((await data("/office", admin)).financialEntries.find((item: { entryId: string }) => item.entryId === entry.entryId).settlements).toHaveLength(1);
    expect((await request("/office/commands", seller, { command: "finance.settle", payload: payload.payload })).status).toBe(403);
    const experience = await data(`/trips/${tripId}/experience`, first);
    await data(`/trips/${tripId}/checklist`, first, { version: 1, items: experience.checklist.items.map((item: { key: string; done: boolean }) => ({ ...item, done: item.key === "documents" })) });
    expect((await data(`/trips/${tripId}/experience`, second)).checklist.items.every((item: { done: boolean }) => !item.done)).toBe(true);
    expect((await request(`/trips/${tripId}/checklist`, first, { version: 1, items: experience.checklist.items })).status).toBe(409);
  });
});

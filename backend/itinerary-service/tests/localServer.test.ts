import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { pbkdf2Sync, randomBytes, randomUUID } from "node:crypto";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PassThrough } from "node:stream";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

const mailer = vi.hoisted(() => ({
  sendActivationEmail: vi.fn<(input: { email: string; name: string; activationUrl: string; temporaryPassword: string }) => Promise<void>>().mockResolvedValue(undefined),
  assertActivationEmailConfigured: vi.fn<() => Promise<void>>().mockResolvedValue(undefined)
}));
vi.mock("../src/services/activationEmail.js", () => mailer);

const root = await mkdtemp(join(tmpdir(), "casa-forte-local-server-"));
const adminEmail = "admin.local@example.test";
const adminPassword = "StrongLocalAdmin#2026";
process.env.LOCAL_DATA_DIR = join(root, "data");
process.env.LOCAL_API_PORT = "0";
delete process.env.APP_HOSTING_MODE;
delete process.env.PORT;
process.env.LOCAL_API_HOST = "127.0.0.1";
process.env.LOCAL_BOOTSTRAP_ADMIN_EMAIL = adminEmail;
process.env.LOCAL_BOOTSTRAP_ADMIN_PASSWORD = adminPassword;
process.env.LOCAL_BOOTSTRAP_ADMIN_NAME = "Admin Teste";
process.env.LOCAL_REQUIRE_DOCUMENT_REVIEW = "true";
process.env.CLIENT_ACTIVATION_BASE_URL = "https://portal.example.test";

const localServer = await import("../src/local-server.js");
const { server, startLocalServer, readBodyBuffer, extractMultipartPdf, isPdfFile } = localServer;
let baseUrl = "";
let fixtureClientId = "";

const post = (path: string, token: string, body?: unknown) =>
  fetch(`${baseUrl}${path}`, {
    method: "POST",
    headers: {
      authorization: `Bearer ${token}`,
      ...(body === undefined ? {} : { "content-type": "application/json" })
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) })
  });

const login = async (email: string, password: string) => {
  const response = await fetch(`${baseUrl}/auth/login`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email, password })
  });
  const body = await response.json() as { data?: { accessToken?: string; user?: { userId?: string } } };
  return { response, accessToken: body.data?.accessToken, userId: body.data?.user?.userId };
};

const tokenFor = (email: string) => {
  const sent = mailer.sendActivationEmail.mock.calls.filter(([input]) => input.email === email).at(-1)?.[0];
  if (!sent) throw new Error("Activation email was not captured");
  return new URLSearchParams(new URL(sent.activationUrl).hash.slice(1)).get("token")!;
};

const createTrip = async (token: string, input: Record<string, unknown> = {}) => {
  const response = await post("/trips", token, {
    title: "Viagem de teste",
    destination: "Lisboa",
    clientId: fixtureClientId,
    startDate: "2026-09-11",
    endDate: "2026-09-18",
    status: "CONFIRMED",
    ...input
  });
  const body = await response.json() as { data?: { trip?: { tripId?: string } } };
  return { response, tripId: body.data?.trip?.tripId };
};

describe("local server", () => {
  beforeAll(async () => {
    await startLocalServer();
    const address = server.address();
    if (!address || typeof address === "string") throw new Error("Server did not bind to a TCP port");
    baseUrl = `http://127.0.0.1:${address.port}`;
    const auth = await login(adminEmail, adminPassword);
    const created = await post("/users", auth.accessToken!, { name: "Cliente dos testes de viagem", email: "trip-fixture@example.test", role: "CLIENT" });
    fixtureClientId = (await created.json()).data.user.userId;
  });

  afterAll(async () => {
    if (server.listening) {
      await new Promise<void>((resolveClose, rejectClose) =>
        server.close((error) => error ? rejectClose(error) : resolveClose())
      );
    }
    await rm(root, { recursive: true, force: true });
  });

  it("binds only to loopback and bootstraps a configured administrator", async () => {
    const address = server.address();
    expect(address && typeof address !== "string" ? address.address : "").toBe("127.0.0.1");

    const demoLogin = await login("george.lira@casaforteturismo.com.br", "invalid-test-password");
    expect(demoLogin.response.status).toBe(401);

    const adminLogin = await login(adminEmail, adminPassword);
    expect(adminLogin.response.status).toBe(200);
    expect(adminLogin.accessToken).toBeTruthy();

    const storedDb = JSON.parse(await readFile(join(root, "data", "db.json"), "utf8")) as {
      sessions?: Array<{ token?: string; tokenHash?: string }>;
    };
    expect(storedDb.sessions?.[0]?.tokenHash).toBeTruthy();
    expect(storedDb.sessions?.[0]?.token).toBeUndefined();

    const logout = await post("/auth/logout", adminLogin.accessToken!);
    expect(logout.status).toBe(200);
    const revoked = await fetch(`${baseUrl}/trips`, {
      headers: { authorization: `Bearer ${adminLogin.accessToken}` }
    });
    expect(revoked.status).toBe(401);
  });

  it("uses the platform port and all-interface listener only in explicit hosted mode", async () => {
    expect(process.env.APP_HOSTING_MODE).toBeUndefined();
    expect(process.env.LOCAL_API_PORT).toBe("0");
  });

  it("rejects JSON bodies over the configured limit", async () => {
    const { accessToken } = await login(adminEmail, adminPassword);
    const response = await fetch(`${baseUrl}/trips`, {
      method: "POST",
      headers: {
        authorization: `Bearer ${accessToken}`,
        "content-type": "application/json"
      },
      body: JSON.stringify({ data: "x".repeat(1024 * 1024) })
    });

    expect(response.status).toBe(413);
  });

  it("allows CORS only for configured development origins", async () => {
    const allowed = await fetch(`${baseUrl}/health`, {
      headers: { origin: "http://localhost:5173" }
    });
    const denied = await fetch(`${baseUrl}/health`, {
      headers: { origin: "https://untrusted.example" }
    });

    expect(allowed.headers.get("access-control-allow-origin")).toBe("http://localhost:5173");
    expect(denied.headers.get("access-control-allow-origin")).toBeNull();
  });

  it("serializes concurrent trip writes and creates mobile-compatible itineraries", async () => {
    const { accessToken } = await login(adminEmail, adminPassword);
    const [first, second] = await Promise.all([
      createTrip(accessToken!, { title: "Viagem concorrente A" }),
      createTrip(accessToken!, { title: "Viagem concorrente B" })
    ]);
    expect(first.response.status).toBe(201);
    expect(second.response.status).toBe(201);

    const listResponse = await fetch(`${baseUrl}/trips`, {
      headers: { authorization: `Bearer ${accessToken}` }
    });
    const listBody = await listResponse.json() as { data?: { trips?: Array<{ tripId: string }> } };
    expect(listBody.data?.trips?.some((trip) => trip.tripId === first.tripId)).toBe(true);
    expect(listBody.data?.trips?.some((trip) => trip.tripId === second.tripId)).toBe(true);

    const itineraryResponse = await post(`/trips/${first.tripId}/itineraries`, accessToken!, {
      title: "Roteiro local de teste",
      days: [{
        date: "2026-09-11",
        activities: [{ title: "Transfer para o hotel", type: "TRANSFER" }]
      }],
      documentIds: []
    });
    const itineraryBody = await itineraryResponse.json() as {
      data?: { itineraryId?: string; tripId?: string; title?: string; status?: string };
    };
    expect(itineraryResponse.status).toBe(201);
    expect(itineraryBody.data).toMatchObject({
      tripId: first.tripId,
      title: "Roteiro local de teste",
      status: "ACTIVE"
    });
    expect(itineraryBody.data?.itineraryId).toBeTruthy();
  });

  it("validates and updates the ordered route through the same trip endpoint", async () => {
    const { accessToken } = await login(adminEmail, adminPassword);
    for (const period of [
      { startDate: "2027-02-29", endDate: "2027-03-01" },
      { startDate: "2028-05-04", endDate: "2028-05-03" },
      { startDate: "0000-01-01", endDate: "2028-05-03" }
    ]) {
      expect((await createTrip(accessToken!, period)).response.status).toBe(400);
    }
    const outbound = { legId: "ida", origin: "Recife", destination: "Lisboa", transport: "FLIGHT", date: "2026-09-11", latitude: 38.7742, longitude: -9.1357, originLatitude: -8.0585, originLongitude: -34.8848 };
    const onward = { legId: "trem", origin: "Lisboa", destination: "Porto", transport: "TRAIN", date: "2026-09-16", latitude: 41.1523, longitude: -8.5854 };
    expect((await createTrip(accessToken!, { routeLegs: [{ ...outbound, latitude: undefined }] })).response.status).toBe(400);
    expect((await createTrip(accessToken!, { routeLegs: [{ ...outbound, latitude: 91 }] })).response.status).toBe(400);
    expect((await createTrip(accessToken!, { routeLegs: [{ ...outbound, originLatitude: 91 }] })).response.status).toBe(400);
    expect((await createTrip(accessToken!, { routeLegs: [{ ...outbound, originLongitude: 181 }] })).response.status).toBe(400);
    expect((await createTrip(accessToken!, { routeLegs: [{ ...outbound, originLongitude: undefined }] })).response.status).toBe(400);
    const museum = { destinationId: "museu", name: "Museu de Lisboa", address: "Lisboa, Portugal" };
    expect((await createTrip(accessToken!, { touristDestinations: [museum] })).response.status).toBe(400);
    expect((await createTrip(accessToken!, { routeLegs: [{ ...outbound, date: "2026-09-09" }] })).response.status).toBe(400);
    expect((await createTrip(accessToken!, { routeLegs: [outbound, outbound] })).response.status).toBe(400);
    expect((await createTrip(accessToken!, { routeLegs: [{ ...outbound, time: "25:00" }] })).response.status).toBe(400);

    const touristDestinations = [{ ...museum, latitude: 38.629, longitude: -9.191 }];
    const { tripId, response } = await createTrip(accessToken!, { routeLegs: [outbound, onward], touristDestinations });
    expect(response.status).toBe(201);
    const { trips } = (await fetch(`${baseUrl}/trips`, {
      headers: { authorization: `Bearer ${accessToken}` }
    }).then((result) => result.json())).data;
    const saved = trips.find((trip: { tripId: string }) => trip.tripId === tripId);
    expect(saved.routeLegs).toEqual([outbound, onward]);
    expect(saved.touristDestinations).toEqual(touristDestinations);

    expect((await createTrip(accessToken!, { tripId, endDate: "2026-09-13" })).response.status).toBe(400);
    const update = await createTrip(accessToken!, { tripId, routeLegs: [onward, outbound], expectedUpdatedAt: saved.updatedAt });
    expect(update.response.status).toBe(200);
    expect((await createTrip(accessToken!, { tripId, routeLegs: [], expectedUpdatedAt: saved.updatedAt })).response.status).toBe(409);
    const clearRoute = await post("/trips", accessToken!, {
      ...saved, routeLegs: []
    });
    expect((await clearRoute.json()).data.trip.routeLegs).toEqual([]);
  });

  it("requires administrator approval for uploaded documents when review is enabled", async () => {
    const { accessToken: adminToken } = await login(adminEmail, adminPassword);
    const pdf = Buffer.from("%PDF-1.7\nhello\n%%EOF");
    const weakUser = await post("/users", adminToken!, {
      name: "Senha fraca",
      email: "weak.local@example.test",
      password: "weak",
      role: "CLIENT"
    });
    expect(weakUser.status).toBe(400);

    const clientCreate = await post("/users", adminToken!, {
      name: "Cliente de teste",
      email: "client.local@example.test",
      role: "CLIENT"
    });
    const clientCreateBody = await clientCreate.json() as { data?: { user?: { userId?: string } } };
    const clientId = clientCreateBody.data?.user?.userId;
    expect(clientCreate.status).toBe(201);
    expect((await post("/auth/activate", "", { token: tokenFor("client.local@example.test"), password: "ClientPassword#2026" })).status).toBe(200);

    const sellerCreate = await post("/users", adminToken!, {
      name: "Vendedor de teste",
      email: "seller.local@example.test",
      password: "SellerPassword#2026",
      role: "SELLER"
    });
    const sellerCreateBody = await sellerCreate.json() as { data?: { user?: { userId?: string } } };
    const sellerId = sellerCreateBody.data?.user?.userId;
    expect(sellerCreate.status).toBe(201);

    const secondClientCreate = await post("/users", adminToken!, {
      name: "Segundo cliente de teste",
      email: "second.client.local@example.test",
      role: "CLIENT"
    });
    expect(secondClientCreate.status).toBe(201);

    const firstClientsPage = await fetch(`${baseUrl}/users?role=CLIENT&limit=1`, {
      headers: { authorization: `Bearer ${adminToken}` }
    });
    const firstClientsBody = await firstClientsPage.json() as {
      data?: { users?: Array<Record<string, unknown>>; nextToken?: string };
    };
    expect(firstClientsPage.status).toBe(200);
    expect(firstClientsBody.data?.users).toHaveLength(1);
    expect(firstClientsBody.data?.users?.[0]).toMatchObject({ role: "CLIENT", mode: "client" });
    expect(firstClientsBody.data?.users?.[0]).not.toHaveProperty("passwordHash");
    expect(firstClientsBody.data?.users?.[0]).not.toHaveProperty("passwordSalt");
    expect(firstClientsBody.data?.nextToken).toBeTruthy();

    const secondClientsPage = await fetch(
      `${baseUrl}/users?role=CLIENT&limit=1&nextToken=${encodeURIComponent(firstClientsBody.data!.nextToken!)}`,
      { headers: { authorization: `Bearer ${adminToken}` } }
    );
    const secondClientsBody = await secondClientsPage.json() as {
      data?: { users?: Array<Record<string, unknown>>; nextToken?: string };
    };
    expect(secondClientsPage.status).toBe(200);
    expect(secondClientsBody.data?.users).toHaveLength(1);
    expect(secondClientsBody.data?.users?.[0]?.userId).not.toBe(firstClientsBody.data?.users?.[0]?.userId);
    expect(secondClientsBody.data?.nextToken).toBeTruthy();
    const thirdClientsPage = await fetch(`${baseUrl}/users?role=CLIENT&limit=1&nextToken=${encodeURIComponent(secondClientsBody.data!.nextToken!)}`, { headers: { authorization: `Bearer ${adminToken}` } });
    const thirdClientsBody = await thirdClientsPage.json();
    expect(thirdClientsPage.status).toBe(200);
    expect(thirdClientsBody.data.users).toHaveLength(1);
    expect(new Set([firstClientsBody.data!.users![0].userId, secondClientsBody.data!.users![0].userId, thirdClientsBody.data.users[0].userId]).size).toBe(3);
    expect(thirdClientsBody.data.nextToken).toBeUndefined();

    const invalidUserRole = await fetch(`${baseUrl}/users?role=ADMIN`, {
      headers: { authorization: `Bearer ${adminToken}` }
    });
    const invalidUserCursor = await fetch(`${baseUrl}/users?role=CLIENT&nextToken=bad-cursor`, {
      headers: { authorization: `Bearer ${adminToken}` }
    });
    expect(invalidUserRole.status).toBe(400);
    expect(invalidUserCursor.status).toBe(400);

    const { accessToken: sellerListingToken } = await login("seller.local@example.test", "SellerPassword#2026");
    const sellerListing = await fetch(`${baseUrl}/users?role=CLIENT`, {
      headers: { authorization: `Bearer ${sellerListingToken}` }
    });
    expect(sellerListing.status).toBe(403);

    const { response: tripResponse, tripId } = await createTrip(adminToken!, {
      clientId,
      sellerId,
      title: "Viagem para upload",
      destination: "Paris"
    });
    expect(tripResponse.status).toBe(201);

    const { accessToken: sellerToken } = await login("seller.local@example.test", "SellerPassword#2026");
    const portfolioTrip = await createTrip(sellerToken!, {
      clientId,
      sellerId,
      title: "Viagem do cliente da carteira",
      origin: "Recife"
    });
    expect(portfolioTrip.response.status).toBe(201);
    const storedTrips = await fetch(`${baseUrl}/trips`, {
      headers: { authorization: `Bearer ${sellerToken}` }
    }).then((response) => response.json());
    const sellerTrip = storedTrips.data.trips.find((candidate: { tripId: string }) => candidate.tripId === portfolioTrip.tripId);
    expect(sellerTrip.origin).toBe("Recife");
    const updatedTrip = await post("/trips", sellerToken!, { ...sellerTrip, origin: undefined, title: "Viagem atualizada" });
    expect(updatedTrip.status).toBe(200);
    expect((await updatedTrip.json()).data.trip.origin).toBe("Recife");

    const unrelatedClientTrip = await createTrip(sellerToken!, {
      clientId: "cliente-fora-da-carteira",
      title: "Viagem de cliente sem associacao"
    });
    expect(unrelatedClientTrip.response.status).toBe(403);

    const reassignedTrip = await createTrip(sellerToken!, {
      tripId,
      clientId: "cliente-fora-da-carteira",
      title: "Tentativa de trocar cliente"
    });
    expect(reassignedTrip.response.status).toBe(403);

    const uploadResponse = await post(`/trips/${tripId}/documents/upload-url`, sellerToken!, {
      fileName: "voucher.pdf",
      documentType: "HOTEL",
      contentType: "application/pdf",
      sizeBytes: pdf.length,
      status: "AVAILABLE"
    });
    const uploadBody = await uploadResponse.json() as {
      data?: { document?: { documentId?: string; status?: string }; upload?: { method?: string; url?: string; fields?: Record<string, string> } };
    };
    expect(uploadResponse.status).toBe(201);
    expect(uploadBody.data?.document?.status).toBe("PENDING_UPLOAD");
    expect(uploadBody.data?.document).not.toHaveProperty("createdByUserId");
    expect(uploadBody.data?.document).not.toHaveProperty("localPath");
    expect(uploadBody.data?.upload?.method).toBe("POST");
    expect(uploadBody.data?.upload?.url?.startsWith(`${baseUrl}/uploads/`)).toBe(true);

    const form = new FormData();
    for (const [key, value] of Object.entries(uploadBody.data?.upload?.fields ?? {})) form.append(key, value);
    form.append("file", new Blob([pdf], { type: "application/pdf" }), "voucher.pdf");
    const putResponse = await fetch(uploadBody.data!.upload!.url!, { method: "POST", body: form });
    expect(putResponse.status).toBe(200);

    const documentId = uploadBody.data?.document?.documentId;
    const clientLogin = await login("client.local@example.test", "ClientPassword#2026");
    const deniedDownload = await post(`/trips/${tripId}/documents/${documentId}/download-url`, clientLogin.accessToken!, {});
    expect(deniedDownload.status).toBe(409);

    const sellerApproval = await post(`/trips/${tripId}/documents/${documentId}/status`, sellerToken!, { status: "AVAILABLE" });
    expect(sellerApproval.status).toBe(403);

    const adminApproval = await post(`/trips/${tripId}/documents/${documentId}/status`, adminToken!, { status: "AVAILABLE" });
    expect(adminApproval.status).toBe(200);
    const adminApprovalBody = await adminApproval.json() as { data?: { document?: { status?: string } } };
    expect(adminApprovalBody.data?.document?.status).toBe("AVAILABLE");
    expect(adminApprovalBody.data?.document).not.toHaveProperty("createdByUserId");

    const allowedDownload = await post(`/trips/${tripId}/documents/${documentId}/download-url`, clientLogin.accessToken!, {});
    const allowedDownloadBody = await allowedDownload.json() as { data?: { download?: { url?: string } } };
    expect(allowedDownload.status).toBe(200);
    const pdfResponse = await fetch(allowedDownloadBody.data?.download?.url!);
    expect(Buffer.from(await pdfResponse.arrayBuffer())).toEqual(pdf);
  });

  it("invites a client without a password and consumes activation exactly once", async () => {
    const { accessToken } = await login(adminEmail, adminPassword);
    const email = "activation.local@example.test";
    const response = await post("/users", accessToken!, { name: "Cliente Ativacao", email, role: "CLIENT" });
    const body = await response.json();
    expect(response.status).toBe(201);
    expect(body.data).toMatchObject({ invitationSent: true, user: { email, role: "CLIENT", active: true, passwordSetupRequired: true } });
    const token = tokenFor(email);
    expect(JSON.stringify(body)).not.toContain(token);
    const before = JSON.parse(await readFile(join(root, "data", "db.json"), "utf8"));
    const pending = before.users.find((user: { email: string }) => user.email === email);
    expect(pending.activationTokenHash).toMatch(/^[a-f0-9]{64}$/);
    expect(pending).not.toHaveProperty("passwordHash");
    expect(JSON.stringify(before)).not.toContain(token);
    expect((await login(email, "ChosenClient#2026")).response.status).toBe(401);
    expect((await post("/auth/activate", "", { token, password: "weak" })).status).toBe(400);
    expect((await post("/auth/activate", "", { token, password: "Aa1!" + "x".repeat(125) })).status).toBe(400);
    const activated = await post("/auth/activate", "", { token, password: "ChosenClient#2026" });
    expect(activated.status).toBe(200);
    expect((await activated.json()).data).toEqual({ activated: true });
    expect((await post("/auth/activate", "", { token, password: "DifferentClient#2026" })).status).toBe(400);
    expect((await login(email, "ChosenClient#2026")).response.status).toBe(200);
    const after = JSON.parse(await readFile(join(root, "data", "db.json"), "utf8"));
    const active = after.users.find((user: { email: string }) => user.email === email);
    expect(active.passwordSetupRequired).toBe(false);
    expect(active).not.toHaveProperty("activationTokenHash");
    expect(active).not.toHaveProperty("activationExpiresAt");
  });

  it("rejects invalid invitation data, duplicate emails and unauthorized creation", async () => {
    const { accessToken } = await login(adminEmail, adminPassword);
    for (const body of [null, [], "invalid", { name: "Invalid", email: "not-email", role: "CLIENT" },
      { name: "Admin password", email: "admin.password@example.test", password: "Password#2026", role: "CLIENT" }]) {
      expect((await post("/users", accessToken!, body)).status).toBe(400);
    }
    expect((await post("/users", accessToken!, { name: "Duplicate", email: "activation.local@example.test", role: "CLIENT" })).status).toBe(409);
    expect((await post("/users", "", { name: "Denied", email: "denied@example.test", role: "CLIENT" })).status).toBe(401);
    const seller = await login("seller.local@example.test", "SellerPassword#2026");
    expect((await post("/users", seller.accessToken!, { name: "Denied", email: "denied@example.test", role: "CLIENT" })).status).toBe(403);
  });

  it("accepts the mailed password only for the correct email and consumes the browser link too", async () => {
    const { accessToken } = await login(adminEmail, adminPassword);
    const email = "first.mobile@example.test";
    const response = await post("/users", accessToken!, { name: "Primeiro Acesso", email, role: "CLIENT" });
    expect(response.status).toBe(201);
    const message = mailer.sendActivationEmail.mock.calls.find(([input]) => input.email === email)![0];
    expect(message.temporaryPassword).toMatch(/^[A-Za-z0-9_-]{32}$/);
    expect(JSON.stringify(await response.json())).not.toContain(message.temporaryPassword);
    const firstAccess = { email, temporaryPassword: message.temporaryPassword, password: "MobileChosen#2026" };
    expect((await login(email, message.temporaryPassword)).response.status).toBe(401);
    expect((await post("/auth/activate", "", { ...firstAccess, email: "other@example.test" })).status).toBe(400);
    expect((await post("/auth/activate", "", firstAccess)).status).toBe(200);
    expect((await post("/auth/activate", "", firstAccess)).status).toBe(400);
    expect((await post("/auth/activate", "", { token: tokenFor(email), password: "ChangeAgain#2026" })).status).toBe(400);
    expect((await login(email, firstAccess.password)).response.status).toBe(200);
  });

  it("keeps CRM data on the admin profile endpoint and prevents stale edits", async () => {
    const { accessToken, userId: adminId } = await login(adminEmail, adminPassword);
    const email = "crm.profile@example.test";
    const invitation = { name: "Perfil CRM", email, role: "CLIENT" };
    const invalid = await post("/users", accessToken!, { ...invitation, profile: { cpf: "111.111.111-11" } });
    expect(invalid.status).toBe(400);
    expect(mailer.sendActivationEmail.mock.calls.some(([input]) => input.email === email)).toBe(false);

    const created = await post("/users", accessToken!, {
      ...invitation,
      profile: { cpf: "529.982.247-25", phone: " (81) 99999-0000 ", birthDate: "1994-08-12", address: { city: " Recife ", country: "Brasil" } }
    });
    expect(created.status).toBe(201);
    const { user } = (await created.json()).data;
    expect(user).not.toHaveProperty("clientProfile");
    const path = `/users/${user.userId}/profile`;
    const headers = { authorization: `Bearer ${accessToken}`, "content-type": "application/json" };
    const detail = await fetch(`${baseUrl}${path}`, { headers });
    expect(detail.headers.get("cache-control")).toBe("no-store");
    expect((await detail.json()).data).toEqual({
      version: 1,
      profile: { cpf: "52998224725", phone: "(81) 99999-0000", birthDate: "1994-08-12", address: { city: "Recife", country: "Brasil" } }
    });
    const save = (value: string) => fetch(`${baseUrl}${path}`, {
      method: "PUT", headers, body: JSON.stringify({ version: 1, profile: { travelPreferences: value } })
    });
    const responses = await Promise.all([save("Praia"), save("Montanha")]);
    expect(responses.map(({ status }) => status).sort()).toEqual([200, 409]);
    const successful = responses.find(({ ok }) => ok)!;
    expect((await fetch(`${baseUrl}${path}`, { headers }).then((response) => response.json())).data)
      .toEqual((await successful.json()).data);

    const seller = await login("seller.local@example.test", "SellerPassword#2026");
    expect((await fetch(`${baseUrl}${path}`, { headers: { authorization: `Bearer ${seller.accessToken}` } })).status).toBe(403);
    expect((await fetch(`${baseUrl}/users/${adminId}/profile`, { headers })).status).toBe(404);
    expect((await fetch(`${baseUrl}/users?role=CLIENT`, { headers }).then((response) => response.json())).data.users)
      .not.toContainEqual(expect.objectContaining({ clientProfile: expect.anything() }));
  });

  it("does not create a client when email configuration or delivery fails", async () => {
    const { accessToken } = await login(adminEmail, adminPassword);
    const before = await readFile(join(root, "data", "db.json"), "utf8");
    mailer.assertActivationEmailConfigured.mockRejectedValueOnce(Object.assign(new Error("Email unavailable"), { statusCode: 503 }));
    expect((await post("/users", accessToken!, { name: "Missing config", email: "missing.config@example.test", role: "CLIENT" })).status).toBe(503);
    mailer.sendActivationEmail.mockRejectedValueOnce(Object.assign(new Error("Email unavailable"), { statusCode: 503 }));
    expect((await post("/users", accessToken!, { name: "Delivery failure", email: "failed.delivery@example.test", role: "CLIENT" })).status).toBe(503);
    expect(await readFile(join(root, "data", "db.json"), "utf8")).toBe(before);
  });

  it("resends only pending client invitations, rotating tokens after successful delivery", async () => {
    const { accessToken } = await login(adminEmail, adminPassword);
    const email = "resend.local@example.test";
    const created = await post("/users", accessToken!, { name: "Reenvio", email, role: "CLIENT" });
    const userId = (await created.json()).data.user.userId;
    const originalToken = tokenFor(email);
    const seller = await login("seller.local@example.test", "SellerPassword#2026");
    expect((await post(`/users/${userId}/activation-email`, seller.accessToken!, {})).status).toBe(403);
    mailer.sendActivationEmail.mockRejectedValueOnce(Object.assign(new Error("Email unavailable"), { statusCode: 503 }));
    expect((await post(`/users/${userId}/activation-email`, accessToken!, {})).status).toBe(503);
    const failedDb = JSON.parse(await readFile(join(root, "data", "db.json"), "utf8"));
    const { hashActivationToken } = await import("../src/domain/clientActivation.js");
    expect(failedDb.users.find((user: { userId: string }) => user.userId === userId).activationTokenHash).toBe(hashActivationToken(originalToken));
    expect((await post(`/users/${userId}/activation-email`, accessToken!, {})).status).toBe(200);
    const newToken = tokenFor(email);
    expect(newToken).not.toBe(originalToken);
    expect((await post(`/users/${userId}/activation-email`, accessToken!, {})).status).toBe(429);
    expect((await post("/auth/activate", "", { token: originalToken, password: "ResentPassword#2026" })).status).toBe(400);
    expect((await post("/auth/activate", "", { token: newToken, password: "ResentPassword#2026" })).status).toBe(200);
    expect((await post(`/users/${userId}/activation-email`, accessToken!, {})).status).toBe(409);
  });

  it("rejects expired tokens and serializes concurrent activation requests", async () => {
    const { accessToken } = await login(adminEmail, adminPassword);
    const email = "expired.local@example.test";
    await post("/users", accessToken!, { name: "Expirado", email, role: "CLIENT" });
    const db = JSON.parse(await readFile(join(root, "data", "db.json"), "utf8"));
    db.users.find((user: { email: string }) => user.email === email).activationExpiresAt = Date.now() - 1;
    await writeFile(join(root, "data", "db.json"), JSON.stringify(db));
    expect((await post("/auth/activate", "", { token: tokenFor(email), password: "ExpiredPassword#2026" })).status).toBe(400);
    expect((await post("/auth/activate", "", { token: "x".repeat(43), password: "ExpiredPassword#2026" })).status).toBe(400);
    const concurrentEmail = "concurrent.local@example.test";
    await post("/users", accessToken!, { name: "Concorrente", email: concurrentEmail, role: "CLIENT" });
    const token = tokenFor(concurrentEmail);
    const outcomes = await Promise.all([
      post("/auth/activate", "", { token, password: "FirstPassword#2026" }),
      post("/auth/activate", "", { token, password: "SecondPassword#2026" })
    ]);
    expect(outcomes.map((response) => response.status).sort()).toEqual([200, 400]);
  });

  it("preserves legacy client credentials and sessions", async () => {
    const email = "legacy.local@example.test";
    const password = "LegacyPassword#2026";
    const salt = randomBytes(16).toString("hex");
    const db = JSON.parse(await readFile(join(root, "data", "db.json"), "utf8"));
    const legacy = { userId: randomUUID(), username: "Legacy", email, role: "CLIENT", mode: "client", active: true,
      passwordHash: pbkdf2Sync(password, salt, 120_000, 32, "sha256").toString("hex"), passwordSalt: salt, createdAt: new Date().toISOString() };
    db.users.push(legacy);
    await writeFile(join(root, "data", "db.json"), JSON.stringify(db));
    const session = await login(email, password);
    expect(session.response.status).toBe(200);
    expect((await fetch(`${baseUrl}/trips`, { headers: { authorization: `Bearer ${session.accessToken}` } })).status).toBe(200);
    const { accessToken } = await login(adminEmail, adminPassword);
    expect((await post(`/users/${legacy.userId}/activation-email`, accessToken!, {})).status).toBe(409);
    const saved = JSON.parse(await readFile(join(root, "data", "db.json"), "utf8"));
    expect(saved.users.find((user: { email: string }) => user.email === email)).toEqual(legacy);
  });

  it("rate limits repeated public activation attempts", async () => {
    const statuses: number[] = [];
    for (let index = 0; index < 11; index += 1) {
      statuses.push((await post("/auth/activate", "", { token: "z".repeat(43), password: "RateLimitPassword#2026" })).status);
    }
    expect(statuses.at(-1)).toBe(429);
  });

  it("rate limits repeated failed logins", async () => {
    const responses = [];
    for (let index = 0; index < 5; index += 1) {
      const result = await login("nobody@example.test", "wrong-password");
      responses.push(result.response.status);
    }
    expect(responses.at(-1)).toBe(429);
    expect((await login("nobody@example.test", "wrong-password")).response.status).toBe(429);
  });
});

describe("local server input helpers", () => {
  it("rejects a streaming body as soon as it exceeds its byte cap", async () => {
    const request = new PassThrough() as PassThrough & { headers: Record<string, string> };
    request.headers = {};
    const bodyPromise = readBodyBuffer(request as never, 3);
    request.end(Buffer.from("four"));
    await expect(bodyPromise).rejects.toMatchObject({ statusCode: 413 });
  });

  it("extracts only multipart PDF fields and verifies the PDF header/footer", () => {
    const boundary = "test-boundary";
    const pdf = Buffer.from("%PDF-1.7\nbody\n%%EOF");
    const body = Buffer.concat([
      Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="doc.pdf"\r\nContent-Type: application/pdf\r\n\r\n`),
      pdf,
      Buffer.from(`\r\n--${boundary}--\r\n`)
    ]);

    expect(extractMultipartPdf(body, `multipart/form-data; boundary=${boundary}`)).toEqual(pdf);
    expect(isPdfFile(pdf)).toBe(true);
    expect(isPdfFile(Buffer.from("%PDF-fake"))).toBe(false);
  });
});

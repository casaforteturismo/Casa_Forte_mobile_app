import { createHash, randomBytes, randomUUID } from "node:crypto";
import { z } from "zod";
import { HttpError } from "../shared/http.js";
import { assertCrmActor, crmSnapshot, type CrmActor } from "../domain/crm.js";
import type { CrmState } from "../contracts/crm.js";
import type { AgencySettings, OfficeState, OfficeTrip, OfficeSnapshot, PublishedAgency, Proposal, SharedAccess, FinancialEntry } from "../contracts/office.js";

export type OfficeUser = CrmActor & { email: string };
export type OfficeDocument = {
  documentId: string; tripId: string; status: string; audience?: "TRIP" | "PARTICIPANTS";
  participantIds?: string[]; updatedAt: string; fileName?: string;
};
export type OfficeDb = { office: OfficeState; crm: CrmState; trips: OfficeTrip[]; users: OfficeUser[]; documents: OfficeDocument[] };
export const text = (max = 300) => z.string().trim().max(max);
export const id = text(100).min(1);
export const version = z.number().int().min(1).max(Number.MAX_SAFE_INTEGER - 1);
export const money = z.number().int().min(0).max(100_000_000_000);
export const currency = z.enum(["BRL", "USD", "EUR"]);
export const serviceKind = z.enum(["FLIGHT", "HOTEL", "TRANSFER", "INSURANCE", "TOUR", "TRAIN", "OTHER"]);
export const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine((value) => {
  const parsed = new Date(`${value}T12:00:00Z`);
  return value.slice(0, 4) !== "0000" && Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}, "Informe uma data de calendário válida.");
export const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
export const timezone = text(100).refine((value) => {
  try { new Intl.DateTimeFormat("en", { timeZone: value }).format(); return true; } catch { return false; }
}, "Informe um fuso horário válido.");
export const email = text(254).refine((value) => !value || z.email().safeParse(value).success, "Informe um e-mail válido.").transform((value) => value.toLowerCase());
export const parse = <T>(schema: z.ZodType<T>, input: unknown): T => {
  const result = schema.safeParse(input);
  if (!result.success) throw new HttpError(400, result.error.issues[0]?.code === "custom" ? result.error.issues[0].message : "Confira os campos obrigatórios, valores, datas e limites informados.");
  return result.data;
};
export const ensureVersion = (current: number, expected: number) => {
  if (current !== expected) throw new HttpError(409, "O registro mudou em outra sessão. Atualize os dados antes de salvar novamente.");
};
export const todayIn = (zone: string, now = new Date()) => new Intl.DateTimeFormat("en-CA", { timeZone: zone, year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
export const addDays = (day: string, count: number) => new Date(Date.parse(`${day}T12:00:00Z`) + count * 86400000).toISOString().slice(0, 10);
export const defaults = (): AgencySettings => ({
  version: 1, companyName: "Casa Forte Turismo", portalName: "Portal Casa Forte", registrationNumber: "",
  logoUrl: "", primaryColor: "#4D0C0B", secondaryColor: "#BBA374", supportName: "Equipe Casa Forte",
  supportEmail: "george.lira@casaforteturismo.com.br", supportPhone: "(81) 99965-7567", whatsappNumber: "5581999657567", privacyUrl: "", about: "",
  itineraryIntroduction: "Sua viagem organizada em cada detalhe.", satisfactionIntroduction: "Conte como foi sua experiência com a Casa Forte.",
  defaultDocumentStatus: "AVAILABLE", requireDocumentReview: false,
  notifyClientOnDocument: true, notifyClientOnTripChange: true, taskReminders: true, serviceReminders: true,
  postSaleDelayDays: 2, timezone: "America/Fortaleza", financeUserIds: [], catalogUserIds: [],
  tags: ["família", "casal", "internacional"], lossReasons: ["Preço", "Mudança de planos", "Sem retorno"], textShortcuts: [],
});
export const emptyOfficeState = (): OfficeState => {
  const settings = defaults();
  return { settings, publishedSettings: structuredClone(settings), settingsHistory: [], suppliers: [], library: [], proposals: [], sales: [], financialEntries: [], participants: [], services: [], checklists: [], operations: [], contracts: [], postSaleCases: [], notifications: [], shares: [], audit: [], travelerChecklists: [], surveyResponses: [] };
};
export const publicAgency = (settings: AgencySettings): PublishedAgency => {
  const { companyName, portalName, registrationNumber, logoUrl, primaryColor, secondaryColor, supportName, supportEmail, supportPhone, whatsappNumber, privacyUrl, about, itineraryIntroduction, satisfactionIntroduction, version: current } = settings;
  return { companyName, portalName, registrationNumber, logoUrl, primaryColor, secondaryColor, supportName, supportEmail, supportPhone, whatsappNumber, privacyUrl, about, itineraryIntroduction, satisfactionIntroduction, defaultDocumentStatus: settings.defaultDocumentStatus, requireDocumentReview: process.env.LOCAL_REQUIRE_DOCUMENT_REVIEW === "true" || settings.requireDocumentReview, version: current };
};
export const financeAllowed = (db: OfficeDb, actor: CrmActor) => actor.role === "ADMIN" || (actor.role === "SELLER" && db.office.publishedSettings.financeUserIds.includes(actor.userId));
export const catalogAllowed = (db: OfficeDb, actor: CrmActor) => actor.role === "ADMIN" || (actor.role === "SELLER" && db.office.publishedSettings.catalogUserIds.includes(actor.userId));
export const requireFinance = (db: OfficeDb, actor: CrmActor) => { assertCrmActor(actor); if (!financeAllowed(db, actor)) throw new HttpError(403, "Seu perfil não tem acesso ao financeiro."); };
export const requireAdmin = (actor: CrmActor) => { assertCrmActor(actor); if (actor.role !== "ADMIN") throw new HttpError(403, "Somente administradores podem realizar esta alteração."); };
export const ownerAllowed = (actor: CrmActor, ownerId: string) => actor.role === "ADMIN" || (actor.role === "SELLER" && actor.userId === ownerId);
export const opportunityFor = (db: OfficeDb, actor: CrmActor, opportunityId: string) => {
  assertCrmActor(actor);
  const item = db.crm.opportunities.find((item) => item.opportunityId === opportunityId && ownerAllowed(actor, item.ownerId));
  if (!item) throw new HttpError(404, "Oportunidade não encontrada na sua carteira.");
  return item;
};
export const tripFor = (db: OfficeDb, actor: CrmActor, tripId: string) => {
  assertCrmActor(actor);
  const trip = db.trips.find((trip) => trip.tripId === tripId && ownerAllowed(actor, trip.sellerId ?? ""));
  if (!trip) throw new HttpError(404, "Viagem não encontrada na sua carteira.");
  return trip;
};
export const canReadTrip = (db: OfficeDb, actor: CrmActor, trip: OfficeTrip) => actor.active && (actor.role === "ADMIN" || (actor.role === "SELLER" && trip.sellerId === actor.userId) || (actor.role === "CLIENT" && (trip.clientId === actor.userId || db.office.participants.some((participant) => participant.tripId === trip.tripId && participant.active && participant.portalUserId === actor.userId))));
export const saleFor = (db: OfficeDb, actor: CrmActor, saleId: string) => {
  assertCrmActor(actor);
  const sale = db.office.sales.find((sale) => sale.saleId === saleId && ownerAllowed(actor, sale.ownerId));
  if (!sale) throw new HttpError(404, "Venda não encontrada na sua carteira.");
  return sale;
};
export const audit = (db: OfficeDb, actor: CrmActor, action: string, resourceId: string) => {
  db.office.audit.push({ auditId: randomUUID(), actorId: actor.userId, actorName: actor.username, action, resourceId, createdAt: new Date().toISOString() });
};
export const crmEvent = (db: OfficeDb, actor: CrmActor, opportunityId: string, message: string) => db.crm.events.push({ eventId: randomUUID(), opportunityId, actorId: actor.userId, actorName: actor.username, message, createdAt: new Date().toISOString() });
export const paidAmount = (entry: FinancialEntry) => entry.settlements.reduce((sum, payment) => sum + (payment.reversedAt ? 0 : payment.amountCents), 0);
export const cleanProposal = (proposal: Proposal, costs: boolean): Proposal => ({ ...proposal, revisions: proposal.revisions.map((revision) => ({ ...revision, items: revision.items.map((item) => { const { costCents, ...rest } = item; return costs ? { ...rest, costCents } : rest; }) })) });
export const officeSnapshot = (db: OfficeDb, actor: CrmActor): OfficeSnapshot => {
  assertCrmActor(actor);
  const crm = crmSnapshot(db.crm, actor, db);
  const opportunityIds = new Set(crm.opportunities.map((item) => item.opportunityId));
  const trips = db.trips.filter((trip) => ownerAllowed(actor, trip.sellerId ?? ""));
  const tripIds = new Set(trips.map((trip) => trip.tripId));
  const sales = db.office.sales.filter((sale) => ownerAllowed(actor, sale.ownerId));
  const saleIds = new Set(sales.map((sale) => sale.saleId));
  const costs = financeAllowed(db, actor);
  const resources = new Set([...opportunityIds, ...tripIds, ...saleIds, ...crm.contacts.map((item) => item.contactId)]);
  return {
    permissions: { finance: costs, catalog: catalogAllowed(db, actor), settings: actor.role === "ADMIN" },
    commercialOptions: { tags: db.office.publishedSettings.tags, lossReasons: db.office.publishedSettings.lossReasons, textShortcuts: db.office.publishedSettings.textShortcuts },
    agency: publicAgency(db.office.publishedSettings), settings: actor.role === "ADMIN" ? db.office.settings : undefined,
    settingsHistory: actor.role === "ADMIN" ? db.office.settingsHistory.map((item) => ({ version: item.settings.version, companyName: item.settings.companyName, publishedAt: item.publishedAt })) : [],
    crm, trips: trips.map(({ tripId, title, destination, origin, clientId, clientName, buyerContactId, sellerId, startDate, endDate, status, imageKey, destinationImageKey, createdAt, updatedAt }) => ({ tripId, title, destination, origin, clientId, clientName, buyerContactId, sellerId, startDate, endDate, status, imageKey, destinationImageKey, createdAt, updatedAt })),
    suppliers: db.office.suppliers, library: db.office.library,
    proposals: db.office.proposals.filter((proposal) => opportunityIds.has(proposal.opportunityId)).map((proposal) => cleanProposal(proposal, costs)),
    sales: sales.map((sale) => { const { costCents, commissionCents, ...rest } = sale; return costs ? { ...rest, costCents, commissionCents } : rest; }),
    financialEntries: costs ? db.office.financialEntries.filter((entry) => ownerAllowed(actor, entry.ownerId)) : [],
    participants: db.office.participants.filter((item) => tripIds.has(item.tripId)),
    services: db.office.services.filter((item) => tripIds.has(item.tripId)).map((item) => { const { costCents, ...rest } = item; return costs ? { ...rest, costCents } : rest; }),
    checklists: db.office.checklists.filter((item) => tripIds.has(item.tripId)), operations: db.office.operations.filter((item) => tripIds.has(item.tripId)),
    contracts: db.office.contracts.filter((item) => saleIds.has(item.saleId)), postSaleCases: db.office.postSaleCases.filter((item) => ownerAllowed(actor, item.ownerId)),
    notifications: db.office.notifications.filter((item) => item.userId === actor.userId),
    audit: db.office.audit.filter((item) => actor.role === "ADMIN" || item.actorId === actor.userId || resources.has(item.resourceId)).slice(-500),
    documents: db.documents.filter((item) => tripIds.has(item.tripId)).map((item) => ({ documentId: item.documentId, tripId: item.tripId, fileName: item.fileName ?? "Documento", status: item.status, audience: item.audience ?? "TRIP", participantIds: item.participantIds ?? [], updatedAt: item.updatedAt })),
    surveyResponses: db.office.surveyResponses.filter((response) => db.office.postSaleCases.some((item) => item.caseId === response.caseId && ownerAllowed(actor, item.ownerId))),
  };
};
export const tokenHash = (token: string) => createHash("sha256").update(token).digest("hex");
export const createShare = (db: OfficeDb, kind: SharedAccess["kind"], resourceId: string, revisionId = "") => {
  const token = randomBytes(32).toString("base64url");
  const now = new Date();
  for (const share of db.office.shares) if (share.kind === kind && share.resourceId === resourceId && share.revisionId === revisionId && !share.revokedAt) share.revokedAt = now.toISOString();
  db.office.shares.push({ shareId: randomUUID(), kind, resourceId, revisionId, tokenHash: tokenHash(token), expiresAt: new Date(now.getTime() + 30 * 86400000).toISOString(), createdAt: now.toISOString() });
  return { token, path: `/${kind === "PROPOSAL" ? "proposal" : kind === "CONTRACT" ? "contract" : "survey"}#${token}` };
};
export const shareFor = (db: OfficeDb, token: string, kind: SharedAccess["kind"]) => {
  if (!/^[\w-]{43}$/.test(token)) throw new HttpError(404, "Link indisponível ou expirado.");
  const hash = tokenHash(token);
  const share = db.office.shares.find((item) => item.tokenHash === hash && item.kind === kind && !item.revokedAt && item.expiresAt > new Date().toISOString());
  if (!share) throw new HttpError(404, "Link indisponível ou expirado.");
  return share;
};

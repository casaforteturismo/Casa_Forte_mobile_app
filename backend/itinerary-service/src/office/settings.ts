import { z } from "zod";
import { HttpError } from "../shared/http.js";
import { crmContactFields, type CrmActor } from "../domain/crm.js";
import { audit, crmEvent, email, ensureVersion, id, parse, publicAgency, requireAdmin, text, timezone, version, type OfficeDb } from "./common.js";

const link = text(600).refine((value) => {
  if (!value) return true;
  try { const url = new URL(value); return url.protocol === "https:" && !url.username && !url.password; } catch { return false; }
}, "Informe um endereço HTTPS válido.");
const logo = z.string().max(350_000).refine((value) => !value || /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(value) || link.safeParse(value).success, "Use uma imagem PNG, JPEG ou WebP ou um endereço HTTPS.");
const settingsSchema = z.strictObject({
  version, companyName: text(160).min(2), portalName: text(120).min(2), registrationNumber: text(30), logoUrl: logo,
  primaryColor: z.string().regex(/^#[\da-fA-F]{6}$/), secondaryColor: z.string().regex(/^#[\da-fA-F]{6}$/),
  supportName: text(160), supportEmail: email, supportPhone: text(30), whatsappNumber: text(20).regex(/^\+?\d{8,15}$|^$/),
  privacyUrl: link, about: text(8000), itineraryIntroduction: text(4000), satisfactionIntroduction: text(2000),
  defaultDocumentStatus: z.enum(["AVAILABLE", "PENDING_UPLOAD"]), requireDocumentReview: z.boolean(),
  notifyClientOnDocument: z.boolean(), notifyClientOnTripChange: z.boolean(), taskReminders: z.boolean(), serviceReminders: z.boolean(),
  postSaleDelayDays: z.number().int().min(0).max(90), timezone,
  financeUserIds: z.array(id).max(100), catalogUserIds: z.array(id).max(100),
  tags: z.array(text(40).min(1)).max(100), lossReasons: z.array(text(160).min(1)).max(100),
  textShortcuts: z.array(z.strictObject({ title: text(80).min(1), content: text(4000).min(1) })).max(100),
});
export const settingsCommand = (db: OfficeDb, actor: CrmActor, command: string, input: unknown): Record<string, unknown> => {
  requireAdmin(actor);
  if (command === "settings.save") {
    const next = parse(settingsSchema, input);
    ensureVersion(db.office.settings.version, next.version);
    for (const userId of [...next.financeUserIds, ...next.catalogUserIds]) if (!db.users.some((user) => user.userId === userId && user.active && user.role !== "CLIENT")) throw new HttpError(400, "As permissões devem ser atribuídas a integrantes ativos da equipe.");
    db.office.settings = { ...next, version: next.version + 1 };
    audit(db, actor, "Rascunho das configurações atualizado", "settings");
    return { version: db.office.settings.version };
  }
  const body = parse(z.strictObject({ version, restoreVersion: version.optional() }), input);
  ensureVersion(db.office.settings.version, body.version);
  if (command === "settings.publish") {
    db.office.publishedSettings = structuredClone(db.office.settings);
    if (!db.office.settingsHistory.some((item) => item.settings.version === db.office.settings.version)) db.office.settingsHistory.push({ settings: structuredClone(db.office.settings), actorId: actor.userId, publishedAt: new Date().toISOString() });
    audit(db, actor, "Configurações publicadas", "settings");
    return { agency: publicAgency(db.office.publishedSettings) };
  }
  const previous = db.office.settingsHistory.find((item) => item.settings.version === body.restoreVersion);
  if (!previous) throw new HttpError(404, "Versão publicada não encontrada.");
  db.office.settings = { ...structuredClone(previous.settings), version: db.office.settings.version + 1 };
  audit(db, actor, `Versão ${body.restoreVersion} restaurada como rascunho`, "settings");
  return { version: db.office.settings.version };
};

export const updateContact = (db: OfficeDb, actor: CrmActor, input: unknown): Record<string, unknown> => {
  const body = parse(z.strictObject({ ...crmContactFields, contactId: id, version, clientId: text(100).optional() }), input);
  const contact = db.crm.contacts.find((item) => item.contactId === body.contactId);
  const linked = db.crm.opportunities.filter((item) => item.contactId === body.contactId);
  if (!contact || (actor.role !== "ADMIN" && (linked.length ? linked.some((item) => item.ownerId !== actor.userId) : contact.ownerId !== actor.userId))) throw new HttpError(404, "Contato indisponível para edição nesta carteira.");
  ensureVersion(contact.version ?? 1, body.version);
  const clientId = body.clientId === undefined ? contact.clientId : body.clientId || undefined;
  if (clientId !== contact.clientId) {
    requireAdmin(actor);
    if (clientId && !db.users.some((user) => user.userId === clientId && user.active && user.role === "CLIENT")) throw new HttpError(400, "Escolha um cliente ativo do portal.");
  }
  if (contact.clientId && clientId !== contact.clientId && db.trips.some((trip) => trip.buyerContactId === contact.contactId)) throw new HttpError(409, "O contato já está vinculado a viagens. Preserve o cliente do portal para manter os acessos.");
  const buyerParticipantIds = new Set<string>();
  if (clientId && clientId !== contact.clientId) {
    const tripIds = new Set(linked.map((item) => item.tripId).filter(Boolean));
    if (db.trips.some((trip) => (tripIds.has(trip.tripId) || trip.buyerContactId === contact.contactId) && trip.clientId !== clientId && !(trip.buyerContactId === contact.contactId && !trip.clientId))) {
      throw new HttpError(409, "O cliente do portal deve ser compatível com as viagens vinculadas ao contato.");
    }
    for (const trip of db.trips.filter((trip) => trip.buyerContactId === contact.contactId)) {
      const buyers = db.office.participants.filter((item) => item.tripId === trip.tripId && item.active && item.role === "BUYER" && item.name === contact.name && item.email === contact.email);
      if (buyers.length > 1) throw new HttpError(409, "Confira os compradores em Operação antes de vincular o acesso ao contato.");
      const buyer = buyers[0];
      if (buyer?.portalUserId && buyer.portalUserId !== clientId) throw new HttpError(409, "O comprador da viagem já possui outro acesso ao portal.");
      if (buyer && db.office.participants.some((item) => item.tripId === trip.tripId && item.active && item.participantId !== buyer.participantId && item.portalUserId === clientId)) throw new HttpError(409, "Este acesso já está vinculado a outro participante da viagem.");
      if (buyer) buyerParticipantIds.add(buyer.participantId);
    }
  }
  Object.assign(contact, { name: body.name, email: body.email, phone: body.phone, clientId, version: (contact.version ?? 1) + 1 });
  for (const trip of db.trips.filter((trip) => trip.buyerContactId === contact.contactId)) {
    trip.clientName = contact.name;
    if (clientId) trip.clientId = clientId;
    for (const participant of db.office.participants.filter((item) => item.tripId === trip.tripId && buyerParticipantIds.has(item.participantId) && !item.portalUserId)) {
      if (clientId) { participant.portalUserId = clientId; participant.version += 1; }
    }
    trip.updatedAt = new Date().toISOString();
  }
  for (const opportunity of linked) crmEvent(db, actor, opportunity.opportunityId, "Dados do contato atualizados.");
  audit(db, actor, "Dados do contato atualizados", contact.contactId);
  return { contactId: contact.contactId };
};

import { randomUUID } from "node:crypto";
import { z } from "zod";
import { HttpError } from "../shared/http.js";
import type { CrmActor } from "../domain/crm.js";
import type { PublishedItinerary, TripOperation, TravelerExperience } from "../contracts/office.js";
import { audit, canReadTrip, currency, date, email, ensureVersion, financeAllowed, id, money, parse, serviceKind, text, time, timezone, tripFor, version, type OfficeDb, type OfficeDocument } from "./common.js";

const activity = z.strictObject({ activityId: id.optional(), time: time.or(z.literal("")), title: text(180).min(2), location: text(300), notes: text(2000) });
const itinerarySchema = z.strictObject({ title: text(180).min(2), introduction: text(8000), days: z.array(z.strictObject({ date, title: text(180).min(2), activities: z.array(activity).max(30) })).max(60) });
export const operationFor = (db: OfficeDb, tripId: string): TripOperation => {
  const found = db.office.operations.find((item) => item.tripId === tripId);
  if (found) return found;
  const trip = db.trips.find((item) => item.tripId === tripId)!;
  const next: TripOperation = { tripId, groupName: "", capacity: null, version: 1, draftItinerary: { title: trip.title, introduction: db.office.publishedSettings.itineraryIntroduction, days: [], version: 1 } };
  db.office.operations.push(next);
  return next;
};
const findVersioned = <T extends { version: number }>(items: T[], predicate: (item: T) => boolean, suppliedId: string | undefined, expected: number | undefined): T | undefined => {
  const current = suppliedId ? items.find(predicate) : undefined;
  if (suppliedId && !current) throw new HttpError(404, "Registro não encontrado nesta viagem.");
  if (current) ensureVersion(current.version, expected ?? 0);
  return current;
};

export const zonedInstant = (day: string, clock: string, zone: string): string => {
  const [year, month, dayNumber] = day.split("-").map(Number);
  const [hour, minute] = clock.split(":").map(Number);
  const wanted = Date.UTC(year, month - 1, dayNumber, hour, minute);
  const formatter = new Intl.DateTimeFormat("en-CA", { timeZone: zone, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23" });
  const localAsUtc = (value: number) => {
    const parts = Object.fromEntries(formatter.formatToParts(value).map((part) => [part.type, part.value]));
    return Date.UTC(Number(parts.year), Number(parts.month) - 1, Number(parts.day), Number(parts.hour), Number(parts.minute), Number(parts.second));
  };
  const offsets = new Set([-2, -1, 0, 1, 2].map((offset) => { const sample = wanted + offset * 86400000; return localAsUtc(sample) - sample; }));
  const candidates = [...offsets].map((offset) => wanted - offset).filter((value) => localAsUtc(value) === wanted).sort((a, b) => a - b);
  if (!candidates.length) throw new HttpError(400, "Este horário não existe no fuso escolhido devido à mudança de horário local. Escolha outro horário.");
  return new Date(candidates[0]).toISOString();
};

export const operationsCommand = (db: OfficeDb, actor: CrmActor, command: string, input: unknown): Record<string, unknown> => {
  if (command === "document.audience") {
    const body = parse(z.strictObject({ documentId: id, expectedUpdatedAt: z.string(), audience: z.enum(["TRIP", "PARTICIPANTS"]), participantIds: z.array(id).max(200) }), input);
    const document = db.documents.find((item) => item.documentId === body.documentId);
    if (!document) throw new HttpError(404, "Documento não encontrado.");
    tripFor(db, actor, document.tripId);
    if (document.updatedAt !== body.expectedUpdatedAt) throw new HttpError(409, "O documento foi alterado. Atualize antes de salvar.");
    validateParticipants(db, document.tripId, body.participantIds);
    if (body.audience === "PARTICIPANTS" && !body.participantIds.length) throw new HttpError(400, "Escolha pelo menos um participante para este documento.");
    document.audience = body.audience; document.participantIds = body.audience === "TRIP" ? [] : body.participantIds;
    document.updatedAt = new Date(Math.max(Date.now(), Date.parse(document.updatedAt) + 1)).toISOString();
    audit(db, actor, "Visibilidade do documento atualizada", document.tripId);
    return { documentId: document.documentId, tripId: document.tripId, revokeDownloads: true };
  }
  const base = parse(z.object({ tripId: id }), input);
  const trip = tripFor(db, actor, base.tripId);
  if (command === "participant.save") {
    const body = parse(z.strictObject({ tripId: id, participantId: id.optional(), version: version.optional(), name: text(160).min(2), email, phone: text(30), portalUserId: text(100), role: z.enum(["TRAVELER", "BUYER", "GROUP_LEADER"]), room: text(100), notes: text(2000), active: z.boolean() }), input);
    const current = findVersioned(db.office.participants, (item) => item.participantId === body.participantId && item.tripId === trip.tripId, body.participantId, body.version);
    if (body.portalUserId && !db.users.some((user) => user.userId === body.portalUserId && user.active && user.role === "CLIENT")) throw new HttpError(400, "Escolha um cliente ativo para dar acesso ao portal.");
    if (body.portalUserId && body.active && db.office.participants.some((item) => item.participantId !== current?.participantId && item.tripId === trip.tripId && item.active && item.portalUserId === body.portalUserId)) throw new HttpError(409, "Este acesso já está vinculado a outro participante da viagem.");
    const operation = operationFor(db, trip.tripId);
    const count = db.office.participants.filter((item) => item.tripId === trip.tripId && item.participantId !== current?.participantId && item.active && item.role !== "BUYER").length + Number(body.active && body.role !== "BUYER");
    if (operation.capacity !== null && count > operation.capacity) throw new HttpError(409, "A capacidade do grupo foi atingida.");
    const next = { ...body, participantId: current?.participantId ?? randomUUID(), version: (current?.version ?? 0) + 1 };
    if (current) Object.assign(current, next); else db.office.participants.push(next);
    audit(db, actor, "Participante atualizado", trip.tripId);
    return { participantId: next.participantId, tripId: trip.tripId, revokeDownloads: true };
  }
  if (command === "service.save") {
    const body = parse(z.strictObject({ tripId: id, serviceId: id.optional(), version: version.optional(), kind: serviceKind, title: text(180).min(2), description: text(4000), supplierId: text(100), reference: text(160), date, time: time.or(z.literal("")), timezone, endDate: date.or(z.literal("")).optional(), endTime: time.or(z.literal("")).optional(), endTimezone: timezone.or(z.literal("")).optional(), address: text(400), latitude: z.number().min(-90).max(90).optional(), longitude: z.number().min(-180).max(180).optional(), participantIds: z.array(id).max(200), status: z.enum(["PENDING", "CONFIRMED", "CANCELLED"]), publicNotes: text(4000), internalNotes: text(4000), costCents: money.optional(), currency }), input);
    const current = findVersioned(db.office.services, (item) => item.serviceId === body.serviceId && item.tripId === trip.tripId, body.serviceId, body.version);
    if (!financeAllowed(db, actor) && body.costCents !== undefined) throw new HttpError(403, "Seu perfil não pode alterar custos.");
    if (body.date < trip.startDate || body.date > trip.endDate || (body.endDate && (body.endDate < body.date || body.endDate > trip.endDate))) throw new HttpError(400, "O serviço deve ocorrer dentro do período da viagem.");
    if (body.supplierId && !db.office.suppliers.some((item) => item.supplierId === body.supplierId && item.active)) throw new HttpError(400, "Fornecedor indisponível.");
    if ((body.latitude === undefined) !== (body.longitude === undefined)) throw new HttpError(400, "Informe latitude e longitude juntas.");
    validateParticipants(db, trip.tripId, body.participantIds);
    const start = body.time ? zonedInstant(body.date, body.time, body.timezone) : undefined;
    const end = body.endDate && body.endTime ? zonedInstant(body.endDate, body.endTime, body.endTimezone || body.timezone) : undefined;
    if (body.endTime && (!body.endDate || !body.time)) throw new HttpError(400, "Para informar o horário de término, preencha a data de término e o horário de início.");
    if (start && end && end < start) throw new HttpError(400, "O fim do serviço deve ocorrer após seu início, considerando os fusos.");
    const next = { ...body, serviceId: current?.serviceId ?? randomUUID(), costCents: body.costCents ?? current?.costCents ?? 0, version: (current?.version ?? 0) + 1 };
    if (current) Object.assign(current, next); else db.office.services.push(next);
    trip.updatedAt = new Date().toISOString();
    audit(db, actor, "Serviço da viagem atualizado", trip.tripId);
    return { serviceId: next.serviceId };
  }
  if (command === "checklist.save") {
    const body = parse(z.strictObject({ tripId: id, itemId: id.optional(), version: version.optional(), title: text(180).min(2), done: z.boolean(), required: z.boolean(), assigneeId: text(100) }), input);
    const current = findVersioned(db.office.checklists, (item) => item.itemId === body.itemId && item.tripId === trip.tripId, body.itemId, body.version);
    if (body.assigneeId && !db.users.some((user) => user.userId === body.assigneeId && user.active && (user.role === "ADMIN" || user.userId === trip.sellerId))) throw new HttpError(400, "Atribua a pendência ao responsável pela viagem ou a um administrador.");
    const next = { ...body, itemId: current?.itemId ?? randomUUID(), version: (current?.version ?? 0) + 1 };
    if (current) Object.assign(current, next); else db.office.checklists.push(next);
    audit(db, actor, body.done ? "Pendência operacional concluída" : "Checklist operacional atualizado", trip.tripId);
    return { itemId: next.itemId };
  }
  const operation = operationFor(db, trip.tripId);
  if (command === "operation.save") {
    const body = parse(z.strictObject({ tripId: id, version, groupName: text(180), capacity: z.number().int().min(1).max(1000).nullable() }), input);
    ensureVersion(operation.version, body.version);
    const count = db.office.participants.filter((item) => item.tripId === trip.tripId && item.active && item.role !== "BUYER").length;
    if (body.capacity !== null && body.capacity < count) throw new HttpError(409, "A capacidade não pode ser menor que a quantidade de viajantes ativos.");
    Object.assign(operation, { groupName: body.groupName, capacity: body.capacity, version: operation.version + 1 });
  } else if (command === "itinerary.save") {
    const body = parse(z.strictObject({ tripId: id, version, itinerary: itinerarySchema }), input);
    ensureVersion(operation.draftItinerary.version, body.version);
    validateItineraryDates(body.itinerary.days, trip.startDate, trip.endDate);
    operation.draftItinerary = { ...body.itinerary, days: body.itinerary.days.map((day) => ({ ...day, activities: day.activities.map((item) => ({ ...item, activityId: item.activityId ?? randomUUID() })) })), version: operation.draftItinerary.version + 1 };
  } else {
    const body = parse(z.strictObject({ tripId: id, version }), input);
    ensureVersion(operation.draftItinerary.version, body.version);
    if (!operation.draftItinerary.days.length) throw new HttpError(400, "Inclua pelo menos um dia antes de publicar o roteiro.");
    validateItineraryDates(operation.draftItinerary.days, trip.startDate, trip.endDate);
    operation.publishedItinerary = { ...structuredClone(operation.draftItinerary), publishedAt: new Date().toISOString() };
    trip.updatedAt = new Date().toISOString();
  }
  audit(db, actor, command === "itinerary.publish" ? "Roteiro publicado para os viajantes" : "Operação da viagem atualizada", trip.tripId);
  return { tripId: trip.tripId };
};

const validateParticipants = (db: OfficeDb, tripId: string, ids: string[]) => {
  if (new Set(ids).size !== ids.length || ids.some((participantId) => !db.office.participants.some((participant) => participant.participantId === participantId && participant.tripId === tripId && participant.active))) throw new HttpError(400, "Selecione participantes ativos desta viagem.");
};
const validateItineraryDates = (days: Array<{ date: string }>, start: string, end: string) => {
  if (new Set(days.map((day) => day.date)).size !== days.length || days.some((day) => day.date < start || day.date > end)) throw new HttpError(400, "Use dias diferentes e dentro do período da viagem.");
};
export const canReadDocument = (db: OfficeDb, actor: CrmActor, document: OfficeDocument) => {
  const trip = db.trips.find((item) => item.tripId === document.tripId);
  if (!trip || !canReadTrip(db, actor, trip)) return false;
  if (actor.role !== "CLIENT" || document.audience !== "PARTICIPANTS") return true;
  return db.office.participants.some((participant) => participant.tripId === trip.tripId && participant.active && participant.portalUserId === actor.userId && document.participantIds?.includes(participant.participantId));
};
export const travelerExperience = (db: OfficeDb, actor: CrmActor, tripId: string): TravelerExperience => {
  const trip = db.trips.find((item) => item.tripId === tripId);
  if (!trip || !canReadTrip(db, actor, trip)) throw new HttpError(404, "Viagem não encontrada.");
  const participants = db.office.participants.filter((item) => item.tripId === tripId && item.active && (actor.role !== "CLIENT" || item.portalUserId === actor.userId));
  const ids = new Set(participants.map((item) => item.participantId));
  const operation = db.office.operations.find((item) => item.tripId === tripId);
  const checklist = db.office.travelerChecklists.find((item) => item.tripId === tripId && item.userId === actor.userId)
    ?? { tripId, userId: actor.userId, items: ["documents", "baggage", "insurance", "checkin", "emergency"].map((key) => ({ key, done: false })), version: 1 };
  return {
    tripId, groupName: operation?.groupName ?? "",
    participants: participants.map(({ participantId, name, role, room }) => ({ participantId, name, role, room })),
    services: db.office.services.filter((item) => item.tripId === tripId && (actor.role !== "CLIENT" || item.status !== "CANCELLED") && (!item.participantIds.length || actor.role !== "CLIENT" || item.participantIds.some((id) => ids.has(id)))).map(({ internalNotes: _private, costCents: _cost, supplierId: _supplier, ...rest }) => rest),
    itinerary: operation?.publishedItinerary, checklist,
    surveys: db.office.postSaleCases.filter((item) => item.tripId === tripId).map((item) => ({ caseId: item.caseId, responded: db.office.surveyResponses.some((response) => response.caseId === item.caseId && response.respondentId === actor.userId) })),
    notifications: db.office.notifications.filter((item) => item.userId === actor.userId && item.tripId === tripId),
  };
};
export const saveTravelerChecklist = (db: OfficeDb, actor: CrmActor, tripId: string, input: unknown) => {
  const experience = travelerExperience(db, actor, tripId);
  const body = parse(z.strictObject({ version, items: z.array(z.strictObject({ key: z.enum(["documents", "baggage", "insurance", "checkin", "emergency"]), done: z.boolean() })).length(5) }), input);
  if (new Set(body.items.map((item) => item.key)).size !== 5) throw new HttpError(400, "Confira os itens do checklist.");
  ensureVersion(experience.checklist.version, body.version);
  const next = { tripId, userId: actor.userId, items: body.items, version: body.version + 1 };
  const index = db.office.travelerChecklists.findIndex((item) => item.tripId === tripId && item.userId === actor.userId);
  if (index >= 0) db.office.travelerChecklists[index] = next; else db.office.travelerChecklists.push(next);
  return next;
};

import { randomUUID } from "node:crypto";
import { z } from "zod";
import { HttpError } from "../shared/http.js";
import type { CrmEvent, CrmOpportunity, CrmSnapshot, CrmState, CrmTask } from "../contracts/crm.js";

export type CrmActor = { userId: string; username: string; role: "ADMIN" | "SELLER" | "CLIENT"; active: boolean };
type CrmDirectory = {
  users: Array<CrmActor & { email: string }>;
  trips: Array<{ tripId: string; title: string; clientId: string; sellerId?: string }>;
  office?: { sales: Array<{ opportunityId: string; tripId: string; ownerId: string; status: string }> };
};
export const emptyCrmState = (): CrmState => ({ contacts: [], opportunities: [], tasks: [], events: [] });
const text = (max: number) => z.string().trim().max(max);
const identifier = z.string().trim().min(1).max(100);
const version = z.number().int().min(1).max(Number.MAX_SAFE_INTEGER - 1);
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine((value) => {
  const parsed = new Date(`${value}T12:00:00Z`);
  return Number.isFinite(parsed.getTime()) && value.slice(0, 4) !== "0000" && parsed.toISOString().slice(0, 10) === value;
}, "Informe uma data válida para a tarefa.");
const taskFields = { title: text(160).min(3), dueDate: date };
export const crmContactFields = {
  name: text(160).min(2),
  email: text(254).refine((value) => !value || z.email().safeParse(value).success, "Informe um e-mail válido.").transform((value) => value.toLowerCase()).default(""),
  phone: text(30).refine((value) => !value || (/^\+?[\d() .-]+$/.test(value) && value.replace(/\D/g, "").length >= 8 && value.replace(/\D/g, "").length <= 15), "Informe um telefone válido.").default(""),
  clientId: identifier.optional(),
};
const opportunityFields = {
  title: text(160).min(3),
  destination: text(180),
  stage: z.enum(["NEW", "QUALIFIED", "PREPARING", "PROPOSAL_SENT", "NEGOTIATION", "WON", "LOST"]),
  source: z.enum(["WHATSAPP", "INSTAGRAM", "REFERRAL", "WEBSITE", "RETURNING", "OTHER"]),
  ownerId: identifier,
  budgetCents: z.number().int().min(0).max(1_000_000_000_00).nullable(),
  tripId: text(100),
  tags: z.array(text(24).min(1)).max(10).transform((items) => [...new Set(items)]),
  notes: text(4000),
  lossReason: text(300),
};
const createSchema = z.strictObject({
  ...z.object(opportunityFields).partial().shape,
  title: opportunityFields.title,
  contactId: identifier.optional(),
  contact: z.strictObject(crmContactFields).optional(),
  nextAction: z.strictObject(taskFields).optional(),
}).refine((input) => Boolean(input.contactId) !== Boolean(input.contact), "Informe um novo contato ou escolha um contato existente.");
const updateSchema = z.strictObject({ ...z.object(opportunityFields).partial().shape, version, nextAction: z.strictObject(taskFields).optional() });
const taskCreateSchema = z.strictObject({ ...taskFields, opportunityId: identifier });
const taskUpdateSchema = z.strictObject({ ...z.object(taskFields).partial().shape, status: z.enum(["OPEN", "DONE"]).optional(), version, nextAction: z.strictObject(taskFields).optional() });

const parse = <T>(schema: z.ZodType<T>, input: unknown): T => {
  const result = schema.safeParse(input);
  if (!result.success) throw new HttpError(400, result.error.issues[0]?.code === "custom"
    ? result.error.issues[0].message : "Revise os campos obrigatórios, os limites e as datas do CRM.");
  return result.data;
};
export const assertCrmActor = (actor: CrmActor) => {
  if (!actor.active || (actor.role !== "ADMIN" && actor.role !== "SELLER")) throw new HttpError(403, "Acesso ao CRM restrito à equipe comercial.");
};
const canAccess = (actor: CrmActor, opportunity: CrmOpportunity) => actor.role === "ADMIN" || opportunity.ownerId === actor.userId;
const opportunityFor = (state: CrmState, actor: CrmActor, id: string) => {
  assertCrmActor(actor);
  const item = state.opportunities.find((candidate) => candidate.opportunityId === id && canAccess(actor, candidate));
  if (!item) throw new HttpError(404, "Oportunidade não encontrada na sua carteira.");
  return item;
};
const checkVersion = (actual: number, expected: number) => {
  if (actual !== expected) throw new HttpError(409, "Este registro foi alterado por outra operação. Atualize o CRM e tente novamente.");
};
const addEvent = (state: CrmState, actor: CrmActor, opportunityId: string, message: string) => {
  const event: CrmEvent = { eventId: randomUUID(), opportunityId, actorId: actor.userId, actorName: actor.username, message, createdAt: new Date().toISOString() };
  state.events.push(event);
};
const ownerFor = (directory: CrmDirectory, actor: CrmActor, requested?: string) => {
  const id = requested ?? actor.userId;
  if (actor.role !== "ADMIN" && id !== actor.userId) throw new HttpError(403, "Somente administradores podem atribuir oportunidades a outra pessoa.");
  const owner = directory.users.find((user) => user.userId === id && user.active && (user.role === "ADMIN" || user.role === "SELLER"));
  if (!owner) throw new HttpError(400, "Escolha um responsável ativo da equipe.");
  return owner;
};
const validateLinks = (directory: CrmDirectory, actor: CrmActor, owner: CrmActor, tripId: string, clientId?: string) => {
  const permittedTrip = (trip: CrmDirectory["trips"][number], user: CrmActor) => user.role === "ADMIN" || trip.sellerId === user.userId;
  if (clientId) {
    const client = directory.users.find((user) => user.userId === clientId && user.role === "CLIENT" && user.active);
    if (!client || [actor, owner].some((user) => user.role !== "ADMIN" && !directory.trips.some((trip) => trip.clientId === clientId && permittedTrip(trip, user)))) {
      throw new HttpError(400, "Cliente indisponível para esta carteira.");
    }
  }
  if (tripId) {
    const trip = directory.trips.find((candidate) => candidate.tripId === tripId);
    if (!trip || !permittedTrip(trip, actor) || !permittedTrip(trip, owner) || (clientId && trip.clientId !== clientId)) {
      throw new HttpError(400, "Escolha uma viagem compatível com o cliente e o responsável.");
    }
  }
};

export const crmSnapshot = (state: CrmState, actor: CrmActor, directory: CrmDirectory): CrmSnapshot => {
  assertCrmActor(actor);
  const opportunities = state.opportunities.filter((item) => canAccess(actor, item));
  const ids = new Set(opportunities.map((item) => item.opportunityId));
  const contactIds = new Set(opportunities.map((item) => item.contactId));
  const linkedContactIds = new Set(state.opportunities.map((item) => item.contactId));
  const trips = directory.trips.filter((trip) => actor.role === "ADMIN" || trip.sellerId === actor.userId);
  const clientIds = new Set(trips.map((trip) => trip.clientId));
  return {
    opportunities,
    contacts: state.contacts.filter((contact) => actor.role === "ADMIN" || contactIds.has(contact.contactId) || (!linkedContactIds.has(contact.contactId) && contact.ownerId === actor.userId)),
    tasks: state.tasks.filter((task) => ids.has(task.opportunityId)),
    events: state.events.filter((event) => ids.has(event.opportunityId)),
    members: directory.users.filter((user) => user.active && (user.role === "ADMIN" || user.role === "SELLER") && (actor.role === "ADMIN" || user.userId === actor.userId)).map((user) => ({ userId: user.userId, name: user.username })),
    clients: directory.users.filter((user) => user.active && user.role === "CLIENT" && (actor.role === "ADMIN" || clientIds.has(user.userId))).map((user) => ({ clientId: user.userId, name: user.username, email: user.email })),
    trips: trips.map((trip) => ({ tripId: trip.tripId, clientId: trip.clientId, title: trip.title })),
  };
};

export const createCrmContact = (state: CrmState, actor: CrmActor, directory: CrmDirectory, input: unknown) => {
  assertCrmActor(actor);
  const body = parse(z.strictObject({ ...crmContactFields, ownerId: identifier.optional() }), input);
  const owner = ownerFor(directory, actor, body.ownerId);
  validateLinks(directory, actor, owner, "", body.clientId);
  const contact = { ...body, contactId: randomUUID(), ownerId: owner.userId, version: 1, createdAt: new Date().toISOString() };
  state.contacts.push(contact);
  return contact;
};

export const createCrmOpportunity = (state: CrmState, actor: CrmActor, directory: CrmDirectory, input: unknown) => {
  assertCrmActor(actor);
  const body = parse(createSchema, input);
  const owner = ownerFor(directory, actor, body.ownerId);
  const existing = body.contactId ? crmSnapshot(state, actor, directory).contacts.find((contact) => contact.contactId === body.contactId) : undefined;
  if (body.contactId && !existing) throw new HttpError(400, "Contato não encontrado na sua carteira.");
  const stage = body.stage ?? "NEW";
  if (stage === "LOST" && !body.lossReason) throw new HttpError(400, "Informe o motivo da perda.");
  if (stage !== "WON" && stage !== "LOST" && !body.nextAction) throw new HttpError(400, "Defina a próxima ação e sua data.");
  const clientId = existing?.clientId ?? body.contact?.clientId;
  validateLinks(directory, actor, owner, body.tripId ?? "", clientId);
  const now = new Date().toISOString();
  const contact = existing ?? { contactId: randomUUID(), ownerId: owner.userId, name: body.contact!.name, email: body.contact!.email, phone: body.contact!.phone, clientId, createdAt: now };
  const opportunity: CrmOpportunity = {
    opportunityId: randomUUID(), contactId: contact.contactId, ownerId: owner.userId, title: body.title,
    destination: body.destination ?? "", stage, source: body.source ?? "OTHER", budgetCents: body.budgetCents ?? null,
    tripId: body.tripId ?? "", tags: body.tags ?? [], notes: body.notes ?? "", lossReason: stage === "LOST" ? body.lossReason! : "",
    version: 1, createdAt: now, updatedAt: now,
  };
  if (!existing) state.contacts.push(contact);
  state.opportunities.push(opportunity);
  addEvent(state, actor, opportunity.opportunityId, "Oportunidade criada.");
  if (body.nextAction) createCrmTask(state, actor, { ...body.nextAction, opportunityId: opportunity.opportunityId });
  return opportunity;
};

export const updateCrmOpportunity = (state: CrmState, actor: CrmActor, directory: CrmDirectory, id: string, input: unknown) => {
  const current = opportunityFor(state, actor, id);
  const { version: expected, nextAction, ...body } = parse(updateSchema, input);
  checkVersion(current.version, expected);
  const next = { ...current, ...body };
  const activeSale = directory.office?.sales.find((sale) => sale.opportunityId === id && sale.status === "CONFIRMED");
  if (activeSale && (next.stage !== "WON" || next.tripId !== activeSale.tripId || next.ownerId !== activeSale.ownerId)) throw new HttpError(409, "A oportunidade possui uma venda ativa. Preserve o fechamento; cancelamentos são feitos em Vendas e transferências na viagem vinculada.");
  const owner = ownerFor(directory, actor, next.ownerId);
  const contact = state.contacts.find((item) => item.contactId === current.contactId)!;
  validateLinks(directory, actor, owner, next.tripId, contact.clientId);
  if (next.stage === "LOST" && !next.lossReason) throw new HttpError(400, "Informe o motivo da perda.");
  if (nextAction && (next.stage === "WON" || next.stage === "LOST")) throw new HttpError(400, "Reabra a oportunidade antes de agendar o próximo retorno.");
  if (next.stage !== "LOST") next.lossReason = "";
  const oldStage = current.stage;
  Object.assign(current, next, { version: current.version + 1, updatedAt: new Date().toISOString() });
  const labels = { NEW: "Novo contato", QUALIFIED: "Qualificação", PREPARING: "Preparando proposta", PROPOSAL_SENT: "Proposta enviada", NEGOTIATION: "Negociação", WON: "Ganha", LOST: "Perdida" };
  addEvent(state, actor, id, oldStage !== next.stage ? `Etapa alterada de ${labels[oldStage]} para ${labels[next.stage]}.${next.stage === "LOST" ? ` Motivo: ${next.lossReason}` : ""}` : "Dados da oportunidade atualizados.");
  if (nextAction) createCrmTask(state, actor, { ...nextAction, opportunityId: id });
  return current;
};

export const createCrmTask = (state: CrmState, actor: CrmActor, input: unknown): CrmTask => {
  assertCrmActor(actor);
  const body = parse(taskCreateSchema, input);
  opportunityFor(state, actor, body.opportunityId);
  const now = new Date().toISOString();
  const task: CrmTask = { ...body, taskId: randomUUID(), status: "OPEN", version: 1, createdAt: now, updatedAt: now };
  state.tasks.push(task);
  addEvent(state, actor, task.opportunityId, `Tarefa criada: ${task.title}. Vencimento: ${task.dueDate.split("-").reverse().join("/")}.`);
  return task;
};

export const updateCrmTask = (state: CrmState, actor: CrmActor, id: string, input: unknown) => {
  assertCrmActor(actor);
  const task = state.tasks.find((candidate) => candidate.taskId === id);
  if (!task) throw new HttpError(404, "Tarefa não encontrada.");
  opportunityFor(state, actor, task.opportunityId);
  const { version: expected, nextAction, ...body } = parse(taskUpdateSchema, input);
  checkVersion(task.version, expected);
  if (nextAction && (body.status !== "DONE" || task.status !== "OPEN")) throw new HttpError(400, "Conclua uma tarefa em aberto para agendar o próximo retorno.");
  const oldStatus = task.status;
  const oldDate = task.dueDate;
  const oldTitle = task.title;
  Object.assign(task, body, { version: task.version + 1, updatedAt: new Date().toISOString() });
  if (oldDate !== task.dueDate) addEvent(state, actor, task.opportunityId, `Tarefa reagendada: ${task.title}. De ${oldDate.split("-").reverse().join("/")} para ${task.dueDate.split("-").reverse().join("/")}.`);
  if (oldTitle !== task.title) addEvent(state, actor, task.opportunityId, `Título da tarefa alterado de “${oldTitle}” para “${task.title}”.`);
  addEvent(state, actor, task.opportunityId, `${task.status !== oldStatus ? task.status === "DONE" ? "Tarefa concluída" : "Tarefa reaberta" : "Tarefa atualizada"}: ${task.title}.`);
  if (nextAction) createCrmTask(state, actor, { ...nextAction, opportunityId: task.opportunityId });
  return task;
};

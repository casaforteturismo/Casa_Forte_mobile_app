import { randomUUID } from "node:crypto";
import { z } from "zod";
import { HttpError } from "../shared/http.js";
import { inferDestinationImageKey } from "../domain/destinationImageKey.js";
import type { CrmActor } from "../domain/crm.js";
import type { Proposal, ProposalRevision, OfficeTrip } from "../contracts/office.js";
import { addFinancialEntry } from "./finance.js";
import { audit, createShare, crmEvent, currency, date, ensureVersion, financeAllowed, id, money, opportunityFor, parse, serviceKind, text, todayIn, tripFor, version, type OfficeDb } from "./common.js";

const itemSchema = z.strictObject({
  itemId: id.optional(), kind: serviceKind, title: text(180).min(2), description: text(4000),
  quantity: z.number().int().min(1).max(1000), unitPriceCents: money, costCents: money.optional(), supplierId: text(100),
});
const revisionSchema = z.strictObject({
  title: text(180).min(3), introduction: text(6000), origin: text(180), destination: text(180).min(2),
  startDate: date, endDate: date, validUntil: date, currency,
  items: z.array(itemSchema).min(1).max(100), discountCents: money,
  inclusions: text(8000), exclusions: text(8000), terms: text(12000),
});
export const proposalFor = (db: OfficeDb, actor: CrmActor, proposalId: string) => {
  const proposal = db.office.proposals.find((item) => item.proposalId === proposalId);
  if (!proposal) throw new HttpError(404, "Proposta não encontrada.");
  opportunityFor(db, actor, proposal.opportunityId);
  return proposal;
};
export const revisionFor = (proposal: Proposal, revisionId: string) => {
  const revision = proposal.revisions.find((item) => item.revisionId === revisionId);
  if (!revision) throw new HttpError(404, "Versão da proposta não encontrada.");
  return revision;
};
export const acceptRevision = (db: OfficeDb, proposal: Proposal, revision: ProposalRevision, acceptedBy: string, method: "PUBLIC_LINK" | "STAFF_RECORD") => {
  if (proposal.revisions.at(-1)?.revisionId !== revision.revisionId) throw new HttpError(409, "Há uma versão mais recente. Solicite o link atualizado.");
  if (revision.status === "ACCEPTED") return;
  if (revision.validUntil < todayIn(db.office.publishedSettings.timezone)) throw new HttpError(409, "A validade desta proposta encerrou. Solicite uma nova versão.");
  if (revision.status === "DECLINED") throw new HttpError(409, "Esta versão foi recusada. Solicite uma nova proposta.");
  revision.status = "ACCEPTED"; revision.acceptedBy = acceptedBy; revision.acceptedAt = new Date().toISOString(); revision.acceptanceMethod = method;
  proposal.version += 1; proposal.updatedAt = revision.acceptedAt;
};

export const proposalCommand = (db: OfficeDb, actor: CrmActor, command: string, input: unknown): Record<string, unknown> => {
  if (command === "proposal.save") {
    const body = parse(z.strictObject({ proposalId: id.optional(), version: version.optional(), opportunityId: id, revision: revisionSchema }), input);
    const opportunity = opportunityFor(db, actor, body.opportunityId);
    const existing = body.proposalId ? proposalFor(db, actor, body.proposalId) : undefined;
    if (existing && existing.opportunityId !== opportunity.opportunityId) throw new HttpError(400, "A proposta pertence a outra oportunidade.");
    if (existing) ensureVersion(existing.version, body.version ?? 0);
    if (existing?.revisions.some((revision) => revision.status === "ACCEPTED")) throw new HttpError(409, "A proposta aceita foi preservada. Crie outra proposta para negociar novas condições.");
    if (body.revision.startDate > body.revision.endDate) throw new HttpError(400, "O fim da viagem deve ocorrer após o início.");
    if (body.revision.validUntil < todayIn(db.office.publishedSettings.timezone)) throw new HttpError(400, "A validade deve ser hoje ou uma data futura.");
    const canSeeCosts = financeAllowed(db, actor);
    if (!canSeeCosts && body.revision.items.some((item) => item.costCents !== undefined)) throw new HttpError(403, "Seu perfil não pode informar custos internos.");
    for (const item of body.revision.items) if (item.supplierId && !db.office.suppliers.some((supplier) => supplier.supplierId === item.supplierId && supplier.active)) throw new HttpError(400, "Escolha fornecedores ativos para os serviços.");
    const itemIds = body.revision.items.map((item) => item.itemId).filter(Boolean);
    if (new Set(itemIds).size !== itemIds.length) throw new HttpError(400, "Os serviços devem ter identificadores diferentes.");
    const gross = body.revision.items.reduce((sum, item) => sum + item.quantity * item.unitPriceCents, 0);
    const cost = body.revision.items.reduce((sum, item) => sum + item.quantity * (item.costCents ?? existing?.revisions.at(-1)?.items.find((previous) => previous.itemId === item.itemId)?.costCents ?? 0), 0);
    if (!Number.isSafeInteger(gross) || gross > 100_000_000_000 || cost > 100_000_000_000 || body.revision.discountCents >= gross) throw new HttpError(400, "Confira os totais e o desconto. A proposta deve possuir um valor positivo dentro do limite.");
    const now = new Date().toISOString();
    const revision: ProposalRevision = {
      ...body.revision, items: body.revision.items.map((item) => ({ ...item, itemId: item.itemId ?? randomUUID(), costCents: item.costCents ?? existing?.revisions.at(-1)?.items.find((previous) => previous.itemId === item.itemId)?.costCents ?? 0 })),
      revisionId: randomUUID(), number: (existing?.revisions.length ?? 0) + 1, totalCents: gross - body.revision.discountCents,
      status: "DRAFT", acceptedBy: "", createdAt: now,
    };
    const proposal = existing ?? { proposalId: randomUUID(), opportunityId: opportunity.opportunityId, revisions: [], version: 0, createdAt: now, updatedAt: now };
    proposal.revisions.push(revision); proposal.version += 1; proposal.updatedAt = now;
    if (!existing) db.office.proposals.push(proposal);
    for (const share of db.office.shares.filter((share) => share.kind === "PROPOSAL" && share.resourceId === proposal.proposalId && !share.revokedAt)) share.revokedAt = now;
    crmEvent(db, actor, opportunity.opportunityId, `Proposta ${revision.title}: versão ${revision.number} criada.`);
    audit(db, actor, `Versão ${revision.number} da proposta criada`, opportunity.opportunityId);
    return { proposalId: proposal.proposalId, revisionId: revision.revisionId };
  }
  if (command === "proposal.convert") return convertProposal(db, actor, input);
  const body = parse(z.strictObject({ proposalId: id, revisionId: id, version, acceptedBy: text(160).min(2).optional() }), input);
  const proposal = proposalFor(db, actor, body.proposalId);
  ensureVersion(proposal.version, body.version);
  const revision = revisionFor(proposal, body.revisionId);
  if (command === "proposal.share") {
    if (proposal.revisions.at(-1)?.revisionId !== revision.revisionId) throw new HttpError(409, "Compartilhe a versão mais recente.");
    if (revision.validUntil < todayIn(db.office.publishedSettings.timezone)) throw new HttpError(409, "Atualize a validade criando uma nova versão.");
    if (revision.status === "DECLINED") throw new HttpError(409, "Crie uma nova versão para uma proposta recusada.");
    if (revision.status === "DRAFT") revision.status = "SENT";
    proposal.version += 1;
    const share = createShare(db, "PROPOSAL", proposal.proposalId, revision.revisionId);
    const opportunity = opportunityFor(db, actor, proposal.opportunityId);
    if (!["WON", "LOST"].includes(opportunity.stage)) { opportunity.stage = "PROPOSAL_SENT"; opportunity.version += 1; opportunity.updatedAt = new Date().toISOString(); }
    crmEvent(db, actor, opportunity.opportunityId, `Link de compartilhamento gerado para a versão ${revision.number}.`);
    return share;
  }
  if (!body.acceptedBy) throw new HttpError(400, "Informe quem aprovou a proposta.");
  acceptRevision(db, proposal, revision, body.acceptedBy, "STAFF_RECORD");
  crmEvent(db, actor, proposal.opportunityId, `Aceite da versão ${revision.number} registrado pela equipe em nome de ${body.acceptedBy}.`);
  audit(db, actor, "Aceite manual da proposta registrado", proposal.opportunityId);
  return { proposalId: proposal.proposalId };
};

const convertProposal = (db: OfficeDb, actor: CrmActor, input: unknown): Record<string, unknown> => {
  const body = parse(z.strictObject({ proposalId: id, revisionId: id, version, dueDate: date, commissionCents: money.optional(), tripMode: z.enum(["NEW", "LINKED"]).default("NEW") }), input);
  const proposal = proposalFor(db, actor, body.proposalId);
  const existingSale = db.office.sales.find((sale) => sale.proposalId === proposal.proposalId);
  if (existingSale) {
    if (existingSale.revisionId !== body.revisionId) throw new HttpError(409, "Esta proposta já gerou uma venda de outra versão.");
    return { saleId: existingSale.saleId, tripId: existingSale.tripId, alreadyConverted: true };
  }
  ensureVersion(proposal.version, body.version);
  const revision = revisionFor(proposal, body.revisionId);
  if (revision.status !== "ACCEPTED") throw new HttpError(409, "Registre o aceite antes de converter a proposta.");
  const opportunity = opportunityFor(db, actor, proposal.opportunityId);
  if (db.office.sales.some((sale) => sale.opportunityId === opportunity.opportunityId && sale.status === "CONFIRMED")) throw new HttpError(409, "Esta oportunidade já possui uma venda ativa. Preserve o fechamento existente ou registre o cancelamento antes de outro fechamento.");
  const contact = db.crm.contacts.find((item) => item.contactId === opportunity.contactId)!;
  if (body.commissionCents && !financeAllowed(db, actor)) throw new HttpError(403, "Seu perfil não pode definir comissões.");
  if ((body.commissionCents ?? 0) > revision.totalCents) throw new HttpError(400, "A comissão não pode ultrapassar o valor da venda.");
  const now = new Date().toISOString();
  let trip: OfficeTrip;
  if (body.tripMode === "LINKED") {
    trip = tripFor(db, actor, opportunity.tripId);
    if (trip.sellerId !== opportunity.ownerId) throw new HttpError(400, "A viagem vinculada deve ter o mesmo responsável da oportunidade.");
    if (["CANCELLED", "COMPLETED", "BLOCKED"].includes(trip.status)) throw new HttpError(409, "A viagem vinculada não permite novas vendas.");
    if (db.office.sales.some((sale) => sale.tripId === trip.tripId && sale.status !== "CANCELLED")) throw new HttpError(409, "Esta viagem já possui uma venda ativa.");
    if (trip.startDate !== revision.startDate || trip.endDate !== revision.endDate || (contact.clientId && trip.clientId !== contact.clientId)) throw new HttpError(400, "A viagem vinculada precisa ter o mesmo cliente e período da proposta.");
  } else {
    trip = { tripId: randomUUID(), title: revision.title, destination: revision.destination, origin: revision.origin || undefined, clientId: contact.clientId ?? "", clientName: contact.name, buyerContactId: contact.contactId, sellerId: opportunity.ownerId, startDate: revision.startDate, endDate: revision.endDate, status: "CONFIRMED", imageKey: inferDestinationImageKey(revision) ?? "lisbon", destinationImageKey: inferDestinationImageKey(revision) ?? "lisbon", createdAt: now, updatedAt: now };
    db.trips.unshift(trip);
  }
  const costs = revision.items.reduce((sum, item) => sum + item.quantity * (item.costCents ?? 0), 0);
  const sale = { saleId: randomUUID(), proposalId: proposal.proposalId, revisionId: revision.revisionId, opportunityId: opportunity.opportunityId, contactId: contact.contactId, ownerId: opportunity.ownerId, tripId: trip.tripId, title: revision.title, currency: revision.currency, totalCents: revision.totalCents, costCents: costs, commissionCents: body.commissionCents ?? 0, status: "CONFIRMED" as const, cancellationReason: "", version: 1, createdAt: now };
  db.office.sales.push(sale);
  addFinancialEntry(db, { saleId: sale.saleId, ownerId: sale.ownerId, tripId: trip.tripId, direction: "RECEIVABLE", category: "SALE", title: revision.title, counterparty: contact.name, currency: revision.currency, amountCents: revision.totalCents, dueDate: body.dueDate });
  for (const item of revision.items) {
    if ((item.costCents ?? 0) > 0) addFinancialEntry(db, { saleId: sale.saleId, ownerId: sale.ownerId, tripId: trip.tripId, direction: "PAYABLE", category: "SUPPLIER", title: item.title, counterparty: db.office.suppliers.find((supplier) => supplier.supplierId === item.supplierId)?.name ?? "Fornecedor a definir", currency: revision.currency, amountCents: item.quantity * item.costCents!, dueDate: body.dueDate });
    db.office.services.push({ serviceId: randomUUID(), tripId: trip.tripId, kind: item.kind, title: item.title, description: `${item.description}${item.quantity > 1 ? `\nQuantidade contratada: ${item.quantity}.` : ""}`, supplierId: item.supplierId, reference: "", date: revision.startDate, time: "", timezone: db.office.publishedSettings.timezone, address: "", participantIds: [], status: "PENDING", publicNotes: "", internalNotes: "", costCents: item.quantity * (item.costCents ?? 0), currency: revision.currency, version: 1 });
  }
  if (sale.commissionCents > 0) addFinancialEntry(db, { saleId: sale.saleId, ownerId: sale.ownerId, tripId: trip.tripId, direction: "PAYABLE", category: "COMMISSION", title: `Comissão · ${revision.title}`, counterparty: db.users.find((user) => user.userId === sale.ownerId)?.username ?? "Consultor", currency: revision.currency, amountCents: sale.commissionCents, dueDate: body.dueDate });
  if (!db.office.participants.some((participant) => participant.tripId === trip.tripId && participant.role === "BUYER")) db.office.participants.push({ participantId: randomUUID(), tripId: trip.tripId, name: contact.name, email: contact.email, phone: contact.phone, portalUserId: contact.clientId ?? "", role: "BUYER", room: "", notes: "", active: true, version: 1 });
  for (const title of ["Conferir passageiros e reservas", "Revisar documentos e vouchers", "Confirmar orientações antes do embarque"]) db.office.checklists.push({ itemId: randomUUID(), tripId: trip.tripId, title, done: false, required: true, assigneeId: sale.ownerId, version: 1 });
  if (!db.office.operations.some((item) => item.tripId === trip.tripId)) db.office.operations.push({ tripId: trip.tripId, groupName: "", capacity: null, version: 1, draftItinerary: { title: revision.title, introduction: db.office.publishedSettings.itineraryIntroduction, days: [], version: 1 } });
  opportunity.stage = "WON"; opportunity.lossReason = ""; opportunity.tripId = trip.tripId; opportunity.version += 1; opportunity.updatedAt = now;
  crmEvent(db, actor, opportunity.opportunityId, "Proposta aceita convertida em venda e viagem. Serviços, checklist e lançamentos financeiros criados.");
  audit(db, actor, "Proposta convertida em venda e viagem", sale.saleId);
  return { saleId: sale.saleId, tripId: trip.tripId };
};

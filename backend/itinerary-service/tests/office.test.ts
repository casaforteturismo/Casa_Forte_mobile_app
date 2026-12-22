import { describe, expect, it } from "vitest";
import { emptyCrmState, createCrmOpportunity, updateCrmOpportunity } from "../src/domain/crm.js";
import { reconcileTripUpdate } from "../src/office/tripConsistency.js";
import { applyOfficeCommand } from "../src/office/index.js";
import { emptyOfficeState, officeSnapshot, paidAmount, type OfficeDb } from "../src/office/common.js";
import { canReadDocument, travelerExperience, zonedInstant } from "../src/office/operations.js";
import { publicAction } from "../src/office/relationship.js";
import { runOfficeAutomations } from "../src/office/automations.js";

const admin = { userId: "admin", username: "Admin", email: "admin@example.test", role: "ADMIN" as const, active: true };
const seller = { userId: "seller", username: "Consultora", email: "seller@example.test", role: "SELLER" as const, active: true };
const client = { userId: "client", username: "Viajante", email: "client@example.test", role: "CLIENT" as const, active: true };
const companion = { ...client, userId: "companion", username: "Acompanhante" };
const other = { ...seller, userId: "other" };
const database = (): OfficeDb => ({ office: emptyOfficeState(), crm: emptyCrmState(), trips: [], users: [admin, seller, client, companion, other], documents: [] });
const run = (db: OfficeDb, command: string, payload: unknown, actor = admin) => applyOfficeCommand(db, actor, { command, payload });
const opportunity = (db: OfficeDb) => createCrmOpportunity(db.crm, admin, db, { title: "Portugal para a família", ownerId: seller.userId, contact: { name: "Família Costa" }, nextAction: { title: "Confirmar o orçamento", dueDate: "2027-01-01" } });
const revision = () => ({ title: "Portugal em família", introduction: "Proposta personalizada", origin: "Recife", destination: "Lisboa", startDate: "2027-03-01", endDate: "2027-03-10", validUntil: "2099-12-31", currency: "BRL", discountCents: 1000, inclusions: "Hospedagem", exclusions: "Gastos pessoais", terms: "Condições da proposta", items: [{ kind: "HOTEL", title: "Hotel em Lisboa", description: "Apartamento duplo", quantity: 2, unitPriceCents: 100000, costCents: 60000, supplierId: "" }] });
const savedProposal = (db: OfficeDb) => {
  const item = opportunity(db);
  run(db, "proposal.save", { opportunityId: item.opportunityId, revision: revision() });
  return db.office.proposals[0];
};
const convertedSale = (db: OfficeDb) => {
  const proposal = savedProposal(db);
  run(db, "proposal.accept", { proposalId: proposal.proposalId, revisionId: proposal.revisions[0].revisionId, version: 1, acceptedBy: "Comprador" });
  run(db, "proposal.convert", { proposalId: proposal.proposalId, revisionId: proposal.revisions[0].revisionId, version: 2, dueDate: "2027-02-01", commissionCents: 10000 });
  return db.office.sales[0];
};

describe("office business flow", () => {
  it("creates and edits standalone contacts within the seller portfolio without creating portal accounts", () => {
    const db = database();
    const created = run(db, "contact.create", { name: "Interessada", email: "ANA@example.test", phone: "(81) 99999-1234" }, seller).result;
    expect(db.users).toHaveLength(5);
    expect(db.crm.opportunities).toEqual([]);
    expect(officeSnapshot(db, other).crm.contacts).toEqual([]);
    expect(officeSnapshot(db, seller).crm.contacts).toHaveLength(1);
    const change = { contactId: created.contactId, version: 1, name: "Ana Costa", email: "ana@example.test", phone: "81999991234" };
    expect(() => run(db, "contact.update", change, other)).toThrow(/indisponível/);
    run(db, "contact.update", change, seller);
    expect(db.crm.contacts[0]).toMatchObject({ name: "Ana Costa", version: 2 });
    expect(() => run(db, "contact.update", { ...change, version: 2, phone: "invalid phone" }, seller)).toThrow(/telefone/);
    expect(db.crm.contacts[0].version).toBe(2);
    expect(() => run(db, "contact.create", { name: "Outro", ownerId: other.userId }, seller)).toThrow(/administradores/);
    expect(() => run(db, "contact.create", { name: "Sem permissão" }, client)).toThrow(/restrito/);
  });

  it("does not replace the portal client when a contact edit omits that field", () => {
    const db = database();
    const created = run(db, "contact.create", { name: "Viajante", clientId: client.userId }).result;
    run(db, "contact.update", { contactId: created.contactId, version: 1, name: "Viajante atualizado", email: "", phone: "" });
    expect(db.crm.contacts[0].clientId).toBe(client.userId);
  });

  it("rejects contact links incompatible with existing opportunity trips without partial writes", () => {
    const db = database();
    db.trips.push({ tripId: "existing-trip", title: "Portugal", destination: "Lisboa", clientId: client.userId, sellerId: seller.userId, startDate: "2027-03-01", endDate: "2027-03-10", status: "CONFIRMED", createdAt: "2026-12-19", updatedAt: "2026-12-19" });
    const item = createCrmOpportunity(db.crm, admin, db, { title: "Viagem vinculada", contact: { name: "Contato" }, tripId: "existing-trip", nextAction: { title: "Retornar", dueDate: "2027-01-01" } });
    const before = structuredClone(db);
    expect(() => run(db, "contact.update", { contactId: item.contactId, version: 1, name: "Outro comprador", email: "", phone: "", clientId: companion.userId })).toThrow(/compatível/);
    expect(db).toEqual(before);
  });

  it("links a buyer without an account to the portal consistently after a sale", () => {
    const db = database(); const sale = convertedSale(db);
    const contact = db.crm.contacts[0];
    run(db, "contact.update", { contactId: contact.contactId, version: contact.version ?? 1, name: contact.name, email: client.email, phone: "", clientId: client.userId });
    expect(db.trips[0].clientId).toBe(client.userId);
    expect(db.office.participants.find((item) => item.tripId === sale.tripId && item.role === "BUYER")?.portalUserId).toBe(client.userId);
    expect(db.crm.events.at(-1)?.message).toBe("Dados do contato atualizados.");
    expect(travelerExperience(db, client, sale.tripId).participants).toHaveLength(1);
  });

  it("does not duplicate a participant portal account when linking a commercial buyer", () => {
    const db = database(); const sale = convertedSale(db);
    db.office.participants.push({ ...db.office.participants[0], participantId: "another-participant", role: "TRAVELER", name: "Outro passageiro", portalUserId: client.userId });
    const contact = db.crm.contacts[0];
    const before = structuredClone(db);
    expect(() => run(db, "contact.update", { contactId: contact.contactId, version: contact.version ?? 1, name: contact.name, email: client.email, phone: "", clientId: client.userId })).toThrow(/outro participante/);
    expect(db).toEqual(before);
    expect(db.office.participants.filter((item) => item.tripId === sale.tripId && item.portalUserId === client.userId)).toHaveLength(1);
  });

  it("prevents legacy trip edits and funnel edits from bypassing an active sale", () => {
    const db = database(); convertedSale(db);
    const previous = db.trips[0]; const opportunity = db.crm.opportunities[0];
    expect(() => reconcileTripUpdate(db, admin, previous, { ...previous, status: "CANCELLED" })).toThrow(/Vendas/);
    expect(() => reconcileTripUpdate(db, admin, previous, { ...previous, clientId: client.userId })).toThrow(/comprador/);
    expect(() => updateCrmOpportunity(db.crm, admin, db, opportunity.opportunityId, { version: opportunity.version, stage: "LOST", lossReason: "Ignorar financeiro" })).toThrow(/venda ativa/);
    expect(db.office.sales[0].status).toBe("CONFIRMED"); expect(opportunity.stage).toBe("WON");
  });

  it("preserves service and published itinerary dates when a trip period is narrowed", () => {
    const db = database(); convertedSale(db); const previous = db.trips[0];
    expect(() => reconcileTripUpdate(db, admin, previous, { ...previous, startDate: "2027-03-02" })).toThrow(/serviços/);
    run(db, "itinerary.save", { tripId: previous.tripId, version: 1, itinerary: { title: "Roteiro", introduction: "", days: [{ date: "2027-03-10", title: "Último dia", activities: [] }] } });
    run(db, "itinerary.publish", { tripId: previous.tripId, version: 2 });
    expect(() => reconcileTripUpdate(db, admin, previous, { ...previous, endDate: "2027-03-09" })).toThrow(/roteiros/);
  });

  it("transfers the full portfolio of a trip and invalidates stale versions", () => {
    const db = database(); convertedSale(db); const previous = db.trips[0];
    const next = { ...previous, sellerId: other.userId, updatedAt: "2027-01-01T12:00:00Z" };
    reconcileTripUpdate(db, admin, previous, next); db.trips[0] = next;
    expect(db.office.sales[0].ownerId).toBe(other.userId);
    expect(db.office.financialEntries.every((entry) => entry.ownerId === other.userId && entry.version === 2)).toBe(true);
    expect(db.crm.opportunities[0].ownerId).toBe(other.userId);
    expect(db.office.checklists.every((item) => item.assigneeId === other.userId)).toBe(true);
    expect(officeSnapshot(db, seller).sales).toEqual([]);
    expect(officeSnapshot(db, other).sales).toHaveLength(1);
    expect(officeSnapshot(db, other).proposals).toHaveLength(1);
    expect(() => reconcileTripUpdate(db, admin, next, { ...next, sellerId: client.userId })).toThrow(/responsável/);
  });

  it("keeps the first contract acknowledgment unchanged when staff repeat the action", () => {
    const db = database(); const sale = convertedSale(db);
    const template = run(db, "library.save", { title: "Modelo", kind: "CONTRACT", destination: "", content: "Viagem {{tripTitle}}", tags: [], active: true }).result;
    const contract = run(db, "contract.create", { saleId: sale.saleId, templateId: template.entryId, title: "Condições" }).result;
    run(db, "contract.acknowledge", { contractId: contract.contractId, version: 1, acknowledgedBy: "Primeiro comprador" });
    run(db, "contract.acknowledge", { contractId: contract.contractId, version: 2, acknowledgedBy: "Outro nome" });
    expect(db.office.contracts[0].acknowledgedBy).toBe("Primeiro comprador"); expect(db.office.contracts[0].version).toBe(2);
  });
  it("replaces an unpaid entry with installments while preserving the exact total and original history", () => {
    const db = database(); convertedSale(db);
    const original = db.office.financialEntries.find((entry) => entry.direction === "RECEIVABLE")!;
    const installments = [{ amountCents: 100000, dueDate: "2027-01-31" }, { amountCents: 99000, dueDate: "2027-02-28" }];
    expect(() => run(db, "finance.split", { entryId: original.entryId, version: 1, installments: [installments[0], { ...installments[1], amountCents: 99001 }] })).toThrow(/soma/);
    expect(db.office.financialEntries.find((entry) => entry.entryId === original.entryId)?.status).toBe("OPEN");
    const result = run(db, "finance.split", { entryId: original.entryId, version: 1, installments }).result;
    expect(result.entryIds).toHaveLength(2);
    expect(db.office.financialEntries.find((entry) => entry.entryId === original.entryId)?.status).toBe("CANCELLED");
    expect(db.office.financialEntries.filter((entry) => entry.direction === "RECEIVABLE" && entry.status === "OPEN").reduce((sum, entry) => sum + entry.amountCents, 0)).toBe(original.amountCents);
    const child = db.office.financialEntries.find((entry) => entry.direction === "RECEIVABLE" && entry.status === "OPEN")!;
    run(db, "finance.settle", { entryId: child.entryId, version: 1, amountCents: 100, paidOn: "2027-01-01" });
    expect(() => run(db, "finance.split", { entryId: child.entryId, version: 2, installments: [{ amountCents: 50000, dueDate: "2027-01-31" }, { amountCents: 50000, dueDate: "2027-02-28" }] })).toThrow(/sem baixas/);
  });
  it("publishes and restores shared settings without exposing grants publicly", () => {
    const db = database();
    run(db, "settings.save", { ...db.office.settings, companyName: "Marca publicada", financeUserIds: [seller.userId] });
    expect(db.office.publishedSettings.companyName).toBe("Casa Forte Turismo");
    run(db, "settings.publish", { version: 2 });
    expect(officeSnapshot(db, seller).permissions.finance).toBe(true);
    run(db, "settings.save", { ...db.office.settings, companyName: "Novo rascunho" });
    run(db, "settings.restore", { version: 3, restoreVersion: 2 });
    expect(db.office.settings.version).toBe(4);
    expect(db.office.settings.companyName).toBe("Marca publicada");
    expect(officeSnapshot(db, seller).settings).toBeUndefined();
    expect(() => run(db, "settings.publish", { version: 4 }, seller)).toThrow(/administradores/);
  });

  it("versions proposals, revokes old links and does not expose supplier costs in public views", () => {
    const db = database();
    const proposal = savedProposal(db);
    const share = run(db, "proposal.share", { proposalId: proposal.proposalId, revisionId: proposal.revisions[0].revisionId, version: 1 }).result;
    const view = publicAction(db, { token: share.token, kind: "PROPOSAL", action: "VIEW" });
    expect(JSON.stringify(view)).not.toContain("costCents");
    expect(JSON.stringify(view)).not.toContain("supplierId");
    run(db, "proposal.save", { proposalId: proposal.proposalId, version: 2, opportunityId: proposal.opportunityId, revision: { ...revision(), title: "Segunda versão" } });
    expect(db.office.proposals[0].revisions).toHaveLength(2);
    expect(db.office.proposals[0].revisions[0].title).toBe("Portugal em família");
    expect(() => publicAction(db, { token: share.token, kind: "PROPOSAL", action: "VIEW" })).toThrow(/expirado/);
    const latest = db.office.proposals[0];
    const nextShare = run(db, "proposal.share", { proposalId: latest.proposalId, revisionId: latest.revisions[1].revisionId, version: latest.version }).result;
    publicAction(db, { token: nextShare.token, kind: "PROPOSAL", action: "ACCEPT", name: "Comprador" });
    expect(db.office.proposals[0].revisions[1].acceptanceMethod).toBe("PUBLIC_LINK");
    expect(() => run(db, "proposal.save", { proposalId: latest.proposalId, version: db.office.proposals[0].version, opportunityId: latest.opportunityId, revision: revision() })).toThrow(/preservada/);
  });

  it("converts once into a sale, trip, services and financial entries and retains accepted values", () => {
    const db = database();
    const sale = convertedSale(db);
    const proposal = db.office.proposals[0];
    run(db, "proposal.convert", { proposalId: proposal.proposalId, revisionId: sale.revisionId, version: 1, dueDate: "2027-02-01" });
    expect(db.office.sales).toHaveLength(1);
    expect(db.trips).toHaveLength(1);
    expect(db.office.services).toHaveLength(1);
    expect(db.office.financialEntries).toHaveLength(3);
    expect(sale.totalCents).toBe(199000);
    expect(sale.costCents).toBe(120000);
    expect(db.trips[0].clientId).toBe("");
    expect(db.users).toHaveLength(5);
    expect(db.crm.opportunities[0].stage).toBe("WON");
    const safe = officeSnapshot(db, seller);
    expect(safe.sales[0].costCents).toBeUndefined();
    expect(safe.proposals[0].revisions[0].items[0].costCents).toBeUndefined();
    expect(safe.financialEntries).toEqual([]);
    expect(() => officeSnapshot(db, client)).toThrow(/restrito/);
    expect(officeSnapshot(db, other).sales).toEqual([]);
  });

  it("handles partial settlements, reversals and cancellation refunds with an immutable payment trail", () => {
    const db = database();
    const sale = convertedSale(db);
    const receivable = db.office.financialEntries.find((entry) => entry.direction === "RECEIVABLE")!;
    run(db, "finance.settle", { entryId: receivable.entryId, version: 1, amountCents: 50000, paidOn: "2027-01-10", reference: "PIX" });
    expect(paidAmount(db.office.financialEntries[0])).toBe(50000);
    expect(() => run(db, "finance.settle", { entryId: receivable.entryId, version: 2, amountCents: 150000, paidOn: "2027-01-10" })).toThrow(/saldo/);
    const current = db.office.financialEntries[0];
    run(db, "finance.reverse", { entryId: current.entryId, version: 2, settlementId: current.settlements[0].settlementId, reason: "Correção de lançamento" });
    expect(paidAmount(db.office.financialEntries[0])).toBe(0);
    run(db, "finance.settle", { entryId: current.entryId, version: 3, amountCents: 75000, paidOn: "2027-01-12" });
    run(db, "sale.cancel", { saleId: sale.saleId, version: 1, reason: "Cancelamento solicitado pelo comprador" });
    const refund = db.office.financialEntries.find((entry) => entry.category === "REFUND")!;
    expect(refund.direction).toBe("PAYABLE");
    expect(refund.amountCents).toBe(75000);
    expect(db.office.financialEntries[0].settlements).toHaveLength(2);
    expect(db.office.sales[0].status).toBe("CANCELLED");
    expect(db.office.services.every((item) => item.status === "CANCELLED")).toBe(true);
    expect(db.crm.opportunities[0].stage).toBe("LOST");
    expect(() => run(db, "finance.settle", { entryId: current.entryId, version: 5, amountCents: 1, paidOn: "2027-01-13" })).toThrow(/cancelado/);
  });

  it("discards every partial mutation when an operation fails", () => {
    const db = database();
    const sale = convertedSale(db);
    const before = structuredClone(db);
    expect(() => run(db, "service.save", { tripId: sale.tripId, kind: "HOTEL", title: "Outro hotel", description: "", supplierId: "", reference: "", date: "2028-01-01", time: "", timezone: "America/Fortaleza", address: "", participantIds: [], status: "PENDING", publicNotes: "", internalNotes: "", currency: "BRL" })).toThrow(/período/);
    expect(db).toEqual(before);
  });

  it("grants group access individually and restricts private documents and services to their participants", () => {
    const db = database();
    const sale = convertedSale(db);
    const createParticipant = (userId: string, name: string) => run(db, "participant.save", { tripId: sale.tripId, name, email: "", phone: "", portalUserId: userId, role: "TRAVELER", room: "Duplo", notes: "Nota interna", active: true }).result.participantId as string;
    const first = createParticipant(client.userId, "Viajante");
    const second = createParticipant(companion.userId, "Acompanhante");
    db.documents.push({ documentId: "private", tripId: sale.tripId, status: "AVAILABLE", audience: "PARTICIPANTS", participantIds: [first], updatedAt: new Date().toISOString() });
    expect(canReadDocument(db, client, db.documents[0])).toBe(true);
    expect(canReadDocument(db, companion, db.documents[0])).toBe(false);
    expect(travelerExperience(db, companion, sale.tripId).participants.map((item) => item.participantId)).toEqual([second]);
    expect(JSON.stringify(travelerExperience(db, companion, sale.tripId))).not.toContain("Nota interna");
    expect(() => run(db, "operation.save", { tripId: sale.tripId, version: 1, groupName: "Família", capacity: 1 })).toThrow(/capacidade/);
    expect(() => travelerExperience(db, { ...client, userId: "unauthorized" }, sale.tripId)).toThrow(/não encontrada/);
  });

  it("publishes a frozen itinerary while later edits remain drafts", () => {
    const db = database(); const sale = convertedSale(db);
    const itinerary = { title: "Roteiro", introduction: "Boas-vindas", days: [{ date: "2027-03-02", title: "Lisboa", activities: [{ time: "09:00", title: "Centro histórico", location: "Lisboa", notes: "Calçado confortável" }] }] };
    run(db, "itinerary.save", { tripId: sale.tripId, version: 1, itinerary });
    run(db, "itinerary.publish", { tripId: sale.tripId, version: 2 });
    run(db, "itinerary.save", { tripId: sale.tripId, version: 2, itinerary: { ...itinerary, title: "Novo rascunho" } });
    expect(db.office.operations[0].publishedItinerary?.title).toBe("Roteiro");
    expect(db.office.operations[0].draftItinerary.title).toBe("Novo rascunho");
  });

  it("runs server automations idempotently and collects one response per survey link", () => {
    const db = database(); convertedSale(db);
    db.trips[0].clientId = client.userId;
    const now = new Date("2027-03-15T12:00:00Z");
    const first = runOfficeAutomations(db, now);
    const size = db.office.notifications.length;
    expect(first.changed).toBe(true);
    expect(runOfficeAutomations(db, now).changed).toBe(false);
    expect(db.office.notifications).toHaveLength(size);
    expect(db.office.postSaleCases).toHaveLength(1);
    const survey = db.office.postSaleCases[0];
    const shared = run(db, "postsale.share", { caseId: survey.caseId, version: survey.version }).result;
    publicAction(db, { token: shared.token, kind: "SURVEY", action: "RESPOND", score: 9, comment: "Ótima viagem" });
    publicAction(db, { token: shared.token, kind: "SURVEY", action: "RESPOND", score: 1, comment: "Reenvio" });
    expect(db.office.surveyResponses).toHaveLength(1);
    expect(db.office.postSaleCases[0].rating).toBe(9);
  });

  it("handles timezone boundaries and daylight saving gaps", () => {
    expect(zonedInstant("2027-01-10", "09:00", "America/Fortaleza")).toBe("2027-01-10T12:00:00.000Z");
    expect(() => zonedInstant("2027-03-14", "02:30", "America/New_York")).toThrow(/não existe/);
    expect(zonedInstant("2027-11-07", "01:30", "America/New_York")).toBe("2027-11-07T05:30:00.000Z");
  });
});

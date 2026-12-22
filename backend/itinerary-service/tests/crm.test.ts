import { describe, expect, it } from "vitest";
import { crmSnapshot, createCrmContact, createCrmOpportunity, createCrmTask, emptyCrmState, updateCrmOpportunity, updateCrmTask } from "../src/domain/crm.js";

const admin = { userId: "admin", username: "Admin", role: "ADMIN" as const, active: true, email: "admin@example.test" };
const seller = { userId: "seller", username: "Consultora", role: "SELLER" as const, active: true, email: "seller@example.test" };
const other = { ...seller, userId: "other", username: "Outro consultor" };
const client = { userId: "client", username: "Cliente", role: "CLIENT" as const, active: true, email: "client@example.test" };
const directory = { users: [admin, seller, other, client], trips: [{ tripId: "trip", clientId: "client", sellerId: "seller", title: "Portugal" }] };
const input = { title: "Férias em Portugal", contact: { name: "Ana Costa", email: "ANA@example.test" }, nextAction: { title: "Retornar ao cliente", dueDate: "2027-02-28" } };

describe("commercial CRM", () => {
  it("keeps standalone contacts private and reuses them without creating portal accounts or tasks", () => {
    const state = emptyCrmState();
    const contact = createCrmContact(state, seller, directory, { name: "Contato inicial", email: "ANA@example.test" });
    expect(contact.email).toBe("ana@example.test");
    expect(state.opportunities).toEqual([]);
    expect(state.tasks).toEqual([]);
    expect(crmSnapshot(state, seller, directory).contacts).toHaveLength(1);
    expect(crmSnapshot(state, other, directory).contacts).toEqual([]);
    expect(() => createCrmContact(state, seller, directory, { name: "Outro contato", ownerId: other.userId })).toThrow(/administradores/);
    expect(() => createCrmContact(state, client, directory, { name: "Cliente" })).toThrow(/restrito/);
    createCrmOpportunity(state, admin, directory, { ...input, contact: undefined, contactId: contact.contactId, ownerId: other.userId });
    expect(state.contacts).toHaveLength(1);
    expect(crmSnapshot(state, seller, directory).contacts).toEqual([]);
    expect(crmSnapshot(state, other, directory).contacts).toHaveLength(1);
  });

  it("completes an activity and schedules the next return atomically, without duplicating on stale retries", () => {
    const state = emptyCrmState();
    createCrmOpportunity(state, seller, directory, input);
    const task = state.tasks[0];
    const before = structuredClone(state);
    expect(() => updateCrmTask(state, seller, task.taskId, { version: 1, status: "DONE", nextAction: { title: "Retornar", dueDate: "2027-02-30" } })).toThrow();
    expect(state).toEqual(before);
    const change = { version: 1, status: "DONE", nextAction: { title: "Enviar opções", dueDate: "2027-03-01" } };
    updateCrmTask(state, seller, task.taskId, change);
    expect(state.tasks).toHaveLength(2);
    expect(task.status).toBe("DONE");
    expect(state.tasks[1]).toMatchObject({ title: "Enviar opções", dueDate: "2027-03-01", status: "OPEN", opportunityId: task.opportunityId });
    expect(() => updateCrmTask(state, seller, task.taskId, change)).toThrow(/outra operação/);
    expect(() => updateCrmTask(state, seller, task.taskId, { ...change, version: 2 })).toThrow(/em aberto/);
    expect(state.tasks).toHaveLength(2);
  });

  it("preserves the old and new activity dates and titles in history", () => {
    const state = emptyCrmState();
    createCrmOpportunity(state, seller, directory, input);
    const task = state.tasks[0];
    updateCrmTask(state, seller, task.taskId, { version: 1, dueDate: "2027-03-10", title: "Conferir a proposta" });
    const history = state.events.map((event) => event.message).join("\n");
    expect(history).toContain("28/02/2027");
    expect(history).toContain("10/03/2027");
    expect(history).toContain("Retornar ao cliente");
    expect(history).toContain("Conferir a proposta");
  });

  it("schedules a return with an opportunity edit and rolls back invalid next actions", () => {
    const state = emptyCrmState();
    const item = createCrmOpportunity(state, seller, directory, input);
    updateCrmOpportunity(state, seller, directory, item.opportunityId, { version: 1, notes: "Opções enviadas", nextAction: { title: "Confirmar aceite", dueDate: "2027-03-01" } });
    expect(item.version).toBe(2);
    expect(state.tasks).toHaveLength(2);
    expect(item).not.toHaveProperty("nextAction");
    const before = structuredClone(state);
    expect(() => updateCrmOpportunity(state, seller, directory, item.opportunityId, { version: 2, stage: "LOST", lossReason: "Preço", nextAction: { title: "Retornar", dueDate: "2027-03-02" } })).toThrow(/Reabra/);
    expect(state).toEqual(before);
  });

  it("creates a contact independently of portal accounts and reuses it for another opportunity", () => {
    const state = emptyCrmState();
    const opportunity = createCrmOpportunity(state, seller, directory, input);
    expect(directory.users).toHaveLength(4);
    expect(state.contacts[0].email).toBe("ana@example.test");
    expect(state.contacts[0].clientId).toBeUndefined();
    expect(opportunity.ownerId).toBe(seller.userId);
    expect(state.tasks[0].opportunityId).toBe(opportunity.opportunityId);
    createCrmOpportunity(state, seller, directory, { ...input, contact: undefined, contactId: opportunity.contactId });
    expect(state.opportunities).toHaveLength(2);
    expect(state.contacts).toHaveLength(1);
  });

  it("isolates opportunities, contacts, tasks, events and directory links by portfolio", () => {
    const state = emptyCrmState();
    const first = createCrmOpportunity(state, seller, directory, input);
    const second = createCrmOpportunity(state, other, directory, { ...input, contact: { name: "Contato restrito" } });
    const snapshot = crmSnapshot(state, seller, directory);
    expect(snapshot.opportunities.map((item) => item.opportunityId)).toEqual([first.opportunityId]);
    expect(snapshot.contacts.map((item) => item.contactId)).toEqual([first.contactId]);
    expect(snapshot.tasks.every((item) => item.opportunityId === first.opportunityId)).toBe(true);
    expect(snapshot.events.every((item) => item.opportunityId === first.opportunityId)).toBe(true);
    expect(crmSnapshot(state, other, directory).clients).toHaveLength(0);
    expect(crmSnapshot(state, other, directory).trips).toHaveLength(0);
    expect(() => updateCrmOpportunity(state, seller, directory, second.opportunityId, { version: 1, notes: "Inválido" })).toThrow(/não encontrada/);
    expect(() => createCrmTask(state, seller, { opportunityId: second.opportunityId, title: "Tarefa restrita", dueDate: "2027-01-01" })).toThrow(/não encontrada/);
    expect(() => createCrmOpportunity(state, other, directory, { ...input, contact: undefined, contactId: first.contactId })).toThrow(/Contato não encontrado/);
    expect(() => crmSnapshot(state, client, directory)).toThrow(/restrito/);
    expect(() => createCrmOpportunity(state, { ...seller, active: false }, directory, input)).toThrow(/restrito/);
  });

  it("allows only admins to assign opportunities and moves task access with the responsible owner", () => {
    const state = emptyCrmState();
    expect(() => createCrmOpportunity(state, seller, directory, { ...input, ownerId: other.userId })).toThrow(/Somente administradores/);
    const item = createCrmOpportunity(state, admin, directory, { ...input, ownerId: seller.userId });
    updateCrmOpportunity(state, admin, directory, item.opportunityId, { ownerId: other.userId, version: 1 });
    expect(crmSnapshot(state, seller, directory).tasks).toHaveLength(0);
    expect(crmSnapshot(state, other, directory).tasks).toHaveLength(1);
    expect(() => updateCrmTask(state, seller, state.tasks[0].taskId, { version: 1, status: "DONE" })).toThrow(/não encontrada/);
  });

  it("checks linked clients and trips for the actor and new responsible owner", () => {
    const state = emptyCrmState();
    const linked = { ...input, contact: { name: "Cliente existente", clientId: "client" }, tripId: "trip" };
    const item = createCrmOpportunity(state, seller, directory, linked);
    expect(item.tripId).toBe("trip");
    expect(() => createCrmOpportunity(state, other, directory, linked)).toThrow(/indisponível/);
    expect(() => updateCrmOpportunity(state, admin, directory, item.opportunityId, { version: 1, ownerId: other.userId })).toThrow(/indisponível/);
    expect(() => createCrmOpportunity(state, other, directory, { ...input, tripId: "trip" })).toThrow(/compatível/);
    expect(() => createCrmOpportunity(state, admin, directory, { ...input, ownerId: client.userId })).toThrow(/responsável ativo/);
    expect(() => createCrmOpportunity(state, admin, directory, { ...input, contact: { name: "Pessoa", clientId: "missing" } })).toThrow(/indisponível/);
  });

  it.each([
    { nextAction: undefined },
    { nextAction: { title: "Retornar", dueDate: "2027-02-30" } },
    { nextAction: { title: "Retornar", dueDate: "0000-01-01" } },
    { stage: "INVALID" }, { budgetCents: -1 }, { budgetCents: 1.1 },
    { contact: { name: "Ana", email: "invalid" } }, { contact: { name: "Ana", phone: "abc12345678" } },
    { tags: Array.from({ length: 11 }, (_, index) => String(index)) },
    { stage: "LOST", lossReason: " " }, { unexpected: true },
  ])("rejects invalid payloads without leaving partial records: %j", (change) => {
    const state = emptyCrmState();
    expect(() => createCrmOpportunity(state, seller, directory, { ...input, ...change })).toThrow();
    expect(state).toEqual(emptyCrmState());
  });

  it("requires and records loss reasons; handles reopenings and concurrent editing", () => {
    const state = emptyCrmState();
    const item = createCrmOpportunity(state, seller, directory, input);
    expect(() => updateCrmOpportunity(state, seller, directory, item.opportunityId, { version: 1, stage: "LOST" })).toThrow(/motivo/);
    expect(item.version).toBe(1);
    updateCrmOpportunity(state, seller, directory, item.opportunityId, { version: 1, stage: "LOST", lossReason: "Mudança de planos" });
    expect(state.events.at(-1)?.message).toContain("Mudança de planos");
    expect(() => updateCrmOpportunity(state, seller, directory, item.opportunityId, { version: 1, title: "Não sobrescrever" })).toThrow(/outra operação/);
    expect(item.title).toBe(input.title);
    updateCrmOpportunity(state, seller, directory, item.opportunityId, { version: 2, stage: "QUALIFIED" });
    expect(item.lossReason).toBe("");
    const task = state.tasks[0];
    updateCrmTask(state, seller, task.taskId, { version: 1, status: "DONE" });
    expect(() => updateCrmTask(state, seller, task.taskId, { version: 1, status: "OPEN" })).toThrow(/outra operação/);
    updateCrmTask(state, seller, task.taskId, { version: 2, status: "OPEN", dueDate: "2027-03-10" });
    expect(task.status).toBe("OPEN");
    expect(task.dueDate).toBe("2027-03-10");
    expect(state.events.at(-1)?.message).toContain("reaberta");
  });
});

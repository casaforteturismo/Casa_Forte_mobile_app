import { randomUUID } from "node:crypto";
import { z } from "zod";
import { HttpError } from "../shared/http.js";
import type { CrmActor } from "../domain/crm.js";
import { audit, createShare, date, ensureVersion, id, ownerAllowed, parse, publicAgency, saleFor, shareFor, text, tripFor, version, type OfficeDb } from "./common.js";
import { acceptRevision, revisionFor } from "./proposals.js";
import { travelerExperience } from "./operations.js";

const moneyText = (amount: number, currency: string) => (amount / 100).toLocaleString("pt-BR", { style: "currency", currency });
export const relationshipCommand = (db: OfficeDb, actor: CrmActor, command: string, input: unknown): Record<string, unknown> => {
  if (command === "contract.create") {
    const body = parse(z.strictObject({ saleId: id, templateId: id, title: text(180).min(3) }), input);
    const sale = saleFor(db, actor, body.saleId);
    if (sale.status === "CANCELLED") throw new HttpError(409, "Não é possível gerar contrato de venda cancelada.");
    const template = db.office.library.find((item) => item.entryId === body.templateId && item.kind === "CONTRACT" && item.active);
    if (!template) throw new HttpError(400, "Escolha um modelo ativo da biblioteca.");
    const contact = db.crm.contacts.find((item) => item.contactId === sale.contactId)!;
    const trip = db.trips.find((item) => item.tripId === sale.tripId)!;
    const variables: Record<string, string> = { agencyName: db.office.publishedSettings.companyName, clientName: contact.name, tripTitle: trip.title, destination: trip.destination, startDate: trip.startDate, endDate: trip.endDate, total: moneyText(sale.totalCents, sale.currency) };
    const content = template.content.replace(/\{\{(\w+)\}\}/g, (literal, key: string) => variables[key] ?? literal);
    const contract = { contractId: randomUUID(), saleId: sale.saleId, templateId: template.entryId, title: body.title, content, status: "DRAFT" as const, acknowledgedBy: "", createdAt: new Date().toISOString(), version: 1 };
    db.office.contracts.push(contract);
    audit(db, actor, "Documento contratual gerado a partir do modelo", sale.saleId);
    return { contractId: contract.contractId };
  }
  if (command.startsWith("contract.")) {
    const body = parse(z.strictObject({ contractId: id, version, acknowledgedBy: text(160).min(2).optional() }), input);
    const contract = db.office.contracts.find((item) => item.contractId === body.contractId);
    if (!contract) throw new HttpError(404, "Contrato não encontrado.");
    saleFor(db, actor, contract.saleId);
    ensureVersion(contract.version, body.version);
    if (contract.status === "VOID") throw new HttpError(409, "Documento anulado.");
    if (command === "contract.share") {
      if (contract.status === "DRAFT") contract.status = "SENT";
      contract.version += 1;
      audit(db, actor, "Link do documento contratual gerado", contract.saleId);
      return createShare(db, "CONTRACT", contract.contractId);
    }
    if (command === "contract.void") contract.status = "VOID";
    else {
      if (!body.acknowledgedBy) throw new HttpError(400, "Informe quem confirmou a leitura.");
      if (contract.status === "ACKNOWLEDGED") return { contractId: contract.contractId, alreadyAcknowledged: true };
      contract.status = "ACKNOWLEDGED"; contract.acknowledgedBy = body.acknowledgedBy; contract.acknowledgedAt = new Date().toISOString();
    }
    contract.version += 1;
    audit(db, actor, command === "contract.void" ? "Documento contratual anulado" : "Confirmação de leitura registrada pela equipe", contract.saleId);
    return { contractId: contract.contractId };
  }
  if (command === "postsale.save") {
    const body = parse(z.strictObject({ caseId: id.optional(), version: version.optional(), tripId: id, subject: text(180).min(3), notes: text(6000), nextContactDate: date.or(z.literal("")), status: z.enum(["OPEN", "RESOLVED"]) }), input);
    const trip = tripFor(db, actor, body.tripId);
    const current = body.caseId ? db.office.postSaleCases.find((item) => item.caseId === body.caseId && item.tripId === trip.tripId && ownerAllowed(actor, item.ownerId)) : undefined;
    if (body.caseId && !current) throw new HttpError(404, "Atendimento de pós-venda não encontrado.");
    if (current) ensureVersion(current.version, body.version ?? 0);
    const sale = db.office.sales.find((item) => item.tripId === trip.tripId);
    const next = { ...body, caseId: current?.caseId ?? randomUUID(), ownerId: trip.sellerId ?? actor.userId, contactId: sale?.contactId ?? trip.buyerContactId ?? "", rating: current?.rating ?? null, feedback: current?.feedback ?? "", respondedAt: current?.respondedAt, version: (current?.version ?? 0) + 1, createdAt: current?.createdAt ?? new Date().toISOString() };
    if (current) Object.assign(current, next); else db.office.postSaleCases.push(next);
    audit(db, actor, "Atendimento de pós-venda atualizado", trip.tripId);
    return { caseId: next.caseId };
  }
  const body = parse(z.strictObject({ caseId: id, version }), input);
  const item = db.office.postSaleCases.find((item) => item.caseId === body.caseId && ownerAllowed(actor, item.ownerId));
  if (!item) throw new HttpError(404, "Atendimento não encontrado.");
  ensureVersion(item.version, body.version);
  audit(db, actor, "Link de pesquisa de satisfação gerado", item.tripId);
  return createShare(db, "SURVEY", item.caseId);
};

export const recordSurvey = (db: OfficeDb, caseId: string, respondentId: string, respondentName: string, input: unknown) => {
  const body = parse(z.strictObject({ score: z.number().int().min(0).max(10), comment: text(4000) }), input);
  const item = db.office.postSaleCases.find((item) => item.caseId === caseId);
  if (!item) throw new HttpError(404, "Pesquisa não encontrada.");
  const previous = db.office.surveyResponses.find((response) => response.caseId === caseId && response.respondentId === respondentId);
  if (previous) return { responseId: previous.responseId, alreadyAnswered: true };
  const response = { ...body, responseId: randomUUID(), caseId, respondentId, respondentName, createdAt: new Date().toISOString() };
  db.office.surveyResponses.push(response);
  const responses = db.office.surveyResponses.filter((response) => response.caseId === caseId);
  item.rating = Math.round(responses.reduce((sum, response) => sum + response.score, 0) / responses.length * 10) / 10;
  if (!item.respondedAt) { item.feedback = body.comment; item.respondedAt = response.createdAt; }
  item.version += 1;
  return { responseId: response.responseId };
};

export const publicAction = (db: OfficeDb, input: unknown): Record<string, unknown> => {
  const body = parse(z.strictObject({ token: z.string().min(1).max(100), kind: z.enum(["PROPOSAL", "CONTRACT", "SURVEY"]), action: z.enum(["VIEW", "ACCEPT", "DECLINE", "ACKNOWLEDGE", "RESPOND"]), name: text(160).optional(), score: z.number().int().min(0).max(10).optional(), comment: text(4000).optional() }), input);
  const share = shareFor(db, body.token, body.kind);
  const agency = publicAgency(db.office.publishedSettings);
  if (body.kind === "PROPOSAL") {
    const proposal = db.office.proposals.find((item) => item.proposalId === share.resourceId);
    if (!proposal) throw new HttpError(404, "Proposta indisponível.");
    const revision = revisionFor(proposal, share.revisionId);
    const opportunity = db.crm.opportunities.find((item) => item.opportunityId === proposal.opportunityId)!;
    if (body.action === "ACCEPT") {
      if (!body.name || body.name.trim().length < 2) throw new HttpError(400, "Informe seu nome para registrar o aceite.");
      acceptRevision(db, proposal, revision, body.name, "PUBLIC_LINK");
      audit(db, { userId: "public", username: body.name, role: "CLIENT", active: true }, "Proposta aceita pelo link compartilhado", opportunity.opportunityId);
    } else if (body.action === "DECLINE") {
      if (revision.status === "ACCEPTED") throw new HttpError(409, "A proposta já foi aceita. Entre em contato com seu consultor.");
      revision.status = "DECLINED"; proposal.version += 1;
    } else if (body.action !== "VIEW") throw new HttpError(400, "Ação incompatível com a proposta.");
    const safeRevision = { ...revision, items: revision.items.map(({ costCents: _cost, supplierId: _supplier, ...item }) => item) };
    return { kind: "PROPOSAL", agency, recipient: db.crm.contacts.find((contact) => contact.contactId === opportunity.contactId)?.name ?? "", revision: safeRevision };
  }
  if (body.kind === "CONTRACT") {
    const contract = db.office.contracts.find((item) => item.contractId === share.resourceId && item.status !== "VOID");
    if (!contract) throw new HttpError(404, "Documento indisponível.");
    if (body.action === "ACKNOWLEDGE") {
      if (!body.name || body.name.trim().length < 2) throw new HttpError(400, "Informe seu nome para confirmar a leitura.");
      if (contract.status !== "ACKNOWLEDGED") { contract.status = "ACKNOWLEDGED"; contract.acknowledgedBy = body.name; contract.acknowledgedAt = new Date().toISOString(); contract.version += 1; }
    } else if (body.action !== "VIEW") throw new HttpError(400, "Ação incompatível com o documento.");
    return { kind: "CONTRACT", agency, contract: { title: contract.title, content: contract.content, status: contract.status, acknowledgedBy: contract.acknowledgedBy, acknowledgedAt: contract.acknowledgedAt } };
  }
  const item = db.office.postSaleCases.find((item) => item.caseId === share.resourceId);
  if (!item) throw new HttpError(404, "Pesquisa indisponível.");
  if (body.action === "RESPOND") recordSurvey(db, item.caseId, `link:${item.caseId}`, body.name || "Viajante", { score: body.score, comment: body.comment ?? "" });
  else if (body.action !== "VIEW") throw new HttpError(400, "Ação incompatível com a pesquisa.");
  return { kind: "SURVEY", agency, subject: item.subject, responded: db.office.surveyResponses.some((response) => response.caseId === item.caseId && response.respondentId === `link:${item.caseId}`) };
};

export const respondAsTraveler = (db: OfficeDb, actor: CrmActor, tripId: string, caseId: string, input: unknown) => {
  const experience = travelerExperience(db, actor, tripId);
  if (!experience.surveys.some((survey) => survey.caseId === caseId)) throw new HttpError(404, "Pesquisa indisponível para esta viagem.");
  return recordSurvey(db, caseId, actor.userId, actor.username, input);
};

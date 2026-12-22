import { randomUUID } from "node:crypto";
import { z } from "zod";
import { HttpError } from "../shared/http.js";
import type { CrmActor } from "../domain/crm.js";
import type { FinancialEntry } from "../contracts/office.js";
import { audit, crmEvent, currency, date, ensureVersion, id, money, ownerAllowed, paidAmount, parse, requireFinance, saleFor, text, version, type OfficeDb } from "./common.js";

export const addFinancialEntry = (db: OfficeDb, fields: Omit<FinancialEntry, "entryId" | "settlements" | "status" | "version" | "createdAt" | "cancellationReason">) => {
  const entry: FinancialEntry = { ...fields, entryId: randomUUID(), settlements: [], status: "OPEN", version: 1, createdAt: new Date().toISOString(), cancellationReason: "" };
  db.office.financialEntries.push(entry);
  return entry;
};
export const financeCommand = (db: OfficeDb, actor: CrmActor, command: string, input: unknown): Record<string, unknown> => {
  requireFinance(db, actor);
  if (command === "finance.split") {
    const body = parse(z.strictObject({ entryId: id, version, installments: z.array(z.strictObject({ amountCents: money.min(1), dueDate: date })).min(2).max(60) }), input);
    const entry = db.office.financialEntries.find((item) => item.entryId === body.entryId && ownerAllowed(actor, item.ownerId));
    if (!entry) throw new HttpError(404, "Lançamento não encontrado.");
    ensureVersion(entry.version, body.version);
    if (entry.status !== "OPEN" || paidAmount(entry) !== 0) throw new HttpError(409, "O parcelamento exige um lançamento em aberto sem baixas.");
    if (body.installments.reduce((sum, installment) => sum + installment.amountCents, 0) !== entry.amountCents) throw new HttpError(400, "A soma das parcelas deve ser igual ao valor original.");
    entry.status = "CANCELLED"; entry.cancellationReason = "Substituído por parcelamento"; entry.version += 1;
    const ids = body.installments.map((installment, index) => addFinancialEntry(db, { saleId: entry.saleId, ownerId: entry.ownerId, tripId: entry.tripId, direction: entry.direction, category: entry.category, title: `${entry.title} · parcela ${index + 1}/${body.installments.length}`, counterparty: entry.counterparty, currency: entry.currency, amountCents: installment.amountCents, dueDate: installment.dueDate }).entryId);
    audit(db, actor, `Lançamento dividido em ${ids.length} parcelas`, entry.saleId);
    return { entryIds: ids };
  }
  if (command === "finance.create") {
    const body = parse(z.strictObject({ saleId: id, direction: z.enum(["RECEIVABLE", "PAYABLE"]), category: z.enum(["SALE", "SUPPLIER", "COMMISSION", "REFUND", "OTHER"]), title: text(180).min(3), counterparty: text(160).min(2), currency, amountCents: money.min(1), dueDate: date }), input);
    const sale = saleFor(db, actor, body.saleId);
    if (sale.status === "CANCELLED" && body.category !== "REFUND") throw new HttpError(409, "Venda cancelada aceita apenas lançamentos de reembolso.");
    if (body.currency !== sale.currency) throw new HttpError(400, "Use a moeda da venda para este lançamento.");
    const entry = addFinancialEntry(db, { ...body, ownerId: sale.ownerId, tripId: sale.tripId });
    audit(db, actor, "Lançamento financeiro criado", sale.saleId);
    return { entryId: entry.entryId };
  }
  const base = z.strictObject({ entryId: id, version, amountCents: money.min(1).optional(), paidOn: date.optional(), reference: text(300).optional(), settlementId: id.optional(), reason: text(500).min(3).optional() });
  const body = parse(base, input);
  const entry = db.office.financialEntries.find((item) => item.entryId === body.entryId && ownerAllowed(actor, item.ownerId));
  if (!entry) throw new HttpError(404, "Lançamento não encontrado.");
  ensureVersion(entry.version, body.version);
  if (command === "finance.settle") {
    if (entry.status === "CANCELLED") throw new HttpError(409, "Lançamento cancelado não aceita baixa.");
    if (!body.amountCents || !body.paidOn) throw new HttpError(400, "Informe o valor e a data da baixa.");
    if (body.amountCents > entry.amountCents - paidAmount(entry)) throw new HttpError(409, "O valor supera o saldo em aberto.");
    entry.settlements.push({ settlementId: randomUUID(), amountCents: body.amountCents, paidOn: body.paidOn, reference: body.reference ?? "", createdBy: actor.userId, createdAt: new Date().toISOString() });
    audit(db, actor, "Baixa financeira registrada", entry.saleId);
  } else if (command === "finance.reverse") {
    const payment = entry.settlements.find((item) => item.settlementId === body.settlementId);
    if (entry.status === "CANCELLED") throw new HttpError(409, "Lançamento cancelado possui obrigações de reembolso próprias; o histórico original é preservado.");
    if (!payment || payment.reversedAt || !body.reason) throw new HttpError(400, "Escolha uma baixa ativa e informe o motivo do estorno.");
    payment.reversedAt = new Date().toISOString(); payment.reversalReason = body.reason;
    audit(db, actor, "Baixa financeira estornada", entry.saleId);
  } else {
    if (!body.reason) throw new HttpError(400, "Informe o motivo do cancelamento.");
    if (entry.status === "CANCELLED") throw new HttpError(409, "Lançamento já cancelado.");
    if (paidAmount(entry) > 0) throw new HttpError(409, "Estorne as baixas antes de cancelar este lançamento, ou cancele a venda para gerar os reembolsos.");
    entry.status = "CANCELLED"; entry.cancellationReason = body.reason;
    audit(db, actor, "Lançamento financeiro cancelado", entry.saleId);
  }
  entry.version += 1;
  return { entryId: entry.entryId };
};

export const cancelSale = (db: OfficeDb, actor: CrmActor, input: unknown): Record<string, unknown> => {
  requireFinance(db, actor);
  const body = parse(z.strictObject({ saleId: id, version, reason: text(500).min(3) }), input);
  const sale = saleFor(db, actor, body.saleId);
  ensureVersion(sale.version, body.version);
  if (sale.status === "CANCELLED") throw new HttpError(409, "Venda já cancelada.");
  for (const entry of db.office.financialEntries.filter((item) => item.saleId === sale.saleId && item.status === "OPEN")) {
    const paid = paidAmount(entry);
    if (paid > 0) addFinancialEntry(db, { saleId: sale.saleId, ownerId: sale.ownerId, tripId: sale.tripId, direction: entry.direction === "RECEIVABLE" ? "PAYABLE" : "RECEIVABLE", category: "REFUND", title: `Reembolso · ${entry.title}`, counterparty: entry.counterparty, currency: entry.currency, amountCents: paid, dueDate: new Date().toLocaleDateString("en-CA", { timeZone: db.office.publishedSettings.timezone }) });
    entry.status = "CANCELLED"; entry.cancellationReason = body.reason; entry.version += 1;
  }
  sale.status = "CANCELLED"; sale.cancellationReason = body.reason; sale.version += 1;
  const trip = db.trips.find((item) => item.tripId === sale.tripId);
  if (trip) { trip.status = "CANCELLED"; trip.updatedAt = new Date().toISOString(); }
  for (const service of db.office.services.filter((item) => item.tripId === sale.tripId && item.status !== "CANCELLED")) { service.status = "CANCELLED"; service.version += 1; }
  const opportunity = db.crm.opportunities.find((item) => item.opportunityId === sale.opportunityId);
  if (opportunity) {
    opportunity.stage = "LOST"; opportunity.lossReason = `Venda cancelada: ${body.reason}`.slice(0, 300); opportunity.version += 1; opportunity.updatedAt = new Date().toISOString();
    crmEvent(db, actor, opportunity.opportunityId, `Venda cancelada. Motivo: ${body.reason}`);
  }
  for (const contract of db.office.contracts.filter((item) => item.saleId === sale.saleId && item.status !== "VOID")) { contract.status = "VOID"; contract.version += 1; }
  audit(db, actor, `Venda cancelada: ${body.reason}. Reembolsos registrados para acompanhamento.`, sale.saleId);
  return { saleId: sale.saleId };
};

import { HttpError } from "../shared/http.js";
import type { OfficeTrip } from "../contracts/office.js";
import type { CrmActor } from "../domain/crm.js";
import { audit, type OfficeDb } from "./common.js";

export function reconcileTripUpdate(db: OfficeDb, actor: CrmActor, previous: OfficeTrip | undefined, next: OfficeTrip) {
  if (next.sellerId && next.sellerId !== previous?.sellerId && !db.users.some((user) => user.userId === next.sellerId && user.active && user.role !== "CLIENT")) throw new HttpError(400, "Escolha um responsável ativo da equipe.");
  if (next.clientId && next.clientId !== previous?.clientId && !db.users.some((user) => user.userId === next.clientId && user.active && user.role === "CLIENT")) throw new HttpError(400, "Escolha um cliente ativo para a viagem.");
  if (!previous) return;
  const sales = db.office.sales.filter((sale) => sale.tripId === next.tripId);
  if (sales.some((sale) => sale.status === "CONFIRMED") && next.status === "CANCELLED") throw new HttpError(409, "Cancele a venda em Vendas para preservar as baixas e registrar os reembolsos da viagem.");
  if (sales.length && (next.clientId !== previous.clientId || next.buyerContactId !== previous.buyerContactId)) throw new HttpError(409, "A viagem possui uma venda. Preserve o comprador do fechamento ao editar seus dados.");
  if (sales.length && previous.status === "CANCELLED" && next.status !== "CANCELLED") throw new HttpError(409, "A venda desta viagem foi cancelada. Crie um novo fechamento para uma nova contratação.");
  const outOfPeriod = (date: string) => date < next.startDate || date > next.endDate;
  if (db.office.services.some((service) => service.tripId === next.tripId && service.status !== "CANCELLED" && (outOfPeriod(service.date) || (service.endDate && outOfPeriod(service.endDate))))) throw new HttpError(409, "O período deve incluir os serviços ativos da viagem. Ajuste os serviços antes de reduzir as datas.");
  const operation = db.office.operations.find((item) => item.tripId === next.tripId);
  if ([...(operation?.draftItinerary.days ?? []), ...(operation?.publishedItinerary?.days ?? [])].some((day) => outOfPeriod(day.date))) throw new HttpError(409, "O período deve incluir os dias dos roteiros salvos e publicados. Ajuste e publique o roteiro antes de reduzir as datas.");
  if (next.sellerId === previous.sellerId) return;
  if (actor.role !== "ADMIN" || !next.sellerId) throw new HttpError(403, "Somente administradores podem transferir a viagem para outro responsável ativo.");
  for (const sale of sales) { sale.ownerId = next.sellerId; sale.version += 1; }
  for (const entry of db.office.financialEntries.filter((item) => item.tripId === next.tripId)) { entry.ownerId = next.sellerId; entry.version += 1; }
  for (const item of db.office.postSaleCases.filter((item) => item.tripId === next.tripId)) { item.ownerId = next.sellerId; item.version += 1; }
  const opportunityIds = new Set(sales.map((sale) => sale.opportunityId));
  for (const item of db.crm.opportunities.filter((item) => item.tripId === next.tripId || opportunityIds.has(item.opportunityId))) { item.ownerId = next.sellerId; item.version += 1; item.updatedAt = next.updatedAt; }
  for (const item of db.office.checklists.filter((item) => item.tripId === next.tripId && item.assigneeId === previous.sellerId)) { item.assigneeId = next.sellerId; item.version += 1; }
  audit(db, actor, "Responsabilidade da viagem e dos registros vinculados transferida", next.tripId);
}

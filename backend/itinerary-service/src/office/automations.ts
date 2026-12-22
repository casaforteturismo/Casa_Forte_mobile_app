import { randomUUID } from "node:crypto";
import type { InboxNotification } from "../contracts/office.js";
import { addDays, todayIn, type OfficeDb } from "./common.js";
import { canReadDocument, zonedInstant } from "./operations.js";

const notify = (db: OfficeDb, fields: Omit<InboxNotification, "notificationId" | "createdAt">) => {
  if (!fields.userId || db.office.notifications.some((item) => item.userId === fields.userId && item.dedupeKey === fields.dedupeKey)) return;
  db.office.notifications.push({ ...fields, notificationId: randomUUID(), createdAt: new Date().toISOString() });
};
const clientsForTrip = (db: OfficeDb, tripId: string) => {
  const trip = db.trips.find((item) => item.tripId === tripId)!;
  const ids = new Set([trip.clientId, ...db.office.participants.filter((item) => item.tripId === tripId && item.active).map((item) => item.portalUserId)].filter(Boolean));
  return db.users.filter((user) => user.active && user.role === "CLIENT" && ids.has(user.userId));
};
export const runOfficeAutomations = (db: OfficeDb, now = new Date()) => {
  const before = db.office.notifications.length + db.office.postSaleCases.length;
  const settings = db.office.publishedSettings;
  const today = todayIn(settings.timezone, now);
  if (settings.taskReminders) for (const task of db.crm.tasks.filter((item) => item.status === "OPEN" && item.dueDate <= today)) {
    const opportunity = db.crm.opportunities.find((item) => item.opportunityId === task.opportunityId);
    if (opportunity) notify(db, { userId: opportunity.ownerId, tripId: opportunity.tripId, kind: "TASK", title: task.dueDate < today ? "Retorno vencido" : "Retorno de hoje", message: `${task.title} · ${opportunity.title}`, dedupeKey: `task:${task.taskId}:${task.version}:${today}` });
  }
  for (const trip of db.trips) {
    const clients = clientsForTrip(db, trip.tripId);
    if (settings.notifyClientOnTripChange) for (const user of clients) notify(db, { userId: user.userId, tripId: trip.tripId, kind: "TRIP", title: "Sua viagem foi atualizada", message: trip.title, dedupeKey: `trip:${trip.tripId}:${trip.updatedAt}` });
    if (settings.notifyClientOnDocument) for (const document of db.documents.filter((item) => item.tripId === trip.tripId && item.status === "AVAILABLE")) for (const user of clients.filter((user) => canReadDocument(db, user, document))) notify(db, { userId: user.userId, tripId: trip.tripId, kind: "DOCUMENT", title: "Documento disponível", message: document.fileName ?? "Um documento da sua viagem foi liberado.", dedupeKey: `document:${document.documentId}:${document.updatedAt}` });
    if (!["CONFIRMED", "IN_PROGRESS", "COMPLETED"].includes(trip.status)) continue;
    if (trip.endDate < today && addDays(trip.endDate, settings.postSaleDelayDays) <= today && !db.office.postSaleCases.some((item) => item.tripId === trip.tripId)) {
      const sale = db.office.sales.find((item) => item.tripId === trip.tripId);
      const ownerId = trip.sellerId || db.users.find((user) => user.active && user.role === "ADMIN")?.userId || "";
      const item = { caseId: randomUUID(), tripId: trip.tripId, ownerId, contactId: sale?.contactId ?? trip.buyerContactId ?? "", status: "OPEN" as const, subject: `Como foi sua viagem? ${trip.title}`, notes: "Atendimento criado automaticamente após o retorno.", nextContactDate: today, rating: null, feedback: "", version: 1, createdAt: now.toISOString() };
      db.office.postSaleCases.push(item);
      notify(db, { userId: ownerId, tripId: trip.tripId, kind: "POST_SALE", title: "Novo acompanhamento de pós-venda", message: trip.title, dedupeKey: `postsale:staff:${item.caseId}` });
      for (const user of clients) notify(db, { userId: user.userId, tripId: trip.tripId, kind: "POST_SALE", title: "Conte como foi sua viagem", message: settings.satisfactionIntroduction, dedupeKey: `postsale:client:${item.caseId}` });
    }
    if (settings.serviceReminders) for (const service of db.office.services.filter((item) => item.tripId === trip.tripId && item.status === "CONFIRMED" && item.time)) {
      let instant: number;
      try { instant = Date.parse(zonedInstant(service.date, service.time, service.timezone)); } catch { continue; }
      if (instant < now.getTime() || instant - now.getTime() > 24 * 3600000) continue;
      for (const user of clients) {
        if (service.participantIds.length && !db.office.participants.some((participant) => participant.active && participant.portalUserId === user.userId && service.participantIds.includes(participant.participantId))) continue;
        notify(db, { userId: user.userId, tripId: trip.tripId, kind: "SERVICE", title: "Próximo compromisso", message: `${service.title} · ${service.date.split("-").reverse().join("/")} às ${service.time} (${service.timezone})`, dedupeKey: `service:${service.serviceId}:${service.version}` });
      }
    }
  }
  return { changed: before !== db.office.notifications.length + db.office.postSaleCases.length, notifications: db.office.notifications.length, postSaleCases: db.office.postSaleCases.length };
};

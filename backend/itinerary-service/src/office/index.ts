import { z } from "zod";
import { HttpError } from "../shared/http.js";
import { assertCrmActor, createCrmContact, type CrmActor } from "../domain/crm.js";
import { audit, id, officeSnapshot, parse, requireAdmin, type OfficeDb } from "./common.js";
import { settingsCommand, updateContact } from "./settings.js";
import { catalogCommand } from "./catalog.js";
import { proposalCommand } from "./proposals.js";
import { cancelSale, financeCommand } from "./finance.js";
import { operationsCommand } from "./operations.js";
import { relationshipCommand } from "./relationship.js";
import { runOfficeAutomations } from "./automations.js";

export const applyOfficeCommand = (db: OfficeDb, actor: CrmActor, input: unknown) => {
  assertCrmActor(actor);
  const body = parse(z.strictObject({ command: z.string().min(1).max(80), payload: z.unknown() }), input);
  // Every command is applied to a private copy. Validation failures cannot leave partial changes.
  const next = structuredClone(db);
  let result: Record<string, unknown>;
  if (["settings.save", "settings.publish", "settings.restore"].includes(body.command)) result = settingsCommand(next, actor, body.command, body.payload);
  else if (body.command === "contact.create") {
    const contact = createCrmContact(next.crm, actor, next, body.payload);
    audit(next, actor, "Contato comercial criado", contact.contactId);
    result = { contactId: contact.contactId };
  }
  else if (body.command === "contact.update") result = updateContact(next, actor, body.payload);
  else if (["supplier.save", "library.save"].includes(body.command)) result = catalogCommand(next, actor, body.command, body.payload);
  else if (["proposal.save", "proposal.share", "proposal.accept", "proposal.convert"].includes(body.command)) result = proposalCommand(next, actor, body.command, body.payload);
  else if (body.command === "sale.cancel") result = cancelSale(next, actor, body.payload);
  else if (["finance.create", "finance.settle", "finance.reverse", "finance.cancel", "finance.split"].includes(body.command)) result = financeCommand(next, actor, body.command, body.payload);
  else if (["participant.save", "service.save", "checklist.save", "operation.save", "itinerary.save", "itinerary.publish", "document.audience"].includes(body.command)) result = operationsCommand(next, actor, body.command, body.payload);
  else if (["contract.create", "contract.share", "contract.acknowledge", "contract.void", "postsale.save", "postsale.share"].includes(body.command)) result = relationshipCommand(next, actor, body.command, body.payload);
  else if (body.command === "automations.run") { requireAdmin(actor); result = runOfficeAutomations(next); audit(next, actor, "Rotinas de acompanhamento executadas", "automations"); }
  else if (body.command === "notification.read") {
    const read = parse(z.strictObject({ notificationId: id.optional(), all: z.boolean().optional() }), body.payload);
    for (const notification of next.office.notifications.filter((item) => item.userId === actor.userId && (read.all || item.notificationId === read.notificationId))) notification.readAt ??= new Date().toISOString();
    result = {};
  } else throw new HttpError(404, "Operação não encontrada.");
  const snapshot = officeSnapshot(next, actor);
  db.office = next.office; db.crm = next.crm; db.trips = next.trips; db.documents = next.documents;
  return { snapshot, result };
};

import { randomUUID } from "node:crypto";
import { z } from "zod";
import { HttpError } from "../shared/http.js";
import type { CrmActor } from "../domain/crm.js";
import { audit, catalogAllowed, email, ensureVersion, id, parse, serviceKind, text, version, type OfficeDb } from "./common.js";

export const catalogCommand = (db: OfficeDb, actor: CrmActor, command: string, input: unknown): Record<string, unknown> => {
  if (!catalogAllowed(db, actor)) throw new HttpError(403, "Seu perfil não pode alterar fornecedores e biblioteca.");
  if (command === "supplier.save") {
    const body = parse(z.strictObject({ supplierId: id.optional(), version: version.optional(), name: text(160).min(2), kind: serviceKind, email, phone: text(30), destinations: z.array(text(180)).max(40), notes: text(4000), active: z.boolean() }), input);
    const existing = body.supplierId ? db.office.suppliers.find((item) => item.supplierId === body.supplierId) : undefined;
    if (body.supplierId && !existing) throw new HttpError(404, "Fornecedor não encontrado.");
    if (existing) ensureVersion(existing.version, body.version ?? 0);
    const next = { ...body, supplierId: existing?.supplierId ?? randomUUID(), version: (existing?.version ?? 0) + 1 };
    if (existing) Object.assign(existing, next); else db.office.suppliers.push(next);
    audit(db, actor, existing ? "Fornecedor atualizado" : "Fornecedor cadastrado", next.supplierId);
    return { supplierId: next.supplierId };
  }
  const body = parse(z.strictObject({ entryId: id.optional(), version: version.optional(), title: text(160).min(2), kind: z.enum(["DESTINATION", "HOTEL", "TOUR", "RESTAURANT", "ITINERARY", "TEXT", "CONTRACT"]), destination: text(180), content: text(30000).min(1), tags: z.array(text(40)).max(20), active: z.boolean() }), input);
  const existing = body.entryId ? db.office.library.find((item) => item.entryId === body.entryId) : undefined;
  if (body.entryId && !existing) throw new HttpError(404, "Conteúdo não encontrado.");
  if (existing) ensureVersion(existing.version, body.version ?? 0);
  const next = { ...body, entryId: existing?.entryId ?? randomUUID(), version: (existing?.version ?? 0) + 1 };
  if (existing) Object.assign(existing, next); else db.office.library.push(next);
  audit(db, actor, existing ? "Conteúdo da biblioteca atualizado" : "Conteúdo incluído na biblioteca", next.entryId);
  return { entryId: next.entryId };
};

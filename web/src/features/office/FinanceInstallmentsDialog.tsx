import { useState } from "react";
import type { FinancialEntry } from "../../services/generated/office";
import { CommercialDialog } from "../../pages/admin/CommercialForms";
import { useOffice } from "./OfficeProvider";
import { amount, Fields, message } from "./ui";
import { monthlyInstallments } from "./installments";

export function FinanceInstallmentsDialog({ entry, onClose }: { entry: FinancialEntry; onClose: () => void }) {
  const { command, busy } = useOffice();
  const [values, setValues] = useState<Record<string, string | boolean | string[]>>({ count: "3", firstDueDate: entry.dueDate });
  const [error, setError] = useState("");
  let installments: ReturnType<typeof monthlyInstallments> = [];
  let validation = "";
  try { installments = monthlyInstallments(entry.amountCents, Number(values.count), String(values.firstDueDate)); } catch (failure) { validation = message(failure); }
  return <CommercialDialog busy={busy} onClose={onClose} title="Parcelar lançamento"><form onSubmit={(event) => { event.preventDefault(); if (busy || !installments.length) return; setError(""); void command("finance.split", { entryId: entry.entryId, version: entry.version, installments }).then(onClose).catch((failure) => setError(message(failure))); }}><fieldset className="space-y-4" disabled={busy}><p className="rounded-xl bg-cream p-3 text-sm leading-6 text-muted">O lançamento original fica no histórico e é substituído por parcelas mensais que somam {amount(entry.amountCents, entry.currency)}. Diferenças de centavos são distribuídas nas primeiras parcelas.</p><Fields fields={[{ key: "count", label: "Quantidade de parcelas", type: "number", min: 2, max: 60, required: true }, { key: "firstDueDate", label: "Primeiro vencimento", type: "date", required: true }]} onChange={setValues} values={values} /><ol className="max-h-64 space-y-2 overflow-y-auto">{installments.map((item, index) => <li className="flex flex-wrap justify-between gap-2 rounded-xl border border-line p-3 text-sm" key={index}><span>Parcela {index + 1} · {item.dueDate.split("-").reverse().join("/")}</span><strong>{amount(item.amountCents, entry.currency)}</strong></li>)}</ol></fieldset>{error || validation ? <p className="mt-3 text-sm text-burgundy" role="alert">{error || validation}</p> : null}<footer className="mt-5 flex justify-end gap-3 border-t border-line pt-4"><button className="btn-secondary" disabled={busy} onClick={onClose} type="button">Cancelar</button><button className="btn-primary disabled:opacity-50" disabled={busy || !installments.length} type="submit">{busy ? "Salvando…" : "Confirmar parcelamento"}</button></footer></form></CommercialDialog>;
}

import { useId, useState, type ReactNode } from "react";
import { Plus, RefreshCw } from "lucide-react";
import { CommercialDialog } from "../../pages/admin/CommercialForms";
import { DateField } from "../../components/DateField";
import { TimeField } from "../../components/TimeField";
import { useOffice } from "./OfficeProvider";
import { readBudget } from "../../pages/admin/commercial";
import type { Currency } from "../../services/generated/office";

export const inputClass = "mt-1 block w-full min-w-0 rounded-xl border border-line bg-white px-3 py-2.5 text-sm font-semibold text-ink outline-none focus:border-burgundy/50 focus:ring-2 focus:ring-burgundy/10";
export const amount = (cents: number, currency: Currency = "BRL") => (cents / 100).toLocaleString("pt-BR", { style: "currency", currency });
export const moneyDraft = (cents = 0) => (cents / 100).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
export const moneyValue = (value: unknown) => readBudget(String(value ?? "")) ?? 0;
export const listValue = (value: unknown) => String(value ?? "").split(",").map((item) => item.trim()).filter(Boolean);
export const message = (error: unknown) => error instanceof Error ? error.message : "Não foi possível concluir a operação.";
export const statusLabels: Record<string, string> = { DRAFT: "Rascunho", SENT: "Compartilhada", ACCEPTED: "Aceita", DECLINED: "Recusada", CONFIRMED: "Confirmada", CANCELLED: "Cancelada", OPEN: "Em aberto", RESOLVED: "Resolvido", ACKNOWLEDGED: "Leitura confirmada", VOID: "Anulado", PENDING: "Pendente" };
export const serviceLabels = [{ value: "FLIGHT", label: "Aéreo" }, { value: "HOTEL", label: "Hospedagem" }, { value: "TRANSFER", label: "Transfer" }, { value: "INSURANCE", label: "Seguro" }, { value: "TOUR", label: "Passeio" }, { value: "TRAIN", label: "Trem" }, { value: "OTHER", label: "Outro" }];
export const currencyOptions = [{ value: "BRL", label: "Real (BRL)" }, { value: "USD", label: "Dólar (USD)" }, { value: "EUR", label: "Euro (EUR)" }];
export type FormValues = Record<string, string | boolean | string[]>;
export type FieldDefinition = { key: string; label: string; type?: "text" | "email" | "textarea" | "date" | "time" | "number" | "select" | "checkbox" | "multiselect" | "color"; required?: boolean; options?: Array<{ value: string; label: string }>; wide?: boolean; placeholder?: string; min?: number; max?: number; maxLength?: number };
export function Fields({ fields, values, onChange }: { fields: FieldDefinition[]; values: FormValues; onChange: (next: FormValues) => void }) {
  const prefix = useId();
  return <div className="grid min-w-0 gap-4 sm:grid-cols-2">{fields.map((field) => {
    const value = values[field.key]; const fieldId = `${prefix}-${field.key}`;
    const update = (next: string | boolean | string[]) => onChange({ ...values, [field.key]: next });
    const span = field.wide ? "sm:col-span-2" : "";
    if (field.type === "date") return <DateField className={span} key={field.key} label={field.label} onChange={update} required={field.required} value={String(value ?? "")} />;
    if (field.type === "time") return <TimeField className={span} key={field.key} label={field.label} onChange={update} value={String(value ?? "")} />;
    if (field.type === "checkbox") return <label className={`flex items-start gap-3 rounded-xl border border-line bg-cream p-3 text-sm font-semibold ${span}`} key={field.key}><input checked={Boolean(value)} className="mt-0.5 h-4 w-4 accent-burgundy" onChange={(event) => update(event.target.checked)} type="checkbox" /><span>{field.label}</span></label>;
    if (field.type === "multiselect") return <fieldset className={`min-w-0 rounded-xl border border-line p-3 ${span}`} key={field.key}><legend className="label-row px-1">{field.label}</legend><div className="grid max-h-44 gap-2 overflow-auto sm:grid-cols-2">{field.options?.map((option) => <label className="flex items-start gap-2 text-sm" key={option.value}><input checked={Array.isArray(value) && value.includes(option.value)} className="mt-1 accent-burgundy" onChange={(event) => update(event.target.checked ? [...(Array.isArray(value) ? value : []), option.value] : (Array.isArray(value) ? value : []).filter((item) => item !== option.value))} type="checkbox" />{option.label}</label>)}{!field.options?.length ? <p className="text-xs text-muted">Nenhuma opção cadastrada.</p> : null}</div></fieldset>;
    return <div className={`min-w-0 ${span}`} key={field.key}><label className="label-row" htmlFor={fieldId}>{field.label}</label>{field.type === "textarea" ? <textarea className={inputClass} id={fieldId} maxLength={field.maxLength ?? 12000} onChange={(event) => update(event.target.value)} placeholder={field.placeholder} required={field.required} rows={4} value={String(value ?? "")} /> : field.type === "select" ? <select className={inputClass} id={fieldId} onChange={(event) => update(event.target.value)} required={field.required} value={String(value ?? "")}>{field.options?.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}</select> : <input className={inputClass} id={fieldId} max={field.max} maxLength={field.maxLength ?? 300} min={field.min} onChange={(event) => update(event.target.value)} placeholder={field.placeholder} required={field.required} type={field.type ?? "text"} value={String(value ?? "")} />}</div>;
  })}</div>;
}
export function FormDialog({ title, initial, fields, onSave, onClose, children, submitLabel = "Salvar" }: { title: string; initial: FormValues; fields: FieldDefinition[]; onSave: (values: FormValues) => Promise<unknown>; onClose: () => void; children?: ReactNode; submitLabel?: string }) {
  const { busy } = useOffice();
  const [values, setValues] = useState(initial);
  const [error, setError] = useState("");
  return <CommercialDialog busy={busy} onClose={onClose} title={title}><form onSubmit={(event) => { event.preventDefault(); if (busy) return; setError(""); void onSave(values).then(onClose).catch((error) => setError(message(error))); }}><fieldset className="space-y-4" disabled={busy}>{children}<Fields fields={fields} onChange={setValues} values={values} /></fieldset>{error ? <p className="mt-4 rounded-xl bg-burgundy/5 p-3 text-sm font-semibold text-burgundy" role="alert">{error}</p> : null}<footer className="mt-5 flex justify-end gap-3 border-t border-line pt-4"><button className="btn-secondary" disabled={busy} onClick={onClose} type="button">Cancelar</button><button className="btn-primary disabled:opacity-50" disabled={busy} type="submit">{busy ? "Salvando…" : submitLabel}</button></footer></form></CommercialDialog>;
}
export function OfficeHeader({ title, description, action, actionLabel }: { title: string; description: string; action?: () => void; actionLabel?: string }) {
  const { loading, busy, reload } = useOffice();
  return <header className="flex flex-wrap items-end justify-between gap-4"><div><p className="text-xs font-extrabold uppercase tracking-wide text-muted">Gestão Casa Forte</p><h1 className="mt-1 text-3xl font-extrabold tracking-tight">{title}</h1><p className="mt-2 max-w-2xl text-sm leading-6 text-muted">{description}</p></div><div className="flex flex-wrap gap-2"><button aria-label={`Atualizar ${title.toLowerCase()}`} className="btn-secondary inline-flex items-center gap-2 px-3" disabled={busy || loading} onClick={() => void reload()} type="button"><RefreshCw aria-hidden="true" className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />Atualizar</button>{action ? <button className="btn-primary inline-flex items-center gap-2 disabled:opacity-50" disabled={busy || loading} onClick={action} type="button"><Plus aria-hidden="true" className="h-4 w-4" />{actionLabel ?? "Novo cadastro"}</button> : null}</div></header>;
}
export const Empty = ({ children }: { children: ReactNode }) => <p className="card p-8 text-center text-sm leading-6 text-muted">{children}</p>;
export const Badge = ({ status }: { status: string }) => <span className={`inline-block rounded-lg px-2 py-1 text-[11px] font-extrabold ${["ACCEPTED", "CONFIRMED", "ACKNOWLEDGED", "RESOLVED"].includes(status) ? "bg-pine/10 text-pine" : ["CANCELLED", "VOID", "DECLINED"].includes(status) ? "bg-burgundy/10 text-burgundy" : "bg-beige text-muted"}`}>{statusLabels[status] ?? status}</span>;
export function ShareDialog({ path, onClose }: { path: string; onClose: () => void }) {
  const [copied, setCopied] = useState(false);
  const url = new URL(path, window.location.origin).href;
  return <CommercialDialog busy={false} onClose={onClose} title="Link para compartilhar"><p className="mb-3 text-sm leading-6 text-muted">Este link dá acesso apenas ao documento selecionado. Uma nova versão da proposta substitui os links anteriores.</p><textarea aria-label="Link de compartilhamento" className={inputClass} readOnly rows={3} value={url} /><div className="mt-4 flex flex-wrap gap-3"><button className="btn-primary" onClick={() => { void navigator.clipboard.writeText(url).then(() => setCopied(true)).catch(() => setCopied(false)); }} type="button">{copied ? "Link copiado" : "Copiar link"}</button><a className="btn-secondary" href={url} rel="noreferrer" target="_blank">Visualizar</a></div></CommercialDialog>;
}

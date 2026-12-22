import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";
import type { CreateOpportunityInput, CrmOpportunity, CrmSnapshot, CrmStage, CrmTask, UpdateOpportunityInput } from "../../services/generated/crm";
import { CityAutocomplete } from "../../components/CityAutocomplete";
import { DateField } from "../../components/DateField";
import { useOffice } from "../../features/office/OfficeProvider";
import { closedStage, commercialFieldClass as fieldClass, localToday, readBudget, sources, stages } from "./commercial";

export function CommercialDialog({ title, busy, onClose, children }: { title: string; busy: boolean; onClose: () => void; children: ReactNode }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const id = useId();
  useEffect(() => {
    const element = dialog.current;
    element?.showModal();
    return () => element?.close();
  }, []);
  return createPortal(<dialog
    aria-labelledby={id}
    className="max-h-[calc(100dvh-2rem)] w-[calc(100%_-_2rem)] max-w-2xl overflow-hidden rounded-2xl border border-line bg-porcelain p-0 text-ink shadow-hero backdrop:bg-ink/40 backdrop:backdrop-blur-sm"
    onCancel={(event) => { event.preventDefault(); if (!busy) onClose(); }}
    ref={dialog}
  >
    <div className="flex max-h-[calc(100dvh-2rem)] flex-col">
      <header className="flex shrink-0 items-center justify-between gap-3 border-b border-line px-5 py-4">
        <h2 className="text-lg font-extrabold" id={id}>{title}</h2>
        <button aria-label="Fechar janela" className="rounded-lg p-2 text-muted hover:bg-beige disabled:opacity-50" disabled={busy} onClick={onClose} type="button"><X className="h-4 w-4" aria-hidden="true" /></button>
      </header>
      <div className="min-h-0 overflow-y-auto overscroll-contain p-5">{children}</div>
    </div>
  </dialog>, document.body);
}

const TextField = ({ label, name, value, required = false, type = "text", maxLength = 160, placeholder, suggestions = [] }: {
  label: string; name: string; value?: string; required?: boolean; type?: string; maxLength?: number; placeholder?: string; suggestions?: string[];
}) => { const id = useId(); return <label className="block min-w-0"><span className="label-row">{label}</span><input className={fieldClass} defaultValue={value} list={suggestions.length ? id : undefined} maxLength={maxLength} name={name} placeholder={placeholder} required={required} type={type} />{suggestions.length ? <datalist id={id}>{suggestions.map((value) => <option key={value} value={value} />)}</datalist> : null}</label>; };

export function OpportunityForm({ data, item, initialStage, initialClientId, initialContactId, actorId, saving, error, onClose, onSave }: {
  data: CrmSnapshot; item?: CrmOpportunity; initialStage?: CrmStage; initialClientId?: string; initialContactId?: string; actorId: string;
  saving: boolean; error: string; onClose: () => void;
  onSave: (input: CreateOpportunityInput | UpdateOpportunityInput) => Promise<void>;
}) {
  const existingContact = data.contacts.find((contact) => contact.contactId === item?.contactId);
  const initialClient = data.clients.find((client) => client.clientId === initialClientId);
  const [contactId, setContactId] = useState(initialContactId ?? "new");
  const [clientId, setClientId] = useState(initialClient?.clientId ?? "");
  const [name, setName] = useState(initialClient?.name ?? "");
  const [email, setEmail] = useState(initialClient?.email ?? "");
  const [phone, setPhone] = useState("");
  const [ownerId, setOwnerId] = useState(item?.ownerId ?? actorId);
  const [tripId, setTripId] = useState(item?.tripId ?? "");
  const [destination, setDestination] = useState(item?.destination ?? "");
  const [stage, setStage] = useState<CrmStage>(initialStage ?? item?.stage ?? "NEW");
  const [dueDate, setDueDate] = useState(localToday());
  const [localError, setLocalError] = useState("");
  const [notes, setNotes] = useState(item?.notes ?? "");
  const [scheduleReturn, setScheduleReturn] = useState(false);
  const options = useOffice().data?.commercialOptions;
  const linkedClientId = item ? existingContact?.clientId : contactId === "new" ? clientId : data.contacts.find((contact) => contact.contactId === contactId)?.clientId;
  const trips = data.trips.filter((trip) => !linkedClientId || trip.clientId === linkedClientId);

  return <form onSubmit={(event) => {
    event.preventDefault();
    if (saving) return;
    setLocalError("");
    const fields = new FormData(event.currentTarget);
    const text = (key: string) => String(fields.get(key) ?? "").trim();
    try {
      const common = {
        title: text("title"), destination, stage, ownerId, tripId,
        source: text("source") as CreateOpportunityInput["source"], budgetCents: readBudget(text("budget")),
        tags: text("tags").split(",").map((tag) => tag.trim()).filter(Boolean), notes: text("notes"), lossReason: stage === "LOST" ? text("lossReason") : "",
      };
      void onSave(item ? { ...common, version: item.version, ...(!closedStage(stage) && scheduleReturn ? { nextAction: { title: text("nextAction"), dueDate } } : {}) } : {
        ...common,
        ...(contactId === "new" ? { contact: { name, email, phone, ...(clientId ? { clientId } : {}) } } : { contactId }),
        ...(!closedStage(stage) ? { nextAction: { title: text("nextAction"), dueDate } } : {}),
      });
    } catch (error) { setLocalError(error instanceof Error ? error.message : "Confira os dados."); }
  }}>
    <fieldset className="space-y-5" disabled={saving}>
      {item ? <div className="rounded-xl border border-line bg-cream px-4 py-3"><p className="label-row">Contato vinculado</p><p className="mt-1 break-words text-sm font-extrabold">{existingContact?.name}</p></div> : <section className="space-y-3 rounded-xl border border-line bg-cream p-4">
        <h3 className="text-sm font-extrabold">Quem está planejando a viagem?</h3>
        <label className="block"><span className="label-row">Contato</span><select aria-label="Contato" className={fieldClass} onChange={(event) => { setContactId(event.target.value); setTripId(""); }} value={contactId}>
          <option value="new">Cadastrar novo interessado</option>
          {data.contacts.map((contact) => <option key={contact.contactId} value={contact.contactId}>{contact.name}{contact.email ? ` · ${contact.email}` : ""}</option>)}
        </select></label>
        {contactId === "new" ? <>
          <label className="block"><span className="label-row">Vincular a um cliente do portal (opcional)</span><select aria-label="Vincular a um cliente do portal (opcional)" className={fieldClass} onChange={(event) => {
            setClientId(event.target.value); setTripId("");
            const client = data.clients.find((client) => client.clientId === event.target.value);
            if (client) { setName(client.name); setEmail(client.email); }
          }} value={clientId}>
            <option value="">Interessado sem conta no aplicativo</option>
            {data.clients.map((client) => <option key={client.clientId} value={client.clientId}>{client.name}</option>)}
          </select></label>
          <label className="block"><span className="label-row">Nome do contato</span><input className={fieldClass} maxLength={160} minLength={2} onChange={(event) => setName(event.target.value)} required value={name} /></label>
          <div className="grid gap-3 sm:grid-cols-2">
            <label><span className="label-row">E-mail</span><input className={fieldClass} maxLength={254} onChange={(event) => setEmail(event.target.value)} type="email" value={email} /></label>
            <label><span className="label-row">Telefone / WhatsApp</span><input className={fieldClass} maxLength={30} onChange={(event) => setPhone(event.target.value)} placeholder="(81) 99999-9999" type="tel" value={phone} /></label>
          </div>
          <p className="text-xs leading-5 text-muted">O cadastro do interessado não cria um acesso nem envia convite para o aplicativo.</p>
        </> : null}
      </section>}
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="sm:col-span-2"><TextField label="Título da oportunidade" maxLength={160} name="title" placeholder="Ex.: Férias em Portugal com a família" required value={item?.title} /></div>
        <CityAutocomplete label="Destino de interesse" onChange={setDestination} placeholder="Ex.: Lisboa, Portugal" value={destination} />
        <TextField label="Orçamento estimado (R$)" maxLength={20} name="budget" placeholder="Ex.: 12.500,00" value={item?.budgetCents == null ? "" : (item.budgetCents / 100).toLocaleString("pt-BR", { minimumFractionDigits: 2 })} />
        <label><span className="label-row">Etapa do funil</span><select aria-label="Etapa do funil" className={fieldClass} onChange={(event) => setStage(event.target.value as CrmStage)} value={stage}>{stages.map((stage) => <option key={stage.value} value={stage.value}>{stage.label}</option>)}</select></label>
        <label><span className="label-row">Origem do contato</span><select aria-label="Origem do contato" className={fieldClass} defaultValue={item?.source ?? "WHATSAPP"} name="source">{sources.map((source) => <option key={source.value} value={source.value}>{source.label}</option>)}</select></label>
        <label><span className="label-row">Responsável</span><select aria-label="Responsável" className={fieldClass} onChange={(event) => setOwnerId(event.target.value)} value={ownerId}>{data.members.map((member) => <option key={member.userId} value={member.userId}>{member.name}</option>)}</select></label>
        <label><span className="label-row">Viagem vinculada (opcional)</span><select aria-label="Viagem vinculada (opcional)" className={fieldClass} onChange={(event) => setTripId(event.target.value)} value={tripId}><option value="">Sem viagem vinculada</option>{trips.map((trip) => <option key={trip.tripId} value={trip.tripId}>{trip.title}</option>)}</select></label>
        <div className="sm:col-span-2"><TextField label="Tags (separadas por vírgula)" maxLength={250} name="tags" placeholder="Ex.: família, férias, internacional" suggestions={options?.tags} value={item?.tags.join(", ")} /></div>
        {stage === "LOST" ? <div className="sm:col-span-2"><TextField label="Motivo da perda" maxLength={300} name="lossReason" required suggestions={options?.lossReasons} value={item?.lossReason} /></div> : null}
        {options?.textShortcuts.length ? <label className="sm:col-span-2"><span className="label-row">Inserir texto salvo</span><select className={fieldClass} onChange={(event) => { const text = options.textShortcuts.find((item) => item.title === event.target.value)?.content; if (text) setNotes((value) => [value, text].filter(Boolean).join("\n").slice(0, 4000)); }} value=""><option value="">Selecione um atalho de texto</option>{options.textShortcuts.map((item) => <option key={item.title} value={item.title}>{item.title}</option>)}</select></label> : null}
        <label className="sm:col-span-2"><span className="label-row">Observações internas</span><textarea className={fieldClass} maxLength={4000} name="notes" onChange={(event) => setNotes(event.target.value)} rows={3} value={notes} /></label>
      </div>
      {item && !closedStage(stage) ? <label className="flex items-center gap-2 text-sm font-semibold"><input checked={scheduleReturn} onChange={(event) => setScheduleReturn(event.target.checked)} type="checkbox" />Agendar próximo retorno ao salvar</label> : null}
      {!closedStage(stage) && (!item || scheduleReturn) ? <section className="rounded-xl border border-line bg-cream p-4">
        <h3 className="text-sm font-extrabold">Próxima ação</h3>
        <p className="mb-3 mt-1 text-xs text-muted">O retorno será criado na agenda de tarefas do responsável.</p>
        <div className="grid gap-3 sm:grid-cols-2"><TextField label="O que precisa ser feito?" name="nextAction" required value="Retornar ao cliente" /><DateField label="Data do retorno" onChange={setDueDate} required value={dueDate} /></div>
      </section> : null}
    </fieldset>
    {localError || error ? <p className="mt-4 rounded-xl bg-burgundy/5 p-3 text-sm font-semibold text-burgundy" role="alert">{localError || error}</p> : null}
    <footer className="mt-5 flex justify-end gap-3 border-t border-line pt-4"><button className="btn-secondary" disabled={saving} onClick={onClose} type="button">Cancelar</button><button className="btn-primary disabled:opacity-50" disabled={saving} type="submit">{saving ? "Salvando…" : item ? "Salvar alterações" : "Criar oportunidade"}</button></footer>
  </form>;
}

export function CommercialTaskForm({ task, opportunity, saving, error, onClose, onSave, completing = false }: {
  task?: CrmTask; opportunity: CrmOpportunity; saving: boolean; error: string; onClose: () => void; completing?: boolean;
  onSave: (input: { title: string; dueDate: string }) => Promise<void>;
}) {
  const [dueDate, setDueDate] = useState(completing ? localToday() : task?.dueDate ?? localToday());
  return <form onSubmit={(event) => {
    event.preventDefault();
    if (saving) return;
    const fields = new FormData(event.currentTarget);
    void onSave({ title: String(fields.get("title") ?? "").trim(), dueDate });
  }}>
    <p className="mb-4 rounded-xl border border-line bg-cream p-3 text-sm font-semibold">{opportunity.title}{completing ? ` · Concluir: ${task?.title}` : ""}</p>
    <fieldset className="grid gap-4 sm:grid-cols-2" disabled={saving}><TextField label={completing ? "Próxima ação" : "Tarefa"} name="title" required value={completing ? "Retornar ao cliente" : task?.title} /><DateField label={completing ? "Data do próximo retorno" : "Vencimento"} onChange={setDueDate} required value={dueDate} /></fieldset>
    {error ? <p className="mt-4 text-sm font-semibold text-burgundy" role="alert">{error}</p> : null}
    <footer className="mt-5 flex justify-end gap-3 border-t border-line pt-4"><button className="btn-secondary" disabled={saving} onClick={onClose} type="button">Cancelar</button><button className="btn-primary disabled:opacity-50" disabled={saving} type="submit">{saving ? "Salvando…" : completing ? "Concluir e agendar" : "Salvar tarefa"}</button></footer>
  </form>;
}

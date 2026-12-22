import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { ArrowUpRight, CalendarClock, Check, CheckCircle2, Circle, Columns3, List, MapPin, Plus, RefreshCw, Search, UserRound } from "lucide-react";
import { useAuth } from "../../App";
import { crmApi } from "../../services/crmApi";
import { PortalApiError } from "../../services/portalApi";
import type { CrmOpportunity, CrmSnapshot, CrmStage, CrmTask, CreateOpportunityInput, UpdateOpportunityInput } from "../../services/generated/crm";
import { formatDate } from "../../mock";
import { matchesCrmSearch } from "./crm";
import { budgetLabel, closedStage, localToday, matchesFollowUp, nextAction, sources, stages, taskOverdue, commercialFieldClass as fieldClass } from "./commercial";
import { CommercialDialog, CommercialTaskForm, OpportunityForm } from "./CommercialForms";

type Modal = { kind: "opportunity"; item?: CrmOpportunity; stage?: CrmStage } | { kind: "detail"; id: string } | { kind: "task"; opportunityId: string; task?: CrmTask; completing?: boolean };
const initialData: CrmSnapshot = { contacts: [], opportunities: [], tasks: [], events: [], members: [], clients: [], trips: [] };
const friendlyError = (error: unknown) => error instanceof Error ? error.message : "Não foi possível salvar. Tente novamente.";

export default function CommercialPage({ mode = "opportunities" }: { mode?: "opportunities" | "tasks" }) {
  const { auth } = useAuth();
  const [params] = useSearchParams();
  const clientFilter = params.get("clientId");
  const contactFilter = params.get("contactId");
  const [data, setData] = useState<CrmSnapshot>(initialData);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [formError, setFormError] = useState("");
  const [conflict, setConflict] = useState(false);
  const [notice, setNotice] = useState("");
  const [saving, setSaving] = useState(false);
  const saveLock = useRef(false);
  const requests = useRef(0);
  const [modal, setModal] = useState<Modal | null>(null);
  const [search, setSearch] = useState("");
  const [ownerFilter, setOwnerFilter] = useState("ALL");
  const [stageFilter, setStageFilter] = useState("ALL");
  const [taskFilter, setTaskFilter] = useState(() => ["TODAY", "OVERDUE", "DONE", "ALL"].includes(params.get("taskFilter") ?? "") ? params.get("taskFilter")! : "OPEN");
  const [followUpFilter, setFollowUpFilter] = useState(params.get("followUp") ?? "ALL");
  const [view, setView] = useState<"board" | "list">("board");
  const token = auth?.accessToken;

  const reload = useCallback(async () => {
    const current = ++requests.current;
    setLoading(true);
    setError("");
    try {
      if (!token) throw new Error("Entre novamente para acessar o CRM.");
      const next = await crmApi.snapshot(token);
      if (requests.current !== current) return false;
      setData(next);
      return true;
    } catch (error) {
      if (requests.current === current) setError(friendlyError(error));
      return false;
    } finally { if (requests.current === current) setLoading(false); }
  }, [token]);

  useEffect(() => { void reload(); return () => { requests.current += 1; }; }, [reload]);
  const open = (next: Modal) => { setFormError(""); setConflict(false); setModal(next); };
  const close = () => { if (!saveLock.current) { setModal(null); setFormError(""); } };
  const mutate = async (work: () => Promise<unknown>, message: string, closeModal = true) => {
    if (saveLock.current || !token) return;
    saveLock.current = true;
    setSaving(true);
    setFormError("");
    setConflict(false);
    setNotice("");
    try {
      await work();
      const refreshed = await reload();
      setNotice(refreshed ? message : `${message} Use Atualizar para recarregar os dados.`);
      if (closeModal) setModal(null);
    } catch (error) {
      if (error instanceof PortalApiError && error.status === 409) setConflict(true);
      if (modal) setFormError(friendlyError(error));
      else setError(friendlyError(error));
    } finally { saveLock.current = false; setSaving(false); }
  };
  const contacts = useMemo(() => new Map(data.contacts.map((contact) => [contact.contactId, contact])), [data.contacts]);
  const opportunities = useMemo(() => new Map(data.opportunities.map((item) => [item.opportunityId, item])), [data.opportunities]);
  const members = useMemo(() => new Map(data.members.map((member) => [member.userId, member.name])), [data.members]);
  const today = localToday();
  const matching = data.opportunities.filter((item) => {
    const contact = contacts.get(item.contactId);
    return (ownerFilter === "ALL" || item.ownerId === ownerFilter) && (stageFilter === "ALL" || item.stage === stageFilter)
      && (!clientFilter || contact?.clientId === clientFilter)
      && (!contactFilter || item.contactId === contactFilter)
      && matchesFollowUp(item, data.tasks, followUpFilter, today)
      && matchesCrmSearch(search, item.title, item.destination, contact?.name, contact?.email, contact?.phone, ...item.tags,
        ...(mode === "tasks" ? data.tasks.filter((task) => task.opportunityId === item.opportunityId).map((task) => task.title) : []));
  }).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  const matchingIds = new Set(matching.map((item) => item.opportunityId));
  const tasks = data.tasks.filter((task) => matchingIds.has(task.opportunityId) && (
    taskFilter === "ALL" || (taskFilter === "OVERDUE" ? taskOverdue(task, today)
      : taskFilter === "TODAY" ? task.status === "OPEN" && task.dueDate === today : task.status === taskFilter)
  )).sort((a, b) => a.dueDate.localeCompare(b.dueDate) || a.createdAt.localeCompare(b.createdAt));
  const disabled = saving || loading;
  const toggleTask = (task: CrmTask) => mutate(() => crmApi.updateTask(token!, task.taskId, { version: task.version, status: task.status === "DONE" ? "OPEN" : "DONE" }), task.status === "DONE" ? "Tarefa reaberta." : "Tarefa concluída.", false);
  const changeStage = (item: CrmOpportunity, stage: CrmStage) => {
    if (stage === item.stage) return;
    if (stage === "LOST") open({ kind: "opportunity", item, stage });
    else void mutate(() => crmApi.updateOpportunity(token!, item.opportunityId, { version: item.version, stage }), "Etapa atualizada.", false);
  };

  const renderTask = (task: CrmTask, detail = false) => {
    const opportunity = opportunities.get(task.opportunityId)!;
    const overdue = taskOverdue(task, today);
    return <div className={`flex items-start gap-3 rounded-xl border p-4 ${overdue ? "border-burgundy/20 bg-burgundy/5" : "border-line bg-white/70"}`} key={task.taskId}>
      <button aria-label={`${task.status === "DONE" ? "Reabrir" : "Concluir"} tarefa ${task.title}`} aria-pressed={task.status === "DONE"} className="mt-0.5 rounded-md text-burgundy disabled:opacity-40" disabled={disabled} onClick={() => void toggleTask(task)} type="button">{task.status === "DONE" ? <CheckCircle2 className="h-5 w-5" /> : <Circle className="h-5 w-5" />}</button>
      <div className="min-w-0 flex-1">
        <p className={`break-words text-sm font-extrabold ${task.status === "DONE" ? "text-muted line-through" : "text-ink"}`}>{task.title}</p>
        {!detail ? <button className="mt-1 text-left text-xs font-semibold text-burgundy hover:underline" onClick={() => open({ kind: "detail", id: task.opportunityId })} type="button">{opportunity.title} · {contacts.get(opportunity.contactId)?.name}</button> : null}
        <p className={`mt-1 text-xs ${overdue ? "font-bold text-burgundy" : "text-muted"}`}><time dateTime={task.dueDate}>{formatDate(task.dueDate)}</time>{overdue ? " · Vencida" : task.status === "OPEN" && task.dueDate === today ? " · Hoje" : task.status === "DONE" ? " · Concluída" : ""}{!detail ? ` · ${members.get(opportunity.ownerId) ?? "Equipe"}` : ""}</p>
      </div>
      <button aria-label={`Editar tarefa ${task.title}`} className="rounded-lg px-2 py-1 text-xs font-bold text-muted hover:bg-beige disabled:opacity-50" disabled={disabled} onClick={() => open({ kind: "task", opportunityId: task.opportunityId, task })} type="button">Editar</button>
      {task.status === "OPEN" ? <button aria-label={`Concluir e agendar retorno para ${task.title}`} className="rounded-lg px-2 py-1 text-xs font-bold text-burgundy disabled:opacity-50" disabled={disabled} onClick={() => open({ kind: "task", opportunityId: task.opportunityId, task, completing: true })} type="button">Concluir e agendar</button> : null}
    </div>;
  };

  const renderCard = (item: CrmOpportunity) => {
    const contact = contacts.get(item.contactId);
    const task = nextAction(data.tasks, item.opportunityId);
    return <article className="rounded-xl border border-line bg-white p-4 shadow-sm" key={item.opportunityId}>
      <button className="block w-full text-left" onClick={() => open({ kind: "detail", id: item.opportunityId })} type="button">
        <span className="block break-words text-sm font-extrabold leading-6 text-ink">{item.title}</span>
        <span className="mt-1 block break-words text-xs font-semibold text-muted">{contact?.name}</span>
      </button>
      {item.destination ? <p className="mt-3 flex items-start gap-1.5 text-xs text-muted"><MapPin aria-hidden="true" className="mt-0.5 h-3 w-3 shrink-0" />{item.destination}</p> : null}
      <p className="mt-2 text-sm font-extrabold text-burgundy">{budgetLabel(item.budgetCents)}</p>
      <p className="mt-2 flex items-center gap-1.5 text-xs text-muted"><UserRound aria-hidden="true" className="h-3 w-3" />{members.get(item.ownerId) ?? "Equipe"}</p>
      {item.tags.length ? <div className="mt-3 flex flex-wrap gap-1">{item.tags.map((tag) => <span className="rounded-md bg-beige px-2 py-1 text-[10px] font-bold text-muted" key={tag}>{tag}</span>)}</div> : null}
      <div className={`mt-3 rounded-lg px-2.5 py-2 text-xs ${task && taskOverdue(task, today) ? "bg-burgundy/5 text-burgundy" : "bg-cream text-muted"}`}>
        <p className="font-bold">{task ? `${formatDate(task.dueDate)}${taskOverdue(task, today) ? " · Vencida" : ""}` : closedStage(item.stage) ? "Atendimento encerrado" : "Sem próxima ação"}</p>
        {task ? <p className="mt-1 break-words">{task.title}</p> : null}
      </div>
      <div className="mt-3"><select aria-label={`Etapa de ${item.title}`} className="w-full rounded-lg border border-line bg-white px-2 py-2 text-xs font-bold text-ink outline-none focus:border-burgundy disabled:opacity-50" disabled={disabled} onChange={(event) => changeStage(item, event.target.value as CrmStage)} value={item.stage}>{stages.map((stage) => <option key={stage.value} value={stage.value}>{stage.label}</option>)}</select></div>
    </article>;
  };

  const detail = modal?.kind === "detail" ? opportunities.get(modal.id) : undefined;
  const detailContact = detail ? contacts.get(detail.contactId) : undefined;
  const taskOpportunity = modal?.kind === "task" ? opportunities.get(modal.opportunityId) : undefined;
  const stats = [
    { label: "Em atendimento", value: data.opportunities.filter((item) => !closedStage(item.stage)).length },
    { label: "Propostas enviadas", value: data.opportunities.filter((item) => item.stage === "PROPOSAL_SENT").length },
    { label: "Oportunidades ganhas", value: data.opportunities.filter((item) => item.stage === "WON").length },
    { label: "Tarefas vencidas", value: data.tasks.filter((task) => taskOverdue(task, today)).length },
  ];

  return <div className="min-w-0 space-y-5 p-4 lg:p-8">
    <header className="flex flex-wrap items-end justify-between gap-4">
      <div><p className="text-xs font-extrabold uppercase tracking-wider text-muted">CRM comercial</p><h1 className="mt-1 text-3xl font-extrabold tracking-tight">{mode === "tasks" ? "Tarefas" : "Relacionamento"}</h1><p className="mt-2 max-w-xl text-sm leading-6 text-muted">{mode === "tasks" ? "Organize os retornos e acompanhe o que precisa ser feito." : "Acompanhe cada oportunidade, do primeiro contato ao fechamento."}</p></div>
      <div className="flex flex-wrap gap-2"><button aria-label="Atualizar CRM" className="btn-secondary inline-flex items-center gap-2 px-3" disabled={disabled} onClick={() => void reload()} type="button"><RefreshCw aria-hidden="true" className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />Atualizar</button><button className="btn-primary inline-flex items-center gap-2 disabled:opacity-50" disabled={disabled || Boolean(error)} onClick={() => open({ kind: "opportunity" })} type="button"><Plus className="h-4 w-4" aria-hidden="true" />Nova oportunidade</button></div>
    </header>
    <dl className="grid grid-cols-2 gap-3 xl:grid-cols-4">{stats.map((stat) => <div className="card px-4 py-4" key={stat.label}><dt className="text-xs font-bold text-muted">{stat.label}</dt><dd className="mt-2 text-2xl font-extrabold text-burgundy">{loading || error ? "—" : stat.value}</dd></div>)}</dl>
    {notice ? <p className="flex items-start gap-2 rounded-xl border border-pine/20 bg-pine/5 p-3 text-sm font-semibold text-pine" role="status"><Check aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0" />{notice}</p> : null}
    {error ? <div className="flex flex-wrap items-center gap-3 rounded-xl border border-burgundy/20 bg-burgundy/5 p-4 text-sm font-semibold text-burgundy" role="alert"><p>{error}</p><button className="underline" disabled={disabled} onClick={() => void reload()} type="button">Tentar novamente</button></div> : null}
    <nav aria-label="Áreas do CRM" className="flex flex-wrap gap-2"><Link aria-current={mode === "opportunities" ? "page" : undefined} className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-bold ${mode === "opportunities" ? "bg-burgundy text-white" : "border border-line bg-white text-muted"}`} to="/admin/opportunities"><Columns3 className="h-4 w-4" aria-hidden="true" />Funil de oportunidades</Link><Link aria-current={mode === "tasks" ? "page" : undefined} className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-bold ${mode === "tasks" ? "bg-burgundy text-white" : "border border-line bg-white text-muted"}`} to="/admin/tasks"><CalendarClock className="h-4 w-4" aria-hidden="true" />Agenda de tarefas</Link></nav>
    <section aria-label="Filtros do CRM" className="card flex flex-wrap items-end gap-3 p-4">
      <label className="min-w-0 flex-1 basis-52"><span className="label-row">Buscar oportunidade ou contato</span><span className="relative block"><Search className="pointer-events-none absolute left-3 top-3.5 h-4 w-4 text-muted" aria-hidden="true" /><input className={`${fieldClass} pl-9`} onChange={(event) => setSearch(event.target.value)} placeholder="Nome, destino, telefone ou tag" type="search" value={search} /></span></label>
      <label className="min-w-0 flex-1 basis-40"><span className="label-row">Etapa</span><select aria-label="Etapa" className={fieldClass} onChange={(event) => setStageFilter(event.target.value)} value={stageFilter}><option value="ALL">Todas as etapas</option>{stages.map((stage) => <option key={stage.value} value={stage.value}>{stage.label}</option>)}</select></label>
      {mode === "opportunities" ? <label className="min-w-0 flex-1 basis-40"><span className="label-row">Acompanhamento</span><select aria-label="Acompanhamento" className={fieldClass} onChange={(event) => setFollowUpFilter(event.target.value)} value={followUpFilter}><option value="ALL">Todos os acompanhamentos</option><option value="TODAY">Retorno para hoje</option><option value="OVERDUE">Com retorno vencido</option><option value="NO_ACTION">Sem próxima ação</option></select></label> : null}
      {auth?.mode === "admin" ? <label className="min-w-0 flex-1 basis-40"><span className="label-row">Responsável</span><select aria-label="Responsável" className={fieldClass} onChange={(event) => setOwnerFilter(event.target.value)} value={ownerFilter}><option value="ALL">Toda a equipe</option>{data.members.map((member) => <option key={member.userId} value={member.userId}>{member.name}</option>)}</select></label> : null}
      {mode === "tasks" ? <label className="min-w-0 flex-1 basis-40"><span className="label-row">Situação da tarefa</span><select aria-label="Situação da tarefa" className={fieldClass} onChange={(event) => setTaskFilter(event.target.value)} value={taskFilter}>{[{ value: "OPEN", label: "Em aberto" }, { value: "TODAY", label: "Para hoje" }, { value: "OVERDUE", label: "Vencidas" }, { value: "DONE", label: "Concluídas" }, { value: "ALL", label: "Todas as tarefas" }].map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}</select></label> : <div aria-label="Visualização do funil" className="flex rounded-xl border border-line bg-white p-1" role="group">{[{ value: "board", label: "Quadro", icon: Columns3 }, { value: "list", label: "Lista", icon: List }].map(({ value, label, icon: Icon }) => <button aria-pressed={view === value} className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-bold ${view === value ? "bg-beige text-burgundy" : "text-muted"}`} key={value} onClick={() => setView(value as "board" | "list")} type="button"><Icon className="h-4 w-4" aria-hidden="true" />{label}</button>)}</div>}
      {clientFilter ? <p className="w-full text-xs font-bold text-burgundy">Mostrando oportunidades deste cliente. <Link className="underline" to={mode === "tasks" ? "/admin/tasks" : "/admin/opportunities"}>Ver toda a carteira</Link></p> : null}
      {contactFilter ? <p className="w-full text-xs font-bold text-burgundy">Relacionamento de {contacts.get(contactFilter)?.name ?? "contato indisponível"}. <Link className="underline" to="/admin/opportunities">Ver toda a carteira</Link></p> : null}
    </section>
    {loading && !data.opportunities.length ? <p className="card p-8 text-center text-sm text-muted" role="status">Carregando sua carteira…</p> : !error && !data.opportunities.length ? <section className="card px-6 py-12 text-center"><Columns3 aria-hidden="true" className="mx-auto h-9 w-9 text-burgundy/50" /><h2 className="mt-4 text-xl font-extrabold">Seu próximo atendimento começa aqui</h2><p className="mx-auto mt-2 max-w-lg text-sm leading-6 text-muted">Cadastre um interessado, defina a próxima ação e acompanhe a oportunidade até o fechamento.</p><button className="btn-primary mt-5" disabled={disabled} onClick={() => open({ kind: "opportunity" })} type="button">Criar primeira oportunidade</button></section> : mode === "tasks" ? <section aria-label="Lista de tarefas" className="space-y-3">{tasks.length ? tasks.map((task) => renderTask(task)) : <p className="card p-8 text-center text-sm text-muted">Nenhuma tarefa encontrada com estes filtros.</p>}</section> : !matching.length ? <p className="card p-8 text-center text-sm text-muted">Nenhuma oportunidade encontrada com estes filtros.</p> : view === "list" ? <section aria-label="Lista de oportunidades" className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">{matching.map(renderCard)}</section> : <section aria-label="Quadro de oportunidades" className="flex items-start gap-4 overflow-x-auto overscroll-x-contain pb-4" tabIndex={0}>
      {stages.filter((stage) => stageFilter === "ALL" || stage.value === stageFilter).map((stage) => {
        const items = matching.filter((item) => item.stage === stage.value);
        return <section aria-label={stage.label} className="w-72 shrink-0 rounded-2xl border border-line bg-cream p-3" key={stage.value}>
          <header className="mb-3 flex items-center justify-between gap-2"><h2 className={`rounded-lg px-2 py-1.5 text-xs font-extrabold ${stage.color}`}>{stage.label}</h2><span className="rounded-lg bg-white px-2 py-1 text-xs font-extrabold text-muted">{items.length}</span></header>
          <div className="space-y-3">{items.length ? items.map(renderCard) : <p className="rounded-xl border border-dashed border-line px-3 py-7 text-center text-xs text-muted">Nenhuma oportunidade nesta etapa.</p>}</div>
        </section>;
      })}
    </section>}

    {modal ? <CommercialDialog busy={saving} onClose={close} title={modal.kind === "opportunity" ? modal.item ? "Editar oportunidade" : "Nova oportunidade" : modal.kind === "task" ? modal.task ? "Editar tarefa" : "Nova tarefa" : "Detalhes da oportunidade"}>
      {conflict ? <div className="mb-4 rounded-xl border border-burgundy/20 bg-burgundy/5 p-3 text-sm"><p>Confira a versão atual antes de continuar. Sua edição ainda está aberta.</p><button className="mt-2 font-bold text-burgundy underline" disabled={disabled} onClick={() => void reload().then((loaded) => { if (loaded) { setModal(null); setConflict(false); setFormError(""); setNotice("Dados atualizados. Abra o registro para editar a versão mais recente."); } })} type="button">Descartar edição e atualizar CRM</button></div> : null}
      {modal.kind === "opportunity" ? <OpportunityForm actorId={auth?.clientId ?? ""} data={data} error={formError} initialClientId={clientFilter ?? undefined} initialContactId={contactFilter ?? undefined} initialStage={modal.stage} item={modal.item} key={modal.item?.opportunityId ?? "new"} onClose={close} onSave={(input) => mutate(() => modal.item ? crmApi.updateOpportunity(token!, modal.item.opportunityId, input as UpdateOpportunityInput) : crmApi.createOpportunity(token!, input as CreateOpportunityInput), modal.item ? "Oportunidade atualizada." : "Oportunidade criada com sucesso.")} saving={saving} /> : null}
      {modal.kind === "task" && taskOpportunity ? <CommercialTaskForm completing={modal.completing} error={formError} key={`${modal.task?.taskId ?? modal.opportunityId}:${modal.completing ?? false}`} onClose={close} onSave={(input) => mutate(() => modal.task ? crmApi.updateTask(token!, modal.task.taskId, { ...(modal.completing ? { status: "DONE", nextAction: input } : input), version: modal.task.version }) : crmApi.createTask(token!, { ...input, opportunityId: modal.opportunityId }), modal.completing ? "Tarefa concluída e próximo retorno agendado." : "Tarefa salva.")} opportunity={taskOpportunity} saving={saving} task={modal.task} /> : null}
      {detail && detailContact ? <div className="space-y-5">
        <section className="rounded-xl border border-line bg-cream p-4"><p className="text-lg font-extrabold">{detail.title}</p><p className="mt-1 text-sm font-semibold text-muted">{detailContact.name}</p><p className="mt-3 text-sm font-extrabold text-burgundy">{budgetLabel(detail.budgetCents)}</p><div className="mt-3 flex flex-wrap gap-2"><button className="btn-secondary px-3 py-2 text-xs" disabled={disabled} onClick={() => open({ kind: "opportunity", item: detail })} type="button">Editar oportunidade</button><Link className="btn-secondary px-3 py-2 text-xs" to={`/admin/proposals?new=1&opportunityId=${encodeURIComponent(detail.opportunityId)}`}>Preparar proposta</Link><button className="btn-primary px-3 py-2 text-xs" disabled={disabled} onClick={() => open({ kind: "task", opportunityId: detail.opportunityId })} type="button">Adicionar tarefa</button></div></section>
        <dl className="grid gap-4 text-sm sm:grid-cols-2">{[{ label: "Etapa", value: stages.find((stage) => stage.value === detail.stage)?.label }, { label: "Responsável", value: members.get(detail.ownerId) }, { label: "Destino", value: detail.destination || "A definir" }, { label: "Origem", value: sources.find((source) => source.value === detail.source)?.label }].map((field) => <div key={field.label}><dt className="label-row">{field.label}</dt><dd className="mt-1 font-semibold">{field.value}</dd></div>)}
          {detailContact.email ? <div><dt className="label-row">E-mail</dt><dd className="mt-1 break-all"><a className="text-burgundy underline" href={`mailto:${detailContact.email}`}>{detailContact.email}</a></dd></div> : null}
          {detailContact.phone ? <div><dt className="label-row">Telefone</dt><dd className="mt-1"><a className="text-burgundy underline" href={`tel:${detailContact.phone.replace(/[^\d+]/g, "")}`}>{detailContact.phone}</a></dd></div> : null}
        </dl>
        {detail.notes ? <div><h3 className="label-row">Observações internas</h3><p className="mt-2 whitespace-pre-wrap break-words text-sm leading-6 text-muted">{detail.notes}</p></div> : null}
        {detail.lossReason ? <p className="rounded-xl bg-burgundy/5 p-3 text-sm text-burgundy"><strong>Motivo da perda:</strong> {detail.lossReason}</p> : null}
        {detail.tripId || (detailContact.clientId && auth?.mode === "admin") ? <div className="flex flex-wrap gap-3">{detail.tripId ? <Link className="inline-flex items-center gap-1 text-sm font-bold text-burgundy underline" to={`/admin/trips?edit=${encodeURIComponent(detail.tripId)}`}>Abrir viagem <ArrowUpRight className="h-4 w-4" /></Link> : null}{detailContact.clientId && auth?.mode === "admin" ? <Link className="text-sm font-bold text-burgundy underline" to={`/admin/clients/${encodeURIComponent(detailContact.clientId)}`}>Ficha do cliente</Link> : null}</div> : null}
        <section><h3 className="mb-3 text-sm font-extrabold">Tarefas do atendimento</h3><div className="space-y-2">{data.tasks.filter((task) => task.opportunityId === detail.opportunityId).sort((a, b) => a.dueDate.localeCompare(b.dueDate)).map((task) => renderTask(task, true))}</div></section>
        <section className="border-t border-line pt-4"><h3 className="mb-3 text-sm font-extrabold">Histórico</h3><ol className="space-y-3">{data.events.filter((event) => event.opportunityId === detail.opportunityId).sort((a, b) => b.createdAt.localeCompare(a.createdAt)).map((event) => <li className="border-l-2 border-gold/40 pl-3" key={event.eventId}><p className="break-words text-sm leading-5">{event.message}</p><p className="mt-1 text-xs text-muted">{event.actorName} · {new Date(event.createdAt).toLocaleString("pt-BR")}</p></li>)}</ol></section>
        {formError ? <p className="text-sm text-burgundy" role="alert">{formError}</p> : null}
      </div> : null}
    </CommercialDialog> : null}
  </div>;
}

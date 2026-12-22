import { Link } from "react-router-dom";
import { useOffice } from "./OfficeProvider";
import { awaitingAcceptance, localToday, matchesFollowUp } from "../../pages/admin/commercial";

export function WorkOverview() {
  const { data, loading, error, reload } = useOffice();
  const today = localToday();
  const tasks = data?.crm.tasks ?? [];
  const cards = [
    { label: "Retornos de hoje", value: tasks.filter((task) => task.status === "OPEN" && task.dueDate === today).length, path: "/admin/tasks?taskFilter=TODAY" },
    { label: "Tarefas vencidas", value: tasks.filter((task) => task.status === "OPEN" && task.dueDate < today).length, path: "/admin/tasks?taskFilter=OVERDUE" },
    { label: "Sem próxima ação", value: data?.crm.opportunities.filter((item) => matchesFollowUp(item, tasks, "NO_ACTION", today)).length ?? 0, path: "/admin/opportunities?followUp=NO_ACTION" },
    { label: "Propostas aguardando aceite", value: data?.proposals.filter((proposal) => awaitingAcceptance(proposal, today)).length ?? 0, path: "/admin/proposals?status=PENDING" },
  ];
  return <section aria-label="Trabalho de hoje" className="mb-6 space-y-3">
    <h2 className="text-lg font-extrabold">Acompanhamento comercial</h2>
    {error ? <div className="rounded-xl border border-burgundy/20 bg-burgundy/5 p-3 text-sm text-burgundy" role="alert"><p>{error}</p><button className="mt-2 font-bold underline" disabled={loading} onClick={() => void reload()} type="button">Atualizar acompanhamento</button></div> : null}
    <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">{cards.map((card) => <div className="card" key={card.label}><Link className="block rounded-2xl p-4 hover:bg-beige/50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-burgundy" to={card.path}><dt className="text-xs font-bold text-muted">{card.label}</dt><dd className="mt-2 text-2xl font-extrabold text-burgundy">{loading || error || !data ? "—" : card.value}</dd><p className="mt-2 text-xs font-bold text-burgundy">Abrir registros</p></Link></div>)}</dl>
  </section>;
}

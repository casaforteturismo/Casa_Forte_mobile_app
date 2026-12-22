import type { CrmOpportunity, CrmStage, CrmSource, CrmTask } from "../../services/generated/crm";

export const stages: Array<{ value: CrmStage; label: string; color: string }> = [
  { value: "NEW", label: "Novo contato", color: "bg-stone-100 text-stone-700" },
  { value: "QUALIFIED", label: "Qualificação", color: "bg-blue-50 text-blue-800" },
  { value: "PREPARING", label: "Preparando proposta", color: "bg-amber-50 text-amber-900" },
  { value: "PROPOSAL_SENT", label: "Proposta enviada", color: "bg-violet-50 text-violet-800" },
  { value: "NEGOTIATION", label: "Negociação", color: "bg-orange-50 text-orange-800" },
  { value: "WON", label: "Ganha", color: "bg-emerald-50 text-emerald-800" },
  { value: "LOST", label: "Perdida", color: "bg-red-50 text-red-800" },
];
export const sources: Array<{ value: CrmSource; label: string }> = [
  { value: "WHATSAPP", label: "WhatsApp" }, { value: "INSTAGRAM", label: "Instagram" },
  { value: "REFERRAL", label: "Indicação" }, { value: "WEBSITE", label: "Site" },
  { value: "RETURNING", label: "Cliente recorrente" }, { value: "OTHER", label: "Outro" },
];
export const closedStage = (stage: CrmStage) => stage === "WON" || stage === "LOST";
export const localToday = () => {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
};
export const taskOverdue = (task: CrmTask, today = localToday()) => task.status === "OPEN" && task.dueDate < today;
export const nextAction = (tasks: CrmTask[], opportunityId: string) => tasks.filter((task) => task.opportunityId === opportunityId && task.status === "OPEN").sort((a, b) => a.dueDate.localeCompare(b.dueDate) || a.createdAt.localeCompare(b.createdAt))[0];
export type FollowUpFilter = "ALL" | "TODAY" | "OVERDUE" | "NO_ACTION";
export const matchesFollowUp = (opportunity: Pick<CrmOpportunity, "opportunityId" | "stage">, tasks: CrmTask[], filter: string, today = localToday()) => {
  const open = tasks.filter((task) => task.opportunityId === opportunity.opportunityId && task.status === "OPEN");
  if (filter === "NO_ACTION") return !closedStage(opportunity.stage) && !open.length;
  if (filter === "TODAY") return open.some((task) => task.dueDate === today);
  if (filter === "OVERDUE") return open.some((task) => task.dueDate < today);
  return true;
};
export const upcomingTrips = <T extends { startDate: string; status: string }>(trips: T[], today = localToday()) => trips
  .filter((trip) => trip.startDate >= today && ["DRAFT", "CONFIRMED", "BLOCKED"].includes(trip.status))
  .sort((a, b) => a.startDate.localeCompare(b.startDate));
export const awaitingAcceptance = (proposal: { revisions: Array<{ status: string; validUntil: string }> }, today = localToday()) => {
  const current = proposal.revisions.at(-1);
  return current?.status === "SENT" && current.validUntil >= today;
};
export const budgetLabel = (cents: number | null) => cents === null ? "Orçamento não informado" : (cents / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
export const readBudget = (text: string) => {
  if (!text.trim()) return null;
  if (!/^(?:\d+|\d{1,3}(?:\.\d{3})+)(?:,\d{1,2})?$/.test(text.trim())) throw new Error("Informe o orçamento em reais, por exemplo: 12.500,00.");
  const [integer, decimals = ""] = text.trim().replace(/\./g, "").split(",");
  const cents = Number(integer) * 100 + Number(decimals.padEnd(2, "0"));
  if (!Number.isSafeInteger(cents) || cents > 1_000_000_000_00) throw new Error("O orçamento ultrapassa o limite permitido.");
  return cents;
};
export const commercialFieldClass = "mt-1 block w-full min-w-0 rounded-xl border border-line bg-white px-3 py-2.5 text-sm font-semibold text-ink outline-none focus:border-burgundy/50 focus:ring-2 focus:ring-burgundy/10";

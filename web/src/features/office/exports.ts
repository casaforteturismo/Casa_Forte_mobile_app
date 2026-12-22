import type { ProposalRevision, PublishedAgency } from "../../services/generated/office";
import { amount } from "./ui";

const escape = (value: string) => value.replace(/[&<>"']/g, (character) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[character]!));
export const printDocument = (title: string, sections: Array<{ title: string; text: string }>, agency: PublishedAgency) => {
  const target = window.open("", "_blank", "width=1000,height=800");
  if (!target) throw new Error("Permita a abertura da janela para imprimir ou salvar como PDF.");
  target.opener = null;
  target.document.write(`<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>${escape(title)}</title><style>body{font-family:Arial,sans-serif;color:#281312;max-width:800px;margin:40px auto;padding:0 24px;line-height:1.6}header{border-bottom:3px solid ${agency.primaryColor};padding-bottom:20px}h1{font-size:26px}h2{font-size:16px;color:${agency.primaryColor};margin-top:28px}section p{white-space:pre-wrap}footer{border-top:1px solid #ddd;margin-top:36px;font-size:12px;color:#666}@page{margin:18mm}@media print{body{margin:0;padding:0}h2{break-after:avoid}section{break-inside:auto}}</style></head><body><header><strong>${escape(agency.companyName)}</strong><h1>${escape(title)}</h1></header>${sections.map((section) => `<section><h2>${escape(section.title)}</h2><p>${escape(section.text)}</p></section>`).join("")}<footer>${escape([agency.supportEmail, agency.supportPhone].filter(Boolean).join(" · "))}</footer></body></html>`);
  target.document.close();
  target.setTimeout(() => { target.focus(); target.print(); }, 250);
};
export const printProposal = (revision: ProposalRevision, agency: PublishedAgency) => printDocument(revision.title, [
  { title: `Versão ${revision.number} · ${revision.destination}`, text: `${revision.startDate.split("-").reverse().join("/")} a ${revision.endDate.split("-").reverse().join("/")}\n${revision.introduction}` },
  ...revision.items.map((item) => ({ title: item.title, text: `${item.description}\nQuantidade: ${item.quantity}\nValor: ${amount(item.quantity * item.unitPriceCents, revision.currency)}` })),
  { title: "Total da proposta", text: `${amount(revision.totalCents, revision.currency)}${revision.discountCents ? `\nDesconto: ${amount(revision.discountCents, revision.currency)}` : ""}\nValidade: ${revision.validUntil.split("-").reverse().join("/")}` },
  { title: "Inclusões", text: revision.inclusions }, { title: "Exclusões", text: revision.exclusions }, { title: "Condições", text: revision.terms },
], agency);
export const csvCell = (value: string | number) => {
  const text = String(value);
  const safe = typeof value === "string" && /^[\s]*[=+\-@\t\r]/.test(text) ? `'${text}` : text;
  return `"${safe.replace(/"/g, '""')}"`;
};
export const downloadCsv = (name: string, rows: Array<Array<string | number>>) => {
  const blob = new Blob(["\uFEFF", rows.map((row) => row.map(csvCell).join(";")).join("\r\n")], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a"); anchor.href = url; anchor.download = `${name}.csv`; anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
};

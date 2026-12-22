export function monthlyInstallments(totalCents: number, count: number, firstDueDate: string) {
  if (!Number.isSafeInteger(totalCents) || !Number.isInteger(count) || count < 2 || count > 60 || totalCents < count) throw new Error("Escolha de 2 a 60 parcelas, com pelo menos um centavo por parcela.");
  const first = new Date(`${firstDueDate}T12:00:00Z`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(firstDueDate) || Number.isNaN(first.getTime()) || first.toISOString().slice(0, 10) !== firstDueDate) throw new Error("Informe o primeiro vencimento.");
  const base = Math.floor(totalCents / count);
  return Array.from({ length: count }, (_, index) => {
    const month = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + index, 1, 12));
    const lastDay = new Date(Date.UTC(month.getUTCFullYear(), month.getUTCMonth() + 1, 0, 12)).getUTCDate();
    month.setUTCDate(Math.min(first.getUTCDate(), lastDay));
    return { amountCents: base + Number(index < totalCents % count), dueDate: month.toISOString().slice(0, 10) };
  });
}

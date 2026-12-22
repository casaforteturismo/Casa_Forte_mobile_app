import { describe, expect, it } from "vitest";
import { monthlyInstallments } from "../src/features/office/installments";

describe("parcelamento mensal", () => {
  it("preserva os centavos e ajusta o vencimento em meses mais curtos sem acumular o ajuste", () => {
    expect(monthlyInstallments(10000, 3, "2027-01-31")).toEqual([{ amountCents: 3334, dueDate: "2027-01-31" }, { amountCents: 3333, dueDate: "2027-02-28" }, { amountCents: 3333, dueDate: "2027-03-31" }]);
    expect(monthlyInstallments(20, 2, "2028-01-31")[1].dueDate).toBe("2028-02-29");
  });
  it("rejeita parcelas vazias, quantidades fracionadas e datas inexistentes", () => {
    expect(() => monthlyInstallments(2, 3, "2027-01-01")).toThrow();
    expect(() => monthlyInstallments(100, 2.5, "2027-01-01")).toThrow();
    expect(() => monthlyInstallments(100, 2, "2027-02-30")).toThrow();
  });
});

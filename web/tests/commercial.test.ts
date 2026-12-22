import { describe, expect, it } from "vitest";
import { awaitingAcceptance, budgetLabel, matchesFollowUp, nextAction, readBudget, taskOverdue, upcomingTrips } from "../src/pages/admin/commercial";
import type { CrmTask } from "../src/services/generated/crm";

const task = (changes: Partial<CrmTask> = {}): CrmTask => ({ taskId: "task", opportunityId: "opportunity", title: "Retornar", dueDate: "2027-01-10", status: "OPEN", version: 1, createdAt: "2026-12-18", updatedAt: "2026-12-18", ...changes });

describe("commercial display rules", () => {
  it("counts only the latest sent proposal revision within its validity as awaiting acceptance", () => {
    expect(awaitingAcceptance({ revisions: [{ status: "SENT", validUntil: "2027-01-10" }] }, "2027-01-10")).toBe(true);
    expect(awaitingAcceptance({ revisions: [{ status: "SENT", validUntil: "2027-01-09" }] }, "2027-01-10")).toBe(false);
    expect(awaitingAcceptance({ revisions: [{ status: "ACCEPTED", validUntil: "2027-01-11" }] }, "2027-01-10")).toBe(false);
    expect(awaitingAcceptance({ revisions: [{ status: "SENT", validUntil: "2027-01-11" }, { status: "DRAFT", validUntil: "2027-01-11" }] }, "2027-01-10")).toBe(false);
  });
  it("finds open opportunities without returns without including closed or unrelated activities", () => {
    const item = { opportunityId: "opportunity", stage: "QUALIFIED" as const };
    expect(matchesFollowUp(item, [], "NO_ACTION")).toBe(true);
    expect(matchesFollowUp(item, [task({ status: "DONE" })], "NO_ACTION")).toBe(true);
    expect(matchesFollowUp(item, [task()], "NO_ACTION")).toBe(false);
    expect(matchesFollowUp({ ...item, stage: "LOST" }, [], "NO_ACTION")).toBe(false);
    expect(matchesFollowUp(item, [task({ opportunityId: "other" })], "TODAY", "2027-01-10")).toBe(false);
    expect(matchesFollowUp(item, [task()], "TODAY", "2027-01-10")).toBe(true);
    expect(matchesFollowUp(item, [task()], "OVERDUE", "2027-01-11")).toBe(true);
    expect(matchesFollowUp(item, [task({ status: "DONE" })], "OVERDUE", "2027-01-11")).toBe(false);
  });

  it("shows future operational trips in order and keeps completed and cancelled trips out of upcoming departures", () => {
    const trips = [
      { startDate: "2027-02-01", status: "CONFIRMED" },
      { startDate: "2026-01-01", status: "CONFIRMED" },
      { startDate: "2027-01-10", status: "DRAFT" },
      { startDate: "2027-01-20", status: "COMPLETED" },
      { startDate: "2027-01-15", status: "CANCELLED" },
    ];
    expect(upcomingTrips(trips, "2027-01-10")).toEqual([trips[2], trips[0]]);
    expect(trips[0].startDate).toBe("2027-02-01");
  });

  it.each([["", null], ["0", 0], ["12.500,50", 1250050], ["12500,5", 1250050], ["0,29", 29]])("reads Brazilian currency without floating point rounding: %s", (input, expected) => {
    expect(readBudget(input as string)).toBe(expected);
  });
  it.each(["-10", "12,555", "12.5", "1e5", "abc", "1,234.56", "1000000001"])("rejects ambiguous or invalid budget %s", (input) => expect(() => readBudget(input)).toThrow());
  it("does not treat missing budgets as zero", () => {
    expect(budgetLabel(null)).toBe("Orçamento não informado");
    expect(budgetLabel(0)).toContain("0,00");
  });
  it("uses calendar dates for deadlines and ignores completed tasks", () => {
    expect(taskOverdue(task(), "2027-01-11")).toBe(true);
    expect(taskOverdue(task(), "2027-01-10")).toBe(false);
    expect(taskOverdue(task({ status: "DONE" }), "2027-01-11")).toBe(false);
    expect(nextAction([task({ status: "DONE", dueDate: "2027-01-01" }), task({ opportunityId: "other", dueDate: "2027-01-02" }), task(), task({ taskId: "earlier", dueDate: "2027-01-05" })], "opportunity")?.taskId).toBe("earlier");
  });
});

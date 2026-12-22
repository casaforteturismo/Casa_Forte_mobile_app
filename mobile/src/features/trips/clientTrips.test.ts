import { describe, expect, it } from "vitest";
import { getClientTripMoment, getClientTrips, isClientTripHistory } from "./clientTrips";
import type { Trip } from "./types";

const now = new Date(2026, 11, 19, 23, 30);
const trip = (tripId: string, status: Trip["status"], startDate?: string, endDate?: string): Trip =>
  ({ tripId, status, startDate, endDate, clientId: "client" });

describe("client trip selection", () => {
  it("prioritizes the current trip, then the nearest confirmed trip, and keeps history last", () => {
    const trips = [trip("past", "CONFIRMED", "2026-11-10"), trip("later", "CONFIRMED", "2027-02-10"), trip("draft", "DRAFT"), trip("cancelled", "CANCELLED"), trip("next", "CONFIRMED", "2026-12-22"), trip("current", "IN_PROGRESS", "2026-12-16")];
    expect(getClientTrips(trips, now).map((item) => item.tripId)).toEqual(["current", "next", "later", "draft", "past"]);
    expect(trips[0].tripId).toBe("past");
  });

  it("keeps a confirmed trip spanning today ahead of future departures", () => {
    expect(getClientTrips([trip("next", "CONFIRMED", "2026-12-22"), trip("ongoing", "CONFIRMED", "2026-12-18", "2026-12-21")], now)[0].tripId).toBe("ongoing");
  });

  it("orders completed history newest first and puts missing dates last", () => {
    expect(getClientTrips([trip("old", "COMPLETED", "2025-01-01"), trip("undated", "COMPLETED"), trip("recent", "COMPLETED", "2026-12-01")], now).map((item) => item.tripId)).toEqual(["recent", "old", "undated"]);
    expect(getClientTrips([], now)).toEqual([]);
  });
});

describe("client trip countdown", () => {
  it("distinguishes an ongoing confirmed trip from a past trip", () => {
    const ongoing = trip("ongoing", "CONFIRMED", "2026-12-18", "2026-12-21");
    const past = trip("past", "CONFIRMED", "2026-12-10", "2026-12-18");
    expect(getClientTripMoment(ongoing, now)).toBe("Aproveite sua viagem");
    expect(getClientTripMoment(past, now)).toBe("Boas lembranças da sua viagem");
    expect(isClientTripHistory(ongoing, now)).toBe(false);
    expect(isClientTripHistory(past, now)).toBe(true);
  });

  it("uses calendar days even late at night", () => {
    expect(getClientTripMoment(trip("today", "CONFIRMED", "2026-12-19"), now)).toBe("Sua viagem começa hoje");
    expect(getClientTripMoment(trip("tomorrow", "CONFIRMED", "2026-12-20"), now)).toBe("Sua viagem começa amanhã");
    expect(getClientTripMoment(trip("future", "CONFIRMED", "2027-01-01"), now)).toBe("Faltam 13 dias para sua viagem");
  });

  it("does not announce a departure for drafts, finished trips or invalid dates", () => {
    expect(getClientTripMoment(trip("draft", "DRAFT", "2026-12-20"), now)).toBe("Sua viagem está em preparação");
    expect(getClientTripMoment(trip("done", "COMPLETED"), now)).toBe("Boas lembranças da sua viagem");
    expect(getClientTripMoment(trip("invalid", "CONFIRMED", "2026-02-30"), now)).toBe("Data de início a confirmar");
    expect(getClientTripMoment(trip("missing", "CONFIRMED"), now)).toBe("Data de início a confirmar");
  });
});

describe("client trip history", () => {
  it("preserves current trips and handles missing and invalid dates", () => {
    expect(isClientTripHistory(trip("current", "IN_PROGRESS", "2026-11-01", "2026-11-10"), now)).toBe(false);
    expect(isClientTripHistory(trip("done", "COMPLETED"), now)).toBe(true);
    expect(isClientTripHistory(trip("undated", "DRAFT"), now)).toBe(false);
    expect(isClientTripHistory(trip("invalid", "CONFIRMED", "2026-02-30"), now)).toBe(false);
    expect(isClientTripHistory(trip("today", "CONFIRMED", "2026-12-19", "2026-12-19"), now)).toBe(false);
  });
});

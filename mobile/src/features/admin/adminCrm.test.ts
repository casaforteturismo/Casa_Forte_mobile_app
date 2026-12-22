import { describe, expect, it } from "vitest";
import type { Trip } from "@features/trips/types";
import { formatDateInput, getUpcomingTrips, matchesSearch, parseTripDateInput } from "./adminCrm";

describe("CRM search", () => {
  it("matches words across fields regardless of case, accents and spacing", () => {
    expect(matchesSearch("  JOAO   lisboa ", "João Nunes", "Lisboa, Portugal")).toBe(true);
    expect(matchesSearch("joao recife", "João Nunes", "Lisboa, Portugal")).toBe(false);
  });
});

describe("CRM travel dates", () => {
  it("formats typed dates and existing ISO dates for the same editor", () => {
    expect(formatDateInput("0512")).toBe("05/12");
    expect(formatDateInput("05122026")).toBe("05/12/2026");
    expect(formatDateInput("2026-12-05")).toBe("05/12/2026");
  });

  it("converts full calendar dates to the API format", () => {
    expect(parseTripDateInput("29/02/2028")).toBe("2028-02-29");
    expect(parseTripDateInput("29/02/2026")).toBeUndefined();
    expect(parseTripDateInput("31/04/2026")).toBeUndefined();
    expect(parseTripDateInput("31/12")).toBeUndefined();
  });

  it("shows departures starting today or later in chronological order", () => {
    const trip = (tripId: string, status: Trip["status"], startDate?: string): Trip => ({
      clientId: "client-1",
      tripId,
      status,
      startDate
    });
    const trips = [
      trip("next", "DRAFT", "2026-12-20"),
      trip("cancelled", "CANCELLED", "2026-12-18"),
      trip("prior", "CONFIRMED", "2026-12-16"),
      trip("today", "CONFIRMED", "2026-12-17"),
      trip("undated", "DRAFT")
    ];
    expect(getUpcomingTrips(trips, new Date(2026, 11, 17, 12)).map(({ tripId }) => tripId)).toEqual(["today", "next"]);
  });
});

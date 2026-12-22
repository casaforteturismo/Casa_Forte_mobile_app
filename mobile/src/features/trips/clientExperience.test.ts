import { describe, expect, it } from "vitest";
import { availableTripDocuments, formatTravelDate, getTripBoardingPreview, getTripSummary, goBackClient, initialNavigation, navigateClient, selectClientTrip } from "./clientExperience";
import type { Trip } from "./types";
import type { TravelDocument } from "@features/documents/types";
import type { TravelerExperience } from "./officeContract";

const trip: Trip = { tripId: "current", clientId: "client", status: "IN_PROGRESS", destination: "Lisboa" };

describe("client navigation", () => {
  it("returns through services and details to the originating list", () => {
    let state = navigateClient(initialNavigation, "trips");
    state = navigateClient(state, "details");
    state = navigateClient(state, "service");
    state = navigateClient(state, "support");
    expect(state.tab).toBe("trips");
    state = goBackClient(state);
    expect(state.page).toBe("service");
    state = goBackClient(state);
    expect(state.page).toBe("details");
    expect(goBackClient(state).page).toBe("trips");
  });

  it("clears the detail stack when switching main tabs and does not duplicate a page", () => {
    const details = navigateClient(initialNavigation, "details");
    expect(navigateClient(details, "details")).toBe(details);
    const documents = navigateClient(details, "documents");
    expect(documents.history).toEqual([]);
    expect(goBackClient(documents)).toEqual(initialNavigation);
  });
});

describe("trip context", () => {
  const history: Trip = { ...trip, tripId: "history", status: "COMPLETED" };
  const cancelled: Trip = { ...trip, tripId: "cancelled", status: "CANCELLED" };
  it("keeps an explicit selection and recovers when the selected trip disappears", () => {
    expect(selectClientTrip([history, trip], "history")?.tripId).toBe("history");
    expect(selectClientTrip([history, trip], "removed")?.tripId).toBe("current");
    expect(selectClientTrip([cancelled, trip], "cancelled")?.tripId).toBe("current");
    expect(selectClientTrip([])).toBeNull();
  });

  it("only exposes available documents belonging to the selected trip", () => {
    const document = { documentId: "one", tripId: "current", status: "AVAILABLE" } as TravelDocument;
    expect(availableTripDocuments([document, { ...document, tripId: "other" }, { ...document, status: "ARCHIVED" }, { ...document, status: "PENDING_UPLOAD" }], "current")).toEqual([document]);
  });
});

describe("travel presentation", () => {
  it("does not use a departure time as boarding or mix dates across midnight", () => {
    const flight: Trip = { ...trip, boardingDate: "2026-12-20", flightSegments: [{ departureDate: "2026-12-21", departureTime: "00:30" }] };
    expect(getTripBoardingPreview(flight)).toEqual({ label: "Partida", time: "00:30", date: "2026-12-21" });
    expect(getTripBoardingPreview({ ...flight, boardingTime: "23:50" })).toEqual({ label: "Embarque", time: "23:50", date: "2026-12-20" });
    expect(getTripBoardingPreview({ ...flight, boardingDate: undefined, boardingTime: "23:50" }).date).toBeUndefined();
  });

  it("prioritizes the hotel while traveling and does not announce a past departure in history", () => {
    expect(getTripSummary({ ...trip, hotelName: "Hotel Lisboa" }, null).service).toBe("hotel");
    expect(getTripSummary({ ...trip, status: "COMPLETED", boardingTime: "12:30" }, null).value).toBe("Viagem realizada");
  });

  it("does not show an old hotel when the published reservation was cancelled", () => {
    const experience = { services: [{ kind: "HOTEL", title: "Reserva cancelada", status: "CANCELLED" }] } as TravelerExperience;
    expect(getTripSummary({ ...trip, hotelName: "Hotel antigo" }, experience).service).toBe("destinations");
  });

  it("offers the itinerary rather than a past boarding time while traveling without a hotel", () => {
    expect(getTripSummary({ ...trip, boardingDate: "2026-01-01", boardingTime: "12:00" }, null).value).toBe("Roteiro e lugares");
  });

  it("validates calendar dates and gives a clear fallback", () => {
    expect(formatTravelDate("2026-02-30")).toBe("A confirmar");
    expect(formatTravelDate("not-a-date")).toBe("A confirmar");
    expect(formatTravelDate("2026-12-21")).toBe("21/12/2026");
  });
});

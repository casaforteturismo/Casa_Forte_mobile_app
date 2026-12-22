import { describe, expect, it } from "vitest";
import { getServiceSections, getVisibleServiceSections } from "./tripServices";
import type { Trip } from "./types";
import type { TravelerExperience } from "./officeContract";

const trip: Trip = { tripId: "one", clientId: "client", status: "CONFIRMED" };
const experience = (kind: "HOTEL" | "FLIGHT", status = "CONFIRMED") => ({ services: [{ kind, status }] }) as TravelerExperience;

describe("traveler service information", () => {
  it("does not invent reservations when the trip has no service data", () => {
    expect(Object.values(getVisibleServiceSections(trip, null)).every((section) => section.rows.length === 0)).toBe(true);
  });

  it("retains all flight segments, baggage and boarding information", () => {
    const result = getServiceSections({ ...trip, boardingDate: "2026-12-21", boardingTime: "21:50", carryOnBaggage: "10 kg", flightLocator: "ABC123", flightSegments: [
      { origin: "Fortaleza", destination: "Lisboa", departureDate: "2026-12-21", departureTime: "22:30", arrivalDate: "2026-12-22", arrivalTime: "09:30" },
      { origin: "Lisboa", destination: "Paris", departureDate: "2026-12-22", departureTime: "12:30" }
    ] }).air.rows;
    expect(result).toContainEqual({ label: "Trecho 1", value: "Fortaleza → Lisboa" });
    expect(result).toContainEqual({ label: "Trecho 2", value: "Lisboa → Paris" });
    expect(result).toContainEqual({ label: "Partida", value: "21/12/2026 · 22:30" });
    expect(result).toContainEqual({ label: "Bagagem de mão", value: "10 kg" });
    expect(result).toContainEqual({ label: "Dia do embarque", value: "21/12/2026" });
    expect(result).toContainEqual({ label: "Hora do embarque", value: "21:50" });
  });

  it("uses the published reservation while preserving complementary room information", () => {
    const source = { ...trip, hotelName: "Old hotel", hotelReservationCode: "OLD", roomNumber: "202", hotelRoomType: "Duplo" };
    const result = getVisibleServiceSections(source, experience("HOTEL")).hotel;
    expect(result.title).toBe("Dados adicionais · Hotel");
    expect(result.rows).toEqual([{ label: "Tipo de quarto", value: "Duplo" }, { label: "Quarto", value: "202" }]);
    expect(getVisibleServiceSections(source, null).hotel.rows).toContainEqual({ label: "Hotel", value: "Old hotel" });
  });

  it("does not resurrect an outdated flight reservation when the published one is cancelled", () => {
    const result = getVisibleServiceSections({ ...trip, flightLocator: "OUTDATED", seat: "12A", checkedBaggage: "23 kg" }, experience("FLIGHT", "CANCELLED")).air;
    expect(result.rows.some((row) => row.value === "OUTDATED")).toBe(false);
    expect(result.rows).toContainEqual({ label: "Assento", value: "12A" });
    expect(result.rows).toContainEqual({ label: "Bagagem despachada", value: "23 kg" });
  });
});

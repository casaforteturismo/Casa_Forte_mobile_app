import type { TravelDocument } from "@features/documents/types";
import type { Trip } from "./types";
import type { ServiceKind, TravelerExperience } from "./officeContract";
import { getClientTrips, isClientTripHistory } from "./clientTrips";

export type ClientTab = "home" | "trips" | "documents" | "profile";
export type ClientPage = ClientTab | "details" | "service" | "support" | "destinations";
export type NavigationState = { page: ClientPage; tab: ClientTab; history: ClientPage[] };
export const initialNavigation: NavigationState = { page: "home", tab: "home", history: [] };
const tabs: ClientPage[] = ["home", "trips", "documents", "profile"];

export function navigateClient(state: NavigationState, page: ClientPage): NavigationState {
  if (tabs.includes(page)) return { page, tab: page as ClientTab, history: [] };
  if (page === state.page) return state;
  return { ...state, page, history: [...state.history, state.page] };
}

export function goBackClient(state: NavigationState): NavigationState {
  if (!state.history.length) return initialNavigation;
  return { ...state, page: state.history[state.history.length - 1], history: state.history.slice(0, -1) };
}

export function selectClientTrip(trips: Trip[], currentId?: string | null): Trip | null {
  const visible = getClientTrips(trips);
  return visible.find((trip) => trip.tripId === currentId) ?? visible[0] ?? null;
}

export function availableTripDocuments(documents: TravelDocument[], tripId: string): TravelDocument[] {
  return documents.filter((document) => document.tripId === tripId && document.status === "AVAILABLE");
}

export function formatTravelDate(value?: string, fallback = "A confirmar", short = false): string {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return fallback;
  const [year, month, day] = value.split("-").map(Number);
  const date = new Date(year, month - 1, day);
  if (date.getFullYear() !== year || date.getMonth() !== month - 1 || date.getDate() !== day) return fallback;
  return new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: short ? "short" : "2-digit", ...(short ? {} : { year: "numeric" }) }).format(date);
}

export function getTripBoardingPreview(trip: Trip) {
  const departure = trip.flightSegments?.find((segment) => segment.departureTime || segment.departureDate);
  if (trip.boardingTime || !departure?.departureTime) {
    return { label: "Embarque", time: trip.boardingTime || "A confirmar", date: trip.boardingDate };
  }
  return { label: "Partida", time: departure.departureTime, date: departure.departureDate };
}

export const serviceKindByKey: Record<string, ServiceKind> = { air: "FLIGHT", hotel: "HOTEL", transfer: "TRANSFER", insurance: "INSURANCE" };

export function publishedServices(experience: TravelerExperience | null, kind?: ServiceKind) {
  return experience?.services.filter((service) => !kind || service.kind === kind) ?? [];
}

export function getTripSummary(trip: Trip, experience: TravelerExperience | null) {
  if (isClientTripHistory(trip)) return { label: "Sua experiência", value: "Viagem realizada", caption: "Reveja o roteiro e suas reservas", service: "destinations" };
  if (trip.status === "IN_PROGRESS") {
    const hotels = publishedServices(experience, "HOTEL");
    const hotelName = hotels.length ? hotels.find((service) => service.status !== "CANCELLED")?.title : trip.hotelName;
    if (hotelName) return { label: "Sua hospedagem", value: hotelName, caption: "Reserva e informações do hotel", service: "hotel" };
    return { label: "Sua programação", value: "Roteiro e lugares", caption: "Consulte os detalhes da viagem", service: "destinations" };
  }
  const boarding = getTripBoardingPreview(trip);
  return { label: boarding.label, value: boarding.time, caption: formatTravelDate(boarding.date), service: "air" };
}

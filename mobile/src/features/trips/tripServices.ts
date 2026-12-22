import type { Trip } from "./types";
import type { TravelerExperience } from "./officeContract";
import { formatTravelDate as formatDate, publishedServices, serviceKindByKey } from "./clientExperience";

export type DetailSection = { title: string; rows: Array<{ label: string; value: string }> };

type DetailRow = DetailSection["rows"][number];

const addDetailRow = (rows: DetailRow[], label: string, value?: string) => {
  const text = value?.trim();
  if (text) rows.push({ label, value: text });
};

const formatSummaryDate = (value?: string) => value ? formatDate(value, "") : undefined;

const formatSummaryDateTime = (date?: string, time?: string) =>
  [formatSummaryDate(date), time?.trim()].filter(Boolean).join(" · ") || undefined;

export const getServiceSections = (trip: Trip): Record<string, DetailSection> => {
  const airRows: DetailRow[] = [];
  const flightSegments = trip.flightSegments?.filter((segment) =>
    Object.values(segment).some((value) => typeof value === "string" && value.trim())
  ) ?? [];

  if (flightSegments.length > 0) {
    flightSegments.forEach((segment, index) => {
      const route = [segment.origin?.trim(), segment.destination?.trim()]
        .filter(Boolean)
        .join(" → ");
      addDetailRow(airRows, `Trecho ${index + 1}`, route);
      addDetailRow(airRows, "Companhia", segment.airline);
      addDetailRow(airRows, "Número do voo", segment.flightNumber);
      addDetailRow(airRows, "Partida", formatSummaryDateTime(segment.departureDate, segment.departureTime));
      addDetailRow(airRows, "Chegada", formatSummaryDateTime(segment.arrivalDate, segment.arrivalTime));
      addDetailRow(airRows, "Terminal de embarque", segment.departureTerminal);
      addDetailRow(airRows, "Terminal de chegada", segment.arrivalTerminal);
    });
  } else {
    addDetailRow(airRows, "Aeroporto", trip.airportName);
    addDetailRow(airRows, "Companhia", trip.airline);
    addDetailRow(airRows, "Número do voo", trip.flightNumber);
  }

  addDetailRow(airRows, "Dia do embarque", formatSummaryDate(trip.boardingDate));
  addDetailRow(airRows, "Hora do embarque", trip.boardingTime);
  addDetailRow(airRows, "Localizador", trip.flightLocator);
  addDetailRow(airRows, "Bagagem de mão", trip.carryOnBaggage);
  addDetailRow(airRows, "Bagagem despachada", trip.checkedBaggage);
  addDetailRow(airRows, "Assento", trip.seat);
  addDetailRow(airRows, "Portão de embarque", trip.boardingGate);
  addDetailRow(airRows, "Status do voo", trip.flightStatus);

  const hotelRows: DetailRow[] = [];
  addDetailRow(hotelRows, "Hotel", trip.hotelName);
  addDetailRow(hotelRows, "Endereço", trip.hotelAddress);
  addDetailRow(hotelRows, "Check-in", formatSummaryDateTime(trip.checkInDate, trip.checkInTime));
  addDetailRow(hotelRows, "Check-out", formatSummaryDateTime(trip.checkOutDate, trip.checkOutTime));
  addDetailRow(hotelRows, "Localizador da reserva", trip.hotelReservationCode);
  addDetailRow(hotelRows, "Tipo de quarto", trip.hotelRoomType);
  addDetailRow(hotelRows, "Quantidade de quartos", trip.hotelRoomCount);
  addDetailRow(hotelRows, "Contato do hotel", trip.hotelPhone);
  addDetailRow(hotelRows, "Quarto", trip.roomNumber);
  addDetailRow(hotelRows, "Andar", trip.floor);

  const transferRows: DetailRow[] = [];
  addDetailRow(transferRows, "Prestador", trip.transferProvider);
  addDetailRow(transferRows, "Data", formatSummaryDate(trip.transferDate));
  addDetailRow(transferRows, "Horário", trip.transferTime);
  addDetailRow(transferRows, "Origem", trip.transferPickupLocation);
  addDetailRow(transferRows, "Destino", trip.transferDropoffLocation);
  addDetailRow(transferRows, "Contato", trip.transferContact);
  addDetailRow(transferRows, "Reserva", trip.transferReference);

  const insuranceRows: DetailRow[] = [];
  addDetailRow(insuranceRows, "Seguradora", trip.insuranceProvider);
  addDetailRow(insuranceRows, "Plano", trip.insurancePlan);
  addDetailRow(insuranceRows, "Início da vigência", formatSummaryDate(trip.insuranceStartDate));
  addDetailRow(insuranceRows, "Fim da vigência", formatSummaryDate(trip.insuranceEndDate));
  addDetailRow(insuranceRows, "Coberturas principais", trip.insuranceCoverageSummary);
  addDetailRow(insuranceRows, "Assistência emergencial", trip.insuranceEmergencyPhone);

  return {
    air: { title: "Aéreo", rows: airRows },
    hotel: { title: "Hotel", rows: hotelRows },
    transfer: { title: "Transfer", rows: transferRows },
    insurance: { title: "Seguro viagem", rows: insuranceRows }
  };
};

export const getVisibleServiceSections = (trip: Trip, experience: TravelerExperience | null) => {
  const sections = getServiceSections(trip);
  const supplemental: Record<string, string[]> = {
    air: ["Dia do embarque", "Hora do embarque", "Bagagem de mão", "Bagagem despachada", "Assento", "Portão de embarque"],
    hotel: ["Tipo de quarto", "Quantidade de quartos", "Contato do hotel", "Quarto", "Andar"],
    transfer: ["Contato"], insurance: ["Coberturas principais", "Assistência emergencial"]
  };
  return Object.fromEntries(Object.entries(sections).map(([key, section]) => {
    if (!publishedServices(experience, serviceKindByKey[key]).length) return [key, section];
    return [key, { title: "Dados adicionais · " + section.title, rows: section.rows.filter((row) => supplemental[key]?.includes(row.label)) }];
  })) as Record<string, DetailSection>;
};

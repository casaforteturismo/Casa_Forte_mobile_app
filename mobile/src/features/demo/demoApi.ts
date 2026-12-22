import { AxiosError, AxiosHeaders, type AxiosAdapter } from "axios";
import type { TravelDocument } from "@features/documents/types";
import type { BookingService, PublishedAgency, TravelerExperience } from "@features/trips/officeContract";
import type { Trip } from "@features/trips/types";

const date = (offset: number) => {
  const day = new Date();
  day.setDate(day.getDate() + offset);
  return `${day.getFullYear()}-${String(day.getMonth() + 1).padStart(2, "0")}-${String(day.getDate()).padStart(2, "0")}`;
};
const timestamp = new Date().toISOString();
const client = { clientId: "demo-client", clientName: "Marina · Teste" };
export const demoTrips: Trip[] = [
  {
    ...client, tripId: "demo-lisboa", title: "Uma semana em Lisboa", origin: "Fortaleza", destination: "Lisboa, Portugal",
    status: "IN_PROGRESS", startDate: date(-1), endDate: date(6), destinationImageKey: "lisbon",
    airline: "Companhia de demonstração", flightNumber: "TEST 101", flightLocator: "TESTE01",
    boardingDate: date(-1), boardingTime: "22:30", airportName: "Aeroporto de Fortaleza",
    carryOnBaggage: "1 mala de até 10 kg", checkedBaggage: "1 mala de até 23 kg", seat: "12A",
    hotelName: "Hotel de demonstração Lisboa", hotelAddress: "Centro de Lisboa, Portugal",
    hotelReservationCode: "TEST-HOTEL-01", hotelRoomType: "Duplo", checkInDate: date(-1), checkInTime: "15:00",
    checkOutDate: date(6), checkOutTime: "11:00",
    transferProvider: "Transfer de demonstração", transferDate: date(-1), transferTime: "10:00",
    transferPickupLocation: "Aeroporto de Lisboa", transferDropoffLocation: "Hotel de demonstração Lisboa", transferReference: "TEST-TRANSFER-01",
    insuranceProvider: "Seguro de demonstração", insurancePlan: "Plano Europa · Fictício",
    insuranceStartDate: date(-1), insuranceEndDate: date(6), insuranceCoverageSummary: "Coberturas ilustrativas, sem validade contratual.",
    touristDestinations: [{ destinationId: "demo-belem", name: "Torre de Belém", address: "Belém, Lisboa", latitude: 38.6916, longitude: -9.216 }],
    routeLegs: [{ legId: "demo-flight", origin: "Fortaleza", destination: "Lisboa", transport: "FLIGHT", date: date(-1), time: "22:30", latitude: 38.7742, longitude: -9.1342 }]
  },
  { ...client, tripId: "demo-gramado", title: "Dias na Serra Gaúcha", destination: "Gramado, Brasil", origin: "Fortaleza", status: "CONFIRMED", startDate: date(45), endDate: date(50), destinationImageKey: "gramado" },
  { ...client, tripId: "demo-paris", title: "Memórias de Paris", destination: "Paris, França", status: "COMPLETED", startDate: date(-90), endDate: date(-83), destinationImageKey: "paris" }
];

export const demoDocuments: TravelDocument[] = [
  { documentId: "demo-pdf-hotel", tripId: "demo-lisboa", fileName: "TESTE-voucher-hotel.pdf", documentType: "HOTEL", contentType: "application/pdf", sizeBytes: 900, status: "AVAILABLE", createdAt: timestamp, updatedAt: timestamp },
  { documentId: "demo-pdf-flight", tripId: "demo-lisboa", fileName: "TESTE-bilhete-aereo.pdf", documentType: "FLIGHT", contentType: "application/pdf", sizeBytes: 900, status: "AVAILABLE", createdAt: timestamp, updatedAt: timestamp }
];

const agency: PublishedAgency = {
  version: 1, companyName: "Casa Forte · Testes", portalName: "Demonstração do cliente", registrationNumber: "", logoUrl: "",
  primaryColor: "#5A1B1A", secondaryColor: "#8C6B36", supportName: "Atendimento de demonstração",
  supportEmail: "", supportPhone: "", whatsappNumber: "", privacyUrl: "", about: "Dados fictícios para testes de interface.",
  itineraryIntroduction: "Roteiro de demonstração", satisfactionIntroduction: "Avaliação de teste. Nenhuma resposta será enviada ao CRM.",
  defaultDocumentStatus: "AVAILABLE", requireDocumentReview: false
};

const booking = (kind: BookingService["kind"], title: string, reference: string): TravelerExperience["services"][number] => ({
  serviceId: `demo-service-${kind}`, tripId: "demo-lisboa", kind, title, description: "Serviço fictício para testes",
  reference, date: date(-1), time: "10:00", timezone: "Europe/Lisbon", address: "Lisboa, Portugal",
  participantIds: [], status: "CONFIRMED", publicNotes: "DEMONSTRAÇÃO · Esta reserva não tem validade.", currency: "EUR", version: 1
});

export const createDemoExperience = (trip: Trip): TravelerExperience => ({
  tripId: trip.tripId, groupName: "Viagem de demonstração", participants: [],
  services: trip.tripId === "demo-lisboa" ? [booking("FLIGHT", "Voo de demonstração Fortaleza → Lisboa", "TESTE01"), booking("HOTEL", "Hotel de demonstração Lisboa", "TEST-HOTEL-01"), booking("TRANSFER", "Transfer aeroporto → hotel", "TEST-TRANSFER-01"), booking("INSURANCE", "Seguro de demonstração Europa", "TEST-SEGURO-01")] : [],
  itinerary: trip.tripId === "demo-lisboa" ? {
    title: "Descobrindo Lisboa", introduction: "Programação fictícia para explorar as telas do app.", version: 1,
    days: [
      { date: date(0), title: "Centro histórico", activities: [{ activityId: "demo-walk", time: "09:00", title: "Passeio pela Baixa", location: "Praça do Comércio", notes: "Leve calçado confortável." }] },
      { date: date(1), title: "Um dia em Belém", activities: [{ activityId: "demo-belem", time: "10:00", title: "Visita à Torre de Belém", location: "Belém, Lisboa", notes: "Atividade ilustrativa, sem ingresso ou reserva." }] }
    ]
  } : undefined,
  checklist: { tripId: trip.tripId, userId: "demo-client", version: 1, items: ["documents", "baggage", "insurance", "checkin", "emergency"].map((key) => ({ key, done: key === "documents" })) },
  surveys: trip.status === "COMPLETED" ? [{ caseId: "demo-survey", responded: false }] : [],
  notifications: trip.tripId === "demo-lisboa" ? [{ notificationId: "demo-notice", userId: "demo-client", tripId: trip.tripId, title: "Bem-vinda à demonstração", message: "Explore suas viagens, o roteiro, os documentos e o checklist. Os dados são fictícios.", kind: "TRIP", dedupeKey: "demo-notice", createdAt: timestamp }] : []
});

const experiences = new Map(demoTrips.map((trip) => [trip.tripId, createDemoExperience(trip)]));

// This adapter handles only demonstration data and never forwards to a server.
export const demoApiAdapter: AxiosAdapter = async (config) => {
  const path = (config.url ?? "").split("?")[0];
  const method = config.method?.toLowerCase() ?? "get";
  const response = (data: unknown) => ({ data: { success: true, data }, status: 200, statusText: "OK", headers: new AxiosHeaders(), config });
  const unavailable = (message: string) => {
    throw new AxiosError(message, "ERR_BAD_REQUEST", config, undefined, { data: { message }, status: 404, statusText: "Not Found", headers: new AxiosHeaders(), config });
  };
  if (method === "get" && path === "/agency") return response(agency);
  if (method === "get" && path === "/trips") return response({ trips: demoTrips });
  const match = /^\/trips\/([^/]+)\/(documents|experience|checklist|survey\/[^/]+)$/.exec(path);
  if (!match) return unavailable("Esta ação não está disponível na demonstração.");
  const experience = experiences.get(match[1]);
  if (!experience) return unavailable("Viagem de teste não encontrada.");
  if (method === "get" && match[2] === "documents") return response({ documents: demoDocuments.filter((document) => document.tripId === match[1]) });
  if (method === "get" && match[2] === "experience") return response(JSON.parse(JSON.stringify(experience)));
  const body = typeof config.data === "string" ? JSON.parse(config.data) : config.data;
  if (method === "post" && match[2] === "checklist") {
    experience.checklist = { ...experience.checklist, version: experience.checklist.version + 1,
      items: experience.checklist.items.map((item) => ({ ...item, done: Boolean(body?.items?.find((entry: { key: string }) => entry.key === item.key)?.done) })) };
    return response(JSON.parse(JSON.stringify(experience.checklist)));
  }
  if (method === "post" && match[2] === "survey/demo-survey") {
    experience.surveys = experience.surveys.map((survey) => ({ ...survey, responded: true }));
    return response({ saved: true });
  }
  return unavailable("Esta ação não está disponível na demonstração.");
};

export function createDemoPdf(fileName: string): string {
  const title = fileName.replace(/[^a-zA-Z0-9. -]/g, "");
  const content = `BT /F1 18 Tf 50 760 Td (CASA FORTE - MODO DE TESTES) Tj 0 -40 Td /F1 12 Tf (${title}) Tj 0 -30 Td (Documento ficticio. Sem validade para embarque ou hospedagem.) Tj ET`;
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
    `<< /Length ${content.length} >>\nstream\n${content}\nendstream`
  ];
  let pdf = "%PDF-1.4\n";
  const offsets = [0];
  objects.forEach((object, index) => { offsets.push(pdf.length); pdf += `${index + 1} 0 obj\n${object}\nendobj\n`; });
  const xref = pdf.length;
  pdf += `xref\n0 6\n0000000000 65535 f \n${offsets.slice(1).map((offset) => `${String(offset).padStart(10, "0")} 00000 n \n`).join("")}trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return pdf;
}

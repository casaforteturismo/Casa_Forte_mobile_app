import { env } from "../config/env";
import type {
  ActivateClientInput,
  ActivateClientResult,
  ClientProfileState,
  InviteClientInput,
  ResendActivationResult,
} from "./generated/clientActivation";
import type {
  AuthMode,
  ExtractableTravelDocumentType,
  TravelDocument,
  Trip,
  TripStatus,
  TripTravelDetails,
  UpsertTripInput,
} from "../types";

type ApiResponse<T> = {
  success: boolean;
  data: T;
  error?: {
    message?: string;
  };
};

type RemoteTrip = Partial<Trip> & {
  destinationImageKey?: string;
  imageUrl?: string;
};

type RemoteDocument = {
  documentId?: string;
  tripId?: string;
  fileName?: string;
  documentType?: string;
  contentType?: string;
  sizeBytes?: number;
  status?: TravelDocument["status"];
  createdAt?: string;
  updatedAt?: string;
};

type SignedUrl = {
  method: "GET" | "PUT" | "POST";
  url: string;
  expiresAt: string;
  headers?: Record<string, string>;
  fields?: Record<string, string>;
};

export type PortalUserRole = "CLIENT" | "SELLER" | "ADMIN";
export type ManagedPortalUserRole = Extract<PortalUserRole, "CLIENT" | "SELLER">;

export type CreatedPortalUser = {
  userId: string;
  clientId: string;
  username: string;
  email: string;
  role: PortalUserRole;
  mode: AuthMode;
  active: boolean;
  passwordSetupRequired?: boolean;
  createdAt: string;
};

const apiBaseUrl = env.apiBaseUrl.replace(/\/+$/, "");

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null;

export class PortalApiError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
  }
}

export const apiRequest = async <T>(
  accessToken: string | undefined,
  path: string,
  options: RequestInit = {}
): Promise<T> => {
  const response = await fetch(`${apiBaseUrl}${path}`, {
    signal: AbortSignal.timeout(15000),
    ...options,
    headers: {
      "content-type": "application/json",
      ...(accessToken ? { authorization: `Bearer ${accessToken}` } : {}),
      ...options.headers,
    },
  });
  const body = (await response.json().catch(() => ({}))) as ApiResponse<T>;

  if (!body || typeof body !== "object") throw new PortalApiError("O servidor retornou uma resposta inválida. Confira a conexão e tente novamente.", 502);
  if (!response.ok || body.success === false) {
    throw new PortalApiError(body.error?.message ?? "Nao foi possivel acessar a API Casa Forte.", response.status);
  }
  if (!("data" in body)) throw new PortalApiError("O servidor retornou uma resposta inválida. Confira a conexão e tente novamente.", 502);

  return body.data;
};

const asText = (value: unknown, fallback = "") =>
  typeof value === "string" && value.trim() ? value : fallback;

const asTripStatus = (value: unknown): TripStatus => {
  const statuses: TripStatus[] = [
    "DRAFT",
    "CONFIRMED",
    "IN_PROGRESS",
    "COMPLETED",
    "CANCELLED",
    "BLOCKED",
  ];

  return statuses.includes(value as TripStatus) ? (value as TripStatus) : "DRAFT";
};

const asDocumentStatus = (value: unknown): TravelDocument["status"] => {
  const statuses: TravelDocument["status"][] = ["AVAILABLE", "PENDING_UPLOAD", "ARCHIVED"];
  return statuses.includes(value as TravelDocument["status"])
    ? (value as TravelDocument["status"])
    : "PENDING_UPLOAD";
};

const mapTrip = (trip: RemoteTrip): Trip => {
  const imageKey = asText(trip.imageKey, asText(trip.destinationImageKey, "lisbon"));
  const destination = asText(trip.destination, "Viagem Casa Forte");

  return {
    tripId: asText(trip.tripId, `remote-${crypto.randomUUID()}`),
    title: asText(trip.title, `Viagem para ${destination}`),
    destination,
    origin: trip.origin,
    imageKey,
    destinationImageKey: trip.destinationImageKey,
    touristDestinations: Array.isArray(trip.touristDestinations)
      ? trip.touristDestinations
      : [],
    routeLegs: Array.isArray(trip.routeLegs) ? trip.routeLegs : [],
    imageUrl: trip.imageUrl,
    airportName: trip.airportName,
    airline: trip.airline,
    flightNumber: trip.flightNumber,
    boardingDate: trip.boardingDate,
    boardingTime: trip.boardingTime,
    seat: trip.seat,
    boardingGate: trip.boardingGate,
    flightStatus: trip.flightStatus,
    flightLocator: trip.flightLocator,
    flightSegments: Array.isArray(trip.flightSegments) ? trip.flightSegments : undefined,
    carryOnBaggage: trip.carryOnBaggage,
    checkedBaggage: trip.checkedBaggage,
    hotelName: trip.hotelName,
    hotelAddress: trip.hotelAddress,
    hotelPhone: trip.hotelPhone,
    hotelReservationCode: trip.hotelReservationCode,
    hotelRoomType: trip.hotelRoomType,
    hotelRoomCount: trip.hotelRoomCount,
    roomNumber: trip.roomNumber,
    floor: trip.floor,
    checkInDate: trip.checkInDate,
    checkInTime: trip.checkInTime,
    checkOutDate: trip.checkOutDate,
    checkOutTime: trip.checkOutTime,
    insuranceProvider: trip.insuranceProvider,
    insurancePlan: trip.insurancePlan,
    insuranceStartDate: trip.insuranceStartDate,
    insuranceEndDate: trip.insuranceEndDate,
    insuranceEmergencyPhone: trip.insuranceEmergencyPhone,
    insuranceCoverageSummary: trip.insuranceCoverageSummary,
    transferProvider: trip.transferProvider,
    transferDate: trip.transferDate,
    transferTime: trip.transferTime,
    transferPickupLocation: trip.transferPickupLocation,
    transferDropoffLocation: trip.transferDropoffLocation,
    transferContact: trip.transferContact,
    transferReference: trip.transferReference,
    startDate: asText(trip.startDate, new Date().toISOString().slice(0, 10)),
    endDate: asText(trip.endDate, new Date().toISOString().slice(0, 10)),
    status: asTripStatus(trip.status),
    clientId: asText(trip.clientId),
    buyerContactId: trip.buyerContactId,
    clientName: trip.clientName,
    sellerId: trip.sellerId,
    createdAt: trip.createdAt,
    updatedAt: trip.updatedAt,
  };
};

const mapDocument = (document: RemoteDocument): TravelDocument => ({
  documentId: asText(document.documentId, `remote-doc-${crypto.randomUUID()}`),
  tripId: asText(document.tripId),
  fileName: asText(document.fileName, "documento.pdf"),
  documentType: asText(document.documentType, "OTHER"),
  mimeType: asText(document.contentType, "application/pdf"),
  sizeBytes: typeof document.sizeBytes === "number" ? document.sizeBytes : 0,
  status: asDocumentStatus(document.status),
  createdAt: asText(document.createdAt, new Date().toISOString()),
});

export const portalApi = {
  async listUsers(
    accessToken: string,
    role: ManagedPortalUserRole,
  ): Promise<CreatedPortalUser[]> {
    const users: CreatedPortalUser[] = [];
    const seenCursors = new Set<string>();
    let nextToken: string | undefined;

    do {
      const query = new URLSearchParams({ role, limit: "50" });
      if (nextToken) query.set("nextToken", nextToken);

      const data = await apiRequest<{
        users?: CreatedPortalUser[];
        nextToken?: string;
      }>(accessToken, `/users?${query.toString()}`);

      if (!Array.isArray(data.users)) {
        throw new Error("A API retornou uma lista de usuários inválida.");
      }
      users.push(...data.users);
      nextToken = data.nextToken;

      if (nextToken && seenCursors.has(nextToken)) {
        throw new Error("A API retornou um cursor de usuários repetido.");
      }
      if (nextToken) seenCursors.add(nextToken);
    } while (nextToken);

    return users;
  },

  async listTrips(accessToken: string): Promise<Trip[]> {
    const trips: Trip[] = [];
    const seenCursors = new Set<string>();
    let nextToken: string | undefined;

    do {
      const query = new URLSearchParams({ limit: "50" });
      if (nextToken) query.set("nextToken", nextToken);

      const data = await apiRequest<{
        trips?: RemoteTrip[];
        nextToken?: string;
      }>(accessToken, `/trips?${query.toString()}`);

      if (Array.isArray(data.trips)) trips.push(...data.trips.map(mapTrip));
      nextToken = data.nextToken;

      if (nextToken && seenCursors.has(nextToken)) {
        throw new Error("A API retornou um cursor de viagens repetido.");
      }
      if (nextToken) seenCursors.add(nextToken);
    } while (nextToken);

    return trips;
  },

  async listDocumentsForTrip(accessToken: string, tripId: string): Promise<TravelDocument[]> {
    const data = await apiRequest<{ documents?: RemoteDocument[] }>(
      accessToken,
      `/trips/${encodeURIComponent(tripId)}/documents`
    );

    return Array.isArray(data.documents) ? data.documents.map(mapDocument) : [];
  },

  async upsertTrip(accessToken: string, trip: UpsertTripInput): Promise<Trip> {
    const { destinationImageKey, imageKey, ...tripPayload } = trip;
    const explicitImageKey =
      destinationImageKey ?? (imageKey && imageKey !== "lisbon" ? imageKey : undefined);
    const payload = {
      ...tripPayload,
      tripId: trip.tripId || undefined,
      ...(explicitImageKey
        ? {
            destinationImageKey: explicitImageKey,
            imageKey: explicitImageKey,
          }
        : {}),
    };
    const data = await apiRequest<{ trip?: RemoteTrip }>(accessToken, "/trips", {
      method: "POST",
      body: JSON.stringify(payload),
    });

    return mapTrip(isRecord(data.trip) ? data.trip : payload);
  },

  async updateTripTravelDetails(
    accessToken: string,
    document: TravelDocument,
    documentType: ExtractableTravelDocumentType,
    fields: TripTravelDetails,
  ): Promise<Trip> {
    const data = await apiRequest<{ trip?: RemoteTrip }>(
      accessToken,
      `/trips/${encodeURIComponent(document.tripId)}/documents/${encodeURIComponent(document.documentId)}/extracted-details`,
      {
        method: "POST",
        body: JSON.stringify({ documentType, fields }),
      },
    );

    if (!isRecord(data.trip)) {
      throw new Error("A API não retornou os dados atualizados da viagem.");
    }

    return mapTrip(data.trip);
  },

  async createDocumentUploadUrl(
    accessToken: string,
    input: {
      tripId: string;
      fileName: string;
      documentType: string;
      contentType: "application/pdf";
      sizeBytes: number;
      audience?: "TRIP" | "PARTICIPANTS";
      participantIds?: string[];
    }
  ) {
    const { tripId, ...payload } = input;
    const data = await apiRequest<{
      document?: RemoteDocument;
      upload?: SignedUrl;
    }>(accessToken, `/trips/${encodeURIComponent(tripId)}/documents/upload-url`, {
      method: "POST",
      body: JSON.stringify(payload),
    });

    if (!data.document || !data.upload?.url) {
      throw new Error("Resposta de upload sem documento ou URL assinada.");
    }

    return {
      document: mapDocument(data.document),
      upload: data.upload,
    };
  },

  async uploadToSignedUrl(upload: SignedUrl, file: File) {
    let response: Response;

    if (upload.method === "POST") {
      const formData = new FormData();
      Object.entries(upload.fields ?? {}).forEach(([key, value]) => formData.append(key, value));
      formData.append("file", file);
      response = await fetch(upload.url, { method: "POST", body: formData });
    } else {
      response = await fetch(upload.url, {
        method: upload.method,
        headers: upload.headers ?? { "content-type": "application/pdf" },
        body: file,
      });
    }

    if (!response.ok) {
      throw new Error("Nao foi possivel enviar o PDF para o S3.");
    }
  },

  async updateDocumentStatus(
    accessToken: string,
    tripId: string,
    documentId: string,
    status: "AVAILABLE" | "ARCHIVED"
  ): Promise<TravelDocument> {
    const data = await apiRequest<{ document?: RemoteDocument }>(
      accessToken,
      `/trips/${encodeURIComponent(tripId)}/documents/${encodeURIComponent(documentId)}/status`,
      {
        method: "POST",
        body: JSON.stringify({ status }),
      }
    );

    if (!data.document) {
      throw new Error("Resposta de atualizacao sem dados do documento.");
    }

    return mapDocument(data.document);
  },

  async createDocumentDownloadUrl(accessToken: string, tripId: string, documentId: string) {
    const data = await apiRequest<{
      download?: SignedUrl;
    }>(
      accessToken,
      `/trips/${encodeURIComponent(tripId)}/documents/${encodeURIComponent(
        documentId
      )}/download-url`,
      {
        method: "POST",
        body: JSON.stringify({}),
      }
    );

    if (!data.download?.url) {
      throw new Error("Resposta de download sem URL assinada.");
    }

    return data.download;
  },

  async deleteDocument(accessToken: string, tripId: string, documentId: string) {
    await apiRequest<{ documentId?: string }>(
      accessToken,
      `/trips/${encodeURIComponent(tripId)}/documents/${encodeURIComponent(documentId)}`,
      {
        method: "DELETE",
      }
    );
  },

  async createUser(
    accessToken: string,
    input: InviteClientInput | {
      name: string;
      email: string;
      password: string;
      role: Exclude<PortalUserRole, "CLIENT">;
    }
  ): Promise<CreatedPortalUser> {
    const data = await apiRequest<{ user?: CreatedPortalUser; invitationSent?: boolean }>(accessToken, "/users", {
      method: "POST",
      body: JSON.stringify(input),
    });

    if (!data.user) {
      throw new Error("Resposta de criacao de usuario sem dados do usuario.");
    }

    if (input.role === "CLIENT" && data.invitationSent !== true) {
      throw new Error("Não foi possível confirmar o envio do convite ao cliente.");
    }

    return data.user;
  },

  async resendActivationEmail(accessToken: string, userId: string): Promise<void> {
    const data = await apiRequest<ResendActivationResult>(
      accessToken, `/users/${encodeURIComponent(userId)}/activation-email`,
      { method: "POST", body: "{}" }
    );
    if (data.sent !== true) throw new Error("Não foi possível confirmar o envio do convite.");
  },

  getClientProfile(accessToken: string, userId: string): Promise<ClientProfileState> {
    return apiRequest(accessToken, `/users/${encodeURIComponent(userId)}/profile`, { cache: "no-store" });
  },

  updateClientProfile(accessToken: string, userId: string, input: ClientProfileState): Promise<ClientProfileState> {
    return apiRequest(accessToken, `/users/${encodeURIComponent(userId)}/profile`, {
      method: "PUT",
      body: JSON.stringify(input),
    });
  },

  async activateClient(input: ActivateClientInput): Promise<void> {
    const data = await apiRequest<ActivateClientResult>(undefined, "/auth/activate", {
      method: "POST", body: JSON.stringify(input),
    });
    if (data.activated !== true) throw new Error("Não foi possível confirmar a ativação da conta.");
  },
};

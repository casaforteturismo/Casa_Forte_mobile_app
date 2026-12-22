import { apiClient } from "@services/api/apiClient";
import type { InviteClientInput, ResendActivationResult } from "./generated/clientActivation";
import type { TouristDestination, Trip, TripStatus } from "@features/trips/types";

export type AdminClient = {
  userId: string;
  clientId: string;
  username: string;
  email: string;
  role: "CLIENT";
  active: boolean;
  passwordSetupRequired?: boolean;
  createdAt: string;
};

export type AdminSeller = Omit<AdminClient, "role"> & { role: "SELLER" };

export type AdminTripInput = {
  tripId?: string;
  title: string;
  destination: string;
  clientId: string;
  clientName?: string;
  sellerId?: string;
  startDate: string;
  endDate: string;
  status: TripStatus;
  touristDestinations?: TouristDestination[];
  destinationImageKey?: string;
  imageUrl?: string;
};

type ApiResponse<T> = {
  success: boolean;
  data: T;
  error?: { message?: string };
};

type PaginatedUsers = {
  users?: Array<AdminClient | AdminSeller>;
  nextToken?: string;
};

type PaginatedTrips = {
  trips?: Trip[];
  nextToken?: string;
};

const MAX_PAGES = 1000;

export const adminApi = {
  async listUsers(role: "CLIENT" | "SELLER"): Promise<Array<AdminClient | AdminSeller>> {
    const users: Array<AdminClient | AdminSeller> = [];
    const seenCursors = new Set<string>();
    let nextToken: string | undefined;
    let pages = 0;

    do {
      if (++pages > MAX_PAGES) throw new Error("A lista de clientes excedeu o limite de páginas.");
      const response = await apiClient.get<ApiResponse<PaginatedUsers>>("/users", {
        params: { role, limit: 60, ...(nextToken ? { nextToken } : {}) }
      });
      const page = response.data.data;
      if (!Array.isArray(page.users)) throw new Error("A API retornou uma lista de clientes inválida.");
      users.push(...page.users);
      nextToken = page.nextToken;
      if (nextToken && seenCursors.has(nextToken)) throw new Error("A API retornou um cursor repetido para clientes.");
      if (nextToken) seenCursors.add(nextToken);
    } while (nextToken);

    return users;
  },

  async listClients(): Promise<AdminClient[]> {
    return (await this.listUsers("CLIENT")) as AdminClient[];
  },

  async listSellers(): Promise<AdminSeller[]> {
    return (await this.listUsers("SELLER")) as AdminSeller[];
  },

  async createClient(input: Omit<InviteClientInput, "role">): Promise<AdminClient> {
    const response = await apiClient.post<ApiResponse<{ user?: AdminClient; invitationSent?: boolean }>>("/users", {
      name: input.name,
      email: input.email,
      role: "CLIENT"
    });
    if (!response.data.data.user) throw new Error("A API não retornou os dados do cliente cadastrado.");
    if (response.data.data.invitationSent !== true) throw new Error("Não foi possível confirmar o envio do convite ao cliente.");
    return response.data.data.user;
  },

  async resendActivationEmail(userId: string): Promise<void> {
    const response = await apiClient.post<ApiResponse<ResendActivationResult>>(`/users/${encodeURIComponent(userId)}/activation-email`, {});
    if (response.data.data.sent !== true) throw new Error("Não foi possível confirmar o envio do convite.");
  },

  async listTrips(): Promise<Trip[]> {
    const trips: Trip[] = [];
    const seenCursors = new Set<string>();
    let nextToken: string | undefined;
    let pages = 0;

    do {
      if (++pages > MAX_PAGES) throw new Error("A lista de viagens excedeu o limite de páginas.");
      const response = await apiClient.get<ApiResponse<PaginatedTrips>>("/trips", {
        params: { limit: 50, ...(nextToken ? { nextToken } : {}) }
      });
      const page = response.data.data;
      if (!Array.isArray(page.trips)) throw new Error("A API retornou uma lista de viagens inválida.");
      trips.push(...page.trips);
      nextToken = page.nextToken;
      if (nextToken && seenCursors.has(nextToken)) throw new Error("A API retornou um cursor repetido para viagens.");
      if (nextToken) seenCursors.add(nextToken);
    } while (nextToken);

    return trips;
  },

  async saveTrip(input: AdminTripInput): Promise<Trip> {
    const response = await apiClient.post<ApiResponse<{ trip?: Trip }>>("/trips", input);
    if (!response.data.data.trip) throw new Error("A API não retornou os dados da viagem salva.");
    return response.data.data.trip;
  }
};

export const tripStatusOptions: Array<{ value: TripStatus; label: string }> = [
  { value: "DRAFT", label: "Em planejamento" },
  { value: "CONFIRMED", label: "Confirmada" },
  { value: "IN_PROGRESS", label: "Em viagem" },
  { value: "COMPLETED", label: "Concluída" },
  { value: "CANCELLED", label: "Cancelada" },
  { value: "BLOCKED", label: "Pendente" }
];

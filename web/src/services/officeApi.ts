import { apiRequest } from "./portalApi";
import type { OfficeCommand, OfficeCommandResult, OfficeSnapshot, PublishedAgency, TravelerExperience, InboxNotification } from "./generated/office";

export const officeApi = {
  snapshot: async (token: string) => {
    const data = await apiRequest<OfficeSnapshot>(token, "/office");
    if (!data?.permissions || !Array.isArray(data.proposals)) throw new Error("Não foi possível carregar a gestão. Atualize a página e tente novamente.");
    return data;
  },
  command: (token: string, command: OfficeCommand, payload: unknown) => apiRequest<OfficeCommandResult>(token, "/office/commands", { method: "POST", body: JSON.stringify({ command, payload }) }),
  agency: () => apiRequest<PublishedAgency>(undefined, "/agency"),
  publicAction: (payload: unknown) => apiRequest<Record<string, unknown>>(undefined, "/public/action", { method: "POST", body: JSON.stringify(payload) }),
  experience: (token: string, tripId: string) => apiRequest<TravelerExperience>(token, `/trips/${encodeURIComponent(tripId)}/experience`),
  checklist: (token: string, tripId: string, payload: unknown) => apiRequest<TravelerExperience["checklist"]>(token, `/trips/${encodeURIComponent(tripId)}/checklist`, { method: "POST", body: JSON.stringify(payload) }),
  survey: (token: string, tripId: string, caseId: string, payload: unknown) => apiRequest<Record<string, unknown>>(token, `/trips/${encodeURIComponent(tripId)}/survey/${encodeURIComponent(caseId)}`, { method: "POST", body: JSON.stringify(payload) }),
  notifications: (token: string) => apiRequest<{ notifications: InboxNotification[] }>(token, "/notifications"),
  readNotifications: (token: string, payload: { notificationId?: string; all?: boolean }) => apiRequest(token, "/notifications/read", { method: "POST", body: JSON.stringify(payload) }),
};
